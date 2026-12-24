"use strict";

/**
 * whatsapp-cloud.service.js
 *
 * Phase 2C Step 2 — WhatsApp Business Cloud API & Encrypted Document Staging Queue.
 *
 * Option A Strategy:
 * - Dedicated secondary official DreamSky Nepal number for Cloud API webhooks & messaging.
 * - Live WhatsApp Business App number remains untouched for Click-to-Chat (wa.me).
 *
 * Capabilities:
 * - Processes `whatsapp_business_account` `statuses` events (monotonic SENT -> DELIVERED -> READ / FAILED).
 * - Processes inbound `messages` (text) events with `MetaContactLink` + `phone.util.js` deduplication.
 * - Downloads inbound `document`/`image` media using `Authorization: Bearer <token>`,
 *   enforces <= 15 MB & allowed MIME types, encrypts with AES-256-GCM (`encryption.util.js`),
 *   saves under `staging/whatsapp/<id>.enc` (`storage.util.js`), and creates
 *   `MetaStagedDocument(status: "PENDING_REVIEW")` — never auto-writing to `Document`.
 * - Outbound `sendWhatsAppMessage()` enforces the 24-hour customer service window for free-form text
 *   (allowing approved `template` messages outside the window) and logs `MetaMessageLog`,
 *   `CommunicationLog`, and `AuditLog`.
 * - Staging queue review APIs: `listStagedDocuments`, `approveStagedDocument`, `rejectStagedDocument`.
 */

const crypto = require("crypto");
const prisma = require("../prisma");
const AppError = require("../utils/apiError");
const { normalizeToE164, normalizePhoneDigits } = require("../utils/phone.util");
const encryptionUtil = require("../utils/encryption.util");
const storageUtil = require("../utils/storage.util");
const studentService = require("./student.service");
const documentService = require("./document.service");
const metaConfigService = require("./meta-config.service");
const metaWebhookService = require("./meta-webhook.service");

const DEFAULT_GRAPH_API_VERSION = "v21.0";
const DEFAULT_FETCH_TIMEOUT_MS = 10000;
const MAX_MEDIA_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
const WHATSAPP_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

const ALLOWED_MEDIA_MIME_TYPES = Object.freeze(
    new Set([
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
    ])
);

const MIME_TO_EXT = Object.freeze({
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
});

const STATUS_MAP = Object.freeze({
    queued: "QUEUED",
    sent: "SENT",
    delivered: "DELIVERED",
    read: "READ",
    failed: "FAILED",
});

// Prevent out-of-order Meta webhook retries from downgrading terminal/higher delivery states
const STATUS_RANK = Object.freeze({
    QUEUED: 0,
    SENT: 1,
    DELIVERED: 2,
    READ: 3,
    RECEIVED: 1,
    FAILED: 2, // FAILED can supersede QUEUED/SENT but not READ/DELIVERED
});

const ALLOWED_STAFF_ROLES = Object.freeze([
    "SUPER_ADMIN",
    "BRANCH_ADMIN",
    "COUNSELOR",
    "FRONT_DESK",
]);

const SYSTEM_DUP_ACTOR = Object.freeze({
    id: "system:whatsapp-cloud",
    userId: "system:whatsapp-cloud",
    role: "SUPER_ADMIN",
    branchId: null,
});

function sanitizeText(value, maxLen = 240) {
    if (value === null || value === undefined) return "";
    return String(value)
        .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
        .replace(/EAAG[A-Za-z0-9_-]{8,}/g, "[REDACTED_TOKEN]")
        .slice(0, maxLen);
}

function normalizeMimeType(rawMime) {
    if (typeof rawMime !== "string") return "";
    return rawMime.split(";")[0].trim().toLowerCase();
}

function buildSafeStorageId(rawId) {
    const cleaned = String(rawId || "")
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .slice(0, 64);
    const hash = crypto.createHash("sha256").update(String(rawId || Date.now())).digest("hex").slice(0, 12);
    return cleaned ? `${cleaned}_${hash}` : `media_${hash}`;
}

function isValidBranchId(value) {
    return typeof value === "string" && value.trim().length > 0;
}

function resolveStudentBranchId(student) {
    if (!student) return null;
    if (student.assignedCounselorId) {
        return student.assignedCounselor?.branchId || null;
    }
    return student.academicBackground?.branchId || null;
}

async function createInAppNotifications(prismaClient, recipientUserIds, { subject, body, payload }) {
    if (!prismaClient?.notification || typeof prismaClient.notification.create !== "function") {
        return 0;
    }
    const uniqueIds = [...new Set((recipientUserIds || []).filter((id) => typeof id === "string" && id.trim()))];
    let created = 0;
    for (const recipientUserId of uniqueIds) {
        try {
            await prismaClient.notification.create({
                data: {
                    channel: "IN_APP",
                    recipientUserId,
                    subject,
                    body,
                    status: "QUEUED",
                    payload,
                },
            });
            created += 1;
        } catch (err) {
            console.warn("[WhatsAppCloud] Notification create note:", sanitizeText(err?.message));
        }
    }
    return created;
}

async function resolveStaffRecipients(prismaClient, roles, branchId = null) {
    if (!prismaClient?.user || typeof prismaClient.user.findMany !== "function") {
        return [];
    }
    const roleList = Array.isArray(roles) ? roles : [roles];
    const where = branchId
        ? {
              status: "ACTIVE",
              OR: [
                  { role: "SUPER_ADMIN" },
                  { role: { in: roleList.filter((r) => r !== "SUPER_ADMIN") }, branchId },
              ],
          }
        : { status: "ACTIVE", role: { in: roleList } };

    const users = await prismaClient.user.findMany({
        where,
        select: { id: true, role: true, branchId: true },
    });
    return (users || [])
        .filter((u) => {
            if (!u || !u.id) return false;
            if (u.role === "SUPER_ADMIN") return roleList.includes("SUPER_ADMIN");
            if (!roleList.includes(u.role)) return false;
            if (branchId && u.branchId !== branchId) return false;
            return true;
        })
        .map((u) => u.id);
}

async function resolveCredentials(options, prismaClient, env) {
    if (options.credentials) return options.credentials;
    return metaConfigService.resolveDecryptedPlatformCredentials("WHATSAPP_CLOUD", {
        internalCaller: true,
        prismaClient,
        env,
    });
}

/**
 * Fetches temporary media metadata + binary bytes from Meta Graph API.
 * Strictly enforces Bearer header, allowed MIME types, and <= 15 MB binary size.
 */
