process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

// ─── In-memory relational store ────────────────────────────────────────────────
const store = {
  branches: new Map([
    ["br-1", { id: "br-1", name: "Chabahil Branch", isActive: true }],
    ["br-2", { id: "br-2", name: "Pokhara Branch", isActive: true }],
  ]),
  users: new Map([
    ["sa-1", { id: "sa-1", firstName: "Ashish", lastName: "Shrestha", role: "SUPER_ADMIN", status: "ACTIVE", branchId: "br-1" }],
    ["ba-1", { id: "ba-1", firstName: "Branch", lastName: "Admin", role: "BRANCH_ADMIN", status: "ACTIVE", branchId: "br-1" }],
    ["fd-1", { id: "fd-1", firstName: "Front", lastName: "Desk1", role: "FRONT_DESK", status: "ACTIVE", branchId: "br-1" }],
    ["fd-2", { id: "fd-2", firstName: "Front", lastName: "Desk2", role: "FRONT_DESK", status: "ACTIVE", branchId: "br-2" }],
    ["co-1", { id: "co-1", firstName: "Counselor", lastName: "One", role: "COUNSELOR", status: "ACTIVE", branchId: "br-1" }],
    ["t-1", { id: "t-1", firstName: "EPT", lastName: "Teacher1", role: "TEACHER", status: "ACTIVE", branchId: "br-1" }],
    ["t-nobr", { id: "t-nobr", firstName: "EPT", lastName: "TeacherNoBranch", role: "TEACHER", status: "ACTIVE", branchId: null }],
    ["stu-u1", { id: "stu-u1", firstName: "Stu", lastName: "User", role: "STUDENT", status: "ACTIVE", branchId: null, studentId: "stu-br1" }],
    ["ra-1", { id: "ra-1", firstName: "Ref", lastName: "Agent", role: "REFERRAL_AGENT", status: "ACTIVE", branchId: null }],
  ]),
  students: new Map([
    [
      "stu-br1",
      {
        id: "stu-br1",
        firstName: "Aarav",
        lastName: "Shrestha",
        email: "aarav@example.com",
        phone: "9800000001",
        currentStage: "LEAD",
        source: "WALK_IN",
        processingType: "SELF",
        partnerConsultancyId: null,
        assignedCounselorId: "co-1",
        referredByAgentId: null,
        academicBackground: { branchId: "br-1" },
        financialBackground: null,
        familyBackground: null,
        notes: "Seed branch 1 student",
        isActive: true,
        createdAt: new Date("2026-12-01T00:00:00Z"),
        updatedAt: new Date("2026-12-01T00:00:00Z"),
      },
    ],
    [
      "stu-br2",
      {
        id: "stu-br2",
        firstName: "Bina",
        lastName: "Gurung",
        email: "bina@example.com",
        phone: "9800000002",
        currentStage: "LEAD",
        source: "WALK_IN",
        processingType: "SELF",
        partnerConsultancyId: null,
        assignedCounselorId: null,
        referredByAgentId: null,
        academicBackground: { branchId: "br-2" },
        financialBackground: null,
        familyBackground: null,
        notes: "Seed branch 2 student",
        isActive: true,
        createdAt: new Date("2026-12-01T00:00:00Z"),
        updatedAt: new Date("2026-12-01T00:00:00Z"),
      },
    ],
  ]),
  classes: new Map([
    [
      "cls-ielts-1",
      {
        id: "cls-ielts-1",
        name: "IELTS Morning (07:00-08:00 AM)",
        subject: "IELTS",
        schedule: { timing: "07:00-08:00 AM", capacity: 2 },
        branchId: "br-1",
        teacherId: "t-nobr",
        isActive: true,
        createdAt: new Date(),
      },
    ],
    [
      "cls-pte-1",
      {
        id: "cls-pte-1",
        name: "PTE Morning (08:00-09:00 AM)",
        subject: "PTE",
        schedule: { timing: "08:00-09:00 AM", capacity: 10 },
        branchId: "br-1",
        teacherId: "t-1",
        isActive: true,
        createdAt: new Date(),
      },
    ],
  ]),
  enrollments: new Map([
    [
      "cls-ielts-1::stu-br1",
      {
        id: "enr-seed-1",
        classId: "cls-ielts-1",
        studentId: "stu-br1",
        enrolledAt: new Date("2026-12-02T00:00:00Z"),
      },
    ],
  ]),
  payments: new Map([
    [
      "pay-br1",
      {
        id: "pay-br1",
        studentId: "stu-br1",
        feeType: "Class Fee",
        totalAmount: 12000,
        currency: "NPR",
        status: "PARTIAL",
        createdAt: new Date("2026-12-02T00:00:00Z"),
        updatedAt: new Date("2026-12-02T00:00:00Z"),
      },
    ],
    [
      "pay-br2",
      {
        id: "pay-br2",
        studentId: "stu-br2",
        feeType: "Class Fee",
        totalAmount: 10000,
        currency: "NPR",
        status: "PENDING",
        createdAt: new Date("2026-12-02T00:00:00Z"),
        updatedAt: new Date("2026-12-02T00:00:00Z"),
      },
    ],
  ]),
  transactions: new Map([
    [
      "tx-seed-1",
      {
        id: "tx-seed-1",
        paymentId: "pay-br1",
        amount: 4000,
        method: "CASH",
        receiptNumber: "RCPT-001",
        paidAt: new Date("2026-12-02T00:00:00Z"),
        notes: "Initial installment",
      },
    ],
  ]),
  auditLogs: [],
  stageHistory: [],
};

