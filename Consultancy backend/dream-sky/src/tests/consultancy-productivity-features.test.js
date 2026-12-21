process.env.NODE_ENV = "test";
process.env.DISABLE_OVERDUE_ESCALATION = "true";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const authUsers = new Map();
const modelCache = new Map();
const modelMethodOverrides = new Map();

function makeDefaultModelProxy(model) {
  if (modelCache.has(model)) return modelCache.get(model);
  const proxy = new Proxy(
    {},
    {
      get: (_t, method) => {
        if (typeof method === "symbol" || method === "then") return undefined;
        const key = `${model}.${String(method)}`;
        if (modelMethodOverrides.has(key)) return modelMethodOverrides.get(key);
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
const studentRoutes = require("../routes/student.routes");
const { checkDuplicateStudent } = require("../services/student.service");
const { getMyActionQueue, nudgeStaffMember } = require("../services/staff-monitoring.service");

const IDENTITIES = {
  SUPER_ADMIN: { id: "sa-1", role: "SUPER_ADMIN", branchId: null, firstName: "Ashish", lastName: "Admin" },
  BRANCH_ADMIN: { id: "ba-1", role: "BRANCH_ADMIN", branchId: "br-1", firstName: "Bikash", lastName: "Manager" },
  FRONT_DESK: { id: "fd-1", role: "FRONT_DESK", branchId: "br-1", firstName: "Sita", lastName: "Desk" },
  COUNSELOR: { id: "co-1", role: "COUNSELOR", branchId: "br-1", firstName: "Hari", lastName: "Counselor" },
  TEACHER: { id: "te-1", role: "TEACHER", branchId: "br-1", firstName: "Meena", lastName: "Teacher" },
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

test("checkDuplicateStudent normalizes phone/email, hides synthetic @no-email.internal, and enforces branch isolation", async () => {
  const dbRows = [
    {
      id: "stu-1",
      firstName: "Aarav",
      lastName: "Shrestha",
      phone: "+977-9841000001",
      email: "lead.abc@no-email.internal",
      currentStage: "LEAD",
      isActive: true,
      academicBackground: { branchId: "br-1", leadStage: "FOLLOW_UP" },
      assignedCounselor: { id: "co-1", firstName: "Hari", lastName: "Counselor", branchId: "br-1" },
    },
    {
      id: "stu-2",
      firstName: "Priya",
      lastName: "KC",
      phone: "9800000002",
      email: "priya@example.com",
      currentStage: "PROSPECT",
      isActive: true,
      academicBackground: { branchId: "br-2", leadStage: "NEW" },
      assignedCounselor: null,
    },
  ];

  const customPrisma = {
    student: {
      findMany: async ({ where }) => {
        // Check if branch filter exists in AND array
        const hasBranchFilter = JSON.stringify(where).includes("br-1");
        return hasBranchFilter ? dbRows.filter((r) => r.academicBackground.branchId === "br-1") : dbRows;
      },
    },
  };

  // Matches +977-9841000001 when user types 9841000001
  const res1 = await checkDuplicateStudent(
    { phone: "9841000001" },
    IDENTITIES.FRONT_DESK,
    { prismaClient: customPrisma }
  );
  assert.equal(res1.hasDuplicate, true);
  assert.equal(res1.matches.length, 1);
  assert.equal(res1.matches[0].id, "stu-1");
  assert.equal(res1.matches[0].matchedBy, "phone");
  assert.equal(res1.matches[0].email, null, "Synthetic internal email must be hidden");

  // Synthetic @no-email.internal query returns empty cleanly
  const resSynthetic = await checkDuplicateStudent(
    { email: "lead.abc@no-email.internal" },
    IDENTITIES.SUPER_ADMIN,
    { prismaClient: customPrisma }
  );
  assert.equal(resSynthetic.hasDuplicate, false);

  // Branch user cannot see br-2 duplicate
  const resCrossBranch = await checkDuplicateStudent(
    { email: "priya@example.com" },
    IDENTITIES.FRONT_DESK,
    { prismaClient: customPrisma }
  );
  assert.equal(resCrossBranch.hasDuplicate, false);
});

test("getMyActionQueue prioritizes overdue items, today's follow-ups/appointments, and uncontacted leads", async () => {
  const now = new Date("2026-12-07T07:00:00.000Z"); // 12:45 NPT on 2026-12-07
  const customPrisma = {
    student: {
      findMany: async ({ where }) => {
        if (where.communicationLogs?.none) {
          return [
            {
              id: "stu-new",
              firstName: "Nabin",
              lastName: "Tamang",
              phone: "9811111111",
              email: "lead.xyz@no-email.internal",
              currentStage: "LEAD",
              createdAt: new Date("2026-12-06T08:00:00.000Z"),
            },
          ];
        }
        return [
          {
            id: "stu-overdue",
            firstName: "Sita",
            lastName: "Rai",
            phone: "9822222222",
            email: "sita@example.com",
            currentStage: "PROSPECT",
            communicationLogs: [
              {
                id: "cl-1",
                channel: "PHONE",
                createdAt: new Date("2026-12-05T08:00:00.000Z"),
                nextFollowUpAt: new Date("2026-12-06T08:00:00.000Z"),
              },
            ],
          },
          {
            id: "stu-today",
            firstName: "Ramesh",
            lastName: "Karki",
            phone: "9833333333",
            email: "ramesh@example.com",
            currentStage: "ENROLLED",
            communicationLogs: [
              {
                id: "cl-2",
                channel: "WHATSAPP",
                createdAt: new Date("2026-12-06T10:00:00.000Z"),
                nextFollowUpAt: new Date("2026-12-07T09:00:00.000Z"),
              },
            ],
          },
        ];
      },
    },
    appointment: {
      findMany: async () => [
        {
          id: "appt-1",
          datetime: new Date("2026-12-07T08:00:00.000Z"),
          type: "INITIAL_CONSULTATION",
          meetingMode: "OFFICE",
          studentId: "stu-today",
          student: {
            id: "stu-today",
            firstName: "Ramesh",
            lastName: "Karki",
            phone: "9833333333",
            email: "ramesh@example.com",
            currentStage: "ENROLLED",
          },
        },
      ],
    },
  };

  const queue = await getMyActionQueue(IDENTITIES.COUNSELOR, { now, prismaClient: customPrisma });
  assert.equal(queue.counts.total, 4);
  assert.equal(queue.counts.overdueFollowUps, 1);
  assert.equal(queue.counts.todaysFollowUps, 1);
  assert.equal(queue.counts.todaysAppointments, 1);
  assert.equal(queue.counts.uncontactedLeads, 1);
  assert.equal(queue.items[0].itemType, "OVERDUE_FOLLOW_UP");
  assert.equal(queue.items[queue.items.length - 1].email, null, "Synthetic email stripped in queue");

  await assert.rejects(
    () => getMyActionQueue(IDENTITIES.TEACHER, { now, prismaClient: customPrisma }),
    (err) => err.statusCode === 403
  );
});

test("nudgeStaffMember notifies target staff or Front Desk branch and enforces cross-branch & non-admin RBAC", async () => {
  const notifications = [];
  const audits = [];
  const customUsers = {
    "co-1": { id: "co-1", firstName: "Hari", lastName: "Counselor", email: "hari@test", role: "COUNSELOR", branchId: "br-1", status: "ACTIVE" },
    "co-2": { id: "co-2", firstName: "Kiran", lastName: "Other", email: "kiran@test", role: "COUNSELOR", branchId: "br-2", status: "ACTIVE" },
    "fd-1": { id: "fd-1", firstName: "Sita", lastName: "Desk", email: "sita@test", role: "FRONT_DESK", branchId: "br-1", status: "ACTIVE" },
  };

  const customPrisma = {
    user: {
      findUnique: async ({ where }) => customUsers[where.id] || null,
      findMany: async ({ where }) => Object.values(customUsers).filter((u) => u.role === where.role && (!where.branchId || u.branchId === where.branchId)),
    },
    notification: {
      create: async ({ data }) => {
        notifications.push(data);
        return { id: `n-${notifications.length}`, ...data };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        audits.push(data);
        return data;
      },
    },
  };

  // Super Admin nudges specific counselor
  const res1 = await nudgeStaffMember(
    IDENTITIES.SUPER_ADMIN,
    { staffUserId: "co-1", studentId: "stu-1", studentName: "Aarav", taskType: "OVERDUE_FOLLOW_UP" },
    { prismaClient: customPrisma, isEmailConfigured: () => false }
  );
  assert.equal(res1.notifiedCount, 1);
  assert.equal(notifications[0].payload.category, "ADMIN_NUDGE");
  assert.equal(audits.length, 1);

  // Super Admin nudges unassigned Front Desk task in br-1
  const res2 = await nudgeStaffMember(
    IDENTITIES.SUPER_ADMIN,
    { branchId: "br-1", studentId: "stu-2", studentName: "Walk-in Lead" },
    { prismaClient: customPrisma, isEmailConfigured: () => false }
  );
  assert.equal(res2.notifiedCount, 1);
  assert.equal(res2.recipients[0].id, "fd-1");

  // Branch Admin cannot nudge counselor in another branch
  await assert.rejects(
    () =>
      nudgeStaffMember(
        IDENTITIES.BRANCH_ADMIN,
        { staffUserId: "co-2", studentName: "Other" },
        { prismaClient: customPrisma, isEmailConfigured: () => false }
      ),
    (err) => err.statusCode === 403
  );

  // Counselor cannot nudge
  await assert.rejects(
    () =>
      nudgeStaffMember(
        IDENTITIES.COUNSELOR,
        { staffUserId: "co-1", studentName: "Self" },
        { prismaClient: customPrisma, isEmailConfigured: () => false }
      ),
    (err) => err.statusCode === 403
  );
});

test("HTTP RBAC: /check-duplicate, /action-queue, and /staff-monitoring/nudge", async (t) => {
  const app = express();
  app.use(express.json());
  app.use("/api/students", studentRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({ success: false, code: err.code, message: err.message });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const base = `http://127.0.0.1:${addr.port}/api`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  // /students/check-duplicate must NOT be shadowed by /:id and must allow FRONT_DESK/COUNSELOR/ADMINS while blocking TEACHER/STUDENT
  for (const allowed of [IDENTITIES.SUPER_ADMIN, IDENTITIES.BRANCH_ADMIN, IDENTITIES.FRONT_DESK, IDENTITIES.COUNSELOR]) {
    const res = await fetch(`${base}/students/check-duplicate?phone=9841000001`, {
      headers: { Authorization: `Bearer ${tokenFor(allowed)}` },
    });
    assert.equal(res.status, 200, `${allowed.role} should be allowed on /students/check-duplicate`);
  }
  for (const denied of [IDENTITIES.TEACHER, IDENTITIES.STUDENT]) {
    const res = await fetch(`${base}/students/check-duplicate?phone=9841000001`, {
      headers: { Authorization: `Bearer ${tokenFor(denied)}` },
    });
    assert.equal(res.status, 403, `${denied.role} must be blocked on /students/check-duplicate`);
  }

  // /dashboard/action-queue allows FRONT_DESK & COUNSELOR & ADMINS, blocks TEACHER & STUDENT
  for (const allowed of [IDENTITIES.FRONT_DESK, IDENTITIES.COUNSELOR, IDENTITIES.SUPER_ADMIN]) {
    const res = await fetch(`${base}/dashboard/action-queue`, {
      headers: { Authorization: `Bearer ${tokenFor(allowed)}` },
    });
    assert.equal(res.status, 200, `${allowed.role} should be allowed on /dashboard/action-queue`);
  }
  for (const denied of [IDENTITIES.TEACHER, IDENTITIES.STUDENT]) {
    const res = await fetch(`${base}/dashboard/action-queue`, {
      headers: { Authorization: `Bearer ${tokenFor(denied)}` },
    });
    assert.equal(res.status, 403, `${denied.role} must be blocked on /dashboard/action-queue`);
  }

  // /dashboard/staff-monitoring/nudge allows Admins only (blocks FRONT_DESK & COUNSELOR)
  for (const denied of [IDENTITIES.FRONT_DESK, IDENTITIES.COUNSELOR, IDENTITIES.TEACHER]) {
    const res = await fetch(`${base}/dashboard/staff-monitoring/nudge`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenFor(denied)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ studentName: "Test" }),
    });
    assert.equal(res.status, 403, `${denied.role} must be blocked on /dashboard/staff-monitoring/nudge`);
  }
});

test("getMyActionQueue separates missedAppointments from todaysAppointments and includes INACTIVE_ASSIGNED_LEAD", async () => {
  const now = new Date("2026-12-07T07:00:00.000Z");
  const customPrisma = {
    student: {
      findMany: async ({ where }) => {
        if (where.communicationLogs?.none) return [];
        if (where.updatedAt?.lt) {
          return [
            {
              id: "stu-inactive",
              firstName: "Bina",
              lastName: "Gurung",
              phone: "9841000099",
              email: "bina@example.com",
              currentStage: "PROSPECT",
              updatedAt: new Date("2026-12-04T00:00:00.000Z"),
              communicationLogs: [{ id: "cl-old", createdAt: new Date("2026-12-04T00:00:00.000Z") }],
            },
          ];
        }
        return [
          {
            id: "stu-overdue",
            firstName: "Sita",
            lastName: "Rai",
            phone: "9822222222",
            email: "sita@example.com",
            currentStage: "PROSPECT",
            updatedAt: new Date("2026-12-05T08:00:00.000Z"),
            communicationLogs: [
              {
                id: "cl-1",
                channel: "PHONE",
                createdAt: new Date("2026-12-05T08:00:00.000Z"),
                nextFollowUpAt: new Date("2026-12-06T08:00:00.000Z"),
              },
            ],
          },
        ];
      },
    },
    appointment: {
      findMany: async () => [
        {
          id: "appt-missed",
          datetime: new Date("2026-12-07T05:00:00.000Z"),
          type: "INITIAL_CONSULTATION",
          meetingMode: "OFFICE",
          studentId: "stu-m",
          student: { id: "stu-m", firstName: "Missed", lastName: "One", phone: "9801", email: null, currentStage: "LEAD" },
        },
        {
          id: "appt-today",
          datetime: new Date("2026-12-07T09:00:00.000Z"),
          type: "DOCUMENT_REVIEW",
          meetingMode: "ONLINE",
          studentId: "stu-t",
          student: { id: "stu-t", firstName: "Upcoming", lastName: "One", phone: "9802", email: null, currentStage: "ENROLLED" },
        },
      ],
    },
  };

  const queue = await getMyActionQueue(IDENTITIES.COUNSELOR, { now, prismaClient: customPrisma });
  assert.equal(queue.counts.total, 4);
  assert.equal(queue.counts.overdueFollowUps, 1);
  assert.equal(queue.counts.missedAppointments, 1);
  assert.equal(queue.counts.overdueTotal, 2);
  assert.equal(queue.counts.todaysAppointments, 1, "Missed appointment must not be double-counted in todaysAppointments");
  assert.equal(queue.counts.inactiveLeads, 1);
  assert.ok(queue.items.some((i) => i.itemType === "INACTIVE_ASSIGNED_LEAD" && i.studentId === "stu-inactive"));
});

test("getCounselorSummary returns studentId on upcomingFollowUps, filters active students, and computes leadStageBreakdown", async () => {
  const { getCounselorSummary } = require("../controllers/dashboard.controller");
  let capturedFollowUpWhere = null;

  modelMethodOverrides.set("student.count", async ({ where }) =>
    where.isActive === false ? 0 : where.currentStage === "LEAD" ? 2 : where.currentStage === "PROSPECT" ? 1 : 0
  );
  modelMethodOverrides.set("student.findMany", async () => [
    { currentStage: "LEAD", academicBackground: { leadStage: "FOLLOW_UP" } },
    { currentStage: "LEAD", academicBackground: { leadStage: "INTERESTED" } },
    { currentStage: "PROSPECT", academicBackground: { leadStage: "ASSIGNED" } },
  ]);
  modelMethodOverrides.set("communicationLog.findMany", async ({ where }) => {
    capturedFollowUpWhere = where;
    return [
      {
        id: "fu-1",
        studentId: "stu-active-1",
        content: "Call about SOP",
        nextFollowUpAt: new Date("2026-12-10T10:00:00.000Z"),
        student: { id: "stu-active-1", firstName: "Asha", lastName: "Thapa" },
      },
    ];
  });
  modelMethodOverrides.set("commission.findMany", async () => []);

  try {
    let payload = null;
    const req = { user: { id: "co-1", userId: "co-1", role: "COUNSELOR", branchId: "br-1" }, query: {} };
    const res = { status: () => res, json: (body) => { payload = body; return res; } };
    await getCounselorSummary(req, res);

    assert.equal(capturedFollowUpWhere?.student?.isActive, true, "upcomingFollowUps must exclude trashed students");
    assert.ok(Array.isArray(capturedFollowUpWhere?.OR), "upcomingFollowUps must include assigned students' logs");
    assert.equal(payload.data.upcomingFollowUps[0].studentId, "stu-active-1");
    assert.deepEqual(
      payload.data.leadStageBreakdown.sort((a, b) => a.stage.localeCompare(b.stage)),
      [
        { stage: "assigned", count: 1 },
        { stage: "follow_up", count: 1 },
        { stage: "interested", count: 1 },
      ]
    );
  } finally {
    modelMethodOverrides.delete("student.count");
    modelMethodOverrides.delete("student.findMany");
    modelMethodOverrides.delete("communicationLog.findMany");
    modelMethodOverrides.delete("commission.findMany");
  }
});