async function downloadWhatsAppMedia(mediaId, accessToken, options = {}) {
    const cleanId = typeof mediaId === "string" ? mediaId.trim() : "";
    if (!cleanId) {
        throw AppError.badRequest("Missing WhatsApp media ID.", "MISSING_MEDIA_ID");
    }
    const token = typeof accessToken === "string" ? accessToken.trim() : "";
    if (!token) {
        throw new AppError("WhatsApp Cloud API access token is not configured.", 503, "META_ACCESS_TOKEN_MISSING");
    }

    const fetchFn = options.fetchFn || globalThis.fetch;
    if (typeof fetchFn !== "function") {
        throw new AppError("HTTP fetch implementation is unavailable.", 500, "FETCH_UNAVAILABLE");
    }

    const env = options.env || process.env;
    const apiVersion = String(env.META_GRAPH_API_VERSION || DEFAULT_GRAPH_API_VERSION).trim();
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_FETCH_TIMEOUT_MS;
    const declaredMime = normalizeMimeType(options.declaredMimeType);

    if (declaredMime && !ALLOWED_MEDIA_MIME_TYPES.has(declaredMime)) {
        throw AppError.badRequest(
            `Unsupported WhatsApp media MIME type '${declaredMime}'. Allowed: ${Array.from(ALLOWED_MEDIA_MIME_TYPES).join(", ")}.`,
            "UNSUPPORTED_MEDIA_TYPE"
        );
    }

    const metaUrl = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(cleanId)}`;
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
        // Step 1: Retrieve temporary media download URL & metadata
        const metaRes = await fetchFn(metaUrl, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json",
            },
            ...(controller ? { signal: controller.signal } : {}),
        });

        let metaJson = null;
        try {
            metaJson = await metaRes.json();
        } catch {
            metaJson = null;
        }

        if (!metaRes || !metaRes.ok || !metaJson?.url) {
            const msg = sanitizeText(metaJson?.error?.message || `Media metadata HTTP ${metaRes?.status ?? "unknown"}`);
            throw new AppError(`WhatsApp media lookup failed: ${msg}`, 502, "WHATSAPP_MEDIA_LOOKUP_FAILED");
        }

        const resolvedMime = normalizeMimeType(metaJson.mime_type || declaredMime);
        if (!ALLOWED_MEDIA_MIME_TYPES.has(resolvedMime)) {
            throw AppError.badRequest(
                `Unsupported WhatsApp media MIME type '${resolvedMime || "unknown"}'. Allowed: ${Array.from(ALLOWED_MEDIA_MIME_TYPES).join(", ")}.`,
                "UNSUPPORTED_MEDIA_TYPE"
            );
        }

        const declaredSize = Number(metaJson.file_size);
        if (Number.isFinite(declaredSize) && declaredSize > MAX_MEDIA_SIZE_BYTES) {
            throw AppError.badRequest(
                `WhatsApp media exceeds maximum allowed size of 15 MB (${declaredSize} bytes).`,
                "MEDIA_TOO_LARGE"
            );
        }

        // Step 2: Download temporary binary immediately with Bearer auth
        const binRes = await fetchFn(metaJson.url, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`,
            },
            ...(controller ? { signal: controller.signal } : {}),
        });

        if (!binRes || !binRes.ok) {
            throw new AppError(
                `WhatsApp media binary download failed (HTTP ${binRes?.status ?? "unknown"}).`,
                502,
                "WHATSAPP_MEDIA_DOWNLOAD_FAILED"
            );
        }

        const arrayBuf = await binRes.arrayBuffer();
        const buffer = Buffer.from(arrayBuf);
        if (buffer.length === 0) {
            throw AppError.badRequest("Downloaded WhatsApp media file is empty.", "EMPTY_MEDIA_FILE");
        }
        if (buffer.length > MAX_MEDIA_SIZE_BYTES) {
            throw AppError.badRequest(
                `Downloaded WhatsApp media exceeds maximum allowed size of 15 MB (${buffer.length} bytes).`,
                "MEDIA_TOO_LARGE"
            );
        }

        const sha256Hash = crypto.createHash("sha256").update(buffer).digest("hex");
        return {
            buffer,
            mimeType: resolvedMime,
            fileSize: buffer.length,
            sha256Hash,
        };
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/**
 * Processes a WhatsApp `statuses` webhook event and updates `MetaMessageLog.deliveryStatus`
 * monotonically (`SENT -> DELIVERED -> READ` / `FAILED`) without leaking secrets.
 */
async function processWhatsAppStatusEvent(webhookEvent, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const statusObj = webhookEvent?.payload?.status;
    if (!statusObj || typeof statusObj !== "object") {
        throw AppError.badRequest("Missing status payload in WhatsApp webhook event.", "INVALID_STATUS_PAYLOAD");
    }

    const externalMessageId = statusObj.id ? String(statusObj.id).trim() : "";
    if (!externalMessageId) {
        throw AppError.badRequest("WhatsApp status event missing message id.", "MISSING_MESSAGE_ID");
    }

    const rawStatus = String(statusObj.status || "").trim().toLowerCase();
    const mappedStatus = STATUS_MAP[rawStatus];
    if (!mappedStatus) {
        return { status: "ignored_unknown_status", rawStatus, externalMessageId };
    }

    const statusTimestamp = statusObj.timestamp
        ? new Date(Number(statusObj.timestamp) * 1000)
        : (options.now instanceof Date ? options.now : new Date());
    const validTs = Number.isNaN(statusTimestamp.getTime()) ? new Date() : statusTimestamp;

    const firstError = Array.isArray(statusObj.errors) && statusObj.errors[0] ? statusObj.errors[0] : null;
    const errorCode = firstError?.code !== undefined ? sanitizeText(firstError.code, 64) : null;
    const errorMessage = firstError
        ? sanitizeText(firstError.title || firstError.message || "Delivery failed")
        : null;

    const existing = await prismaClient.metaMessageLog.findUnique({
        where: { externalMessageId },
    });

    if (!existing) {
        // Record placeholder so late status events aren't silently discarded
        const created = await prismaClient.metaMessageLog.create({
            data: {
                platform: "WHATSAPP_CLOUD",
                externalMessageId,
                webhookEventId: webhookEvent?.id || null,
                direction: "OUTBOUND",
                messageType: "unknown",
                externalRecipientId: statusObj.recipient_id ? String(statusObj.recipient_id) : null,
                deliveryStatus: mappedStatus,
                errorCode,
                errorMessage,
                ...(mappedStatus === "SENT" ? { sentAt: validTs } : {}),
                ...(mappedStatus === "DELIVERED" ? { deliveredAt: validTs } : {}),
                ...(mappedStatus === "READ" ? { readAt: validTs } : {}),
                ...(mappedStatus === "FAILED" ? { failedAt: validTs } : {}),
            },
        });
        return { status: "status_created", deliveryStatus: created.deliveryStatus, messageLog: created };
    }

    const currentRank = STATUS_RANK[existing.deliveryStatus] ?? 0;
    const incomingRank = STATUS_RANK[mappedStatus] ?? 0;

    // Never downgrade READ -> DELIVERED/SENT or DELIVERED -> SENT/FAILED
    if (
        (existing.deliveryStatus === "READ" && mappedStatus !== "READ") ||
        (existing.deliveryStatus === "DELIVERED" && ["SENT", "QUEUED", "FAILED"].includes(mappedStatus)) ||
        (incomingRank < currentRank && mappedStatus !== "FAILED")
    ) {
        return {
            status: "status_skipped_stale",
            currentStatus: existing.deliveryStatus,
            incomingStatus: mappedStatus,
            externalMessageId,
        };
    }

    const updateData = {
        deliveryStatus: mappedStatus,
        ...(mappedStatus === "SENT" && !existing.sentAt ? { sentAt: validTs } : {}),
        ...(mappedStatus === "DELIVERED" ? { deliveredAt: validTs } : {}),
        ...(mappedStatus === "READ" ? { readAt: validTs } : {}),
        ...(mappedStatus === "FAILED" ? { failedAt: validTs, errorCode, errorMessage } : {}),
    };

    const updated = await prismaClient.metaMessageLog.update({
        where: { id: existing.id },
        data: updateData,
    });

    return {
        status: "status_updated",
        deliveryStatus: updated.deliveryStatus,
        previousStatus: existing.deliveryStatus,
        messageLog: updated,
    };
}

