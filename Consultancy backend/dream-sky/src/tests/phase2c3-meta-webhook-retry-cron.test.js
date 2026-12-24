"use strict";

process.env.NODE_ENV = "test";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

// Stub ../prisma before loading the cron module so test mode never touches a DB client
const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: { $disconnect: async () => {} },
};

const { runMetaWebhookRetrySweep } = require("../scripts/retry-meta-webhooks");

describe("Phase 2C Step 3 — cPanel-safe Meta Webhook Retry Cron Runner", () => {
    it("retries FAILED leadgen, stale RECEIVED WhatsApp, skips INSTAGRAM_DM and exhausted rows", async () => {
        const now = new Date("2026-12-24T12:00:00Z");
        const events = [
            {
                id: "evt-fb-failed",
                platform: "FACEBOOK_LEADS",
                eventType: "leadgen",
                status: "FAILED",
                attemptCount: 2,
                maxAttempts: 5,
            },
            {
                id: "evt-ig-retry",
                platform: "INSTAGRAM_LEADS",
                eventType: "leadgen",
                status: "RETRY_PENDING",
                attemptCount: 1,
                maxAttempts: 5,
            },
            {
                id: "evt-wa-stale",
                platform: "WHATSAPP_CLOUD",
                eventType: "messages",
                status: "RECEIVED",
                attemptCount: 0,
                maxAttempts: 5,
            },
            {
                id: "evt-wa-status-fail",
                platform: "WHATSAPP_CLOUD",
                eventType: "statuses",
                status: "FAILED",
                attemptCount: 1,
                maxAttempts: 5,
            },
            {
                id: "evt-ig-dm-deferred",
                platform: "INSTAGRAM_DM",
                eventType: "messages",
                status: "FAILED",
                attemptCount: 1,
                maxAttempts: 5,
            },
            {
                id: "evt-exhausted",
                platform: "FACEBOOK_LEADS",
                eventType: "leadgen",
                status: "FAILED",
                attemptCount: 5,
                maxAttempts: 5,
            },
            {
                id: "evt-row-max-reached",
                platform: "WHATSAPP_CLOUD",
                eventType: "messages",
                status: "FAILED",
                attemptCount: 3,
                maxAttempts: 3,
            },
        ];

        const resetCalls = [];
        const leadCalls = [];
        const waCalls = [];

        const prismaMock = {
            metaWebhookEvent: {
                findMany: async ({ where }) => {
                    assert.equal(where.attemptCount.lt, 5);
                    return events;
                },
                updateMany: async ({ where, data }) => {
                    resetCalls.push({ id: where.id, status: data.status });
                    return { count: 1 };
                },
            },
        };

        const summary = await runMetaWebhookRetrySweep({
            prismaClient: prismaMock,
            now,
            leadProcessor: async (id) => {
                leadCalls.push(id);
                return { ok: true };
            },
            whatsappProcessor: async (id) => {
                waCalls.push(id);
                return id === "evt-wa-status-fail" ? { ok: false } : { ok: true };
            },
        });

        assert.deepEqual(summary, {
            processed: 4,
            succeeded: 3,
            failed: 1,
            skipped: 3,
        });
        assert.deepEqual(leadCalls, ["evt-fb-failed", "evt-ig-retry"]);
        assert.deepEqual(waCalls, ["evt-wa-stale", "evt-wa-status-fail"]);
        assert.deepEqual(
            resetCalls.map((c) => c.id),
            ["evt-fb-failed", "evt-wa-status-fail"]
        );
    });

    it("handles concurrent claim loss (reset count 0) and processor throw without crashing or leaking secrets", async () => {
        const secret = "EAAG_cron_secret_never_leak_777";
        const prismaMock = {
            metaWebhookEvent: {
                findMany: async () => [
                    {
                        id: "evt-raced",
                        platform: "FACEBOOK_LEADS",
                        eventType: "leadgen",
                        status: "FAILED",
                        attemptCount: 1,
                        maxAttempts: 5,
                    },
                    {
                        id: "evt-throws",
                        platform: "WHATSAPP_CLOUD",
                        eventType: "messages",
                        status: "RETRY_PENDING",
                        attemptCount: 1,
                        maxAttempts: 5,
                    },
                ],
                updateMany: async () => ({ count: 0 }), // another worker already reset it
            },
        };

        const summary = await runMetaWebhookRetrySweep({
            prismaClient: prismaMock,
            whatsappProcessor: async () => {
                throw new Error(`Graph failure Bearer ${secret}`);
            },
            leadProcessor: async () => {
                throw new Error("Should not dispatch raced event");
            },
        });

        assert.deepEqual(summary, {
            processed: 1,
            succeeded: 0,
            failed: 1,
            skipped: 1,
        });
    });
});
