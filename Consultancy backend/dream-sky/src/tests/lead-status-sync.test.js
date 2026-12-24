"use strict";

process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");

let mockStudents = {};
let mockLogs = {};
let mockUsers = {};
let mockBranches = {};
let mockHistory = [];

const mockPrisma = {
    branch: {
        findUnique: async ({ where }) => mockBranches[where.id] || null,
    },
    user: {
        findUnique: async ({ where }) => {
            if (where.id) return mockUsers[where.id] || null;
            if (where.email) {
                return Object.values(mockUsers).find((u) => u.email === where.email) || null;
            }
            return null;
        },
        findFirst: async ({ where }) => {
            return Object.values(mockUsers).find((u) => {
                if (where.id && u.id !== where.id) return false;
                if (where.role && u.role !== where.role) return false;
                if (where.status && u.status !== where.status) return false;
                return true;
            }) || null;
        },
        findMany: async () => [],
    },
    student: {
        findFirst: async ({ where }) => {
            return Object.values(mockStudents).find((s) => {
                if (where.email && s.email !== where.email) return false;
                return true;
            }) || null;
        },
        findUnique: async ({ where }) => mockStudents[where.id] || null,
        findMany: async () => Object.values(mockStudents),
        count: async () => Object.keys(mockStudents).length,
        create: async ({ data }) => {
            const created = {
                id: data.id || `stu-${Object.keys(mockStudents).length + 1}`,
                createdAt: new Date("2026-12-20T10:00:00.000Z"),
                updatedAt: new Date("2026-12-20T10:00:00.000Z"),
                isActive: true,
                ...data,
                assignedCounselor: data.assignedCounselorId ? (mockUsers[data.assignedCounselorId] || null) : null,
            };
            mockStudents[created.id] = created;
            return created;
        },
        update: async ({ where, data }) => {
            const existing = mockStudents[where.id];
            if (!existing) throw new Error("Student not found");
            const updated = {
                ...existing,
                ...data,
                assignedCounselor:
                    data.assignedCounselorId !== undefined
                        ? (data.assignedCounselorId ? mockUsers[data.assignedCounselorId] || null : null)
                        : existing.assignedCounselor,
            };
            mockStudents[where.id] = updated;
            return updated;
        },
    },
    communicationLog: {
        findUnique: async ({ where }) => {
            const log = mockLogs[where.id];
            if (!log) return null;
            return {
                ...log,
                student: mockStudents[log.studentId] || null,
                author: mockUsers[log.authorId] || { id: log.authorId, role: "COUNSELOR" },
            };
        },
        create: async ({ data }) => {
            const created = {
                id: `log-${Object.keys(mockLogs).length + 1}`,
                createdAt: new Date("2026-12-24T09:00:00.000Z"),
                ...data,
            };
            mockLogs[created.id] = created;
            return {
                ...created,
                student: mockStudents[data.studentId] || null,
                author: mockUsers[data.authorId] || null,
            };
        },
        update: async ({ where, data }) => {
            const existing = mockLogs[where.id];
            if (!existing) throw new Error("Log not found");
            const updated = { ...existing, ...data };
            mockLogs[where.id] = updated;
            return updated;
        },
    },
    pipelineStageHistory: {
        create: async ({ data }) => {
            mockHistory.push(data);
            return { id: `hist-${mockHistory.length}`, ...data };
        },
    },
    auditLog: {
        create: async () => ({}),
    },
    $transaction: async (fn) => fn(mockPrisma),
};

const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: mockPrisma,
};

const emailPath = require.resolve("../services/email.service");
require.cache[emailPath] = {
    id: emailPath,
    filename: emailPath,
    loaded: true,
    exports: {
        sendNotificationEmail: async () => ({}),
        sendWelcomeStudentEmail: async () => ({}),
        isValidEmail: () => true,
    },
};

const studentService = require("../services/student.service");
const followupService = require("../services/followup.service");

function resetMocks() {
    mockBranches = {
        "br-1": { id: "br-1", name: "Main Branch", isActive: true },
    };
    mockUsers = {
        "counselor-1": {
            id: "counselor-1",
            firstName: "Dipshikha",
            lastName: "Dawadi",
            email: "dipshikha@dreamsky.com",
            role: "COUNSELOR",
            status: "ACTIVE",
            branchId: "br-1",
        },
        "fd-1": {
            id: "fd-1",
            firstName: "Santona",
            lastName: "Khatri",
            email: "santona@dreamsky.com",
            role: "FRONT_DESK",
            status: "ACTIVE",
            branchId: "br-1",
        },
    };
    mockStudents = {};
    mockLogs = {};
    mockHistory = [];
}