/**
 * Matches or creates a CRM `Student` and `MetaContactLink` for an inbound WhatsApp sender.
 */
async function resolveInboundWhatsAppContact(prismaClient, { fromRaw, profileName, defaultBranchId, now }) {
    const phoneNorm = normalizeToE164(fromRaw);
    const normalizedPhone = phoneNorm.valid ? phoneNorm.e164 : fromRaw;
    const externalUserId = phoneNorm.valid ? phoneNorm.waDigits : String(fromRaw).replace(/\D/g, "") || fromRaw;
    const windowExpiresAt = new Date(now.getTime() + WHATSAPP_SERVICE_WINDOW_MS);

    // 1. Check existing MetaContactLink first
    const existingLink = await prismaClient.metaContactLink.findUnique({
        where: {
            platform_externalUserId: {
                platform: "WHATSAPP_CLOUD",
                externalUserId,
            },
        },
    });

    if (existingLink?.studentId) {
        const linkedStudent = await prismaClient.student.findUnique({
            where: { id: existingLink.studentId },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                source: true,
                assignedCounselorId: true,
                academicBackground: true,
                assignedCounselor: { select: { id: true, branchId: true } },
            },
        });

        if (linkedStudent) {
            const updatedLink = await prismaClient.metaContactLink.update({
                where: { id: existingLink.id },
                data: {
                    lastInboundAt: now,
                    serviceWindowExpiresAt: windowExpiresAt,
                    ...(profileName ? { displayName: profileName } : {}),
                    normalizedPhone,
                },
            });
            return {
                isNewLead: false,
                matchedBy: "meta_contact_link",
                student: linkedStudent,
                contactLink: updatedLink,
                branchId: resolveStudentBranchId(linkedStudent) || existingLink.branchId || defaultBranchId || null,
            };
        }
    }

    // 2. Fall back to CRM phone duplicate detection
    const dupCheck = await studentService.checkDuplicateStudent(
        { phone: normalizedPhone || fromRaw },
        SYSTEM_DUP_ACTOR,
        { prismaClient }
    );

    const match = dupCheck?.hasDuplicate && Array.isArray(dupCheck.matches) && dupCheck.matches[0]
        ? dupCheck.matches[0]
        : null;

    if (match) {
        const existingStudent = await prismaClient.student.findUnique({
            where: { id: match.id },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                source: true,
                assignedCounselorId: true,
                academicBackground: true,
                assignedCounselor: { select: { id: true, branchId: true } },
            },
        });
        const branchId = resolveStudentBranchId(existingStudent) || defaultBranchId || null;

        const contactLink = await prismaClient.metaContactLink.upsert({
            where: {
                platform_externalUserId: {
                    platform: "WHATSAPP_CLOUD",
                    externalUserId,
                },
            },
            update: {
                studentId: match.id,
                branchId,
                normalizedPhone,
                ...(profileName ? { displayName: profileName } : {}),
                lastInboundAt: now,
                serviceWindowExpiresAt: windowExpiresAt,
            },
            create: {
                platform: "WHATSAPP_CLOUD",
                externalUserId,
                studentId: match.id,
                branchId,
                normalizedPhone,
                displayName: profileName || null,
                lastInboundAt: now,
                serviceWindowExpiresAt: windowExpiresAt,
            },
        });

        return {
            isNewLead: false,
            matchedBy: "phone",
            student: existingStudent,
            contactLink,
            branchId,
        };
    }

    // 3. Unmatched sender -> create unassigned LEAD with source: "whatsapp"
    const nameParts = (profileName || "").trim().split(/\s+/).filter(Boolean);
    const firstName = nameParts[0] || "WhatsApp";
    const lastName = nameParts.slice(1).join(" ") || "Lead";

    const newStudent = await prismaClient.student.create({
        data: {
            firstName,
            lastName,
            // Fall back to a unique suppressed @no-email.internal address so blank-email leads
            // succeed even when PostgreSQL enforces NOT NULL on Student.email (matches student.service.js).
            email: `lead.${crypto.randomUUID()}@no-email.internal`,
            phone: normalizedPhone,
            source: "whatsapp",
            currentStage: "LEAD",
            leadStage: "NEW",
            assignedCounselorId: null,
            isActive: true,
            academicBackground: {
                leadStage: "NEW",
                branchId: defaultBranchId || null,
                metaPlatform: "WHATSAPP_CLOUD",
            },
            notes: `Captured via WhatsApp Cloud API (${normalizedPhone})`,
        },
    });

    const contactLink = await prismaClient.metaContactLink.create({
        data: {
            platform: "WHATSAPP_CLOUD",
            externalUserId,
            studentId: newStudent.id,
            branchId: defaultBranchId || null,
            normalizedPhone,
            displayName: profileName || null,
            lastInboundAt: now,
            serviceWindowExpiresAt: windowExpiresAt,
        },
    });

    return {
        isNewLead: true,
        matchedBy: null,
        student: newStudent,
        contactLink,
        branchId: defaultBranchId || null,
    };
}

/**
 * Processes an inbound WhatsApp `messages` webhook event (text, document, image).
 * Media messages are encrypted and queued in `MetaStagedDocument(PENDING_REVIEW)`
 * and never written to the permanent `Document` table automatically.
 */
