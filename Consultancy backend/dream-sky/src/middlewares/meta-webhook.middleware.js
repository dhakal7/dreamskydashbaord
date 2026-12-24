"use strict";

const crypto = require("crypto");
const rateLimit = require("express-rate-limit");

const META_WEBHOOK_PATH_RE = /^(\/api)?\/webhooks\/meta(\/|$)/;
const SIGNATURE_HEADER_RE = /^sha256=([0-9a-fA-F]{64})$/;

/**
 * Returns true strictly when the incoming request targets the Meta webhook route
 * under either `/api/webhooks/meta` or `/webhooks/meta`.
 *
 * @param {import("express").Request} req
 * @returns {boolean}
 */
function isMetaWebhookRequest(req) {
    if (!req) return false;
    const candidate = String(req.originalUrl || req.url || req.path || "").split("?")[0];
    return META_WEBHOOK_PATH_RE.test(candidate);
}

/**
 * `express.json({ verify })` callback that preserves exact unparsed UTF-8 bytes
 * exclusively on Meta webhook requests while leaving all other CRM routes untouched.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} _res
 * @param {Buffer} buf
 */
function captureMetaWebhookRawBody(req, _res, buf) {
    if (isMetaWebhookRequest(req) && Buffer.isBuffer(buf)) {
        req.rawBody = Buffer.from(buf);
    }
}

/**
 * Constant-time UTF-8 string comparison using Node native `crypto.timingSafeEqual`.
 * Never throws on length mismatch and rejects empty or non-string values.
 *
 * @param {unknown} provided
 * @param {unknown} expected
 * @returns {boolean}
 */
function timingSafeStringEqual(provided, expected) {
    if (typeof provided !== "string" || typeof expected !== "string") {
        return false;
    }
    if (provided.length === 0 || expected.length === 0) {
        return false;
    }
    const bufA = Buffer.from(provided, "utf8");
    const bufB = Buffer.from(expected, "utf8");
    if (bufA.length !== bufB.length) {
        return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Structured, secret-safe security logger for Meta webhook rejections.
 * NEVER logs app secrets, verify tokens, access tokens, signatures, HMAC digests, or payload bodies.
 */
function logWebhookSecurityEvent(event, reason, req) {
    const safeEntry = {
        event,
        reason,
        method: req?.method || "UNKNOWN",
        path: String(req?.originalUrl || req?.path || "").split("?")[0],
        ip: req?.ip || "unknown",
        timestamp: new Date().toISOString(),
    };
    console.warn("[MetaWebhookSecurity]", JSON.stringify(safeEntry));
}

/**
 * Factory for the dedicated Meta webhook rate limiter.
 * Absorbs legitimate Meta webhook bursts while blocking abusive request floods.
 *
 * @param {{ windowMs?: number, max?: number }} [options]
 */
function createMetaWebhookRateLimiter(options = {}) {
    const envMax = parseInt(process.env.META_WEBHOOK_RATE_LIMIT_MAX || "", 10);
    const windowMs = typeof options.windowMs === "number" && options.windowMs > 0
        ? options.windowMs
        : 60 * 1000; // 1 minute
    const max = typeof options.max === "number" && options.max > 0
        ? options.max
        : (Number.isFinite(envMax) && envMax > 0 ? envMax : 300);

    return rateLimit({
        windowMs,
        max,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
            success: false,
            code: "WEBHOOK_RATE_LIMIT_EXCEEDED",
            message: "Too many webhook requests from this IP, please retry later.",
        },
    });
}

const metaWebhookRateLimiter = createMetaWebhookRateLimiter();

/**
 * Cryptographic HMAC-SHA256 signature verification middleware for `POST /webhooks/meta`.
 *
 * Enforces:
 * 1. Configured `META_APP_SECRET` (fails closed with 503 if unconfigured).
 * 2. Presence of non-empty `req.rawBody` Buffer captured prior to JSON parsing.
 * 3. Presence & strict `sha256=<64-hex>` format of `X-Hub-Signature-256`.
 * 4. Constant-time `crypto.timingSafeEqual` verification of the 32-byte SHA-256 digest.
 */
function verifyMetaSignature(req, res, next) {
    const appSecret = typeof process.env.META_APP_SECRET === "string"
        ? process.env.META_APP_SECRET.trim()
        : "";

    if (!appSecret) {
        logWebhookSecurityEvent("meta_webhook_rejected", "app_secret_not_configured", req);
        return res.status(503).json({
            success: false,
            code: "WEBHOOK_SECRET_NOT_CONFIGURED",
            message: "Meta webhook signature verification is not configured.",
        });
    }

    if (!Buffer.isBuffer(req.rawBody) || req.rawBody.length === 0) {
        logWebhookSecurityEvent("meta_webhook_rejected", "missing_raw_body", req);
        return res.status(400).json({
            success: false,
            code: "MISSING_RAW_BODY",
            message: "Raw request body is required for webhook signature verification.",
        });
    }

    const rawHeader = req.headers ? req.headers["x-hub-signature-256"] : undefined;
    if (typeof rawHeader !== "string" || rawHeader.trim() === "") {
        logWebhookSecurityEvent("meta_webhook_rejected", "missing_signature_header", req);
        return res.status(401).json({
            success: false,
            code: "MISSING_WEBHOOK_SIGNATURE",
            message: "Missing X-Hub-Signature-256 signature header.",
        });
    }

    const match = SIGNATURE_HEADER_RE.exec(rawHeader.trim());
    if (!match) {
        logWebhookSecurityEvent("meta_webhook_rejected", "malformed_signature_header", req);
        return res.status(401).json({
            success: false,
            code: "MALFORMED_WEBHOOK_SIGNATURE",
            message: "Malformed X-Hub-Signature-256 signature header.",
        });
    }

    const providedDigest = Buffer.from(match[1], "hex");
    const expectedDigest = crypto
        .createHmac("sha256", appSecret)
        .update(req.rawBody)
        .digest();

    if (
        providedDigest.length !== expectedDigest.length ||
        !crypto.timingSafeEqual(providedDigest, expectedDigest)
    ) {
        logWebhookSecurityEvent("meta_webhook_rejected", "signature_mismatch", req);
        return res.status(401).json({
            success: false,
            code: "INVALID_WEBHOOK_SIGNATURE",
            message: "Webhook signature verification failed.",
        });
    }

    req.metaSignatureVerified = true;
    return next();
}

module.exports = {
    META_WEBHOOK_PATH_RE,
    isMetaWebhookRequest,
    captureMetaWebhookRawBody,
    timingSafeStringEqual,
    logWebhookSecurityEvent,
    createMetaWebhookRateLimiter,
    metaWebhookRateLimiter,
    verifyMetaSignature,
};
