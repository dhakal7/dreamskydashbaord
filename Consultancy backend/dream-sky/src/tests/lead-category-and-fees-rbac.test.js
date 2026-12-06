process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";

const test = require("node:test");
const assert = require("node:assert/strict");

const prismaPath = require.resolve("../prisma");
const mockPrisma = {
  branch: {
    findUnique: async () => ({ id: "br-1", name: "Chabahil", isActive: true }),
  },
  student: {
    findMany: async () => [],
    count: async () => 0,
    findUnique: async () => null,
    findFirst: async () => null,
    create: async () => null,
  },
  pipelineStageHistory: {
    create: async () => ({}),
  },
  user: {
    findMany: async () => [],
  },
};
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: mockPrisma };

const prisma = require("../prisma");
const studentService = require("../services/student.service");

test("1. resolveLeadCategory classifies IELTS, PTE, legacy course fields, class-only notes fallback, and CONSULTANCY", () => {
  assert.equal(
    studentService.resolveLeadCategory({ academicBackground: { leadCategory: "ielts" } }),
    "IELTS"
  );
  assert.equal(
    studentService.resolveLeadCategory({ academicBackground: { leadCategory: "PTE" } }),
    "PTE"
  );
  assert.equal(
    studentService.resolveLeadCategory({ academicBackground: { testPrepCourse: "pte" } }),
    "PTE"
  );
  assert.equal(
    studentService.resolveLeadCategory({ academicBackground: { isClassOnly: true, course: "IELTS" } }),
    "IELTS"
  );
  assert.equal(
    studentService.resolveLeadCategory({
      academicBackground: { isClassOnly: true },
      notes: "Class Enquiry: PTE. Morning batch",
    }),
    "PTE"
  );
  assert.equal(
    studentService.resolveLeadCategory({ academicBackground: { preferredCountries: ["Australia"] } }),
    "CONSULTANCY"
  );
  assert.equal(studentService.resolveLeadCategory({}), "CONSULTANCY");
});

test("2. formatStudentRecord attaches leadCategory and preserves enrollments", () => {
  const formatted = studentService.formatStudentRecord({
    id: "stu-ielts-1",
    firstName: "Sita",
    lastName: "Rai",
    currentStage: "LEAD",
    isActive: true,
    academicBackground: { leadCategory: "IELTS", isClassOnly: true },
    enrollments: [{ id: "enr-1", classId: "cls-1", class: { id: "cls-1", name: "IELTS Morning", subject: "IELTS" } }],
  });

  assert.equal(formatted.leadCategory, "IELTS");
  assert.equal(formatted.isClassOnly, true);
  assert.equal(formatted.enrollments.length, 1);
  assert.equal(formatted.enrollments[0].class.subject, "IELTS");
});

test("3. listStudents passes leadCategory JSON filter and falls back cleanly on JSON compatibility errors", async () => {
  const origFindMany = prisma.student.findMany;
  const origCount = prisma.student.count;
  const capturedWheres = [];

  const rows = [
    {
      id: "s-1",
      firstName: "Asha",
      lastName: "KC",
      email: "asha@example.com",
      currentStage: "LEAD",
      isActive: true,
      academicBackground: { leadCategory: "IELTS", isClassOnly: true },
      enrollments: [],
    },
    {
      id: "s-2",
      firstName: "Bikash",
      lastName: "Thapa",
      email: "bikash@example.com",
      currentStage: "LEAD",
      isActive: true,
      academicBackground: { leadCategory: "PTE", isClassOnly: true },
      enrollments: [],
    },
    {
      id: "s-3",
      firstName: "Chirag",
      lastName: "Lama",
      email: "chirag@example.com",
      currentStage: "LEAD",
      isActive: true,
      academicBackground: { preferredCountries: ["UK"] },
      enrollments: [],
    },
  ];

  prisma.student.findMany = async ({ where }) => {
    capturedWheres.push(where);
    if (capturedWheres.length === 1) {
      return [rows[0]];
    }
    if (capturedWheres.length === 2) {
      const err = new Error("Unknown argument path in academicBackground JSON filter");
      err.name = "PrismaClientValidationError";
      throw err;
    }
    return rows;
  };
  prisma.student.count = async () => 1;

  try {
    const directRes = await studentService.listStudents(
      { stageIn: "LEAD,PROSPECT", leadCategory: "IELTS" },
      { id: "sa-1", role: "SUPER_ADMIN" }
    );
    assert.equal(directRes.students.length, 1);
    assert.equal(directRes.students[0].leadCategory, "IELTS");
    assert.ok(JSON.stringify(capturedWheres[0]).includes("IELTS"));

    const fallbackRes = await studentService.listStudents(
      { stageIn: "LEAD,PROSPECT", leadCategory: "PTE" },
      { id: "sa-1", role: "SUPER_ADMIN" }
    );
    assert.equal(fallbackRes.pagination.isFallback, true);
    assert.equal(fallbackRes.students.length, 1);
    assert.equal(fallbackRes.students[0].id, "s-2");
    assert.equal(fallbackRes.students[0].leadCategory, "PTE");
  } finally {
    prisma.student.findMany = origFindMany;
    prisma.student.count = origCount;
  }
});

test("4. createStudent falls back to @no-email.internal when live DB raises P2011 on blank email", async () => {
  const origCreate = prisma.student.create;
  const payloadsSeen = [];

  prisma.student.create = async ({ data }) => {
    payloadsSeen.push(data);
    if (data.email === null) {
      const err = new Error("Null constraint violation");
      err.code = "P2011";
      throw err;
    }
    return {
      id: "stu-p2011-1",
      ...data,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      enrollments: [],
    };
  };

  try {
    const created = await studentService.createStudent(
      {
        firstName: "QA",
        lastName: "Test IELTS",
        phone: "9800001111",
        academicBackground: { leadCategory: "IELTS", isClassOnly: true },
      },
      { id: "sa-1", role: "SUPER_ADMIN", branchId: "br-1" }
    );
    assert.equal(payloadsSeen.length, 2);
    assert.equal(payloadsSeen[0].email, null);
    assert.match(payloadsSeen[1].email, /^lead\.[0-9a-f-]+@no-email\.internal$/);
    assert.equal(created.leadCategory, "IELTS");
  } finally {
    prisma.student.create = origCreate;
  }
});
