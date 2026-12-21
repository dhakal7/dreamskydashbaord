const prisma = require("../prisma");
const AppError = require("../utils/apiError");

const CLASS_REMINDER_ALLOWED_ROLES = Object.freeze([
  "SUPER_ADMIN",
  "BRANCH_ADMIN",
  "FRONT_DESK",
]);

const DAY_MS = 24 * 60 * 60 * 1000;
const THROTTLE_WINDOW_MS = 15 * 60 * 1000;
const lastScanByBranch = new Map();

function isValidBranchId(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertReminderRole(currentUser) {
  if (!currentUser) {
    throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
  }
  if (!CLASS_REMINDER_ALLOWED_ROLES.includes(currentUser.role)) {
    throw AppError.forbidden(
      "You are not authorized to access Front Desk class alerts or extend enrollments.",
      "FORBIDDEN"
    );
  }
}

function resolveAuthorizedBranchScope(currentUser, requestedBranchId) {
  assertReminderRole(currentUser);
  if (currentUser.role === "SUPER_ADMIN") {
    return isValidBranchId(requestedBranchId) ? requestedBranchId.trim() : null;
  }
  if (!isValidBranchId(currentUser.branchId)) {
    throw AppError.forbidden("Your account lacks an assigned branch context.", "NO_BRANCH_CONTEXT");
  }
  return currentUser.branchId.trim();
}

/**
 * Returns true if the class belongs to IELTS or PTE (case-insensitive check on subject or name).
 */
function isIeltsOrPteClass(clazz) {
  if (!clazz || typeof clazz !== "object") return false;
  const hay = `${clazz.subject || ""} ${clazz.name || ""}`.toLowerCase();
  return hay.includes("ielts") || hay.includes("pte");
}

/**
 * Computes the effective end date for an enrollment:
 *   - Uses `extendedUntil` when explicitly extended
 *   - Otherwise `enrolledAt + (courseDurationDays || 45) days`
 */
function computeEffectiveEndDate(enrollment) {
  if (!enrollment) return null;
  if (enrollment.extendedUntil) {
    const ext = new Date(enrollment.extendedUntil);
    if (!Number.isNaN(ext.getTime())) return ext;
  }
  const enrolledAt = new Date(enrollment.enrolledAt);
  const durationDays =
    typeof enrollment.courseDurationDays === "number" && enrollment.courseDurationDays > 0
      ? enrollment.courseDurationDays
      : 45;
  return new Date(enrolledAt.getTime() + durationDays * DAY_MS);
}

function computeDaysElapsed(enrollment, now = new Date()) {
  if (!enrollment?.enrolledAt) return 0;
  const diffMs = now.getTime() - new Date(enrollment.enrolledAt).getTime();
  return Math.max(0, Math.floor(diffMs / DAY_MS));
}

async function resolveBranchRecipients(db, branchId) {
  if (typeof db.user?.findMany !== "function") return [];
  const fdWhere = {
    role: "FRONT_DESK",
    status: "ACTIVE",
    ...(branchId ? { branchId } : {}),
  };
  let found = await db.user.findMany({
    where: fdWhere,
    select: { id: true, role: true, branchId: true },
  });
  if (!Array.isArray(found) || found.length === 0) {
    found = await db.user.findMany({
      where: { role: "SUPER_ADMIN", status: "ACTIVE" },
      select: { id: true, role: true, branchId: true },
    });
  }
  return Array.isArray(found) ? found : [];
}

/**
 * Scans active IELTS/PTE enrollments whose effective end date has elapsed and
 * have not yet received a 45-day reminder (`reminder45DaySentAt === null`).
 * Strictly idempotent: stamps `reminder45DaySentAt` after creating notifications.
 */
async function scanAndNotify45DayReminders({ branchId = null, now = new Date(), prismaClient = null } = {}) {
  const db = prismaClient || prisma;

  const enrollmentWhere = {
    reminder45DaySentAt: null,
    student: { isActive: true },
    class: {
      isActive: true,
      ...(branchId ? { branchId } : {}),
    },
  };

  const candidates = await db.enrollment.findMany({
    where: enrollmentWhere,
    include: {
      student: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
      class: { select: { id: true, name: true, subject: true, branchId: true } },
    },
  });

  const recipientsCache = new Map();
  let remindersTriggered = 0;
  let notificationsCreated = 0;

  for (const en of candidates || []) {
    if (!en || !en.class || !en.student) continue;
    if (!isIeltsOrPteClass(en.class)) continue;

    const effectiveEndDate = computeEffectiveEndDate(en);
    if (!effectiveEndDate || now < effectiveEndDate) continue;

    const targetBranch = en.class.branchId || "__ALL__";
    if (!recipientsCache.has(targetBranch)) {
      recipientsCache.set(targetBranch, await resolveBranchRecipients(db, en.class.branchId || null));
    }
    const recipients = recipientsCache.get(targetBranch);

    const studentName =
      `${en.student.firstName || ""} ${en.student.lastName || ""}`.trim() || "Student";
    const studentPhone = en.student.phone || null;
    const daysElapsed = computeDaysElapsed(en, now);
    const courseDurationDays =
      typeof en.courseDurationDays === "number" && en.courseDurationDays > 0
        ? en.courseDurationDays
        : 45;

    if (typeof db.notification?.create === "function") {
      for (const recipient of recipients) {
        await db.notification.create({
          data: {
            channel: "IN_APP",
            recipientUserId: recipient.id,
            subject: "45-Day Class Completed — Action Required",
            body: `${studentName} has completed ${daysElapsed} days in ${en.class.name}. Remove from active class or extend duration.`,
            status: "SENT",
            sentAt: now,
            payload: {
              category: "CLASS_45_DAY_REMINDER",
              enrollmentId: en.id,
              classId: en.classId,
              className: en.class.name,
              studentId: en.studentId,
              studentName,
              studentPhone,
              enrolledAt: en.enrolledAt,
              dueDate: effectiveEndDate.toISOString(),
              daysElapsed,
              courseDurationDays,
              actions: ["REMOVE", "EXTEND"],
            },
          },
        });
        notificationsCreated += 1;
      }
    }

    await db.enrollment.update({
      where: { id: en.id },
      data: { reminder45DaySentAt: now },
    });
    remindersTriggered += 1;
  }

  return {
    scanned: (candidates || []).length,
    remindersTriggered,
    notificationsCreated,
  };
}

/**
 * Extends an enrollment by `extendDays` (1..365) OR to a specific future `extendedUntil` date.
 * Clears `reminder45DaySentAt` so the reminder re-arms for the new end date.
 */
async function extendEnrollment(enrollmentId, body = {}, currentUser = null, options = {}) {
  const db = options.prismaClient || prisma;
  const branchScope = resolveAuthorizedBranchScope(currentUser, body.branchId);
  const actorId = currentUser.userId || currentUser.id;
  const now = options.now ? new Date(options.now) : new Date();

  const existing = await db.enrollment.findUnique({
    where: { id: enrollmentId },
    include: {
      class: { select: { id: true, name: true, subject: true, branchId: true } },
      student: { select: { id: true, firstName: true, lastName: true, phone: true } },
    },
  });

  if (!existing) {
    throw AppError.notFound("Enrollment not found.", "ENROLLMENT_NOT_FOUND");
  }

  if (currentUser.role !== "SUPER_ADMIN" && branchScope) {
    if (!existing.class?.branchId || existing.class.branchId !== branchScope) {
      throw AppError.forbidden(
        "You can only extend enrollments in your own branch.",
        "FORBIDDEN"
      );
    }
  }

  const hasExtendDays = body.extendDays !== undefined && body.extendDays !== null && body.extendDays !== "";
  const hasExtendedUntil =
    typeof body.extendedUntil === "string" && body.extendedUntil.trim().length > 0;

  if (!hasExtendDays && !hasExtendedUntil) {
    throw AppError.badRequest(
      "Provide either extendDays (1-365) or a future extendedUntil date.",
      "VALIDATION_ERROR"
    );
  }

  const currentEffectiveEnd = computeEffectiveEndDate(existing);
  const currentDuration =
    typeof existing.courseDurationDays === "number" && existing.courseDurationDays > 0
      ? existing.courseDurationDays
      : 45;

  let nextExtendedUntil;
  let nextDurationDays = currentDuration;

  if (hasExtendedUntil) {
    const parsed = new Date(body.extendedUntil);
    if (Number.isNaN(parsed.getTime()) || parsed <= now) {
      throw AppError.badRequest(
        "extendedUntil must be a valid future date.",
        "VALIDATION_ERROR"
      );
    }
    nextExtendedUntil = parsed;
    nextDurationDays = Math.max(
      currentDuration,
      Math.ceil((parsed.getTime() - new Date(existing.enrolledAt).getTime()) / DAY_MS)
    );
  } else {
    const days = Number(body.extendDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      throw AppError.badRequest(
        "extendDays must be an integer between 1 and 365.",
        "VALIDATION_ERROR"
      );
    }
    const baseMs = Math.max(now.getTime(), currentEffectiveEnd.getTime());
    nextExtendedUntil = new Date(baseMs + days * DAY_MS);
    nextDurationDays = currentDuration + days;
  }

  const updated = await db.enrollment.update({
    where: { id: enrollmentId },
    data: {
      extendedUntil: nextExtendedUntil,
      courseDurationDays: nextDurationDays,
      reminder45DaySentAt: null,
    },
    include: {
      class: { select: { id: true, name: true, subject: true, branchId: true } },
      student: { select: { id: true, firstName: true, lastName: true, phone: true } },
    },
  });

  if (db.auditLog?.create) {
    await db.auditLog
      .create({
        data: {
          actorId,
          entity: "Enrollment",
          entityId: enrollmentId,
          field: "extended",
          oldValue: currentEffectiveEnd ? currentEffectiveEnd.toISOString() : null,
          newValue: nextExtendedUntil.toISOString(),
        },
      })
      .catch(() => {});
  }

  return {
    ...updated,
    effectiveEndDate: nextExtendedUntil.toISOString(),
    daysElapsed: computeDaysElapsed(updated, now),
  };
}

/**
 * Returns live actionable Front Desk class alerts:
 *   1. IELTS/PTE enrollments that have reached/passed their effective end date (45+ days)
 *   2. Active enrollments with 4+ consecutive absent class sessions
 *
 * Also runs a throttled 45-day notification scan (max once per 15 min per branch)
 * so Passenger idling never misses generating bell notifications.
 */
async function getFrontDeskClassAlerts(currentUser = null, query = {}, options = {}) {
  const db = options.prismaClient || prisma;
  const branchScope = resolveAuthorizedBranchScope(currentUser, query.branchId);
  const now = options.now ? new Date(options.now) : new Date();
  const forceScan = query.forceScan === "true" || query.forceScan === true || options.forceScan === true;

  const throttleKey = branchScope || "__ALL__";
  const lastRun = lastScanByBranch.get(throttleKey) || 0;
  let scanResult = null;

  if (forceScan || now.getTime() - lastRun >= THROTTLE_WINDOW_MS) {
    lastScanByBranch.set(throttleKey, now.getTime());
    try {
      scanResult = await scanAndNotify45DayReminders({
        branchId: branchScope,
        now,
        prismaClient: db,
      });
    } catch (_) {
      scanResult = null;
    }
  }

  const enrollments = await db.enrollment.findMany({
    where: {
      student: { isActive: true },
      class: {
        isActive: true,
        ...(branchScope ? { branchId: branchScope } : {}),
      },
    },
    include: {
      student: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
      class: { select: { id: true, name: true, subject: true, branchId: true } },
    },
    orderBy: { enrolledAt: "asc" },
  });

  const due45DayEnrollments = [];
  const consecutiveAbsenceAlerts = [];

  for (const en of enrollments || []) {
    if (!en || !en.class || !en.student) continue;
    const studentName =
      `${en.student.firstName || ""} ${en.student.lastName || ""}`.trim() || "Student";
    const studentPhone = en.student.phone || null;
    const effectiveEndDate = computeEffectiveEndDate(en);
    const daysElapsed = computeDaysElapsed(en, now);

    if (isIeltsOrPteClass(en.class) && effectiveEndDate && now >= effectiveEndDate) {
      due45DayEnrollments.push({
        enrollmentId: en.id,
        classId: en.classId,
        className: en.class.name,
        subject: en.class.subject,
        studentId: en.studentId,
        studentName,
        studentPhone,
        enrolledAt: en.enrolledAt,
        extendedUntil: en.extendedUntil || null,
        effectiveEndDate: effectiveEndDate.toISOString(),
        courseDurationDays: en.courseDurationDays || 45,
        daysElapsed,
        reminder45DaySentAt: en.reminder45DaySentAt || null,
      });
    }

    if ((en.lastConsecutiveAbsentCount || 0) >= 4) {
      consecutiveAbsenceAlerts.push({
        enrollmentId: en.id,
        classId: en.classId,
        className: en.class.name,
        subject: en.class.subject,
        studentId: en.studentId,
        studentName,
        studentPhone,
        enrolledAt: en.enrolledAt,
        consecutiveAbsentCount: en.lastConsecutiveAbsentCount,
        alertedAt: en.consecutiveAbsenceAlertedAt || null,
      });
    }
  }

  return {
    due45DayEnrollments,
    consecutiveAbsenceAlerts,
    summary: {
      due45DayCount: due45DayEnrollments.length,
      consecutiveAbsenceCount: consecutiveAbsenceAlerts.length,
      totalAlerts: due45DayEnrollments.length + consecutiveAbsenceAlerts.length,
    },
    ...(scanResult ? { scanResult } : {}),
  };
}

module.exports = {
  CLASS_REMINDER_ALLOWED_ROLES,
  isIeltsOrPteClass,
  computeEffectiveEndDate,
  computeDaysElapsed,
  scanAndNotify45DayReminders,
  extendEnrollment,
  getFrontDeskClassAlerts,
};
