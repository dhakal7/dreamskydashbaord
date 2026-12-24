"use strict";

/**
 * meta-lead-ingestion.service.js
 *
 * Phase 2C Step 1 — Facebook & Instagram Lead Ads (`leadgen`) Ingestion Processor.
 *
 * Responsibilities:
 * - Processes persisted `MetaWebhookEvent` rows using `processWebhookEvent()`
 *   (atomic CAS claim + unique `lockToken` lease fencing + bounded retries).
 * - Fetches full lead submission fields from Meta Graph API using decrypted
 *   AES-256-GCM credentials from `meta-config.service.js` (server-side only;
 *   tokens sent in Authorization header and never logged or leaked).
 * - Routes `platform === "ig"` -> `INSTAGRAM_LEADS` / `source: "instagram"` and
 *   `platform === "fb"` -> `FACEBOOK_LEADS` / `source: "facebook"`.
 * - Deduplicates via `phone.util.js` + `studentService.checkDuplicateStudent()`:
 *   - Existing Student: preserves original `source`, creates
 *     `MetaLeadSubmission(wasDuplicate: true)`, logs `INBOUND` `CommunicationLog`,
 *     notifies assigned Counselor (or Front Desk if unassigned).
 *   - New lead: creates `Student(currentStage: "LEAD", leadStage: "NEW",
 *     assignedCounselorId: null, academicBackground.branchId: defaultBranchId)`
 *     so Front Desk & Branch Admin see it immediately; notifies Front Desk + Admins.
 */

const crypto = require("crypto");
const prisma = require("../prisma");
const AppError = require("../utils/apiError");
const { normalizeToE164, normalizePhoneDigits } = require("../utils/phone.util");
const studentService = require("./student.service");
const metaConfigService = require("./meta-config.service");
const metaWebhookService = require("./meta-webhook.service");

const DEFAULT_GRAPH_API_VERSION = "v21.0";
const DEFAULT_FETCH_TIMEOUT_MS = 10000;
const LEAD_GRAPH_FIELDS =
    "id,created_time,field_data,ad_id,ad_name,adset_id,campaign_id,form_id,platform";

const SYSTEM_DUPLICATE_CHECK_ACTOR = Object.freeze({
    id: "system:meta-lead-ingestion",
    userId: "system:meta-lead-ingestion",
    role: "SUPER_ADMIN",
    branchId: null,
});

function sanitizeLogText(value, maxLen = 200) {
    if (value === null || value === undefined) return "";
    return String(value)
        .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
        .replace(/EAAG[A-Za-z0-9_-]{8,}/g, "[REDACTED_TOKEN]")
        .slice(0, maxLen);
}

/**
 * Resolves Meta platform enum + CRM Student.source value from Graph API / webhook signals.
 */
function resolveLeadPlatform(graphPlatform, webhookPlatform) {
    const raw = typeof graphPlatform === "string" ? graphPlatform.trim().toLowerCase() : "";
    if (raw === "ig" || raw === "instagram") {
        return { metaPlatform: "INSTAGRAM_LEADS", studentSource: "instagram", label: "Instagram" };
    }
    if (raw === "fb" || raw === "facebook") {
        return { metaPlatform: "FACEBOOK_LEADS", studentSource: "facebook", label: "Facebook" };
    }
    if (webhookPlatform === "INSTAGRAM_LEADS") {
        return { metaPlatform: "INSTAGRAM_LEADS", studentSource: "instagram", label: "Instagram" };
    }
    return { metaPlatform: "FACEBOOK_LEADS", studentSource: "facebook", label: "Facebook" };
}

/**
 * Parses Graph API `field_data` array into normalized lead contact & preference fields.
 */
