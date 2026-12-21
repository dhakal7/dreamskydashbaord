const prisma = require("../prisma");
const AppError = require("../utils/apiError");
const { sendNotificationEmail, isConfigured, isValidEmail } = require("./email.service");

// Nepal Standard Time (UTC+05:45)
const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIVE_MONITOR_INTERVAL_MS = 15 * 60 * 1000;
const AUTO_SYNC_COOLDOWN_MS = 5 * 60 * 1000;

const STAFF_ROLES = Object.freeze([
  "FRONT_DESK",
  "COUNSELOR",
  "TEACHER",
  "BRANCH_ADMIN",
  "REFERRAL_AGENT",
]);

const CONVERTED_STAGES = Object.freeze([
  "ENROLLED",
  "APPLIED",
  "OFFER_RECEIVED",
  "VISA_APPLIED",
  "VISA_APPROVED",
  "DEPARTED",
]);

let overdueMonitorTimer = null;
let lastAutoSyncAt = 0;
let activeSyncPromise = null;

function isValidBranchId(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function formatPersonName(person, fallback = "Staff Member") {
  if (!person || typeof person !== "object") return fallback;
  const full = `${person.firstName || ""} ${person.lastName || ""}`.trim();
  return full || person.email || fallback;
}

function getNptDateString(date = new Date()) {
  const npt = new Date(new Date(date).getTime() + NPT_OFFSET_MS);
  const y = npt.getUTCFullYear();
  const m = String(npt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(npt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getNptDayBounds(dateStr) {
  const targetStr = typeof dateStr === "string" && dateStr.trim() ? dateStr.trim() : getNptDateString(new Date());
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetStr);
  if (!match) {
    throw AppError.badRequest("Invalid date format. Expected YYYY-MM-DD.", "VALIDATION_ERROR");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(probe.getTime()) ||
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw AppError.badRequest("Invalid calendar date.", "VALIDATION_ERROR");
  }
  const startUtc = new Date(Date.UTC(year, month - 1, day) - NPT_OFFSET_MS);
  const endUtc = new Date(startUtc.getTime() + DAY_MS);
  return { dateStr: targetStr, startUtc, endUtc };
}

function getRangeBounds(range = "30d", now = new Date()) {
  const key = String(range || "30d").trim().toLowerCase();
  const toDate = new Date(now);
  if (key === "7d") {
    return { range: "7d", fromDate: new Date(toDate.getTime() - 7 * DAY_MS), toDate };
  }
  if (key === "30d") {
    return { range: "30d", fromDate: new Date(toDate.getTime() - 30 * DAY_MS), toDate };
  }
  if (key === "90d") {
    return { range: "90d", fromDate: new Date(toDate.getTime() - 90 * DAY_MS), toDate };
  }
  if (key === "all") {
    return { range: "all", fromDate: new Date(0), toDate };
  }
  throw AppError.badRequest("Invalid range. Must be 7d, 30d, 90d, or all.", "VALIDATION_ERROR");
}

function buildStudentBranchWhere(branchId) {
  return {
    OR: [
      { assignedCounselor: { branchId } },
      { assignedCounselorId: null, academicBackground: { path: ["branchId"], equals: branchId } },
    ],
  };
}

function resolveMonitoringScope(currentUser, requestedBranchId = null) {
  if (!currentUser) {
    throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
  }
  if (currentUser.role !== "SUPER_ADMIN" && currentUser.role !== "BRANCH_ADMIN") {
    throw AppError.forbidden("Only administrators can view staff monitoring.", "FORBIDDEN");
  }
  if (currentUser.role === "BRANCH_ADMIN") {
    if (!isValidBranchId(currentUser.branchId)) {
      throw AppError.forbidden("Branch Admin lacks assigned branch context.", "NO_BRANCH_CONTEXT");
    }
    return { scopedBranchId: currentUser.branchId.trim() };
  }
  if (isValidBranchId(requestedBranchId) && requestedBranchId.trim().toUpperCase() !== "ALL") {
    return { scopedBranchId: requestedBranchId.trim() };
  }
  return { scopedBranchId: null };
}

function resolveStudentBranchId(student) {
  if (!student || typeof student !== "object") return null;
  const counselorBranch = student.assignedCounselor?.branchId;
  if (isValidBranchId(counselorBranch)) return counselorBranch.trim();
  const bg = student.academicBackground;
  if (bg && typeof bg === "object" && isValidBranchId(bg.branchId)) {
    return bg.branchId.trim();
  }
  return null;
}

function parseRoleFilter(roleParam) {
  if (!roleParam || String(roleParam).trim().toUpperCase() === "ALL") {
    return null;
  }
  const normalized = String(roleParam).trim().toUpperCase();
  if (!STAFF_ROLES.includes(normalized)) {
    throw AppError.badRequest(`Invalid staff role filter '${roleParam}'.`, "VALIDATION_ERROR");
  }
  return normalized;
}

function buildAlertSubject(task) {
  switch (task.type) {
    case "OVERDUE_FOLLOW_UP":
      return `Missed Follow-up — ${task.studentName} (${task.responsibleEmployee})`;
    case "UNPROCESSED_NEW_LEAD":
      return `Unprocessed Lead — ${task.studentName} (${task.hoursOverdue}h overdue)`;
    case "INACTIVE_ASSIGNED_LEAD":
      return `Inactive Assigned Lead — ${task.studentName} (${task.responsibleEmployee})`;
    case "MISSED_APPOINTMENT":
      return `Missed Appointment — ${task.studentName} (${task.responsibleEmployee})`;
    case "MISSED_CLASS_ATTENDANCE":
      return `Missed Attendance — ${task.studentName} (${task.responsibleEmployee})`;
    default:
      return `Overdue Staff Task — ${task.studentName}`;
  }
}

/**
 * Checks if the latest scheduled follow-up on a student is currently overdue and unresolved.
 */
function findOverdueFollowUpLog(communicationLogs = [], now = new Date()) {
  if (!Array.isArray(communicationLogs) || communicationLogs.length === 0) return null;
  const latestLog = communicationLogs[0];
  const latestFollowUp = communicationLogs.find((l) => l && l.nextFollowUpAt);
  if (!latestFollowUp) return null;

  const followUpDue = new Date(latestFollowUp.nextFollowUpAt);
  if (Number.isNaN(followUpDue.getTime()) || followUpDue >= now) {
    return null;
  }

  // If a newer log without a past follow-up was recorded AFTER the missed follow-up time, treat it as resolved
  if (
    latestLog &&
    latestLog.id !== latestFollowUp.id &&
    new Date(latestLog.createdAt) > followUpDue
  ) {
    return null;
  }

  return latestFollowUp;
}

/**
 * Comprehensive Overdue Task Detection Engine + CRM Lead Stage Counts.
 * Covers Leads/Prospects, Active/Enrolled Students, Appointments, and Class Attendance.
 */
async function getAdminMonitoringData(currentUser, options = {}) {
  const prismaClient = options.prismaClient || prisma;
  const now = options.now ? new Date(options.now) : new Date();
  const { scopedBranchId } = resolveMonitoringScope(currentUser, options.branchId || null);

  const studentBranchFilter = scopedBranchId ? buildStudentBranchWhere(scopedBranchId) : {};
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const fortyEightHoursAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);

  // 1. Fetch active leads & prospects for stage counts and lead overdue checks
  const leads = await prismaClient.student.findMany({
    where: {
      ...studentBranchFilter,
      isActive: true,
      currentStage: { in: ["LEAD", "PROSPECT"] },
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      currentStage: true,
      assignedCounselorId: true,
      assignedCounselor: { select: { id: true, firstName: true, lastName: true, email: true, branchId: true } },
      academicBackground: true,
      createdAt: true,
      updatedAt: true,
      communicationLogs: {
        select: {
          id: true,
          createdAt: true,
          nextFollowUpAt: true,
          authorId: true,
          author: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      },
      appointments: {
        where: { status: "SCHEDULED" },
        select: {
          id: true,
          datetime: true,
          counselorId: true,
          type: true,
          notes: true,
          counselor: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { datetime: "asc" },
      },
    },
  });

  // 2. Parallel queries: trashed count, active non-lead students with overdue follow-ups, missed non-lead appointments, active classes
  const nonLeadFollowUpPromise =
    typeof prismaClient.student?.findMany === "function"
      ? prismaClient.student.findMany({
        where: {
          ...studentBranchFilter,
          isActive: true,
          currentStage: { notIn: ["LEAD", "PROSPECT"] },
          communicationLogs: {
            some: { nextFollowUpAt: { lt: now } },
          },
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          currentStage: true,
          assignedCounselorId: true,
          assignedCounselor: { select: { id: true, firstName: true, lastName: true, email: true, branchId: true } },
          academicBackground: true,
          communicationLogs: {
            select: {
              id: true,
              createdAt: true,
              nextFollowUpAt: true,
              authorId: true,
              author: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
            orderBy: { createdAt: "desc" },
            take: 5,
          },
        },
      })
      : Promise.resolve([]);

  const nonLeadAppointmentsPromise =
    typeof prismaClient.appointment?.findMany === "function"
      ? prismaClient.appointment.findMany({
        where: {
          status: "SCHEDULED",
          datetime: { lt: now },
          student: {
            isActive: true,
            currentStage: { notIn: ["LEAD", "PROSPECT"] },
            ...studentBranchFilter,
          },
        },
        select: {
          id: true,
          datetime: true,
          counselorId: true,
          type: true,
          counselor: { select: { id: true, firstName: true, lastName: true, email: true } },
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              currentStage: true,
              assignedCounselorId: true,
              assignedCounselor: { select: { id: true, firstName: true, lastName: true, email: true, branchId: true } },
              academicBackground: true,
            },
          },
        },
      })
      : Promise.resolve([]);

  const activeClassesPromise =
    typeof prismaClient.class?.findMany === "function"
      ? prismaClient.class.findMany({
        where: {
          isActive: true,
          ...(scopedBranchId
            ? {
              OR: [
                { branchId: scopedBranchId },
                { teacher: { branchId: scopedBranchId } },
              ],
            }
            : {}),
        },
        select: {
          id: true,
          name: true,
          subject: true,
          branchId: true,
          teacherId: true,
          createdAt: true,
          teacher: { select: { id: true, firstName: true, lastName: true, email: true, branchId: true } },
          enrollments: { select: { id: true }, take: 1 },
          attendanceRecords: {
            select: { date: true },
            orderBy: { date: "desc" },
            take: 1,
          },
        },
      })
      : Promise.resolve([]);

  const [trashCount, nonLeadStudentsWithFollowUps, nonLeadMissedAppts, activeClasses] = await Promise.all([
    prismaClient.student.count({
      where: {
        ...studentBranchFilter,
        isActive: false,
      },
    }),
    nonLeadFollowUpPromise,
    nonLeadAppointmentsPromise,
    activeClassesPromise,
  ]);

  let newLeadsCount = 0;
  let frontDeskFollowUpsCount = 0;
  let assignedLeadsCount = 0;
  let counselorFollowUpsCount = 0;
  let notContractedCount = 0;
  let interestedCount = 0;
  let upcomingAppointmentsCount = 0;
  let overdueFollowUpsCount = 0;
  let missedAttendanceCount = 0;

  const overdueTasks = [];
  const seenTaskIds = new Set();

  function pushOverdueTask(task) {
    if (!task || !task.id || seenTaskIds.has(task.id)) return;
    seenTaskIds.add(task.id);
    overdueTasks.push(task);
  }

  for (const lead of leads) {
    const bg = lead.academicBackground && typeof lead.academicBackground === "object" ? lead.academicBackground : {};
    const leadStage = String(bg.leadStage || (lead.assignedCounselorId ? "ASSIGNED" : "NEW")).toUpperCase();
    const studentName = `${lead.firstName || ""} ${lead.lastName || ""}`.trim();
    const branchId = resolveStudentBranchId(lead);

    if (leadStage === "NEW") newLeadsCount++;
    else if (leadStage === "FOLLOW_UP") {
      if (lead.assignedCounselorId) counselorFollowUpsCount++;
      else frontDeskFollowUpsCount++;
    } else if (leadStage === "ASSIGNED" || leadStage === "COUNSELLING") assignedLeadsCount++;
    else if (leadStage === "NOT_CONTRACTED") notContractedCount++;
    else if (leadStage === "INTERESTED") interestedCount++;

    for (const appt of lead.appointments || []) {
      if (new Date(appt.datetime) > now) upcomingAppointmentsCount++;
    }

    // Overdue Follow-ups on Leads
    const overdueLog = findOverdueFollowUpLog(lead.communicationLogs, now);
    if (overdueLog) {
      overdueFollowUpsCount++;
      const hoursOverdue = Math.max(
        1,
        Math.round((now.getTime() - new Date(overdueLog.nextFollowUpAt).getTime()) / (1000 * 60 * 60))
      );
      const responsibleUser = lead.assignedCounselor || overdueLog.author || null;
      pushOverdueTask({
        id: `overdue-followup-${lead.id}`,
        type: "OVERDUE_FOLLOW_UP",
        studentId: lead.id,
        studentName,
        isLead: true,
        branchId,
        responsibleEmployee: responsibleUser ? formatPersonName(responsibleUser) : "Front Desk",
        responsibleEmployeeId: lead.assignedCounselorId || overdueLog.authorId || null,
        scheduledAt: overdueLog.nextFollowUpAt,
        hoursOverdue,
        description: `Lead follow-up scheduled for ${new Date(overdueLog.nextFollowUpAt).toLocaleDateString()} was missed (${hoursOverdue}h overdue).`,
      });
    }

    // Unprocessed New Leads: > 24h with 0 communication logs
    if (leadStage === "NEW" && new Date(lead.createdAt) < twentyFourHoursAgo && (lead.communicationLogs || []).length === 0) {
      const hoursOverdue = Math.max(
        1,
        Math.round((now.getTime() - new Date(lead.createdAt).getTime()) / (1000 * 60 * 60))
      );
      pushOverdueTask({
        id: `unprocessed-lead-${lead.id}`,
        type: "UNPROCESSED_NEW_LEAD",
        studentId: lead.id,
        studentName,
        isLead: true,
        branchId,
        responsibleEmployee: lead.assignedCounselor ? formatPersonName(lead.assignedCounselor) : "Front Desk",
        responsibleEmployeeId: lead.assignedCounselorId || null,
        scheduledAt: lead.createdAt,
        hoursOverdue,
        description: `New lead created ${hoursOverdue}h ago with no contact logged.`,
      });
    }

    // Assigned Leads inactive > 48h
    if ((leadStage === "ASSIGNED" || leadStage === "COUNSELLING") && lead.assignedCounselorId) {
      const assignmentTime = bg.assignedAt ? new Date(bg.assignedAt) : new Date(lead.updatedAt);
      const lastActivityTime = lead.communicationLogs?.[0] ? new Date(lead.communicationLogs[0].createdAt) : assignmentTime;
      if (lastActivityTime < fortyEightHoursAgo) {
        const hoursOverdue = Math.max(
          1,
          Math.round((now.getTime() - lastActivityTime.getTime()) / (1000 * 60 * 60))
        );
        pushOverdueTask({
          id: `inactive-assigned-${lead.id}`,
          type: "INACTIVE_ASSIGNED_LEAD",
          studentId: lead.id,
          studentName,
          isLead: true,
          branchId,
          responsibleEmployee: lead.assignedCounselor ? formatPersonName(lead.assignedCounselor, "Counselor") : "Counselor",
          responsibleEmployeeId: lead.assignedCounselorId,
          scheduledAt: lastActivityTime,
          hoursOverdue,
          description: `Assigned lead has no activity logged for ${hoursOverdue}h.`,
        });
      }
    }

    // Missed appointments on Leads
    for (const appt of lead.appointments || []) {
      if (new Date(appt.datetime) < now) {
        const hoursOverdue = Math.max(
          1,
          Math.round((now.getTime() - new Date(appt.datetime).getTime()) / (1000 * 60 * 60))
        );
        const responsibleUser = appt.counselor || lead.assignedCounselor || null;
        pushOverdueTask({
          id: `missed-appt-${appt.id}`,
          type: "MISSED_APPOINTMENT",
          studentId: lead.id,
          studentName,
          isLead: true,
          branchId,
          responsibleEmployee: responsibleUser ? formatPersonName(responsibleUser, "Counselor") : "Front Desk",
          responsibleEmployeeId: appt.counselorId || lead.assignedCounselorId || null,
          scheduledAt: appt.datetime,
          hoursOverdue,
          description: `Scheduled appointment (${appt.type}) on ${new Date(appt.datetime).toLocaleDateString()} was not marked completed or cancelled.`,
        });
      }
    }
  }

  // Overdue Follow-ups on Enrolled / Processing Students
  for (const student of nonLeadStudentsWithFollowUps || []) {
    const overdueLog = findOverdueFollowUpLog(student.communicationLogs, now);
    if (!overdueLog) continue;
    overdueFollowUpsCount++;
    const hoursOverdue = Math.max(
      1,
      Math.round((now.getTime() - new Date(overdueLog.nextFollowUpAt).getTime()) / (1000 * 60 * 60))
    );
    const responsibleUser = student.assignedCounselor || overdueLog.author || null;
    pushOverdueTask({
      id: `overdue-followup-${student.id}`,
      type: "OVERDUE_FOLLOW_UP",
      studentId: student.id,
      studentName: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
      isLead: false,
      branchId: resolveStudentBranchId(student),
      responsibleEmployee: responsibleUser ? formatPersonName(responsibleUser, "Counselor") : "Front Desk",
      responsibleEmployeeId: student.assignedCounselorId || overdueLog.authorId || null,
      scheduledAt: overdueLog.nextFollowUpAt,
      hoursOverdue,
      description: `Student (${student.currentStage}) follow-up scheduled for ${new Date(overdueLog.nextFollowUpAt).toLocaleDateString()} was missed (${hoursOverdue}h overdue).`,
    });
  }

  // Missed Appointments on Enrolled / Processing Students
  for (const appt of nonLeadMissedAppts || []) {
    if (!appt.student) continue;
    const hoursOverdue = Math.max(
      1,
      Math.round((now.getTime() - new Date(appt.datetime).getTime()) / (1000 * 60 * 60))
    );
    const responsibleUser = appt.counselor || appt.student.assignedCounselor || null;
    pushOverdueTask({
      id: `missed-appt-${appt.id}`,
      type: "MISSED_APPOINTMENT",
      studentId: appt.student.id,
      studentName: `${appt.student.firstName || ""} ${appt.student.lastName || ""}`.trim(),
      isLead: false,
      branchId: resolveStudentBranchId(appt.student),
      responsibleEmployee: responsibleUser ? formatPersonName(responsibleUser, "Counselor") : "Front Desk",
      responsibleEmployeeId: appt.counselorId || appt.student.assignedCounselorId || null,
      scheduledAt: appt.datetime,
      hoursOverdue,
      description: `Student appointment (${appt.type}) on ${new Date(appt.datetime).toLocaleDateString()} was not marked completed or cancelled.`,
    });
  }

  // Missed Class Attendance (active classes with enrolled students and no attendance for >48h, or created >24h with 0 attendance)
  for (const cls of activeClasses || []) {
    if (!cls.enrollments || cls.enrollments.length === 0) continue;
    const latestAtt = cls.attendanceRecords?.[0];
    const teacherName = cls.teacher ? formatPersonName(cls.teacher, "Teacher") : "Teacher";
    const classBranchId = cls.branchId || cls.teacher?.branchId || null;

    if (latestAtt && latestAtt.date) {
      const lastMarked = new Date(latestAtt.date);
      if (lastMarked < fortyEightHoursAgo) {
        missedAttendanceCount++;
        const hoursOverdue = Math.max(1, Math.round((now.getTime() - lastMarked.getTime()) / (1000 * 60 * 60)));
        pushOverdueTask({
          id: `missed-attendance-${cls.id}`,
          type: "MISSED_CLASS_ATTENDANCE",
          studentId: "",
          classId: cls.id,
          studentName: cls.name,
          isLead: false,
          branchId: classBranchId,
          responsibleEmployee: teacherName,
          responsibleEmployeeId: cls.teacherId || null,
          scheduledAt: latestAtt.date,
          hoursOverdue,
          description: `Class "${cls.name}" attendance has not been marked for ${hoursOverdue}h.`,
        });
      }
    } else if (cls.createdAt && new Date(cls.createdAt) < twentyFourHoursAgo) {
      missedAttendanceCount++;
      const hoursOverdue = Math.max(1, Math.round((now.getTime() - new Date(cls.createdAt).getTime()) / (1000 * 60 * 60)));
      pushOverdueTask({
        id: `missed-attendance-${cls.id}`,
        type: "MISSED_CLASS_ATTENDANCE",
        studentId: "",
        classId: cls.id,
        studentName: cls.name,
        isLead: false,
        branchId: classBranchId,
        responsibleEmployee: teacherName,
        responsibleEmployeeId: cls.teacherId || null,
        scheduledAt: cls.createdAt,
        hoursOverdue,
        description: `Class "${cls.name}" has enrolled students but no attendance recorded yet (${hoursOverdue}h since creation).`,
      });
    }
  }

  overdueTasks.sort((a, b) => b.hoursOverdue - a.hoursOverdue);

  return {
    counts: {
      totalActiveLeads: leads.length,
      newLeads: newLeadsCount,
      frontDeskFollowUps: frontDeskFollowUpsCount,
      assignedLeads: assignedLeadsCount,
      counselorFollowUps: counselorFollowUpsCount,
      notContracted: notContractedCount,
      interestedLeads: interestedCount,
      trash: trashCount,
      upcomingAppointments: upcomingAppointmentsCount,
      overdueFollowUps: overdueFollowUpsCount,
    },
    missedAttendanceCount,
    overdueTasks,
    totalOverdueTasks: overdueTasks.length,
  };
}

/**
 * Escalates detected overdue staff tasks to SUPER_ADMIN & BRANCH_ADMIN as IN_APP notifications
 * with daily deduplication + optional single daily digest email.
 */
async function syncOverdueAlertsToAdmins(options = {}) {
  const prismaClient = options.prismaClient || prisma;
  const now = options.now ? new Date(options.now) : new Date();
  const emailSender = options.emailSender || sendNotificationEmail;
  const isEmailConfiguredFn = options.isEmailConfigured || isConfigured;
  const todayKey = getNptDateString(now);
  const lookbackStart = new Date(now.getTime() - 36 * 60 * 60 * 1000);
  const maxPerScan = typeof options.maxPerScan === "number" ? options.maxPerScan : 50;

  const monitoring = await getAdminMonitoringData(
    { id: "system-monitor", role: "SUPER_ADMIN" },
    { branchId: options.branchId || null, now, prismaClient }
  );

  if (!prismaClient.user?.findMany || !prismaClient.notification?.findMany || !prismaClient.notification?.create) {
    return {
      alertsCreated: 0,
      totalOverdueTasks: monitoring.overdueTasks.length,
      emailsSent: 0,
      scannedAt: now.toISOString(),
    };
  }

  const adminUsers = await prismaClient.user.findMany({
    where: {
      status: "ACTIVE",
      role: { in: ["SUPER_ADMIN", "BRANCH_ADMIN"] },
      ...(options.branchId
        ? {
          OR: [
            { role: "SUPER_ADMIN" },
            { role: "BRANCH_ADMIN", branchId: options.branchId },
          ],
        }
        : {}),
    },
    select: { id: true, email: true, firstName: true, lastName: true, role: true, branchId: true },
  });

  let alertsCreated = 0;
  let emailsSent = 0;

  for (const admin of adminUsers || []) {
    let relevantTasks = monitoring.overdueTasks;
    if (admin.role === "BRANCH_ADMIN") {
      if (!isValidBranchId(admin.branchId)) continue;
      const adminBranch = admin.branchId.trim();
      relevantTasks = monitoring.overdueTasks.filter((t) => t.branchId === adminBranch);
    }

    if (relevantTasks.length === 0) continue;

    const existingNotifications = await prismaClient.notification.findMany({
      where: {
        recipientUserId: admin.id,
        createdAt: { gte: lookbackStart },
      },
      select: { id: true, payload: true },
    });

    const existingKeys = new Set();
    let digestSentToday = false;
    const digestKey = `overdue-digest:${todayKey}`;

    for (const n of existingNotifications || []) {
      const p = n && typeof n.payload === "object" && n.payload !== null ? n.payload : {};
      if (p.escalationKey) existingKeys.add(p.escalationKey);
      if (p.digestKey === digestKey) digestSentToday = true;
    }

    const pendingToCreate = [];
    for (const task of relevantTasks.slice(0, maxPerScan)) {
      const escalationKey = `overdue:${task.id}:${todayKey}`;
      if (existingKeys.has(escalationKey)) continue;
      existingKeys.add(escalationKey);
      pendingToCreate.push({ task, escalationKey });
    }

    if (pendingToCreate.length === 0) continue;

    const shouldSendDigest = !digestSentToday && Boolean(admin.email) && Boolean(isEmailConfiguredFn());
    let digestTagged = false;

    for (const { task, escalationKey } of pendingToCreate) {
      const payload = {
        category: "STAFF_OVERDUE_ALERT",
        escalationKey,
        taskId: task.id,
        taskType: task.type,
        studentId: task.studentId || null,
        classId: task.classId || null,
        studentName: task.studentName,
        responsibleEmployee: task.responsibleEmployee,
        responsibleEmployeeId: task.responsibleEmployeeId || null,
        hoursOverdue: task.hoursOverdue,
        read: false,
      };
      if (shouldSendDigest && !digestTagged) {
        payload.digestKey = digestKey;
        digestTagged = true;
      }

      try {
        await prismaClient.notification.create({
          data: {
            channel: "IN_APP",
            recipientUserId: admin.id,
            subject: buildAlertSubject(task),
            body: `${task.responsibleEmployee}: ${task.description}`,
            status: "QUEUED",
            payload,
          },
        });
        alertsCreated++;
      } catch (err) {
        console.error("[Staff Monitoring] Failed to create alert notification:", err.message);
      }
    }

    if (shouldSendDigest && digestTagged) {
      const topLines = relevantTasks
        .slice(0, 15)
        .map((t, idx) => `${idx + 1}. [${t.responsibleEmployee}] ${t.studentName} — ${t.description}`)
        .join("\n");
      const moreCount = relevantTasks.length > 15 ? `\n...and ${relevantTasks.length - 15} more overdue items.` : "";
      const adminName = formatPersonName(admin, "Admin");
      Promise.resolve(
        emailSender({
          to: admin.email,
          subject: `DreamSky CRM Alert: ${relevantTasks.length} Overdue Staff Task${relevantTasks.length === 1 ? "" : "s"} (${todayKey})`,
          body: `Hello ${adminName},\n\nThe following staff follow-ups or tasks are currently overdue:\n\n${topLines}${moreCount}\n\nOpen Staff Monitoring in your DreamSky CRM dashboard to review details.\n`,
        })
      ).catch(() => { });
      emailsSent++;
    }
  }

  return {
    alertsCreated,
    totalOverdueTasks: monitoring.overdueTasks.length,
    emailsSent,
    scannedAt: now.toISOString(),
  };
}

/**
 * Best-effort throttled sync (cooldown 5 minutes) triggered on admin dashboard checks.
 */
function maybeTriggerOverdueAlertSync() {
  if (process.env.NODE_ENV === "test" || process.env.DISABLE_OVERDUE_ESCALATION === "true") return;
  const nowMs = Date.now();
  if (activeSyncPromise || nowMs - lastAutoSyncAt < AUTO_SYNC_COOLDOWN_MS) return;

  lastAutoSyncAt = nowMs;
  activeSyncPromise = syncOverdueAlertsToAdmins()
    .then(async () => {
      try {
        const { runScheduledStaffReminders } = require("./staff-reminder.service");
        await runScheduledStaffReminders({ trigger: "AUTO" });
      } catch (remErr) {
        console.error("[Staff Monitoring] Scheduled staff reminder error:", remErr.message);
      }
    })
    .catch((err) => {
      console.error("[Staff Monitoring] Background alert sync error:", err.message);
    })
    .finally(() => {
      activeSyncPromise = null;
    });
}

function startOverdueAlertMonitor() {
  if (overdueMonitorTimer || process.env.NODE_ENV === "test" || process.env.DISABLE_OVERDUE_ESCALATION === "true") {
    return;
  }
  // Initial delayed run 20s after boot, then every 15 minutes
  const initialTimer = setTimeout(() => {
    maybeTriggerOverdueAlertSync();
  }, 20_000);
  if (typeof initialTimer.unref === "function") initialTimer.unref();

  overdueMonitorTimer = setInterval(() => {
    maybeTriggerOverdueAlertSync();
  }, ACTIVE_MONITOR_INTERVAL_MS);
  if (typeof overdueMonitorTimer.unref === "function") overdueMonitorTimer.unref();
}

function stopOverdueAlertMonitor() {
  if (overdueMonitorTimer) {
    clearInterval(overdueMonitorTimer);
    overdueMonitorTimer = null;
  }
}

/**
 * Daily Work Tracker for all active staff members on a given NPT calendar date.
 */
async function getStaffDailyWork(currentUser, query = {}, options = {}) {
  const prismaClient = options.prismaClient || prisma;
  const { scopedBranchId } = resolveMonitoringScope(currentUser, query.branchId || null);
  const roleFilter = parseRoleFilter(query.role);
  const { dateStr, startUtc, endUtc } = getNptDayBounds(query.date);

  const staffWhere = {
    status: "ACTIVE",
    role: roleFilter ? roleFilter : { in: STAFF_ROLES },
    ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
  };

  const staffUsers = await prismaClient.user.findMany({
    where: staffWhere,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      branchId: true,
      lastLoginAt: true,
      branch: { select: { id: true, name: true } },
    },
    orderBy: [{ role: "asc" }, { firstName: "asc" }],
  });

  const staffIds = staffUsers.map((u) => u.id);
  if (staffIds.length === 0) {
    return {
      date: dateStr,
      summary: {
        totalStaff: 0,
        activeToday: 0,
        noActivityToday: 0,
        needsAttention: 0,
        totalActionsToday: 0,
        totalFollowUpsToday: 0,
        totalLeadsCreatedToday: 0,
        totalFeesCollectedToday: 0,
        totalOverdueTasks: 0,
      },
      staff: [],
    };
  }

  const [
    commLogs,
    stageHistories,
    appointments,
    documents,
    attendanceRecords,
    classContents,
    auditLogs,
    teacherClasses,
    monitoringData,
  ] = await Promise.all([
    prismaClient.communicationLog?.findMany
      ? prismaClient.communicationLog.findMany({
        where: { authorId: { in: staffIds }, createdAt: { gte: startUtc, lt: endUtc } },
        select: {
          id: true,
          authorId: true,
          channel: true,
          content: true,
          createdAt: true,
          student: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: "desc" },
      })
      : Promise.resolve([]),
    prismaClient.pipelineStageHistory?.findMany
      ? prismaClient.pipelineStageHistory.findMany({
        where: { changedById: { in: staffIds }, changedAt: { gte: startUtc, lt: endUtc } },
        select: {
          id: true,
          changedById: true,
          stage: true,
          changedAt: true,
          reasonCode: true,
          student: { select: { id: true, firstName: true, lastName: true, createdAt: true } },
        },
        orderBy: { changedAt: "desc" },
      })
      : Promise.resolve([]),
    prismaClient.appointment?.findMany
      ? prismaClient.appointment.findMany({
        where: {
          counselorId: { in: staffIds },
          OR: [
            { updatedAt: { gte: startUtc, lt: endUtc } },
            { createdAt: { gte: startUtc, lt: endUtc } },
          ],
        },
        select: {
          id: true,
          counselorId: true,
          status: true,
          type: true,
          datetime: true,
          createdAt: true,
          updatedAt: true,
          student: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { updatedAt: "desc" },
      })
      : Promise.resolve([]),
    prismaClient.document?.findMany
      ? prismaClient.document.findMany({
        where: {
          OR: [
            { uploadedById: { in: staffIds }, createdAt: { gte: startUtc, lt: endUtc } },
            { verifiedById: { in: staffIds }, updatedAt: { gte: startUtc, lt: endUtc } },
            { reviewedById: { in: staffIds }, reviewedAt: { gte: startUtc, lt: endUtc } },
          ],
        },
        select: {
          id: true,
          type: true,
          status: true,
          uploadedById: true,
          verifiedById: true,
          reviewedById: true,
          createdAt: true,
          updatedAt: true,
          reviewedAt: true,
          student: { select: { id: true, firstName: true, lastName: true } },
        },
      })
      : Promise.resolve([]),
    prismaClient.attendanceRecord?.findMany
      ? prismaClient.attendanceRecord.findMany({
        where: { markedById: { in: staffIds }, createdAt: { gte: startUtc, lt: endUtc } },
        select: {
          id: true,
          classId: true,
          markedById: true,
          createdAt: true,
          class: { select: { id: true, name: true } },
        },
      })
      : Promise.resolve([]),
    prismaClient.classContent?.findMany
      ? prismaClient.classContent.findMany({
        where: { createdById: { in: staffIds }, createdAt: { gte: startUtc, lt: endUtc } },
        select: {
          id: true,
          classId: true,
          title: true,
          type: true,
          createdById: true,
          createdAt: true,
          class: { select: { id: true, name: true } },
        },
      })
      : Promise.resolve([]),
    prismaClient.auditLog?.findMany
      ? prismaClient.auditLog.findMany({
        where: { actorId: { in: staffIds }, timestamp: { gte: startUtc, lt: endUtc } },
        select: {
          id: true,
          actorId: true,
          entity: true,
          entityId: true,
          field: true,
          oldValue: true,
          newValue: true,
          timestamp: true,
        },
        orderBy: { timestamp: "desc" },
      })
      : Promise.resolve([]),
    prismaClient.class?.findMany
      ? prismaClient.class.findMany({
        where: { teacherId: { in: staffIds }, isActive: true },
        select: { id: true, teacherId: true },
      })
      : Promise.resolve([]),
    getAdminMonitoringData(currentUser, { branchId: scopedBranchId, prismaClient }),
  ]);

  // Initialize per-staff buckets
  const byStaff = new Map();
  for (const user of staffUsers) {
    byStaff.set(user.id, {
      id: user.id,
      name: formatPersonName(user),
      email: user.email,
      role: user.role,
      branchId: user.branchId || null,
      branchName: user.branch?.name || null,
      lastLoginAt: user.lastLoginAt || null,
      metrics: {
        leadsCreated: 0,
        leadsAssigned: 0,
        profileUpdates: 0,
        followUpsLogged: 0,
        stageUpdates: 0,
        appointmentsCompleted: 0,
        appointmentsScheduled: 0,
        documentsProcessed: 0,
        paymentsRecorded: 0,
        feesCollectedAmount: 0,
        attendanceRecordsMarked: 0,
        classesMarkedToday: 0,
        activeClassesCount: 0,
        classContentCreated: 0,
        enrollmentsCreated: 0,
        otherActions: 0,
        totalActions: 0,
      },
      _classesMarkedSet: new Set(),
      _createdStudentIds: new Set(),
      _assignedStudentIds: new Set(),
      _apptActionKeys: new Set(),
      _processedDocKeys: new Set(),
      onlineToday: Boolean(user.lastLoginAt && new Date(user.lastLoginAt) >= startUtc && new Date(user.lastLoginAt) < endUtc),
      hasValidEmail: isValidEmail(user.email),
      overdueCount: 0,
      teamOverdueCount: 0,
      status: "NO_ACTIVITY",
      lastActivityAt: null,
      recentActions: [],
    });
  }

  function pushAction(bucket, item) {
    if (!bucket) return;
    const ts = item.timestamp ? new Date(item.timestamp) : null;
    if (ts && !Number.isNaN(ts.getTime())) {
      if (!bucket.lastActivityAt || ts > new Date(bucket.lastActivityAt)) {
        bucket.lastActivityAt = ts.toISOString();
      }
    }
    bucket.recentActions.push({
      type: item.type,
      description: item.description,
      timestamp: ts ? ts.toISOString() : new Date().toISOString(),
      ...(item.studentId ? { studentId: item.studentId } : {}),
      ...(item.classId ? { classId: item.classId } : {}),
    });
  }

  for (const cls of teacherClasses || []) {
    const bucket = byStaff.get(cls.teacherId);
    if (bucket) bucket.metrics.activeClassesCount++;
  }

  for (const log of commLogs || []) {
    const bucket = byStaff.get(log.authorId);
    if (!bucket) continue;
    bucket.metrics.followUpsLogged++;
    const sName = log.student ? formatPersonName(log.student, "Student") : "Student";
    pushAction(bucket, {
      type: "FOLLOW_UP",
      description: `Logged ${log.channel} follow-up for ${sName}`,
      timestamp: log.createdAt,
      studentId: log.student?.id,
    });
  }

  // Detect student creations & stage transitions cleanly without double-counting auditLog + stageHistory
  for (const h of stageHistories || []) {
    const bucket = byStaff.get(h.changedById);
    if (!bucket) continue;
    const sName = h.student ? formatPersonName(h.student, "Student") : "Student";
    const isInitialCreate =
      h.student?.createdAt &&
      Math.abs(new Date(h.changedAt).getTime() - new Date(h.student.createdAt).getTime()) < 5000;

    if (isInitialCreate && (h.stage === "LEAD" || h.stage === "PROSPECT")) {
      if (!bucket._createdStudentIds.has(h.student.id)) {
        bucket._createdStudentIds.add(h.student.id);
        bucket.metrics.leadsCreated++;
        pushAction(bucket, {
          type: "LEAD_CREATED",
          description: `Added lead ${sName} (${h.stage})`,
          timestamp: h.changedAt,
          studentId: h.student.id,
        });
      }
    } else if (h.reasonCode === "ASSIGNED" && h.student?.id) {
      if (!bucket._assignedStudentIds.has(h.student.id)) {
        bucket._assignedStudentIds.add(h.student.id);
        bucket.metrics.leadsAssigned++;
        pushAction(bucket, {
          type: "LEAD_ASSIGNED",
          description: `Assigned lead ${sName} to counselor`,
          timestamp: h.changedAt,
          studentId: h.student.id,
        });
      }
    } else {
      bucket.metrics.stageUpdates++;
      pushAction(bucket, {
        type: "STAGE_UPDATE",
        description: `Updated ${sName} stage to ${h.stage}`,
        timestamp: h.changedAt,
        studentId: h.student?.id,
      });
    }
  }

  for (const appt of appointments || []) {
    const bucket = byStaff.get(appt.counselorId);
    if (!bucket) continue;
    const sName = appt.student ? formatPersonName(appt.student, "Student") : "Student";
    if (appt.status === "COMPLETED") {
      bucket._apptActionKeys.add(appt.id);
      bucket.metrics.appointmentsCompleted++;
      pushAction(bucket, {
        type: "APPOINTMENT_COMPLETED",
        description: `Completed ${appt.type} appointment with ${sName}`,
        timestamp: appt.updatedAt,
        studentId: appt.student?.id,
      });
    } else if (new Date(appt.createdAt) >= startUtc && new Date(appt.createdAt) < endUtc) {
      bucket._apptActionKeys.add(appt.id);
      bucket.metrics.appointmentsScheduled++;
      pushAction(bucket, {
        type: "APPOINTMENT_SCHEDULED",
        description: `Scheduled ${appt.type} appointment for ${sName}`,
        timestamp: appt.createdAt,
        studentId: appt.student?.id,
      });
    }
  }

  for (const doc of documents || []) {
    const sName = doc.student ? formatPersonName(doc.student, "Student") : "Student";
    const actors = [
      { id: doc.uploadedById, ts: doc.createdAt, verb: "Uploaded" },
      { id: doc.verifiedById, ts: doc.updatedAt, verb: "Verified" },
      { id: doc.reviewedById, ts: doc.reviewedAt, verb: "Reviewed" },
    ];
    for (const a of actors) {
      if (!a.id || !a.ts) continue;
      const d = new Date(a.ts);
      if (d < startUtc || d >= endUtc) continue;
      const bucket = byStaff.get(a.id);
      if (!bucket) continue;
      const key = `${doc.id}:${a.verb}`;
      if (bucket._processedDocKeys.has(key)) continue;
      bucket._processedDocKeys.add(key);
      bucket.metrics.documentsProcessed++;
      pushAction(bucket, {
        type: "DOCUMENT",
        description: `${a.verb} ${doc.type} document for ${sName}`,
        timestamp: d,
        studentId: doc.student?.id,
      });
    }
  }

  for (const att of attendanceRecords || []) {
    const bucket = byStaff.get(att.markedById);
    if (!bucket) continue;
    bucket.metrics.attendanceRecordsMarked++;
    if (att.classId && !bucket._classesMarkedSet.has(att.classId)) {
      bucket._classesMarkedSet.add(att.classId);
      bucket.metrics.classesMarkedToday = bucket._classesMarkedSet.size;
      pushAction(bucket, {
        type: "ATTENDANCE",
        description: `Marked attendance for class ${att.class?.name || "Batch"}`,
        timestamp: att.createdAt,
        classId: att.classId,
      });
    }
  }

  for (const content of classContents || []) {
    const bucket = byStaff.get(content.createdById);
    if (!bucket) continue;
    bucket.metrics.classContentCreated++;
    pushAction(bucket, {
      type: "CLASS_MATERIAL",
      description: `Posted ${content.type.toLowerCase()} "${content.title}" in ${content.class?.name || "Class"}`,
      timestamp: content.createdAt,
      classId: content.classId,
    });
  }

  for (const audit of auditLogs || []) {
    const bucket = byStaff.get(audit.actorId);
    if (!bucket) continue;
    if (audit.entity === "Payment" && (audit.field === "payment_created" || audit.field === "transaction_recorded")) {
      const amount = Number(audit.newValue) || 0;
      bucket.metrics.paymentsRecorded++;
      bucket.metrics.feesCollectedAmount += amount;
      pushAction(bucket, {
        type: "PAYMENT",
        description: `Recorded fee payment of NPR ${amount.toLocaleString()}`,
        timestamp: audit.timestamp,
      });
    } else if (audit.entity === "Payment" && audit.field === "payment_updated") {
      bucket.metrics.otherActions++;
      pushAction(bucket, {
        type: "PAYMENT_UPDATED",
        description: `Updated student fee record (NPR ${(Number(audit.newValue) || 0).toLocaleString()})`,
        timestamp: audit.timestamp,
      });
    } else if (audit.entity === "Student" && audit.field === "created") {
      if (!bucket._createdStudentIds.has(audit.entityId)) {
        bucket._createdStudentIds.add(audit.entityId);
        bucket.metrics.leadsCreated++;
        pushAction(bucket, {
          type: "LEAD_CREATED",
          description: `Added new lead/student (${audit.newValue || "LEAD"})`,
          timestamp: audit.timestamp,
          studentId: audit.entityId,
        });
      }
    } else if (audit.entity === "Student" && audit.field === "profile_updated") {
      bucket.metrics.profileUpdates++;
      pushAction(bucket, {
        type: "PROFILE_UPDATED",
        description: `Updated profile for ${audit.newValue || "student/lead"}`,
        timestamp: audit.timestamp,
        studentId: audit.entityId,
      });
    } else if (audit.entity === "Student" && audit.field === "LEAD_ASSIGNED") {
      if (!bucket._assignedStudentIds.has(audit.entityId)) {
        bucket._assignedStudentIds.add(audit.entityId);
        bucket.metrics.leadsAssigned++;
        pushAction(bucket, {
          type: "LEAD_ASSIGNED",
          description: "Assigned lead to counselor",
          timestamp: audit.timestamp,
          studentId: audit.entityId,
        });
      }
    } else if (audit.entity === "Student" && audit.field === "isActive") {
      bucket.metrics.otherActions++;
      pushAction(bucket, {
        type: "TRASH_ACTION",
        description: audit.newValue === "false" ? "Moved student/lead to Trash" : "Restored student/lead from Trash",
        timestamp: audit.timestamp,
        studentId: audit.entityId,
      });
    } else if (audit.entity === "Appointment" && audit.field === "appointment_scheduled") {
      if (!bucket._apptActionKeys.has(audit.entityId)) {
        bucket._apptActionKeys.add(audit.entityId);
        bucket.metrics.appointmentsScheduled++;
        pushAction(bucket, {
          type: "APPOINTMENT_SCHEDULED",
          description: `Booked appointment (${audit.newValue || "Session"})`,
          timestamp: audit.timestamp,
        });
      }
    } else if (audit.entity === "Appointment" && audit.field === "appointment_updated") {
      bucket.metrics.otherActions++;
      pushAction(bucket, {
        type: "APPOINTMENT_UPDATED",
        description: `Updated appointment (${audit.newValue || "Session"})`,
        timestamp: audit.timestamp,
      });
    } else if (audit.entity === "Enrollment" && audit.field === "student_enrolled") {
      bucket.metrics.enrollmentsCreated++;
      pushAction(bucket, {
        type: "CLASS_ENROLLMENT",
        description: "Enrolled student into IELTS/PTE class",
        timestamp: audit.timestamp,
        studentId: audit.newValue || undefined,
        classId: audit.oldValue || undefined,
      });
    } else if (!["StaffReminderConfig", "StaffReminderRun", "StaffMonitoring"].includes(audit.entity)) {
      bucket.metrics.otherActions++;
      pushAction(bucket, {
        type: "CRM_ACTION",
        description: `${audit.entity} ${audit.field || "updated"}`.trim(),
        timestamp: audit.timestamp,
      });
    }
  }

  // Attribute open overdue tasks to staff (and Front Desk team queue for unassigned leads)
  const teamUnassignedOverdueByBranch = new Map();
  let globalUnassignedOverdue = 0;

  for (const task of monitoringData.overdueTasks || []) {
    if (task.responsibleEmployeeId && byStaff.has(task.responsibleEmployeeId)) {
      byStaff.get(task.responsibleEmployeeId).overdueCount++;
    } else if (!task.responsibleEmployeeId && task.type !== "MISSED_CLASS_ATTENDANCE") {
      if (task.branchId) {
        teamUnassignedOverdueByBranch.set(task.branchId, (teamUnassignedOverdueByBranch.get(task.branchId) || 0) + 1);
      } else {
        globalUnassignedOverdue++;
      }
    }
  }

  const staffList = [];
  let activeToday = 0;
  let noActivityToday = 0;
  let onlineOnlyToday = 0;
  let needsAttention = 0;
  let totalActionsToday = 0;
  let totalFollowUpsToday = 0;
  let totalLeadsCreatedToday = 0;
  let totalFeesCollectedToday = 0;

  for (const bucket of byStaff.values()) {
    const m = bucket.metrics;
    m.totalActions =
      m.leadsCreated +
      m.leadsAssigned +
      m.profileUpdates +
      m.followUpsLogged +
      m.stageUpdates +
      m.appointmentsCompleted +
      m.appointmentsScheduled +
      m.documentsProcessed +
      m.paymentsRecorded +
      m.classesMarkedToday +
      m.classContentCreated +
      m.enrollmentsCreated +
      m.otherActions;

    if (bucket.role === "FRONT_DESK") {
      bucket.teamOverdueCount =
        (bucket.branchId ? teamUnassignedOverdueByBranch.get(bucket.branchId) || 0 : 0) + globalUnassignedOverdue;
    }

    if (m.totalActions === 0) {
      noActivityToday++;
      if (bucket.onlineToday) {
        bucket.status = "ONLINE_NO_TASKS";
        onlineOnlyToday++;
      } else {
        bucket.status = "NO_ACTIVITY";
      }
    } else if (bucket.overdueCount > 0) {
      bucket.status = "NEEDS_ATTENTION";
      activeToday++;
      needsAttention++;
    } else {
      bucket.status = "ACTIVE";
      activeToday++;
    }

    totalActionsToday += m.totalActions;
    totalFollowUpsToday += m.followUpsLogged;
    totalLeadsCreatedToday += m.leadsCreated;
    totalFeesCollectedToday += m.feesCollectedAmount;

    bucket.recentActions.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    staffList.push({
      id: bucket.id,
      name: bucket.name,
      email: bucket.email,
      role: bucket.role,
      branchId: bucket.branchId,
      branchName: bucket.branchName,
      lastLoginAt: bucket.lastLoginAt,
      onlineToday: bucket.onlineToday,
      hasValidEmail: bucket.hasValidEmail,
      metrics: m,
      overdueCount: bucket.overdueCount,
      teamOverdueCount: bucket.teamOverdueCount,
      status: bucket.status,
      lastActivityAt: bucket.lastActivityAt,
      recentActions: bucket.recentActions.slice(0, 10),
    });
  }

  // Sort: NEEDS_ATTENTION & NO_ACTIVITY with overdue first, or by totalActions desc
  staffList.sort((a, b) => b.metrics.totalActions - a.metrics.totalActions || b.overdueCount - a.overdueCount);

  return {
    date: dateStr,
    summary: {
      totalStaff: staffList.length,
      activeToday,
      noActivityToday,
      onlineOnlyToday,
      needsAttention,
      totalActionsToday,
      totalFollowUpsToday,
      totalLeadsCreatedToday,
      totalFeesCollectedToday,
      totalOverdueTasks: monitoringData.totalOverdueTasks,
    },
    staff: staffList,
  };
}

/**
 * Computes transparent 0-100 role-aware staff performance score and tier.
 */
function calculateStaffPerformanceScore(role, metrics) {
  const overduePenalty = Math.min(40, (metrics.overdueCount || 0) * 8);
  let raw = 0;

  if (role === "COUNSELOR") {
    const followUpScore = Math.min(35, ((metrics.followUpsLogged || 0) / 15) * 35);
    const convScore = Math.min(35, ((metrics.conversionRate || 0) / 50) * 35);
    const totalAppts = (metrics.appointmentsCompleted || 0) + (metrics.appointmentsMissed || 0);
    const apptRate = totalAppts > 0 ? (metrics.appointmentsCompleted || 0) / totalAppts : metrics.followUpsLogged > 0 ? 0.8 : 0.4;
    const apptScore = apptRate * 30;
    raw = followUpScore + convScore + apptScore - overduePenalty;
  } else if (role === "FRONT_DESK") {
    const leadsScore = Math.min(35, ((metrics.leadsCreated || 0) / 10) * 35);
    const followUpScore = Math.min(35, ((metrics.followUpsLogged || 0) / 15) * 35);
    const opsScore = Math.min(30, (((metrics.paymentsRecorded || 0) + (metrics.documentsProcessed || 0) + (metrics.appointmentsCompleted || 0)) / 10) * 30);
    raw = leadsScore + followUpScore + opsScore - overduePenalty;
  } else if (role === "TEACHER") {
    const sessionScore = Math.min(50, ((metrics.attendanceSessionsMarked || 0) / 10) * 50);
    const avgAttScore = Math.min(30, ((metrics.avgClassAttendancePct || 0) / 100) * 30);
    const materialScore = Math.min(20, ((metrics.materialsPosted || 0) / 4) * 20);
    const teacherPenalty = Math.min(40, (metrics.overdueCount || 0) * 10);
    raw = sessionScore + avgAttScore + materialScore - teacherPenalty;
  } else if (role === "REFERRAL_AGENT") {
    const refScore = Math.min(50, ((metrics.leadsHandled || 0) / 8) * 50);
    const convScore = Math.min(50, ((metrics.conversionRate || 0) / 50) * 50);
    raw = refScore + convScore - Math.min(20, (metrics.overdueCount || 0) * 5);
  } else {
    // BRANCH_ADMIN or fallback
    const activityCount =
      (metrics.followUpsLogged || 0) +
      (metrics.leadsCreated || 0) +
      (metrics.documentsProcessed || 0) +
      (metrics.paymentsRecorded || 0) +
      (metrics.appointmentsCompleted || 0);
    const opsScore = Math.min(60, (activityCount / 15) * 60);
    const complianceScore = Math.max(0, 40 - overduePenalty);
    raw = opsScore + complianceScore;
  }

  const score = Math.max(0, Math.min(100, Math.round(raw)));
  let tier = "AT_RISK";
  if (score >= 80) tier = "EXCELLENT";
  else if (score >= 60) tier = "GOOD";
  else if (score >= 40) tier = "NEEDS_ATTENTION";

  return { score, tier };
}

/**
 * Full Staff Performance Tracker across all active staff roles over a date window.
 */
async function getStaffPerformance(currentUser, query = {}, options = {}) {
  const prismaClient = options.prismaClient || prisma;
  const now = options.now ? new Date(options.now) : new Date();
  const { scopedBranchId } = resolveMonitoringScope(currentUser, query.branchId || null);
  const roleFilter = parseRoleFilter(query.role);
  const { range, fromDate, toDate } = getRangeBounds(query.range || "30d", now);

  const staffWhere = {
    status: "ACTIVE",
    role: roleFilter ? roleFilter : { in: STAFF_ROLES },
    ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
  };

  const staffUsers = await prismaClient.user.findMany({
    where: staffWhere,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      branchId: true,
      branch: { select: { id: true, name: true } },
    },
    orderBy: [{ role: "asc" }, { firstName: "asc" }],
  });

  const staffIds = staffUsers.map((u) => u.id);
  if (staffIds.length === 0) {
    return {
      range,
      fromDate: fromDate.toISOString(),
      toDate: toDate.toISOString(),
      summary: {
        totalStaff: 0,
        avgScore: 0,
        totalFollowUps: 0,
        totalLeadsHandled: 0,
        totalConverted: 0,
        overallConversionRate: 0,
        totalFeesCollected: 0,
        totalOverdueTasks: 0,
      },
      staff: [],
    };
  }

  const dateFilter = range === "all" ? {} : { gte: fromDate, lte: toDate };

  const [
    assignedStudents,
    referralProfiles,
    commLogs,
    stageHistories,
    appointments,
    documents,
    paymentAudits,
    teacherClasses,
    classContents,
    monitoringData,
  ] = await Promise.all([
    prismaClient.student.findMany({
      where: {
        assignedCounselorId: { in: staffIds },
        isActive: true,
        ...(range === "all" ? {} : { createdAt: dateFilter }),
      },
      select: {
        id: true,
        assignedCounselorId: true,
        currentStage: true,
        applications: {
          select: {
            id: true,
            status: true,
            visaCase: { select: { status: true } },
          },
        },
      },
    }),
    prismaClient.referralAgentProfile?.findMany
      ? prismaClient.referralAgentProfile.findMany({
        where: { userId: { in: staffIds } },
        select: {
          userId: true,
          referrals: {
            where: { isActive: true, ...(range === "all" ? {} : { createdAt: dateFilter }) },
            select: { id: true, currentStage: true },
          },
        },
      })
      : Promise.resolve([]),
    prismaClient.communicationLog?.findMany
      ? prismaClient.communicationLog.findMany({
        where: { authorId: { in: staffIds }, ...(range === "all" ? {} : { createdAt: dateFilter }) },
        select: { id: true, authorId: true },
      })
      : Promise.resolve([]),
    prismaClient.pipelineStageHistory?.findMany
      ? prismaClient.pipelineStageHistory.findMany({
        where: { changedById: { in: staffIds }, ...(range === "all" ? {} : { changedAt: dateFilter }) },
        select: {
          id: true,
          changedById: true,
          stage: true,
          changedAt: true,
          student: { select: { id: true, createdAt: true } },
        },
      })
      : Promise.resolve([]),
    prismaClient.appointment?.findMany
      ? prismaClient.appointment.findMany({
        where: { counselorId: { in: staffIds }, ...(range === "all" ? {} : { datetime: dateFilter }) },
        select: { id: true, counselorId: true, status: true, datetime: true },
      })
      : Promise.resolve([]),
    prismaClient.document?.findMany
      ? prismaClient.document.findMany({
        where: {
          OR: [
            { uploadedById: { in: staffIds }, ...(range === "all" ? {} : { createdAt: dateFilter }) },
            { verifiedById: { in: staffIds }, ...(range === "all" ? {} : { updatedAt: dateFilter }) },
            { reviewedById: { in: staffIds }, ...(range === "all" ? {} : { reviewedAt: dateFilter }) },
          ],
        },
        select: { id: true, uploadedById: true, verifiedById: true, reviewedById: true },
      })
      : Promise.resolve([]),
    prismaClient.auditLog?.findMany
      ? prismaClient.auditLog.findMany({
        where: {
          actorId: { in: staffIds },
          entity: "Payment",
          field: { in: ["payment_created", "transaction_recorded"] },
          ...(range === "all" ? {} : { timestamp: dateFilter }),
        },
        select: { id: true, actorId: true, newValue: true },
      })
      : Promise.resolve([]),
    prismaClient.class?.findMany
      ? prismaClient.class.findMany({
        where: { teacherId: { in: staffIds }, isActive: true },
        select: {
          id: true,
          teacherId: true,
          enrollments: { select: { id: true } },
          attendanceRecords: {
            where: range === "all" ? {} : { date: dateFilter },
            select: { id: true, date: true, status: true },
          },
        },
      })
      : Promise.resolve([]),
    prismaClient.classContent?.findMany
      ? prismaClient.classContent.findMany({
        where: { createdById: { in: staffIds }, ...(range === "all" ? {} : { createdAt: dateFilter }) },
        select: { id: true, createdById: true },
      })
      : Promise.resolve([]),
    getAdminMonitoringData(currentUser, { branchId: scopedBranchId, now, prismaClient }),
  ]);

  const map = new Map();
  for (const u of staffUsers) {
    map.set(u.id, {
      id: u.id,
      name: formatPersonName(u),
      email: u.email,
      role: u.role,
      branchId: u.branchId || null,
      branchName: u.branch?.name || null,
      leadsHandled: 0,
      leadsCreated: 0,
      convertedStudents: 0,
      conversionRate: 0,
      applicationsSubmitted: 0,
      visaApproved: 0,
      followUpsLogged: 0,
      appointmentsCompleted: 0,
      appointmentsMissed: 0,
      documentsProcessed: 0,
      paymentsRecorded: 0,
      feesCollectedAmount: 0,
      classesTaught: 0,
      enrolledStudentsCount: 0,
      attendanceSessionsMarked: 0,
      avgClassAttendancePct: 0,
      materialsPosted: 0,
      overdueCount: 0,
      _attTotal: 0,
      _attPresent: 0,
      _sessionKeys: new Set(),
      _docKeys: new Set(),
      _createdLeadIds: new Set(),
    });
  }

  for (const s of assignedStudents || []) {
    const row = map.get(s.assignedCounselorId);
    if (!row) continue;
    row.leadsHandled++;
    if (CONVERTED_STAGES.includes(s.currentStage)) row.convertedStudents++;
    for (const app of s.applications || []) {
      if (!["DRAFT", "WITHDRAWN"].includes(app.status)) row.applicationsSubmitted++;
      if (app.visaCase?.status === "APPROVED") row.visaApproved++;
    }
  }

  for (const prof of referralProfiles || []) {
    const row = map.get(prof.userId);
    if (!row) continue;
    for (const r of prof.referrals || []) {
      row.leadsHandled++;
      if (CONVERTED_STAGES.includes(r.currentStage)) row.convertedStudents++;
    }
  }

  for (const log of commLogs || []) {
    const row = map.get(log.authorId);
    if (row) row.followUpsLogged++;
  }

  for (const h of stageHistories || []) {
    const row = map.get(h.changedById);
    if (!row || !h.student) continue;
    const isInitial = Math.abs(new Date(h.changedAt).getTime() - new Date(h.student.createdAt).getTime()) < 5000;
    if (isInitial && !row._createdLeadIds.has(h.student.id)) {
      row._createdLeadIds.add(h.student.id);
      row.leadsCreated++;
    }
  }

  for (const appt of appointments || []) {
    const row = map.get(appt.counselorId);
    if (!row) continue;
    if (appt.status === "COMPLETED") row.appointmentsCompleted++;
    else if (appt.status === "NO_SHOW" || (appt.status === "SCHEDULED" && new Date(appt.datetime) < now)) {
      row.appointmentsMissed++;
    }
  }

  for (const doc of documents || []) {
    for (const actorId of [doc.uploadedById, doc.verifiedById, doc.reviewedById]) {
      const row = actorId ? map.get(actorId) : null;
      if (!row) continue;
      if (!row._docKeys.has(doc.id)) {
        row._docKeys.add(doc.id);
        row.documentsProcessed++;
      }
    }
  }

  for (const audit of paymentAudits || []) {
    const row = map.get(audit.actorId);
    if (!row) continue;
    row.paymentsRecorded++;
    row.feesCollectedAmount += Number(audit.newValue) || 0;
  }

  for (const cls of teacherClasses || []) {
    const row = map.get(cls.teacherId);
    if (!row) continue;
    row.classesTaught++;
    row.enrolledStudentsCount += (cls.enrollments || []).length;
    for (const rec of cls.attendanceRecords || []) {
      row._attTotal++;
      if (rec.status === "PRESENT" || rec.status === "LATE") row._attPresent++;
      if (rec.date) {
        row._sessionKeys.add(`${cls.id}:${new Date(rec.date).toISOString().slice(0, 10)}`);
      }
    }
  }

  for (const content of classContents || []) {
    const row = map.get(content.createdById);
    if (row) row.materialsPosted++;
  }

  for (const task of monitoringData.overdueTasks || []) {
    if (task.responsibleEmployeeId && map.has(task.responsibleEmployeeId)) {
      map.get(task.responsibleEmployeeId).overdueCount++;
    }
  }

  const results = [];
  let scoreSum = 0;
  let totalFollowUps = 0;
  let totalLeadsHandled = 0;
  let totalConverted = 0;
  let totalFeesCollected = 0;

  for (const row of map.values()) {
    // For Front Desk / Branch Admin who don't own assignedCounselor students, surface leadsCreated as leadsHandled
    const effectiveLeadsHandled =
      row.role === "FRONT_DESK" || row.role === "BRANCH_ADMIN"
        ? Math.max(row.leadsHandled, row.leadsCreated)
        : row.leadsHandled;

    row.leadsHandled = effectiveLeadsHandled;
    row.conversionRate =
      effectiveLeadsHandled > 0 ? Math.round((row.convertedStudents / effectiveLeadsHandled) * 100) : 0;
    row.attendanceSessionsMarked = row._sessionKeys.size;
    row.avgClassAttendancePct = row._attTotal > 0 ? Math.round((row._attPresent / row._attTotal) * 100) : 0;

    const { score, tier } = calculateStaffPerformanceScore(row.role, row);
    scoreSum += score;
    totalFollowUps += row.followUpsLogged;
    totalLeadsHandled += row.leadsHandled;
    totalConverted += row.convertedStudents;
    totalFeesCollected += row.feesCollectedAmount;

    const { _attTotal, _attPresent, _sessionKeys, _docKeys, _createdLeadIds, ...publicRow } = row;
    results.push({
      ...publicRow,
      score,
      tier,
    });
  }

  results.sort(
    (a, b) => b.score - a.score || b.followUpsLogged + b.leadsHandled - (a.followUpsLogged + a.leadsHandled)
  );

  return {
    range,
    fromDate: fromDate.toISOString(),
    toDate: toDate.toISOString(),
    summary: {
      totalStaff: results.length,
      avgScore: results.length > 0 ? Math.round(scoreSum / results.length) : 0,
      totalFollowUps,
      totalLeadsHandled,
      totalConverted,
      overallConversionRate: totalLeadsHandled > 0 ? Math.round((totalConverted / totalLeadsHandled) * 100) : 0,
      totalFeesCollected,
      totalOverdueTasks: monitoringData.totalOverdueTasks,
    },
    staff: results,
  };
}

/**
 * Today's Prioritized Action Queue for Counselors & Front Desk (and Admins).
 * Surfaces overdue follow-ups, today's follow-ups, missed/today appointments, and uncontacted leads.
 */
async function getMyActionQueue(currentUser, options = {}) {
  const prismaClient = options.prismaClient || prisma;
  const now = options.now ? new Date(options.now) : new Date();
  if (!currentUser) {
    throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
  }

  const allowedRoles = ["SUPER_ADMIN", "BRANCH_ADMIN", "FRONT_DESK", "COUNSELOR"];
  if (!allowedRoles.includes(currentUser.role)) {
    throw AppError.forbidden("You are not authorized to access the action queue.", "FORBIDDEN");
  }

  const actorId = currentUser.userId || currentUser.id;
  const requestedCounselorId =
    typeof options.counselorId === "string" && options.counselorId.trim()
      ? options.counselorId.trim()
      : null;
  const { dateStr, endUtc } = getNptDayBounds(getNptDateString(now));

  let studentScope = { isActive: true };
  let apptScope = { student: { isActive: true } };

  if (currentUser.role === "COUNSELOR") {
    studentScope = { isActive: true, assignedCounselorId: actorId };
    apptScope = { counselorId: actorId, student: { isActive: true } };
  } else if (currentUser.role === "SUPER_ADMIN" && requestedCounselorId) {
    studentScope = { isActive: true, assignedCounselorId: requestedCounselorId };
    apptScope = { counselorId: requestedCounselorId, student: { isActive: true } };
  } else if (currentUser.role === "FRONT_DESK" || currentUser.role === "BRANCH_ADMIN") {
    if (!isValidBranchId(currentUser.branchId)) {
      throw AppError.forbidden("Your account lacks an assigned branch context.", "NO_BRANCH_CONTEXT");
    }
    const branchWhere = buildStudentBranchWhere(currentUser.branchId.trim());
    if (currentUser.role === "BRANCH_ADMIN" && requestedCounselorId) {
      studentScope = { isActive: true, assignedCounselorId: requestedCounselorId, ...branchWhere };
      apptScope = { counselorId: requestedCounselorId, student: { isActive: true, ...branchWhere } };
    } else {
      studentScope = { isActive: true, ...branchWhere };
      apptScope = { student: { isActive: true, ...branchWhere } };
    }
  }

  const sanitizeEmail = (email) =>
    typeof email === "string" && !email.toLowerCase().endsWith("@no-email.internal") ? email : null;

  const fortyEightHoursAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);

  const [followUpStudents, uncontactedLeads, scheduledAppointments, inactiveAssignedLeads] = await Promise.all([
    prismaClient.student?.findMany
      ? prismaClient.student.findMany({
          where: {
            ...studentScope,
            communicationLogs: { some: { nextFollowUpAt: { lt: endUtc } } },
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
            currentStage: true,
            updatedAt: true,
            communicationLogs: {
              select: { id: true, createdAt: true, nextFollowUpAt: true, channel: true, content: true },
              orderBy: { createdAt: "desc" },
              take: 5,
            },
          },
          orderBy: { updatedAt: "desc" },
          take: 250,
        })
      : Promise.resolve([]),
    prismaClient.student?.findMany
      ? prismaClient.student.findMany({
          where: {
            ...studentScope,
            currentStage: { in: ["LEAD", "PROSPECT"] },
            communicationLogs: { none: {} },
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
            currentStage: true,
            createdAt: true,
          },
          orderBy: { createdAt: "asc" },
          take: 100,
        })
      : Promise.resolve([]),
    prismaClient.appointment?.findMany
      ? prismaClient.appointment.findMany({
        where: {
          ...apptScope,
          status: "SCHEDULED",
          datetime: { lt: endUtc },
        },
        select: {
          id: true,
          datetime: true,
          type: true,
          meetingMode: true,
          studentId: true,
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                email: true,
                currentStage: true,
              },
            },
          },
          orderBy: { datetime: "asc" },
          take: 100,
        })
      : Promise.resolve([]),
    prismaClient.student?.findMany
      ? prismaClient.student.findMany({
          where: {
            ...studentScope,
            assignedCounselorId: studentScope.assignedCounselorId ?? { not: null },
            currentStage: { in: ["LEAD", "PROSPECT"] },
            updatedAt: { lt: fortyEightHoursAgo },
            communicationLogs: { some: {} },
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
            currentStage: true,
            updatedAt: true,
            communicationLogs: {
              select: { id: true, createdAt: true },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
          orderBy: { updatedAt: "asc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  const items = [];
  const trackedFollowUpStudentIds = new Set();
  const trackedUncontactedStudentIds = new Set();
  let overdueFollowUps = 0;
  let missedAppointments = 0;
  let todaysFollowUps = 0;
  let todaysAppointments = 0;
  let inactiveLeads = 0;

  for (const s of followUpStudents || []) {
    const logs = s.communicationLogs || [];
    const latestLog = logs[0] || null;
    const latestFollowUp = logs.find((l) => l && l.nextFollowUpAt);
    if (!latestFollowUp) continue;

    const dueAt = new Date(latestFollowUp.nextFollowUpAt);
    if (Number.isNaN(dueAt.getTime()) || dueAt >= endUtc) continue;
    // Skip if already resolved by a newer contact log
    if (latestLog && latestLog.id !== latestFollowUp.id && new Date(latestLog.createdAt) > dueAt) {
      continue;
    }

    const isOverdue = dueAt < now;
    if (isOverdue) overdueFollowUps++;
    else todaysFollowUps++;
    trackedFollowUpStudentIds.add(s.id);

    items.push({
      id: `fu-${s.id}`,
      itemType: isOverdue ? "OVERDUE_FOLLOW_UP" : "TODAY_FOLLOW_UP",
      studentId: s.id,
      studentName: `${s.firstName || ""} ${s.lastName || ""}`.trim(),
      phone: s.phone || null,
      email: sanitizeEmail(s.email),
      currentStage: s.currentStage,
      dueAt: dueAt.toISOString(),
      reason: isOverdue
        ? `Missed follow-up (${latestFollowUp.channel}) — overdue`
        : `Scheduled follow-up (${latestFollowUp.channel}) today`,
      urgency: isOverdue ? "high" : "medium",
    });
  }

  for (const appt of scheduledAppointments || []) {
    if (!appt.student) continue;
    const dueAt = new Date(appt.datetime);
    const isMissed = dueAt < now;
    if (isMissed) missedAppointments++;
    else todaysAppointments++;
    items.push({
      id: `appt-${appt.id}`,
      itemType: isMissed ? "MISSED_APPOINTMENT" : "TODAY_APPOINTMENT",
      appointmentId: appt.id,
      studentId: appt.student.id,
      studentName: `${appt.student.firstName || ""} ${appt.student.lastName || ""}`.trim(),
      phone: appt.student.phone || null,
      email: sanitizeEmail(appt.student.email),
      currentStage: appt.student.currentStage,
      dueAt: dueAt.toISOString(),
      reason: isMissed
        ? `Missed ${appt.type} appointment (${appt.meetingMode || "OFFICE"})`
        : `Today's ${appt.type} appointment (${appt.meetingMode || "OFFICE"})`,
      urgency: isMissed ? "high" : "medium",
    });
  }

  for (const lead of uncontactedLeads || []) {
    trackedUncontactedStudentIds.add(lead.id);
    items.push({
      id: `uncontacted-${lead.id}`,
      itemType: "UNCONTACTED_LEAD",
      studentId: lead.id,
      studentName: `${lead.firstName || ""} ${lead.lastName || ""}`.trim(),
      phone: lead.phone || null,
      email: sanitizeEmail(lead.email),
      currentStage: lead.currentStage,
      dueAt: new Date(lead.createdAt).toISOString(),
      reason: "New lead with no contact logged yet",
      urgency: "normal",
    });
  }

  for (const lead of inactiveAssignedLeads || []) {
    if (!lead || trackedFollowUpStudentIds.has(lead.id) || trackedUncontactedStudentIds.has(lead.id)) {
      continue;
    }
    if (!lead.updatedAt) continue;
    const lastUpdated = new Date(lead.updatedAt);
    if (Number.isNaN(lastUpdated.getTime()) || lastUpdated >= fortyEightHoursAgo) {
      continue;
    }
    const latestLog = (lead.communicationLogs || [])[0] || null;
    if (latestLog && latestLog.createdAt && new Date(latestLog.createdAt) >= fortyEightHoursAgo) {
      continue;
    }
    inactiveLeads++;
    items.push({
      id: `inactive-${lead.id}`,
      itemType: "INACTIVE_ASSIGNED_LEAD",
      studentId: lead.id,
      studentName: `${lead.firstName || ""} ${lead.lastName || ""}`.trim(),
      phone: lead.phone || null,
      email: sanitizeEmail(lead.email),
      currentStage: lead.currentStage,
      dueAt: lastUpdated.toISOString(),
      reason: "Assigned lead inactive for >48h — follow up needed",
      urgency: "medium",
    });
  }

  const priorityOrder = {
    OVERDUE_FOLLOW_UP: 0,
    MISSED_APPOINTMENT: 1,
    TODAY_APPOINTMENT: 2,
    TODAY_FOLLOW_UP: 3,
    INACTIVE_ASSIGNED_LEAD: 4,
    UNCONTACTED_LEAD: 5,
  };

  items.sort(
    (a, b) =>
      (priorityOrder[a.itemType] ?? 9) - (priorityOrder[b.itemType] ?? 9) ||
      new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
  );

  return {
    date: dateStr,
    counts: {
      total: items.length,
      overdueFollowUps,
      missedAppointments,
      overdueTotal: overdueFollowUps + missedAppointments,
      todaysFollowUps,
      todaysAppointments,
      inactiveLeads,
      uncontactedLeads: trackedUncontactedStudentIds.size,
    },
    items,
  };
}

/**
 * One-click urgent nudge from SUPER_ADMIN or BRANCH_ADMIN to responsible staff member (or Front Desk team).
 */
async function nudgeStaffMember(currentUser, body = {}, options = {}) {
  const prismaClient = options.prismaClient || prisma;
  const emailSender = options.emailSender || sendNotificationEmail;
  const isEmailConfiguredFn = options.isEmailConfigured || isConfigured;

  if (!currentUser) {
    throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
  }
  if (currentUser.role !== "SUPER_ADMIN" && currentUser.role !== "BRANCH_ADMIN") {
    throw AppError.forbidden("Only administrators can nudge staff members.", "FORBIDDEN");
  }

  const actorId = currentUser.userId || currentUser.id;
  const staffUserId = typeof body.staffUserId === "string" && body.staffUserId.trim() ? body.staffUserId.trim() : null;
  const studentId = typeof body.studentId === "string" && body.studentId.trim() ? body.studentId.trim() : null;
  const classId = typeof body.classId === "string" && body.classId.trim() ? body.classId.trim() : null;
  const studentName = typeof body.studentName === "string" && body.studentName.trim() ? body.studentName.trim() : "Overdue Task";
  const taskType = typeof body.taskType === "string" && body.taskType.trim() ? body.taskType.trim() : null;
  const customMessage = typeof body.message === "string" && body.message.trim() ? body.message.trim() : null;

  let recipients = [];

  if (staffUserId) {
    const targetUser = await prismaClient.user.findUnique({
      where: { id: staffUserId },
      select: { id: true, firstName: true, lastName: true, email: true, role: true, branchId: true, status: true },
    });
    if (!targetUser || targetUser.status !== "ACTIVE") {
      throw AppError.notFound("Target staff member not found or inactive.", "RECIPIENT_NOT_FOUND");
    }
    if (currentUser.role === "BRANCH_ADMIN") {
      if (!isValidBranchId(currentUser.branchId) || targetUser.branchId !== currentUser.branchId.trim()) {
        throw AppError.forbidden("Branch Admin can only nudge staff within their own branch.", "CROSS_BRANCH_ACCESS_DENIED");
      }
    }
    recipients = [targetUser];
  } else {
    const targetBranch =
      currentUser.role === "BRANCH_ADMIN"
        ? currentUser.branchId?.trim() || null
        : isValidBranchId(body.branchId)
          ? body.branchId.trim()
          : null;

    if (currentUser.role === "BRANCH_ADMIN" && !targetBranch) {
      throw AppError.forbidden("Branch Admin lacks assigned branch context.", "NO_BRANCH_CONTEXT");
    }

    recipients = await prismaClient.user.findMany({
      where: {
        status: "ACTIVE",
        role: "FRONT_DESK",
        ...(targetBranch ? { branchId: targetBranch } : {}),
      },
      select: { id: true, firstName: true, lastName: true, email: true, role: true, branchId: true },
    });
  }

  if (!recipients || recipients.length === 0) {
    throw AppError.notFound("No active staff recipient found to nudge.", "RECIPIENT_NOT_FOUND");
  }

  const subject = `Urgent Reminder from Admin — ${studentName}`;
  const notifBody =
    customMessage || `Admin requested immediate follow-up/action on ${studentName}.`;
  const nudgedByName = formatPersonName(currentUser, "Admin");

  for (const r of recipients) {
    await prismaClient.notification.create({
      data: {
        channel: "IN_APP",
        recipientUserId: r.id,
        subject,
        body: notifBody,
        status: "QUEUED",
        payload: {
          category: "ADMIN_NUDGE",
          nudgedById: actorId,
          nudgedByName,
          taskType,
          studentId,
          classId,
          studentName,
          read: false,
        },
      },
    });

    if (r.email && isEmailConfiguredFn()) {
      Promise.resolve(
        emailSender({
          to: r.email,
          subject,
          body: `Hi ${formatPersonName(r)},\n\n${notifBody}\n\nSent by ${nudgedByName} via DreamSky CRM.`,
        })
      ).catch(() => { });
    }
  }

  if (prismaClient.auditLog && typeof prismaClient.auditLog.create === "function") {
    prismaClient.auditLog
      .create({
        data: {
          actorId,
          entity: "StaffMonitoring",
          entityId: studentId || classId || recipients[0].id,
          field: "admin_nudge",
          oldValue: null,
          newValue: `${recipients.map((r) => formatPersonName(r)).join(", ")}: ${notifBody}`,
        },
      })
      .catch(() => { });
  }

  return {
    notifiedCount: recipients.length,
    recipients: recipients.map((r) => ({
      id: r.id,
      name: formatPersonName(r),
      role: r.role,
    })),
  };
}

module.exports = {
  NPT_OFFSET_MS,
  STAFF_ROLES,
  getNptDateString,
  getNptDayBounds,
  getRangeBounds,
  buildStudentBranchWhere,
  resolveMonitoringScope,
  calculateStaffPerformanceScore,
  getAdminMonitoringData,
  syncOverdueAlertsToAdmins,
  maybeTriggerOverdueAlertSync,
  startOverdueAlertMonitor,
  stopOverdueAlertMonitor,
  getStaffDailyWork,
  getStaffPerformance,
  getMyActionQueue,
  nudgeStaffMember,
};
