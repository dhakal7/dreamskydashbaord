"use strict";

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET || "test_jwt_access_secret_phase2b2_minimum_32_chars";
process.env.JWT_REFRESH_SECRET =
    process.env.JWT_REFRESH_SECRET || "test_jwt_refresh_secret_phase2b2_minimum_32_chars";

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const TEST_ENC_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ALT_ENC_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const TEST_APP_SECRET = "phase2b2_meta_app_secret_never_expose_998877";
const TEST_VERIFY_TOKEN = "phase2b2_meta_verify_token_never_expose_112233";

// ─── In-Memory Mocked Prisma Store (ZERO Database Connections) ────────────────
const state = {
    configs: new Map(), // platform -> row
    events: new Map(),  // id -> row
    eventsByExtId: new Map(), // externalEventId -> id
    auditLogs: [],
    branches: new Map([
        ["branch-hq", { id: "branch-hq", name: "Kathmandu HQ", isActive: true }],
        ["branch-inactive", { id: "branch-inactive", name: "Closed Branch", isActive: false }],
    ]),
    users: new Map([
        ["u-sa", { id: "u-sa", role: "SUPER_ADMIN", status: "ACTIVE", branchId: "branch-hq" }],
        ["u-ba", { id: "u-ba", role: "BRANCH_ADMIN", status: "ACTIVE", branchId: "branch-hq" }],
        ["u-fd", { id: "u-fd", role: "FRONT_DESK", status: "ACTIVE", branchId: "branch-hq" }],
        ["u-co", { id: "u-co", role: "COUNSELOR", status: "ACTIVE", branchId: "branch-hq" }],
        ["u-te", { id: "u-te", role: "TEACHER", status: "ACTIVE", branchId: "branch-hq" }],
        ["u-st", { id: "u-st", role: "STUDENT", status: "ACTIVE", branchId: "branch-hq" }],
        ["u-ra", { id: "u-ra", role: "REFERRAL_AGENT", status: "ACTIVE", branchId: "branch-hq" }],
    ]),
    simulateEventDbFailure: false,
    idSeq: 1,
};

function nextId(prefix) {
    state.idSeq += 1;
    return `${prefix}_${state.idSeq}`;
}

function resetState() {
    state.configs.clear();
    state.events.clear();
    state.eventsByExtId.clear();
    state.auditLogs.length = 0;
    state.simulateEventDbFailure = false;
}

function applyPrismaDataPatch(row, data) {
    const next = { ...row };
    for (const [k, v] of Object.entries(data || {})) {
        if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && typeof v.increment === "number") {
            next[k] = (next[k] || 0) + v.increment;
        } else {
            next[k] = v;
        }
    }
    next.updatedAt = new Date();
    return next;
}

