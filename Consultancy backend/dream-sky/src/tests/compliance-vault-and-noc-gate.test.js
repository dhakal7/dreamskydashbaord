process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-compliance-vault-phase2";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-jwt-refresh-compliance-vault-phase2";
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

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
        return async (fnOrArr) =>
          typeof fnOrArr === "function" ? fnOrArr(mockGlobalPrisma) : Promise.all(fnOrArr);
      }
      return makeDefaultModelProxy(String(prop));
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
const { authorizeDisposableSession, revokeDisposableSession } = require("../middleware/api-mutation-gate");

const documentService = require("../services/document.service");
const documentExpiryService = require("../services/document-expiry.service");
const visaService = require("../services/visa.service");
const { validateVerify } = require("../validators/document.validator");
const app = require("../app");

const USERS = {
  SUPER_ADMIN: { id: "u-sa", userId: "u-sa", role: "SUPER_ADMIN", status: "ACTIVE", branchId: "b-1" },
  BRANCH_ADMIN: { id: "u-ba", userId: "u-ba", role: "BRANCH_ADMIN", status: "ACTIVE", branchId: "b-1" },
  COUNSELOR: { id: "u-co", userId: "u-co", role: "COUNSELOR", status: "ACTIVE", branchId: "b-1" },
  FRONT_DESK: { id: "u-fd", userId: "u-fd", role: "FRONT_DESK", status: "ACTIVE", branchId: "b-1" },
  TEACHER: { id: "u-te", userId: "u-te", role: "TEACHER", status: "ACTIVE", branchId: "b-1" },
  STUDENT: { id: "u-st", userId: "u-st", role: "STUDENT", status: "ACTIVE", branchId: null, studentId: "stu-1" },
  REFERRAL_AGENT: { id: "u-ra", userId: "u-ra", role: "REFERRAL_AGENT", status: "ACTIVE", branchId: null },
};

function httpRequest(baseUrl, method, path, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (c) => (raw += c));
        res.on("end", () => {
          let json = null;
          try { json = JSON.parse(raw); } catch {}
          resolve({ status: res.statusCode, json, raw });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test("Document verification workflow: mandatory rejectionReason, verifiedAt/statusUpdatedById, DocumentVersion snapshot, AuditLog, and counselor notification", async () => {
  // Validator rejects REJECTED without reason
  assert.throws(
    () => validateVerify({ status: "REJECTED" }),
    (err) => err.statusCode === 400 && err.code === "MISSING_REJECTION_REASON"
  );

  const audits = [];
  const notifications = [];
  const versionUpdates = [];
  let docState = {
    id: "doc-1",
    studentId: "stu-1",
    type: "NOC",
    category: "VISA",
    status: "PENDING",
    currentVersion: 1,
    originalName: "noc-scan.pdf",
    customName: "MoEST NOC",
    notes: null,
    student: {
      id: "stu-1",
      firstName: "Aarav",
      lastName: "Sharma",
      email: "aarav@example.com",
      assignedCounselorId: USERS.COUNSELOR.id,
      isActive: true,
      assignedCounselor: { id: USERS.COUNSELOR.id, firstName: "Sita", lastName: "Gurung", branchId: "b-1" },
    },
  };

  modelMethodOverrides.set("document.findUnique", async () => docState);
  modelMethodOverrides.set("document.update", async ({ data }) => {
    docState = { ...docState, ...data };
    return docState;
  });
  modelMethodOverrides.set("documentVersion.updateMany", async (args) => {
    versionUpdates.push(args);
    return { count: 1 };
  });
  modelMethodOverrides.set("auditLog.create", async ({ data }) => {
    audits.push(data);
    return { id: `aud-${audits.length}`, ...data };
  });
  modelMethodOverrides.set("notification.create", async ({ data }) => {
    notifications.push(data);
    return { id: `notif-${notifications.length}`, ...data };
  });

  try {
    // 1. Rejecting without reason throws 400
    await assert.rejects(
      () => documentService.verifyDocument("doc-1", { status: "REJECTED" }, USERS.SUPER_ADMIN.id, USERS.SUPER_ADMIN),
      (err) => err.statusCode === 400 && err.code === "MISSING_REJECTION_REASON"
    );

    // 2. Rejecting with reason persists rejectionReason, snapshots version, writes AuditLog, notifies counselor
    const rejected = await documentService.verifyDocument(
      "doc-1",
      { status: "REJECTED", rejectionReason: "Blurry MoEST stamp, please re-scan" },
      USERS.SUPER_ADMIN.id,
      USERS.SUPER_ADMIN
    );
    assert.equal(rejected.status, "REJECTED");
    assert.equal(rejected.rejectionReason, "Blurry MoEST stamp, please re-scan");
    assert.equal(rejected.statusUpdatedById, USERS.SUPER_ADMIN.id);
    assert.equal(rejected.verifiedAt, null);
    assert.equal(versionUpdates.length, 1);
    assert.equal(versionUpdates[0].data.rejectionReason, "Blurry MoEST stamp, please re-scan");
    assert.ok(audits.some((a) => a.entity === "Document" && a.field === "status" && a.newValue === "REJECTED"));
    assert.ok(audits.some((a) => a.entity === "Document" && a.field === "rejectionReason"));
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].recipientUserId, USERS.COUNSELOR.id);
    assert.equal(notifications[0].payload.type, "DOCUMENT_REJECTED");

    // 3. Verifying sets verifiedById, verifiedAt, clears rejectionReason, logs AuditLog
    const verified = await documentService.verifyDocument(
      "doc-1",
      { status: "VERIFIED" },
      USERS.SUPER_ADMIN.id,
      USERS.SUPER_ADMIN
    );
    assert.equal(verified.status, "VERIFIED");
    assert.equal(verified.verifiedById, USERS.SUPER_ADMIN.id);
    assert.ok(verified.verifiedAt instanceof Date);
    assert.equal(verified.rejectionReason, null);
    assert.ok(audits.some((a) => a.entity === "Document" && a.field === "status" && a.newValue === "VERIFIED"));
  } finally {
    modelMethodOverrides.clear();
  }
});