let seq = 100;
const nextId = (prefix) => `${prefix}-${++seq}`;

function getJsonPath(obj, pathArr) {
  let cur = obj;
  for (const key of pathArr) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = cur[key];
  }
  return cur;
}

function matchesStudentWhere(student, where) {
  if (!where) return true;
  if (where.isActive !== undefined && student.isActive !== where.isActive) return false;
  if (where.assignedCounselorId !== undefined && student.assignedCounselorId !== where.assignedCounselorId) return false;
  if (where.currentStage !== undefined) {
    if (typeof where.currentStage === "string" && student.currentStage !== where.currentStage) return false;
    if (where.currentStage?.in && !where.currentStage.in.includes(student.currentStage)) return false;
    if (where.currentStage?.notIn && where.currentStage.notIn.includes(student.currentStage)) return false;
  }
  if (where.assignedCounselor?.branchId !== undefined) {
    const counselor = student.assignedCounselorId ? store.users.get(student.assignedCounselorId) : null;
    if (!counselor || counselor.branchId !== where.assignedCounselor.branchId) return false;
  }
  if (where.academicBackground) {
    if (where.academicBackground.path) {
      const val = getJsonPath(student.academicBackground, where.academicBackground.path);
      const target = where.academicBackground.equals;
      if (target && typeof target === "object" && target.constructor?.name === "AnyNull") {
        if (val !== undefined && val !== null) return false;
      } else if (val !== target) {
        return false;
      }
    } else if ("equals" in where.academicBackground) {
      const target = where.academicBackground.equals;
      if (target && typeof target === "object" && target.constructor?.name === "AnyNull") {
        if (student.academicBackground !== undefined && student.academicBackground !== null) return false;
      } else if (student.academicBackground !== target) {
        return false;
      }
    }
  }
  if (where.enrollments?.some?.class?.teacherId) {
    const teacherId = where.enrollments.some.class.teacherId;
    const hasMatch = Array.from(store.enrollments.values()).some((enr) => {
      if (enr.studentId !== student.id) return false;
      const cls = store.classes.get(enr.classId);
      return cls && cls.teacherId === teacherId;
    });
    if (!hasMatch) return false;
  }
  if (where.AND && Array.isArray(where.AND)) {
    for (const cond of where.AND) {
      if (!matchesStudentWhere(student, cond)) return false;
    }
  }
  if (where.OR && Array.isArray(where.OR)) {
    if (!where.OR.some((cond) => matchesStudentWhere(student, cond))) return false;
  }
  if (where.NOT) {
    if (matchesStudentWhere(student, where.NOT)) return false;
  }
  return true;
}

