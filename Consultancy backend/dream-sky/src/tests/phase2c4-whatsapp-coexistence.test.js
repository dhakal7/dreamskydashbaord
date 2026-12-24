"use strict";

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET ||
    "test_access_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";
process.env.JWT_REFRESH_SECRET =
    process.env.JWT_REFRESH_SECRET ||
    "test_refresh_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";
process.env.DOCUMENT_ENCRYPTION_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const jwt = require("jsonwebtoken");

const store = {
    students: new Map(),
    contactLinks: new Map(),
    messageLogs: new Map(),
    commLogs: [],
    auditLogs: [],
    configs: new Map(),
    branches: new Map([["br-1", { id: "br-1", name: "Main Branch", isActive: true }]]),
    users: new Map([
        ["sa-1", { id: "sa-1", role: "SUPER_ADMIN", branchId: null, status: "ACTIVE", mustChangePassword: false }],
        ["ba-br1", { id: "ba-br1", role: "BRANCH_ADMIN", branchId: "br-1", status: "ACTIVE", mustChangePassword: false }],
        ["fd-br1", { id: "fd-br1", role: "FRONT_DESK", branchId: "br-1", status: "ACTIVE", mustChangePassword: false }],
        ["co-br1", { id: "co-br1", role: "COUNSELOR", branchId: "br-1", status: "ACTIVE", mustChangePassword: false }],
        ["co-br2", { id: "co-br2", role: "COUNSELOR", branchId: "br-2", status: "ACTIVE", mustChangePassword: false }],
        ["stu-u1", { id: "stu-u1", role: "STUDENT", branchId: null, status: "ACTIVE", mustChangePassword: false }],
        ["tchr-1", { id: "tchr-1", role: "TEACHER", branchId: "br-1", status: "ACTIVE", mustChangePassword: false }],
    ]),
    idSeq: 1,
};

function nextId(prefix) {
    store.idSeq += 1;
    return `${prefix}-${store.idSeq}`;
}

function hydrateStudent(id) {
    const s = store.students.get(id);
    if (!s) return null;
    return {
        ...s,
        assignedCounselor: s.assignedCounselorId ? store.users.get(s.assignedCounselorId) || null : null,
    };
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
            if (cond.contains !== undefined) {
                const hay = String(row[k] || "").toLowerCase();
                if (!hay.includes(String(cond.contains || "").toLowerCase())) return false;
            }
            if (cond.equals !== undefined && row[k] !== cond.equals) return false;
        } else if (cond !== undefined && row[k] !== cond) {
            return false;
        }
    }
    return true;
}