test("Document expiry service: classifies Passport (180d), NOC/IELTS (30d), Expired, scopes by role, and deduplicates alerts", async () => {
  const now = new Date("2026-12-22T00:00:00.000Z");
  const docs = [
    {
      id: "doc-exp",
      studentId: "stu-1",
      type: "NOC",
      category: "VISA",
      customName: "MoEST NOC",
      originalName: "noc.pdf",
      status: "VERIFIED",
      documentNumber: "NOC-2026-88",
      issueDate: new Date("2026-06-01"),
      expiryDate: new Date("2026-12-10T00:00:00.000Z"), // expired 12 days ago
      student: {
        id: "stu-1",
        firstName: "Aarav",
        lastName: "Sharma",
        assignedCounselorId: USERS.COUNSELOR.id,
        assignedCounselor: { id: USERS.COUNSELOR.id, firstName: "Sita", lastName: "Gurung", branchId: "b-1" },
      },
    },
    {
      id: "doc-pass-soon",
      studentId: "stu-1",
      type: "PASSPORT",
      category: "IDENTITY",
      customName: "Passport",
      originalName: "passport.pdf",
      status: "VERIFIED",
      documentNumber: "PA998877",
      issueDate: new Date("2017-05-01"),
      expiryDate: new Date("2027-04-20T00:00:00.000Z"), // ~119 days remaining (<= 180d rule!)
      student: {
        id: "stu-1",
        firstName: "Aarav",
        lastName: "Sharma",
        assignedCounselorId: USERS.COUNSELOR.id,
        assignedCounselor: { id: USERS.COUNSELOR.id, firstName: "Sita", lastName: "Gurung", branchId: "b-1" },
      },
    },
    {
      id: "doc-ielts-ok",
      studentId: "stu-1",
      type: "IELTS",
      category: "ENGLISH_TEST",
      customName: "IELTS TRF",
      originalName: "ielts.pdf",
      status: "VERIFIED",
      documentNumber: "TRF-123",
      issueDate: new Date("2026-01-01"),
      expiryDate: new Date("2027-03-01T00:00:00.000Z"), // ~69 days (> 30d rule -> NOT flagged)
      student: {
        id: "stu-1",
        firstName: "Aarav",
        lastName: "Sharma",
        assignedCounselorId: USERS.COUNSELOR.id,
        assignedCounselor: { id: USERS.COUNSELOR.id, firstName: "Sita", lastName: "Gurung", branchId: "b-1" },
      },
    },
  ];

  const createdNotifs = [];
  modelMethodOverrides.set("document.findMany", async () => docs);
  modelMethodOverrides.set("user.findMany", async () => [USERS.SUPER_ADMIN, USERS.FRONT_DESK]);
  modelMethodOverrides.set("notification.findMany", async () => createdNotifs);
  modelMethodOverrides.set("notification.create", async ({ data }) => {
    const rec = { id: `n-${createdNotifs.length + 1}`, ...data };
    createdNotifs.push(rec);
    return rec;
  });

  try {
    const alerts = await documentExpiryService.getDocumentExpiryAlerts(USERS.COUNSELOR, { now });
    assert.equal(alerts.counts.expired, 1);
    assert.equal(alerts.counts.expiringSoon, 1);
    assert.equal(alerts.expired[0].documentId, "doc-exp");
    assert.equal(alerts.expiringSoon[0].documentId, "doc-pass-soon");

    // Unauthorized role blocked
    await assert.rejects(
      () => documentExpiryService.getDocumentExpiryAlerts(USERS.TEACHER, { now }),
      (err) => err.statusCode === 403
    );

    // Sync creates alerts once and deduplicates on second run
    const run1 = await documentExpiryService.syncDocumentExpiryAlerts({ now });
    assert.equal(run1.scannedCount, 2);
    assert.equal(run1.createdCount, 6); // 2 docs * 3 recipients (COUNSELOR, SUPER_ADMIN, FRONT_DESK)

    const run2 = await documentExpiryService.syncDocumentExpiryAlerts({ now });
    assert.equal(run2.createdCount, 0);
  } finally {
    modelMethodOverrides.clear();
  }
});

