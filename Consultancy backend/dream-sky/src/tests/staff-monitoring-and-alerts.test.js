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
      if (prop === "$disconnect" || prop === "$connect") return async () => {};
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
  ];

  for (const ep of endpoints) {
    // Allowed admins
    for (const adminId of [IDENTITIES.SUPER_ADMIN, IDENTITIES.BRANCH_ADMIN]) {
      const res = await fetch(`${base}${ep.path}`, {
        method: ep.method,
        headers: { Authorization: `Bearer ${tokenFor(adminId)}` },
      });
      assert.equal(res.status, 200, `${ep.method} ${ep.path} should allow ${adminId.role}`);
    }

    // Forbidden non-admins
    for (const nonAdmin of [IDENTITIES.FRONT_DESK, IDENTITIES.COUNSELOR, IDENTITIES.TEACHER, IDENTITIES.STUDENT]) {
      const res = await fetch(`${base}${ep.path}`, {
        method: ep.method,
        headers: { Authorization: `Bearer ${tokenFor(nonAdmin)}` },
      });
      assert.equal(res.status, 403, `${ep.method} ${ep.path} must forbid ${nonAdmin.role}`);
    }
  }
});
