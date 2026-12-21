process.env.NODE_ENV = "test";
process.env.DISABLE_OVERDUE_ESCALATION = "true";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const modelMethodOverrides = new Map();
const modelCache = new Map();

function makeDefaultModelProxy(model) {
  if (modelCache.has(model)) return modelCache.get(model);
  const proxy = new Proxy(
    {},
    {
      get: (_t, method) => {
        if (typeof method === "symbol" || method === "then") return undefined;
        const key = `${model}.${String(method)}`;
        if (modelMethodOverrides.has(key)) return modelMethodOverrides.get(key);
        return async () => {
          if (method === "count") return 0;
          if (method === "findMany" || method === "groupBy") return [];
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
const classService = require("../services/class.service");
const classReminderService = require("../services/class-reminder.service");
const classRoutes = require("../routes/class.routes");

const USERS = {
  SUPER_ADMIN: { id: "u-sa", userId: "u-sa", role: "SUPER_ADMIN", status: "ACTIVE", branchId: "br-1" },
  BRANCH_ADMIN: { id: "u-ba", userId: "u-ba", role: "BRANCH_ADMIN", status: "ACTIVE", branchId: "br-1" },
  FRONT_DESK: { id: "u-fd", userId: "u-fd", role: "FRONT_DESK", status: "ACTIVE", branchId: "br-1" },
  COUNSELOR: { id: "u-co", userId: "u-co", role: "COUNSELOR", status: "ACTIVE", branchId: "br-1" },
  TEACHER: { id: "u-te", userId: "u-te", role: "TEACHER", status: "ACTIVE", branchId: "br-1" },
  STUDENT: { id: "u-st", userId: "u-st", studentId: "stu-1", role: "STUDENT", status: "ACTIVE", branchId: "br-1" },
  REFERRAL_AGENT: { id: "u-ra", userId: "u-ra", role: "REFERRAL_AGENT", status: "ACTIVE", branchId: "br-1" },
};

function startTestServer() {
  const app = express();
  app.use(express.json());
  app.use("/api/classes", classRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({
      success: false,
      code: err.code || "INTERNAL_ERROR",
      message: err.message,
    });
  });

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function httpRequest(baseUrl, method, path, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload
            ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }
            : {}),
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => (raw += chunk));
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, body: json, raw });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test("computeConsecutiveAbsences counts consecutive absent class sessions across date gaps and resets on attendance", () => {
  // Gaps between dates simulate weekends/holidays — streak must NOT break
  assert.equal(
    classService.computeConsecutiveAbsences([
      { date: "2026-12-20", status: "ABSENT" },
      { date: "2026-12-17", status: "ABSENT" },
      { date: "2026-12-14", status: "ABSENT" },
      { date: "2026-12-10", status: "ABSENT" },
      { date: "2026-12-08", status: "PRESENT" },
    ]),
    4
  );

  // Stops on PRESENT, LATE, or EXCUSED
  assert.equal(
    classService.computeConsecutiveAbsences([
      { date: "2026-12-20", status: "ABSENT" },
      { date: "2026-12-19", status: "LATE" },
      { date: "2026-12-18", status: "ABSENT" },
    ]),
    1
  );
  assert.equal(
    classService.computeConsecutiveAbsences([
      { date: "2026-12-20", status: "ABSENT" },
      { date: "2026-12-19", status: "EXCUSED" },
      { date: "2026-12-18", status: "ABSENT" },
    ]),
    1
  );
  assert.equal(
    classService.computeConsecutiveAbsences([{ date: "2026-12-20", status: "PRESENT" }]),
    0
  );
});

test("markAttendance triggers Front Desk alert at 4 consecutive absences, deduplicates at 5, resets on PRESENT", async () => {
  const attendanceStore = [];
  const notifications = [];
  const enrollmentState = {
    id: "enr-1",
    classId: "cls-1",
    studentId: "stu-1",
    enrolledAt: new Date("2026-11-01"),
    courseDurationDays: 45,
    extendedUntil: null,
    reminder45DaySentAt: null,
    consecutiveAbsenceAlertedAt: null,
    lastConsecutiveAbsentCount: 0,
    student: { id: "stu-1", firstName: "Sita", lastName: "Rai", phone: "9841000111" },
  };
  const clazzRecord = {
    id: "cls-1",
    name: "IELTS Morning A",
    subject: "IELTS",
    branchId: "br-1",
    teacherId: "u-te",
    enrollments: [{ ...enrollmentState, student: enrollmentState.student }],
  };

  modelMethodOverrides.set("class.findUnique", async () => clazzRecord);
  modelMethodOverrides.set("enrollment.count", async () => 1);
  modelMethodOverrides.set("enrollment.findUnique", async () => ({ ...enrollmentState }));
  modelMethodOverrides.set("enrollment.update", async ({ data }) => {
    Object.assign(enrollmentState, data);
    return { ...enrollmentState };
  });
  modelMethodOverrides.set("user.findMany", async () => [
    { id: "u-fd", role: "FRONT_DESK", branchId: "br-1" },
  ]);
  modelMethodOverrides.set("notification.create", async ({ data }) => {
    const rec = { id: `notif-${notifications.length + 1}`, ...data };
    notifications.push(rec);
    return rec;
  });
  modelMethodOverrides.set("attendanceRecord.upsert", async ({ where, create, update }) => {
    const keyDate = where.classId_studentId_date.date.toISOString();
    const idx = attendanceStore.findIndex(
      (r) => r.classId === create.classId && r.studentId === create.studentId && r.date.toISOString() === keyDate
    );
    if (idx >= 0) {
      attendanceStore[idx] = { ...attendanceStore[idx], ...update };
      return attendanceStore[idx];
    }
    const rec = { id: `att-${attendanceStore.length + 1}`, ...create };
    attendanceStore.push(rec);
    return rec;
  });
  modelMethodOverrides.set("attendanceRecord.findMany", async ({ where }) => {
    return attendanceStore
      .filter((r) => r.classId === where.classId && (!where.studentId || r.studentId === where.studentId))
      .sort((a, b) => b.date - a.date);
  });

  try {
    // 3 consecutive absences (with date gaps) -> NO alert
    for (const d of ["2026-12-01", "2026-12-04", "2026-12-07"]) {
      await classService.markAttendance("cls-1", d, [{ studentId: "stu-1", status: "ABSENT" }], USERS.TEACHER);
    }
    assert.equal(notifications.length, 0);
    assert.equal(enrollmentState.lastConsecutiveAbsentCount, 3);
    assert.equal(enrollmentState.consecutiveAbsenceAlertedAt, null);

    // 4th consecutive absence -> triggers 1 Front Desk alert
    const res4 = await classService.markAttendance("cls-1", "2026-12-10", [{ studentId: "stu-1", status: "ABSENT" }], USERS.TEACHER);
    assert.equal(res4.alertsTriggered.length, 1);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].recipientUserId, "u-fd");
    assert.equal(notifications[0].payload.category, "CONSECUTIVE_ABSENCE_ALERT");
    assert.equal(notifications[0].payload.consecutiveAbsentCount, 4);
    assert.ok(enrollmentState.consecutiveAbsenceAlertedAt instanceof Date);

    // 5th consecutive absence -> STRICT DEDUPLICATION (no second notification)
    const res5 = await classService.markAttendance("cls-1", "2026-12-14", [{ studentId: "stu-1", status: "ABSENT" }], USERS.TEACHER);
    assert.equal(res5.alertsTriggered.length, 0);
    assert.equal(notifications.length, 1);
    assert.equal(enrollmentState.lastConsecutiveAbsentCount, 5);

    // Attending again resets streak and alert gate
    await classService.markAttendance("cls-1", "2026-12-16", [{ studentId: "stu-1", status: "PRESENT" }], USERS.TEACHER);
    assert.equal(enrollmentState.lastConsecutiveAbsentCount, 0);
    assert.equal(enrollmentState.consecutiveAbsenceAlertedAt, null);

    // getClassAttendance returns grouped sessions + accurate studentStats
    const attView = await classService.getClassAttendance("cls-1", {}, USERS.FRONT_DESK);
    assert.equal(attView.sessions.length, 6);
    assert.equal(attView.sessions[0].date, "2026-12-16");
    assert.equal(attView.studentStats[0].studentId, "stu-1");
    assert.equal(attView.studentStats[0].presentCount, 1);
    assert.equal(attView.studentStats[0].absentCount, 5);
    assert.equal(attView.studentStats[0].attendancePct, 17);
    assert.equal(attView.studentStats[0].consecutiveAbsentCount, 0);
  } finally {
    modelMethodOverrides.clear();
  }
});

