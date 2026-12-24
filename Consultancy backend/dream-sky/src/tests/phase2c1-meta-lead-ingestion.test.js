"use strict";

process.env.NODE_ENV = "test";
process.env.META_APP_SECRET = "phase2c1_webhook_app_secret_987654321";
process.env.META_WEBHOOK_VERIFY_TOKEN = "phase2c1_verify_token_123456789";

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const http = require("node:http");

const store = {
    students: new Map(),
    submissions: new Map(),
    commLogs: [],
    notifications: [],
    events: new Map(),
    users: new Map([
        ["fd-br1", { id: "fd-br1", role: "FRONT_DESK", branchId: "br-1", status: "ACTIVE" }],
        ["ba-br1", { id: "ba-br1", role: "BRANCH_ADMIN", branchId: "br-1", status: "ACTIVE" }],
        ["sa-1", { id: "sa-1", role: "SUPER_ADMIN", branchId: null, status: "ACTIVE" }],
        ["co-br1", { id: "co-br1", role: "COUNSELOR", branchId: "br-1", status: "ACTIVE" }],
        ["fd-br2", { id: "fd-br2", role: "FRONT_DESK", branchId: "br-2", status: "ACTIVE" }],
    ]),
    idSeq: 1,
};

function nextId(prefix) {
    store.idSeq += 1;
    return `${prefix}-${store.idSeq}`;
}

function matchSimple(row, where = {}) {
    for (const [k, cond] of Object.entries(where || {})) {
        if (k === "OR") {
            if (!cond.some((sub) => matchSimple(row, sub))) return false;
            continue;
        }
        if (k === "AND") {
            if (!cond.every((sub) => matchSimple(row, sub))) return false;
            continue;
        }
        if (cond && typeof cond === "object" && !Array.isArray(cond) && !(cond instanceof Date)) {
            if (cond.in && !cond.in.includes(row[k])) return false;
            if (cond.not !== undefined && row[k] === cond.not) return false;
            if (cond.lt !== undefined && !(row[k] < cond.lt)) return false;
            if (cond.lte !== undefined && (row[k] === null || row[k] === undefined || row[k] > cond.lte)) return false;
            if (cond.contains !== undefined) {
                const hay = String(row[k] || "");
                const needle = String(cond.contains || "");
                if (cond.mode === "insensitive") {
                    if (!hay.toLowerCase().includes(needle.toLowerCase())) return false;
                } else if (!hay.includes(needle)) return false;
            }
            if (cond.equals !== undefined) {
                const hay = String(row[k] || "");
                const needle = String(cond.equals || "");
                if (cond.mode === "insensitive") {
                    if (hay.toLowerCase() !== needle.toLowerCase()) return false;
                } else if (row[k] !== cond.equals) return false;
            }
            if (cond.increment !== undefined) continue;
        } else if (cond !== undefined && row[k] !== cond) {
            return false;
        }
    }
    return true;
}