const prismaMock = {
    user: { findUnique: async ({ where }) => store.users.get(where.id) || null },
    branch: { findUnique: async ({ where }) => store.branches.get(where.id) || null },
    student: {
        findUnique: async ({ where }) => hydrateStudent(where.id),
        findMany: async ({ where }) =>
            Array.from(store.students.values())
                .filter((s) => matchSimple(s, where))
                .map((s) => hydrateStudent(s.id)),
        create: async ({ data }) => {
            const row = { id: nextId("stu"), ...data, createdAt: new Date(), updatedAt: new Date() };
            store.students.set(row.id, row);
            return hydrateStudent(row.id);
        },
    },
    metaContactLink: {
        findUnique: async ({ where }) => {
            const { platform, externalUserId } = where.platform_externalUserId;
            return store.contactLinks.get(`${platform}:${externalUserId}`) || null;
        },
    },
    metaMessageLog: {
        findUnique: async ({ where }) => store.messageLogs.get(where.externalMessageId) || null,
        findMany: async ({ where }) =>
            Array.from(store.messageLogs.values())
                .filter((m) => (!where.studentId || m.studentId === where.studentId) && (!where.platform || m.platform === where.platform))
                .sort((a, b) => a.createdAt - b.createdAt),
        create: async ({ data }) => {
            const row = { id: nextId("mml"), ...data, createdAt: new Date(), updatedAt: new Date() };
            store.messageLogs.set(row.externalMessageId, row);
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
    metaIntegrationConfig: {
        findUnique: async ({ where }) => store.configs.get(where.platform) || null,
        create: async ({ data }) => {
            const row = { id: nextId("cfg"), ...data, createdAt: new Date(), updatedAt: new Date() };
            store.configs.set(row.platform, row);
            return row;
        },
        update: async ({ where, data }) => {
            const cur = store.configs.get(where.platform);
            const next = { ...cur, ...data, updatedAt: new Date() };
            store.configs.set(where.platform, next);
            return next;
        },
    },
    auditLog: {
        create: async ({ data }) => {
            store.auditLogs.push(data);
            return data;
        },
    },
    $transaction: async (fn) => fn(prismaMock),
};

const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: prismaMock,
};

const metaWebhookService = require("../services/meta-webhook.service");
const metaConfigService = require("../services/meta-config.service");
const whatsappCloud = require("../services/whatsapp-cloud.service");
const { runMetaWebhookRetrySweep } = require("../scripts/retry-meta-webhooks");
const metaIntegrationRoutes = require("../routes/meta-integration.routes");

function signToken(userId) {
    const u = store.users.get(userId);
    return jwt.sign({ userId: u.id, role: u.role, branchId: u.branchId }, process.env.JWT_ACCESS_SECRET, { expiresIn: "1h" });
}

function makeRequest(server, method, path, { token, body } = {}) {
    const addr = server.address();
    return new Promise((resolve, reject) => {
        const payload = body !== undefined ? JSON.stringify(body) : null;
        const req = http.request(
            {
                hostname: "127.0.0.1",
                port: addr.port,
                path,
                method,
                headers: {
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
                },
            },
            (res) => {
                let raw = "";
                res.on("data", (c) => (raw += c));
                res.on("end", () => {
                    let json = null;
                    try {
                        json = raw ? JSON.parse(raw) : null;
                    } catch {
                        // ignore
                    }
                    resolve({ status: res.statusCode, body: json });
                });
            }
        );
        req.on("error", reject);
        if (payload) req.write(payload);
        req.end();
    });
}

describe("WhatsApp Coexistence — smb_message_echoes, Config IDs & Thread/Reply API", () => {
    let server;

    before(async () => {
        const app = express();
        app.use(express.json());
        app.use("/api/integrations/meta", metaIntegrationRoutes);
        app.use((err, _req, res, _next) => {
            res.status(err.statusCode || 500).json({
                success: false,
                error: { code: err.code || "INTERNAL_ERROR", message: err.message },
            });
        });
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    });

    after(async () => {
        if (server) await new Promise((resolve) => server.close(resolve));
    });

    beforeEach(() => {
        store.students.clear();
        store.contactLinks.clear();
        store.messageLogs.clear();
        store.commLogs = [];
        store.auditLogs = [];
        store.configs.clear();
    });

    it("extracts smb_message_echoes webhook descriptors with wa_echo:<id> dedup key", () => {
        const extracted = metaWebhookService.extractWebhookEvents({
            object: "whatsapp_business_account",
            entry: [
                {
                    id: "waba-1",
                    changes: [
                        {
                            field: "smb_message_echoes",
                            value: {
                                message_echoes: [
                                    {
                                        id: "wamid.echo.1",
                                        from: "9779800000000",
                                        to: "9779841234567",
                                        type: "text",
                                        text: { body: "Reply from phone" },
                                    },
                                ],
                            },
                        },
                    ],
                },
            ],
        });

        assert.equal(extracted.length, 1);
        assert.equal(extracted[0].platform, "WHATSAPP_CLOUD");
        assert.equal(extracted[0].eventType, "smb_message_echoes");
        assert.equal(extracted[0].externalEventId, "wa_echo:wamid.echo.1");
    });

    it("syncs matched smb_message_echoes into OUTBOUND CommunicationLog & MetaMessageLog with idempotency and zero duplicates", async () => {
        store.students.set("stu-co1", {
            id: "stu-co1",
            firstName: "Asha",
            lastName: "Rai",
            phone: "9841234567",
            assignedCounselorId: "co-br1",
            academicBackground: { branchId: "br-1" },
        });
        store.contactLinks.set("WHATSAPP_CLOUD:9779841234567", {
            id: "mcl-1",
            platform: "WHATSAPP_CLOUD",
            externalUserId: "9779841234567",
            studentId: "stu-co1",
            branchId: "br-1",
            serviceWindowExpiresAt: new Date(Date.now() + 3600_000),
        });

        const evt = {
            id: "wevt-echo-1",
            eventType: "smb_message_echoes",
            payload: {
                message_echo: {
                    id: "wamid.echo.matched",
                    from: "9779800000000",
                    to: "9779841234567",
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: "text",
                    text: { body: "Hi Asha, I sent your offer checklist." },
                },
            },
        };

        const first = await whatsappCloud.processWhatsAppEchoMessage(evt, { prismaClient: prismaMock });
        assert.equal(first.status, "echo_logged");
        assert.equal(first.matchedBy, "meta_contact_link");
        assert.equal(first.studentId, "stu-co1");
        assert.equal(store.students.size, 1);
        assert.equal(store.commLogs.length, 1);
        assert.equal(store.commLogs[0].channel, "WHATSAPP");
        assert.equal(store.commLogs[0].direction, "OUTBOUND");
        assert.match(store.commLogs[0].content, /WhatsApp Business App reply/);
        assert.equal(store.messageLogs.get("wamid.echo.matched").rawMetadata.source, "smb_message_echoes");

        // Idempotent second run
        const second = await whatsappCloud.processWhatsAppEchoMessage(evt, { prismaClient: prismaMock });
        assert.equal(second.status, "already_processed");
        assert.equal(second.duplicate, true);
        assert.equal(store.commLogs.length, 1);
    });

    it("logs unmatched smb_message_echoes without creating any stray Student record", async () => {
        const res = await whatsappCloud.processWhatsAppEchoMessage(
            {
                id: "wevt-echo-unmatched",
                payload: {
                    message_echo: {
                        id: "wamid.echo.unmatched",
                        to: "9779811112222",
                        type: "text",
                        text: { body: "Personal check-in" },
                    },
                },
            },
            { prismaClient: prismaMock }
        );

        assert.equal(res.status, "echo_unmatched_logged");
        assert.equal(res.studentId, null);
        assert.equal(store.students.size, 0, "must never create a stray student from mobile echo");
        assert.equal(store.commLogs.length, 0);
        assert.equal(store.messageLogs.get("wamid.echo.unmatched").rawMetadata.unmatched, true);
    });

    it("retry-meta-webhooks cron runner dispatches smb_message_echoes through whatsappProcessor", async () => {
        const dispatched = [];
        const summary = await runMetaWebhookRetrySweep({
            prismaClient: {
                metaWebhookEvent: {
                    findMany: async () => [
                        { id: "evt-echo-retry", platform: "WHATSAPP_CLOUD", eventType: "smb_message_echoes", status: "FAILED", attemptCount: 1, maxAttempts: 5 },
                    ],
                    updateMany: async () => ({ count: 1 }),
                },
            },
            whatsappProcessor: async (id) => {
                dispatched.push(id);
                return { ok: true };
            },
            leadProcessor: async () => ({ ok: true }),
        });

        assert.deepEqual(dispatched, ["evt-echo-retry"]);
        assert.deepEqual(summary, { processed: 1, succeeded: 1, failed: 0, skipped: 0 });
    });

    it("persists wabaId, phoneNumberId, and coexistence settings while keeping accessToken masked", async () => {
        const secret = "EAAG_coexist_token_never_expose_123";
        const saved = await metaConfigService.upsertIntegrationConfig(
            { id: "sa-1", role: "SUPER_ADMIN" },
            "WHATSAPP_CLOUD",
            {
                wabaId: "123456789012345",
                phoneNumberId: "987654321098765",
                defaultBranchId: "br-1",
                accessToken: secret,
                settings: { coexistenceEnabled: true, embeddedSignupAppId: "app-9988" },
            },
            {
                prismaClient: prismaMock,
                env: { NODE_ENV: "test", DOCUMENT_ENCRYPTION_KEY: process.env.DOCUMENT_ENCRYPTION_KEY },
            }
        );

        assert.equal(saved.wabaId, "123456789012345");
        assert.equal(saved.phoneNumberId, "987654321098765");
        assert.equal(saved.settings.coexistenceEnabled, true);
        assert.equal(saved.settings.embeddedSignupAppId, "app-9988");
        assert.equal(saved.hasAccessToken, true);
        assert.equal(JSON.stringify(saved).includes(secret), false);
    });

    it("serves scoped WhatsApp thread (with isEcho flags) and enforces RBAC across roles", async () => {
        store.students.set("stu-co1", {
            id: "stu-co1",
            firstName: "Asha",
            lastName: "Rai",
            phone: "+9779841234567",
            assignedCounselorId: "co-br1",
            academicBackground: { branchId: "br-1" },
        });
        store.contactLinks.set("WHATSAPP_CLOUD:9779841234567", {
            platform: "WHATSAPP_CLOUD",
            externalUserId: "9779841234567",
            studentId: "stu-co1",
            serviceWindowExpiresAt: new Date(Date.now() + 3600_000),
        });
        store.messageLogs.set("m-in", {
            id: "mml-1",
            externalMessageId: "m-in",
            studentId: "stu-co1",
            platform: "WHATSAPP_CLOUD",
            direction: "INBOUND",
            messageType: "text",
            body: "Hi!",
            deliveryStatus: "RECEIVED",
            rawMetadata: {},
            createdAt: new Date("2026-12-24T10:00:00Z"),
        });
        store.messageLogs.set("m-echo", {
            id: "mml-2",
            externalMessageId: "m-echo",
            studentId: "stu-co1",
            platform: "WHATSAPP_CLOUD",
            direction: "OUTBOUND",
            messageType: "text",
            body: "Hello from Business App",
            deliveryStatus: "SENT",
            rawMetadata: { source: "smb_message_echoes" },
            createdAt: new Date("2026-12-24T10:05:00Z"),
        });

        const ok = await makeRequest(server, "GET", "/api/integrations/meta/whatsapp/students/stu-co1/thread", {
            token: signToken("co-br1"),
        });
        assert.equal(ok.status, 200);
        assert.equal(ok.body.data.serviceWindowOpen, true);
        assert.equal(ok.body.data.messages.length, 2);
        assert.equal(ok.body.data.messages[0].isEcho, false);
        assert.equal(ok.body.data.messages[1].isEcho, true);

        // Other counselor & non-staff strictly denied
        const otherCo = await makeRequest(server, "GET", "/api/integrations/meta/whatsapp/students/stu-co1/thread", {
            token: signToken("co-br2"),
        });
        assert.equal(otherCo.status, 403);
        const stu = await makeRequest(server, "GET", "/api/integrations/meta/whatsapp/students/stu-co1/thread", {
            token: signToken("stu-u1"),
        });
        assert.equal(stu.status, 403);
        const tchr = await makeRequest(server, "GET", "/api/integrations/meta/whatsapp/students/stu-co1/thread", {
            token: signToken("tchr-1"),
        });
        assert.equal(tchr.status, 403);
    });
});
