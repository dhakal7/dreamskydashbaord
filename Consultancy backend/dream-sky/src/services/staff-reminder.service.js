const prisma = require("../prisma");
const AppError = require("../utils/apiError");
const {
  NPT_OFFSET_MS,
  STAFF_ROLES,
  getNptDateString,
  getNptDayBounds,
  getAdminMonitoringData,
  getStaffDailyWork,
  resolveMonitoringScope,
} = require("./staff-monitoring.service");
const {
  sendStaffTaskReminderEmail,
  isConfigured,
  isValidEmail,
} = require("./email.service");

const DEFAULT_REMINDER_CONFIG = Object.freeze({
  enabled: true,
  slotsNpt: ["11:00", "14:30", "17:30"],
  workingDays: [0, 1, 2, 3, 4, 5], // Sunday..Friday (Saturday off in Nepal)
  targetRoles: ["COUNSELOR", "FRONT_DESK", "TEACHER", "BRANCH_ADMIN"],
  crmUrl: process.env.FRONTEND_URL || "https://dreamskyeducation.com",
});

const ROLE_LABELS = {
  COUNSELOR: "Counselor",
  FRONT_DESK: "Front Desk Officer",
  TEACHER: "EPT Teacher",
  BRANCH_ADMIN: "Branch Admin",
  REFERRAL_AGENT: "Referral Agent",
};

function normalizeTimeSlot(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || "").trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function getNptClock(now = new Date()) {
  const npt = new Date(new Date(now).getTime() + NPT_OFFSET_MS);
  const hh = String(npt.getUTCHours()).padStart(2, "0");
  const mm = String(npt.getUTCMinutes()).padStart(2, "0");
  return {
    dateStr: getNptDateString(now),
    dayOfWeek: npt.getUTCDay(), // 0 = Sun ... 6 = Sat
    hhmm: `${hh}:${mm}`,
  };
}

/**
 * Loads reminder config from latest AuditLog settings_json row (fallback to defaults).
 */
