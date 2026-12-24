"use strict";

process.env.NODE_ENV = "test";

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const {
    normalizePhoneDigits,
    normalizeToE164,
    buildWhatsAppClickToChatUrl,
} = require("../utils/phone.util");

// Stub prisma in require.cache BEFORE importing followup.service / student.service
const prismaPath = require.resolve("../prisma");
const mockPrisma = {
    student: {
        findUnique: async () => null,
        findMany: async () => [],
    },
    communicationLog: {
        create: async () => null,
    },
};
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: mockPrisma,
};

const followUpService = require("../services/followup.service");
const studentService = require("../services/student.service");

describe("Phase 2A: Phone Normalization & WhatsApp Click-to-Chat URL Builder", () => {
    it("normalizes Nepal mobile and landline numbers to +977 E.164", () => {
        const cases = [
            ["9801234567", "+9779801234567", "9779801234567"],
            ["974-123-4567", "+9779741234567", "9779741234567"],
            ["961 234 5678", "+9779612345678", "9779612345678"],
            ["09801234567", "+9779801234567", "9779801234567"],
            ["+977 980-123-4567", "+9779801234567", "9779801234567"],
            ["00977 9801234567", "+9779801234567", "9779801234567"],
            ["+977 09801234567", "+9779801234567", "9779801234567"],
            ["01-4412345", "+97714412345", "97714412345"],
        ];

        for (const [input, expectedE164, expectedWa] of cases) {
            const res = normalizeToE164(input);
            assert.equal(res.valid, true, `Expected valid for ${input}`);
            assert.equal(res.e164, expectedE164);
            assert.equal(res.waDigits, expectedWa);
            assert.equal(res.isNepal, true);
        }
    });

    it("normalizes international E.164 numbers", () => {
        const cases = [
            ["+61 412 345 678", "+61412345678", "61412345678"],
            ["+44 7700 900123", "+447700900123", "447700900123"],
            ["001 (415) 555-2671", "+14155552671", "14155552671"],
            ["+81-90-1234-5678", "+819012345678", "819012345678"],
        ];

        for (const [input, expectedE164, expectedWa] of cases) {
            const res = normalizeToE164(input);
            assert.equal(res.valid, true, `Expected valid for ${input}`);
            assert.equal(res.e164, expectedE164);
            assert.equal(res.waDigits, expectedWa);
            assert.equal(res.isNepal, false);
        }
    });

    it("rejects invalid, incomplete, or non-phone strings and never generates a WhatsApp URL", () => {
        const invalidInputs = [
            "",
            "   ",
            null,
            undefined,
            "12345",
            "0000000000",
            "+977 98012",
            "abc9801234567",
            "98012+34567",
            "+0123456789",
            "+1234567890123456", // 16 digits (> E.164 max 15)
            "1234567890",        // 10 digits without '+' and not valid Nepal 96/97/98 mobile
        ];

        for (const bad of invalidInputs) {
            const res = buildWhatsAppClickToChatUrl(bad, "Hello");
            assert.equal(res.valid, false, `Expected invalid for ${String(bad)}`);
            assert.equal(res.url, null);
            assert.ok(res.error && res.error.length > 0);
        }
    });

    it("generates properly encoded https://wa.me/ URLs with special characters and Unicode", () => {
        const msg = "Hello Rohan & Sita!\nFee: 100% + Q&A? नमस्ते";
        const res = buildWhatsAppClickToChatUrl("980-123-4567", msg);
        assert.equal(res.valid, true);
        assert.equal(res.e164, "+9779801234567");
        assert.equal(
            res.url,
            `https://wa.me/9779801234567?text=${encodeURIComponent(msg)}`
        );
    });

    it("preserves legacy normalizePhoneDigits last-10-digit behavior for duplicate detection", async () => {
        assert.equal(normalizePhoneDigits("+977 980-123-4567"), "9801234567");
        assert.equal(normalizePhoneDigits("9801234567"), "9801234567");

        mockPrisma.student.findMany = async () => [
            {
                id: "stu-1",
                firstName: "Rohan",
                lastName: "Shah",
                email: "rohan@example.com",
                phone: "+977 980-123-4567",
                currentStage: "LEAD",
                isActive: true,
                academicBackground: { branchId: "br-1", leadStage: "NEW" },
                assignedCounselor: null,
            },
        ];

        const dup = await studentService.checkDuplicateStudent(
            { phone: "9801234567" },
            { id: "u-fd", role: "FRONT_DESK", branchId: "br-1" },
            { prismaClient: mockPrisma }
        );
        assert.equal(dup.hasDuplicate, true);
        assert.equal(dup.matches.length, 1);
        assert.equal(dup.matches[0].matchedBy, "phone");
    });
});

