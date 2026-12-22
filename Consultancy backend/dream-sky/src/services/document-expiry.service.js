const prisma = require("../prisma");
const AppError = require("../utils/apiError");

const EXPIRY_ALLOWED_ROLES = Object.freeze([
    "SUPER_ADMIN",
    "BRANCH_ADMIN",
    "COUNSELOR",
    "FRONT_DESK",
]);

const PASSPORT_WARNING_DAYS = 180; // 6-month embassy validity rule
const DEFAULT_WARNING_DAYS = 30;   // NOC, IELTS/PTE, and other dated documents
const THROTTLE_MS = 30 * 60 * 1000;

let lastSweepMs = 0;

function isValidBranchId(value) {
    return typeof value === "string" && value.trim().length > 0;
}

function getWarningDaysForType(docType) {
    return String(docType || "").toUpperCase() === "PASSPORT"
        ? PASSPORT_WARNING_DAYS
        : DEFAULT_WARNING_DAYS;
}

function classifyDocumentExpiry(doc, now = new Date()) {
    if (!doc?.expiryDate) return null;
    const expiry = new Date(doc.expiryDate);
    if (Number.isNaN(expiry.getTime())) return null;

    const msPerDay = 24 * 60 * 60 * 1000;
    const daysRemaining = Math.ceil((expiry.getTime() - now.getTime()) / msPerDay);
    const thresholdDays = getWarningDaysForType(doc.type);

    if (daysRemaining <= 0) {
        return {
            severity: "EXPIRED",
            bucket: "expired",
            daysRemaining,
            thresholdDays,
        };
    }
    if (daysRemaining <= thresholdDays) {
        return {
            severity: "EXPIRING_SOON",
            bucket: `soon-${thresholdDays}d`,
            daysRemaining,
            thresholdDays,
        };
    }
    return null;
}

function buildScopeWhere(currentUser) {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }
    const role = currentUser.role;
    const actorId = currentUser.userId || currentUser.id;
    if (!EXPIRY_ALLOWED_ROLES.includes(role)) {
        throw AppError.forbidden("You are not authorized to view document expiry alerts.", "FORBIDDEN");
    }

    const studentWhere = { isActive: true };
    if (role === "COUNSELOR") {
        studentWhere.assignedCounselorId = actorId;
    } else if (role === "BRANCH_ADMIN" || role === "FRONT_DESK") {
        if (!isValidBranchId(currentUser.branchId)) {
            throw AppError.forbidden(`${role} lacks assigned branch context.`, "NO_BRANCH_CONTEXT");
        }
        const branchId = currentUser.branchId.trim();
        studentWhere.OR = [
            { assignedCounselor: { branchId } },
            { assignedCounselorId: null, academicBackground: { path: ["branchId"], equals: branchId } },
        ];
    }

    return {
        expiryDate: { not: null },
        student: studentWhere,
    };
}

/**
 * Role-scoped live list of expired and expiring-soon compliance documents
 * for Admin, Counselor, and Front Desk dashboards.
 */
async function getDocumentExpiryAlerts(currentUser, options = {}) {
    const db = options.prismaClient || prisma;
    const now = options.now ? new Date(options.now) : new Date();
    const where = buildScopeWhere(currentUser);

    // Fetch documents expiring within max threshold (180 days) or already expired
    const maxHorizon = new Date(now.getTime() + PASSPORT_WARNING_DAYS * 24 * 60 * 60 * 1000);
    const docs = await db.document.findMany({
        where: {
            ...where,
            expiryDate: { lte: maxHorizon },
        },
        select: {
            id: true,
            studentId: true,
            type: true,
            category: true,
            customName: true,
            originalName: true,
            status: true,
            documentNumber: true,
            issueDate: true,
            expiryDate: true,
            student: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    assignedCounselorId: true,
                    assignedCounselor: { select: { id: true, firstName: true, lastName: true, branchId: true } },
                },
            },
        },
        orderBy: { expiryDate: "asc" },
        take: 200,
    });

    const expired = [];
    const expiringSoon = [];

    for (const doc of docs) {
        const classification = classifyDocumentExpiry(doc, now);
        if (!classification) continue;

        const studentName = doc.student
            ? `${doc.student.firstName || ""} ${doc.student.lastName || ""}`.trim() || "Student"
            : "Student";
        const counselorName = doc.student?.assignedCounselor
            ? `${doc.student.assignedCounselor.firstName || ""} ${doc.student.assignedCounselor.lastName || ""}`.trim()
            : "Unassigned";

        const item = {
            documentId: doc.id,
            studentId: doc.studentId,
            studentName,
            counselorId: doc.student?.assignedCounselorId || null,
            counselorName,
            type: doc.type,
            label: doc.customName || doc.originalName || doc.type.replace(/_/g, " "),
            documentNumber: doc.documentNumber || null,
            status: doc.status,
            expiryDate: doc.expiryDate,
            daysRemaining: classification.daysRemaining,
            severity: classification.severity,
        };

        if (classification.severity === "EXPIRED") {
            expired.push(item);
        } else {
            expiringSoon.push(item);
        }
    }

    return {
        expired,
        expiringSoon,
        counts: {
            expired: expired.length,
            expiringSoon: expiringSoon.length,
            total: expired.length + expiringSoon.length,
        },
        checkedAt: now.toISOString(),
    };
}

