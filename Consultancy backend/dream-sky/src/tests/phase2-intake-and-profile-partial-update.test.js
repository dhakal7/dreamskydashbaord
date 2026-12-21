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

const { validateCreateStudent, validateUpdateStudent } = require("../validators/student.validator");
const studentService = require("../services/student.service");

const SUPER_ADMIN = { id: "sa-1", userId: "sa-1", role: "SUPER_ADMIN", branchId: "br-1" };
const COUNSELOR = { id: "co-1", userId: "co-1", role: "COUNSELOR", branchId: "br-1" };

test("validateCreateStudent enforces intendedIntake only on new consultancy post-lead students", () => {
  // Missing intake on consultancy ENROLLED student -> rejected
  assert.throws(
    () => validateCreateStudent({ firstName: "Aarav", currentStage: "ENROLLED" }),
    (err) => err.statusCode === 400 && err.code === "MISSING_INTENDED_INTAKE"
  );

  // LEAD without intake -> allowed
  assert.doesNotThrow(() => validateCreateStudent({ firstName: "Lead", currentStage: "LEAD" }));

  // Class-only IELTS/PTE ENROLLED without intake -> allowed
  assert.doesNotThrow(() =>
    validateCreateStudent({
      firstName: "IeltsStudent",
      currentStage: "ENROLLED",
      academicBackground: { isClassOnly: true, leadCategory: "IELTS" },
    })
  );

  // Consultancy ENROLLED with intake -> allowed
  assert.doesNotThrow(() =>
    validateCreateStudent({
      firstName: "Aarav",
      currentStage: "ENROLLED",
      intendedIntake: "Sep/Oct 2026",
    })
  );

  // Partial update of legacy student without intake -> allowed
  assert.doesNotThrow(() => validateUpdateStudent({ phone: "9841000000" }));
});

test("createStudent persists intendedIntake and rejects missing intake for consultancy ENROLLED", async () => {
  let createdData = null;
  modelMethodOverrides.set("student.findFirst", async () => null);
  modelMethodOverrides.set("branch.findUnique", async () => ({ id: "br-1", name: "KTM", isActive: true }));
  modelMethodOverrides.set("student.create", async ({ data }) => {
    createdData = data;
    return { id: "stu-1", ...data, isActive: true, createdAt: new Date(), updatedAt: new Date() };
  });
  modelMethodOverrides.set("pipelineStageHistory.create", async () => ({ id: "h-1" }));
  modelMethodOverrides.set("auditLog.create", async () => ({ id: "a-1" }));

  try {
    await assert.rejects(
      () =>
        studentService.createStudent(
          { firstName: "NoIntake", lastName: "Student", currentStage: "ENROLLED", destinationBranchId: "br-1" },
          SUPER_ADMIN
        ),
      (err) => err.statusCode === 400 && err.code === "MISSING_INTENDED_INTAKE"
    );

    const saved = await studentService.createStudent(
      {
        firstName: "Sita",
        lastName: "Gurung",
        currentStage: "ENROLLED",
        intendedIntake: "Jan/Feb 2027",
        destinationBranchId: "br-1",
      },
      SUPER_ADMIN
    );
    assert.equal(createdData.intendedIntake, "Jan/Feb 2027");
    assert.equal(createdData.academicBackground.intendedIntake, "Jan/Feb 2027");
    assert.equal(saved.intendedIntake, "Jan/Feb 2027");
    assert.equal(saved.isIntakeMissing, false);

    // Class-only IELTS student succeeds without intendedIntake
    const classOnly = await studentService.createStudent(
      {
        firstName: "Rohan",
        lastName: "Shah",
        currentStage: "ENROLLED",
        destinationBranchId: "br-1",
        academicBackground: { isClassOnly: true, leadCategory: "IELTS" },
      },
      SUPER_ADMIN
    );
    assert.equal(classOnly.isIntakeMissing, false);
    assert.equal(classOnly.isClassOnly, true);
  } finally {
    modelMethodOverrides.clear();
  }
});

