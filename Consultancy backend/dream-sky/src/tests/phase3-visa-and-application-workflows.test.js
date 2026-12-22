process.env.NODE_ENV = "test";
process.env.DISABLE_OVERDUE_ESCALATION = "true";

const test = require("node:test");
const assert = require("node:assert/strict");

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

const visaService = require("../services/visa.service");
const applicationService = require("../services/application.service");
const { validateStatusChange: validateAppStatusChange } = require("../validators/application.validator");

const SUPER_ADMIN = { id: "sa-1", userId: "sa-1", role: "SUPER_ADMIN", branchId: "br-1" };

test("visa resolveVisaCountry resolves university/student country and never defaults to General", () => {
  assert.equal(
    visaService.resolveVisaCountry({
      country: "General",
      application: { university: { country: { name: "Australia" } } },
    }),
    "Australia"
  );
  assert.equal(
    visaService.resolveVisaCountry({
      country: null,
      embassy: null,
      application: {
        university: null,
        student: { academicBackground: { preferredCountries: ["Canada"] } },
      },
    }),
    "Canada"
  );
  assert.equal(
    visaService.resolveVisaCountry({
      country: null,
      embassy: null,
      application: { university: null, student: { notes: "Interested Countries: UK, Australia | Level: Master" } },
    }),
    "UK"
  );
  assert.equal(
    visaService.resolveVisaCountry({ country: "General", embassy: "", application: {} }),
    null
  );
});

test("visa checklist defaults to 0% unchecked, locks outside PREPARING, preserves legacy SUBMITTED/APPROVED, and gates SUBMITTED on 100%", async () => {
  // Legacy SUBMITTED / APPROVED with checklist = null remain intact (no reset to 0%)
  const legacySubmitted = visaService.formatVisaCase({ id: "v-sub", status: "SUBMITTED", checklist: null });
  assert.equal(legacySubmitted.progress, 100);
  const legacyApproved = visaService.formatVisaCase({ id: "v-app", status: "APPROVED", checklist: null });
  assert.equal(legacyApproved.progress, 100);

  // NOT_APPLIED and PREPARING with checklist = null start at 0% with all items unchecked
  const freshNotApplied = visaService.formatVisaCase({ id: "v-new", status: "NOT_APPLIED", checklist: null });
  assert.equal(freshNotApplied.progress, 0);
  assert.ok(freshNotApplied.checklist.every((i) => !i.completed && !i.na));

  const freshPreparing = visaService.formatVisaCase({ id: "v-prep", status: "PREPARING", checklist: null });
  assert.equal(freshPreparing.progress, 0);

  let currentVc = {
    id: "vc-1",
    status: "NOT_APPLIED",
    checklist: null,
    country: "Australia",
    application: { student: { id: "s-1", assignedCounselorId: "co-1", academicBackground: { branchId: "br-1" } } },
  };
  modelMethodOverrides.set("visaCase.findUnique", async () => ({ ...currentVc }));
  modelMethodOverrides.set("visaCase.update", async ({ data }) => {
    currentVc = { ...currentVc, ...data };
    return { ...currentVc };
  });
  modelMethodOverrides.set("auditLog.create", async () => ({ id: "a-1" }));

  try {
    // Locked in NOT_APPLIED
    await assert.rejects(
      () => visaService.updateVisaChecklist("vc-1", [{ step: "medical", completed: true, na: false }], SUPER_ADMIN),
      (err) => err.statusCode === 400 && err.code === "CHECKLIST_LOCKED"
    );

    // Move to PREPARING
    await visaService.changeStatus("vc-1", { status: "PREPARING" }, SUPER_ADMIN);
    assert.equal(currentVc.status, "PREPARING");

    // Partial checklist (2/5 -> 40%) blocks SUBMITTED
    const partial = await visaService.updateVisaChecklist(
      "vc-1",
      [
        { step: "medical", completed: true, na: false },
        { step: "biometric", completed: false, na: true },
      ],
      SUPER_ADMIN
    );
    assert.equal(partial.progress, 40);

    await assert.rejects(
      () => visaService.changeStatus("vc-1", { status: "SUBMITTED" }, SUPER_ADMIN),
      (err) => err.statusCode === 400 && err.code === "INCOMPLETE_CHECKLIST"
    );

    // Complete remaining 3 items (100% with N/A allowed) -> SUBMITTED succeeds
    const complete = await visaService.updateVisaChecklist(
      "vc-1",
      [
        { step: "financial", completed: true, na: false },
        { step: "interview", completed: false, na: true },
        { step: "embassy_submission", completed: true, na: false },
      ],
      SUPER_ADMIN
    );
    assert.equal(complete.progress, 100);

    // Mock verified NOC & Passport so the Phase 2 compliance gate passes for this checklist test
    modelMethodOverrides.set("document.findMany", async () => [
      { id: "doc-noc", studentId: "stu-1", type: "NOC", status: "VERIFIED", expiryDate: new Date("2028-01-01") },
      { id: "doc-pass", studentId: "stu-1", type: "PASSPORT", status: "VERIFIED", expiryDate: new Date("2030-01-01") },
    ]);

    const submitted = await visaService.changeStatus("vc-1", { status: "SUBMITTED" }, SUPER_ADMIN);
    assert.equal(submitted.status, "SUBMITTED");

    // Refusal persists refusalReason
    const refused = await visaService.changeStatus("vc-1", { status: "REFUSED", refusalReason: "Insufficient funds" }, SUPER_ADMIN);
    assert.equal(refused.status, "REFUSED");
    assert.equal(refused.refusalReason, "Insufficient funds");
  } finally {
    modelMethodOverrides.clear();
  }
});

