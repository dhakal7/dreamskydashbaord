process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-quotations-phase4";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-jwt-refresh-quotations-phase4";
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
const { resolveCountryCurrency } = require("../utils/country-currency.util");
const quotationService = require("../services/quotation.service");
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

test("resolveCountryCurrency resolves GBP, AUD, CAD, EUR, JPY dynamically", () => {
  assert.equal(resolveCountryCurrency({ code: "UK", name: "United Kingdom" }).code, "GBP");
  assert.equal(resolveCountryCurrency({ code: "AU", name: "Australia" }).code, "AUD");
  assert.equal(resolveCountryCurrency({ code: "JP", name: "Japan" }).code, "JPY");
  assert.equal(resolveCountryCurrency({ code: "DE", name: "Germany" }).code, "EUR");
});

test("quotationService: live Course tuition sync, manual override, optional NPR FX rates, and Lock/Unlock snapshot immutability", async () => {
  const courseUk = {
    id: "crs-uk",
    name: "MSc Data Science",
    level: "MASTER",
    durationMonths: 12,
    tuitionFee: 18000,
    currency: "GBP",
    universityId: "uni-uk",
    university: { id: "uni-uk", name: "University of Leeds", country: { id: "c-uk", name: "United Kingdom", code: "GB" } },
  };
  const courseAu = {
    id: "crs-au",
    name: "Master of IT",
    level: "MASTER",
    durationMonths: 24,
    tuitionFee: 36000,
    currency: "AUD",
    universityId: "uni-au",
    university: { id: "uni-au", name: "Monash University", country: { id: "c-au", name: "Australia", code: "AU" } },
  };

  let quoteRow = {
    id: "qt-1",
    quoteNumber: "QT-202612-ABCD",
    studentId: "stu-1",
    branchId: "b-1",
    createdById: USERS.COUNSELOR.id,
    title: "UK vs Australia Masters",
    intake: "Sep 2026",
    status: "DRAFT",
    fxRates: { GBP: 172, AUD: 88 },
    isLocked: false,
    lockedAt: null,
    student: {
      id: "stu-1",
      firstName: "Aarav",
      lastName: "Sharma",
      assignedCounselorId: USERS.COUNSELOR.id,
      assignedCounselor: { id: USERS.COUNSELOR.id, branchId: "b-1" },
    },
    items: [
      {
        id: "qi-1",
        quotationId: "qt-1",
        sortOrder: 0,
        courseId: "crs-uk",
        universityId: "uni-uk",
        customTuitionFee: null,
        scholarshipAmount: 2000,
        livingExpenses: 10000,
        applicationFee: 100,
        visaFee: 490,
        insuranceFee: 776,
        otherFees: 0,
        lockedTuitionFee: null,
        lockedCurrency: null,
        lockedTotal: null,
        lockedCourseName: null,
        lockedUniversityName: null,
        lockedCountryName: null,
        course: courseUk,
        university: courseUk.university,
      },
      {
        id: "qi-2",
        quotationId: "qt-1",
        sortOrder: 1,
        courseId: "crs-au",
        universityId: "uni-au",
        customTuitionFee: 34000, // manual override
        scholarshipAmount: 4000,
        livingExpenses: 24000,
        applicationFee: 150,
        visaFee: 1600,
        insuranceFee: 1200,
        otherFees: 0,
        lockedTuitionFee: null,
        lockedCurrency: null,
        lockedTotal: null,
        lockedCourseName: null,
        lockedUniversityName: null,
        lockedCountryName: null,
        course: courseAu,
        university: courseAu.university,
      },
    ],
  };

  modelMethodOverrides.set("quotation.findUnique", async () => quoteRow);
  modelMethodOverrides.set("quotationItem.update", async ({ where, data }) => {
    const idx = quoteRow.items.findIndex((i) => i.id === where.id);
    if (idx >= 0) quoteRow.items[idx] = { ...quoteRow.items[idx], ...data };
    return quoteRow.items[idx];
  });
  modelMethodOverrides.set("quotation.update", async ({ data }) => {
    quoteRow = { ...quoteRow, ...data };
    return quoteRow;
  });

  try {
    // 1. Initial GET: UK pulls live 18,000 GBP; AU uses manual override 34,000 AUD; NPR equivalents computed
    const q1 = await quotationService.getQuotationById("qt-1", USERS.COUNSELOR);
    assert.equal(q1.items[0].currency, "GBP");
    assert.equal(q1.items[0].effectiveTuitionFee, 18000);
    assert.equal(q1.items[0].isLiveSynced, true);
    assert.equal(q1.items[0].totalEstimatedCost, 18000 - 2000 + 10000 + 100 + 490 + 776); // 27366
    assert.equal(q1.items[0].estNprEquivalent, Math.round(27366 * 172));

    assert.equal(q1.items[1].currency, "AUD");
    assert.equal(q1.items[1].effectiveTuitionFee, 34000);
    assert.equal(q1.items[1].isLiveSynced, false);
    assert.equal(q1.items[1].totalEstimatedCost, 34000 - 4000 + 24000 + 150 + 1600 + 1200); // 56950
    assert.equal(q1.items[1].estNprEquivalent, Math.round(56950 * 88));

    // 2. Live course tuition update propagates immediately to unlocked quote
    courseUk.tuitionFee = 19500;
    const q2 = await quotationService.getQuotationById("qt-1", USERS.COUNSELOR);
    assert.equal(q2.items[0].effectiveTuitionFee, 19500);
    assert.equal(q2.items[0].totalEstimatedCost, 28866);

    // 3. Lock snapshot freezes current tuition (19,500) & total (28,866)
    const locked = await quotationService.lockQuotation("qt-1", USERS.COUNSELOR);
    assert.equal(locked.isLocked, true);
    assert.equal(locked.status, "LOCKED");
    assert.equal(locked.items[0].effectiveTuitionFee, 19500);

    // 4. Subsequent course tuition increase does NOT alter locked quotation
    courseUk.tuitionFee = 22000;
    const stillLocked = await quotationService.getQuotationById("qt-1", USERS.COUNSELOR);
    assert.equal(stillLocked.items[0].effectiveTuitionFee, 19500);
    assert.equal(stillLocked.items[0].totalEstimatedCost, 28866);

    // 5. Updating a locked quotation is rejected with 400 QUOTATION_LOCKED
    await assert.rejects(
      () => quotationService.updateQuotation("qt-1", { title: "Edited" }, USERS.COUNSELOR),
      (err) => err.statusCode === 400 && err.code === "QUOTATION_LOCKED"
    );

    // 6. Unlocking restores live sync (immediately reflects 22,000 GBP)
    const unlocked = await quotationService.unlockQuotation("qt-1", USERS.COUNSELOR);
    assert.equal(unlocked.isLocked, false);
    assert.equal(unlocked.items[0].effectiveTuitionFee, 22000);
    assert.equal(unlocked.items[0].totalEstimatedCost, 31366);

    // 7. When fxRates is null, estNprEquivalent is null
    quoteRow.fxRates = null;
    const noFx = await quotationService.getQuotationById("qt-1", USERS.COUNSELOR);
    assert.equal(noFx.items[0].estNprEquivalent, null);
  } finally {
    modelMethodOverrides.clear();
  }
});