async function processWhatsAppInboundMessage(webhookEvent, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const env = options.env || process.env;
    const now = options.now instanceof Date ? options.now : new Date();
    const message = webhookEvent?.payload?.message;

    if (!message || typeof message !== "object") {
        throw AppError.badRequest("Missing message payload in WhatsApp webhook event.", "INVALID_MESSAGE_PAYLOAD");
    }

    const externalMessageId = message.id ? String(message.id).trim() : "";
    if (!externalMessageId) {
        throw AppError.badRequest("WhatsApp message payload missing id.", "MISSING_MESSAGE_ID");
    }

    // Idempotency on MetaMessageLog.externalMessageId
    const existingLog = await prismaClient.metaMessageLog.findUnique({
        where: { externalMessageId },
    });
    if (existingLog) {
        return {
            status: "already_processed",
            duplicate: true,
            messageLog: existingLog,
            studentId: existingLog.studentId,
        };
    }

    const fromRaw = message.from ? String(message.from).trim() : "";
    if (!fromRaw) {
        throw AppError.badRequest("WhatsApp message missing sender 'from' phone.", "MISSING_SENDER");
    }

    const contacts = Array.isArray(webhookEvent?.payload?.contacts) ? webhookEvent.payload.contacts : [];
    const profileName = contacts[0]?.profile?.name ? String(contacts[0].profile.name).trim() : null;

    const messageType = String(message.type || "text").trim().toLowerCase();
    const isMediaMessage = messageType === "document" || messageType === "image";

    // Pre-validate media & download BEFORE opening student creation for media messages
    let credentials = null;
    if (isMediaMessage) {
        credentials = await resolveCredentials(options, prismaClient, env);
        if (!credentials || !credentials.accessToken) {
            throw new AppError(
                "WhatsApp Cloud API access token is not configured for media download.",
                503,
                "META_ACCESS_TOKEN_MISSING"
            );
        }
    } else if (!options.credentials && prismaClient?.metaIntegrationConfig) {
        credentials = await resolveCredentials(options, prismaClient, env).catch(() => null);
    } else {
        credentials = options.credentials || null;
    }

    const defaultBranchId = credentials?.defaultBranchId || webhookEvent?.branchId || null;

    let mediaInfo = null;
    let encryptedMedia = null;
    let stagedFileUrl = null;
    let mediaObj = null;

    if (isMediaMessage) {
        mediaObj = message[messageType];
        const mediaId = mediaObj?.id ? String(mediaObj.id).trim() : "";
        if (!mediaId) {
            throw AppError.badRequest(`WhatsApp ${messageType} message missing media id.`, "MISSING_MEDIA_ID");
        }

        // Check staged-document idempotency first
        const existingStaged = await prismaClient.metaStagedDocument.findUnique({
            where: { externalMediaId: mediaId },
        });
        if (!existingStaged) {
            mediaInfo = await downloadWhatsAppMedia(mediaId, credentials.accessToken, {
                fetchFn: options.fetchFn,
                env,
                timeoutMs: options.timeoutMs,
                declaredMimeType: mediaObj.mime_type,
            });
            const encryptFn = options.encryptFn || encryptionUtil.encrypt;
            const saveFileFn = options.saveFileFn || storageUtil.saveFile;
            encryptedMedia = encryptFn(mediaInfo.buffer);
            const ext = MIME_TO_EXT[mediaInfo.mimeType] || "bin";
            stagedFileUrl = `staging/whatsapp/${buildSafeStorageId(mediaId)}.${ext}.enc`;
            await saveFileFn(stagedFileUrl, encryptedMedia);
        }
    }

    const textBody =
        messageType === "text"
            ? String(message.text?.body || "").trim()
            : isMediaMessage
              ? String(mediaObj?.caption || mediaObj?.filename || `[WhatsApp ${messageType}]`).trim()
              : `[WhatsApp ${messageType} message]`;

    const inboundTs = message.timestamp ? new Date(Number(message.timestamp) * 1000) : now;
    const validTs = Number.isNaN(inboundTs.getTime()) ? now : inboundTs;

    const persistInbound = async (tx) => {
        const resolved = await resolveInboundWhatsAppContact(tx, {
            fromRaw,
            profileName,
            defaultBranchId,
            now: validTs,
        });

        const commContent = isMediaMessage
            ? `[WhatsApp Cloud ${messageType} received — queued for review]\n${textBody}`
            : `[WhatsApp Cloud inbound]\n${textBody}`;

        const commLog = await tx.communicationLog.create({
            data: {
                studentId: resolved.student.id,
                channel: "WHATSAPP",
                direction: "INBOUND",
                content: commContent,
                authorId: null,
            },
        });

        const messageLog = await tx.metaMessageLog.create({
            data: {
                platform: "WHATSAPP_CLOUD",
                externalMessageId,
                webhookEventId: webhookEvent?.id || null,
                studentId: resolved.student.id,
                branchId: resolved.branchId,
                communicationLogId: commLog.id,
                direction: "INBOUND",
                messageType,
                externalRecipientId: fromRaw,
                body: textBody || null,
                mediaId: isMediaMessage && mediaObj?.id ? String(mediaObj.id) : null,
                mimeType: mediaInfo?.mimeType || (mediaObj?.mime_type ? normalizeMimeType(mediaObj.mime_type) : null),
                deliveryStatus: "RECEIVED",
                rawMetadata: {
                    profileName: profileName || null,
                    matchedBy: resolved.matchedBy,
                },
            },
        });

        let stagedDoc = null;
        if (isMediaMessage && mediaInfo && stagedFileUrl) {
            const mediaId = String(mediaObj.id).trim();
            const ext = MIME_TO_EXT[mediaInfo.mimeType] || "bin";
            const originalName = mediaObj.filename
                ? String(mediaObj.filename).trim().slice(0, 180)
                : `whatsapp_${messageType}_${mediaId.slice(-8)}.${ext}`;

            stagedDoc = await tx.metaStagedDocument.create({
                data: {
                    platform: "WHATSAPP_CLOUD",
                    webhookEventId: webhookEvent?.id || null,
                    messageLogId: messageLog.id,
                    studentId: resolved.student.id,
                    branchId: resolved.branchId,
                    externalMediaId: mediaId,
                    senderPhone: resolved.contactLink.normalizedPhone || fromRaw,
                    senderName: profileName || null,
                    originalName,
                    mimeType: mediaInfo.mimeType,
                    fileSize: mediaInfo.fileSize,
                    stagedFileUrl,
                    sha256Hash: mediaInfo.sha256Hash,
                    suggestedType: "OTHER",
                    status: "PENDING_REVIEW",
                },
            });
        }

        return { resolved, commLog, messageLog, stagedDoc };
    };

    let txOut;
    try {
        txOut =
            typeof prismaClient.$transaction === "function"
                ? await prismaClient.$transaction(persistInbound)
                : await persistInbound(prismaClient);
    } catch (err) {
        if (stagedFileUrl) {
            const deleteFileFn = options.deleteFileFn || storageUtil.deleteFile;
            await deleteFileFn(stagedFileUrl).catch(() => {});
        }
        throw err;
    }

    const { resolved, commLog, messageLog, stagedDoc } = txOut;
    const displayName = `${resolved.student.firstName || ""} ${resolved.student.lastName || ""}`.trim() || fromRaw;

    // Notifications: new lead -> Front Desk + Branch Admin + Super Admin;
    // existing lead -> assigned Counselor (or Front Desk if unassigned).
    let recipientIds = [];
    let subject = "";
    let notifBody = "";
    let kind = "";

    if (resolved.isNewLead) {
        recipientIds = await resolveStaffRecipients(
            prismaClient,
            ["FRONT_DESK", "BRANCH_ADMIN", "SUPER_ADMIN"],
            resolved.branchId
        );
        subject = `New WhatsApp Lead: ${displayName}`;
        notifBody = stagedDoc
            ? `${displayName} sent a WhatsApp ${messageType} (staged for review). Assigned to Front Desk queue.`
            : `${displayName} messaged on WhatsApp: "${textBody.slice(0, 100)}". Assigned to Front Desk queue.`;
        kind = stagedDoc ? "WHATSAPP_STAGED_DOCUMENT" : "WHATSAPP_LEAD_CREATED";
    } else if (resolved.student.assignedCounselorId) {
        recipientIds = [resolved.student.assignedCounselorId];
        subject = stagedDoc
            ? `WhatsApp Document Pending Review: ${displayName}`
            : `New WhatsApp Message: ${displayName}`;
        notifBody = stagedDoc
            ? `${displayName} sent a ${messageType} on WhatsApp. Review and approve it into the Document Vault.`
            : `${displayName}: "${textBody.slice(0, 120)}"`;
        kind = stagedDoc ? "WHATSAPP_STAGED_DOCUMENT" : "WHATSAPP_INBOUND_MESSAGE";
    } else {
        recipientIds = await resolveStaffRecipients(prismaClient, ["FRONT_DESK"], resolved.branchId);
        if (recipientIds.length === 0) {
            recipientIds = await resolveStaffRecipients(prismaClient, ["SUPER_ADMIN", "BRANCH_ADMIN"], resolved.branchId);
        }
        subject = stagedDoc
            ? `WhatsApp Document Pending Review: ${displayName}`
            : `New WhatsApp Message: ${displayName}`;
        notifBody = stagedDoc
            ? `${displayName} sent a ${messageType} on WhatsApp (pending review).`
            : `${displayName}: "${textBody.slice(0, 120)}"`;
        kind = stagedDoc ? "WHATSAPP_STAGED_DOCUMENT" : "WHATSAPP_INBOUND_MESSAGE";
    }

    const notificationsSent = await createInAppNotifications(prismaClient, recipientIds, {
        subject,
        body: notifBody,
        payload: {
            kind,
            platform: "WHATSAPP_CLOUD",
            studentId: resolved.student.id,
            messageLogId: messageLog.id,
            ...(stagedDoc ? { stagedDocumentId: stagedDoc.id } : {}),
        },
    });

    return {
        status: stagedDoc ? "media_staged" : resolved.isNewLead ? "lead_created" : "message_logged",
        duplicate: false,
        isNewLead: resolved.isNewLead,
        matchedBy: resolved.matchedBy,
        studentId: resolved.student.id,
        branchId: resolved.branchId,
        contactLink: resolved.contactLink,
        communicationLog: commLog,
        messageLog,
        stagedDocument: stagedDoc,
        notificationsSent,
    };
}

