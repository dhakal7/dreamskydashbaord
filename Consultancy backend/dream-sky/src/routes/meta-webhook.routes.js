"use strict";

const { Router } = require("express");
const {
    metaWebhookRateLimiter,
    verifyMetaSignature,
} = require("../middlewares/meta-webhook.middleware");
const metaWebhookController = require("../controllers/meta-webhook.controller");

/**
 * Factory to construct the Meta webhook router (allows deterministic rate-limiter
 * overrides in isolated security unit tests while using `metaWebhookRateLimiter` in production).
 */
function createMetaWebhookRouter(options = {}) {
    const router = Router();
    const limiter = options.rateLimiter || metaWebhookRateLimiter;

    router.use(limiter);

    // Meta subscription handshake (validated via META_WEBHOOK_VERIFY_TOKEN)
    router.get("/", metaWebhookController.verifyMetaWebhook);

    // Meta event delivery (authenticated strictly via HMAC-SHA256 over req.rawBody)
    router.post("/", verifyMetaSignature, metaWebhookController.receiveMetaWebhook);

    return router;
}

const defaultRouter = createMetaWebhookRouter();
defaultRouter.createMetaWebhookRouter = createMetaWebhookRouter;

module.exports = defaultRouter;