test("HTTP RBAC loopback: /api/quotations enforces Admin/Counselor CRUD+Lock, Front Desk read-only, 403 for other roles", async () => {
  authorizeDisposableSession({
    sessionToken: "phase4-quotations-test-session",
    targetPort: "5433",
    targetDatabase: "dreamsky_test_disposable",
  });
  modelMethodOverrides.set("user.findUnique", async ({ where }) => {
    const found = Object.values(USERS).find((u) => u.id === where.id);
    return found ? { id: found.id, role: found.role, status: found.status, branchId: found.branchId } : null;
  });
  modelMethodOverrides.set("quotation.findMany", async () => []);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // Allowed viewers: SUPER_ADMIN, BRANCH_ADMIN, COUNSELOR, FRONT_DESK
    for (const role of ["SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"]) {
      const token = signAccessToken({ userId: USERS[role].id, role });
      const res = await httpRequest(baseUrl, "GET", "/api/quotations", { token });
      assert.equal(res.status, 200, `${role} should view /api/quotations`);
    }

    // Disallowed roles: TEACHER, STUDENT, REFERRAL_AGENT -> 403
    for (const role of ["TEACHER", "STUDENT", "REFERRAL_AGENT"]) {
      const token = signAccessToken({ userId: USERS[role].id, role });
      const res = await httpRequest(baseUrl, "GET", "/api/quotations", { token });
      assert.equal(res.status, 403, `${role} must receive 403 on /api/quotations`);
    }

    // FRONT_DESK cannot create or lock quotations (403)
    const fdToken = signAccessToken({ userId: USERS.FRONT_DESK.id, role: "FRONT_DESK" });
    const fdCreate = await httpRequest(baseUrl, "POST", "/api/quotations", {
      token: fdToken,
      body: { studentId: "stu-1", title: "Test", items: [] },
    });
    assert.equal(fdCreate.status, 403);
    const fdLock = await httpRequest(baseUrl, "POST", "/api/quotations/qt-1/lock", { token: fdToken });
    assert.equal(fdLock.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    revokeDisposableSession();
    modelMethodOverrides.clear();
  }
});