function matchesPrismaCondition(val, cond) {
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

function matchesEventWhere(row, where = {}) {
    if (!where || typeof where !== "object") return true;
    for (const [key, cond] of Object.entries(where)) {
        if (key === "OR") {
            if (!Array.isArray(cond) || !cond.some((sub) => matchesEventWhere(row, sub))) return false;
            continue;
        }
        if (key === "AND") {
            if (!Array.isArray(cond) || !cond.every((sub) => matchesEventWhere(row, sub))) return false;
            continue;
        }
        if (!matchesPrismaCondition(row[key], cond)) return false;
    }
    return true;
}

const mockPrisma = {
    $connect: async () => {},
    $disconnect: async () => {},
    $transaction: async (arg) => (typeof arg === "function" ? arg(mockPrisma) : Promise.all(arg)),
    user: {
        findUnique: async ({ where }) => state.users.get(where.id) || null,
        update: async ({ where, data }) => {
            const u = state.users.get(where.id);
            return u ? { ...u, ...data } : null;
        },
    },
    branch: {
        findUnique: async ({ where }) => state.branches.get(where.id) || null,
    },
    auditLog: {
        create: async ({ data }) => {
            const entry = { id: nextId("audit"), timestamp: new Date(), ...data };
            state.auditLogs.push(entry);
            return entry;
        },
    },
    metaIntegrationConfig: {
        findMany: async () =>
            Array.from(state.configs.values()).sort((a, b) => a.platform.localeCompare(b.platform)),
        findUnique: async ({ where }) => state.configs.get(where.platform) || null,
        create: async ({ data }) => {
            const now = new Date();
            const row = {
                id: nextId("mcfg"),
                createdAt: now,
                updatedAt: now,
                ...data,
            };
            state.configs.set(row.platform, row);
            return { ...row };
        },
        update: async ({ where, data }) => {
            const existing = state.configs.get(where.platform);
            if (!existing) throw new Error("Config not found");
            const updated = { ...existing, ...data, updatedAt: new Date() };
            state.configs.set(where.platform, updated);
            return { ...updated };
        },
    },
    metaWebhookEvent: {
        create: async ({ data }) => {
            if (state.simulateEventDbFailure) {
                const dbErr = new Error("Connection terminated unexpectedly (access_token=EAA_LEAK_TEST_999)");
                dbErr.code = "P1001";
                throw dbErr;
            }
            if (state.eventsByExtId.has(data.externalEventId)) {
                const dupErr = new Error("Unique constraint failed on externalEventId");
                dupErr.code = "P2002";
                throw dupErr;
            }
            const now = new Date();
            const row = {
                id: nextId("mevt"),
                createdAt: now,
                updatedAt: now,
                lastDuplicateAt: null,
                nextRetryAt: null,
                lockedAt: null,
                processedAt: null,
                lastErrorCode: null,
                lastErrorMessage: null,
                branchId: null,
                ...data,
            };
            state.events.set(row.id, row);
            state.eventsByExtId.set(row.externalEventId, row.id);
            return { ...row };
        },
        findUnique: async ({ where }) => {
            if (where.id) {
                const r = state.events.get(where.id);
                return r ? { ...r } : null;
            }
            if (where.externalEventId) {
                const id = state.eventsByExtId.get(where.externalEventId);
                const r = id ? state.events.get(id) : null;
                return r ? { ...r } : null;
            }
            return null;
        },
        update: async ({ where, data }) => {
            const existing = state.events.get(where.id);
            if (!existing) throw new Error("Event not found");
            const updated = applyPrismaDataPatch(existing, data);
            state.events.set(where.id, updated);
            return { ...updated };
        },
        updateMany: async ({ where, data }) => {
            let count = 0;
            for (const [id, row] of state.events.entries()) {
                if (matchesEventWhere(row, where)) {
                    state.events.set(id, applyPrismaDataPatch(row, data));
                    count += 1;
                }
            }
            return { count };
        },
        findMany: async ({ where, skip = 0, take = 20 } = {}) => {
            const all = Array.from(state.events.values())
                .filter((r) => matchesEventWhere(r, where))
                .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
            return all.slice(skip, skip + take).map((r) => ({ ...r }));
        },
        count: async ({ where } = {}) =>
            Array.from(state.events.values()).filter((r) => matchesEventWhere(r, where)).length,
    },
};

const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: mockPrisma,
};

process.env.DOCUMENT_ENCRYPTION_KEY = TEST_ENC_KEY;
process.env.META_APP_SECRET = TEST_APP_SECRET;
process.env.META_WEBHOOK_VERIFY_TOKEN = TEST_VERIFY_TOKEN;

const app = require("../app");
const {
    authorizeDisposableSession,
    revokeDisposableSession,
} = require("../middleware/api-mutation-gate");
const { signAccessToken } = require("../utils/jwt.util");
const metaConfigService = require("../services/meta-config.service");
const metaWebhookService = require("../services/meta-webhook.service");

function signWebhookPayload(rawJson, secret = TEST_APP_SECRET) {
    return (
        "sha256=" +
        crypto.createHmac("sha256", secret).update(Buffer.from(rawJson, "utf8")).digest("hex")
    );
}

