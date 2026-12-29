"use strict";

process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");

const auditLogs = [];
let mockUniversities = {};
let mockCourses = {};
let mockApplications = {};
let mockVisaCases = {};

const mockPrisma = {
    university: {
        findUnique: async ({ where }) => mockUniversities[where.id] || null,
    },
    course: {
        findUnique: async ({ where }) => mockCourses[where.id] || null,
    },
    application: {
        findUnique: async ({ where }) => {
            const app = mockApplications[where.id];
            if (!app) return null;
            return {
                ...app,
                student: { id: app.studentId, isActive: true, assignedCounselorId: "c-1", assignedCounselor: { id: "c-1", branchId: "b-1" } },
                university: mockUniversities[app.universityId] || null,
                course: mockCourses[app.courseId] || null,
                visaCase: Object.values(mockVisaCases).find((v) => v.applicationId === app.id) || null,
            };
        },
        update: async ({ where, data }) => {
            const existing = mockApplications[where.id];
            if (!existing) throw new Error("Application not found");
            const updated = { ...existing, ...data };
            mockApplications[where.id] = updated;
            return {
                ...updated,
                university: mockUniversities[updated.universityId] || null,
                course: mockCourses[updated.courseId] || null,
                visaCase: Object.values(mockVisaCases).find((v) => v.applicationId === updated.id) || null,
            };
        },
    },
    visaCase: {
        findUnique: async ({ where }) => {
            const vc = mockVisaCases[where.id];
            if (!vc) return null;
            const app = mockApplications[vc.applicationId];
            return {
                ...vc,
                application: app
                    ? {
                          ...app,
                          student: { id: app.studentId, firstName: "Sita", lastName: "Rai", assignedCounselorId: "c-1", assignedCounselor: { id: "c-1", branchId: "b-1" } },
                          university: mockUniversities[app.universityId] || null,
                          course: mockCourses[app.courseId] || null,
                      }
                    : null,
            };
        },
        update: async ({ where, data }) => {
            const existing = mockVisaCases[where.id];
            if (!existing) throw new Error("Visa case not found");
            const updated = { ...existing, ...data };
            mockVisaCases[where.id] = updated;
            const app = mockApplications[updated.applicationId];
            return {
                ...updated,
                application: app
                    ? {
                          ...app,
                          student: { id: app.studentId, firstName: "Sita", lastName: "Rai", assignedCounselorId: "c-1", assignedCounselor: { id: "c-1", branchId: "b-1" } },
                          university: mockUniversities[app.universityId] || null,
                          course: mockCourses[app.courseId] || null,
                      }
                    : null,
            };
        },
    },
    auditLog: {
        create: async ({ data }) => {
            auditLogs.push(data);
            return data;
        },
    },
};

const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: mockPrisma,
};

const applicationService = require("../services/application.service");
const visaService = require("../services/visa.service");
const { validateUpdateApplication } = require("../validators/application.validator");

const superAdmin = { userId: "admin-1", role: "SUPER_ADMIN" };

function resetData() {
    auditLogs.length = 0;
    mockUniversities = {
        "u-au": { id: "u-au", name: "University of Sydney", country: { id: "c-au", name: "Australia", code: "AU" } },
        "u-us": { id: "u-us", name: "Arizona State University", country: { id: "c-us", name: "United States", code: "US" } },
    };
    mockCourses = {
        "crs-au": { id: "crs-au", name: "Master of IT", universityId: "u-au", tuitionFee: 32000, currency: "AUD" },
        "crs-us": { id: "crs-us", name: "MS Computer Science", universityId: "u-us", tuitionFee: 28000, currency: "USD" },
    };
    mockApplications = {
        "app-1": {
            id: "app-1",
            studentId: "stu-1",
            universityId: "u-au",
            courseId: "crs-au",
            tuitionFee: null,
            status: "ACCEPTED",
        },
    };
    mockVisaCases = {
        "vc-1": {
            id: "vc-1",
            applicationId: "app-1",
            status: "PREPARING",
            country: "Australia",
        },
    };
}

test("Application & Visa Placement + Per-Student Fee Override", async (t) => {
    await t.test("validateUpdateApplication rejects negative tuitionFee and accepts null/empty", () => {
        assert.doesNotThrow(() => validateUpdateApplication({ tuitionFee: null }));
        assert.doesNotThrow(() => validateUpdateApplication({ tuitionFee: "" }));
        assert.doesNotThrow(() => validateUpdateApplication({ tuitionFee: 25000 }));
        assert.throws(() => validateUpdateApplication({ tuitionFee: -100 }));
    });

    await t.test("updateApplication updates university, course, tuitionFee override, syncs visaCase country, and logs audit trail", async () => {
        resetData();
        const updated = await applicationService.updateApplication(
            "app-1",
            { universityId: "u-us", courseId: "crs-us", tuitionFee: 24500 },
            superAdmin
        );

        assert.equal(updated.universityId, "u-us");
        assert.equal(updated.courseId, "crs-us");
        assert.equal(updated.tuitionFee, 24500);
        assert.equal(updated.effectiveTuitionFee, 24500);
        // Master course fee must remain untouched
        assert.equal(mockCourses["crs-us"].tuitionFee, 28000);
        // Linked visa case country synced
        assert.equal(mockVisaCases["vc-1"].country, "United States");
        // Audit logs recorded for university, course, and tuitionFee
        assert.deepEqual(
            auditLogs.map((a) => a.field).sort(),
            ["courseId", "tuitionFee", "universityId"]
        );
    });

    await t.test("updateVisaCase updates linked application university, course, tuitionFee override, and visa country", async () => {
        resetData();
        const updated = await visaService.updateVisaCase(
            "vc-1",
            { universityId: "u-us", courseId: "crs-us", tuitionFee: 21000 },
            superAdmin
        );

        assert.equal(updated.country, "United States");
        assert.equal(mockApplications["app-1"].universityId, "u-us");
        assert.equal(mockApplications["app-1"].courseId, "crs-us");
        assert.equal(mockApplications["app-1"].tuitionFee, 21000);
        // Master course fee must remain untouched
        assert.equal(mockCourses["crs-us"].tuitionFee, 28000);
        assert.deepEqual(
            auditLogs.map((a) => a.field).sort(),
            ["courseId", "tuitionFee", "universityId"]
        );
    });
});
