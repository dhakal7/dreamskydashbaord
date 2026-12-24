"use strict";

const crypto = require("crypto");
const prisma = require("../prisma");
const AppError = require("../utils/apiError");
const { assertSuperAdmin, VALID_META_PLATFORMS } = require("./meta-config.service");

const DEFAULT_MAX_ATTEMPTS = 5;
const HARD_MAX_RETRY_ATTEMPTS = 10;
const PROCESSING_LEASE_MS = 5 * 60 * 1000; // 5 minutes
const RETRY_BACKOFF_MINUTES = Object.freeze([1, 5, 15, 60, 240]);

const VALID_EVENT_STATUSES = Object.freeze([
    "RECEIVED",
    "PROCESSING",
    "PROCESSED",
    "RETRY_PENDING",
    "FAILED",
    "IGNORED",
]);

const SECRET_KEY_RE = /^(access_?token|verify_?token|app_?secret|client_?secret|authorization|password|secret|token|signature)$/i;
const PHONE_KEY_RE = /^(phone|phone_number|wa_id|from|to|recipient_id|sender_phone)$/i;
const EMAIL_KEY_RE = /^(email|candidate_email)$/i;
const MESSAGE_BODY_KEY_RE = /^(text|body|caption)$/i;

/**
 * Scrubs query-string tokens, Bearer headers, and long hex/token strings from error messages.
 */