function hydrateStudent(student) {
  if (!student) return null;
  const assignedCounselor = student.assignedCounselorId ? store.users.get(student.assignedCounselorId) || null : null;
  const enrollments = Array.from(store.enrollments.values())
    .filter((e) => e.studentId === student.id)
    .map((e) => {
      const cls = store.classes.get(e.classId) || null;
      return {
        ...e,
        class: cls ? { ...cls } : null,
      };
    });
  return {
    ...student,
    partnerConsultancy: null,
    assignedCounselor: assignedCounselor
      ? {
          id: assignedCounselor.id,
          firstName: assignedCounselor.firstName,
          lastName: assignedCounselor.lastName,
          email: assignedCounselor.email || null,
          branchId: assignedCounselor.branchId ?? null,
        }
      : null,
    referredByAgent: null,
    enrollments,
  };
}

function hydratePayment(payment) {
  if (!payment) return null;
  const student = hydrateStudent(store.students.get(payment.studentId));
  const transactions = Array.from(store.transactions.values())
    .filter((t) => t.paymentId === payment.id)
    .sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
  return {
    ...payment,
    student,
    transactions,
  };
}

// ─── Stub Prisma & Email Service before requiring app/routes ───────────────────
const prismaPath = require.resolve("../prisma");
const mockPrisma = {
  branch: {
    findUnique: async ({ where }) => store.branches.get(where.id) || null,
  },
  user: {
    findUnique: async ({ where }) => store.users.get(where.id) || null,
    findMany: async ({ where }) => {
      const ids = where?.id?.in || [];
      return ids.map((id) => store.users.get(id)).filter(Boolean);
    },
  },
  student: {
    create: async ({ data }) => {
      const id = nextId("stu");
      const row = {
        id,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email ?? null,
        phone: data.phone ?? null,
        dateOfBirth: data.dateOfBirth ?? null,
        nationality: data.nationality ?? null,
        currentStage: data.currentStage || "LEAD",
        source: data.source ?? null,
        processingType: data.processingType || "SELF",
        partnerConsultancyId: data.partnerConsultancyId ?? null,
        assignedCounselorId: data.assignedCounselorId ?? null,
        referredByAgentId: data.referredByAgentId ?? null,
        academicBackground: data.academicBackground ?? null,
        financialBackground: null,
        familyBackground: null,
        notes: data.notes ?? null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.students.set(id, row);
      return hydrateStudent(row);
    },
    findFirst: async ({ where }) => {
      for (const s of store.students.values()) {
        if (where?.email && s.email === where.email) return hydrateStudent(s);
      }
      return null;
    },
    findUnique: async ({ where }) => {
      if (where?.id) return hydrateStudent(store.students.get(where.id));
      if (where?.email) {
        for (const s of store.students.values()) {
          if (s.email === where.email) return hydrateStudent(s);
        }
      }
      return null;
    },
    findMany: async ({ where, skip = 0, take = 500 } = {}) => {
      const matched = Array.from(store.students.values())
        .filter((s) => matchesStudentWhere(s, where))
        .map(hydrateStudent);
      return matched.slice(skip, skip + take);
    },
    count: async ({ where } = {}) => {
      return Array.from(store.students.values()).filter((s) => matchesStudentWhere(s, where)).length;
    },
    update: async ({ where, data }) => {
      const existing = store.students.get(where.id);
      if (!existing) throw new Error("Student not found");
      const updated = { ...existing, ...data, updatedAt: new Date() };
      store.students.set(where.id, updated);
      return hydrateStudent(updated);
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const [id, st] of store.students.entries()) {
        if (where?.id && st.id !== where.id) continue;
        if (where?.isActive !== undefined && st.isActive !== where.isActive) continue;
        store.students.set(id, { ...st, ...data, updatedAt: new Date() });
        count += 1;
      }
      return { count };
    },
  },
  pipelineStageHistory: {
    create: async ({ data }) => {
      const row = { id: nextId("psh"), ...data, changedAt: new Date() };
      store.stageHistory.push(row);
      return row;
    },
  },
  auditLog: {
    create: async ({ data }) => {
      const row = { id: nextId("aud"), ...data, createdAt: new Date() };
      store.auditLogs.push(row);
      return row;
    },
  },
  application: { count: async () => 0 },
  visaCase: { count: async () => 0 },
  commission: { count: async () => 0 },
  payment: {
    findMany: async ({ where, skip = 0, take = 100 } = {}) => {
      const matched = Array.from(store.payments.values())
        .filter((p) => {
          const st = store.students.get(p.studentId);
          if (!st) return false;
          if (where?.student && !matchesStudentWhere(st, where.student)) return false;
          return true;
        })
        .map(hydratePayment);
      return matched.slice(skip, skip + take);
    },
    count: async ({ where } = {}) => {
      return Array.from(store.payments.values()).filter((p) => {
        if (where?.studentId !== undefined && p.studentId !== where.studentId) return false;
        if (where?.status?.in && !where.status.in.includes(p.status)) return false;
        const st = store.students.get(p.studentId);
        return st && (!where?.student || matchesStudentWhere(st, where.student));
      }).length;
    },
    findUnique: async ({ where }) => hydratePayment(store.payments.get(where.id)),
    create: async ({ data }) => {
      const id = nextId("pay");
      const row = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
      store.payments.set(id, row);
      return row;
    },
    update: async ({ where, data }) => {
      const existing = store.payments.get(where.id);
      const updated = { ...existing, ...data, updatedAt: new Date() };
      store.payments.set(where.id, updated);
      return updated;
    },
    delete: async ({ where }) => {
      store.payments.delete(where.id);
      return { id: where.id };
    },
  },
  transaction: {
    create: async ({ data }) => {
      const id = nextId("tx");
      const row = { id, paidAt: new Date(), receiptNumber: `RCPT-${seq}`, ...data };
      store.transactions.set(id, row);
      return row;
    },
    findMany: async ({ where }) => {
      return Array.from(store.transactions.values()).filter((t) => t.paymentId === where.paymentId);
    },
    update: async ({ where, data }) => {
      const existing = store.transactions.get(where.id);
      const updated = { ...existing, ...data };
      store.transactions.set(where.id, updated);
      return updated;
    },
  },
  class: {
    findUnique: async ({ where }) => {
      const cls = store.classes.get(where.id);
      if (!cls) return null;
      return {
        ...cls,
        branch: store.branches.get(cls.branchId) || null,
        teacher: store.users.get(cls.teacherId) || null,
        enrollments: Array.from(store.enrollments.values())
          .filter((e) => e.classId === cls.id)
          .map((e) => ({ ...e, student: store.students.get(e.studentId) || null })),
      };
    },
    findMany: async ({ where } = {}) => {
      return Array.from(store.classes.values()).filter((c) => {
        if (where?.branchId && c.branchId !== where.branchId) return false;
        if (where?.teacherId && c.teacherId !== where.teacherId) return false;
        return true;
      });
    },
  },
  enrollment: {
    findUnique: async ({ where }) => {
      const key = `${where.classId_studentId.classId}::${where.classId_studentId.studentId}`;
      return store.enrollments.get(key) || null;
    },
    count: async ({ where }) => {
      return Array.from(store.enrollments.values()).filter((e) => {
        if (where?.classId !== undefined && e.classId !== where.classId) return false;
        if (where?.studentId !== undefined && e.studentId !== where.studentId) return false;
        if (where?.class?.isActive !== undefined) {
          const cls = store.classes.get(e.classId);
          if (!cls || cls.isActive !== where.class.isActive) return false;
        }
        return true;
      }).length;
    },
    create: async ({ data }) => {
      const row = { id: nextId("enr"), ...data, enrolledAt: new Date() };
      store.enrollments.set(`${data.classId}::${data.studentId}`, row);
      return row;
    },
    delete: async ({ where }) => {
      const key = `${where.classId_studentId.classId}::${where.classId_studentId.studentId}`;
      store.enrollments.delete(key);
      return { ok: true };
    },
  },
  $transaction: async (cb) => cb(mockPrisma),
  $executeRaw: async () => 1,
  $queryRaw: async (strings, ...values) => {
    const sqlText = strings.join("?");
    if (sqlText.includes('FROM "Class"')) {
      const clsId = values[0];
      const cls = store.classes.get(clsId);
      return cls ? [{ id: cls.id, schedule: cls.schedule }] : [];
    }
    // getOutstandingSummary queries (currencyRows or overall)
    const [actorRole, _r2, normalizedBranchId, _b2, _b3, _r3, _nbNull, actorId] = values;
    const isGrouped = sqlText.includes('GROUP BY NULLIF(TRIM(UPPER(p."currency"))');
    const matching = Array.from(store.payments.values()).filter((p) => {
      if (p.status === "CANCELLED") return false;
      const st = store.students.get(p.studentId);
      if (!st || !st.isActive) return false;
      const paid = Array.from(store.transactions.values())
        .filter((t) => t.paymentId === p.id)
        .reduce((s, t) => s + t.amount, 0);
      if (p.totalAmount - paid <= 0) return false;

      if (actorRole === "SUPER_ADMIN") return true;
      if ((actorRole === "FRONT_DESK" || actorRole === "TEACHER") && normalizedBranchId) {
        const counselor = st.assignedCounselorId ? store.users.get(st.assignedCounselorId) : null;
        const stBranch = counselor ? counselor.branchId : st.academicBackground?.branchId;
        return !stBranch || stBranch === normalizedBranchId;
      }
      if (actorRole === "TEACHER" && !normalizedBranchId) {
        return Array.from(store.enrollments.values()).some((enr) => {
          if (enr.studentId !== st.id) return false;
          const cls = store.classes.get(enr.classId);
          return cls && cls.teacherId === actorId;
        });
      }
      return false;
    });

    if (isGrouped) {
      const byCurr = new Map();
      for (const p of matching) {
        const curr = p.currency ? p.currency.trim().toUpperCase() : null;
        const paid = Array.from(store.transactions.values())
          .filter((t) => t.paymentId === p.id)
          .reduce((s, t) => s + t.amount, 0);
        const due = Math.max(0, p.totalAmount - paid);
        if (!byCurr.has(curr)) byCurr.set(curr, { currency: curr, records: 0, amount: 0, students: new Set() });
        const entry = byCurr.get(curr);
        entry.records += 1;
        entry.amount += due;
        entry.students.add(p.studentId);
      }
      return Array.from(byCurr.values()).map((e) => ({
        currency: e.currency,
        records: e.records,
        amount: e.amount,
        students: e.students.size,
      }));
    }

    return [
      {
        totalOutstandingRecords: matching.length,
        uniqueStudentsWithDues: new Set(matching.map((p) => p.studentId)).size,
      },
    ];
  },
};
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: mockPrisma };

