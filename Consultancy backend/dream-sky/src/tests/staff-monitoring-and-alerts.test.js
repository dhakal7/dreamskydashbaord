process.env.NODE_ENV = "test";
process.env.DISABLE_OVERDUE_ESCALATION = "true";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

// ── In-memory Prisma mock registered before loading routes ─────────────────────
const authUsers = new Map();
const modelCache = new Map();

function makeDefaultModelProxy(model) {
  if (modelCache.has(model)) return modelCache.get(model);
  const proxy = new Proxy(
    {},
    {
      get: (_t, method) => {
        if (typeof method === "symbol" || method === "then") return undefined;
        return async (args = {}) => {
          if (model === "user" && (method === "findUnique" || method === "findFirst")) {
            const u = authUsers.get(args?.where?.id);
            return u ? { ...u } : null;
          }
          if (method === "count") return 0;
          if (method === "findMany" || method === "groupBy") return [];
          if (method === "create") return { id: `${model}-1`, ...(args.data || {}) };
          return null;
        };
      },
    }
  );
  modelCache.set(model, proxy);
  return proxy;
}

const mockGlobalPrisma = new Proxy(
  {},
  {
    get: (_t, prop) => {
      if (typeof prop === "symbol" || prop === "then") return undefined;
      if (prop === "$transaction") {
        return async (arg) => (Array.isArray(arg) ? Promise.all(arg) : arg(mockGlobalPrisma));
      }
      if (prop === "$disconnect" || prop === "$connect") return async () => { };
      return makeDefaultModelProxy(prop);
    },
  }
);

const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
  id: prismaPath,
  filename: prismaPath,
  loaded: true,
  exports: mockGlobalPrisma,
};

const { signAccessToken } = require("../utils/jwt.util");
const dashboardRoutes = require("../routes/dashboard.routes");
const {
  getAdminMonitoringData,
  syncOverdueAlertsToAdmins,
  getStaffDailyWork,
  getStaffPerformance,
  calculateStaffPerformanceScore,
} = require("../services/staff-monitoring.service");
const {
  runScheduledStaffReminders,
  resolveActiveReminderSlot,
} = require("../services/staff-reminder.service");
const { isValidEmail } = require("../services/email.service");

const IDENTITIES = {
  SUPER_ADMIN: { id: "sa-1", role: "SUPER_ADMIN", branchId: null },
  BRANCH_ADMIN: { id: "ba-1", role: "BRANCH_ADMIN", branchId: "br-1" },
  FRONT_DESK: { id: "fd-1", role: "FRONT_DESK", branchId: "br-1" },
  COUNSELOR: { id: "co-1", role: "COUNSELOR", branchId: "br-1" },
  TEACHER: { id: "te-1", role: "TEACHER", branchId: "br-1" },
  STUDENT: { id: "st-1", role: "STUDENT", branchId: null, studentId: "stu-1" },
};

for (const u of Object.values(IDENTITIES)) {
  authUsers.set(u.id, { ...u, status: "ACTIVE", mustChangePassword: false });
}

function tokenFor(identity) {
  return signAccessToken({
    userId: identity.id,
    role: identity.role,
    branchId: identity.branchId,
    studentId: identity.studentId ?? null,
    mustChangePassword: false,
  });
}

// ── Unit Tests for Staff Monitoring Service ───────────────────────────────────

