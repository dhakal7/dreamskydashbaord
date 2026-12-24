"use strict";

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_jwt_access_secret_phase2b1_minimum_32_chars";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_jwt_refresh_secret_phase2b1_minimum_32_chars";

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const express = require("express");

// Stub Prisma in require.cache BEFORE loading src/app.js so zero DB connections occur
const prismaPath = require.resolve("../prisma");
const mockPrisma = new Proxy(
    {},
    {
        get(_target, prop) {
            if (typeof prop === "symbol" || prop === "then") return undefined;
            if (prop === "$disconnect" || prop === "$connect") return async () => {};
            if (prop === "$transaction") return async (fn) => (typeof fn === "function" ? fn(mockPrisma) : []);
            return new Proxy(
                {},
                {
                    get(_m, method) {
                        if (typeof method === "symbol" || method === "then") return undefined;
                        return async () => (method === "findMany" ? [] : method === "count" ? 0 : null);
                    },
                }
            );
        },
    }
);
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: mockPrisma,
};

const app = require("../app");
const {
    authorizeDisposableSession,
    revokeDisposableSession,
} = require("../middleware/api-mutation-gate");
const {
    isMetaWebhookRequest,
    captureMetaWebhookRawBody,
    createMetaWebhookRateLimiter,
    verifyMetaSignature,
} = require("../middlewares/meta-webhook.middleware");
const { createMetaWebhookRouter } = require("../routes/meta-webhook.routes");
const {
    normalizeToE164,
    buildWhatsAppClickToChatUrl,
    normalizePhoneDigits,
} = require("../utils/phone.util");

const TEST_APP_SECRET = "meta_test_secret_9f8e7d6c5b4a3210_do_not_leak";
const TEST_VERIFY_TOKEN = "meta_verify_token_super_secret_42_do_not_leak";

function signPayload(rawBufferOrString, secret = TEST_APP_SECRET) {
    const buf = Buffer.isBuffer(rawBufferOrString)
        ? rawBufferOrString
        : Buffer.from(rawBufferOrString, "utf8");
    const hex = crypto.createHmac("sha256", secret).update(buf).digest("hex");
    return `sha256=${hex}`;
}