const emailServicePath = require.resolve("../services/email.service");
let reminderEmailsSent = [];
require.cache[emailServicePath] = {
  id: emailServicePath,
  filename: emailServicePath,
  loaded: true,
  exports: {
    isValidEmail: (e) => typeof e === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()),
    sendFeeDueEmail: async (payload) => {
      reminderEmailsSent.push(payload);
      return { messageId: "mock-rem-1" };
    },
    sendWelcomeStudentEmail: async () => ({ skipped: true }),
    sendNotificationEmail: async () => ({ skipped: true }),
  },
};

const { signAccessToken } = require("../utils/jwt.util");
const paymentRoutes = require("../routes/payment.routes");
const studentRoutes = require("../routes/student.routes");
const classRoutes = require("../routes/class.routes");

const app = express();
app.use(express.json());
app.use("/api/payments", paymentRoutes);
app.use("/api/students", studentRoutes);
app.use("/api/classes", classRoutes);
app.use((err, _req, res, _next) => {
  res.status(err.statusCode || 500).json({
    success: false,
    code: err.code || "INTERNAL_ERROR",
    message: err.message || "Internal Server Error",
  });
});

let server;
let baseUrl;

function tokenFor(userId) {
  const u = store.users.get(userId);
  return signAccessToken({ id: u.id, userId: u.id, role: u.role, branchId: u.branchId });
}

