"use strict";

process.env.NODE_ENV = "test";

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const TEST_ENC_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_APP_SECRET = "phase2b2b_env_app_secret_987654321";
const TEST_VERIFY_TOKEN = "phase2b2b_env_verify_token_123456789";

function applyPatch(row, data) {
    const next = { ...row };
    for (const [k, v] of Object.entries(data || {})) {
        if (
            v &&
            typeof v === "object" &&
            !Array.isArray(v) &&
            !(v instanceof Date) &&
            typeof v.increment === "number"
        ) {
            next[k] = (next[k] || 0) + v.increment;
        } else {
            next[k] = v;
        }
    }
    next.updatedAt = new Date();
    return next;
}

function matchCond(val, cond) {
    if (cond === undefined) return true;
    if (cond === null) return val === null || val === undefined;
    if (typeof cond === "object" && !(cond instanceof Date) && !Array.isArray(cond)) {
        if (Object.prototype.hasOwnProperty.call(cond, "in")) return cond.in.includes(val);
        if (Object.prototype.hasOwnProperty.call(cond, "lt")) {
            if (val === null || val === undefined) return false;
            return (val instanceof Date ? val.getTime() : val) < (cond.lt instanceof Date ? cond.lt.getTime() : cond.lt);
        }
        if (Object.prototype.hasOwnProperty.call(cond, "lte")) {
            if (val === null || val === undefined) return false;
            return (val instanceof Date ? val.getTime() : val) <= (cond.lte instanceof Date ? cond.lte.getTime() : cond.lte);
        }
        if (Object.prototype.hasOwnProperty.call(cond, "gte")) {
            if (val === null || val === undefined) return false;
            return (val instanceof Date ? val.getTime() : val) >= (cond.gte instanceof Date ? cond.gte.getTime() : cond.gte);
        }
    }
    if (val instanceof Date && cond instanceof Date) return val.getTime() === cond.getTime();
    return val === cond;
}

function matchWhere(row, where = {}) {
    for (const [k, cond] of Object.entries(where || {})) {
        if (k === "OR") {
            if (!Array.isArray(cond) || !cond.some((sub) => matchWhere(row, sub))) return false;
            continue;
        }
        if (!matchCond(row[k], cond)) return false;
    }
    return true;
}

const store = {
    configs: new Map(),
    events: new Map(),
    eventsByExtId: new Map(),
    auditLogs: [],
    branches: new Map([["br-1", { id: "br-1", name: "Main Branch", isActive: true }]]),
    students: new Map(),
    metaCounts: {
        metaLeadSubmission: 0,
        metaContactLink: 0,
        metaMessageLog: 0,
        metaStagedDocument: 0,
    },
    seq: 1,
    deliveryCountOps: [],
    yieldOnFind: false,
};

const nextId = (prefix) => `${prefix}_${++store.seq}`;
const resetStore = () => {
    store.configs.clear();
    store.events.clear();
    store.eventsByExtId.clear();
    store.auditLogs.length = 0;
    store.students.clear();
    store.metaCounts = {
        metaLeadSubmission: 0,
        metaContactLink: 0,
        metaMessageLog: 0,
        metaStagedDocument: 0,
    };
    store.deliveryCountOps.length = 0;
    store.yieldOnFind = false;
};

const zeroCount = async () => 0;