/**
 * Processes a WhatsApp Coexistence `smb_message_echoes` webhook event.
 * Syncs replies sent by staff on the mobile WhatsApp Business App into
 * `CommunicationLog(channel: "WHATSAPP", direction: "OUTBOUND")` and `MetaMessageLog`.
 * - Strictly idempotent on `MetaMessageLog.externalMessageId`.
 * - Never creates a new/duplicate `Student` for unmatched outbound phone numbers.
 */
async function processWhatsAppEchoMessage(webhookEvent, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const now = options.now instanceof Date ? options.now : new Date();
    const echo =
        webhookEvent?.payload?.message_echo ||
        (Array.isArray(webhookEvent?.payload?.value?.message_echoes)
            ? webhookEvent.payload.value.message_echoes[0]
            : null);

    if (!echo || typeof echo !== "object") {
        throw AppError.badRequest("Missing message_echo payload in smb_message_echoes event.", "INVALID_ECHO_PAYLOAD");
    }

    const externalMessageId = echo.id ? String(echo.id).trim() : "";
    if (!externalMessageId) {
        throw AppError.badRequest("WhatsApp echo payload missing id.", "MISSING_MESSAGE_ID");
    }

    const existingLog = await prismaClient.metaMessageLog.findUnique({
        where: { externalMessageId },
    });
    if (existingLog) {
        return {
            status: "already_processed",
            duplicate: true,
            messageLog: existingLog,
            studentId: existingLog.studentId,
        };
    }

    const toRaw = echo.to ? String(echo.to).trim() : "";
    if (!toRaw) {
        throw AppError.badRequest("WhatsApp echo payload missing recipient 'to' phone.", "MISSING_RECIPIENT");
    }

    const phoneNorm = normalizeToE164(toRaw);
    const normalizedPhone = phoneNorm.valid ? phoneNorm.e164 : toRaw;
    const externalUserId = phoneNorm.valid ? phoneNorm.waDigits : toRaw.replace(/\D/g, "") || toRaw;

    const messageType = String(echo.type || "text").trim().toLowerCase();
    const textBody =
        messageType === "text"
            ? String(echo.text?.body || "").trim()
            : String(echo[messageType]?.caption || echo[messageType]?.filename || `[WhatsApp ${messageType}]`).trim();

    const echoTs = echo.timestamp ? new Date(Number(echo.timestamp) * 1000) : now;
    const validTs = Number.isNaN(echoTs.getTime()) ? now : echoTs;

    // Match existing Student ONLY (never create a new/duplicate student from an echo)
    let matchedStudent = null;
    let matchedBy = null;
    let branchId = webhookEvent?.branchId || null;

    const existingLink = await prismaClient.metaContactLink.findUnique({
        where: {
            platform_externalUserId: {
                platform: "WHATSAPP_CLOUD",
                externalUserId,
            },
        },
    });
    if (existingLink?.studentId) {
        const linked = await prismaClient.student.findUnique({
            where: { id: existingLink.studentId },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                assignedCounselorId: true,
                academicBackground: true,
                assignedCounselor: { select: { id: true, branchId: true } },
            },
        });
        if (linked) {
            matchedStudent = linked;
            matchedBy = "meta_contact_link";
            branchId = resolveStudentBranchId(linked) || existingLink.branchId || branchId;
        }
    }

    if (!matchedStudent) {
        const dupCheck = await studentService.checkDuplicateStudent(
            { phone: normalizedPhone || toRaw },
            SYSTEM_DUP_ACTOR,
            { prismaClient }
        );
        const match = dupCheck?.hasDuplicate && Array.isArray(dupCheck.matches) && dupCheck.matches[0]
            ? dupCheck.matches[0]
            : null;
        if (match) {
            const stu = await prismaClient.student.findUnique({
                where: { id: match.id },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    assignedCounselorId: true,
                    academicBackground: true,
                    assignedCounselor: { select: { id: true, branchId: true } },
                },
            });
            if (stu) {
                matchedStudent = stu;
                matchedBy = "phone";
                branchId = resolveStudentBranchId(stu) || branchId;
            }
        }
    }

    const persistEcho = async (tx) => {
        let commLog = null;
        if (matchedStudent) {
            commLog = await tx.communicationLog.create({
                data: {
                    studentId: matchedStudent.id,
                    channel: "WHATSAPP",
                    direction: "OUTBOUND",
                    content: `[WhatsApp Business App reply]\n${textBody}`,
                    authorId: null,
                },
            });
        }

        const messageLog = await tx.metaMessageLog.create({
            data: {
                platform: "WHATSAPP_CLOUD",
                externalMessageId,
                webhookEventId: webhookEvent?.id || null,
                studentId: matchedStudent ? matchedStudent.id : null,
                branchId,
                communicationLogId: commLog?.id || null,
                direction: "OUTBOUND",
                messageType,
                externalRecipientId: externalUserId,
                body: textBody || null,
                deliveryStatus: "SENT",
                sentAt: validTs,
                rawMetadata: {
                    source: "smb_message_echoes",
                    matchedBy,
                    unmatched: !matchedStudent,
                },
            },
        });

        return { commLog, messageLog };
    };

    const { commLog, messageLog } =
        typeof prismaClient.$transaction === "function"
            ? await prismaClient.$transaction(persistEcho)
            : await persistEcho(prismaClient);

    return {
        status: matchedStudent ? "echo_logged" : "echo_unmatched_logged",
        duplicate: false,
        matchedBy,
        studentId: matchedStudent ? matchedStudent.id : null,
        messageLog,
        communicationLog: commLog,
    };
}

/**
 * Dispatcher for `whatsapp_business_account` webhook events (called inside `processWebhookEvent`).
 */