async function getReminderConfig(prismaClient = prisma) {
  let stored = null;
  try {
    if (prismaClient?.auditLog?.findFirst) {
      const latest = await prismaClient.auditLog.findFirst({
        where: {
          entity: "StaffReminderConfig",
          entityId: "global",
          field: "settings_json",
        },
        orderBy: { timestamp: "desc" },
        select: { newValue: true, timestamp: true },
      });
      if (latest?.newValue) {
        stored = JSON.parse(latest.newValue);
      }
    }
  } catch (_) {
    stored = null;
  }

  const slotsNpt = Array.isArray(stored?.slotsNpt) && stored.slotsNpt.length > 0
    ? [...new Set(stored.slotsNpt.map(normalizeTimeSlot).filter(Boolean))].sort()
    : [...DEFAULT_REMINDER_CONFIG.slotsNpt];

  const workingDays = Array.isArray(stored?.workingDays) && stored.workingDays.length > 0
    ? [...new Set(stored.workingDays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : [...DEFAULT_REMINDER_CONFIG.workingDays];

  const targetRoles = Array.isArray(stored?.targetRoles) && stored.targetRoles.length > 0
    ? [...new Set(stored.targetRoles.map((r) => String(r).toUpperCase()).filter((r) => STAFF_ROLES.includes(r)))]
    : [...DEFAULT_REMINDER_CONFIG.targetRoles];

  return {
    enabled: typeof stored?.enabled === "boolean" ? stored.enabled : DEFAULT_REMINDER_CONFIG.enabled,
    slotsNpt: slotsNpt.length > 0 ? slotsNpt : [...DEFAULT_REMINDER_CONFIG.slotsNpt],
    workingDays: workingDays.length > 0 ? workingDays : [...DEFAULT_REMINDER_CONFIG.workingDays],
    targetRoles: targetRoles.length > 0 ? targetRoles : [...DEFAULT_REMINDER_CONFIG.targetRoles],
    crmUrl: typeof stored?.crmUrl === "string" && stored.crmUrl.trim() ? stored.crmUrl.trim() : DEFAULT_REMINDER_CONFIG.crmUrl,
  };
}

/**
 * Updates reminder settings in AuditLog (SUPER_ADMIN only). Zero schema changes required.
 */
async function updateReminderConfig(currentUser, body = {}, options = {}) {
  const prismaClient = options.prismaClient || prisma;
  if (!currentUser) {
    throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
  }
  if (currentUser.role !== "SUPER_ADMIN") {
    throw AppError.forbidden("Only Super Administrators can update auto-reminder settings.", "FORBIDDEN");
  }

  const currentConfig = await getReminderConfig(prismaClient);
  const next = { ...currentConfig };

  if (body.enabled !== undefined) {
    if (typeof body.enabled !== "boolean") {
      throw AppError.badRequest("Field 'enabled' must be a boolean.", "VALIDATION_ERROR");
    }
    next.enabled = body.enabled;
  }

  if (body.slotsNpt !== undefined) {
    if (!Array.isArray(body.slotsNpt) || body.slotsNpt.length === 0 || body.slotsNpt.length > 6) {
      throw AppError.badRequest("Provide between 1 and 6 HH:mm Nepal Time reminder slots.", "VALIDATION_ERROR");
    }
    const normalized = [...new Set(body.slotsNpt.map(normalizeTimeSlot))];
    if (normalized.some((s) => s === null) || normalized.length === 0) {
      throw AppError.badRequest("All reminder slots must use valid 24-hour HH:mm format.", "VALIDATION_ERROR");
    }
    next.slotsNpt = normalized.sort();
  }

  if (body.workingDays !== undefined) {
    if (!Array.isArray(body.workingDays) || body.workingDays.length === 0) {
      throw AppError.badRequest("Select at least one working day (0=Sun..6=Sat).", "VALIDATION_ERROR");
    }
    const validDays = [...new Set(body.workingDays.map(Number))];
    if (validDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
      throw AppError.badRequest("Working days must be integers from 0 (Sun) to 6 (Sat).", "VALIDATION_ERROR");
    }
    next.workingDays = validDays.sort();
  }

  if (body.targetRoles !== undefined) {
    if (!Array.isArray(body.targetRoles) || body.targetRoles.length === 0) {
      throw AppError.badRequest("Select at least one staff role for reminders.", "VALIDATION_ERROR");
    }
    const roles = [...new Set(body.targetRoles.map((r) => String(r || "").trim().toUpperCase()))];
    if (roles.some((r) => !STAFF_ROLES.includes(r))) {
      throw AppError.badRequest("One or more target roles are invalid.", "VALIDATION_ERROR");
    }
    next.targetRoles = roles;
  }

  const actorId = currentUser.userId || currentUser.id || null;
  if (prismaClient?.auditLog?.create) {
    await prismaClient.auditLog.create({
      data: {
        actorId,
        entity: "StaffReminderConfig",
        entityId: "global",
        field: "settings_json",
        oldValue: JSON.stringify(currentConfig),
        newValue: JSON.stringify(next),
      },
    });
  }

  return next;
}

/**
 * Returns the active reminder slot ("HH:mm") if current NPT time is within a configured working day
 * and at or past at least one scheduled slot, or null otherwise.
 */
function resolveActiveReminderSlot(now = new Date(), config = DEFAULT_REMINDER_CONFIG) {
  const { dayOfWeek, hhmm } = getNptClock(now);
  if (!Array.isArray(config.workingDays) || !config.workingDays.includes(dayOfWeek)) {
    return null;
  }
  const sortedSlots = [...(config.slotsNpt || DEFAULT_REMINDER_CONFIG.slotsNpt)].sort();
  let latestPassedSlot = null;
  for (const slot of sortedSlots) {
    if (hhmm >= slot) {
      latestPassedSlot = slot;
    }
  }
  return latestPassedSlot;
}

/**
 * Collects shared pending workload snapshots once per reminder run so staff summaries are fast & consistent.
 */
async function loadSharedWorkloadData(prismaClient, now = new Date()) {
  const { startUtc, endUtc } = getNptDayBounds(getNptDateString(now));

  const [
    activeLeadsAndStudents,
    scheduledAppointments,
    pendingPayments,
    enrolledStudentsWithoutPayment,
    activeClasses,
    monitoringData,
  ] = await Promise.all([
    prismaClient.student?.findMany
      ? prismaClient.student.findMany({
          where: { isActive: true },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            currentStage: true,
            assignedCounselorId: true,
            assignedCounselor: { select: { branchId: true } },
            academicBackground: true,
            communicationLogs: {
              select: { id: true, nextFollowUpAt: true, createdAt: true },
              orderBy: { createdAt: "desc" },
              take: 3,
            },
          },
          take: 1000,
        })
      : Promise.resolve([]),
    prismaClient.appointment?.findMany
      ? prismaClient.appointment.findMany({
          where: { status: "SCHEDULED", datetime: { lt: endUtc } },
          select: {
            id: true,
            counselorId: true,
            datetime: true,
            type: true,
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                isActive: true,
                assignedCounselor: { select: { branchId: true } },
                academicBackground: true,
              },
            },
          },
          orderBy: { datetime: "asc" },
          take: 500,
        })
      : Promise.resolve([]),
    prismaClient.payment?.findMany
      ? prismaClient.payment.findMany({
          where: { status: { in: ["PENDING", "PARTIAL", "OVERDUE"] }, student: { isActive: true } },
          select: {
            id: true,
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                assignedCounselor: { select: { branchId: true } },
                academicBackground: true,
              },
            },
          },
          take: 500,
        })
      : Promise.resolve([]),
    prismaClient.student?.count
      ? prismaClient.student.count({
          where: {
            isActive: true,
            payments: { none: {} },
            OR: [{ enrollments: { some: {} } }, { currentStage: "ENROLLED" }],
          },
        })
      : Promise.resolve(0),
    prismaClient.class?.findMany
      ? prismaClient.class.findMany({
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            teacherId: true,
            branchId: true,
            enrollments: { select: { id: true } },
            attendanceRecords: {
              where: { date: { gte: startUtc, lt: endUtc } },
              select: { id: true },
              take: 1,
            },
          },
        })
      : Promise.resolve([]),
    getAdminMonitoringData({ id: "system-reminder", role: "SUPER_ADMIN" }, { now, prismaClient }),
  ]);

  return {
    now,
    startUtc,
    endUtc,
    activeLeadsAndStudents: activeLeadsAndStudents || [],
    scheduledAppointments: scheduledAppointments || [],
    pendingPayments: pendingPayments || [],
    enrolledStudentsWithoutPayment: Number(enrolledStudentsWithoutPayment) || 0,
    activeClasses: activeClasses || [],
    overdueTasks: monitoringData?.overdueTasks || [],
  };
}

