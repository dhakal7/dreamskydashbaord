"use strict";

const {
    timingSafeStringEqual,
    logWebhookSecurityEvent,
} = require("../middlewares/meta-webhook.middleware");
const metaWebhookService = require("../services/meta-webhook.service");
const metaLeadIngestionService = require("../services/meta-lead-ingestion.service");
const whatsappCloudService = require("../services/whatsapp-cloud.service");

/**
 * GET /api/webhooks/meta (and GET /webhooks/meta)
 *
 * Handles Meta's webhook subscription verification challenge:
 * - Fails closed (403) if META_WEBHOOK_VERIFY_TOKEN is unconfigured.
 * - Requires hub.mode === "subscribe", non-empty hub.challenge, and constant-time
 *   match on hub.verify_token.
 * - Responds with 200 text/plain containing the exact original challenge string.
 */
const verifyMetaWebhook = (req, res) => {
    const configuredVerifyToken = typeof process.env.META_WEBHOOK_VERIFY_TOKEN === "string"
        ? process.env.META_WEBHOOK_VERIFY_TOKEN.trim()
        : "";

    if (!configuredVerifyToken) {
        logWebhookSecurityEvent("meta_webhook_get_rejected", "verify_token_not_configured", req);
        return res.status(403).json({
            success: false,
            code: "WEBHOOK_VERIFY_TOKEN_NOT_CONFIGURED",
            message: "Webhook verification is not configured.",
        });
    }

    const mode = req.query ? req.query["hub.mode"] : undefined;
    const providedToken = req.query ? req.query["hub.verify_token"] : undefined;
    const challenge = req.query ? req.query["hub.challenge"] : undefined;

    const isModeValid = mode === "subscribe";
    const isChallengeValid = typeof challenge === "string" && challenge.length > 0;
    const isTokenValid = timingSafeStringEqual(providedToken, configuredVerifyToken);

    if (!isModeValid || !isChallengeValid || !isTokenValid) {
        logWebhookSecurityEvent("meta_webhook_get_rejected", "invalid_verification_challenge", req);
        return res.status(403).json({
            success: false,
            code: "WEBHOOK_VERIFICATION_FAILED",
            message: "Webhook verification failed.",
        });
    }

    return res.status(200).type("text/plain").send(challenge);
};

/**
 * POST /api/webhooks/meta (and POST /webhooks/meta)
 *
 * Phase 2B.2 Durable Persistence Gate:
 * - Rejects immediately (`401`) if `verifyMetaSignature` did not mark `req.metaSignatureVerified === true`.
 * - Persists verified webhook events idempotently via `metaWebhookService.ingestVerifiedWebhookPayload`.
 * - Returns HTTP `200 OK` ONLY after durable persistence succeeds.
 * - Returns HTTP `503` if durable persistence fails so Meta retains and retries delivery.
 */
const receiveMetaWebhook = async (req, res, next) => {
    try {
        if (req.metaSignatureVerified !== true) {
            logWebhookSecurityEvent("meta_webhook_post_rejected", "unverified_controller_invocation", req);
            return res.status(401).json({
                success: false,
                code: "UNVERIFIED_WEBHOOK_REQUEST",
                message: "Webhook request signature was not verified.",
            });
        }

        const result = await metaWebhookService.ingestVerifiedWebhookPayload(req.body, {
            signatureVerified: req.metaSignatureVerified === true,
        });

        // Trigger non-blocking async processing for newly persisted Lead Ads and WhatsApp Cloud events
        // so Meta receives HTTP 200 immediately while claim/lockToken fencing runs safely.
        const scheduledLeadEvents = [];
        const scheduledWhatsAppEvents = [];
        if (Array.isArray(result.events)) {
            for (const evt of result.events) {
                if (evt.duplicate || !evt.id) continue;
                if (evt.eventType === "leadgen") {
                    const scheduled = metaLeadIngestionService.scheduleLeadEventProcessing(evt.id);
                    if (scheduled) scheduledLeadEvents.push(evt.id);
                } else if (
                    evt.platform === "WHATSAPP_CLOUD" &&
                    (evt.eventType === "messages" ||
                        evt.eventType === "statuses" ||
                        evt.eventType === "smb_message_echoes")
                ) {
                    const scheduled = whatsappCloudService.scheduleWhatsAppEventProcessing(evt.id);
                    if (scheduled) scheduledWhatsAppEvents.push(evt.id);
                }
            }
        }

        return res.status(200).json({
            success: true,
            message: "Webhook event durably persisted.",
            data: {
                received: result.totalExtracted,
                persisted: result.createdCount,
                duplicates: result.duplicateCount,
                ...(scheduledLeadEvents.length > 0 ? { scheduledLeadEvents: scheduledLeadEvents.length } : {}),
                ...(scheduledWhatsAppEvents.length > 0 ? { scheduledWhatsAppEvents: scheduledWhatsAppEvents.length } : {}),
            },
        });
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    verifyMetaWebhook,
    receiveMetaWebhook,
};