test("classReminderService: 45-day scan triggers for IELTS/PTE only, is idempotent, and extendEnrollment re-arms reminder", async () => {
  const now = new Date("2026-12-21T10:00:00Z");
  const enrollments = [
    {
      id: "enr-ielts-due",
      classId: "cls-ielts",
      studentId: "stu-1",
      enrolledAt: new Date("2026-11-01T00:00:00Z"), // 50 days elapsed
      courseDurationDays: 45,
      extendedUntil: null,
      reminder45DaySentAt: null,
      lastConsecutiveAbsentCount: 0,
      student: { id: "stu-1", firstName: "Rohan", lastName: "Saha", phone: "9841111111", email: "r@ex.com" },
      class: { id: "cls-ielts", name: "IELTS Evening", subject: "IELTS", branchId: "br-1" },
    },
    {
      id: "enr-pte-fresh",
      classId: "cls-pte",
      studentId: "stu-2",
      enrolledAt: new Date("2026-12-01T00:00:00Z"), // 20 days elapsed
      courseDurationDays: 45,
      extendedUntil: null,
      reminder45DaySentAt: null,
      lastConsecutiveAbsentCount: 0,
      student: { id: "stu-2", firstName: "Mina", lastName: "KC", phone: "9842222222", email: "m@ex.com" },
      class: { id: "cls-pte", name: "PTE Morning", subject: "PTE", branchId: "br-1" },
    },
    {
      id: "enr-other-due",
      classId: "cls-eng",
      studentId: "stu-3",
      enrolledAt: new Date("2026-10-01T00:00:00Z"), // 81 days elapsed, NOT IELTS/PTE
      courseDurationDays: 45,
      extendedUntil: null,
      reminder45DaySentAt: null,
      lastConsecutiveAbsentCount: 0,
      student: { id: "stu-3", firstName: "Ram", lastName: "Thapa", phone: "9843333333", email: "ram@ex.com" },
      class: { id: "cls-eng", name: "Spoken English", subject: "General English", branchId: "br-1" },
    },
  ];
  const notifications = [];

  modelMethodOverrides.set("enrollment.findMany", async ({ where } = {}) => {
    return enrollments.filter((e) => {
      if (where?.reminder45DaySentAt === null && e.reminder45DaySentAt !== null) return false;
      if (where?.class?.branchId && e.class.branchId !== where.class.branchId) return false;
      return true;
    });
  });
  modelMethodOverrides.set("enrollment.findUnique", async ({ where }) => {
    return enrollments.find((e) => e.id === where.id) || null;
  });
  modelMethodOverrides.set("enrollment.update", async ({ where, data }) => {
    const target = enrollments.find((e) => e.id === where.id);
    Object.assign(target, data);
    return { ...target };
  });
  modelMethodOverrides.set("user.findMany", async () => [
    { id: "u-fd", role: "FRONT_DESK", branchId: "br-1" },
  ]);
  modelMethodOverrides.set("notification.create", async ({ data }) => {
    notifications.push(data);
    return { id: `n-${notifications.length}`, ...data };
  });
  modelMethodOverrides.set("auditLog.create", async () => ({ id: "aud-1" }));

  try {
    // First scan triggers ONLY for IELTS due enrollment
    const first = await classReminderService.scanAndNotify45DayReminders({ now });
    assert.equal(first.remindersTriggered, 1);
    assert.equal(first.notificationsCreated, 1);
    assert.equal(notifications[0].payload.category, "CLASS_45_DAY_REMINDER");
    assert.equal(notifications[0].payload.enrollmentId, "enr-ielts-due");
    assert.ok(enrollments[0].reminder45DaySentAt instanceof Date);
    assert.equal(enrollments[1].reminder45DaySentAt, null);
    assert.equal(enrollments[2].reminder45DaySentAt, null);

    // Second scan is strictly idempotent (0 new notifications)
    const second = await classReminderService.scanAndNotify45DayReminders({ now });
    assert.equal(second.remindersTriggered, 0);
    assert.equal(second.notificationsCreated, 0);
    assert.equal(notifications.length, 1);

    // Extend by +30 days clears reminder45DaySentAt and pushes extendedUntil forward
    const ext = await classReminderService.extendEnrollment(
      "enr-ielts-due",
      { extendDays: 30 },
      USERS.FRONT_DESK,
      { now }
    );
    assert.equal(ext.courseDurationDays, 75);
    assert.equal(ext.reminder45DaySentAt, null);
    assert.ok(new Date(ext.effectiveEndDate) > now);

    // Disallowed roles cannot extend
    await assert.rejects(
      () => classReminderService.extendEnrollment("enr-ielts-due", { extendDays: 15 }, USERS.COUNSELOR, { now }),
      (err) => err.statusCode === 403
    );

    // Invalid past extendedUntil rejected
    await assert.rejects(
      () =>
        classReminderService.extendEnrollment(
          "enr-ielts-due",
          { extendedUntil: "2020-01-01" },
          USERS.FRONT_DESK,
          { now }
        ),
      (err) => err.statusCode === 400
    );
  } finally {
    modelMethodOverrides.clear();
  }
});

