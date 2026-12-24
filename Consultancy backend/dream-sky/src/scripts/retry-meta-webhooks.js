/**
 * Standalone cPanel-safe cron script for retrying Meta Webhook events
 * (Facebook/Instagram Lead Ads + WhatsApp Cloud API).
 *
 * Queries retryable MetaWebhookEvent rows (attemptCount < 5) in:
 * - status: "FAILED" (resets to RETRY_PENDING safely if attemptCount < maxAttempts)
 * - status: "RETRY_PENDING" (when nextRetryAt is null or due)
 * - stale status: "RECEIVED" (older than STALE_RECEIVED_MS, default 2 minutes)
 *
 * Instagram DM events remain deferred (Phase 3B) and are cleanly skipped.
 *
 * Suggested cPanel Cron (every 5 minutes):
 *   *\/5 * * * * source /home4/dreamsky/nodevenv/backend/20/bin/activate && cd /home4/dreamsky/backend && node src/scripts/retry-meta-webhooks.js >> /home4/dreamsky/logs/meta-webhook-retries.log 2>&1
 */
require("dotenv").config({ override: false, quiet: true });

const prisma = require("../prisma");
const metaLeadIngestion = require("../services/meta-lead-ingestion.service");
const whatsappCloud = require("../services/whatsapp-cloud.service");

const MAX_RETRY_ATTEMPTS = 5;
const DEFAULT_BATCH_SIZE = 50;
const DEFAULT_STALE_RECEIVED_MS = 2 * 60 * 1000; // 2 minutes

function sanitizeMessage(val) {
    if (val === null || val === undefined) return "";
    return String(val)
        .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
        .replace(/EAAG[A-Za-z0-9_-]{8,}/g, "[REDACTED_TOKEN]")
        .slice(0, 180);
}

/**
 * Pure, testable sweep function for retrying eligible Meta webhook events.
 * Zero secrets are ever logged or returned.
 */
async function runMetaWebhookRetrySweep(options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const leadProcessor = options.leadProcessor || metaLeadIngestion.processLeadgenWebhookEvent;
    const whatsappProcessor = options.whatsappProcessor || whatsappCloud.processWhatsAppWebhookEvent;
    const now = options.now instanceof Date ? options.now : new Date();
    const batchSize = Number(options.batchSize) > 0 ? Math.min(Number(options.batchSize), 200) : DEFAULT_BATCH_SIZE;
    const staleMs =
        Number(options.staleReceivedMs) >= 0 ? Number(options.staleReceivedMs) : DEFAULT_STALE_RECEIVED_MS;
    const staleCutoff = new Date(now.getTime() - staleMs);

    const candidates = await prismaClient.metaWebhookEvent.findMany({
        where: {
            attemptCount: { lt: MAX_RETRY_ATTEMPTS },
            OR: [
                { status: "FAILED" },
                { status: "RETRY_PENDING", OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }] },
                { status: "RECEIVED", createdAt: { lte: staleCutoff } },
            ],
        },
        orderBy: { createdAt: "asc" },
        take: batchSize,
    });

    const summary = {
        processed: 0,
        succeeded: 0,
        failed: 0,
        skipped: 0,
    };

    for (const evt of candidates || []) {
        if (!evt || !evt.id) {
            summary.skipped += 1;
            continue;
        }

        // Guard per-row maxAttempts ceiling as well as global attemptCount < 5
        const rowMax = Number.isFinite(evt.maxAttempts) ? evt.maxAttempts : MAX_RETRY_ATTEMPTS;
        const attempts = Number.isFinite(evt.attemptCount) ? evt.attemptCount : 0;
        if (attempts >= MAX_RETRY_ATTEMPTS || attempts >= rowMax) {
            summary.skipped += 1;
            continue;
        }

        const isLeadgen =
            evt.eventType === "leadgen" &&
            (evt.platform === "FACEBOOK_LEADS" || evt.platform === "INSTAGRAM_LEADS");
        const isWhatsApp =
            evt.platform === "WHATSAPP_CLOUD" &&
            (evt.eventType === "messages" ||
                evt.eventType === "statuses" ||
                evt.eventType === "smb_message_echoes");

        // Skip deferred platforms (e.g., INSTAGRAM_DM Phase 3B) or unrecognized event types
        if (!isLeadgen && !isWhatsApp) {
            summary.skipped += 1;
            continue;
        }

        // Transition eligible FAILED rows back to RETRY_PENDING atomically before claiming
        if (evt.status === "FAILED") {
            const resetRes = await prismaClient.metaWebhookEvent.updateMany({
                where: {
                    id: evt.id,
                    status: "FAILED",
                    attemptCount: { lt: Math.min(MAX_RETRY_ATTEMPTS, rowMax) },
                },
                data: {
                    status: "RETRY_PENDING",
                    nextRetryAt: now,
                    lockedAt: null,
                    lockToken: null,
                },
            });
            if (!resetRes || resetRes.count !== 1) {
                summary.skipped += 1;
                continue;
            }
        }

        summary.processed += 1;

        try {
            const dispatchOpts = {
                ...options,
                prismaClient,
                now,
                ignoreRetrySchedule: true,
            };
            const res = isLeadgen
                ? await leadProcessor(evt.id, dispatchOpts)
                : await whatsappProcessor(evt.id, dispatchOpts);

            if (res && res.ok) {
                summary.succeeded += 1;
            } else {
                summary.failed += 1;
            }
        } catch (err) {
            summary.failed += 1;
            console.warn(
                `[${new Date().toISOString()}] Meta webhook retry error for ${evt.id}:`,
                sanitizeMessage(err?.code || err?.message || "Unknown error")
            );
        }
    }

    return summary;
}

if (require.main === module) {
    (async () => {
        try {
            const summary = await runMetaWebhookRetrySweep();
            console.log(
                `[${new Date().toISOString()}] Meta webhook retry sweep complete:`,
                JSON.stringify(summary)
            );
            await prisma.$disconnect();
            process.exit(0);
        } catch (err) {
            console.error(
                `[${new Date().toISOString()}] Meta webhook retry sweep failed:`,
                sanitizeMessage(err?.message || "Unknown error")
            );
            await prisma.$disconnect().catch(() => {});
            process.exit(1);
        }
    })();
}

module.exports = {
    MAX_RETRY_ATTEMPTS,
    DEFAULT_BATCH_SIZE,
    DEFAULT_STALE_RECEIVED_MS,
    runMetaWebhookRetrySweep,
};