function parseMetaLeadFieldData(fieldData) {
    const map = {};
    if (Array.isArray(fieldData)) {
        for (const entry of fieldData) {
            if (!entry || typeof entry.name !== "string") continue;
            const key = entry.name.trim().toLowerCase();
            const vals = Array.isArray(entry.values)
                ? entry.values.map((v) => (v === null || v === undefined ? "" : String(v).trim())).filter(Boolean)
                : [];
            if (vals.length > 0 && !map[key]) {
                map[key] = vals[0];
            }
        }
    }

    const fullName = map.full_name || map.name || "";
    let firstName = map.first_name || "";
    let lastName = map.last_name || "";
    if (!firstName && fullName) {
        const parts = fullName.split(/\s+/).filter(Boolean);
        firstName = parts[0] || "";
        lastName = parts.slice(1).join(" ");
    }
    if (!firstName) firstName = "Meta";
    if (!lastName) lastName = "Lead";

    const rawPhone =
        map.phone_number || map.phone || map.mobile || map.mobile_number || map.contact_number || "";
    const phoneNorm = rawPhone ? normalizeToE164(rawPhone) : { valid: false, e164: null };
    const phoneDigits = rawPhone ? normalizePhoneDigits(rawPhone) : "";
    const normalizedPhone = phoneNorm.valid ? phoneNorm.e164 : (rawPhone.trim() || null);

    const rawEmail = (map.email || map.email_address || "").trim().toLowerCase();
    const normalizedEmail =
        rawEmail && rawEmail.includes("@") && !rawEmail.endsWith("@no-email.internal")
            ? rawEmail
            : null;

    const country =
        map.preferred_country ||
        map.country_of_interest ||
        map.destination_country ||
        map.destination ||
        map.country ||
        null;
    const course =
        map.course ||
        map.course_interest ||
        map.service ||
        map.service_interest ||
        map.program ||
        map.test_prep ||
        null;
    const intake = map.intake || map.preferred_intake || map.intended_intake || null;

    return {
        firstName,
        lastName,
        rawPhone: rawPhone.trim() || null,
        normalizedPhone,
        phoneDigits,
        normalizedEmail,
        country: country ? String(country).trim() : null,
        course: course ? String(course).trim() : null,
        intake: intake ? String(intake).trim() : null,
        rawFieldMap: map,
    };
}

/**
 * Fetches full lead details from Meta Graph API.
 * Uses Authorization header so access tokens never appear in URLs or logs.
 */