/**
 * Deduplicated IN_APP alert sweep for expired / expiring-soon documents.
 * Safe for both cPanel cron scripts and throttled dashboard loads.
 */
async function syncDocumentExpiryAlerts(options = {}) {
    const db = options.prismaClient || prisma;
    const now = options.now ? new Date(options.now) : new Date();
    const maxHorizon = new Date(now.getTime() + PASSPORT_WARNING_DAYS * 24 * 60 * 60 * 1000);

    const docs = await db.document.findMany({
        where: {
            expiryDate: { lte: maxHorizon },
            student: { isActive: true },
        },
        select: {
            id: true,
            studentId: true,
            type: true,
            customName: true,
            originalName: true,
            expiryDate: true,
            student: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    assignedCounselorId: true,
                    assignedCounselor: { select: { id: true, branchId: true } },
                },
            },
        },
        take: 250,
    });

    const staffUsers = await db.user.findMany({
        where: {
            status: "ACTIVE",
            role: { in: ["SUPER_ADMIN", "BRANCH_ADMIN", "FRONT_DESK"] },
        },
        select: { id: true, role: true, branchId: true },
    });

    const recentNotifs = await db.notification.findMany({
        where: {
            channel: "IN_APP",
            createdAt: { gte: new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000) },
        },
        select: { recipientUserId: true, payload: true },
        take: 1000,
    });

    const existingKeys = new Set();
    for (const n of recentNotifs) {
        const key = n?.payload?.dedupeKey;
        if (key && n.recipientUserId) {
            existingKeys.add(`${n.recipientUserId}::${key}`);
        }
    }

    let createdCount = 0;
    let scannedCount = 0;

    for (const doc of docs) {
        const classification = classifyDocumentExpiry(doc, now);
        if (!classification) continue;
        scannedCount += 1;

        const studentName = doc.student
            ? `${doc.student.firstName || ""} ${doc.student.lastName || ""}`.trim() || "Student"
            : "Student";
        const docLabel = doc.customName || doc.type.replace(/_/g, " ");
        const dedupeKey = `doc-expiry:${doc.id}:${classification.bucket}`;
        const studentBranchId = doc.student?.assignedCounselor?.branchId || null;

        const recipientIds = new Set();
        if (doc.student?.assignedCounselorId) {
            recipientIds.add(doc.student.assignedCounselorId);
        }
        for (const u of staffUsers) {
            if (u.role === "SUPER_ADMIN") {
                recipientIds.add(u.id);
            } else if (studentBranchId && u.branchId === studentBranchId) {
                recipientIds.add(u.id);
            }
        }

        const isExpired = classification.severity === "EXPIRED";
        const subject = isExpired
            ? `Expired Document: ${docLabel} (${studentName})`
            : `Document Expiring Soon: ${docLabel} (${studentName})`;
        const body = isExpired
            ? `${studentName}'s ${docLabel} expired ${Math.abs(classification.daysRemaining)} day(s) ago. Please collect a renewed copy.`
            : `${studentName}'s ${docLabel} expires in ${classification.daysRemaining} day(s) (${new Date(doc.expiryDate).toISOString().slice(0, 10)}).`;

        for (const recipientUserId of recipientIds) {
            const composite = `${recipientUserId}::${dedupeKey}`;
            if (existingKeys.has(composite)) continue;

            await db.notification.create({
                data: {
                    channel: "IN_APP",
                    recipientUserId,
                    subject,
                    body,
                    status: "SENT",
                    sentAt: now,
                    payload: {
                        type: "DOCUMENT_EXPIRY_ALERT",
                        dedupeKey,
                        documentId: doc.id,
                        studentId: doc.studentId,
                        documentType: doc.type,
                        severity: classification.severity,
                        daysRemaining: classification.daysRemaining,
                        expiryDate: new Date(doc.expiryDate).toISOString(),
                        link: `/students/${doc.studentId}?tab=documents`,
                    },
                },
            });
            existingKeys.add(composite);
            createdCount += 1;
        }
    }

    return { scannedCount, createdCount, checkedAt: now.toISOString() };
}

async function maybeRunThrottledExpirySweep() {
    if (process.env.NODE_ENV === "test") return null;
    const nowMs = Date.now();
    if (nowMs - lastSweepMs < THROTTLE_MS) return null;
    lastSweepMs = nowMs;
    return syncDocumentExpiryAlerts().catch((err) => {
        console.error("[DocumentExpiry] Throttled sweep failed:", err.message);
        return null;
    });
}

module.exports = {
    PASSPORT_WARNING_DAYS,
    DEFAULT_WARNING_DAYS,
    classifyDocumentExpiry,
    getDocumentExpiryAlerts,
    syncDocumentExpiryAlerts,
    maybeRunThrottledExpirySweep,
};