const mockPrisma = {
    $connect: async () => {},
    $disconnect: async () => {},
    branch: {
        findUnique: async ({ where }) => store.branches.get(where.id) || null,
    },
    auditLog: {
        create: async ({ data }) => {
            const entry = { id: nextId("aud"), timestamp: new Date(), ...data };
            store.auditLogs.push(entry);
            return entry;
        },
    },
    metaIntegrationConfig: {
        findMany: async () => Array.from(store.configs.values()),
        findUnique: async ({ where }) => store.configs.get(where.platform) || null,
        create: async ({ data }) => {
            const row = { id: nextId("cfg"), createdAt: new Date(), updatedAt: new Date(), ...data };
            store.configs.set(row.platform, row);
            return { ...row };
        },
        update: async ({ where, data }) => {
            const existing = store.configs.get(where.platform);
            const updated = { ...existing, ...data, updatedAt: new Date() };
            store.configs.set(where.platform, updated);
            return { ...updated };
        },
    },
    metaWebhookEvent: {
        create: async ({ data }) => {
            if (store.eventsByExtId.has(data.externalEventId)) {
                const dup = new Error("Unique constraint failed");
                dup.code = "P2002";
                throw dup;
            }
            const row = {
                id: nextId("evt"),
                lockToken: null,
                lockedAt: null,
                nextRetryAt: null,
                processedAt: null,
                lastDuplicateAt: null,
                lastErrorCode: null,
                lastErrorMessage: null,
                createdAt: new Date(),
                updatedAt: new Date(),
                ...data,
            };
            store.events.set(row.id, row);
            store.eventsByExtId.set(row.externalEventId, row.id);
            return { ...row };
        },
        findUnique: async ({ where }) => {
            let snapshot = null;
            if (where.id) {
                const r = store.events.get(where.id);
                snapshot = r ? { ...r } : null;
            } else if (where.externalEventId) {
                const id = store.eventsByExtId.get(where.externalEventId);
                snapshot = id ? { ...store.events.get(id) } : null;
            }
            // Yield AFTER snapshotting so concurrent callers truly observe the same stale row before CAS updateMany
            if (store.yieldOnFind) await new Promise((r) => setImmediate(r));
            return snapshot;
        },
        update: async ({ where, data }) => {
            if (data && data.deliveryCount !== undefined) {
                store.deliveryCountOps.push(data.deliveryCount);
            }
            const existing = store.events.get(where.id);
            if (!existing) throw new Error("Not found");
            const updated = applyPatch(existing, data);
            store.events.set(where.id, updated);
            return { ...updated };
        },
        updateMany: async ({ where, data }) => {
            // Synchronous JS execution guarantees atomic single-row CAS semantics like PostgreSQL
            let count = 0;
            for (const [id, row] of store.events.entries()) {
                if (matchWhere(row, where)) {
                    store.events.set(id, applyPatch(row, data));
                    count += 1;
                }
            }
            return { count };
        },
    },
    student: {
        findUnique: async ({ where }) => store.students.get(where.id) || null,
        delete: async ({ where }) => {
            const s = store.students.get(where.id);
            store.students.delete(where.id);
            return s;
        },
    },
    user: { findFirst: async () => null },
    payment: { count: zeroCount },
    commission: { count: zeroCount },
    application: { count: zeroCount },
    document: { count: zeroCount },
    enrollment: { count: zeroCount },
    appointment: { count: zeroCount },
    communicationLog: { count: zeroCount },
    attendanceRecord: { count: zeroCount },
    testScore: { count: zeroCount },
    recommendationResult: { count: zeroCount },
    metaLeadSubmission: { count: async () => store.metaCounts.metaLeadSubmission },
    metaContactLink: { count: async () => store.metaCounts.metaContactLink },
    metaMessageLog: { count: async () => store.metaCounts.metaMessageLog },
    metaStagedDocument: { count: async () => store.metaCounts.metaStagedDocument },
};

const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: mockPrisma,
};

const metaConfigService = require("../services/meta-config.service");
const metaWebhookService = require("../services/meta-webhook.service");
const studentService = require("../services/student.service");

const SUPER_ADMIN = { id: "u-sa", userId: "u-sa", role: "SUPER_ADMIN", branchId: "br-1" };