const prismaMock = {
    user: {
        findMany: async ({ where }) => Array.from(store.users.values()).filter((u) => matchSimple(u, where)),
    },
    student: {
        findMany: async ({ where }) =>
            Array.from(store.students.values())
                .filter((s) => matchSimple(s, where))
                .map((s) => ({
                    ...s,
                    assignedCounselor: s.assignedCounselorId ? store.users.get(s.assignedCounselorId) || null : null,
                })),
        findUnique: async ({ where }) => {
            const s = store.students.get(where.id);
            if (!s) return null;
            return {
                ...s,
                assignedCounselor: s.assignedCounselorId ? store.users.get(s.assignedCounselorId) || null : null,
            };
        },
        create: async ({ data }) => {
            const row = { id: nextId("stu"), ...data, createdAt: new Date(), updatedAt: new Date() };
            store.students.set(row.id, row);
            return row;
        },
    },
    metaLeadSubmission: {
        findUnique: async ({ where }) => store.submissions.get(where.externalLeadId) || null,
        create: async ({ data }) => {
            const row = { id: nextId("msub"), ...data, createdAt: new Date(), updatedAt: new Date() };
            store.submissions.set(row.externalLeadId, row);
            return row;
        },
    },
    communicationLog: {
        create: async ({ data }) => {
            const row = { id: nextId("clog"), ...data, createdAt: new Date() };
            store.commLogs.push(row);
            return row;
        },
    },
    notification: {
        create: async ({ data }) => {
            const row = { id: nextId("notif"), ...data, createdAt: new Date() };
            store.notifications.push(row);
            return row;
        },
    },
    metaWebhookEvent: {
        findUnique: async ({ where }) => {
            if (where.id) return store.events.get(where.id) || null;
            if (where.platform_externalEventId) {
                const { platform, externalEventId } = where.platform_externalEventId;
                return (
                    Array.from(store.events.values()).find(
                        (e) => e.platform === platform && e.externalEventId === externalEventId
                    ) || null
                );
            }
            return null;
        },
        create: async ({ data }) => {
            const row = {
                id: nextId("wevt"),
                deliveryCount: 1,
                attemptCount: 0,
                maxAttempts: 5,
                lockedAt: null,
                lockToken: null,
                nextRetryAt: null,
                processedAt: null,
                ...data,
                createdAt: new Date(),
                updatedAt: new Date(),
            };
            store.events.set(row.id, row);
            return row;
        },
        update: async ({ where, data }) => {
            const cur = store.events.get(where.id);
            if (!cur) return null;
            const next = { ...cur };
            for (const [k, v] of Object.entries(data)) {
                next[k] = v && typeof v === "object" && typeof v.increment === "number" ? (next[k] || 0) + v.increment : v;
            }
            store.events.set(where.id, next);
            return next;
        },
        updateMany: async ({ where, data }) => {
            let count = 0;
            for (const [id, row] of store.events.entries()) {
                if (where.id && row.id !== where.id) continue;
                if (where.status && row.status !== where.status) continue;
                if (where.lockToken !== undefined && row.lockToken !== where.lockToken) continue;
                if (where.attemptCount?.lt !== undefined && !(row.attemptCount < where.attemptCount.lt)) continue;
                if (where.OR && !where.OR.some((sub) => matchSimple(row, sub))) continue;
                const next = { ...row };
                for (const [k, v] of Object.entries(data)) {
                    next[k] = v && typeof v === "object" && typeof v.increment === "number" ? (next[k] || 0) + v.increment : v;
                }
                store.events.set(id, next);
                count += 1;
            }
            return { count };
        },
    },
    $transaction: async (fn) => fn(prismaMock),
};

// Stub ../prisma before importing routes/services
const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: prismaMock,
};

const metaLeadIngestion = require("../services/meta-lead-ingestion.service");
const metaWebhookService = require("../services/meta-webhook.service");
const metaWebhookRoutes = require("../routes/meta-webhook.routes");
const { captureMetaWebhookRawBody } = require("../middlewares/meta-webhook.middleware");

function resetStore() {
    store.students.clear();
    store.submissions.clear();
    store.commLogs = [];
    store.notifications = [];
    store.events.clear();
}

function makeGraphFetch(responseBody, { status = 200, ok = true, capture = null } = {}) {
    return async (url, init) => {
        if (capture) {
            capture.url = url;
            capture.headers = init?.headers || {};
        }
        return {
            ok,
            status,
            json: async () => responseBody,
        };
    };
}