test("Overdue detection covers lead, enrolled student, appointment, and class attendance (and ignores resolved follow-ups)", async () => {
  const now = new Date("2026-12-07T10:00:00.000Z");
  const h = (hrs) => new Date(now.getTime() - hrs * 60 * 60 * 1000);

  const leadsData = [
    // Unprocessed lead (> 24h, 0 logs)
    {
      id: "lead-unprocessed",
      firstName: "Aarav",
      lastName: "Shrestha",
      currentStage: "LEAD",
      assignedCounselorId: null,
      assignedCounselor: null,
      academicBackground: { branchId: "br-1", leadStage: "NEW" },
      createdAt: h(30),
      updatedAt: h(30),
      communicationLogs: [],
      appointments: [],
    },
    // Overdue lead follow-up (unresolved)
    {
      id: "lead-overdue-fu",
      firstName: "Sita",
      lastName: "Gurung",
      currentStage: "PROSPECT",
      assignedCounselorId: "co-1",
      assignedCounselor: { id: "co-1", firstName: "Nabin", lastName: "Karki", branchId: "br-1" },
      academicBackground: { branchId: "br-1", leadStage: "FOLLOW_UP" },
      createdAt: h(72),
      updatedAt: h(10),
      communicationLogs: [
        {
          id: "log-1",
          createdAt: h(40),
          nextFollowUpAt: h(12),
          authorId: "co-1",
          author: { id: "co-1", firstName: "Nabin", lastName: "Karki" },
        },
      ],
      appointments: [],
    },
    // Resolved follow-up (newer log recorded AFTER nextFollowUpAt) -> must NOT trigger OVERDUE_FOLLOW_UP
    {
      id: "lead-resolved-fu",
      firstName: "Ramesh",
      lastName: "Thapa",
      currentStage: "PROSPECT",
      assignedCounselorId: "co-1",
      assignedCounselor: { id: "co-1", firstName: "Nabin", lastName: "Karki", branchId: "br-1" },
      academicBackground: { branchId: "br-1", leadStage: "FOLLOW_UP" },
      createdAt: h(72),
      updatedAt: h(2),
      communicationLogs: [
        {
          id: "log-new",
          createdAt: h(2),
          nextFollowUpAt: null,
          authorId: "co-1",
          author: { id: "co-1", firstName: "Nabin", lastName: "Karki" },
        },
        {
          id: "log-old",
          createdAt: h(48),
          nextFollowUpAt: h(24),
          authorId: "co-1",
          author: { id: "co-1", firstName: "Nabin", lastName: "Karki" },
        },
      ],
      appointments: [],
    },
    // Inactive assigned lead (> 48h) + missed appointment
    {
      id: "lead-inactive",
      firstName: "Kiran",
      lastName: "Rai",
      currentStage: "LEAD",
      assignedCounselorId: "co-2",
      assignedCounselor: { id: "co-2", firstName: "Prakash", lastName: "Lama", branchId: "br-2" },
      academicBackground: { branchId: "br-2", leadStage: "ASSIGNED", assignedAt: h(60).toISOString() },
      createdAt: h(80),
      updatedAt: h(60),
      communicationLogs: [],
      appointments: [
        {
          id: "appt-lead-1",
          datetime: h(6),
          counselorId: "co-2",
          type: "INITIAL_CONSULTATION",
          counselor: { id: "co-2", firstName: "Prakash", lastName: "Lama" },
        },
      ],
    },
  ];

  const nonLeadStudentsData = [
    {
      id: "stu-enrolled-overdue",
      firstName: "Bina",
      lastName: "Tamang",
      currentStage: "ENROLLED",
      assignedCounselorId: "co-1",
      assignedCounselor: { id: "co-1", firstName: "Nabin", lastName: "Karki", branchId: "br-1" },
      academicBackground: { branchId: "br-1" },
      communicationLogs: [
        {
          id: "log-stu-1",
          createdAt: h(50),
          nextFollowUpAt: h(10),
          authorId: "co-1",
          author: { id: "co-1", firstName: "Nabin", lastName: "Karki" },
        },
      ],
    },
  ];

  const classesData = [
    {
      id: "cls-ielts-1",
      name: "IELTS Morning Batch",
      subject: "IELTS",
      branchId: "br-1",
      teacherId: "te-1",
      createdAt: h(120),
      teacher: { id: "te-1", firstName: "Meena", lastName: "Adhikari", branchId: "br-1" },
      enrollments: [{ id: "enr-1" }],
      attendanceRecords: [{ date: h(72) }],
    },
  ];

  const customPrisma = {
    student: {
      findMany: async ({ where }) => {
        if (where?.currentStage?.in) return leadsData;
        if (where?.currentStage?.notIn) return nonLeadStudentsData;
        return [];
      },
      count: async () => 2,
    },
    appointment: {
      findMany: async () => [],
    },
    class: {
      findMany: async () => classesData,
    },
  };

  const result = await getAdminMonitoringData(IDENTITIES.SUPER_ADMIN, { now, prismaClient: customPrisma });
  const ids = result.overdueTasks.map((t) => t.id);

  assert.ok(ids.includes("unprocessed-lead-lead-unprocessed"));
  assert.ok(ids.includes("overdue-followup-lead-overdue-fu"));
  assert.ok(!ids.includes("overdue-followup-lead-resolved-fu"), "Resolved follow-up should NOT be flagged");
  assert.ok(ids.includes("inactive-assigned-lead-inactive"));
  assert.ok(ids.includes("missed-appt-appt-lead-1"));
  assert.ok(ids.includes("overdue-followup-stu-enrolled-overdue"), "Enrolled student overdue follow-up must be flagged");
  assert.ok(ids.includes("missed-attendance-cls-ielts-1"), "Missed class attendance must be flagged");
  assert.equal(result.missedAttendanceCount, 1);
  assert.equal(result.counts.trash, 2);
});