async function processWhatsAppWebhookEvent(eventId, options = {}) {
    let outcome = null;
    const result = await metaWebhookService.processWebhookEvent(
        eventId,
        async (claimedEvent) => {
            if (claimedEvent.eventType === "statuses") {
                outcome = await processWhatsAppStatusEvent(claimedEvent, options);
            } else if (claimedEvent.eventType === "messages") {
                outcome = await processWhatsAppInboundMessage(claimedEvent, options);
            } else if (claimedEvent.eventType === "smb_message_echoes") {
                outcome = await processWhatsAppEchoMessage(claimedEvent, options);
            } else {
                outcome = { status: "ignored_event_type", eventType: claimedEvent.eventType };
            }
        },
        options
    );
    return { ...result, outcome };
}

/**
 * Fire-and-forget async trigger after durable webhook persistence.
 */
function scheduleWhatsAppEventProcessing(eventId, options = {}) {
    if (process.env.META_AUTO_PROCESS_WHATSAPP === "false") {
        return false;
    }
    if (
        process.env.NODE_ENV === "test" &&
        process.env.META_AUTO_PROCESS_WHATSAPP !== "true" &&
        options.forceSchedule !== true
    ) {
        return false;
    }
    if (typeof eventId !== "string" || !eventId.trim()) {
        return false;
    }
    setImmediate(() => {
        processWhatsAppWebhookEvent(eventId, options).catch((err) => {
            console.warn(
                "[WhatsAppCloud]",
                JSON.stringify({
                    event: "background_whatsapp_failed",
                    eventId,
                    code: err?.code || "WHATSAPP_ERROR",
                    reason: sanitizeText(err?.message || "Unknown error"),
                    timestamp: new Date().toISOString(),
                })
            );
        });
    });
    return true;
}

/**
 * Outbound WhatsApp Cloud API sender.
 * - Free-form `text` messages require an active 24-hour customer service window.
 * - Approved `template` messages are allowed outside the 24-hour window.
 * - Logs `MetaMessageLog`, `CommunicationLog`, and secret-free `AuditLog`.
 */
async function sendWhatsAppMessage(currentUser, input = {}, options = {}) {
    if (!currentUser || !ALLOWED_STAFF_ROLES.includes(currentUser.role)) {
        throw AppError.forbidden("Not authorized to send WhatsApp Cloud API messages.", "INSUFFICIENT_ROLE");
    }

    const prismaClient = options.prismaClient || prisma;
    const env = options.env || process.env;
    const now = options.now instanceof Date ? options.now : new Date();
    const actorId = currentUser.userId || currentUser.id;

    const toNorm = normalizeToE164(input.to);
    if (!toNorm.valid) {
        throw AppError.badRequest(toNorm.error || "Invalid recipient WhatsApp phone number.", "INVALID_PHONE");
    }

    const type = String(input.type || "text").trim().toLowerCase();
    if (type !== "text" && type !== "template") {
        throw AppError.badRequest("Message type must be 'text' or 'template'.", "INVALID_MESSAGE_TYPE");
    }

    if (type === "text" && (!input.text || !String(input.text).trim())) {
        throw AppError.badRequest("Text message body is required.", "MISSING_MESSAGE_BODY");
    }
    if (type === "template" && (!input.templateName || !String(input.templateName).trim())) {
        throw AppError.badRequest("Approved templateName is required for template messages.", "MISSING_TEMPLATE_NAME");
    }

    // Enforce 24-hour customer service window for free-form text messages
    if (type === "text") {
        const contactLink = await prismaClient.metaContactLink.findUnique({
            where: {
                platform_externalUserId: {
                    platform: "WHATSAPP_CLOUD",
                    externalUserId: toNorm.waDigits,
                },
            },
        });
        const windowExpires = contactLink?.serviceWindowExpiresAt
            ? new Date(contactLink.serviceWindowExpiresAt)
            : null;
        if (!windowExpires || windowExpires.getTime() <= now.getTime()) {
            throw AppError.conflict(
                "WhatsApp 24-hour customer service window is closed for this recipient. Send an approved template message instead.",
                "WHATSAPP_SERVICE_WINDOW_CLOSED"
            );
        }
    }

    const credentials = await resolveCredentials(options, prismaClient, env);
    if (!credentials || !credentials.accessToken || !credentials.phoneNumberId) {
        throw new AppError(
            "WhatsApp Cloud API credentials (accessToken and phoneNumberId) are not configured.",
            503,
            "WHATSAPP_NOT_CONFIGURED"
        );
    }

    const fetchFn = options.fetchFn || globalThis.fetch;
    if (typeof fetchFn !== "function") {
        throw new AppError("HTTP fetch implementation is unavailable.", 500, "FETCH_UNAVAILABLE");
    }

    const apiVersion = String(env.META_GRAPH_API_VERSION || DEFAULT_GRAPH_API_VERSION).trim();
    const url = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(credentials.phoneNumberId)}/messages`;

    const graphBody =
        type === "text"
            ? {
                  messaging_product: "whatsapp",
                  to: toNorm.waDigits,
                  type: "text",
                  text: { body: String(input.text).trim() },
              }
            : {
                  messaging_product: "whatsapp",
                  to: toNorm.waDigits,
                  type: "template",
                  template: {
                      name: String(input.templateName).trim(),
                      language: { code: String(input.languageCode || "en").trim() },
                      ...(Array.isArray(input.components) ? { components: input.components } : {}),
                  },
              };

    const res = await fetchFn(url, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${credentials.accessToken}`,
            "Content-Type": "application/json",
            Accept: "application/json",
        },
        body: JSON.stringify(graphBody),
    });

    let payload = null;
    try {
        payload = await res.json();
    } catch {
        payload = null;
    }

    if (!res || !res.ok) {
        const msg = sanitizeText(payload?.error?.message || `Graph API HTTP ${res?.status ?? "unknown"}`);
        throw new AppError(`WhatsApp send failed: ${msg}`, 502, "WHATSAPP_SEND_FAILED");
    }

    const externalMessageId = payload?.messages?.[0]?.id
        ? String(payload.messages[0].id)
        : `wa_out:${crypto.randomUUID()}`;

    const summaryBody =
        type === "text"
            ? String(input.text).trim()
            : `[Template: ${String(input.templateName).trim()}]`;

    const studentId = input.studentId || null;
    const branchId = currentUser.branchId || credentials.defaultBranchId || null;

    const persistOutbound = async (tx) => {
        let commLog = null;
        if (studentId) {
            commLog = await tx.communicationLog.create({
                data: {
                    studentId,
                    channel: "WHATSAPP",
                    direction: "OUTBOUND",
                    content: `[WhatsApp Cloud outbound]\n${summaryBody}`,
                    authorId: actorId,
                },
            });
        }

        const messageLog = await tx.metaMessageLog.create({
            data: {
                platform: "WHATSAPP_CLOUD",
                externalMessageId,
                studentId,
                branchId,
                communicationLogId: commLog?.id || null,
                sentById: actorId,
                direction: "OUTBOUND",
                messageType: type,
                externalRecipientId: toNorm.waDigits,
                body: summaryBody,
                deliveryStatus: "SENT",
                sentAt: now,
            },
        });

        await tx.auditLog.create({
            data: {
                actorId,
                entity: "MetaMessageLog",
                entityId: messageLog.id,
                field: "whatsapp_outbound_sent",
                oldValue: null,
                newValue: JSON.stringify({
                    externalMessageId,
                    type,
                    to: toNorm.e164,
                    studentId,
                }),
            },
        });

        return { messageLog, commLog };
    };

    const { messageLog, commLog } =
        typeof prismaClient.$transaction === "function"
            ? await prismaClient.$transaction(persistOutbound)
            : await persistOutbound(prismaClient);

    return {
        externalMessageId,
        deliveryStatus: "SENT",
        messageLog,
        communicationLog: commLog,
    };
}