describe("Phase 2C Step 1 — Meta Lead Ads (FB & IG) Ingestion", () => {
    beforeEach(resetStore);

    it("creates a new Facebook Lead assigned to Front Desk queue with defaultBranchId & notifications", async () => {
        const capture = {};
        const fetchFn = makeGraphFetch(
            {
                id: "fb-lead-101",
                created_time: "2026-12-24T10:00:00+0000",
                platform: "fb",
                ad_id: "ad-1",
                ad_name: "Australia Intake Jan",
                adset_id: "adset-1",
                campaign_id: "camp-1",
                form_id: "form-1",
                field_data: [
                    { name: "full_name", values: ["Suman Gurung"] },
                    { name: "phone_number", values: ["9841234567"] },
                    { name: "email", values: ["Suman.G@Example.com"] },
                    { name: "preferred_country", values: ["Australia"] },
                ],
            },
            { capture }
        );

        const event = {
            id: "wevt-fb-1",
            platform: "FACEBOOK_LEADS",
            payload: { value: { leadgen_id: "fb-lead-101", form_id: "form-1", platform: "fb" } },
        };

        const outcome = await metaLeadIngestion.ingestLeadgenEvent(event, {
            prismaClient: prismaMock,
            credentials: { accessToken: "EAAG_test_fb_token_secret", defaultBranchId: "br-1" },
            fetchFn,
        });

        assert.equal(outcome.status, "created");
        assert.equal(outcome.wasDuplicate, false);
        assert.equal(outcome.platform, "FACEBOOK_LEADS");
        assert.equal(outcome.source, "facebook");
        // Token must be sent in Authorization header, NEVER in URL
        assert.equal(capture.url.includes("access_token"), false);
        assert.equal(capture.headers.Authorization, "Bearer EAAG_test_fb_token_secret");
        assert.ok(capture.url.includes("fields=id,created_time,field_data,ad_id,ad_name,adset_id,campaign_id,form_id,platform"));

        const created = store.students.get(outcome.studentId);
        assert.equal(created.firstName, "Suman");
        assert.equal(created.lastName, "Gurung");
        assert.equal(created.phone, "+9779841234567");
        assert.equal(created.email, "suman.g@example.com");
        assert.equal(created.source, "facebook");
        assert.equal(created.currentStage, "LEAD");
        assert.equal(created.assignedCounselorId, null);
        assert.equal(created.academicBackground.leadStage, "NEW");
        assert.equal(created.academicBackground.branchId, "br-1");
        assert.deepEqual(created.academicBackground.preferredCountries, ["Australia"]);

        // Branch br-1 Front Desk + Branch Admin + Super Admin notified; br-2 Front Desk NOT notified
        const notifiedIds = store.notifications.map((n) => n.recipientUserId).sort();
        assert.deepEqual(notifiedIds, ["ba-br1", "fd-br1", "sa-1"]);
    });

    it("routes Instagram Lead Ads (platform: 'ig') to source='instagram' and INSTAGRAM_LEADS", async () => {
        const fetchFn = makeGraphFetch({
            id: "ig-lead-202",
            created_time: "2026-12-24T11:00:00+0000",
            platform: "ig",
            form_id: "ig-form-9",
            field_data: [
                { name: "first_name", values: ["Priya"] },
                { name: "last_name", values: ["Adhikari"] },
                { name: "phone_number", values: ["+977 9851122334"] },
            ],
        });

        const outcome = await metaLeadIngestion.ingestLeadgenEvent(
            { id: "wevt-ig-1", platform: "FACEBOOK_LEADS", payload: { value: { leadgen_id: "ig-lead-202", platform: "ig" } } },
            {
                prismaClient: prismaMock,
                credentials: { accessToken: "EAAG_test_ig_token", defaultBranchId: "br-1" },
                fetchFn,
            }
        );

        assert.equal(outcome.status, "created");
        assert.equal(outcome.platform, "INSTAGRAM_LEADS");
        assert.equal(outcome.source, "instagram");
        const created = store.students.get(outcome.studentId);
        assert.equal(created.source, "instagram");
        assert.match(created.email, /^lead\.[0-9a-f-]{36}@no-email\.internal$/);
        assert.equal(store.submissions.get("ig-lead-202").normalizedEmail, null);
        assert.equal(created.phone, "+9779851122334");
        assert.equal(created.academicBackground.branchId, "br-1");
    });

    it("never falsely deduplicates two blank-email leads using @no-email.internal placeholders", async () => {
        store.students.set("stu-placeholder", {
            id: "stu-placeholder",
            firstName: "First",
            lastName: "Lead",
            phone: "9841000001",
            email: "lead.11111111-1111-4111-8111-111111111111@no-email.internal",
            source: "facebook",
            currentStage: "LEAD",
            isActive: true,
            assignedCounselorId: null,
            academicBackground: { branchId: "br-1" },
        });

        const outcome = await metaLeadIngestion.ingestLeadgenEvent(
            { id: "wevt-blank-2", platform: "FACEBOOK_LEADS", payload: { value: { leadgen_id: "fb-blank-2", platform: "fb" } } },
            {
                prismaClient: prismaMock,
                credentials: { accessToken: "EAAG_test_token", defaultBranchId: "br-1" },
                fetchFn: makeGraphFetch({
                    id: "fb-blank-2",
                    platform: "fb",
                    field_data: [
                        { name: "full_name", values: ["Second Lead"] },
                        { name: "phone_number", values: ["9841000002"] },
                        { name: "email", values: ["   "] },
                    ],
                }),
            }
        );

        assert.equal(outcome.status, "created");
        assert.equal(outcome.wasDuplicate, false);
        assert.equal(store.students.size, 2);
        const created = store.students.get(outcome.studentId);
        assert.match(created.email, /^lead\.[0-9a-f-]{36}@no-email\.internal$/);
        assert.notEqual(created.email, "lead.11111111-1111-4111-8111-111111111111@no-email.internal");
    });

    it("deduplicates by Nepal phone format, preserves original source, logs INBOUND CommunicationLog, and notifies assigned Counselor", async () => {
        store.students.set("stu-existing", {
            id: "stu-existing",
            firstName: "Ramesh",
            lastName: "KC",
            phone: "9841234567",
            email: "ramesh@example.com",
            source: "walk_in",
            currentStage: "PROSPECT",
            isActive: true,
            assignedCounselorId: "co-br1",
            academicBackground: { branchId: "br-1" },
        });

        const fetchFn = makeGraphFetch({
            id: "fb-lead-dup-phone",
            platform: "fb",
            ad_name: "UK Jan Retargeting",
            field_data: [
                { name: "full_name", values: ["Ramesh KC"] },
                { name: "phone_number", values: ["+977-9841234567"] },
            ],
        });

        const outcome = await metaLeadIngestion.ingestLeadgenEvent(
            { id: "wevt-dup-1", platform: "FACEBOOK_LEADS", payload: { value: { leadgen_id: "fb-lead-dup-phone" } } },
            {
                prismaClient: prismaMock,
                credentials: { accessToken: "EAAG_test_token", defaultBranchId: "br-1" },
                fetchFn,
            }
        );

        assert.equal(outcome.status, "duplicate_logged");
        assert.equal(outcome.wasDuplicate, true);
        assert.equal(outcome.studentId, "stu-existing");
        // No duplicate Student created; original source preserved
        assert.equal(store.students.size, 1);
        assert.equal(store.students.get("stu-existing").source, "walk_in");
        assert.equal(store.submissions.get("fb-lead-dup-phone").wasDuplicate, true);
        // INBOUND CommunicationLog appended
        assert.equal(store.commLogs.length, 1);
        assert.equal(store.commLogs[0].direction, "INBOUND");
        assert.equal(store.commLogs[0].studentId, "stu-existing");
        // Assigned counselor notified (NOT Front Desk)
        assert.deepEqual(store.notifications.map((n) => n.recipientUserId), ["co-br1"]);
    });

    it("deduplicates by email and notifies Front Desk when existing lead is unassigned", async () => {
        store.students.set("stu-email-match", {
            id: "stu-email-match",
            firstName: "Nisha",
            lastName: "Bista",
            phone: "9800000001",
            email: "nisha@example.com",
            source: "website",
            currentStage: "LEAD",
            isActive: true,
            assignedCounselorId: null,
            academicBackground: { branchId: "br-1" },
        });

        const fetchFn = makeGraphFetch({
            id: "ig-lead-dup-email",
            platform: "ig",
            field_data: [
                { name: "full_name", values: ["Nisha Bista"] },
                { name: "email", values: ["NISHA@EXAMPLE.COM"] },
                { name: "phone_number", values: ["9899999999"] },
            ],
        });

        const outcome = await metaLeadIngestion.ingestLeadgenEvent(
            { id: "wevt-dup-2", platform: "INSTAGRAM_LEADS", payload: { value: { leadgen_id: "ig-lead-dup-email" } } },
            {
                prismaClient: prismaMock,
                credentials: { accessToken: "EAAG_test_token", defaultBranchId: "br-1" },
                fetchFn,
            }
        );

        assert.equal(outcome.status, "duplicate_logged");
        assert.equal(outcome.studentId, "stu-email-match");
        assert.equal(store.students.get("stu-email-match").source, "website");
        assert.equal(store.commLogs[0].channel, "INSTAGRAM");
        assert.deepEqual(store.notifications.map((n) => n.recipientUserId), ["fd-br1"]);
    });

    it("is idempotent on MetaLeadSubmission.externalLeadId", async () => {
        store.submissions.set("lead-already-in", {
            id: "msub-existing",
            externalLeadId: "lead-already-in",
            studentId: "stu-1",
            wasDuplicate: false,
        });

        let fetchCalled = false;
        const outcome = await metaLeadIngestion.ingestLeadgenEvent(
            { id: "wevt-idem", platform: "FACEBOOK_LEADS", payload: { value: { leadgen_id: "lead-already-in" } } },
            {
                prismaClient: prismaMock,
                credentials: { accessToken: "EAAG_unused", defaultBranchId: "br-1" },
                fetchFn: async () => {
                    fetchCalled = true;
                    throw new Error("Should not call Graph API for already ingested lead");
                },
            }
        );

        assert.equal(outcome.status, "already_ingested");
        assert.equal(fetchCalled, false);
        assert.equal(store.students.size, 0);
        assert.equal(store.notifications.length, 0);
    });

    it("runs full processLeadgenWebhookEvent() lifecycle (claim -> PROCESSED) and retries on Graph API error without leaking token", async () => {
        const evt = await prismaMock.metaWebhookEvent.create({
            data: {
                platform: "FACEBOOK_LEADS",
                objectType: "page",
                eventType: "leadgen",
                externalEventId: "leadgen:fb-life-1",
                dedupSource: "EXTERNAL_ID",
                status: "RECEIVED",
                payload: { value: { leadgen_id: "fb-life-1", platform: "fb" } },
            },
        });

        const secret = "EAAG_super_secret_should_never_leak_999";
        const failRes = await metaLeadIngestion.processLeadgenWebhookEvent(evt.id, {
            prismaClient: prismaMock,
            credentials: { accessToken: secret, defaultBranchId: "br-1" },
            fetchFn: makeGraphFetch(
                { error: { message: `Invalid token Bearer ${secret}` } },
                { status: 503, ok: false }
            ),
        });

        assert.equal(failRes.ok, false);
        assert.equal(failRes.event.status, "RETRY_PENDING");
        assert.equal(JSON.stringify(failRes.event).includes(secret), false);

        // Now simulate retry succeeding
        const okRes = await metaLeadIngestion.processLeadgenWebhookEvent(evt.id, {
            prismaClient: prismaMock,
            ignoreRetrySchedule: true,
            credentials: { accessToken: secret, defaultBranchId: "br-1" },
            fetchFn: makeGraphFetch({
                id: "fb-life-1",
                platform: "fb",
                field_data: [
                    { name: "full_name", values: ["Kiran Rai"] },
                    { name: "phone_number", values: ["9812345678"] },
                ],
            }),
        });

        assert.equal(okRes.ok, true);
        assert.equal(okRes.event.status, "PROCESSED");
        assert.equal(okRes.outcome.status, "created");
    });

    it("accepts signed POST /api/webhooks/meta leadgen payload and durably persists fb vs ig descriptors", async () => {
        const app = express();
        app.use(express.json({ verify: captureMetaWebhookRawBody }));
        app.use("/api/webhooks/meta", metaWebhookRoutes);
        app.use((err, _req, res, _next) => {
            res.status(err.statusCode || 500).json({ success: false, message: err.message });
        });

        const server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const port = server.address().port;

        try {
            const payload = JSON.stringify({
                object: "page",
                entry: [
                    {
                        id: "page-1",
                        changes: [
                            { field: "leadgen", value: { leadgen_id: "lg-fb-1", platform: "fb" } },
                            { field: "leadgen", value: { leadgen_id: "lg-ig-1", platform: "ig" } },
                        ],
                    },
                ],
            });
            const sig =
                "sha256=" +
                crypto.createHmac("sha256", process.env.META_APP_SECRET).update(payload).digest("hex");

            const res = await fetch(`http://127.0.0.1:${port}/api/webhooks/meta`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig },
                body: payload,
            });
            const body = await res.json();
            assert.equal(res.status, 200);
            assert.equal(body.data.received, 2);
            assert.equal(body.data.persisted, 2);

            const platforms = Array.from(store.events.values()).map((e) => e.platform).sort();
            assert.deepEqual(platforms, ["FACEBOOK_LEADS", "INSTAGRAM_LEADS"]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