async function apiReq(path, { method = "GET", userId, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenFor(userId)}`,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

test.before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ─── 1. Fees & Payments HTTP RBAC Matrix ──────────────────────────────────────
test("HTTP Fees RBAC: COUNSELOR and BRANCH_ADMIN are blocked (403) across all 7 payment endpoints", async () => {
  for (const deniedUser of ["co-1", "ba-1", "stu-u1", "ra-1"]) {
    const rList = await apiReq("/api/payments", { userId: deniedUser });
    assert.equal(rList.status, 403, `GET /api/payments must be 403 for ${deniedUser}`);

    const rSum = await apiReq("/api/payments/outstanding-summary", { userId: deniedUser });
    assert.equal(rSum.status, 403, `GET /api/payments/outstanding-summary must be 403 for ${deniedUser}`);

    const rCreate = await apiReq("/api/payments", {
      method: "POST",
      userId: deniedUser,
      body: { studentId: "stu-br1", feeCategory: "Class Fee", totalAmount: 5000 },
    });
    assert.equal(rCreate.status, 403, `POST /api/payments must be 403 for ${deniedUser}`);

    const rUpdate = await apiReq("/api/payments/pay-br1", {
      method: "PATCH",
      userId: deniedUser,
      body: { totalAmount: 13000 },
    });
    assert.equal(rUpdate.status, 403, `PATCH /api/payments/:id must be 403 for ${deniedUser}`);

    const rTx = await apiReq("/api/payments/pay-br1/transactions", {
      method: "POST",
      userId: deniedUser,
      body: { amount: 1000, paymentMethod: "Cash" },
    });
    assert.equal(rTx.status, 403, `POST /api/payments/:id/transactions must be 403 for ${deniedUser}`);

    const rRemind = await apiReq("/api/payments/pay-br1/remind", {
      method: "POST",
      userId: deniedUser,
    });
    assert.equal(rRemind.status, 403, `POST /api/payments/:id/remind must be 403 for ${deniedUser}`);

    const rDel = await apiReq("/api/payments/pay-br1", {
      method: "DELETE",
      userId: deniedUser,
    });
    assert.equal(rDel.status, 403, `DELETE /api/payments/:id must be 403 for ${deniedUser}`);
  }
});

test("HTTP Fees RBAC: EPT TEACHER has strict view-only access (200 on GET, 403 on all mutations/reminders)", async () => {
  for (const teacherId of ["t-1", "t-nobr"]) {
    const rList = await apiReq("/api/payments", { userId: teacherId });
    assert.equal(rList.status, 200);
    assert.equal(rList.json.data.length, 1);
    assert.equal(rList.json.data[0].id, "pay-br1");

    const rSum = await apiReq("/api/payments/outstanding-summary", { userId: teacherId });
    assert.equal(rSum.status, 200);
    assert.equal(rSum.json.data.totalOutstandingRecords, 1);
    assert.equal(rSum.json.data.totalOutstandingAmount, 8000);

    const rCreate = await apiReq("/api/payments", {
      method: "POST",
      userId: teacherId,
      body: { studentId: "stu-br1", feeCategory: "Class Fee", totalAmount: 5000 },
    });
    assert.equal(rCreate.status, 403);

    const rUpdate = await apiReq("/api/payments/pay-br1", {
      method: "PATCH",
      userId: teacherId,
      body: { totalAmount: 13000 },
    });
    assert.equal(rUpdate.status, 403);

    const rTx = await apiReq("/api/payments/pay-br1/transactions", {
      method: "POST",
      userId: teacherId,
      body: { amount: 1000, paymentMethod: "Cash" },
    });
    assert.equal(rTx.status, 403);

    const rRemind = await apiReq("/api/payments/pay-br1/remind", {
      method: "POST",
      userId: teacherId,
    });
    assert.equal(rRemind.status, 403);

    const rDel = await apiReq("/api/payments/pay-br1", {
      method: "DELETE",
      userId: teacherId,
    });
    assert.equal(rDel.status, 403);
  }
});

test("HTTP Fees RBAC: FRONT_DESK (branch-scoped) and SUPER_ADMIN (Ashish sir) manage fees & reminders end-to-end", async () => {
  // Branch 1 Front Desk sees only Branch 1 fees
  const fdList = await apiReq("/api/payments", { userId: "fd-1" });
  assert.equal(fdList.status, 200);
  assert.deepEqual(fdList.json.data.map((p) => p.id), ["pay-br1"]);

  // Front Desk creates payment for branch 1 student
  const fdCreate = await apiReq("/api/payments", {
    method: "POST",
    userId: "fd-1",
    body: { studentId: "stu-br1", feeCategory: "IELTS Fee", totalAmount: 15000, paidAmount: 5000, paymentMethod: "Fonepay" },
  });
  assert.equal(fdCreate.status, 201);
  assert.equal(fdCreate.json.data.dueAmount, 10000);
  const createdPayId = fdCreate.json.data.id;

  // Front Desk cannot delete (403), SUPER_ADMIN can delete uncollected record
  const fdDel = await apiReq(`/api/payments/${createdPayId}`, { method: "DELETE", userId: "fd-1" });
  assert.equal(fdDel.status, 403);

  // Front Desk sends reminder on pay-br1
  reminderEmailsSent = [];
  const fdRemind = await apiReq("/api/payments/pay-br1/remind", { method: "POST", userId: "fd-1" });
  assert.equal(fdRemind.status, 200);
  assert.equal(reminderEmailsSent.length, 1);

  // Super Admin sees both branches globally
  const saList = await apiReq("/api/payments", { userId: "sa-1" });
  assert.equal(saList.status, 200);
  assert.ok(saList.json.data.some((p) => p.id === "pay-br1"));
  assert.ok(saList.json.data.some((p) => p.id === "pay-br2"));

  // Super Admin creates uncollected fee and deletes it
  const saCreate = await apiReq("/api/payments", {
    method: "POST",
    userId: "sa-1",
    body: { studentId: "stu-br1", feeCategory: "Exam Fee", totalAmount: 25000, paidAmount: 0 },
  });
  assert.equal(saCreate.status, 201);
  const saDel = await apiReq(`/api/payments/${saCreate.json.data.id}`, { method: "DELETE", userId: "sa-1" });
  assert.equal(saDel.status, 200);
});

// ─── 2. IELTS & PTE Separate Leads + Class Enrollment Lifecycle ───────────────
test("HTTP IELTS & PTE Leads: create, separate filtering, update, branch-scoped enroll, trash, and restore", async () => {
  // 1. Front Desk creates an IELTS lead with blank email
  const createIelts = await apiReq("/api/students", {
    method: "POST",
    userId: "fd-1",
    body: {
      firstName: "Sita",
      lastName: "Rai",
      email: "",
      phone: "9811111111",
      source: "WALK_IN",
      currentStage: "LEAD",
      notes: "Class Enquiry: IELTS",
      academicBackground: {
        leadCategory: "IELTS",
        testPrepCourse: "IELTS",
        course: "IELTS",
        isClassOnly: true,
        serviceType: "CLASS_ONLY",
        preferredTiming: "07:00-08:00 AM",
      },
    },
  });
  assert.equal(createIelts.status, 201);
  const ieltsLeadId = createIelts.json.data.id;
  assert.equal(createIelts.json.data.leadCategory, "IELTS");
  assert.equal(createIelts.json.data.isClassOnly, true);
  assert.equal(createIelts.json.data.academicBackground.branchId, "br-1");

  // 2. Super Admin creates a PTE lead without passing destinationBranchId (falls back to currentUser.branchId)
  const createPte = await apiReq("/api/students", {
    method: "POST",
    userId: "sa-1",
    body: {
      firstName: "Rohan",
      lastName: "Magar",
      phone: "9822222222",
      source: "WALK_IN",
      currentStage: "LEAD",
      notes: "Class Enquiry: PTE",
      academicBackground: {
        leadCategory: "PTE",
        testPrepCourse: "PTE",
        course: "PTE",
        isClassOnly: true,
        serviceType: "CLASS_ONLY",
      },
    },
  });
  assert.equal(createPte.status, 201);
  const pteLeadId = createPte.json.data.id;
  assert.equal(createPte.json.data.leadCategory, "PTE");

  // 3. Separate listing by leadCategory
  const ieltsList = await apiReq("/api/students?stageIn=LEAD,PROSPECT&leadCategory=IELTS", { userId: "fd-1" });
  assert.equal(ieltsList.status, 200);
  assert.ok(ieltsList.json.data.students.some((s) => s.id === ieltsLeadId));
  assert.ok(!ieltsList.json.data.students.some((s) => s.id === pteLeadId));
  assert.ok(!ieltsList.json.data.students.some((s) => s.id === "stu-br1"));

  const pteList = await apiReq("/api/students?stageIn=LEAD,PROSPECT&leadCategory=PTE", { userId: "sa-1" });
  assert.equal(pteList.status, 200);
  assert.ok(pteList.json.data.students.some((s) => s.id === pteLeadId));
  assert.ok(!pteList.json.data.students.some((s) => s.id === ieltsLeadId));

  const consultancyList = await apiReq("/api/students?stageIn=LEAD,PROSPECT&leadCategory=CONSULTANCY", { userId: "fd-1" });
  assert.equal(consultancyList.status, 200);
  assert.ok(consultancyList.json.data.students.some((s) => s.id === "stu-br1"));
  assert.ok(!consultancyList.json.data.students.some((s) => s.id === ieltsLeadId));
  assert.ok(!consultancyList.json.data.students.some((s) => s.id === pteLeadId));

  // 4. Cross-branch Front Desk (fd-2) cannot enroll Branch 1 IELTS lead
  const crossEnroll = await apiReq("/api/classes/cls-ielts-1/enroll", {
    method: "POST",
    userId: "fd-2",
    body: { studentId: ieltsLeadId },
  });
  assert.equal(crossEnroll.status, 403);

  // 5. Same-branch Front Desk (fd-1) enrolls unassigned IELTS lead directly into IELTS batch
  const ownEnroll = await apiReq("/api/classes/cls-ielts-1/enroll", {
    method: "POST",
    userId: "fd-1",
    body: { studentId: ieltsLeadId },
  });
  assert.equal(ownEnroll.status, 201);

  // Enrollment now appears on GET /api/students for the IELTS lead
  const afterEnroll = await apiReq("/api/students?stageIn=LEAD,PROSPECT&leadCategory=IELTS", { userId: "fd-1" });
  const enrolledSita = afterEnroll.json.data.students.find((s) => s.id === ieltsLeadId);
  assert.equal(enrolledSita.enrollments.length, 1);
  assert.equal(enrolledSita.enrollments[0].classId, "cls-ielts-1");
  assert.equal(enrolledSita.enrollments[0].class.subject, "IELTS");

  // Duplicate enrollment rejected with 409
  const dupEnroll = await apiReq("/api/classes/cls-ielts-1/enroll", {
    method: "POST",
    userId: "fd-1",
    body: { studentId: ieltsLeadId },
  });
  assert.equal(dupEnroll.status, 409);

  // Capacity limit enforced (cls-ielts-1 capacity=2, now has stu-br1 + ieltsLeadId)
  const fullEnroll = await apiReq("/api/classes/cls-ielts-1/enroll", {
    method: "POST",
    userId: "fd-1",
    body: { studentId: pteLeadId },
  });
  assert.equal(fullEnroll.status, 409);

  // 6. Update, Trash, and Restore preserve leadCategory
  const updatePte = await apiReq(`/api/students/${pteLeadId}`, {
    method: "PUT",
    userId: "sa-1",
    body: { notes: "Updated PTE note" },
  });
  assert.equal(updatePte.status, 200);
  assert.equal(updatePte.json.data.leadCategory, "PTE");

  const trashPte = await apiReq(`/api/students/${pteLeadId}`, {
    method: "DELETE",
    userId: "fd-1",
    body: { reason: "Duplicate enquiry" },
  });
  assert.equal(trashPte.status, 200);

  const trashList = await apiReq("/api/students/trash?stageIn=LEAD,PROSPECT", { userId: "fd-1" });
  assert.equal(trashList.status, 200);
  const trashedRohan = trashList.json.data.students.find((s) => s.id === pteLeadId);
  assert.ok(trashedRohan);
  assert.equal(trashedRohan.leadCategory, "PTE");

  const restorePte = await apiReq(`/api/students/${pteLeadId}/restore`, {
    method: "PATCH",
    userId: "fd-1",
  });
  assert.equal(restorePte.status, 200);
  assert.equal(restorePte.json.data.isActive, true);

  const afterRestoreList = await apiReq("/api/students?stageIn=LEAD,PROSPECT&leadCategory=PTE", { userId: "fd-1" });
  assert.equal(afterRestoreList.status, 200);
  const restoredRohan = afterRestoreList.json.data.students.find((s) => s.id === pteLeadId);
  assert.ok(restoredRohan);
  assert.equal(restoredRohan.leadCategory, "PTE");
});