function sanitizeErrorMessage(rawMessage) {
    if (typeof rawMessage !== "string" || !rawMessage.trim()) {
        return "Unknown webhook processing error";
    }
    return rawMessage
        .replace(/access_token=[^&\s"']+/gi, "access_token=[REDACTED]")
        .replace(/verify_token=[^&\s"']+/gi, "verify_token=[REDACTED]")
        .replace(/appsecret_proof=[^&\s"']+/gi, "appsecret_proof=[REDACTED]")
        .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
        .replace(/enc:v1:[A-Za-z0-9+/=]+/g, "[REDACTED_CIPHERTEXT]")
        .slice(0, 500);
}

function maskPhoneValue(val) {
    const str = String(val || "").trim();
    const digits = str.replace(/\D/g, "");
    if (digits.length <= 4) return "[REDACTED_PHONE]";
    return `***${digits.slice(-4)}`;
}

function maskEmailValue(val) {
    const str = String(val || "").trim();
    const atIdx = str.indexOf("@");
    if (atIdx <= 0) return "[REDACTED_EMAIL]";
    return `${str[0]}***${str.slice(atIdx)}`;
}

/**
 * Deeply redacts secrets and masks PII from stored webhook payloads before returning
 * them through Super Admin inspection endpoints.
 */
function redactWebhookPayload(value, parentKey = "", depth = 0) {
    if (depth > 12) return "[TRUNCATED_DEPTH]";
    if (value === null || value === undefined) return value;

    if (Array.isArray(value)) {
        // Special handling for Meta Lead Ads `field_data: [{ name: "email", values: ["..."] }]`
        return value.map((item) => {
            if (
                parentKey === "field_data" &&
                item &&
                typeof item === "object" &&
                typeof item.name === "string" &&
                Array.isArray(item.values)
            ) {
                return {
                    ...item,
                    values: item.values.map(() => "[REDACTED_LEAD_FIELD_VALUE]"),
                };
            }
            return redactWebhookPayload(item, parentKey, depth + 1);
        });
    }

    if (typeof value === "object") {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            if (SECRET_KEY_RE.test(k)) {
                out[k] = "[REDACTED_SECRET]";
            } else if (PHONE_KEY_RE.test(k) && (typeof v === "string" || typeof v === "number")) {
                out[k] = maskPhoneValue(v);
            } else if (EMAIL_KEY_RE.test(k) && typeof v === "string") {
                out[k] = maskEmailValue(v);
            } else if (MESSAGE_BODY_KEY_RE.test(k)) {
                if (typeof v === "string") {
                    out[k] = "[REDACTED_MESSAGE_BODY]";
                } else if (v && typeof v === "object") {
                    out[k] = redactWebhookPayload(v, k, depth + 1);
                } else {
                    out[k] = v;
                }
            } else if (k === "profile" && v && typeof v === "object" && typeof v.name === "string") {
                out[k] = { ...redactWebhookPayload(v, k, depth + 1), name: "[REDACTED_PROFILE_NAME]" };
            } else {
                out[k] = redactWebhookPayload(v, k, depth + 1);
            }
        }
        return out;
    }

    if (typeof value === "string") {
        if (value.startsWith("enc:v1:")) return "[REDACTED_CIPHERTEXT]";
        if (/^EAA[A-Za-z0-9]{16,}/.test(value)) return "[REDACTED_META_TOKEN]";
    }

    return value;
}

/**
 * Deterministic canonical JSON serializer for SHA-256 fallback deduplication keys.
 */
function canonicalizeJson(value) {
    if (value === null || typeof value !== "object") {
        return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
        return `[${value.map(canonicalizeJson).join(",")}]`;
    }
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(value[k])}`).join(",")}}`;
}

function hashDedupKey(prefix, obj) {
    const digest = crypto.createHash("sha256").update(canonicalizeJson(obj), "utf8").digest("hex");
    return `${prefix}:sha256:${digest}`;
}

/**
 * Extracts discrete, idempotent event descriptors from a verified Meta webhook payload.
 * Supports:
 * - `page` (`leadgen` for Facebook & Instagram Lead Ads)
 * - `whatsapp_business_account` (`messages`, `statuses`, and fallback changes)
 * - `instagram` (`messaging` DMs/postbacks/referrals and `changes`)
 */
function extractWebhookEvents(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw AppError.badRequest("Webhook payload must be a JSON object.", "INVALID_WEBHOOK_PAYLOAD");
    }

    const objectType = typeof payload.object === "string" ? payload.object.trim().toLowerCase() : "";
    if (!["page", "instagram", "whatsapp_business_account"].includes(objectType)) {
        throw AppError.badRequest(
            "Unsupported Meta webhook object type.",
            "UNSUPPORTED_WEBHOOK_OBJECT"
        );
    }

    const entries = Array.isArray(payload.entry) ? payload.entry : [];
    const extracted = [];

    for (const entry of entries) {
        if (!entry || typeof entry !== "object") continue;
        const entryId = entry.id ? String(entry.id) : "unknown";

        // 1. Standard `changes[]` array (Page leadgen, WhatsApp Cloud API, Instagram changes)
        if (Array.isArray(entry.changes)) {
            for (const change of entry.changes) {
                if (!change || typeof change !== "object") continue;
                const field = typeof change.field === "string" ? change.field.trim() : "unknown";
                const val = change.value && typeof change.value === "object" ? change.value : {};

                if (objectType === "page" || (objectType === "instagram" && field === "leadgen")) {
                    const isIg =
                        objectType === "instagram" ||
                        String(val.platform || "").toLowerCase() === "ig" ||
                        String(val.platform || "").toLowerCase() === "instagram";
                    const platform = isIg ? "INSTAGRAM_LEADS" : "FACEBOOK_LEADS";
                    const leadgenId = val.leadgen_id ? String(val.leadgen_id).trim() : "";
                    const unitPayload = { object: objectType, entryId, field, value: val };

                    extracted.push({
                        platform,
                        objectType,
                        eventType: field || "leadgen",
                        externalEventId: leadgenId
                            ? `leadgen:${leadgenId}`
                            : hashDedupKey(`${platform.toLowerCase()}_${field}`, unitPayload),
                        dedupSource: leadgenId ? "EXTERNAL_ID" : "PAYLOAD_HASH",
                        payload: unitPayload,
                    });
                    continue;
                }

                if (objectType === "whatsapp_business_account") {
                    const messages = Array.isArray(val.messages) ? val.messages : [];
                    const statuses = Array.isArray(val.statuses) ? val.statuses : [];
                    const messageEchoes = Array.isArray(val.message_echoes) ? val.message_echoes : [];
                    const metadata = val.metadata || null;
                    const contacts = val.contacts || null;

                    if (messages.length > 0 || statuses.length > 0 || messageEchoes.length > 0) {
                        for (const msg of messages) {
                            const msgId = msg && msg.id ? String(msg.id).trim() : "";
                            const unitPayload = {
                                object: objectType,
                                entryId,
                                field,
                                metadata,
                                contacts,
                                message: msg,
                            };
                            extracted.push({
                                platform: "WHATSAPP_CLOUD",
                                objectType,
                                eventType: "messages",
                                externalEventId: msgId
                                    ? `wa_msg:${msgId}`
                                    : hashDedupKey("wa_msg", unitPayload),
                                dedupSource: msgId ? "EXTERNAL_ID" : "PAYLOAD_HASH",
                                payload: unitPayload,
                            });
                        }

                        for (const echo of messageEchoes) {
                            const echoId = echo && echo.id ? String(echo.id).trim() : "";
                            const unitPayload = {
                                object: objectType,
                                entryId,
                                field: field || "smb_message_echoes",
                                metadata,
                                contacts,
                                message_echo: echo,
                            };
                            extracted.push({
                                platform: "WHATSAPP_CLOUD",
                                objectType,
                                eventType: "smb_message_echoes",
                                externalEventId: echoId
                                    ? `wa_echo:${echoId}`
                                    : hashDedupKey("wa_echo", unitPayload),
                                dedupSource: echoId ? "EXTERNAL_ID" : "PAYLOAD_HASH",
                                payload: unitPayload,
                            });
                        }

                        for (const st of statuses) {
                            const stId = st && st.id ? String(st.id).trim() : "";
                            const stName = st && st.status ? String(st.status).trim().toLowerCase() : "unknown";
                            const stTs = st && st.timestamp ? String(st.timestamp).trim() : "0";
                            const unitPayload = {
                                object: objectType,
                                entryId,
                                field,
                                metadata,
                                status: st,
                            };
                            extracted.push({
                                platform: "WHATSAPP_CLOUD",
                                objectType,
                                eventType: "statuses",
                                externalEventId: stId
                                    ? `wa_status:${stId}:${stName}:${stTs}`
                                    : hashDedupKey("wa_status", unitPayload),
                                dedupSource: stId ? "EXTERNAL_ID" : "PAYLOAD_HASH",
                                payload: unitPayload,
                            });
                        }
                    } else {
                        const unitPayload = { object: objectType, entryId, field, value: val };
                        extracted.push({
                            platform: "WHATSAPP_CLOUD",
                            objectType,
                            eventType: field,
                            externalEventId: hashDedupKey(`wa_${field}`, unitPayload),
                            dedupSource: "PAYLOAD_HASH",
                            payload: unitPayload,
                        });
                    }
                    continue;
                }

                if (objectType === "instagram") {
                    const mid = val.mid || val.message?.mid ? String(val.mid || val.message.mid).trim() : "";
                    const unitPayload = { object: objectType, entryId, field, value: val };
                    extracted.push({
                        platform: "INSTAGRAM_DM",
                        objectType,
                        eventType: field,
                        externalEventId: mid
                            ? `ig_${field}:${mid}`
                            : hashDedupKey(`ig_${field}`, unitPayload),
                        dedupSource: mid ? "EXTERNAL_ID" : "PAYLOAD_HASH",
                        payload: unitPayload,
                    });
                }
            }
        }

        // 2. Instagram / Messenger-style `messaging[]` array
        if (objectType === "instagram" && Array.isArray(entry.messaging)) {
            for (const msgEvent of entry.messaging) {
                if (!msgEvent || typeof msgEvent !== "object") continue;
                const mid = msgEvent.message?.mid
                    ? String(msgEvent.message.mid).trim()
                    : msgEvent.postback?.mid
                        ? String(msgEvent.postback.mid).trim()
                        : "";
                const eventType = msgEvent.message
                    ? "messages"
                    : msgEvent.postback
                        ? "messaging_postbacks"
                        : msgEvent.referral
                            ? "messaging_referrals"
                            : "messaging_event";
                const unitPayload = { object: objectType, entryId, messaging: msgEvent };

                extracted.push({
                    platform: "INSTAGRAM_DM",
                    objectType,
                    eventType,
                    externalEventId: mid
                        ? `ig_${eventType}:${mid}`
                        : hashDedupKey(`ig_${eventType}`, unitPayload),
                    dedupSource: mid ? "EXTERNAL_ID" : "PAYLOAD_HASH",
                    payload: unitPayload,
                });
            }
        }
    }

    // Fallback: valid object envelope with empty/unrecognized entries is still durably recorded
    if (extracted.length === 0) {
        const fallbackPlatform =
            objectType === "whatsapp_business_account"
                ? "WHATSAPP_CLOUD"
                : objectType === "instagram"
                    ? "INSTAGRAM_DM"
                    : "FACEBOOK_LEADS";
        extracted.push({
            platform: fallbackPlatform,
            objectType,
            eventType: "envelope",
            externalEventId: hashDedupKey(`${objectType}_envelope`, payload),
            dedupSource: "PAYLOAD_HASH",
            payload,
        });
    }

    return extracted;
}

/**
 * Computes bounded exponential backoff timestamp for failed event retries.
 * Returns `null` when attempts are exhausted (`attemptCount >= maxAttempts`).
 */
function computeNextRetryAt(attemptCount, maxAttempts = DEFAULT_MAX_ATTEMPTS, now = new Date()) {
    if (attemptCount >= maxAttempts) {
        return null;
    }
    const index = Math.max(0, Math.min(attemptCount - 1, RETRY_BACKOFF_MINUTES.length - 1));
    const delayMs = RETRY_BACKOFF_MINUTES[index] * 60 * 1000;
    return new Date(now.getTime() + delayMs);
}

/**
 * Persists a single extracted webhook event idempotently.
 * - New externalEventId -> creates a `RECEIVED` row (`deliveryCount: 1`).
 * - Duplicate externalEventId -> increments `deliveryCount` and sets `lastDuplicateAt` on
 *   the existing row (never silently discarding duplicates and never duplicating leads).
 */
async function persistSingleEvent(prismaClient, descriptor, now = new Date()) {
    try {
        const created = await prismaClient.metaWebhookEvent.create({
            data: {
                platform: descriptor.platform,
                objectType: descriptor.objectType,
                eventType: descriptor.eventType,
                externalEventId: descriptor.externalEventId,
                dedupSource: descriptor.dedupSource,
                status: "RECEIVED",
                payload: descriptor.payload,
                deliveryCount: 1,
                attemptCount: 0,
                maxAttempts: DEFAULT_MAX_ATTEMPTS,
            },
        });
        return { duplicate: false, event: created };
    } catch (err) {
        // Prisma unique constraint violation on externalEventId -> atomic idempotent duplicate tracking
        if (err && err.code === "P2002") {
            const existing = await prismaClient.metaWebhookEvent.findUnique({
                where: { externalEventId: descriptor.externalEventId },
                select: { id: true },
            });
            if (existing) {
                const updated = await prismaClient.metaWebhookEvent.update({
                    where: { id: existing.id },
                    data: {
                        deliveryCount: { increment: 1 },
                        lastDuplicateAt: now,
                    },
                });
                return { duplicate: true, event: updated };
            }
        }
        throw err;
    }
}

/**
 * Durably persists all events from a cryptographically verified Meta webhook request.
 *
 * Security & Durability Guarantees:
 * 1. Rejects immediately (`401 UNVERIFIED_WEBHOOK_REQUEST`) if `context.signatureVerified !== true`.
 * 2. Returns success ONLY after every extracted event is durably written to PostgreSQL.
 * 3. Wraps any database / schema failure into a `503 WEBHOOK_PERSISTENCE_FAILED` AppError
 *    with sanitized diagnostics so Meta retries delivery instead of losing data.
 */
async function ingestVerifiedWebhookPayload(payload, context = {}, options = {}) {
    if (!context || context.signatureVerified !== true) {
        throw AppError.unauthorized(
            "Refusing to persist unverified Meta webhook payload.",
            "UNVERIFIED_WEBHOOK_REQUEST"
        );
    }

    const descriptors = extractWebhookEvents(payload);
    const prismaClient = options.prismaClient || prisma;
    const now = options.now instanceof Date ? options.now : new Date();

    const persistedEvents = [];
    let createdCount = 0;
    let duplicateCount = 0;

    try {
        for (const descriptor of descriptors) {
            const result = await persistSingleEvent(prismaClient, descriptor, now);
            persistedEvents.push({
                id: result.event.id,
                platform: result.event.platform,
                eventType: result.event.eventType,
                externalEventId: result.event.externalEventId,
                status: result.event.status,
                duplicate: result.duplicate,
                deliveryCount: result.event.deliveryCount,
            });
            if (result.duplicate) duplicateCount += 1;
            else createdCount += 1;
        }
    } catch (dbErr) {
        const safeReason = sanitizeErrorMessage(dbErr?.code || dbErr?.message || "Database error");
        console.error(
            "[MetaWebhookPersistence]",
            JSON.stringify({
                event: "webhook_persistence_failed",
                code: dbErr?.code || "DB_WRITE_FAILED",
                reason: safeReason,
                timestamp: new Date().toISOString(),
            })
        );
        throw new AppError(
            "Temporary webhook persistence failure. Please retry delivery.",
            503,
            "WEBHOOK_PERSISTENCE_FAILED"
        );
    }

    return {
        totalExtracted: descriptors.length,
        createdCount,
        duplicateCount,
        events: persistedEvents,
    };
}

/**
 * Atomically claims a `RECEIVED`, due `RETRY_PENDING`, or lease-expired `PROCESSING` event
 * using conditional `updateMany` compare-and-swap (CAS), incrementing `attemptCount`
 * atomically and issuing a unique cryptographic `lockToken` lease-owner identifier.
 *
 * Prevents simultaneous double-processing across overlapping cron runs or Passenger workers
 * without relying solely on millisecond-precision `lockedAt` comparisons.
 */
async function claimEventForProcessing(eventId, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const now = options.now instanceof Date ? options.now : new Date();
    const leaseCutoff = new Date(now.getTime() - PROCESSING_LEASE_MS);
    const ignoreRetrySchedule = options.ignoreRetrySchedule === true;

    const existing = await prismaClient.metaWebhookEvent.findUnique({
        where: { id: eventId },
    });
    if (!existing) {
        throw AppError.notFound("Webhook event not found.", "WEBHOOK_EVENT_NOT_FOUND");
    }

    if (existing.status === "PROCESSED" || existing.status === "IGNORED") {
        throw AppError.conflict(
            `Webhook event cannot be claimed from terminal status '${existing.status}'.`,
            "EVENT_NOT_CLAIMABLE"
        );
    }

    if (existing.status === "FAILED") {
        throw AppError.conflict(
            "Terminal FAILED webhook event requires an explicit Super Admin retry reset before processing.",
            "EVENT_FAILED_TERMINAL"
        );
    }

    const maxAttempts = existing.maxAttempts || DEFAULT_MAX_ATTEMPTS;
    const lockToken =
        typeof options.lockToken === "string" && options.lockToken.trim()
            ? options.lockToken.trim()
            : crypto.randomUUID();

    const retryPendingClause = ignoreRetrySchedule
        ? { status: "RETRY_PENDING" }
        : {
              status: "RETRY_PENDING",
              OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
          };

    const claimWhere = {
        id: eventId,
        attemptCount: { lt: maxAttempts },
        maxAttempts,
        OR: [
            { status: "RECEIVED" },
            retryPendingClause,
            {
                status: "PROCESSING",
                OR: [{ lockedAt: null }, { lockedAt: { lte: leaseCutoff } }],
            },
        ],
    };

    const claimResult = await prismaClient.metaWebhookEvent.updateMany({
        where: claimWhere,
        data: {
            status: "PROCESSING",
            attemptCount: { increment: 1 },
            lockedAt: now,
            lockToken,
        },
    });

    if (claimResult && claimResult.count === 1) {
        const claimed = await prismaClient.metaWebhookEvent.findUnique({
            where: { id: eventId },
        });
        if (!claimed || claimed.lockToken !== lockToken || claimed.status !== "PROCESSING") {
            throw AppError.conflict(
                "Webhook event lease was reclaimed by another worker immediately after claim.",
                "STALE_EVENT_LEASE"
            );
        }
        return claimed;
    }

    // CAS returned 0 — re-read latest state to return accurate conflict semantics
    const latest = await prismaClient.metaWebhookEvent.findUnique({
        where: { id: eventId },
    });
    if (!latest) {
        throw AppError.notFound("Webhook event not found.", "WEBHOOK_EVENT_NOT_FOUND");
    }

    if (latest.status === "PROCESSED" || latest.status === "IGNORED") {
        throw AppError.conflict(
            `Webhook event cannot be claimed from terminal status '${latest.status}'.`,
            "EVENT_NOT_CLAIMABLE"
        );
    }

    if (latest.status === "FAILED") {
        throw AppError.conflict(
            "Terminal FAILED webhook event requires an explicit Super Admin retry reset before processing.",
            "EVENT_FAILED_TERMINAL"
        );
    }

    if (
        latest.status === "RETRY_PENDING" &&
        latest.nextRetryAt &&
        new Date(latest.nextRetryAt).getTime() > now.getTime() &&
        !ignoreRetrySchedule
    ) {
        throw AppError.conflict(
            "Webhook event backoff window has not elapsed yet.",
            "RETRY_BACKOFF_ACTIVE"
        );
    }

    const latestMaxAttempts = latest.maxAttempts || DEFAULT_MAX_ATTEMPTS;
    if ((latest.attemptCount || 0) >= latestMaxAttempts) {
        const isExpiredProcessing =
            latest.status === "PROCESSING" &&
            (!latest.lockedAt || new Date(latest.lockedAt).getTime() <= leaseCutoff.getTime());

        if (latest.status === "RECEIVED" || latest.status === "RETRY_PENDING" || isExpiredProcessing) {
            await prismaClient.metaWebhookEvent.updateMany({
                where: {
                    id: eventId,
                    attemptCount: { gte: latestMaxAttempts },
                    OR: [
                        { status: "RECEIVED" },
                        { status: "RETRY_PENDING" },
                        {
                            status: "PROCESSING",
                            OR: [{ lockedAt: null }, { lockedAt: { lte: leaseCutoff } }],
                        },
                    ],
                },
                data: {
                    status: "FAILED",
                    lockedAt: null,
                    lockToken: null,
                    nextRetryAt: null,
                    lastErrorCode: "MAX_ATTEMPTS_EXCEEDED",
                    lastErrorMessage: `Exceeded maximum retry attempts (${latestMaxAttempts}).`,
                },
            });
            const failed = await prismaClient.metaWebhookEvent.findUnique({ where: { id: eventId } });
            throw Object.assign(
                AppError.conflict("Maximum retry attempts exceeded.", "RETRY_LIMIT_EXCEEDED"),
                { event: failed }
            );
        }
    }

    if (latest.status === "PROCESSING") {
        throw AppError.conflict(
            "Webhook event is already being processed.",
            "EVENT_ALREADY_PROCESSING"
        );
    }

    throw AppError.conflict(
        "Webhook event state changed concurrently while attempting to claim.",
        "CONCURRENT_STATE_CHANGE"
    );
}

/**
 * Lease-fenced transition from `PROCESSING` -> `PROCESSED`.
 * Rejects stale workers whose `lockToken` no longer owns the active lease.
 */
async function markEventProcessed(eventId, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const now = options.now instanceof Date ? options.now : new Date();
    const lockToken = typeof options.lockToken === "string" ? options.lockToken.trim() : "";

    if (!lockToken) {
        throw AppError.badRequest(
            "A valid lease lockToken is required to mark a webhook event as processed.",
            "MISSING_LEASE_TOKEN"
        );
    }

    const result = await prismaClient.metaWebhookEvent.updateMany({
        where: {
            id: eventId,
            status: "PROCESSING",
            lockToken,
        },
        data: {
            status: "PROCESSED",
            processedAt: now,
            lockedAt: null,
            lockToken: null,
            nextRetryAt: null,
            lastErrorCode: null,
            lastErrorMessage: null,
        },
    });

    if (!result || result.count !== 1) {
        throw AppError.conflict(
            "Stale worker lease: webhook event was already reclaimed or transitioned by another worker.",
            "STALE_EVENT_LEASE"
        );
    }

    return prismaClient.metaWebhookEvent.findUnique({ where: { id: eventId } });
}

/**
 * Lease-fenced error transition from `PROCESSING` -> `RETRY_PENDING` | `FAILED`.
 * Rejects stale workers whose `lockToken` no longer owns the active lease.
 */
async function recordEventFailure(eventId, err, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const now = options.now instanceof Date ? options.now : new Date();
    const lockToken = typeof options.lockToken === "string" ? options.lockToken.trim() : "";

    if (!lockToken) {
        throw AppError.badRequest(
            "A valid lease lockToken is required to record a webhook event failure.",
            "MISSING_LEASE_TOKEN"
        );
    }

    const existing = await prismaClient.metaWebhookEvent.findUnique({
        where: { id: eventId },
    });
    if (!existing) {
        throw AppError.notFound("Webhook event not found.", "WEBHOOK_EVENT_NOT_FOUND");
    }

    if (existing.status !== "PROCESSING" || existing.lockToken !== lockToken) {
        throw AppError.conflict(
            "Stale worker lease: failure update rejected because webhook event was already reclaimed or updated.",
            "STALE_EVENT_LEASE"
        );
    }

    const attemptCount = options.attemptCount ?? existing.attemptCount ?? 1;
    const maxAttempts = options.maxAttempts ?? existing.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    const nonRetryable = Boolean(err && err.nonRetryable === true);
    const nextRetryAt = nonRetryable ? null : computeNextRetryAt(attemptCount, maxAttempts, now);
    const nextStatus = nextRetryAt ? "RETRY_PENDING" : "FAILED";

    const safeCode =
        typeof err?.code === "string" && err.code.trim()
            ? err.code.trim().slice(0, 64)
            : "PROCESSING_ERROR";
    const safeMessage = sanitizeErrorMessage(err?.message || String(err || "Processing failed"));

    const result = await prismaClient.metaWebhookEvent.updateMany({
        where: {
            id: eventId,
            status: "PROCESSING",
            lockToken,
        },
        data: {
            status: nextStatus,
            nextRetryAt,
            lockedAt: null,
            lockToken: null,
            lastErrorCode: safeCode,
            lastErrorMessage: safeMessage,
        },
    });

    if (!result || result.count !== 1) {
        throw AppError.conflict(
            "Stale worker lease: failure update rejected because webhook event was reclaimed concurrently.",
            "STALE_EVENT_LEASE"
        );
    }

    return prismaClient.metaWebhookEvent.findUnique({ where: { id: eventId } });
}

/**
 * Executes a supplied local processor function against a persisted webhook event
 * with atomic claiming, unique `lockToken` lease fencing, and full lifecycle tracking.
 */
async function processWebhookEvent(eventId, processorFn, options = {}) {
    if (typeof processorFn !== "function") {
        throw AppError.badRequest("A processor function is required.", "INVALID_PROCESSOR");
    }
    const claimed = await claimEventForProcessing(eventId, options);
    const fencedOptions = {
        ...options,
        lockToken: claimed.lockToken,
        attemptCount: claimed.attemptCount,
        maxAttempts: claimed.maxAttempts,
    };

    try {
        await processorFn(claimed);
        const processed = await markEventProcessed(eventId, fencedOptions);
        return { ok: true, event: processed };
    } catch (err) {
        if (err && err.code === "STALE_EVENT_LEASE") {
            return { ok: false, staleLease: true, code: "STALE_EVENT_LEASE", event: null };
        }
        try {
            const failedOrQueued = await recordEventFailure(eventId, err, fencedOptions);
            return { ok: false, event: failedOrQueued };
        } catch (fenceErr) {
            if (fenceErr && fenceErr.code === "STALE_EVENT_LEASE") {
                return { ok: false, staleLease: true, code: "STALE_EVENT_LEASE", event: null };
            }
            throw fenceErr;
        }
    }
}

function formatRedactedEvent(row, includePayload = false) {
    if (!row) return null;
    const base = {
        id: row.id,
        platform: row.platform,
        objectType: row.objectType,
        eventType: row.eventType,
        externalEventId: row.externalEventId,
        dedupSource: row.dedupSource,
        status: row.status,
        deliveryCount: row.deliveryCount ?? 1,
        lastDuplicateAt: row.lastDuplicateAt ? new Date(row.lastDuplicateAt).toISOString() : null,
        attemptCount: row.attemptCount ?? 0,
        maxAttempts: row.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        nextRetryAt: row.nextRetryAt ? new Date(row.nextRetryAt).toISOString() : null,
        lockedAt: row.lockedAt ? new Date(row.lockedAt).toISOString() : null,
        processedAt: row.processedAt ? new Date(row.processedAt).toISOString() : null,
        lastErrorCode: row.lastErrorCode || null,
        lastErrorMessage: row.lastErrorMessage ? sanitizeErrorMessage(row.lastErrorMessage) : null,
        branchId: row.branchId || null,
        createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
        updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    };

    if (includePayload) {
        base.redactedPayload = redactWebhookPayload(row.payload);
    }

    return base;
}

/**
 * SUPER_ADMIN paginated webhook event listing (filters by platform, status, eventType).
 */
async function listWebhookEvents(currentUser, query = {}, options = {}) {
    assertSuperAdmin(currentUser);
    const prismaClient = options.prismaClient || prisma;

    const where = {};
    if (query.platform) {
        const p = String(query.platform).trim().toUpperCase();
        if (!VALID_META_PLATFORMS.includes(p)) {
            throw AppError.badRequest(`Invalid platform filter '${query.platform}'.`, "INVALID_META_PLATFORM");
        }
        where.platform = p;
    }

    if (query.status) {
        const s = String(query.status).trim().toUpperCase();
        if (!VALID_EVENT_STATUSES.includes(s)) {
            throw AppError.badRequest(`Invalid event status filter '${query.status}'.`, "INVALID_EVENT_STATUS");
        }
        where.status = s;
    }

    if (query.eventType) {
        where.eventType = String(query.eventType).trim();
    }

    if (query.failedOnly === "true" || query.failedOnly === true) {
        where.status = { in: ["FAILED", "RETRY_PENDING"] };
    }

    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const [events, total] = await Promise.all([
        prismaClient.metaWebhookEvent.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        prismaClient.metaWebhookEvent.count({ where }),
    ]);

    return {
        events: (events || []).map((e) => formatRedactedEvent(e, false)),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}

/**
 * SUPER_ADMIN single webhook event inspection with secrets & PII redacted.
 */
async function getWebhookEventById(currentUser, eventId, options = {}) {
    assertSuperAdmin(currentUser);
    if (typeof eventId !== "string" || !eventId.trim()) {
        throw AppError.badRequest("Webhook event ID is required.", "VALIDATION_ERROR");
    }

    const prismaClient = options.prismaClient || prisma;
    const row = await prismaClient.metaWebhookEvent.findUnique({
        where: { id: eventId.trim() },
    });

    if (!row) {
        throw AppError.notFound("Webhook event not found.", "WEBHOOK_EVENT_NOT_FOUND");
    }

    return formatRedactedEvent(row, true);
}

/**
 * SUPER_ADMIN controlled manual retry for `FAILED` or `RETRY_PENDING` webhook events.
 * Enforces bounded retry ceilings and records an AuditLog entry.
 */
async function retryWebhookEvent(currentUser, eventId, body = {}, options = {}) {
    assertSuperAdmin(currentUser);
    if (typeof eventId !== "string" || !eventId.trim()) {
        throw AppError.badRequest("Webhook event ID is required.", "VALIDATION_ERROR");
    }

    const prismaClient = options.prismaClient || prisma;
    const now = options.now instanceof Date ? options.now : new Date();
    const actorId = currentUser.userId || currentUser.id;

    const existing = await prismaClient.metaWebhookEvent.findUnique({
        where: { id: eventId.trim() },
    });
    if (!existing) {
        throw AppError.notFound("Webhook event not found.", "WEBHOOK_EVENT_NOT_FOUND");
    }

    if (existing.status === "RECEIVED") {
        throw AppError.conflict(
            "Webhook event is still awaiting initial processing and cannot be manually retried.",
            "EVENT_NOT_ATTEMPTED"
        );
    }

    if (existing.status === "PROCESSED") {
        throw AppError.conflict("Webhook event has already been processed.", "EVENT_ALREADY_PROCESSED");
    }

    if (existing.status === "IGNORED") {
        throw AppError.conflict("Ignored webhook event cannot be retried.", "EVENT_IGNORED");
    }

    if (existing.status === "PROCESSING" && existing.lockedAt) {
        const lockAgeMs = now.getTime() - new Date(existing.lockedAt).getTime();
        if (lockAgeMs < PROCESSING_LEASE_MS) {
            throw AppError.conflict("Webhook event is currently being processed.", "EVENT_CURRENTLY_PROCESSING");
        }
    }

    const attemptCount = existing.attemptCount ?? 0;
    let maxAttempts = existing.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;

    if (attemptCount >= HARD_MAX_RETRY_ATTEMPTS) {
        throw AppError.conflict(
            `Hard retry ceiling (${HARD_MAX_RETRY_ATTEMPTS} attempts) reached for this webhook event.`,
            "HARD_RETRY_LIMIT_EXCEEDED"
        );
    }

    if (attemptCount >= maxAttempts) {
        if (body && body.extendMaxAttempts === true) {
            maxAttempts = Math.min(HARD_MAX_RETRY_ATTEMPTS, attemptCount + 1);
        } else {
            throw AppError.conflict(
                `Event has exhausted its ${maxAttempts} configured attempts. Pass 'extendMaxAttempts: true' to authorize one additional bounded retry.`,
                "RETRY_LIMIT_EXCEEDED"
            );
        }
    }

    const leaseCutoff = new Date(now.getTime() - PROCESSING_LEASE_MS);
    const retryWhere = {
        id: existing.id,
        status: existing.status,
        attemptCount: existing.attemptCount ?? 0,
        maxAttempts: existing.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    };

    if (existing.status === "PROCESSING") {
        retryWhere.lockToken = existing.lockToken ?? null;
        retryWhere.OR = [{ lockedAt: null }, { lockedAt: { lte: leaseCutoff } }];
    }

    // Wrap CAS retry transition + AuditLog write atomically so failed audit logging
    // rolls back the retry and never leaves an un-audited state change.
    const executeRetryWithAudit = async (tx) => {
        const retryResult = await tx.metaWebhookEvent.updateMany({
            where: retryWhere,
            data: {
                status: "RETRY_PENDING",
                maxAttempts,
                nextRetryAt: now,
                lockedAt: null,
                lockToken: null,
            },
        });

        if (!retryResult || retryResult.count !== 1) {
            throw AppError.conflict(
                "Webhook event state changed concurrently. Refresh and try again.",
                "CONCURRENT_STATE_CHANGE"
            );
        }

        const updated = await tx.metaWebhookEvent.findUnique({
            where: { id: existing.id },
        });

        await tx.auditLog.create({
            data: {
                actorId,
                entity: "MetaWebhookEvent",
                entityId: existing.id,
                field: "manual_retry_queued",
                oldValue: JSON.stringify({
                    status: existing.status,
                    attemptCount,
                    maxAttempts: existing.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
                }),
                newValue: JSON.stringify({
                    status: updated.status,
                    attemptCount: updated.attemptCount,
                    maxAttempts: updated.maxAttempts,
                    nextRetryAt: now.toISOString(),
                }),
            },
        });

        return updated;
    };

    const updated =
        typeof prismaClient.$transaction === "function"
            ? await prismaClient.$transaction(executeRetryWithAudit)
            : await executeRetryWithAudit(prismaClient);

    return formatRedactedEvent(updated, true);
}

module.exports = {
    DEFAULT_MAX_ATTEMPTS,
    HARD_MAX_RETRY_ATTEMPTS,
    PROCESSING_LEASE_MS,
    RETRY_BACKOFF_MINUTES,
    VALID_EVENT_STATUSES,
    sanitizeErrorMessage,
    redactWebhookPayload,
    extractWebhookEvents,
    computeNextRetryAt,
    ingestVerifiedWebhookPayload,
    claimEventForProcessing,
    markEventProcessed,
    recordEventFailure,
    processWebhookEvent,
    listWebhookEvents,
    getWebhookEventById,
    retryWebhookEvent,
};