describe("Phase 2B.2B: Pre-Migration Remediation & Concurrency Hardening", () => {
    beforeEach(() => {
        resetStore();
        process.env.DOCUMENT_ENCRYPTION_KEY = TEST_ENC_KEY;
        process.env.META_APP_SECRET = TEST_APP_SECRET;
        process.env.META_WEBHOOK_VERIFY_TOKEN = TEST_VERIFY_TOKEN;
    });

    it("1. Environment-secret readiness consistency: DB encryptedAppSecret/encryptedVerifyToken do NOT satisfy webhook readiness", async () => {
        const envWithoutWebhookSecrets = {
            NODE_ENV: "test",
            DOCUMENT_ENCRYPTION_KEY: TEST_ENC_KEY,
        };

        // Store DB appSecret + verifyToken + accessToken while env webhook secrets are MISSING
        const saved = await metaConfigService.upsertIntegrationConfig(
            SUPER_ADMIN,
            "FACEBOOK_LEADS",
            {
                defaultBranchId: "br-1",
                pageId: "123456",
                accessToken: "EAATestAccessToken_12345",
                appSecret: "db_only_secret_must_not_satisfy_readiness",
                verifyToken: "db_only_verify_must_not_satisfy_readiness",
                isEnabled: false,
            },
            { env: envWithoutWebhookSecrets }
        );

        assert.equal(saved.readiness.isReady, false);
        assert.equal(saved.readiness.webhookSecretConfigured, false);
        assert.equal(saved.readiness.webhookVerifyTokenConfigured, false);
        assert.equal(saved.readiness.webhookSecretSource, "ENV");
        assert.equal(saved.readiness.dbReservedAppSecretPresent, true);
        assert.equal(saved.readiness.dbReservedVerifyTokenPresent, true);
        assert.ok(saved.readiness.missingRequirements.includes("META_APP_SECRET"));
        assert.ok(saved.readiness.missingRequirements.includes("META_WEBHOOK_VERIFY_TOKEN"));

        // Attempt to enable MUST fail closed
        await assert.rejects(
            () =>
                metaConfigService.upsertIntegrationConfig(
                    SUPER_ADMIN,
                    "FACEBOOK_LEADS",
                    { isEnabled: true },
                    { env: envWithoutWebhookSecrets }
                ),
            (err) => err.statusCode === 400 && err.code === "INTEGRATION_NOT_READY"
        );

        // Internal credential resolver ignores DB-stored webhook secrets and returns env values (null when unset)
        const resolvedMissing = await metaConfigService.resolveDecryptedPlatformCredentials(
            "FACEBOOK_LEADS",
            { internalCaller: true, env: envWithoutWebhookSecrets }
        );
        assert.equal(resolvedMissing.accessToken, "EAATestAccessToken_12345");
        assert.equal(resolvedMissing.appSecret, null);
        assert.equal(resolvedMissing.verifyToken, null);

        // Once env secrets are set, readiness flips to true and resolver returns env secrets
        const envReady = {
            ...envWithoutWebhookSecrets,
            META_APP_SECRET: TEST_APP_SECRET,
            META_WEBHOOK_VERIFY_TOKEN: TEST_VERIFY_TOKEN,
        };
        const readyCheck = await metaConfigService.checkIntegrationReadiness(SUPER_ADMIN, { env: envReady });
        const fb = readyCheck.platforms.find((p) => p.platform === "FACEBOOK_LEADS");
        assert.equal(fb.isReady, true);

        const resolvedReady = await metaConfigService.resolveDecryptedPlatformCredentials(
            "FACEBOOK_LEADS",
            { internalCaller: true, env: envReady }
        );
        assert.equal(resolvedReady.appSecret, TEST_APP_SECRET);
        assert.equal(resolvedReady.verifyToken, TEST_VERIFY_TOKEN);
    });

    it("2. Atomic event claiming under simulated concurrency: 5 simultaneous workers -> strictly 1 claim succeeds", async () => {
        const ingested = await metaWebhookService.ingestVerifiedWebhookPayload(
            {
                object: "page",
                entry: [{ id: "p1", changes: [{ field: "leadgen", value: { leadgen_id: "race_1" } }] }],
            },
            { signatureVerified: true }
        );
        const eventId = ingested.events[0].id;
        store.yieldOnFind = true;

        const attempts = await Promise.allSettled(
            [1, 2, 3, 4, 5].map(() => metaWebhookService.claimEventForProcessing(eventId))
        );

        const fulfilled = attempts.filter((r) => r.status === "fulfilled");
        const rejected = attempts.filter((r) => r.status === "rejected");

        assert.equal(fulfilled.length, 1, "Exactly one concurrent worker must claim the event");
        assert.equal(rejected.length, 4, "Four losing workers must be rejected");
        for (const rej of rejected) {
            assert.equal(rej.reason.statusCode, 409);
            assert.equal(rej.reason.code, "EVENT_ALREADY_PROCESSING");
        }

        const row = store.events.get(eventId);
        assert.equal(row.status, "PROCESSING");
        assert.equal(row.attemptCount, 1);
        assert.ok(typeof row.lockToken === "string" && row.lockToken.length >= 16);
    });

    it("3. Expired PROCESSING lease recovery & strict lockToken fencing rejects stale worker completion and failure", async () => {
        const t0 = new Date("2026-12-24T10:00:00.000Z");
        const ingested = await metaWebhookService.ingestVerifiedWebhookPayload(
            {
                object: "whatsapp_business_account",
                entry: [{ id: "w1", changes: [{ field: "messages", value: { messages: [{ id: "wamid.FENCE_1" }] } }] }],
            },
            { signatureVerified: true }
        );
        const eventId = ingested.events[0].id;

        // Worker A claims at t0
        const claimA = await metaWebhookService.claimEventForProcessing(eventId, { now: t0 });
        assert.equal(claimA.attemptCount, 1);

        // Before lease expires (t0 + 60s), Worker B is rejected
        await assert.rejects(
            () =>
                metaWebhookService.claimEventForProcessing(eventId, {
                    now: new Date(t0.getTime() + 60_000),
                }),
            (err) => err.statusCode === 409 && err.code === "EVENT_ALREADY_PROCESSING"
        );

        // After lease expires (t0 + 6 minutes), Worker B atomically reclaims with a NEW lockToken
        const tExpired = new Date(t0.getTime() + 6 * 60_000);
        const claimB = await metaWebhookService.claimEventForProcessing(eventId, { now: tExpired });
        assert.equal(claimB.attemptCount, 2);
        assert.notEqual(claimB.lockToken, claimA.lockToken);

        // Stale Worker A wakes up and tries markEventProcessed -> MUST be rejected (409 STALE_EVENT_LEASE)
        await assert.rejects(
            () => metaWebhookService.markEventProcessed(eventId, { lockToken: claimA.lockToken }),
            (err) => err.statusCode === 409 && err.code === "STALE_EVENT_LEASE"
        );

        // Stale Worker A tries recordEventFailure -> MUST be rejected (409 STALE_EVENT_LEASE)
        await assert.rejects(
            () =>
                metaWebhookService.recordEventFailure(eventId, new Error("stale boom"), {
                    lockToken: claimA.lockToken,
                }),
            (err) => err.statusCode === 409 && err.code === "STALE_EVENT_LEASE"
        );

        // Missing lockToken is rejected
        await assert.rejects(
            () => metaWebhookService.markEventProcessed(eventId, {}),
            (err) => err.statusCode === 400 && err.code === "MISSING_LEASE_TOKEN"
        );

        // Active Worker B completes successfully with its current lockToken
        const done = await metaWebhookService.markEventProcessed(eventId, {
            lockToken: claimB.lockToken,
            now: new Date(tExpired.getTime() + 5000),
        });
        assert.equal(done.status, "PROCESSED");
        assert.equal(done.lockToken, null);
        assert.equal(done.lockedAt, null);
    });

    it("4. Concurrent manual retry allows strictly one transition and rejects stale concurrent retry with 409", async () => {
        const ingested = await metaWebhookService.ingestVerifiedWebhookPayload(
            {
                object: "page",
                entry: [{ id: "p1", changes: [{ field: "leadgen", value: { leadgen_id: "retry_race_1" } }] }],
            },
            { signatureVerified: true }
        );
        const eventId = ingested.events[0].id;

        // Move event to FAILED (5/5 exhausted)
        const row = store.events.get(eventId);
        row.status = "FAILED";
        row.attemptCount = 5;
        row.maxAttempts = 5;
        store.events.set(eventId, row);

        store.yieldOnFind = true;
        const [r1, r2] = await Promise.allSettled([
            metaWebhookService.retryWebhookEvent(SUPER_ADMIN, eventId, { extendMaxAttempts: true }),
            metaWebhookService.retryWebhookEvent(SUPER_ADMIN, eventId, { extendMaxAttempts: true }),
        ]);

        const ok = [r1, r2].filter((r) => r.status === "fulfilled");
        const fail = [r1, r2].filter((r) => r.status === "rejected");
        assert.equal(ok.length, 1);
        assert.equal(fail.length, 1);
        assert.equal(fail[0].reason.statusCode, 409);
        assert.equal(fail[0].reason.code, "CONCURRENT_STATE_CHANGE");

        const updated = store.events.get(eventId);
        assert.equal(updated.status, "RETRY_PENDING");
        assert.equal(updated.maxAttempts, 6);
        assert.equal(store.auditLogs.length, 1);
    });

    it("5. Atomic duplicate delivery tracking uses Prisma { increment: 1 } and never loses concurrent counts", async () => {
        const payload = {
            object: "page",
            entry: [{ id: "p1", changes: [{ field: "leadgen", value: { leadgen_id: "dup_burst_1" } }] }],
        };

        await metaWebhookService.ingestVerifiedWebhookPayload(payload, { signatureVerified: true });

        // Send 5 simultaneous duplicate deliveries
        const results = await Promise.all(
            [1, 2, 3, 4, 5].map(() =>
                metaWebhookService.ingestVerifiedWebhookPayload(payload, { signatureVerified: true })
            )
        );
        for (const res of results) {
            assert.equal(res.duplicateCount, 1);
            assert.equal(res.createdCount, 0);
        }

        // Verify every duplicate update used atomic { increment: 1 }
        assert.equal(store.deliveryCountOps.length, 5);
        for (const op of store.deliveryCountOps) {
            assert.deepEqual(op, { increment: 1 });
        }

        const stored = store.events.get(store.eventsByExtId.get("leadgen:dup_burst_1"));
        assert.equal(stored.deliveryCount, 6); // 1 initial + 5 concurrent duplicates
        assert.ok(stored.lastDuplicateAt instanceof Date);
    });

    it("6. Student permanent deletion is blocked when any of the 4 Meta relations exist", async () => {
        const cases = [
            ["metaLeadSubmission", /Meta lead submission\(s\)/],
            ["metaContactLink", /Meta contact link\(s\)/],
            ["metaMessageLog", /Meta message log\(s\)/],
            ["metaStagedDocument", /Meta staged document\(s\)/],
        ];

        for (const [modelKey, expectedPattern] of cases) {
            resetStore();
            store.students.set("stu-meta-1", { id: "stu-meta-1", firstName: "Meta", lastName: "Lead" });
            store.metaCounts[modelKey] = 1;

            await assert.rejects(
                () => studentService.deleteStudent("stu-meta-1"),
                (err) => {
                    assert.equal(err.statusCode, 409);
                    assert.equal(err.code, "CANNOT_DELETE_STUDENT_WITH_DEPENDENCIES");
                    assert.match(err.message, expectedPattern);
                    return true;
                }
            );
            assert.ok(store.students.has("stu-meta-1"), `Student with ${modelKey} must NOT be deleted`);
        }

        // Clean student with 0 dependencies (including 0 Meta rows) can still be deleted
        resetStore();
        store.students.set("stu-clean", { id: "stu-clean", firstName: "Clean", lastName: "Lead" });
        const deleted = await studentService.deleteStudent("stu-clean");
        assert.deepEqual(deleted, { id: "stu-clean", deleted: true });
        assert.equal(store.students.has("stu-clean"), false);
    });
});