function getStudentBranchFromObj(student) {
  if (!student || typeof student !== "object") return null;
  if (student.assignedCounselor?.branchId) return student.assignedCounselor.branchId;
  const bg = student.academicBackground;
  if (bg && typeof bg === "object" && typeof bg.branchId === "string" && bg.branchId.trim()) {
    return bg.branchId.trim();
  }
  return null;
}

/**
 * Computes role-specific pending tasks summary + top priority highlights for a single staff member.
 */
function buildStaffPendingWorkload(staff, shared) {
  const { now, endUtc, activeLeadsAndStudents, scheduledAppointments, pendingPayments, enrolledStudentsWithoutPayment, activeClasses, overdueTasks } = shared;
  const staffOverdue = overdueTasks.filter((t) => t.responsibleEmployeeId === staff.id);

  if (staff.role === "COUNSELOR") {
    const owned = activeLeadsAndStudents.filter((s) => s.assignedCounselorId === staff.id);
    const activeLeads = owned.filter((s) => s.currentStage === "LEAD" || s.currentStage === "PROSPECT");
    const uncontacted = activeLeads.filter((s) => (s.communicationLogs || []).length === 0);
    const dueFollowUps = owned.filter((s) => {
      const latestLog = s.communicationLogs?.[0];
      const scheduled = s.communicationLogs?.find((l) => l?.nextFollowUpAt);
      if (!scheduled) return false;
      const due = new Date(scheduled.nextFollowUpAt);
      if (Number.isNaN(due.getTime()) || due >= endUtc) return false;
      if (latestLog && latestLog.id !== scheduled.id && new Date(latestLog.createdAt) > due) return false;
      return true;
    });
    const apptsDue = scheduledAppointments.filter((a) => a.counselorId === staff.id && a.student?.isActive !== false);

    const highlights = [];
    for (const t of staffOverdue.slice(0, 3)) {
      highlights.push(`${t.studentName} — ${t.description}`);
    }
    for (const s of uncontacted.slice(0, Math.max(0, 5 - highlights.length))) {
      highlights.push(`${s.firstName} ${s.lastName} — Assigned lead with no contact logged yet`);
    }

    const totalPendingItems = staffOverdue.length + dueFollowUps.length + uncontacted.length + apptsDue.length;
    return {
      totalPendingItems,
      pendingSummary: [
        { label: "Total Active Leads in Dashboard", value: activeLeads.length },
        { label: "Overdue Tasks / Follow-ups", value: staffOverdue.length },
        { label: "Follow-ups Due Today / Overdue", value: dueFollowUps.length },
        { label: "Uncontacted Assigned Leads", value: uncontacted.length },
        { label: "Scheduled Appointments Due", value: apptsDue.length },
      ],
      highlights,
    };
  }

  if (staff.role === "FRONT_DESK") {
    const branchId = staff.branchId || null;
    const matchesBranch = (studentObj) => {
      if (!branchId) return true;
      const sb = getStudentBranchFromObj(studentObj);
      return !sb || sb === branchId;
    };

    const branchLeads = activeLeadsAndStudents.filter(
      (s) => (s.currentStage === "LEAD" || s.currentStage === "PROSPECT") && matchesBranch(s)
    );
    const unprocessedNewLeads = branchLeads.filter(
      (s) => !s.assignedCounselorId && (s.communicationLogs || []).length === 0
    );
    const teamOverdue = overdueTasks.filter(
      (t) =>
        t.type !== "MISSED_CLASS_ATTENDANCE" &&
        (!t.responsibleEmployeeId || t.responsibleEmployeeId === staff.id) &&
        (!branchId || !t.branchId || t.branchId === branchId)
    );
    const branchDueFees = pendingPayments.filter((p) => matchesBranch(p.student));
    const branchApptsDue = scheduledAppointments.filter((a) => a.student?.isActive !== false && matchesBranch(a.student));

    const highlights = [];
    for (const l of unprocessedNewLeads.slice(0, 3)) {
      highlights.push(`${l.firstName} ${l.lastName} — Unassigned lead waiting for front desk contact/assignment`);
    }
    for (const p of branchDueFees.slice(0, Math.max(0, 5 - highlights.length))) {
      highlights.push(`${p.student.firstName} ${p.student.lastName} — Pending / partial fee record`);
    }

    const totalPendingItems =
      unprocessedNewLeads.length + teamOverdue.length + branchDueFees.length + enrolledStudentsWithoutPayment + branchApptsDue.length;
    return {
      totalPendingItems,
      pendingSummary: [
        { label: "New / Unprocessed Leads Waiting", value: unprocessedNewLeads.length },
        { label: "Overdue Reception / Unassigned Tasks", value: teamOverdue.length },
        { label: "Due / Unpaid Fee Accounts", value: branchDueFees.length },
        { label: "Enrolled Students Missing Fee Record", value: enrolledStudentsWithoutPayment },
        { label: "Reception Appointments Due Today", value: branchApptsDue.length },
      ],
      highlights,
    };
  }

  if (staff.role === "TEACHER") {
    const myClasses = activeClasses.filter((c) => c.teacherId === staff.id);
    const unmarkedToday = myClasses.filter(
      (c) => (c.enrollments || []).length > 0 && (c.attendanceRecords || []).length === 0
    );
    const totalStudents = myClasses.reduce((sum, c) => sum + (c.enrollments?.length || 0), 0);
    const highlights = unmarkedToday
      .slice(0, 5)
      .map((c) => `Class "${c.name}" (${c.enrollments.length} enrolled) — attendance not marked yet today`);

    const totalPendingItems = unmarkedToday.length + staffOverdue.length;
    return {
      totalPendingItems,
      pendingSummary: [
        { label: "Active IELTS / PTE Classes", value: myClasses.length },
        { label: "Enrolled Students in Your Batches", value: totalStudents },
        { label: "Classes Missing Today's Attendance", value: unmarkedToday.length },
        { label: "Overdue Attendance Alerts", value: staffOverdue.length },
      ],
      highlights,
    };
  }

  // BRANCH_ADMIN or fallback
  const branchId = staff.branchId || null;
  const branchOverdue = branchId
    ? overdueTasks.filter((t) => !t.branchId || t.branchId === branchId)
    : overdueTasks;
  const highlights = branchOverdue.slice(0, 5).map((t) => `[${t.responsibleEmployee}] ${t.studentName} — ${t.description}`);
  return {
    totalPendingItems: branchOverdue.length,
    pendingSummary: [
      { label: "Open Overdue Branch Tasks", value: branchOverdue.length },
      { label: "Pending Fee Accounts (Global)", value: pendingPayments.length },
    ],
    highlights,
  };
}