// ─── STAGED DOCUMENT REVIEW QUEUE ─────────────────────────────────────────────

function assertStagedDocAccess(stagedDoc, currentUser) {
    if (!currentUser || !ALLOWED_STAFF_ROLES.includes(currentUser.role)) {
        throw AppError.forbidden("Not authorized to review staged WhatsApp documents.", "INSUFFICIENT_ROLE");
    }
    if (currentUser.role === "SUPER_ADMIN") return;

    const actorId = currentUser.userId || currentUser.id;
    const student = stagedDoc.student || null;

    if (currentUser.role === "COUNSELOR") {
        if (!student || student.assignedCounselorId !== actorId) {
            throw AppError.forbidden("You can only review staged documents for students assigned to you.", "FORBIDDEN");
        }
        return;
    }

    // BRANCH_ADMIN / FRONT_DESK
    if (!isValidBranchId(currentUser.branchId)) {
        throw AppError.forbidden(`${currentUser.role} lacks assigned branch context.`, "NO_BRANCH_CONTEXT");
    }
    const docBranch = resolveStudentBranchId(student) || stagedDoc.branchId || null;
    if (!docBranch || docBranch.trim() !== currentUser.branchId.trim()) {
        throw AppError.forbidden("Staged document is outside your branch.", "FORBIDDEN");
    }
}

async function listStagedDocuments(currentUser, query = {}, options = {}) {
    if (!currentUser || !ALLOWED_STAFF_ROLES.includes(currentUser.role)) {
        throw AppError.forbidden("Not authorized to view staged WhatsApp documents.", "INSUFFICIENT_ROLE");
    }
    const prismaClient = options.prismaClient || prisma;
    const where = {};

    if (query.status && ["PENDING_REVIEW", "REGISTERED", "REJECTED"].includes(String(query.status).toUpperCase())) {
        where.status = String(query.status).toUpperCase();
    } else if (query.status !== "ALL") {
        where.status = "PENDING_REVIEW";
    }

    const actorId = currentUser.userId || currentUser.id;
    if (currentUser.role === "COUNSELOR") {
        where.student = { assignedCounselorId: actorId };
    } else if (currentUser.role === "BRANCH_ADMIN" || currentUser.role === "FRONT_DESK") {
        if (!isValidBranchId(currentUser.branchId)) {
            throw AppError.forbidden(`${currentUser.role} lacks assigned branch context.`, "NO_BRANCH_CONTEXT");
        }
        where.branchId = currentUser.branchId.trim();
    }

    const items = await prismaClient.metaStagedDocument.findMany({
        where,
        include: {
            student: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    phone: true,
                    assignedCounselorId: true,
                    academicBackground: true,
                    assignedCounselor: { select: { id: true, branchId: true } },
                },
            },
        },
        orderBy: { createdAt: "desc" },
        take: Math.min(Number(query.limit) || 50, 100),
    });

    return { items };
}

async function approveStagedDocument(currentUser, stagedDocId, body = {}, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const actorId = currentUser?.userId || currentUser?.id;

    const staged = await prismaClient.metaStagedDocument.findUnique({
        where: { id: stagedDocId },
        include: {
            student: {
                select: {
                    id: true,
                    assignedCounselorId: true,
                    academicBackground: true,
                    assignedCounselor: { select: { id: true, branchId: true } },
                },
            },
        },
    });
    if (!staged) {
        throw AppError.notFound("Staged WhatsApp document not found.", "STAGED_DOCUMENT_NOT_FOUND");
    }

    assertStagedDocAccess(staged, currentUser);

    if (staged.status !== "PENDING_REVIEW") {
        throw AppError.conflict(
            `Staged document cannot be approved from status '${staged.status}'.`,
            "INVALID_STAGED_DOCUMENT_STATE"
        );
    }

    const targetStudentId = (typeof body.studentId === "string" && body.studentId.trim()) || staged.studentId;
    if (!targetStudentId) {
        throw AppError.badRequest("Target studentId is required to register this document.", "MISSING_STUDENT_ID");
    }

    const docType = typeof body.type === "string" && body.type.trim()
        ? body.type.trim().toUpperCase()
        : (staged.suggestedType || "OTHER");

    const readFileFn = options.readFileFn || storageUtil.readFile;
    const deleteFileFn = options.deleteFileFn || storageUtil.deleteFile;
    const decryptFn = options.decryptFn || encryptionUtil.decrypt;
    const uploadDocFn = options.uploadDocumentFn || documentService.uploadDocument;

    const encryptedBytes = await readFileFn(staged.stagedFileUrl);
    const decryptedBuffer = decryptFn(encryptedBytes);

    const registeredDoc = await uploadDocFn(
        {
            buffer: decryptedBuffer,
            originalname: staged.originalName || `whatsapp_${staged.id}`,
            mimetype: staged.mimeType,
            size: decryptedBuffer.length,
        },
        {
            studentId: targetStudentId,
            type: docType,
            category: body.category || undefined,
            expiryDate: body.expiryDate || undefined,
            issueDate: body.issueDate || undefined,
            documentNumber: body.documentNumber || undefined,
            notes: body.notes || `Registered from WhatsApp staged media (${staged.externalMediaId})`,
        },
        actorId,
        currentUser
    );

    const now = options.now instanceof Date ? options.now : new Date();
    const persistApprove = async (tx) => {
        const updated = await tx.metaStagedDocument.update({
            where: { id: staged.id },
            data: {
                status: "REGISTERED",
                studentId: targetStudentId,
                registeredDocumentId: registeredDoc.id,
                suggestedType: docType,
                reviewedById: actorId,
                reviewedAt: now,
                notes: body.notes || staged.notes || null,
            },
        });
        await tx.auditLog.create({
            data: {
                actorId,
                entity: "MetaStagedDocument",
                entityId: staged.id,
                field: "staged_document_approved",
                oldValue: JSON.stringify({ status: staged.status }),
                newValue: JSON.stringify({
                    status: "REGISTERED",
                    studentId: targetStudentId,
                    registeredDocumentId: registeredDoc.id,
                    type: docType,
                }),
            },
        });
        return updated;
    };

    const updatedStaged =
        typeof prismaClient.$transaction === "function"
            ? await prismaClient.$transaction(persistApprove)
            : await persistApprove(prismaClient);

    // Clean up temporary encrypted staging file after successful Vault registration
    await deleteFileFn(staged.stagedFileUrl).catch(() => {});

    return {
        stagedDocument: updatedStaged,
        document: registeredDoc,
    };
}