test("syncOverdueAlertsToAdmins persists IN_APP notifications cleanly and deduplicates on same-day re-run", async () => {
  const now = new Date("2026-12-07T07:00:00.000Z"); // 2026-12-07 12:45 NPT
  const h = (hrs) => new Date(now.getTime() - hrs * 60 * 60 * 1000);
  const createdNotifs = [];
  const sentEmails = [];

  const adminUsers = [
    { id: "sa-1", email: "super@dreamsky.test", firstName: "Ashish", lastName: "Sir", role: "SUPER_ADMIN", branchId: null },
    { id: "ba-1", email: "br1@dreamsky.test", firstName: "Branch1", lastName: "Admin", role: "BRANCH_ADMIN", branchId: "br-1" },
    { id: "ba-2", email: "br2@dreamsky.test", firstName: "Branch2", lastName: "Admin", role: "BRANCH_ADMIN", branchId: "br-2" },
  ];

  const leadsData = [
    {
      id: "lead-br1",
      firstName: "Lead",
      lastName: "One",
      currentStage: "LEAD",
      assignedCounselorId: null,
      assignedCounselor: null,
      academicBackground: { branchId: "br-1", leadStage: "NEW" },
      createdAt: h(30),
      updatedAt: h(30),
      communicationLogs: [],
      appointments: [],
    },
  ];

  const customPrisma = {
    student: {
      findMany: async ({ where }) => (where?.currentStage?.in ? leadsData : []),
      count: async () => 0,
    },
    appointment: { findMany: async () => [] },
    class: { findMany: async () => [] },
    user: { findMany: async () => adminUsers },
    notification: {
      findMany: async ({ where }) => createdNotifs.filter((n) => n.recipientUserId === where.recipientUserId),
      create: async ({ data }) => {
        const row = { id: `notif-${createdNotifs.length + 1}`, createdAt: now, ...data };
        createdNotifs.push(row);
        return row;
      },
    },
  };

  // First run: sa-1 and ba-1 get 1 alert each; ba-2 gets 0 (task is in br-1)
  const firstRun = await syncOverdueAlertsToAdmins({
    now,
    prismaClient: customPrisma,
    isEmailConfigured: () => true,
    emailSender: async (mail) => {
      sentEmails.push(mail);
      return { messageId: "msg-1" };
    },
  });

  assert.equal(firstRun.alertsCreated, 2);
  assert.equal(firstRun.emailsSent, 2);
  assert.equal(createdNotifs.length, 2);
  assert.equal(createdNotifs[0].payload.category, "STAFF_OVERDUE_ALERT");
  assert.equal(createdNotifs[0].recipientUserId, "sa-1");
  assert.equal(createdNotifs[1].recipientUserId, "ba-1");

  // Second run same day: must create ZERO duplicate notifications or emails
  const secondRun = await syncOverdueAlertsToAdmins({
    now: new Date(now.getTime() + 10 * 60 * 1000),
    prismaClient: customPrisma,
    isEmailConfigured: () => true,
    emailSender: async (mail) => {
      sentEmails.push(mail);
      return { messageId: "msg-2" };
    },
  });

  assert.equal(secondRun.alertsCreated, 0);
  assert.equal(secondRun.emailsSent, 0);
  assert.equal(createdNotifs.length, 2);
  assert.equal(sentEmails.length, 2);
});