/**
 * Runs Option A Staff Task Reminder scan across active staff:
 * - Reminds targeted staff who have ZERO tasks logged today AND still have pending work.
 * - Automatically stops later reminders the same day as soon as the staff member logs any CRM task.
 * - Deduplicates per NPT date + scheduled slot ("11:00" | "14:30" | "17:30") unless force=true.
 */
async function runScheduledStaffReminders(options = {}) {
  const prismaClient = options.prismaClient || prisma;
  const now = options.now ? new Date(options.now) : new Date();
  const trigger = options.trigger || "AUTO";
  const force = Boolean(options.force);
  const branchId = options.branchId || null;
  const targetStaffId = options.targetStaffId || null;
  const emailSender = options.emailSender || sendStaffTaskReminderEmail;
  const isEmailConfiguredFn = options.isEmailConfigured || isConfigured;

  const config = await getReminderConfig(prismaClient);
  if (!force && !config.enabled) {
    return {
      skipped: true,
      reason: "DISABLED",
      checkedCount: 0,
      remindedCount: 0,
      emailsSent: 0,
      results: [],
    };
  }

  const activeSlot = force ? "MANUAL" : resolveActiveReminderSlot(now, config);
  if (!activeSlot) {
    return {
      skipped: true,
      reason: "OUTSIDE_SCHEDULE",
      checkedCount: 0,
      remindedCount: 0,
      emailsSent: 0,
      results: [],
    };
  }

  const dateStr = getNptDateString(now);
  const slotKey = force ? `staff-reminder:${dateStr}:MANUAL:${now.getTime()}` : `staff-reminder:${dateStr}:${activeSlot}`;

  const [dailyWork, sharedWorkload] = await Promise.all([
    getStaffDailyWork(
      { id: "system-reminder", role: "SUPER_ADMIN" },
      { date: dateStr, branchId },
      { prismaClient }
    ),
    loadSharedWorkloadData(prismaClient, now),
  ]);

  const candidates = (dailyWork.staff || []).filter((s) => {
    if (targetStaffId && s.id !== targetStaffId) return false;
    return config.targetRoles.includes(s.role);
  });

  // Load recent reminder notifications in the last 36h for slot deduplication
  const lookbackStart = new Date(now.getTime() - 36 * 60 * 60 * 1000);
  const existingNotifs =
    !force && prismaClient.notification?.findMany
      ? await prismaClient.notification.findMany({
          where: { createdAt: { gte: lookbackStart } },
          select: { recipientUserId: true, payload: true },
        })
      : [];

  const alreadySentUsers = new Set();
  for (const n of existingNotifs || []) {
    const p = n && typeof n.payload === "object" && n.payload !== null ? n.payload : {};
    if (p.category === "STAFF_DAILY_REMINDER" && p.reminderSlotKey === slotKey && n.recipientUserId) {
      alreadySentUsers.add(n.recipientUserId);
    }
  }

  const smtpConfigured = Boolean(isEmailConfiguredFn());

  let checkedCount = 0;
  let remindedCount = 0;
  let emailsSent = 0;
  let skippedActiveToday = 0;
  let skippedNoPendingWork = 0;
  let skippedAlreadySent = 0;
  let skippedInvalidEmail = 0;
  let failedEmails = 0;
  const results = [];

  for (const staff of candidates) {
    checkedCount++;

    // Option A: Auto-stop if staff already performed tasks today (unless manually targeted by Admin)
    if (!targetStaffId && (staff.metrics?.totalActions || 0) > 0) {
      skippedActiveToday++;
      continue;
    }

    if (!force && alreadySentUsers.has(staff.id)) {
      skippedAlreadySent++;
      continue;
    }

    const workload = buildStaffPendingWorkload(staff, sharedWorkload);
    if (workload.totalPendingItems <= 0) {
      skippedNoPendingWork++;
      continue;
    }

    const roleLabel = ROLE_LABELS[staff.role] || staff.role;
    const validEmail = isValidEmail(staff.email);
    let emailDeliveryStatus = "SKIPPED_INVALID_EMAIL";
    let emailError = null;

    if (!validEmail) {
      skippedInvalidEmail++;
    } else if (!smtpConfigured) {
      emailDeliveryStatus = "SKIPPED_SMTP_NOT_CONFIGURED";
    } else {
      try {
        const mailRes = await emailSender({
          to: staff.email,
          staffName: staff.name,
          roleLabel,
          slotLabel: activeSlot === "MANUAL" ? "Admin Reminder" : `${activeSlot} NPT`,
          dateStr,
          pendingSummary: workload.pendingSummary,
          highlights: workload.highlights,
          crmUrl: config.crmUrl,
        });
        if (mailRes?.error) {
          emailDeliveryStatus = "FAILED";
          emailError = mailRes.error;
          failedEmails++;
        } else if (mailRes?.skipped) {
          emailDeliveryStatus = `SKIPPED_${String(mailRes.reason || "SUPPRESSED").toUpperCase()}`;
        } else {
          emailDeliveryStatus = "SENT";
          emailsSent++;
        }
      } catch (err) {
        emailDeliveryStatus = "FAILED";
        emailError = err.message || "Email send failed";
        failedEmails++;
      }
    }

    const summaryLine = workload.pendingSummary
      .filter((item) => Number(item.value) > 0)
      .slice(0, 3)
      .map((item) => `${item.label}: ${item.value}`)
      .join(" · ");

    if (prismaClient.notification?.create) {
      await prismaClient.notification.create({
        data: {
          channel: "IN_APP",
          recipientUserId: staff.id,
          subject: `Pending CRM Tasks Reminder (${activeSlot === "MANUAL" ? "Manual" : `${activeSlot} NPT`})`,
          body: summaryLine || `${workload.totalPendingItems} pending item(s) waiting in your dashboard.`,
          status: emailDeliveryStatus === "SENT" ? "SENT" : "QUEUED",
          sentAt: emailDeliveryStatus === "SENT" ? now : null,
          payload: {
            category: "STAFF_DAILY_REMINDER",
            reminderSlotKey: slotKey,
            trigger,
            slotLabel: activeSlot,
            dateStr,
            recipientRole: staff.role,
            recipientEmail: staff.email,
            totalPendingItems: workload.totalPendingItems,
            pendingSummary: workload.pendingSummary,
            emailDeliveryStatus,
            emailError,
            read: false,
          },
        },
      });
    }

    remindedCount++;
    results.push({
      staffId: staff.id,
      staffName: staff.name,
      role: staff.role,
      email: staff.email,
      totalPendingItems: workload.totalPendingItems,
      emailDeliveryStatus,
      emailError,
    });
  }

  return {
    skipped: false,
    dateStr,
    trigger,
    slotLabel: activeSlot,
    smtpConfigured,
    checkedCount,
    remindedCount,
    emailsSent,
    skippedActiveToday,
    skippedNoPendingWork,
    skippedAlreadySent,
    skippedInvalidEmail,
    failedEmails,
    results,
  };
}