async function fetchLeadDetailsFromGraphApi(leadgenId, accessToken, options = {}) {
    const cleanId = typeof leadgenId === "string" ? leadgenId.trim() : "";
    if (!cleanId) {
        throw AppError.badRequest("Missing Meta leadgen_id.", "MISSING_LEADGEN_ID");
    }
    const token = typeof accessToken === "string" ? accessToken.trim() : "";
    if (!token) {
        throw new AppError(
            "Meta Page/Lead access token is not configured.",
            503,
            "META_ACCESS_TOKEN_MISSING"
        );
    }

    const fetchFn = options.fetchFn || globalThis.fetch;
    if (typeof fetchFn !== "function") {
        throw new AppError("HTTP fetch implementation is unavailable.", 500, "FETCH_UNAVAILABLE");
    }

    const env = options.env || process.env;
    const apiVersion = String(env.META_GRAPH_API_VERSION || DEFAULT_GRAPH_API_VERSION).trim();
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_FETCH_TIMEOUT_MS;
    const url = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(cleanId)}?fields=${LEAD_GRAPH_FIELDS}`;

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
        const res = await fetchFn(url, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json",
            },
            ...(controller ? { signal: controller.signal } : {}),
        });

        let payload = null;
        try {
            payload = await res.json();
        } catch {
            payload = null;
        }

        if (!res || !res.ok) {
            const errMsg = sanitizeLogText(
                payload?.error?.message || `Graph API returned HTTP ${res?.status ?? "unknown"}`
            );
            const statusCode = res?.status === 404 ? 404 : res?.status === 401 || res?.status === 403 ? 502 : 503;
            throw new AppError(`Meta Graph API error: ${errMsg}`, statusCode, "META_GRAPH_API_ERROR");
        }

        if (!payload || typeof payload !== "object") {
            throw new AppError("Meta Graph API returned an empty lead payload.", 502, "META_GRAPH_EMPTY_PAYLOAD");
        }

        return payload;
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/**
 * Resolves `IN_APP` notification recipient IDs safely without failing ingestion
 * if notification lookup/creation is unavailable in minimal test mocks.
 */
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
            console.warn("[MetaLeadIngestion] Notification create note:", sanitizeLogText(err?.message));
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

/**
 * Ingests a single Meta Lead Ads (`leadgen`) webhook event row (claimed by caller).
 * Idempotent on `MetaLeadSubmission.externalLeadId`.
 */
async function ingestLeadgenEvent(webhookEvent, options = {}) {
    const prismaClient = options.prismaClient || prisma;
    const env = options.env || process.env;
    const now = options.now instanceof Date ? options.now : new Date();

    const eventPayload = webhookEvent?.payload && typeof webhookEvent.payload === "object"
        ? webhookEvent.payload
        : {};
    const val = eventPayload.value && typeof eventPayload.value === "object" ? eventPayload.value : {};
    const leadgenId = val.leadgen_id ? String(val.leadgen_id).trim() : "";

    if (!leadgenId) {
        throw AppError.badRequest("Webhook leadgen payload is missing leadgen_id.", "MISSING_LEADGEN_ID");
    }

    // 1. Idempotency check on MetaLeadSubmission.externalLeadId
    const existingSubmission = await prismaClient.metaLeadSubmission.findUnique({
        where: { externalLeadId: leadgenId },
    });
    if (existingSubmission) {
        return {
            status: "already_ingested",
            wasDuplicate: existingSubmission.wasDuplicate,
            submission: existingSubmission,
            studentId: existingSubmission.studentId,
            notificationsSent: 0,
        };
    }

    // 2. Resolve platform credentials (caller may inject `options.credentials` in tests)
    const initialPlatformInfo = resolveLeadPlatform(val.platform, webhookEvent?.platform);
    let credentials = options.credentials || null;
    if (!credentials) {
        credentials = await metaConfigService.resolveDecryptedPlatformCredentials(
            initialPlatformInfo.metaPlatform,
            { internalCaller: true, prismaClient, env }
        );
        // Fallback: Instagram Lead Ads often share the connected Facebook Page token
        if (
            (!credentials || !credentials.accessToken) &&
            initialPlatformInfo.metaPlatform === "INSTAGRAM_LEADS"
        ) {
            credentials = await metaConfigService.resolveDecryptedPlatformCredentials(
                "FACEBOOK_LEADS",
                { internalCaller: true, prismaClient, env }
            );
        }
    }

    if (!credentials || !credentials.accessToken) {
        throw new AppError(
            `Meta access token is not configured for ${initialPlatformInfo.metaPlatform}.`,
            503,
            "META_ACCESS_TOKEN_MISSING"
        );
    }

    const defaultBranchId =
        credentials.defaultBranchId || webhookEvent?.branchId || null;

    // 3. Fetch full lead data from Graph API
    const leadData = await fetchLeadDetailsFromGraphApi(leadgenId, credentials.accessToken, {
        fetchFn: options.fetchFn,
        env,
        timeoutMs: options.timeoutMs,
    });

    const platformInfo = resolveLeadPlatform(
        leadData.platform || val.platform,
        webhookEvent?.platform
    );
    const parsed = parseMetaLeadFieldData(leadData.field_data);

    const submittedAt = leadData.created_time ? new Date(leadData.created_time) : now;
    const validSubmittedAt = Number.isNaN(submittedAt.getTime()) ? now : submittedAt;

    const submissionBase = {
        platform: platformInfo.metaPlatform,
        externalLeadId: leadgenId,
        webhookEventId: webhookEvent?.id || null,
        formId: leadData.form_id || (val.form_id ? String(val.form_id) : null),
        campaignId: leadData.campaign_id ? String(leadData.campaign_id) : null,
        adsetId: leadData.adset_id ? String(leadData.adset_id) : null,
        adId: leadData.ad_id || (val.ad_id ? String(val.ad_id) : null),
        adName: leadData.ad_name ? String(leadData.ad_name) : null,
        normalizedPhone: parsed.normalizedPhone,
        normalizedEmail: parsed.normalizedEmail,
        rawFields: {
            field_data: Array.isArray(leadData.field_data) ? leadData.field_data : [],
            platform: leadData.platform || val.platform || null,
            ad_name: leadData.ad_name || null,
        },
        submittedAt: validSubmittedAt,
    };

    // 4. Duplicate detection via shared phone.util + studentService.checkDuplicateStudent()
    const dupCheck = await studentService.checkDuplicateStudent(
        {
            phone: parsed.normalizedPhone || parsed.rawPhone || "",
            email: parsed.normalizedEmail || "",
        },
        SYSTEM_DUPLICATE_CHECK_ACTOR,
        { prismaClient }
    );

    const existingMatch = dupCheck?.hasDuplicate && Array.isArray(dupCheck.matches) && dupCheck.matches[0]
        ? dupCheck.matches[0]
        : null;

    if (existingMatch) {
        // Fetch existing student ownership details to route notifications accurately
        const existingStudent = await prismaClient.student.findUnique({
            where: { id: existingMatch.id },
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

        const studentBranchId =
            existingStudent?.assignedCounselor?.branchId ||
            existingStudent?.academicBackground?.branchId ||
            defaultBranchId ||
            null;

        const matchedBy = Array.isArray(existingMatch.matchedBy)
            ? existingMatch.matchedBy.join("+")
            : existingMatch.matchedBy || "phone";

        // Persist duplicate submission + INBOUND CommunicationLog (preserve original Student.source!)
        const persistDuplicate = async (tx) => {
            const submission = await tx.metaLeadSubmission.create({
                data: {
                    ...submissionBase,
                    studentId: existingMatch.id,
                    branchId: studentBranchId,
                    wasDuplicate: true,
                    matchedBy,
                },
            });

            const adLabel = submissionBase.adName ? ` (Ad: ${submissionBase.adName})` : "";
            const logContent = `[${platformInfo.label} Lead Ad — Re-inquiry]${adLabel}\nLead ID: ${leadgenId}\nInterested Country: ${parsed.country || "N/A"}\nCourse/Service: ${parsed.course || "N/A"}`;

            const commLog = await tx.communicationLog.create({
                data: {
                    studentId: existingMatch.id,
                    channel: platformInfo.metaPlatform === "INSTAGRAM_LEADS" ? "INSTAGRAM" : "PHONE",
                    direction: "INBOUND",
                    content: logContent,
                    authorId: null,
                },
            });

            return { submission, commLog };
        };

        const { submission, commLog } =
            typeof prismaClient.$transaction === "function"
                ? await prismaClient.$transaction(persistDuplicate)
                : await persistDuplicate(prismaClient);

        // Notify assigned Counselor, or Front Desk if unassigned
        let recipientIds = [];
        if (existingStudent?.assignedCounselorId) {
            recipientIds = [existingStudent.assignedCounselorId];
        } else {
            recipientIds = await resolveStaffRecipients(prismaClient, ["FRONT_DESK"], studentBranchId);
            if (recipientIds.length === 0) {
                recipientIds = await resolveStaffRecipients(prismaClient, ["SUPER_ADMIN", "BRANCH_ADMIN"], studentBranchId);
            }
        }

        const displayName = `${existingStudent?.firstName || parsed.firstName} ${existingStudent?.lastName || parsed.lastName}`.trim();
        const notificationsSent = await createInAppNotifications(prismaClient, recipientIds, {
            subject: `${platformInfo.label} Lead Ad Re-inquiry: ${displayName}`,
            body: `Existing lead ${displayName} submitted a new ${platformInfo.label} Lead Ad form (matched by ${matchedBy}). Original source preserved.`,
            payload: {
                kind: "META_LEAD_DUPLICATE",
                platform: platformInfo.metaPlatform,
                studentId: existingMatch.id,
                submissionId: submission.id,
                externalLeadId: leadgenId,
                matchedBy,
            },
        });

        return {
            status: "duplicate_logged",
            wasDuplicate: true,
            matchedBy,
            platform: platformInfo.metaPlatform,
            source: existingStudent?.source || null,
            studentId: existingMatch.id,
            submission,
            communicationLog: commLog,
            notificationsSent,
        };
    }

    // 5. New lead creation — assignedCounselorId strictly null, academicBackground.branchId set
    //    so Front Desk & Branch Admin immediately see the incoming lead.
    const academicBackground = {
        leadStage: "NEW",
        branchId: defaultBranchId,
        metaPlatform: platformInfo.metaPlatform,
        ...(parsed.country ? { preferredCountries: [parsed.country] } : {}),
        ...(parsed.course ? { course: parsed.course } : {}),
        ...(parsed.intake ? { preferredIntake: parsed.intake } : {}),
    };

    const noteParts = [`Captured via ${platformInfo.label} Lead Ads (ID: ${leadgenId})`];
    if (submissionBase.formId) noteParts.push(`Form: ${submissionBase.formId}`);
    if (submissionBase.campaignId) noteParts.push(`Campaign: ${submissionBase.campaignId}`);
    if (submissionBase.adName) noteParts.push(`Ad: ${submissionBase.adName}`);

    const persistNewLead = async (tx) => {
        const student = await tx.student.create({
            data: {
                firstName: parsed.firstName,
                lastName: parsed.lastName,
                // Fall back to a unique suppressed @no-email.internal address so blank-email leads
                // succeed even when PostgreSQL enforces NOT NULL on Student.email (matches student.service.js).
                email: parsed.normalizedEmail || `lead.${crypto.randomUUID()}@no-email.internal`,
                phone: parsed.normalizedPhone,
                source: platformInfo.studentSource,
                currentStage: "LEAD",
                leadStage: "NEW",
                assignedCounselorId: null,
                isActive: true,
                academicBackground,
                notes: noteParts.join(" | "),
            },
        });

        const submission = await tx.metaLeadSubmission.create({
            data: {
                ...submissionBase,
                studentId: student.id,
                branchId: defaultBranchId,
                wasDuplicate: false,
                matchedBy: null,
            },
        });

        return { student, submission };
    };

    const { student, submission } =
        typeof prismaClient.$transaction === "function"
            ? await prismaClient.$transaction(persistNewLead)
            : await persistNewLead(prismaClient);

    // Notify Front Desk + Branch Admin + Super Admin
    const recipientIds = await resolveStaffRecipients(
        prismaClient,
        ["FRONT_DESK", "BRANCH_ADMIN", "SUPER_ADMIN"],
        defaultBranchId
    );
    const displayName = `${student.firstName} ${student.lastName}`.trim();
    const notificationsSent = await createInAppNotifications(prismaClient, recipientIds, {
        subject: `New ${platformInfo.label} Lead: ${displayName}`,
        body: `${displayName} submitted a ${platformInfo.label} Lead Ad${parsed.country ? ` (${parsed.country})` : ""}. Assigned to Front Desk queue.`,
        payload: {
            kind: "META_LEAD_CREATED",
            platform: platformInfo.metaPlatform,
            studentId: student.id,
            submissionId: submission.id,
            externalLeadId: leadgenId,
            branchId: defaultBranchId,
        },
    });

    return {
        status: "created",
        wasDuplicate: false,
        platform: platformInfo.metaPlatform,
        source: student.source,
        studentId: student.id,
        branchId: defaultBranchId,
        student,
        submission,
        notificationsSent,
    };
}

/**
 * Claims, processes, and marks a persisted `MetaWebhookEvent` using the Phase 2B.2B
 * atomic lease-fenced state machine (`processWebhookEvent`).
 */
async function processLeadgenWebhookEvent(eventId, options = {}) {
    let outcome = null;
    const result = await metaWebhookService.processWebhookEvent(
        eventId,
        async (claimedEvent) => {
            outcome = await ingestLeadgenEvent(claimedEvent, options);
        },
        options
    );
    return { ...result, outcome };
}

/**
 * Fire-and-forget async trigger invoked after durable persistence on POST /api/webhooks/meta.
 * Never throws into the HTTP response path so Meta receives HTTP 200 immediately.
 */
function scheduleLeadEventProcessing(eventId, options = {}) {
    if (process.env.META_AUTO_PROCESS_LEADGEN === "false") {
        return false;
    }
    if (
        process.env.NODE_ENV === "test" &&
        process.env.META_AUTO_PROCESS_LEADGEN !== "true" &&
        options.forceSchedule !== true
    ) {
        return false;
    }
    if (typeof eventId !== "string" || !eventId.trim()) {
        return false;
    }
    setImmediate(() => {
        processLeadgenWebhookEvent(eventId, options).catch((err) => {
            console.warn(
                "[MetaLeadIngestion]",
                JSON.stringify({
                    event: "background_leadgen_failed",
                    eventId,
                    code: err?.code || "INGESTION_ERROR",
                    reason: sanitizeLogText(err?.message || "Unknown error"),
                    timestamp: new Date().toISOString(),
                })
            );
        });
    });
    return true;
}

module.exports = {
    DEFAULT_GRAPH_API_VERSION,
    LEAD_GRAPH_FIELDS,
    resolveLeadPlatform,
    parseMetaLeadFieldData,
    fetchLeadDetailsFromGraphApi,
    ingestLeadgenEvent,
    processLeadgenWebhookEvent,
    scheduleLeadEventProcessing,
};