function startServer(expressApp) {
    return new Promise((resolve) => {
        const server = http.createServer(expressApp);
        server.listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

function closeServer(server) {
    return new Promise((resolve) => server.close(resolve));
}

describe("Phase 2B.1: Meta Webhook Security, Raw Body Preservation & Rate Limiting", () => {
    let server;
    let baseUrl;
    const origSecret = process.env.META_APP_SECRET;
    const origVerifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN;

    before(async () => {
        authorizeDisposableSession({
            sessionToken: "phase2b1-webhook-security-test",
            targetPort: "5433",
            targetDatabase: "dreamsky_test_disposable",
        });
        const started = await startServer(app);
        server = started.server;
        baseUrl = started.baseUrl;
    });

    after(async () => {
        revokeDisposableSession();
        if (origSecret === undefined) delete process.env.META_APP_SECRET;
        else process.env.META_APP_SECRET = origSecret;
        if (origVerifyToken === undefined) delete process.env.META_WEBHOOK_VERIFY_TOKEN;
        else process.env.META_WEBHOOK_VERIFY_TOKEN = origVerifyToken;
        await closeServer(server);
    });

    beforeEach(() => {
        process.env.META_APP_SECRET = TEST_APP_SECRET;
        process.env.META_WEBHOOK_VERIFY_TOKEN = TEST_VERIFY_TOKEN;
    });

    it("scopes rawBody capture strictly to /api/webhooks/meta and /webhooks/meta", () => {
        const webhookReqApi = { originalUrl: "/api/webhooks/meta?foo=1", path: "/webhooks/meta" };
        const webhookReqRoot = { originalUrl: "/webhooks/meta", path: "/webhooks/meta" };
        const normalCrmReq = { originalUrl: "/api/students", path: "/students" };
        const otherWebhookReq = { originalUrl: "/api/webhooks/other", path: "/webhooks/other" };

        assert.equal(isMetaWebhookRequest(webhookReqApi), true);
        assert.equal(isMetaWebhookRequest(webhookReqRoot), true);
        assert.equal(isMetaWebhookRequest(normalCrmReq), false);
        assert.equal(isMetaWebhookRequest(otherWebhookReq), false);

        const sampleBuf = Buffer.from('{"object":"page"}', "utf8");
        captureMetaWebhookRawBody(webhookReqApi, {}, sampleBuf);
        captureMetaWebhookRawBody(normalCrmReq, {}, sampleBuf);

        assert.ok(Buffer.isBuffer(webhookReqApi.rawBody));
        assert.equal(webhookReqApi.rawBody.toString("utf8"), '{"object":"page"}');
        assert.equal(normalCrmReq.rawBody, undefined);
    });

    it("GET verification succeeds with 200 text/plain challenge on both /api/webhooks/meta and /webhooks/meta", async () => {
        for (const prefix of ["/api/webhooks/meta", "/webhooks/meta"]) {
            const challenge = "challenge_token_987654321";
            const url =
                `${baseUrl}${prefix}?hub.mode=subscribe` +
                `&hub.verify_token=${encodeURIComponent(TEST_VERIFY_TOKEN)}` +
                `&hub.challenge=${encodeURIComponent(challenge)}`;

            const res = await fetch(url);
            assert.equal(res.status, 200);
            assert.match(res.headers.get("content-type") || "", /text\/plain/i);
            const text = await res.text();
            assert.equal(text, challenge);
        }
    });

    it("GET verification fails with 403 on wrong token, wrong mode, missing challenge, or unconfigured verify token", async () => {
        // Wrong verify token
        const badTokenRes = await fetch(
            `${baseUrl}/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge=123`
        );
        assert.equal(badTokenRes.status, 403);

        // Wrong mode
        const badModeRes = await fetch(
            `${baseUrl}/api/webhooks/meta?hub.mode=unsubscribe&hub.verify_token=${TEST_VERIFY_TOKEN}&hub.challenge=123`
        );
        assert.equal(badModeRes.status, 403);

        // Missing challenge
        const noChallengeRes = await fetch(
            `${baseUrl}/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=${TEST_VERIFY_TOKEN}`
        );
        assert.equal(noChallengeRes.status, 403);

        // Unconfigured META_WEBHOOK_VERIFY_TOKEN fails closed even if client sends empty token
        delete process.env.META_WEBHOOK_VERIFY_TOKEN;
        const unconfiguredRes = await fetch(
            `${baseUrl}/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=&hub.challenge=123`
        );
        assert.equal(unconfiguredRes.status, 403);
        const unconfiguredJson = await unconfiguredRes.json();
        assert.equal(unconfiguredJson.code, "WEBHOOK_VERIFY_TOKEN_NOT_CONFIGURED");
    });

    it("POST verifies valid raw-body HMAC-SHA256 (with custom whitespace & Unicode) and fails closed with 503 (never 200 OK before persistence exists)", async () => {
        // Deliberate whitespace & Unicode that would break if re-serialized with JSON.stringify(req.body)
        const rawPayload = '{\n  "object" : "whatsapp_business_account",\n  "note" : "नमस्ते Aarav"\n}';
        const sig = signPayload(rawPayload, TEST_APP_SECRET);

        for (const prefix of ["/api/webhooks/meta", "/webhooks/meta"]) {
            const res = await fetch(`${baseUrl}${prefix}`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-Hub-Signature-256": sig,
                },
                body: rawPayload,
            });
            // Must NOT return 200 OK when durable persistence fails / is unavailable
            assert.equal(res.status, 503);
            const body = await res.json();
            assert.equal(body.success, false);
            assert.equal(body.code, "WEBHOOK_PERSISTENCE_FAILED");
        }
    });

    it("POST rejects missing, malformed, invalid, and tampered signatures without invoking business logic or leaking secrets in logs", async () => {
        const capturedWarnings = [];
        const origWarn = console.warn;
        console.warn = (...args) => {
            capturedWarnings.push(args.map(String).join(" "));
        };

        try {
            const sensitivePayload = '{"object":"page","studentPhone":"+9779801234567","secretNote":"PII_MARKER_991"}';
            const validSig = signPayload(sensitivePayload, TEST_APP_SECRET);

            // 1. Missing signature -> 401 MISSING_WEBHOOK_SIGNATURE
            const missingRes = await fetch(`${baseUrl}/api/webhooks/meta`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: sensitivePayload,
            });
            assert.equal(missingRes.status, 401);
            assert.equal((await missingRes.json()).code, "MISSING_WEBHOOK_SIGNATURE");

            // 2. Malformed signatures -> 401 MALFORMED_WEBHOOK_SIGNATURE
            for (const malformed of ["sha1=abcd", "not_sha256", "sha256=12345", `sha256=${"z".repeat(64)}`]) {
                const malRes = await fetch(`${baseUrl}/api/webhooks/meta`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Hub-Signature-256": malformed,
                    },
                    body: sensitivePayload,
                });
                assert.equal(malRes.status, 401);
                assert.equal((await malRes.json()).code, "MALFORMED_WEBHOOK_SIGNATURE");
            }

            // 3. Invalid signature (wrong secret) -> 401 INVALID_WEBHOOK_SIGNATURE
            const wrongSig = signPayload(sensitivePayload, "wrong_app_secret_000");
            const invalidRes = await fetch(`${baseUrl}/api/webhooks/meta`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-Hub-Signature-256": wrongSig,
                },
                body: sensitivePayload,
            });
            assert.equal(invalidRes.status, 401);
            assert.equal((await invalidRes.json()).code, "INVALID_WEBHOOK_SIGNATURE");

            // 4. Tampered request body (1 byte modified after signing) -> 401 INVALID_WEBHOOK_SIGNATURE
            const tamperedBody = sensitivePayload.replace("9779801234567", "9779801234568");
            const tamperedRes = await fetch(`${baseUrl}/api/webhooks/meta`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-Hub-Signature-256": validSig,
                },
                body: tamperedBody,
            });
            assert.equal(tamperedRes.status, 401);
            assert.equal((await tamperedRes.json()).code, "INVALID_WEBHOOK_SIGNATURE");

            // 5. Unconfigured META_APP_SECRET -> 503 WEBHOOK_SECRET_NOT_CONFIGURED
            delete process.env.META_APP_SECRET;
            const noSecretRes = await fetch(`${baseUrl}/api/webhooks/meta`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-Hub-Signature-256": validSig,
                },
                body: sensitivePayload,
            });
            assert.equal(noSecretRes.status, 503);
            assert.equal((await noSecretRes.json()).code, "WEBHOOK_SECRET_NOT_CONFIGURED");

            // Verify zero secret / HMAC / PII leakage in logs
            const combinedLogs = capturedWarnings.join("\n");
            assert.ok(!combinedLogs.includes(TEST_APP_SECRET), "Logs must NEVER contain META_APP_SECRET");
            assert.ok(!combinedLogs.includes(TEST_VERIFY_TOKEN), "Logs must NEVER contain META_WEBHOOK_VERIFY_TOKEN");
            assert.ok(!combinedLogs.includes(validSig.slice(7)), "Logs must NEVER contain computed HMAC digest");
            assert.ok(!combinedLogs.includes("PII_MARKER_991"), "Logs must NEVER contain webhook message body PII");
            assert.ok(!combinedLogs.includes("9779801234567"), "Logs must NEVER contain student phone numbers");
        } finally {
            console.warn = origWarn;
        }
    });

    it("POST strictly rejects requests without a valid raw body (missing rawBody or non-JSON/empty body)", async () => {
        // Non-JSON Content-Type skips express.json() so req.rawBody is undefined -> 400 MISSING_RAW_BODY
        const textBody = '{"object":"page"}';
        const sig = signPayload(textBody, TEST_APP_SECRET);
        const res = await fetch(`${baseUrl}/api/webhooks/meta`, {
            method: "POST",
            headers: {
                "Content-Type": "text/plain",
                "X-Hub-Signature-256": sig,
            },
            body: textBody,
        });
        assert.equal(res.status, 400);
        assert.equal((await res.json()).code, "MISSING_RAW_BODY");

        // Direct unit check on verifyMetaSignature when req.rawBody is absent
        let nextCalled = false;
        const mockReq = {
            method: "POST",
            originalUrl: "/api/webhooks/meta",
            headers: { "x-hub-signature-256": sig },
            body: { object: "page" },
        };
        let statusSent = null;
        let jsonSent = null;
        const mockRes = {
            status(code) {
                statusSent = code;
                return this;
            },
            json(payload) {
                jsonSent = payload;
                return this;
            },
        };
        verifyMetaSignature(mockReq, mockRes, () => {
            nextCalled = true;
        });
        assert.equal(nextCalled, false);
        assert.equal(statusSent, 400);
        assert.equal(jsonSent.code, "MISSING_RAW_BODY");
    });

    it("dedicated webhook rate limiter handles bursts up to threshold and blocks abusive floods with 429", async () => {
        const isolatedApp = express();
        isolatedApp.use(express.json({ verify: captureMetaWebhookRawBody }));
        isolatedApp.use(
            "/api/webhooks/meta",
            createMetaWebhookRouter({
                rateLimiter: createMetaWebhookRateLimiter({ windowMs: 60_000, max: 3 }),
            })
        );

        const isolated = await startServer(isolatedApp);
        try {
            const url =
                `${isolated.baseUrl}/api/webhooks/meta?hub.mode=subscribe` +
                `&hub.verify_token=${encodeURIComponent(TEST_VERIFY_TOKEN)}` +
                `&hub.challenge=burst_ok`;

            for (let i = 1; i <= 3; i++) {
                const r = await fetch(url);
                assert.equal(r.status, 200, `Burst request #${i} should pass`);
            }

            const fourth = await fetch(url);
            assert.equal(fourth.status, 429);
            const fourthJson = await fourth.json();
            assert.equal(fourthJson.code, "WEBHOOK_RATE_LIMIT_EXCEEDED");
        } finally {
            await closeServer(isolated.server);
        }
    });

    it("preserves existing CRM route behavior, authentication guards, and Phase 2A WhatsApp utilities", async () => {
        // 1. Health check works
        const healthRes = await fetch(`${baseUrl}/api/health`);
        assert.equal(healthRes.status, 200);
        const healthJson = await healthRes.json();
        assert.equal(healthJson.status, "ok");

        // 2. Protected CRM routes still strictly enforce Bearer JWT auth (401 NO_TOKEN)
        const studentsRes = await fetch(`${baseUrl}/api/students`);
        assert.equal(studentsRes.status, 401);
        assert.equal((await studentsRes.json()).code, "NO_TOKEN");

        const followUpsRes = await fetch(`${baseUrl}/api/follow-ups`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ studentId: "s-1", channel: "WHATSAPP", direction: "OUTBOUND", content: "Hi" }),
        });
        assert.equal(followUpsRes.status, 401);
        assert.equal((await followUpsRes.json()).code, "NO_TOKEN");

        // 3. Phase 2A phone normalization & Click-to-Chat URL regression check
        assert.equal(normalizePhoneDigits("+977 980-123-4567"), "9801234567");
        assert.equal(normalizeToE164("9801234567").e164, "+9779801234567");
        const wa = buildWhatsAppClickToChatUrl("+61 412 345 678", "Hello & welcome!");
        assert.equal(wa.valid, true);
        assert.equal(wa.url, "https://wa.me/61412345678?text=Hello%20%26%20welcome!");
    });
});