/**
 * Returns auto-reminder config, staff email health, today's reminder stats, and recent delivery logs.
 */
async function getStaffReminderOverview(currentUser, options = {}) {
  const prismaClient = options.prismaClient || prisma;
  const now = options.now ? new Date(options.now) : new Date();
  const { scopedBranchId } = resolveMonitoringScope(currentUser, options.branchId || null);

  const [config, staffUsers, recentNotifs] = await Promise.all([
    getReminderConfig(prismaClient),
    prismaClient.user?.findMany
      ? prismaClient.user.findMany({
          where: {
            status: "ACTIVE",
            role: { in: STAFF_ROLES },
            ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            role: true,
            branchId: true,
          },
          orderBy: [{ role: "asc" }, { firstName: "asc" }],
        })
      : Promise.resolve([]),
    prismaClient.notification?.findMany
      ? prismaClient.notification.findMany({
          where: {
            createdAt: { gte: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000) },
          },
          orderBy: { createdAt: "desc" },
          take: 200,
          include: {
            recipient: {
              select: { id: true, firstName: true, lastName: true, email: true, role: true, branchId: true },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const scopedUsers = (staffUsers || []).filter((u) => config.targetRoles.includes(u.role));
  const invalidStaff = scopedUsers
    .filter((u) => !isValidEmail(u.email))
    .map((u) => ({
      id: u.id,
      name: `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email,
      role: u.role,
      email: u.email,
    }));

  const dateStr = getNptDateString(now);
  const recentLogs = [];
  let remindersSentToday = 0;
  let emailsSentToday = 0;
  let skippedInvalidEmailToday = 0;

  for (const n of recentNotifs || []) {
    const p = n && typeof n.payload === "object" && n.payload !== null ? n.payload : {};
    if (p.category !== "STAFF_DAILY_REMINDER") continue;
    if (scopedBranchId && n.recipient?.branchId && n.recipient.branchId !== scopedBranchId) continue;

    if (p.dateStr === dateStr) {
      remindersSentToday++;
      if (p.emailDeliveryStatus === "SENT") emailsSentToday++;
      if (p.emailDeliveryStatus === "SKIPPED_INVALID_EMAIL") skippedInvalidEmailToday++;
    }

    if (recentLogs.length < 50) {
      recentLogs.push({
        id: n.id,
        createdAt: n.createdAt,
        staffId: n.recipientUserId,
        staffName: n.recipient ? `${n.recipient.firstName || ""} ${n.recipient.lastName || ""}`.trim() : "Staff Member",
        role: p.recipientRole || n.recipient?.role || "STAFF",
        email: p.recipientEmail || n.recipient?.email || "",
        dateStr: p.dateStr || dateStr,
        slotLabel: p.slotLabel || "AUTO",
        trigger: p.trigger || "AUTO",
        totalPendingItems: Number(p.totalPendingItems) || 0,
        summaryText: n.body || "",
        emailDeliveryStatus: p.emailDeliveryStatus || "QUEUED",
        emailError: p.emailError || null,
      });
    }
  }

  return {
    config,
    smtpConfigured: isConfigured(),
    activeSlotNow: resolveActiveReminderSlot(now, config),
    nptClock: getNptClock(now),
    staffEmailHealth: {
      total: scopedUsers.length,
      validCount: scopedUsers.length - invalidStaff.length,
      invalidStaff,
    },
    todayStats: {
      remindersSentToday,
      emailsSentToday,
      skippedInvalidEmailToday,
    },
    recentLogs,
  };
}

module.exports = {
  DEFAULT_REMINDER_CONFIG,
  getReminderConfig,
  updateReminderConfig,
  resolveActiveReminderSlot,
  buildStaffPendingWorkload,
  runScheduledStaffReminders,
  getStaffReminderOverview,
};