test("getStaffDailyWork aggregates staff activities for Nepal Time day and flags NO_ACTIVITY staff", async () => {
  const dateStr = "2026-12-07";
  const actionTime = new Date("2026-12-07T06:00:00.000Z"); // 11:45 NPT

  const staffUsers = [
    { id: "fd-1", firstName: "Sita", lastName: "Front", email: "fd@test", role: "FRONT_DESK", branchId: "br-1", lastLoginAt: actionTime, branch: { id: "br-1", name: "Main" } },
    { id: "co-1", firstName: "Hari", lastName: "Counselor", email: "co@test", role: "COUNSELOR", branchId: "br-1", lastLoginAt: null, branch: { id: "br-1", name: "Main" } },
  ];

  const customPrisma = {
    user: { findMany: async () => staffUsers },
    communicationLog: {
      findMany: async () => [
        { id: "cl-1", authorId: "fd-1", channel: "PHONE", content: "Called", createdAt: actionTime, student: { id: "s1", firstName: "Raju", lastName: "KC" } },
      ],
    },
    pipelineStageHistory: {
      findMany: async () => [
        { id: "sh-1", changedById: "fd-1", stage: "LEAD", changedAt: actionTime, student: { id: "s1", firstName: "Raju", lastName: "KC", createdAt: actionTime } },
      ],
    },
    appointment: { findMany: async () => [] },
    document: { findMany: async () => [] },
    attendanceRecord: { findMany: async () => [] },
    classContent: { findMany: async () => [] },
    auditLog: {
      findMany: async () => [
        { id: "al-1", actorId: "fd-1", entity: "Payment", entityId: "p1", field: "payment_created", oldValue: "IELTS Fee", newValue: "15000", timestamp: actionTime },
      ],
    },
    class: { findMany: async () => [] },
    student: { findMany: async () => [], count: async () => 0 },
  };

  const daily = await getStaffDailyWork(IDENTITIES.SUPER_ADMIN, { date: dateStr }, { prismaClient: customPrisma });
  assert.equal(daily.date, dateStr);
  assert.equal(daily.summary.totalStaff, 2);
  assert.equal(daily.summary.activeToday, 1);
  assert.equal(daily.summary.noActivityToday, 1);
  assert.equal(daily.summary.totalFeesCollectedToday, 15000);

  const fd = daily.staff.find((s) => s.id === "fd-1");
  const co = daily.staff.find((s) => s.id === "co-1");
  assert.equal(fd.status, "ACTIVE");
  assert.equal(fd.metrics.leadsCreated, 1);
  assert.equal(fd.metrics.followUpsLogged, 1);
  assert.equal(fd.metrics.paymentsRecorded, 1);
  assert.equal(fd.metrics.feesCollectedAmount, 15000);
  assert.equal(fd.metrics.totalActions, 3);
  assert.equal(co.status, "NO_ACTIVITY");
  assert.equal(co.metrics.totalActions, 0);
});

test("getStaffPerformance computes role-aware scores and enforces admin RBAC", async () => {
  await assert.rejects(
    () => getStaffPerformance(IDENTITIES.COUNSELOR, { range: "30d" }),
    (err) => err.statusCode === 403
  );

  const cScore = calculateStaffPerformanceScore("COUNSELOR", {
    followUpsLogged: 15,
    conversionRate: 50,
    appointmentsCompleted: 5,
    appointmentsMissed: 0,
    overdueCount: 0,
  });
  assert.equal(cScore.score, 100);
  assert.equal(cScore.tier, "EXCELLENT");

  const penalized = calculateStaffPerformanceScore("TEACHER", {
    attendanceSessionsMarked: 2,
    avgClassAttendancePct: 50,
    materialsPosted: 0,
    overdueCount: 3,
  });
  assert.ok(penalized.score < 40);
  assert.equal(penalized.tier, "AT_RISK");
});

// ── Route-level HTTP RBAC Tests ───────────────────────────────────────────────

