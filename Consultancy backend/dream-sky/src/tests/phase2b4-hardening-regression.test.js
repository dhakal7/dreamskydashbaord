"use strict";

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET ||
    "test_access_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";
process.env.JWT_REFRESH_SECRET =
    process.env.JWT_REFRESH_SECRET ||
    "test_refresh_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const TEST_ENC_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_ENV = {
    NODE_ENV: "test",
    DOCUMENT_ENCRYPTION_KEY: TEST_ENC_KEY,
    META_APP_SECRET: "phase2b4_env_app_secret_000",
    META_WEBHOOK_VERIFY_TOKEN: "phase2b4_env_verify_token_000",
};

const state = {
    students: new Map(),
    counts: {},
    countErrors: {},
    regNullTables: new Set(),
    deletedIds: [],
    softUpdated: [],
    txRolledBack: false,
    auditLogs: [],
    seenSql: [],
};

function makeCountDelegate(key) {
    return {
        count: async () => {
            if (state.countErrors[key]) throw state.countErrors[key];
            return state.counts[key] || 0;
        },
    };
}

const prismaMock = {
    student: {
        findUnique: async ({ where }) => state.students.get(where.id) || null,
        update: async ({ where, data }) => {
            const existing = state.students.get(where.id);
            const next = { ...existing, ...data };
            state.students.set(where.id, next);
            state.softUpdated.push({ id: where.id, data });
            return next;
        },
        updateMany: async ({ where, data }) => {
            const existing = state.students.get(where.id);
            if (!existing) return { count: 0 };
            if (where.isActive !== undefined && existing.isActive !== where.isActive) {
                return { count: 0 };
            }
            const next = { ...existing, ...data };
            state.students.set(where.id, next);
            state.softUpdated.push({ id: where.id, data });
            return { count: 1 };
        },
        delete: async ({ where }) => {
            state.deletedIds.push(where.id);
            return { id: where.id };
        },
    },
    user: { findFirst: async () => null },
    payment: makeCountDelegate("payment"),
    commission: makeCountDelegate("commission"),
    application: makeCountDelegate("application"),
    document: makeCountDelegate("document"),
    enrollment: makeCountDelegate("enrollment"),
    appointment: makeCountDelegate("appointment"),
    communicationLog: makeCountDelegate("communicationLog"),
    attendanceRecord: makeCountDelegate("attendanceRecord"),
    testScore: makeCountDelegate("testScore"),
    recommendationResult: makeCountDelegate("recommendationResult"),
    quotation: makeCountDelegate("quotation"),
    testBooking: makeCountDelegate("testBooking"),
    pipelineStageHistory: makeCountDelegate("pipelineStageHistory"),
    metaLeadSubmission: makeCountDelegate("metaLeadSubmission"),
    metaContactLink: makeCountDelegate("metaContactLink"),
    metaMessageLog: makeCountDelegate("metaMessageLog"),
    metaStagedDocument: makeCountDelegate("metaStagedDocument"),
    pipelineStageHistoryCreate: null,
    auditLog: {
        create: async ({ data }) => {
            state.auditLogs.push(data);
            return data;
        },
    },
    $queryRaw: async (...args) => {
        const sql = Array.isArray(args[0]) ? args[0].join(" ") : String(args[0]);
        state.seenSql.push(sql);
        if (sql.includes("FOR UPDATE")) {
            return state.students.has(args[1]) ? [{ id: args[1] }] : [];
        }
        if (sql.includes("to_regclass")) {
            const qualified = String(args[1] || "");
            for (const tbl of state.regNullTables) {
                if (qualified.includes(`"${tbl}"`)) return [{ oid: null }];
            }
            return [{ oid: qualified }];
        }
        return [];
    },
    $transaction: async (fn) => {
        const snapshotStudents = new Map(
            Array.from(state.students.entries()).map(([k, v]) => [k, { ...v }])
        );
        const snapshotAudits = [...state.auditLogs];
        try {
            return await fn(prismaMock);
        } catch (err) {
            state.students = snapshotStudents;
            state.auditLogs = snapshotAudits;
            state.txRolledBack = true;
            throw err;
        }
    },
};

// Inject mocked Prisma before requiring student.service
const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: prismaMock,
};

const studentService = require("../services/student.service");
const metaConfigService = require("../services/meta-config.service");