test("HTTP RBAC loopback: /front-desk-alerts, /enrollments/:id/extend, and /:classId/attendance", async () => {
  modelMethodOverrides.set("user.findUnique", async ({ where }) => {
    const found = Object.values(USERS).find((u) => u.id === where.id);
    return found ? { id: found.id, role: found.role, status: found.status, branchId: found.branchId } : null;
  });
  modelMethodOverrides.set("enrollment.findMany", async () => []);
  modelMethodOverrides.set("enrollment.findUnique", async ({ where }) => {
    if (where.id === "enr-br1") {
      return {
        id: "enr-br1",
        classId: "cls-1",
        studentId: "stu-1",
        enrolledAt: new Date("2026-10-01"),
        courseDurationDays: 45,
        extendedUntil: null,
        reminder45DaySentAt: new Date(),
        class: { id: "cls-1", name: "IELTS A", subject: "IELTS", branchId: "br-1" },
        student: { id: "stu-1", firstName: "Sita", lastName: "Rai", phone: "9841000000" },
      };
    }
    return null;
  });
  modelMethodOverrides.set("enrollment.update", async ({ where, data }) => ({
    id: where.id,
    enrolledAt: new Date("2026-10-01"),
    ...data,
  }));
  modelMethodOverrides.set("class.findUnique", async () => ({
    id: "cls-1",
    name: "IELTS A",
    subject: "IELTS",
    branchId: "br-1",
    teacherId: "u-te",
    enrollments: [{ studentId: "stu-1", student: { id: "stu-1", firstName: "Sita", lastName: "Rai" } }],
  }));
  modelMethodOverrides.set("attendanceRecord.findMany", async () => []);
  modelMethodOverrides.set("auditLog.create", async () => ({ id: "aud-http" }));

  const { server, baseUrl } = await startTestServer();
  try {
    for (const role of ["SUPER_ADMIN", "BRANCH_ADMIN", "FRONT_DESK"]) {
      const token = signAccessToken({ userId: USERS[role].id, role });
      const alertsRes = await httpRequest(baseUrl, "GET", "/api/classes/front-desk-alerts", { token });
      assert.equal(alertsRes.status, 200, `${role} should access /front-desk-alerts`);

      const extRes = await httpRequest(baseUrl, "PATCH", "/api/classes/enrollments/enr-br1/extend", {
        token,
        body: { extendDays: 15 },
      });
      assert.equal(extRes.status, 200, `${role} should extend own-branch enrollment`);
    }

    for (const role of ["COUNSELOR", "TEACHER", "STUDENT", "REFERRAL_AGENT"]) {
      const token = signAccessToken({ userId: USERS[role].id, role });
      const alertsRes = await httpRequest(baseUrl, "GET", "/api/classes/front-desk-alerts", { token });
      assert.equal(alertsRes.status, 403, `${role} must receive 403 on /front-desk-alerts`);

      const extRes = await httpRequest(baseUrl, "PATCH", "/api/classes/enrollments/enr-br1/extend", {
        token,
        body: { extendDays: 15 },
      });
      assert.equal(extRes.status, 403, `${role} must receive 403 on extend endpoint`);
    }

    // GET /:classId/attendance works for teacher, front desk, enrolled student (and denies non-enrolled student)
    for (const role of ["FRONT_DESK", "TEACHER", "STUDENT"]) {
      const payload =
        role === "STUDENT"
          ? { userId: USERS[role].id, studentId: USERS[role].studentId, role }
          : { userId: USERS[role].id, role };
      const token = signAccessToken(payload);
      const attRes = await httpRequest(baseUrl, "GET", "/api/classes/cls-1/attendance", { token });
      assert.equal(attRes.status, 200, `${role} should access class attendance`);
    }

    const otherStudentToken = signAccessToken({ userId: USERS.STUDENT.id, studentId: "stu-other", role: "STUDENT" });
    const deniedStudentRes = await httpRequest(baseUrl, "GET", "/api/classes/cls-1/attendance", { token: otherStudentToken });
    assert.equal(deniedStudentRes.status, 403, "Non-enrolled student must receive 403 on class attendance");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    modelMethodOverrides.clear();
  }
});