async function rejectStagedDocument(currentUser, stagedDocId, body = {}, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const actorId = currentUser?.userId || currentUser?.id;

    const staged = await prismaClient.metaStagedDocument.findUnique({
        where: { id: stagedDocId },
        include: {
            student: {
                select: {
                    id: true,
                    assignedCounselorId: true,
                    academicBackground: true,
                    assignedCounselor: { select: { id: true, branchId: true } },
                },
            },
        },
    });
    if (!staged) {
        throw AppError.notFound("Staged WhatsApp document not found.", "STAGED_DOCUMENT_NOT_FOUND");
    }

    assertStagedDocAccess(staged, currentUser);

    if (staged.status !== "PENDING_REVIEW") {
        throw AppError.conflict(
            `Staged document cannot be rejected from status '${staged.status}'.`,
            "INVALID_STAGED_DOCUMENT_STATE"
        );
    }

    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!reason) {
        throw AppError.badRequest("A rejection reason is required when discarding a staged document.", "MISSING_REJECTION_REASON");
    }

    const now = options.now instanceof Date ? options.now : new Date();
    const deleteFileFn = options.deleteFileFn || storageUtil.deleteFile;

    const persistReject = async (tx) => {
        const updated = await tx.metaStagedDocument.update({
            where: { id: staged.id },
            data: {
                status: "REJECTED",
                rejectionReason: reason,
                reviewedById: actorId,
                reviewedAt: now,
            },
        });
        await tx.auditLog.create({
            data: {
                actorId,
                entity: "MetaStagedDocument",
                entityId: staged.id,
                field: "staged_document_rejected",
                oldValue: JSON.stringify({ status: staged.status }),
                newValue: JSON.stringify({ status: "REJECTED", rejectionReason: reason }),
            },
        });
        return updated;
    };

    const updatedStaged =
        typeof prismaClient.$transaction === "function"
            ? await prismaClient.$transaction(persistReject)
            : await persistReject(prismaClient);

    await deleteFileFn(staged.stagedFileUrl).catch(() => {});

    return {
        stagedDocument: updatedStaged,
    };
}

async function assertStudentWhatsAppAccess(prismaClient, studentId, currentUser) {
    if (!currentUser || !ALLOWED_STAFF_ROLES.includes(currentUser.role)) {
        throw AppError.forbidden("Not authorized to access WhatsApp conversation threads.", "INSUFFICIENT_ROLE");
    }
    const student = await prismaClient.student.findUnique({
        where: { id: studentId },
        select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            assignedCounselorId: true,
            academicBackground: true,
            assignedCounselor: { select: { id: true, branchId: true } },
        },
    });
    if (!student) {
        throw AppError.notFound("Student not found.", "STUDENT_NOT_FOUND");
    }
    if (currentUser.role === "SUPER_ADMIN") return student;

    const actorId = currentUser.userId || currentUser.id;
    if (currentUser.role === "COUNSELOR") {
        if (!student.assignedCounselorId || student.assignedCounselorId !== actorId) {
            throw AppError.forbidden("You can only view WhatsApp threads for students assigned to you.", "FORBIDDEN");
        }
        return student;
    }

    if (!isValidBranchId(currentUser.branchId)) {
        throw AppError.forbidden(`${currentUser.role} lacks assigned branch context.`, "NO_BRANCH_CONTEXT");
    }
    const studentBranchId = resolveStudentBranchId(student);
    if (!studentBranchId || studentBranchId.trim() !== currentUser.branchId.trim()) {
        throw AppError.forbidden("Student is outside your branch.", "FORBIDDEN");
    }
    return student;
}

/**
 * Returns a student's chronological WhatsApp Cloud / Coexistence message thread
 * (including inbound texts/media, outbound CRM replies, and mobile Business App echoes).
 */
async function getStudentWhatsAppThread(currentUser, studentId, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const now = options.now instanceof Date ? options.now : new Date();
    const student = await assertStudentWhatsAppAccess(prismaClient, studentId, currentUser);

    const phoneNorm = student.phone ? normalizeToE164(student.phone) : { valid: false, waDigits: null, e164: null };
    let contactLink = null;
    if (phoneNorm.valid && phoneNorm.waDigits && prismaClient.metaContactLink?.findUnique) {
        contactLink = await prismaClient.metaContactLink.findUnique({
            where: {
                platform_externalUserId: {
                    platform: "WHATSAPP_CLOUD",
                    externalUserId: phoneNorm.waDigits,
                },
            },
        });
    }

    const windowExpires = contactLink?.serviceWindowExpiresAt
        ? new Date(contactLink.serviceWindowExpiresAt)
        : null;
    const serviceWindowOpen = Boolean(windowExpires && windowExpires.getTime() > now.getTime());

    const rows = await prismaClient.metaMessageLog.findMany({
        where: {
            studentId: student.id,
            platform: "WHATSAPP_CLOUD",
        },
        orderBy: { createdAt: "asc" },
        take: Math.min(Number(options.limit) || 100, 200),
    });

    const messages = (rows || []).map((m) => ({
        id: m.id,
        externalMessageId: m.externalMessageId,
        direction: m.direction,
        messageType: m.messageType,
        body: m.body || "",
        deliveryStatus: m.deliveryStatus,
        isEcho: m.rawMetadata?.source === "smb_message_echoes",
        errorCode: m.errorCode || null,
        errorMessage: m.errorMessage || null,
        timestamp: (m.sentAt || m.createdAt || now) instanceof Date
            ? (m.sentAt || m.createdAt).toISOString()
            : String(m.sentAt || m.createdAt),
    }));

    return {
        studentId: student.id,
        normalizedPhone: phoneNorm.valid ? phoneNorm.e164 : student.phone || null,
        serviceWindowOpen,
        serviceWindowExpiresAt: windowExpires ? windowExpires.toISOString() : null,
        messages,
    };
}

/**
 * Staff-scoped reply endpoint wrapper for the Student Profile WhatsApp thread view.
 * Enforces role/branch/assigned-student isolation AND the 24h customer service window.
 */
async function sendStudentWhatsAppReply(currentUser, studentId, body = {}, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const student = await assertStudentWhatsAppAccess(prismaClient, studentId, currentUser);
    const toPhone = (typeof body.to === "string" && body.to.trim()) || student.phone;
    if (!toPhone) {
        throw AppError.badRequest("Student does not have a valid WhatsApp phone number.", "INVALID_PHONE");
    }
    return sendWhatsAppMessage(
        currentUser,
        {
            to: toPhone,
            type: body.type || "text",
            text: body.text,
            templateName: body.templateName,
            languageCode: body.languageCode,
            components: body.components,
            studentId: student.id,
        },
        options
    );
}

module.exports = {
    MAX_MEDIA_SIZE_BYTES,
    ALLOWED_MEDIA_MIME_TYPES,
    WHATSAPP_SERVICE_WINDOW_MS,
    downloadWhatsAppMedia,
    processWhatsAppStatusEvent,
    processWhatsAppInboundMessage,
    processWhatsAppEchoMessage,
    processWhatsAppWebhookEvent,
    scheduleWhatsAppEventProcessing,
    sendWhatsAppMessage,
    getStudentWhatsAppThread,
    sendStudentWhatsAppReply,
    listStagedDocuments,
    approveStagedDocument,
    rejectStagedDocument,
};