describe("Phase 2B.4 — Pre-Meta Hardening & Regression Completion (Mocked Prisma)", () => {
    beforeEach(() => {
        state.students = new Map([
            [
                "stu-lead-br1",
                {
                    id: "stu-lead-br1",
                    firstName: "Aarav",
                    lastName: "Shrestha",
                    currentStage: "LEAD",
                    isActive: true,
                    assignedCounselorId: null,
                    assignedCounselor: null,
                    academicBackground: { branchId: "br-1", leadStage: "NEW" },
                },
            ],
            [
                "stu-enrolled-br1",
                {
                    id: "stu-enrolled-br1",
                    firstName: "Sita",
                    lastName: "Karki",
                    currentStage: "ENROLLED",
                    isActive: true,
                    assignedCounselorId: "co-1",
                    assignedCounselor: { id: "co-1", branchId: "br-1" },
                    academicBackground: { branchId: "br-1" },
                },
            ],
            [
                "stu-lead-br2",
                {
                    id: "stu-lead-br2",
                    firstName: "Bikash",
                    lastName: "Tamang",
                    currentStage: "LEAD",
                    isActive: true,
                    assignedCounselorId: null,
                    assignedCounselor: null,
                    academicBackground: { branchId: "br-2", leadStage: "NEW" },
                },
            ],
        ]);
        state.counts = {};
        state.countErrors = {};
        state.regNullTables = new Set();
        state.deletedIds = [];
        state.softUpdated = [];
        state.txRolledBack = false;
        state.auditLogs = [];
        state.seenSql = [];
    });

    describe("R1: Student hard-delete protects Quotation, TestBooking, PipelineStageHistory & Meta relations", () => {
        it("blocks permanent deletion when student has Quotation rows (prevents CASCADE delete)", async () => {
            state.counts.quotation = 2;

            await assert.rejects(
                () => studentService.deleteStudent("stu-lead-br1"),
                (err) => {
                    assert.equal(err.statusCode, 409);
                    assert.equal(err.code, "CANNOT_DELETE_STUDENT_WITH_DEPENDENCIES");
                    assert.match(err.message, /2 quotation\(s\)/);
                    return true;
                }
            );
            assert.deepEqual(state.deletedIds, []);
            assert.equal(state.txRolledBack, true);
        });

        it("blocks permanent deletion when student has TestBooking rows (prevents SetNull link loss)", async () => {
            state.counts.testBooking = 1;

            await assert.rejects(
                () => studentService.deleteStudent("stu-lead-br1"),
                (err) => {
                    assert.equal(err.statusCode, 409);
                    assert.match(err.message, /1 test booking\(s\)/);
                    return true;
                }
            );
            assert.deepEqual(state.deletedIds, []);
        });

        it("blocks permanent deletion when student has PipelineStageHistory rows (prevents CASCADE delete)", async () => {
            state.counts.pipelineStageHistory = 3;

            await assert.rejects(
                () => studentService.deleteStudent("stu-lead-br1"),
                (err) => {
                    assert.equal(err.statusCode, 409);
                    assert.match(err.message, /3 pipeline stage history/);
                    return true;
                }
            );
            assert.deepEqual(state.deletedIds, []);
        });

        it("reports combined Quotation, TestBooking, PipelineStageHistory, and Meta dependencies together", async () => {
            state.counts.quotation = 1;
            state.counts.testBooking = 2;
            state.counts.pipelineStageHistory = 4;
            state.counts.metaContactLink = 1;
            state.counts.metaLeadSubmission = 1;

            await assert.rejects(
                () => studentService.deleteStudent("stu-lead-br1"),
                (err) => {
                    assert.equal(err.statusCode, 409);
                    assert.match(err.message, /1 quotation\(s\)/);
                    assert.match(err.message, /2 test booking\(s\)/);
                    assert.match(err.message, /4 pipeline stage history/);
                    assert.match(err.message, /1 Meta lead submission\(s\)/);
                    assert.match(err.message, /1 Meta contact link\(s\)/);
                    return true;
                }
            );
            assert.deepEqual(state.deletedIds, []);
        });

        it("skips missing Quotation, TestBooking, and Meta tables when to_regclass returns null", async () => {
            state.regNullTables = new Set([
                "Quotation",
                "TestBooking",
                "MetaLeadSubmission",
                "MetaContactLink",
                "MetaMessageLog",
                "MetaStagedDocument",
            ]);
            // Guard: if any missing table delegate is called, fail the test.
            state.countErrors.quotation = new Error("Quotation table does not exist");
            state.countErrors.testBooking = new Error("TestBooking table does not exist");
            state.countErrors.metaContactLink = new Error("MetaContactLink table does not exist");

            const result = await studentService.deleteStudent("stu-lead-br1");
            assert.deepEqual(result, { id: "stu-lead-br1", deleted: true });
            assert.equal(state.seenSql.filter((s) => s.includes("to_regclass")).length, 7);
            assert.deepEqual(state.deletedIds, ["stu-lead-br1"]);
        });

        it("rolls back and propagates unexpected DB errors on Quotation count", async () => {
            state.countErrors.quotation = Object.assign(new Error("Serialization failure"), { code: "40001" });

            await assert.rejects(
                () => studentService.deleteStudent("stu-lead-br1"),
                (err) => {
                    assert.equal(err.code, "40001");
                    return true;
                }
            );
            assert.deepEqual(state.deletedIds, []);
            assert.equal(state.txRolledBack, true);
        });
    });

    describe("R1 (soft-delete contract): softDeleteStudent() remains isolated from hard delete", () => {
        it("soft-deletes a LEAD with reason and branch scope without calling student.delete()", async () => {
            const res = await studentService.softDeleteStudent(
                "stu-lead-br1",
                { id: "fd-1", userId: "fd-1", role: "FRONT_DESK", branchId: "br-1" },
                "Duplicate walk-in inquiry"
            );
            assert.equal(res.isActive, false);
            assert.equal(res.trashReason, "Duplicate walk-in inquiry");
            assert.equal(res.trashedById, "fd-1");
            assert.equal(state.students.get("stu-lead-br1").isActive, false);
            assert.equal(state.students.get("stu-lead-br1").academicBackground.trashReason, "Duplicate walk-in inquiry");
            assert.equal(state.auditLogs.length, 2);
            assert.deepEqual(state.deletedIds, []);
            assert.equal(state.softUpdated.length, 1);
        });

        it("blocks soft-deleting an ENROLLED student and blocks cross-branch FRONT_DESK", async () => {
            await assert.rejects(
                () =>
                    studentService.softDeleteStudent(
                        "stu-enrolled-br1",
                        { id: "sa-1", userId: "sa-1", role: "SUPER_ADMIN" },
                        "Should fail"
                    ),
                (err) => {
                    assert.equal(err.statusCode, 400);
                    assert.equal(err.code, "CANNOT_TRASH_ENROLLED_STUDENT");
                    return true;
                }
            );

            await assert.rejects(
                () =>
                    studentService.softDeleteStudent(
                        "stu-lead-br2",
                        { id: "fd-1", userId: "fd-1", role: "FRONT_DESK", branchId: "br-1" },
                        "Cross branch attempt"
                    ),
                (err) => {
                    assert.equal(err.statusCode, 403);
                    return true;
                }
            );
            assert.deepEqual(state.deletedIds, []);
        });

        it("blocks COUNSELOR and missing reason on softDeleteStudent()", async () => {
            await assert.rejects(
                () =>
                    studentService.softDeleteStudent(
                        "stu-lead-br1",
                        { id: "co-1", userId: "co-1", role: "COUNSELOR", branchId: "br-1" },
                        "Not allowed"
                    ),
                (err) => {
                    assert.equal(err.statusCode, 403);
                    return true;
                }
            );

            await assert.rejects(
                () =>
                    studentService.softDeleteStudent(
                        "stu-lead-br1",
                        { id: "sa-1", userId: "sa-1", role: "SUPER_ADMIN" },
                        "   "
                    ),
                (err) => {
                    assert.equal(err.statusCode, 400);
                    assert.equal(err.code, "MISSING_TRASH_REASON");
                    return true;
                }
            );
        });
    });

    describe("R5: Meta integration config transaction safety & concurrency (mocked)", () => {
        function createSerializedConfigClient({ injectFirstCreateP2002 = false, alwaysCreateP2002 = false } = {}) {
            let row = null;
            let createCalls = 0;
            let lockAcquisitions = 0;
            const auditLogs = [];
            let chain = Promise.resolve();

            const client = {
                auditLogs,
                getRow: () => (row ? { ...row } : null),
                getCreateCalls: () => createCalls,
                getLockAcquisitions: () => lockAcquisitions,
                metaIntegrationConfig: {
                    findUnique: async () => (row ? { ...row } : null),
                },
                $transaction: async (fn) => {
                    let release;
                    const prev = chain;
                    chain = new Promise((resolve) => {
                        release = resolve;
                    });
                    await prev;

                    const snapshotRow = row ? { ...row } : null;
                    const snapshotAudits = [...auditLogs];
                    const tx = {
                        $executeRaw: async (...args) => {
                            const sql = Array.isArray(args[0]) ? args[0].join(" ") : String(args[0]);
                            if (sql.includes("pg_advisory_xact_lock")) {
                                lockAcquisitions += 1;
                            }
                            return 1;
                        },
                        branch: {
                            findUnique: async ({ where }) =>
                                where.id === "br-1" ? { id: "br-1", isActive: true } : null,
                        },
                        metaIntegrationConfig: {
                            findUnique: async () => (row ? { ...row } : null),
                            create: async ({ data }) => {
                                createCalls += 1;
                                if (alwaysCreateP2002) {
                                    throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
                                }
                                if (injectFirstCreateP2002 && createCalls === 1) {
                                    // Simulate another worker committing first just before our INSERT.
                                    row = {
                                        id: "cfg-winner",
                                        platform: data.platform,
                                        isEnabled: false,
                                        tokenKeyVersion: 1,
                                        encryptedAccessToken: "winner_cipher",
                                        tokenFingerprint: "win...1234",
                                        createdAt: new Date(),
                                        updatedAt: new Date(),
                                    };
                                    throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
                                }
                                row = {
                                    id: "cfg-1",
                                    ...data,
                                    createdAt: new Date(),
                                    updatedAt: new Date(),
                                };
                                return { ...row };
                            },
                            update: async ({ data }) => {
                                row = { ...row, ...data, updatedAt: new Date() };
                                return { ...row };
                            },
                        },
                        auditLog: {
                            create: async ({ data }) => {
                                auditLogs.push(data);
                                return data;
                            },
                        },
                    };

                    try {
                        return await fn(tx);
                    } catch (err) {
                        // Do NOT roll back the simulated winning concurrent row if P2002 fired after winner committed.
                        if (!(err && err.code === "P2002" && injectFirstCreateP2002 && createCalls === 1)) {
                            row = snapshotRow;
                        }
                        auditLogs.length = 0;
                        auditLogs.push(...snapshotAudits);
                        throw err;
                    } finally {
                        release();
                    }
                },
            };
            return client;
        }

        it("retries cleanly once on P2002 during concurrent create-vs-create and produces one config with monotonic version", async () => {
            const client = createSerializedConfigClient({ injectFirstCreateP2002: true });
            const secret = "EAAG_concurrent_secret_token_alpha_987654";

            const saved = await metaConfigService.upsertIntegrationConfig(
                { id: "sa-1", role: "SUPER_ADMIN" },
                "WHATSAPP_CLOUD",
                { accessToken: secret, defaultBranchId: "br-1" },
                { prismaClient: client, env: TEST_ENV }
            );

            assert.equal(saved.tokenKeyVersion, 2);
            assert.equal(client.getCreateCalls(), 1);
            assert.equal(client.auditLogs.length, 1);
            assert.equal(client.auditLogs[0].field, "config_updated");
            const oldVal = JSON.parse(client.auditLogs[0].oldValue);
            assert.equal(oldVal.tokenKeyVersion, 1);
            // Redaction check: plaintext secret never leaked in response or audit log
            assert.equal(JSON.stringify(saved).includes(secret), false);
            assert.equal(JSON.stringify(client.auditLogs).includes(secret), false);
            assert.notEqual(client.getRow().encryptedAccessToken, secret);
        });

        it("returns 409 CONCURRENT_CONFIG_UPDATE if P2002 persists after retry", async () => {
            const client = createSerializedConfigClient({ alwaysCreateP2002: true });

            await assert.rejects(
                () =>
                    metaConfigService.upsertIntegrationConfig(
                        { id: "sa-1", role: "SUPER_ADMIN" },
                        "FACEBOOK_LEADS",
                        { pageId: "123456" },
                        { prismaClient: client, env: TEST_ENV }
                    ),
                (err) => {
                    assert.equal(err.statusCode, 409);
                    assert.equal(err.code, "CONCURRENT_CONFIG_UPDATE");
                    return true;
                }
            );
            assert.equal(client.getCreateCalls(), 2);
            assert.equal(client.auditLogs.length, 0);
        });

        it("serializes 3 concurrent rotateIntegrationCredentials() calls with advisory lock and monotonic versions", async () => {
            const client = createSerializedConfigClient();
            const secrets = [
                "EAAG_rotate_secret_v1_aaaa1111",
                "EAAG_rotate_secret_v2_bbbb2222",
                "EAAG_rotate_secret_v3_cccc3333",
            ];

            const results = await Promise.all(
                secrets.map((token) =>
                    metaConfigService.rotateIntegrationCredentials(
                        { id: "sa-1", role: "SUPER_ADMIN" },
                        "WHATSAPP_CLOUD",
                        { accessToken: token },
                        { prismaClient: client, env: TEST_ENV }
                    )
                )
            );

            assert.equal(client.getLockAcquisitions(), 3);
            assert.deepEqual(
                results.map((r) => r.tokenKeyVersion).sort(),
                [1, 2, 3]
            );
            assert.equal(client.getRow().tokenKeyVersion, 3);
            assert.equal(client.auditLogs.length, 3);
            assert.deepEqual(
                client.auditLogs.map((a) => JSON.parse(a.oldValue).tokenKeyVersion),
                [0, 1, 2]
            );
            assert.deepEqual(
                client.auditLogs.map((a) => JSON.parse(a.newValue).tokenKeyVersion),
                [1, 2, 3]
            );
            for (const s of secrets) {
                assert.equal(JSON.stringify(results).includes(s), false);
                assert.equal(JSON.stringify(client.auditLogs).includes(s), false);
            }
        });
    });
});