test("changePipelineStage LEAD -> ENROLLED requires intendedIntake for consultancy leads and skips for class-only", async () => {
  let updatedData = null;
  let mockStudent = {
    id: "lead-1",
    firstName: "Maya",
    lastName: "Rai",
    email: "maya@realmail.com",
    currentStage: "PROSPECT",
    intendedIntake: null,
    isActive: true,
    assignedCounselorId: "co-1",
    assignedCounselor: { id: "co-1", branchId: "br-1" },
    academicBackground: { branchId: "br-1", leadStage: "INTERESTED", preferredCountries: ["Australia"] },
  };

  modelMethodOverrides.set("student.findUnique", async () => ({ ...mockStudent }));
  modelMethodOverrides.set("student.findFirst", async () => null);
  modelMethodOverrides.set("user.findUnique", async () => null);
  modelMethodOverrides.set("user.findFirst", async () => null);
  modelMethodOverrides.set("student.update", async ({ data }) => {
    updatedData = data;
    return { ...mockStudent, ...data };
  });
  modelMethodOverrides.set("pipelineStageHistory.create", async () => ({ id: "h-1" }));

  try {
    // Missing intake on consultancy conversion -> 400
    await assert.rejects(
      () => studentService.changePipelineStage("lead-1", { stage: "ENROLLED", email: "maya@realmail.com" }, COUNSELOR),
      (err) => err.statusCode === 400 && err.code === "MISSING_INTENDED_INTAKE"
    );

    // Providing intake -> succeeds and preserves preferredCountries
    const converted = await studentService.changePipelineStage(
      "lead-1",
      { stage: "ENROLLED", email: "maya@realmail.com", intendedIntake: "Sep/Oct 2026" },
      COUNSELOR
    );
    assert.equal(updatedData.intendedIntake, "Sep/Oct 2026");
    assert.deepEqual(updatedData.academicBackground.preferredCountries, ["Australia"]);
    assert.equal(converted.intendedIntake, "Sep/Oct 2026");

    // Class-only lead skips intake requirement
    mockStudent = {
      ...mockStudent,
      id: "lead-ielts",
      intendedIntake: null,
      academicBackground: { branchId: "br-1", isClassOnly: true, leadCategory: "IELTS" },
    };
    const classConverted = await studentService.changePipelineStage(
      "lead-ielts",
      { stage: "ENROLLED", email: "maya@realmail.com" },
      COUNSELOR
    );
    assert.equal(classConverted.isClassOnly, true);
  } finally {
    modelMethodOverrides.clear();
  }
});

test("updateStudent partial edit preserves notes and untouched academicBackground & familyBackground keys", async () => {
  let capturedUpdate = null;
  const existing = {
    id: "stu-legacy",
    firstName: "Bibek",
    lastName: "Tamang",
    email: "bibek@mail.com",
    isActive: true,
    currentStage: "ENROLLED",
    processingType: "SELF",
    intendedIntake: "Sep/Oct 2026",
    notes: "Important legacy counselor note — DO NOT WIPE",
    assignedCounselorId: "co-1",
    assignedCounselor: { id: "co-1", branchId: "br-1" },
    academicBackground: {
      branchId: "br-1",
      intendedIntake: "Sep/Oct 2026",
      preferredCountries: ["UK", "Australia"],
      records: [{ level: "+2", institution: "Trinity" }],
      budgetUsd: 20000,
    },
    familyBackground: {
      notes: "Guardian prefers afternoon calls",
      parents: [{ id: "p-1", name: "Ram", relation: "father", phone: "9800" }],
    },
  };

  modelMethodOverrides.set("student.findUnique", async () => ({ ...existing }));
  modelMethodOverrides.set("student.update", async ({ data }) => {
    capturedUpdate = data;
    return { ...existing, ...data };
  });
  modelMethodOverrides.set("auditLog.create", async () => ({ id: "a-1" }));

  try {
    // Update ONLY englishTest inside academicBackground
    await studentService.updateStudent(
      "stu-legacy",
      { academicBackground: { englishTest: { type: "IELTS", overallScore: 7.0 } } },
      COUNSELOR
    );

    assert.equal(capturedUpdate.notes, undefined, "notes must NOT be touched on partial section edit");
    assert.equal(capturedUpdate.academicBackground.branchId, "br-1");
    assert.equal(capturedUpdate.academicBackground.intendedIntake, "Sep/Oct 2026");
    assert.deepEqual(capturedUpdate.academicBackground.preferredCountries, ["UK", "Australia"]);
    assert.deepEqual(capturedUpdate.academicBackground.records, [{ level: "+2", institution: "Trinity" }]);
    assert.equal(capturedUpdate.academicBackground.budgetUsd, 20000);
    assert.deepEqual(capturedUpdate.academicBackground.englishTest, { type: "IELTS", overallScore: 7.0 });

    // Update ONLY parents inside familyBackground
    await studentService.updateStudent(
      "stu-legacy",
      { familyBackground: { parents: [{ id: "p-2", name: "Sita", relation: "mother", phone: "9811" }] } },
      COUNSELOR
    );
    assert.equal(capturedUpdate.familyBackground.notes, "Guardian prefers afternoon calls");
    assert.equal(capturedUpdate.familyBackground.parents[0].name, "Sita");
  } finally {
    modelMethodOverrides.clear();
  }
});

test("listStudents builds intendedIntake, MISSING intake, and country filters cleanly", async () => {
  const capturedWheres = [];
  modelMethodOverrides.set("student.findMany", async ({ where }) => {
    capturedWheres.push(where);
    return [];
  });
  modelMethodOverrides.set("student.count", async () => 0);

  try {
    await studentService.listStudents({ intendedIntake: "Sep/Oct 2026", country: "Australia" }, SUPER_ADMIN);
    const json1 = JSON.stringify(capturedWheres[0]);
    assert.ok(json1.includes("Sep/Oct 2026"));
    assert.ok(json1.includes("Australia"));

    await studentService.listStudents({ intendedIntake: "MISSING" }, SUPER_ADMIN);
    const json2 = JSON.stringify(capturedWheres[1]);
    assert.ok(json2.includes('"intendedIntake":null'));
  } finally {
    modelMethodOverrides.clear();
  }
});