describe("Phase 2A: WhatsApp CommunicationLog Creation & RBAC Authorization", () => {
    let createdLogPayload = null;

    beforeEach(() => {
        createdLogPayload = null;
        mockPrisma.student.findUnique = async ({ where }) => {
            if (where.id === "stu-br1-c1") {
                return {
                    id: "stu-br1-c1",
                    email: "student@example.com",
                    firstName: "Aarav",
                    lastName: "Karki",
                    isActive: true,
                    assignedCounselorId: "counselor-1",
                    academicBackground: { branchId: "branch-1" },
                    assignedCounselor: { id: "counselor-1", branchId: "branch-1" },
                };
            }
            return null;
        };
        mockPrisma.communicationLog.create = async ({ data }) => {
            createdLogPayload = data;
            return { id: "log-1", ...data };
        };
    });

    it("records OUTBOUND WHATSAPP CommunicationLog for assigned COUNSELOR", async () => {
        const log = await followUpService.createFollowUp(
            {
                studentId: "stu-br1-c1",
                channel: "WHATSAPP",
                direction: "OUTBOUND",
                content: "[WhatsApp Click-to-Chat initiated]\nHello Aarav, following up.",
            },
            "counselor-1",
            { userId: "counselor-1", role: "COUNSELOR", branchId: "branch-1" }
        );

        assert.equal(log.id, "log-1");
        assert.equal(createdLogPayload.channel, "WHATSAPP");
        assert.equal(createdLogPayload.direction, "OUTBOUND");
        assert.equal(createdLogPayload.authorId, "counselor-1");
        assert.equal(createdLogPayload.studentId, "stu-br1-c1");
    });

    it("blocks COUNSELOR from logging WhatsApp communication for unassigned student", async () => {
        await assert.rejects(
            () =>
                followUpService.createFollowUp(
                    {
                        studentId: "stu-br1-c1",
                        channel: "WHATSAPP",
                        direction: "OUTBOUND",
                        content: "[WhatsApp Click-to-Chat initiated]\nHello",
                    },
                    "counselor-2",
                    { userId: "counselor-2", role: "COUNSELOR", branchId: "branch-1" }
                ),
            (err) => err.statusCode === 403 && err.code === "FORBIDDEN"
        );
        assert.equal(createdLogPayload, null);
    });

    it("allows FRONT_DESK in same branch and blocks cross-branch FRONT_DESK", async () => {
        const ok = await followUpService.createFollowUp(
            {
                studentId: "stu-br1-c1",
                channel: "WHATSAPP",
                direction: "OUTBOUND",
                content: "[WhatsApp Click-to-Chat initiated]\nFront desk check-in",
            },
            "fd-1",
            { userId: "fd-1", role: "FRONT_DESK", branchId: "branch-1" }
        );
        assert.equal(ok.channel, "WHATSAPP");

        createdLogPayload = null;
        await assert.rejects(
            () =>
                followUpService.createFollowUp(
                    {
                        studentId: "stu-br1-c1",
                        channel: "WHATSAPP",
                        direction: "OUTBOUND",
                        content: "[WhatsApp Click-to-Chat initiated]\nCross-branch attempt",
                    },
                    "fd-2",
                    { userId: "fd-2", role: "FRONT_DESK", branchId: "branch-2" }
                ),
            (err) => err.statusCode === 403 && err.code === "FORBIDDEN"
        );
        assert.equal(createdLogPayload, null);
    });

    it("blocks unauthorized roles (STUDENT / TEACHER) from logging communications", async () => {
        await assert.rejects(
            () =>
                followUpService.createFollowUp(
                    {
                        studentId: "stu-br1-c1",
                        channel: "WHATSAPP",
                        direction: "OUTBOUND",
                        content: "Unauthorized",
                    },
                    "teacher-1",
                    { userId: "teacher-1", role: "TEACHER", branchId: "branch-1" }
                ),
            (err) => err.statusCode === 403 && err.code === "INSUFFICIENT_ROLE"
        );
    });
});