test("Issue 1 — Lead Status Sync: follow-up creation & counselor assignment transitions", async (t) => {
    await t.test("createFollowUp automatically transitions a 'NEW' lead to 'FOLLOW_UP'", async () => {
        resetMocks();
        mockStudents["stu-new-1"] = {
            id: "stu-new-1",
            firstName: "Anisha",
            lastName: "Khadka",
            email: "anisha@example.com",
            currentStage: "LEAD",
            isActive: true,
            assignedCounselorId: null,
            assignedCounselor: null,
            academicBackground: { branchId: "br-1", leadStage: "NEW" },
        };

        await followupService.createFollowUp(
            {
                studentId: "stu-new-1",
                channel: "PHONE",
                direction: "OUTBOUND",
                content: "Called prospect, requested callback tomorrow",
                nextFollowUpAt: "2026-12-26T10:00:00.000Z",
            },
            "fd-1",
            { userId: "fd-1", role: "FRONT_DESK", branchId: "br-1" }
        );

        assert.equal(mockStudents["stu-new-1"].academicBackground.leadStage, "FOLLOW_UP");
        assert.equal(studentService.resolveLeadStage(mockStudents["stu-new-1"]), "FOLLOW_UP");
    });

    await t.test("createFollowUp with nextFollowUpAt transitions an 'ASSIGNED' lead to 'FOLLOW_UP'", async () => {
        resetMocks();
        mockStudents["stu-assigned-1"] = {
            id: "stu-assigned-1",
            firstName: "Rohan",
            lastName: "Thapa",
            email: "rohan@example.com",
            currentStage: "PROSPECT",
            isActive: true,
            assignedCounselorId: "counselor-1",
            assignedCounselor: mockUsers["counselor-1"],
            academicBackground: { branchId: "br-1", leadStage: "ASSIGNED" },
        };

        await followupService.createFollowUp(
            {
                studentId: "stu-assigned-1",
                channel: "PHONE",
                direction: "OUTBOUND",
                content: "Initial counseling completed, follow-up on IELTS score",
                nextFollowUpAt: "2026-12-28T11:30:00.000Z",
            },
            "counselor-1",
            { userId: "counselor-1", role: "COUNSELOR", branchId: "br-1" }
        );

        assert.equal(mockStudents["stu-assigned-1"].academicBackground.leadStage, "FOLLOW_UP");
    });

    await t.test("createFollowUp preserves 'INTERESTED' and post-enrollment stages untouched", async () => {
        resetMocks();
        mockStudents["stu-interested"] = {
            id: "stu-interested",
            firstName: "Sita",
            lastName: "KC",
            email: "sita@example.com",
            currentStage: "PROSPECT",
            isActive: true,
            assignedCounselorId: "counselor-1",
            assignedCounselor: mockUsers["counselor-1"],
            academicBackground: { branchId: "br-1", leadStage: "INTERESTED" },
        };
        mockStudents["stu-enrolled"] = {
            id: "stu-enrolled",
            firstName: "Bikash",
            lastName: "Rai",
            email: "bikash@example.com",
            currentStage: "ENROLLED",
            isActive: true,
            assignedCounselorId: "counselor-1",
            assignedCounselor: mockUsers["counselor-1"],
            academicBackground: { branchId: "br-1" },
        };

        await followupService.createFollowUp(
            {
                studentId: "stu-interested",
                channel: "PHONE",
                direction: "OUTBOUND",
                content: "Checking documents",
                nextFollowUpAt: "2026-12-29T10:00:00.000Z",
            },
            "counselor-1",
            { userId: "counselor-1", role: "COUNSELOR", branchId: "br-1" }
        );
        await followupService.createFollowUp(
            {
                studentId: "stu-enrolled",
                channel: "PHONE",
                direction: "OUTBOUND",
                content: "Checking offer letter",
                nextFollowUpAt: "2026-12-29T10:00:00.000Z",
            },
            "counselor-1",
            { userId: "counselor-1", role: "COUNSELOR", branchId: "br-1" }
        );

        assert.equal(mockStudents["stu-interested"].academicBackground.leadStage, "INTERESTED");
        assert.equal(mockStudents["stu-enrolled"].academicBackground.leadStage, undefined);
    });

    await t.test("updateFollowUp scheduling nextFollowUpAt transitions a 'NEW' lead to 'FOLLOW_UP'", async () => {
        resetMocks();
        mockStudents["stu-new-upd"] = {
            id: "stu-new-upd",
            firstName: "Kiran",
            lastName: "Gurung",
            email: "kiran@example.com",
            currentStage: "LEAD",
            isActive: true,
            assignedCounselorId: "counselor-1",
            assignedCounselor: mockUsers["counselor-1"],
            academicBackground: { branchId: "br-1", leadStage: "NEW" },
        };
        mockLogs["log-upd-1"] = {
            id: "log-upd-1",
            studentId: "stu-new-upd",
            authorId: "counselor-1",
            channel: "PHONE",
            direction: "OUTBOUND",
            content: "Left voicemail",
            nextFollowUpAt: null,
        };

        await followupService.updateFollowUp(
            "log-upd-1",
            { nextFollowUpAt: "2026-12-27T14:00:00.000Z" },
            { userId: "counselor-1", role: "COUNSELOR", branchId: "br-1" }
        );

        assert.equal(mockStudents["stu-new-upd"].academicBackground.leadStage, "FOLLOW_UP");
    });

    await t.test("createStudent and updateStudent with assignedCounselorId do not leave lead stuck in 'NEW'", async () => {
        resetMocks();
        const createdAssigned = await studentService.createStudent(
            {
                firstName: "Pratik",
                lastName: "Shrestha",
                email: "pratik@example.com",
                assignedCounselorId: "counselor-1",
            },
            { userId: "fd-1", role: "FRONT_DESK", branchId: "br-1" }
        );

        assert.equal(createdAssigned.leadStage, "ASSIGNED");
        assert.equal(mockStudents[createdAssigned.id].academicBackground.leadStage, "ASSIGNED");

        const createdUnassigned = await studentService.createStudent(
            {
                firstName: "Nisha",
                lastName: "Lama",
                email: "nisha@example.com",
            },
            { userId: "fd-1", role: "FRONT_DESK", branchId: "br-1" }
        );
        assert.equal(createdUnassigned.leadStage, "NEW");

        const updatedToAssigned = await studentService.updateStudent(
            createdUnassigned.id,
            { assignedCounselorId: "counselor-1" },
            { userId: "fd-1", role: "FRONT_DESK", branchId: "br-1" }
        );
        assert.equal(updatedToAssigned.leadStage, "ASSIGNED");
        assert.equal(mockStudents[createdUnassigned.id].academicBackground.leadStage, "ASSIGNED");
    });

    await t.test("Backward compatibility: resolveLeadStage & listStudents auto-resolve legacy 'NEW' leads that already have nextFollowUpAt or assignedCounselorId", async () => {
        resetMocks();
        // 1. Legacy lead stuck with leadStage='NEW' in DB, but already has a scheduled follow-up
        const legacyWithFollowUp = {
            id: "legacy-fu",
            firstName: "Legacy",
            lastName: "FollowUp",
            email: "legacy-fu@example.com",
            currentStage: "LEAD",
            isActive: true,
            assignedCounselorId: "counselor-1",
            assignedCounselor: mockUsers["counselor-1"],
            academicBackground: { branchId: "br-1", leadStage: "NEW" },
            communicationLogs: [{ id: "l1", nextFollowUpAt: new Date("2026-12-30T09:00:00.000Z") }],
        };
        assert.equal(studentService.resolveLeadStage(legacyWithFollowUp), "FOLLOW_UP");

        // 2. Legacy lead stuck with leadStage='NEW' in DB, no follow-up yet, but assigned to a counselor
        const legacyAssigned = {
            id: "legacy-assigned",
            firstName: "Legacy",
            lastName: "Assigned",
            email: "legacy-assigned@example.com",
            currentStage: "LEAD",
            isActive: true,
            assignedCounselorId: "counselor-1",
            assignedCounselor: mockUsers["counselor-1"],
            academicBackground: { branchId: "br-1", leadStage: "NEW" },
            communicationLogs: [],
        };
        assert.equal(studentService.resolveLeadStage(legacyAssigned), "ASSIGNED");

        // 3. Genuine brand-new unassigned lead with no follow-up stays 'NEW'
        const genuineNew = {
            id: "genuine-new",
            firstName: "Genuine",
            lastName: "New",
            email: "genuine-new@example.com",
            currentStage: "LEAD",
            isActive: true,
            assignedCounselorId: null,
            assignedCounselor: null,
            academicBackground: { branchId: "br-1", leadStage: "NEW" },
            communicationLogs: [],
        };
        assert.equal(studentService.resolveLeadStage(genuineNew), "NEW");

        mockStudents["legacy-fu"] = legacyWithFollowUp;
        const listed = await studentService.listStudents(
            { stageIn: "LEAD,PROSPECT" },
            { userId: "sa-1", role: "SUPER_ADMIN" }
        );
        const formatted = listed.students.find((s) => s.id === "legacy-fu");
        assert.equal(formatted.leadStage, "FOLLOW_UP");
        assert.equal(new Date(formatted.nextFollowUpAt).toISOString(), "2026-12-30T09:00:00.000Z");
    });
});