test("application workflows: DEFERRED requires new intake, WITHDRAWN stores reason/timestamp, legacy [REJECTION] fallback works", async () => {
  assert.throws(
    () => validateAppStatusChange({ status: "DEFERRED" }),
    (err) => err.statusCode === 400 && err.code === "MISSING_DEFERRED_INTAKE"
  );
  assert.doesNotThrow(() =>
    validateAppStatusChange({ status: "DEFERRED", deferredToIntake: "Jan/Feb 2027" })
  );

  // Legacy [REJECTION] parsing fallback
  const legacy = applicationService.formatApplication({
    id: "app-old",
    status: "REJECTED",
    rejectionReason: null,
    notes: "Submitted docs\n[REJECTION] GPA below requirement",
  });
  assert.equal(legacy.rejectionReason, "GPA below requirement");

  let appState = {
    id: "app-1",
    studentId: "s-1",
    status: "UNDER_REVIEW",
    intake: "Sep/Oct 2026",
    notes: null,
    student: { id: "s-1", isActive: true, assignedCounselorId: "co-1", academicBackground: { branchId: "br-1" } },
  };
  modelMethodOverrides.set("application.findUnique", async () => ({ ...appState }));
  modelMethodOverrides.set("application.update", async ({ data }) => {
    appState = { ...appState, ...data };
    return { ...appState };
  });
  modelMethodOverrides.set("auditLog.create", async () => ({ id: "a-1" }));

  try {
    const deferred = await applicationService.changeStatus(
      "app-1",
      { status: "DEFERRED", deferredToIntake: "Jan/Feb 2027", notes: "IELTS pending" },
      SUPER_ADMIN
    );
    assert.equal(deferred.status, "DEFERRED");
    assert.equal(deferred.deferredToIntake, "Jan/Feb 2027");
    assert.equal(deferred.intake, "Jan/Feb 2027");

    const withdrawn = await applicationService.changeStatus(
      "app-1",
      { status: "WITHDRAWN", withdrawnReason: "Student switched country" },
      SUPER_ADMIN
    );
    assert.equal(withdrawn.status, "WITHDRAWN");
    assert.equal(withdrawn.withdrawnReason, "Student switched country");
    assert.ok(appState.withdrawnAt instanceof Date);
  } finally {
    modelMethodOverrides.clear();
  }
});