function tokenForRole(role, extra = {}) {
    const userMap = {
        SUPER_ADMIN: "u-sa",
        BRANCH_ADMIN: "u-ba",
        FRONT_DESK: "u-fd",
        COUNSELOR: "u-co",
        TEACHER: "u-te",
        STUDENT: "u-st",
        REFERRAL_AGENT: "u-ra",
    };
    return signAccessToken({
        userId: userMap[role],
        id: userMap[role],
        role,
        branchId: "branch-hq",
        ...extra,
    });
}

describe("Phase 2B.2: Durable Meta Integration Foundation", () => {
    let server;
    let baseUrl;

    before(async () => {
        authorizeDisposableSession({
            sessionToken: "phase2b2-durable-foundation-test",
            targetPort: "5433",
            targetDatabase: "dreamsky_test_disposable",
        });
        await new Promise((resolve) => {
            server = http.createServer(app);
            server.listen(0, "127.0.0.1", () => {
                const { port } = server.address();
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    after(async () => {
        revokeDisposableSession();
        await new Promise((resolve) => server.close(resolve));
    });

    beforeEach(() => {
        resetState();
        process.env.DOCUMENT_ENCRYPTION_KEY = TEST_ENC_KEY;
        process.env.META_APP_SECRET = TEST_APP_SECRET;
        process.env.META_WEBHOOK_VERIFY_TOKEN = TEST_VERIFY_TOKEN;
    });

    it("1. Schema & Migration SQL artifacts contain all 6 additive models and zero destructive DDL", () => {
        const schemaFile = path.resolve(__dirname, "../../prisma/schema.prisma");
        const migrationFile = path.resolve(
            __dirname,
            "../../prisma/migrations/20261224_phase2b2_meta_integration_foundation/migration.sql"
        );

        const schemaText = fs.readFileSync(schemaFile, "utf8");
        const sqlText = fs.readFileSync(migrationFile, "utf8");

        for (const modelName of [
            "MetaIntegrationConfig",
            "MetaWebhookEvent",
            "MetaLeadSubmission",
            "MetaContactLink",
            "MetaMessageLog",
            "MetaStagedDocument",
        ]) {
            assert.match(schemaText, new RegExp(`model\\s+${modelName}\\s+\\{`), `Missing model ${modelName}`);
            assert.match(
                sqlText,
                new RegExp(`CREATE TABLE IF NOT EXISTS "${modelName}"`),
                `Missing additive CREATE TABLE for ${modelName}`
            );
        }

        // Verify optional Student(phone) index and CommunicationChannel.INSTAGRAM
        assert.match(schemaText, /@@index\(\[phone\]\)/);
        assert.match(sqlText, /CREATE INDEX IF NOT EXISTS "Student_phone_idx" ON "Student"\("phone"\);/);
        assert.match(sqlText, /ALTER TYPE "CommunicationChannel" ADD VALUE IF NOT EXISTS 'INSTAGRAM';/);

        // Verify ZERO destructive SQL commands
        assert.doesNotMatch(sqlText, /\b(DROP\s+TABLE|DROP\s+COLUMN|TRUNCATE|DELETE\s+FROM)\b/i);
    });

    it("2. AES-256-GCM encryption/decryption round-trips, detects tampering, and fails closed when key is unavailable", () => {
        const secretToken = "EAABsbCS1iHgBO_super_secret_meta_system_user_token_12345";
        const envelope = metaConfigService.encryptSecretString(secretToken);

        assert.ok(envelope.startsWith("enc:v1:"));
        assert.ok(!envelope.includes(secretToken));

        const decrypted = metaConfigService.decryptSecretString(envelope);
        assert.equal(decrypted, secretToken);

        // Wrong key fails closed
        assert.throws(
            () =>
                metaConfigService.decryptSecretString(envelope, {
                    NODE_ENV: "test",
                    DOCUMENT_ENCRYPTION_KEY: ALT_ENC_KEY,
                }),
            (err) => err.statusCode === 500 && err.code === "CREDENTIAL_DECRYPTION_FAILED"
        );

        // Tampered auth-tag / ciphertext fails closed
        const tampered = envelope.slice(0, -4) + (envelope.endsWith("AAAA") ? "BBBB" : "AAAA");
        assert.throws(
            () => metaConfigService.decryptSecretString(tampered),
            (err) => err.statusCode === 500 && err.code === "CREDENTIAL_DECRYPTION_FAILED"
        );

        // Missing DOCUMENT_ENCRYPTION_KEY fails closed EVEN in test/development (no plaintext fallback!)
        delete process.env.DOCUMENT_ENCRYPTION_KEY;
        assert.throws(
            () => metaConfigService.encryptSecretString(secretToken),
            (err) => err.statusCode === 503 && err.code === "ENCRYPTION_NOT_CONFIGURED"
        );
        assert.throws(
            () => metaConfigService.decryptSecretString(envelope),
            (err) => err.statusCode === 503 && err.code === "ENCRYPTION_NOT_CONFIGURED"
        );

        // Malformed key fails closed
        process.env.DOCUMENT_ENCRYPTION_KEY = "not_64_hex_chars";
        assert.throws(
            () => metaConfigService.encryptSecretString(secretToken),
            (err) => err.statusCode === 503 && err.code === "ENCRYPTION_CONFIG_INVALID"
        );
    });

    it("3. RBAC: blocks unauthenticated (401), temporary-password, and all non-SUPER_ADMIN roles (403) on /api/integrations/meta/*", async () => {
        const endpoints = [
            ["GET", "/api/integrations/meta/config"],
            ["GET", "/api/integrations/meta/config/FACEBOOK_LEADS"],
            ["PUT", "/api/integrations/meta/config/FACEBOOK_LEADS"],
            ["POST", "/api/integrations/meta/config/FACEBOOK_LEADS/rotate-credentials"],
            ["GET", "/api/integrations/meta/readiness"],
            ["GET", "/api/integrations/meta/events"],
            ["GET", "/api/integrations/meta/events/evt-1"],
            ["POST", "/api/integrations/meta/events/evt-1/retry"],
        ];

        // Unauthenticated -> 401
        for (const [method, urlPath] of endpoints) {
            const res = await fetch(`${baseUrl}${urlPath}`, { method });
            assert.equal(res.status, 401, `Unauthenticated ${method} ${urlPath} must return 401`);
        }

        // SUPER_ADMIN with mustChangePassword: true -> 403 PASSWORD_CHANGE_REQUIRED
        const tempPassToken = tokenForRole("SUPER_ADMIN", { mustChangePassword: true });
        const tempRes = await fetch(`${baseUrl}/api/integrations/meta/config`, {
            headers: { Authorization: `Bearer ${tempPassToken}` },
        });
        assert.equal(tempRes.status, 403);
        assert.equal((await tempRes.json()).code, "PASSWORD_CHANGE_REQUIRED");

        // All 6 non-SUPER_ADMIN roles (including BRANCH_ADMIN) -> 403 INSUFFICIENT_ROLE
        for (const role of [
            "BRANCH_ADMIN",
            "FRONT_DESK",
            "COUNSELOR",
            "TEACHER",
            "STUDENT",
            "REFERRAL_AGENT",
        ]) {
            const token = tokenForRole(role);
            for (const [method, urlPath] of endpoints) {
                const res = await fetch(`${baseUrl}${urlPath}`, {
                    method,
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json",
                    },
                    body: ["PUT", "POST"].includes(method) ? JSON.stringify({}) : undefined,
                });
                assert.equal(res.status, 403, `${role} on ${method} ${urlPath} must receive 403`);
                assert.equal((await res.json()).code, "INSUFFICIENT_ROLE");
            }
        }
    });

    it("4. SUPER_ADMIN config upsert, readiness gate, credential rotation, AuditLog redaction, and internal-only decryption", async () => {
        const saToken = tokenForRole("SUPER_ADMIN");
        const rawTokenV1 = "EAAMetaSystemToken_V1_SecretValue_9001";
        const rawTokenV2 = "EAAMetaSystemToken_V2_RotatedSecret_9002";

        // Cannot enable FACEBOOK_LEADS before required fields (pageId, defaultBranchId, accessToken) exist
        const prematureEnable = await fetch(`${baseUrl}/api/integrations/meta/config/FACEBOOK_LEADS`, {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${saToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ isEnabled: true }),
        });
        assert.equal(prematureEnable.status, 400);
        assert.equal((await prematureEnable.json()).code, "INTEGRATION_NOT_READY");

        // Configure FACEBOOK_LEADS with encrypted accessToken
        const upsertRes = await fetch(`${baseUrl}/api/integrations/meta/config/FACEBOOK_LEADS`, {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${saToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                defaultBranchId: "branch-hq",
                pageId: "1092837465",
                accessToken: rawTokenV1,
                isEnabled: true,
                formFieldMappings: { full_name: "name", phone_number: "phone" },
            }),
        });
        assert.equal(upsertRes.status, 200);
        const upsertBody = await upsertRes.json();
        const cfgV1 = upsertBody.data;
        assert.equal(cfgV1.platform, "FACEBOOK_LEADS");
        assert.equal(cfgV1.isEnabled, true);
        assert.equal(cfgV1.hasAccessToken, true);
        assert.equal(cfgV1.tokenKeyVersion, 1);
        assert.equal(cfgV1.readiness.isReady, true);

        // Response MUST NEVER contain plaintext or encrypted envelope
        const serializedV1 = JSON.stringify(upsertBody);
        assert.ok(!serializedV1.includes(rawTokenV1));
        assert.ok(!serializedV1.includes("enc:v1:"));
        assert.equal(cfgV1.encryptedAccessToken, undefined);

        // Stored DB row IS encrypted with AES-256-GCM
        const dbRowV1 = state.configs.get("FACEBOOK_LEADS");
        assert.ok(dbRowV1.encryptedAccessToken.startsWith("enc:v1:"));
        assert.ok(!dbRowV1.encryptedAccessToken.includes(rawTokenV1));

        // Rotate credentials -> version increments to 2, fingerprint changes, AuditLog written cleanly
        const rotateRes = await fetch(
            `${baseUrl}/api/integrations/meta/config/FACEBOOK_LEADS/rotate-credentials`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${saToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ accessToken: rawTokenV2 }),
            }
        );
        assert.equal(rotateRes.status, 200);
        const cfgV2 = (await rotateRes.json()).data;
        assert.equal(cfgV2.tokenKeyVersion, 2);
        assert.notEqual(cfgV2.tokenFingerprint, cfgV1.tokenFingerprint);

        // Offline readiness check performs ZERO external network calls and verifies decryptability
        const readyRes = await fetch(`${baseUrl}/api/integrations/meta/readiness`, {
            headers: { Authorization: `Bearer ${saToken}` },
        });
        assert.equal(readyRes.status, 200);
        const readyData = (await readyRes.json()).data;
        assert.equal(readyData.externalNetworkCallsPerformed, false);
        assert.equal(readyData.encryptionConfigured, true);
        const fbReady = readyData.platforms.find((p) => p.platform === "FACEBOOK_LEADS");
        assert.equal(fbReady.isReady, true);
        assert.equal(fbReady.credentialsDecryptable, true);

        // Internal-only decryption guard blocks non-internal callers and decrypts rotated token for internal callers
        await assert.rejects(
            () => metaConfigService.resolveDecryptedPlatformCredentials("FACEBOOK_LEADS"),
            (err) => err.statusCode === 403 && err.code === "INTERNAL_ONLY"
        );
        const internalCreds = await metaConfigService.resolveDecryptedPlatformCredentials(
            "FACEBOOK_LEADS",
            { internalCaller: true }
        );
        assert.equal(internalCreds.accessToken, rawTokenV2);

        // AuditLog entries contain zero plaintext tokens or ciphertexts
        assert.equal(state.auditLogs.length, 2);
        const auditDump = JSON.stringify(state.auditLogs);
        assert.ok(!auditDump.includes(rawTokenV1));
        assert.ok(!auditDump.includes(rawTokenV2));
        assert.ok(!auditDump.includes("enc:v1:"));
    });

    it("5. Durable webhook persistence, multi-platform extraction, duplicate idempotency, and 503 on DB failure", async () => {
        // Unverified direct service call MUST fail closed
        await assert.rejects(
            () =>
                metaWebhookService.ingestVerifiedWebhookPayload(
                    { object: "page", entry: [] },
                    { signatureVerified: false }
                ),
            (err) => err.statusCode === 401 && err.code === "UNVERIFIED_WEBHOOK_REQUEST"
        );

        // 5A. Facebook + Instagram Lead Ads batch payload
        const leadAdsRaw = JSON.stringify({
            object: "page",
            entry: [
                {
                    id: "page_101",
                    changes: [
                        {
                            field: "leadgen",
                            value: {
                                leadgen_id: "900011112222",
                                form_id: "form_fb_1",
                                ad_id: "ad_1",
                                platform: "fb",
                                field_data: [{ name: "phone_number", values: ["+9779801234567"] }],
                            },
                        },
                        {
                            field: "leadgen",
                            value: {
                                leadgen_id: "900011113333",
                                form_id: "form_ig_1",
                                ad_id: "ad_2",
                                platform: "ig",
                            },
                        },
                    ],
                },
            ],
        });

        const res1 = await fetch(`${baseUrl}/api/webhooks/meta`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Hub-Signature-256": signWebhookPayload(leadAdsRaw),
            },
            body: leadAdsRaw,
        });
        assert.equal(res1.status, 200);
        const body1 = await res1.json();
        assert.deepEqual(body1.data, { received: 2, persisted: 2, duplicates: 0 });
        assert.equal(state.events.size, 2);

        // 5B. Re-delivering exact same webhook is idempotent AND increments deliveryCount (not silently discarded!)
        const resDup = await fetch(`${baseUrl}/api/webhooks/meta`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Hub-Signature-256": signWebhookPayload(leadAdsRaw),
            },
            body: leadAdsRaw,
        });
        assert.equal(resDup.status, 200);
        const bodyDup = await resDup.json();
        assert.deepEqual(bodyDup.data, { received: 2, persisted: 0, duplicates: 2 });
        assert.equal(state.events.size, 2);

        const fbStored = state.events.get(state.eventsByExtId.get("leadgen:900011112222"));
        const igStored = state.events.get(state.eventsByExtId.get("leadgen:900011113333"));
        assert.equal(fbStored.platform, "FACEBOOK_LEADS");
        assert.equal(fbStored.status, "RECEIVED");
        assert.equal(fbStored.deliveryCount, 2);
        assert.ok(fbStored.lastDuplicateAt instanceof Date);
        assert.equal(igStored.platform, "INSTAGRAM_LEADS");
        assert.equal(igStored.deliveryCount, 2);

        // 5C. WhatsApp Cloud API (message + delivery status) & Instagram DM webhook extraction
        const waRaw = JSON.stringify({
            object: "whatsapp_business_account",
            entry: [
                {
                    id: "waba_1",
                    changes: [
                        {
                            field: "messages",
                            value: {
                                contacts: [{ wa_id: "9779801234567", profile: { name: "Aarav Sharma" } }],
                                messages: [
                                    {
                                        id: "wamid.HBgMOTc3OTgwMTIzNDU2Nw==",
                                        from: "9779801234567",
                                        type: "text",
                                        text: { body: "I want to apply for UK Sept intake" },
                                    },
                                ],
                                statuses: [
                                    {
                                        id: "wamid.OUTBOUND_1",
                                        status: "delivered",
                                        timestamp: "1766560000",
                                        recipient_id: "9779801234567",
                                    },
                                ],
                            },
                        },
                    ],
                },
            ],
        });
        const waRes = await fetch(`${baseUrl}/api/webhooks/meta`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Hub-Signature-256": signWebhookPayload(waRaw),
            },
            body: waRaw,
        });
        assert.equal(waRes.status, 200);
        assert.deepEqual((await waRes.json()).data, { received: 2, persisted: 2, duplicates: 0 });

        const igDmRaw = JSON.stringify({
            object: "instagram",
            entry: [
                {
                    id: "ig_biz_1",
                    messaging: [
                        {
                            sender: { id: "igsid_555" },
                            recipient: { id: "ig_biz_1" },
                            message: { mid: "m_ig_dm_777", text: "Hello DreamSky, fee for IELTS?" },
                        },
                    ],
                },
            ],
        });
        const igDmRes = await fetch(`${baseUrl}/api/webhooks/meta`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Hub-Signature-256": signWebhookPayload(igDmRaw),
            },
            body: igDmRaw,
        });
        assert.equal(igDmRes.status, 200);
        assert.equal(state.events.size, 5);

        // 5D. Simulated DB persistence failure -> returns HTTP 503 and redacts leaked tokens in logs
        state.simulateEventDbFailure = true;
        const capturedErrors = [];
        const origError = console.error;
        console.error = (...args) => capturedErrors.push(args.map(String).join(" "));
        try {
            const failPayload = JSON.stringify({
                object: "page",
                entry: [{ id: "p1", changes: [{ field: "leadgen", value: { leadgen_id: "fail_999" } }] }],
            });
            const failRes = await fetch(`${baseUrl}/api/webhooks/meta`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-Hub-Signature-256": signWebhookPayload(failPayload),
                },
                body: failPayload,
            });
            assert.equal(failRes.status, 503);
            assert.equal((await failRes.json()).code, "WEBHOOK_PERSISTENCE_FAILED");
            assert.ok(!capturedErrors.join("\n").includes("EAA_LEAK_TEST_999"));
        } finally {
            console.error = origError;
            state.simulateEventDbFailure = false;
        }
    });

    it("6. Event status transitions, exponential backoff, retry bounds, and sensitive-data redaction on inspection", async () => {
        const saToken = tokenForRole("SUPER_ADMIN");

        // Ingest a WhatsApp message event containing PII & embedded token strings
        const waPayload = {
            object: "whatsapp_business_account",
            entry: [
                {
                    id: "waba_redact",
                    changes: [
                        {
                            field: "messages",
                            value: {
                                access_token: "EAASecretInPayloadShouldNeverShow123456789",
                                contacts: [{ wa_id: "9779841998877", profile: { name: "Sita Gurung" } }],
                                messages: [
                                    {
                                        id: "wamid.RETRY_TEST_1",
                                        from: "9779841998877",
                                        email: "sita.gurung@example.com",
                                        text: { body: "My passport number is PA9988776" },
                                    },
                                ],
                            },
                        },
                    ],
                },
            ],
        };

        const ingested = await metaWebhookService.ingestVerifiedWebhookPayload(waPayload, {
            signatureVerified: true,
        });
        const eventId = ingested.events[0].id;

        // Drive 4 failures -> RETRY_PENDING with increasing backoff (1m, 5m, 15m, 60m), then 5th failure -> terminal FAILED
        let simulatedNow = new Date("2026-12-24T08:00:00.000Z");
        const expectedBackoffsMin = [1, 5, 15, 60];

        for (let attempt = 1; attempt <= 4; attempt++) {
            const outcome = await metaWebhookService.processWebhookEvent(
                eventId,
                async () => {
                    const err = new Error(
                        `Graph timeout calling https://graph.facebook.com/v21.0/me?access_token=EAALeakedUrlToken999`
                    );
                    err.code = "GRAPH_TIMEOUT";
                    throw err;
                },
                { now: simulatedNow }
            );
            assert.equal(outcome.ok, false);
            assert.equal(outcome.event.status, "RETRY_PENDING");
            assert.equal(outcome.event.attemptCount, attempt);
            const expectedNext = new Date(
                simulatedNow.getTime() + expectedBackoffsMin[attempt - 1] * 60 * 1000
            );
            assert.equal(new Date(outcome.event.nextRetryAt).getTime(), expectedNext.getTime());
            assert.ok(!outcome.event.lastErrorMessage.includes("EAALeakedUrlToken999"));
            assert.ok(outcome.event.lastErrorMessage.includes("access_token=[REDACTED]"));

            // Claiming before backoff expires is blocked with 409 RETRY_BACKOFF_ACTIVE
            await assert.rejects(
                () =>
                    metaWebhookService.claimEventForProcessing(eventId, {
                        now: new Date(simulatedNow.getTime() + 10_000),
                    }),
                (err) => err.statusCode === 409 && err.code === "RETRY_BACKOFF_ACTIVE"
            );

            simulatedNow = new Date(expectedNext.getTime() + 1000);
        }

        // 5th attempt exhausts maxAttempts (5) -> terminal FAILED with nextRetryAt = null
        const fifth = await metaWebhookService.processWebhookEvent(
            eventId,
            async () => {
                throw Object.assign(new Error("Upstream 502"), { code: "UPSTREAM_502" });
            },
            { now: simulatedNow }
        );
        assert.equal(fifth.event.status, "FAILED");
        assert.equal(fifth.event.attemptCount, 5);
        assert.equal(fifth.event.nextRetryAt, null);

        // Inspect failed event over HTTP -> secrets & PII strictly redacted
        const inspectRes = await fetch(`${baseUrl}/api/integrations/meta/events/${eventId}`, {
            headers: { Authorization: `Bearer ${saToken}` },
        });
        assert.equal(inspectRes.status, 200);
        const inspectJson = await inspectRes.json();
        const serializedInspect = JSON.stringify(inspectJson);

        assert.ok(!serializedInspect.includes("EAASecretInPayloadShouldNeverShow123456789"));
        assert.ok(!serializedInspect.includes("Sita Gurung"));
        assert.ok(!serializedInspect.includes("9779841998877"));
        assert.ok(!serializedInspect.includes("sita.gurung@example.com"));
        assert.ok(!serializedInspect.includes("PA9988776"));
        assert.ok(serializedInspect.includes("***8877"));
        assert.ok(serializedInspect.includes("s***@example.com"));
        assert.ok(serializedInspect.includes("[REDACTED_MESSAGE_BODY]"));

        // Manual retry without extendMaxAttempts is rejected because 5/5 attempts are exhausted
        const retryBlocked = await fetch(`${baseUrl}/api/integrations/meta/events/${eventId}/retry`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${saToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({}),
        });
        assert.equal(retryBlocked.status, 409);
        assert.equal((await retryBlocked.json()).code, "RETRY_LIMIT_EXCEEDED");

        // Manual retry WITH extendMaxAttempts: true bumps maxAttempts to 6, queues RETRY_PENDING, and writes AuditLog
        const retryAllowed = await fetch(`${baseUrl}/api/integrations/meta/events/${eventId}/retry`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${saToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ extendMaxAttempts: true }),
        });
        assert.equal(retryAllowed.status, 200);
        const retriedData = (await retryAllowed.json()).data;
        assert.equal(retriedData.status, "RETRY_PENDING");
        assert.equal(retriedData.maxAttempts, 6);

        // 6th attempt succeeds -> transitions to PROCESSED and blocks any further retry
        const sixth = await metaWebhookService.processWebhookEvent(eventId, async () => {}, {
            now: new Date(),
            ignoreRetrySchedule: true,
        });
        assert.equal(sixth.ok, true);
        assert.equal(sixth.event.status, "PROCESSED");
        assert.ok(sixth.event.processedAt);

        const retryAfterProcessed = await fetch(
            `${baseUrl}/api/integrations/meta/events/${eventId}/retry`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${saToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ extendMaxAttempts: true }),
            }
        );
        assert.equal(retryAfterProcessed.status, 409);
        assert.equal((await retryAfterProcessed.json()).code, "EVENT_ALREADY_PROCESSED");
    });
});