test("Visa NOC & Passport compliance gate: blocks SUBMITTED until verified & non-expired, allows SUPER_ADMIN audited override only", async () => {
  const fullChecklist = visaService.DEFAULT_VISA_CHECKLIST_STEPS.map((s) => ({
    ...s,
    completed: true,
    na: false,
    completedAt: "2026-12-20T00:00:00.000Z",
  }));

  let visaRow = {
    id: "vc-1",
    status: "PREPARING",
    country: "Australia",
    checklist: fullChecklist,
    submittedAt: null,
    application: {
      id: "app-1",
      status: "ACCEPTED",
      intake: "Feb 2027",
      student: {
        id: "stu-1",
        firstName: "Aarav",
        lastName: "Sharma",
        email: null,
        assignedCounselorId: USERS.COUNSELOR.id,
        assignedCounselor: { id: USERS.COUNSELOR.id, branchId: "b-1" },
      },
      university: { id: "uni-1", name: "Monash University", country: { id: "c-1", name: "Australia" } },
      course: { id: "crs-1", name: "Master of IT", level: "MASTER" },
    },
  };

  let studentDocs = [];
  const audits = [];

  modelMethodOverrides.set("visaCase.findUnique", async () => visaRow);
  modelMethodOverrides.set("visaCase.update", async ({ data }) => {
    visaRow = { ...visaRow, ...data };
    return visaRow;
  });
  modelMethodOverrides.set("document.findMany", async () => studentDocs);
  modelMethodOverrides.set("auditLog.create", async ({ data }) => {
    audits.push(data);
    return { id: `aud-${audits.length}`, ...data };
  });

  try {
    // 1. Missing NOC & Passport -> hard blocked
    await assert.rejects(
      () => visaService.changeStatus("vc-1", { status: "SUBMITTED" }, USERS.COUNSELOR),
      (err) => err.statusCode === 400 && err.code === "COMPLIANCE_GATE_BLOCKED"
    );

    // 2. Counselor cannot override compliance gate (403)
    await assert.rejects(
      () =>
        visaService.changeStatus(
          "vc-1",
          { status: "SUBMITTED", overrideComplianceGate: true, overrideReason: "Onshore transfer" },
          USERS.COUNSELOR
        ),
      (err) => err.statusCode === 403 && err.code === "COMPLIANCE_OVERRIDE_FORBIDDEN"
    );

    // 3. Super Admin override requires mandatory overrideReason (400)
    await assert.rejects(
      () =>
        visaService.changeStatus(
          "vc-1",
          { status: "SUBMITTED", overrideComplianceGate: true, overrideReason: "   " },
          USERS.SUPER_ADMIN
        ),
      (err) => err.statusCode === 400 && err.code === "MISSING_OVERRIDE_REASON"
    );

    // 4. Super Admin audited override succeeds & writes AuditLog
    const overridden = await visaService.changeStatus(
      "vc-1",
      { status: "SUBMITTED", overrideComplianceGate: true, overrideReason: "Onshore Australia transfer — Nepal MoEST NOC not applicable" },
      USERS.SUPER_ADMIN
    );
    assert.equal(overridden.status, "SUBMITTED");
    assert.ok(
      audits.some(
        (a) =>
          a.entity === "VisaCase" &&
          a.field === "complianceGateOverride" &&
          a.newValue.includes("Onshore Australia transfer")
      )
    );

    // 5. Reset to PREPARING with verified Passport + EXPIRED NOC -> still blocked
    visaRow = { ...visaRow, status: "PREPARING", submittedAt: null };
    studentDocs = [
      { id: "d-pass", studentId: "stu-1", type: "PASSPORT", status: "VERIFIED", expiryDate: new Date("2030-01-01") },
      { id: "d-noc", studentId: "stu-1", type: "NOC", status: "VERIFIED", expiryDate: new Date("2025-01-01") },
    ];
    await assert.rejects(
      () => visaService.changeStatus("vc-1", { status: "SUBMITTED" }, USERS.COUNSELOR),
      (err) => err.statusCode === 400 && err.code === "COMPLIANCE_GATE_BLOCKED" && err.details?.noc?.status === "EXPIRED"
    );

    // 6. Both Passport & NOC verified & valid -> Counselor submits cleanly without override
    studentDocs = [
      { id: "d-pass", studentId: "stu-1", type: "PASSPORT", status: "VERIFIED", expiryDate: new Date("2030-01-01") },
      { id: "d-noc", studentId: "stu-1", type: "NOC", status: "VERIFIED", expiryDate: new Date("2028-01-01") },
    ];
    const submitted = await visaService.changeStatus("vc-1", { status: "SUBMITTED" }, USERS.COUNSELOR);
    assert.equal(submitted.status, "SUBMITTED");
  } finally {
    modelMethodOverrides.clear();
  }
});