test("HTTP RBAC: new monitoring routes allow SUPER_ADMIN & BRANCH_ADMIN only", async (t) => {
  const app = express();
  app.use(express.json());
  app.use("/api/dashboard", dashboardRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({ success: false, code: err.code, message: err.message });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const base = `http://127.0.0.1:${addr.port}/api/dashboard`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const endpoints = [
    { method: "GET", path: "/staff-daily-work" },
    { method: "GET", path: "/staff-performance?range=30d" },
    { method: "POST", path: "/staff-monitoring/scan-alerts" },
    { method: "GET", path: "/staff-monitoring/reminders" },
    { method: "POST", path: "/staff-monitoring/reminders/send-now" },
  ];

  for (const ep of endpoints) {
    // Allowed admins
    for (const adminId of [IDENTITIES.SUPER_ADMIN, IDENTITIES.BRANCH_ADMIN]) {
      const res = await fetch(`${base}${ep.path}`, {
        method: ep.method,
        headers: {
          Authorization: `Bearer ${tokenFor(adminId)}`,
          "Content-Type": "application/json",
        },
        body: ep.method === "POST" ? JSON.stringify({}) : undefined,
      });
      assert.equal(res.status, 200, `${ep.method} ${ep.path} should allow ${adminId.role}`);
    }

    // Forbidden non-admins
    for (const nonAdmin of [IDENTITIES.FRONT_DESK, IDENTITIES.COUNSELOR, IDENTITIES.TEACHER, IDENTITIES.STUDENT]) {
      const res = await fetch(`${base}${ep.path}`, {
        method: ep.method,
        headers: {
          Authorization: `Bearer ${tokenFor(nonAdmin)}`,
          "Content-Type": "application/json",
        },
        body: ep.method === "POST" ? JSON.stringify({}) : undefined,
      });
      assert.equal(res.status, 403, `${ep.method} ${ep.path} must forbid ${nonAdmin.role}`);
    }
  }

  // PATCH /staff-monitoring/reminders/config must allow SUPER_ADMIN only (403 for BRANCH_ADMIN & non-admins)
  const cfgOk = await fetch(`${base}/staff-monitoring/reminders/config`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${tokenFor(IDENTITIES.SUPER_ADMIN)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(cfgOk.status, 200);

  for (const blocked of [IDENTITIES.BRANCH_ADMIN, IDENTITIES.FRONT_DESK, IDENTITIES.COUNSELOR]) {
    const cfgBlocked = await fetch(`${base}/staff-monitoring/reminders/config`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenFor(blocked)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(cfgBlocked.status, 403, `PATCH config must forbid ${blocked.role}`);
  }
});

test("getStaffDailyWork credits expanded Front Desk actions (edits, assignments, enrollments, appointments, fee updates) and detects ONLINE_NO_TASKS", async () => {
  const dateStr = "2026-12-14";
  const actionTime = new Date("2026-12-14T06:00:00.000Z"); // 11:45 NPT (Mon)

  const staffUsers = [
    { id: "fd-amisha", firstName: "Amisha", lastName: "Thapa", email: "amisha.thapa@dreamsky.com", role: "FRONT_DESK", branchId: "br-1", lastLoginAt: actionTime, branch: { id: "br-1", name: "Main" } },
    { id: "co-online", firstName: "Amit", lastName: "Dhodari", email: "amit.dhodari@dreamsky.com", role: "COUNSELOR", branchId: "br-1", lastLoginAt: actionTime, branch: { id: "br-1", name: "Main" } },
    { id: "te-internal", firstName: "EPT", lastName: "Teacher", email: "teacher@dreamsky.internal", role: "TEACHER", branchId: "br-1", lastLoginAt: null, branch: { id: "br-1", name: "Main" } },
  ];

  const customPrisma = {
    user: { findMany: async () => staffUsers },
    communicationLog: { findMany: async () => [] },
    pipelineStageHistory: {
      findMany: async () => [
        { id: "sh-1", changedById: "fd-amisha", stage: "PROSPECT", reasonCode: "ASSIGNED", changedAt: actionTime, student: { id: "stu-1", firstName: "Aarav", lastName: "KC", createdAt: new Date("2026-12-01T00:00:00Z") } },
      ],
    },
    appointment: { findMany: async () => [] },
    document: { findMany: async () => [] },
    attendanceRecord: { findMany: async () => [] },
    classContent: { findMany: async () => [] },
    auditLog: {
      findMany: async () => [
        { id: "al-1", actorId: "fd-amisha", entity: "Student", entityId: "stu-1", field: "profile_updated", newValue: "Aarav KC", timestamp: actionTime },
        { id: "al-2", actorId: "fd-amisha", entity: "Student", entityId: "stu-1", field: "LEAD_ASSIGNED", newValue: "co-online", timestamp: actionTime },
        { id: "al-3", actorId: "fd-amisha", entity: "Appointment", entityId: "appt-1", field: "appointment_scheduled", newValue: "COUNSELING — Aarav KC", timestamp: actionTime },
        { id: "al-4", actorId: "fd-amisha", entity: "Enrollment", entityId: "enr-1", field: "student_enrolled", oldValue: "cls-1", newValue: "stu-1", timestamp: actionTime },
        { id: "al-5", actorId: "fd-amisha", entity: "Payment", entityId: "pay-1", field: "payment_updated", newValue: "4000", timestamp: actionTime },
      ],
    },
    class: { findMany: async () => [] },
    student: { findMany: async () => [], count: async () => 0 },
  };

  const daily = await getStaffDailyWork(IDENTITIES.SUPER_ADMIN, { date: dateStr }, { prismaClient: customPrisma });
  const amisha = daily.staff.find((s) => s.id === "fd-amisha");
  const amit = daily.staff.find((s) => s.id === "co-online");
  const teacher = daily.staff.find((s) => s.id === "te-internal");

  assert.equal(amisha.status, "ACTIVE");
  assert.equal(amisha.onlineToday, true);
  assert.equal(amisha.hasValidEmail, true);
  assert.equal(amisha.metrics.profileUpdates, 1);
  assert.equal(amisha.metrics.leadsAssigned, 1); // deduped across stageHistory + auditLog
  assert.equal(amisha.metrics.appointmentsScheduled, 1);
  assert.equal(amisha.metrics.enrollmentsCreated, 1);
  assert.equal(amisha.metrics.otherActions, 1);
  assert.equal(amisha.metrics.totalActions, 5);

  assert.equal(amit.status, "ONLINE_NO_TASKS");
  assert.equal(amit.onlineToday, true);
  assert.equal(daily.summary.onlineOnlyToday, 1);

  assert.equal(teacher.status, "NO_ACTIVITY");
  assert.equal(teacher.hasValidEmail, false);
  assert.equal(isValidEmail("teacher@dreamsky.internal"), false);
});

test("runScheduledStaffReminders implements Option A (reminds idle with pending work, stops when active, deduplicates slot, skips Saturday, handles internal email)", async () => {
  // Saturday 2026-12-12 12:00 NPT -> outside schedule
  assert.equal(resolveActiveReminderSlot(new Date("2026-12-12T06:15:00.000Z")), null);
  // Monday 2026-12-14 11:15 NPT (05:30 UTC) -> slot 11:00
  const monMorning = new Date("2026-12-14T05:30:00.000Z");
  assert.equal(resolveActiveReminderSlot(monMorning), "11:00");

  const createdNotifs = [];
  const sentEmails = [];

  const staffUsers = [
    { id: "co-idle", firstName: "Amit", lastName: "Dhodari", email: "amit.dhodari@dreamsky.com", role: "COUNSELOR", branchId: "br-1", lastLoginAt: null, branch: { id: "br-1", name: "Main" } },
    { id: "fd-active", firstName: "Amisha", lastName: "Thapa", email: "amisha.thapa@dreamsky.com", role: "FRONT_DESK", branchId: "br-1", lastLoginAt: monMorning, branch: { id: "br-1", name: "Main" } },
    { id: "te-internal", firstName: "EPT", lastName: "Teacher", email: "teacher@dreamsky.internal", role: "TEACHER", branchId: "br-1", lastLoginAt: null, branch: { id: "br-1", name: "Main" } },
  ];

  const customPrisma = {
    auditLog: { findFirst: async () => null, findMany: async () => [{ id: "al-fd", actorId: "fd-active", entity: "Student", entityId: "s-fd", field: "profile_updated", newValue: "Raju", timestamp: monMorning }] },
    user: { findMany: async () => staffUsers },
    communicationLog: { findMany: async () => [] },
    pipelineStageHistory: { findMany: async () => [] },
    appointment: { findMany: async () => [] },
    document: { findMany: async () => [] },
    attendanceRecord: { findMany: async () => [] },
    classContent: { findMany: async () => [] },
    payment: { findMany: async () => [] },
    class: {
      findMany: async () => [
        {
          id: "cls-1",
          name: "IELTS Morning",
          teacherId: "te-internal",
          branchId: "br-1",
          createdAt: new Date("2026-12-01T00:00:00Z"),
          teacher: staffUsers[2],
          enrollments: [{ id: "e-1" }],
          attendanceRecords: [],
        },
      ],
    },
    student: {
      count: async () => 0,
      findMany: async () => [
        {
          id: "stu-assigned",
          firstName: "Bikash",
          lastName: "Rai",
          currentStage: "LEAD",
          assignedCounselorId: "co-idle",
          assignedCounselor: { ...staffUsers[0] },
          academicBackground: { leadStage: "ASSIGNED", branchId: "br-1" },
          createdAt: new Date("2026-12-10T00:00:00Z"),
          updatedAt: new Date("2026-12-10T00:00:00Z"),
          communicationLogs: [],
          appointments: [],
        },
      ],
    },
    notification: {
      findMany: async () => createdNotifs,
      create: async ({ data }) => {
        const row = { id: `notif-${createdNotifs.length + 1}`, createdAt: monMorning, ...data };
        createdNotifs.push(row);
        return row;
      },
    },
  };

  const firstRun = await runScheduledStaffReminders({
    trigger: "AUTO",
    now: monMorning,
    prismaClient: customPrisma,
    isEmailConfigured: () => true,
    emailSender: async (mail) => {
      sentEmails.push(mail);
      return { messageId: `msg-${sentEmails.length}` };
    },
  });

  assert.equal(firstRun.skipped, false);
  assert.equal(firstRun.slotLabel, "11:00");
  assert.equal(firstRun.skippedActiveToday, 1); // Amisha skipped because she logged work today
  assert.equal(firstRun.remindedCount, 2); // Amit (counselor) + EPT Teacher
  assert.equal(firstRun.emailsSent, 1); // Only Amit has deliverable email
  assert.equal(firstRun.skippedInvalidEmail, 1); // teacher@dreamsky.internal skipped cleanly
  assert.equal(sentEmails[0].to, "amit.dhodari@dreamsky.com");
  assert.equal(createdNotifs.length, 2);

  // Re-running within the same 11:00 slot deduplicates cleanly
  const dupRun = await runScheduledStaffReminders({
    trigger: "AUTO",
    now: new Date("2026-12-14T06:00:00.000Z"), // 11:45 NPT, still 11:00 slot
    prismaClient: customPrisma,
    isEmailConfigured: () => true,
    emailSender: async (mail) => {
      sentEmails.push(mail);
      return { messageId: "dup" };
    },
  });
  assert.equal(dupRun.remindedCount, 0);
  assert.equal(dupRun.skippedAlreadySent, 2);
  assert.equal(sentEmails.length, 1);

  // Next scheduled slot (14:30 NPT = 08:45 UTC) repeats reminder for staff STILL idle
  const afternoonRun = await runScheduledStaffReminders({
    trigger: "AUTO",
    now: new Date("2026-12-14T09:00:00.000Z"), // 14:45 NPT -> 14:30 slot
    prismaClient: customPrisma,
    isEmailConfigured: () => true,
    emailSender: async (mail) => {
      sentEmails.push(mail);
      return { messageId: `msg-${sentEmails.length}` };
    },
  });
  assert.equal(afternoonRun.slotLabel, "14:30");
  assert.equal(afternoonRun.remindedCount, 2);
  assert.equal(afternoonRun.emailsSent, 1);
  assert.equal(sentEmails.length, 2);
});

test("getMyActionQueue scopes to requested counselorId for SUPER_ADMIN dashboard preview", async () => {
  const { getMyActionQueue } = require("../services/staff-monitoring.service");
  let capturedStudentWheres = [];
  let capturedApptWhere = null;

  const customPrisma = {
    student: {
      findMany: async (args) => {
        capturedStudentWheres.push(args.where);
        return [];
      },
    },
    appointment: {
      findMany: async (args) => {
        capturedApptWhere = args.where;
        return [];
      },
    },
  };

  await getMyActionQueue(IDENTITIES.SUPER_ADMIN, {
    counselorId: "co-amit",
    prismaClient: customPrisma,
  });

  assert.equal(capturedStudentWheres.length, 3);
  assert.equal(capturedStudentWheres[0].assignedCounselorId, "co-amit");
  assert.equal(capturedStudentWheres[1].assignedCounselorId, "co-amit");
  assert.equal(capturedStudentWheres[2].assignedCounselorId, "co-amit");
  assert.equal(capturedApptWhere.counselorId, "co-amit");
});