test("HTTP RBAC loopback: GET /api/documents/expiry-alerts and PATCH /api/documents/:id/verify", async () => {
  authorizeDisposableSession({
    sessionToken: "phase2-compliance-test-session",
    targetPort: "5433",
    targetDatabase: "dreamsky_test_disposable",
  });
  modelMethodOverrides.set("user.findUnique", async ({ where }) => {
    const found = Object.values(USERS).find((u) => u.id === where.id);
    return found ? { id: found.id, role: found.role, status: found.status, branchId: found.branchId } : null;
  });
  modelMethodOverrides.set("document.findMany", async () => []);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    for (const role of ["SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"]) {
      const token = signAccessToken({ userId: USERS[role].id, role });
      const res = await httpRequest(baseUrl, "GET", "/api/documents/expiry-alerts", { token });
      assert.equal(res.status, 200, `${role} should access /api/documents/expiry-alerts`);
    }

    for (const role of ["TEACHER", "STUDENT", "REFERRAL_AGENT"]) {
      const token = signAccessToken({ userId: USERS[role].id, role });
      const res = await httpRequest(baseUrl, "GET", "/api/documents/expiry-alerts", { token });
      assert.equal(res.status, 403, `${role} must receive 403 on /api/documents/expiry-alerts`);
    }

    // PATCH /api/documents/:id/verify without rejectionReason -> 400
    const saToken = signAccessToken({ userId: USERS.SUPER_ADMIN.id, role: "SUPER_ADMIN" });
    const badReject = await httpRequest(baseUrl, "PATCH", "/api/documents/doc-1/verify", {
      token: saToken,
      body: { status: "REJECTED" },
    });
    assert.equal(badReject.status, 400);
    assert.equal(badReject.json?.code, "MISSING_REJECTION_REASON");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    revokeDisposableSession();
    modelMethodOverrides.clear();
  }
});
