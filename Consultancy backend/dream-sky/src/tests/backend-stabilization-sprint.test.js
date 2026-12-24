"use strict";

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET ||
    "test_access_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";
process.env.JWT_REFRESH_SECRET =
    process.env.JWT_REFRESH_SECRET ||
    "test_refresh_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const jwt = require("jsonwebtoken");

const TEST_ENC_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const users = new Map([
    ["sa-1", { id: "sa-1", role: "SUPER_ADMIN", status: "ACTIVE", branchId: null, studentId: null }],
    ["ba-1", { id: "ba-1", role: "BRANCH_ADMIN", status: "ACTIVE", branchId: "br-1", studentId: null }],
    ["fd-1", { id: "fd-1", role: "FRONT_DESK", status: "ACTIVE", branchId: "br-1", studentId: null }],
    ["co-1", { id: "co-1", role: "COUNSELOR", status: "ACTIVE", branchId: "br-1", studentId: null }],
    ["co-2", { id: "co-2", role: "COUNSELOR", status: "ACTIVE", branchId: "br-2", studentId: null }],
    ["tchr-1", { id: "tchr-1", role: "TEACHER", status: "ACTIVE", branchId: "br-1", studentId: null }],
    ["stu-u-1", { id: "stu-u-1", role: "STUDENT", status: "ACTIVE", branchId: null, studentId: "stu-co1" }],
    ["ra-1", { id: "ra-1", role: "REFERRAL_AGENT", status: "ACTIVE", branchId: null, studentId: null }],
]);

const students = new Map([
    [
        "stu-co1",
        {
            id: "stu-co1",
            assignedCounselorId: "co-1",
            assignedCounselor: { id: "co-1", branchId: "br-1" },
            academicBackground: { branchId: "br-1" },
        },
    ],
    [
        "stu-co2",
        {
            id: "stu-co2",
            assignedCounselorId: "co-2",
            assignedCounselor: { id: "co-2", branchId: "br-2" },
            academicBackground: { branchId: "br-2" },
        },
    ],
    [
        "stu-unassigned-br1",
        {
            id: "stu-unassigned-br1",
            assignedCounselorId: null,
            assignedCounselor: null,
            academicBackground: { branchId: "br-1" },
        },
    ],
]);

// Shared mutable hooks for mocked Prisma delegates
const hooks = {
    queryRawImpl: null,
    metaCounts: {
        metaLeadSubmission: 0,
        metaContactLink: 0,
        metaMessageLog: 0,
        metaStagedDocument: 0,
    },
    metaCountError: null,
    deletedStudentIds: [],
    transactionCalled: false,
    auditLogRef: undefined,
    updatedApplications: [],
};

const prismaMock = {
    user: {
        findUnique: async ({ where }) => users.get(where.id) || null,
        findFirst: async () => null,
    },
    student: {
        findUnique: async ({ where }) => students.get(where.id) || null,
        delete: async ({ where }) => {
            hooks.deletedStudentIds.push(where.id);
            return { id: where.id };
        },
    },
    payment: { count: async () => 0 },
    commission: { count: async () => 0 },
    application: {
        count: async () => 0,
        findUnique: async ({ where }) =>
            where.id === "app-1"
                ? {
                      id: "app-1",
                      status: "SUBMITTED",
                      studentId: "stu-co1",
                      intake: "Fall 2026",
                      notes: "",
                      student: {
                          id: "stu-co1",
                          assignedCounselorId: "co-1",
                          assignedCounselor: { id: "co-1", branchId: "br-1" },
                          academicBackground: { branchId: "br-1" },
                      },
                  }
                : null,
        update: async ({ where, data }) => {
            hooks.updatedApplications.push({ id: where.id, data });
            return { id: where.id, ...data };
        },
    },
    visaCase: {
        findFirst: async () => null,
        create: async ({ data }) => data,
    },
    document: { count: async () => 0 },
    enrollment: { count: async () => 0 },
    appointment: { count: async () => 0 },
    communicationLog: { count: async () => 0 },
    attendanceRecord: { count: async () => 0 },
    testScore: { count: async () => 0 },
    recommendationResult: {
        count: async () => 0,
        findFirst: async ({ where }) => ({
            id: "rec-1",
            recordId: where.recordId,
            results: [],
            generatedAt: new Date(),
        }),
        findMany: async ({ where }) => [
            { id: "rec-1", recordId: where.recordId, results: [], generatedAt: new Date() },
        ],
        create: async ({ data }) => ({ id: "rec-new", ...data, generatedAt: new Date() }),
    },
    country: { findMany: async () => [{ id: "c-uk" }] },
    course: { findMany: async () => [] },
    partnerConsultancy: {
        findMany: async () => [{ id: "pc-1", name: "Partner A" }],
        findFirst: async () => null,
        create: async ({ data }) => ({ id: "pc-new", name: data.name }),
    },
    metaLeadSubmission: {
        count: async () => {
            if (hooks.metaCountError) throw hooks.metaCountError;
            return hooks.metaCounts.metaLeadSubmission;
        },
    },
    metaContactLink: {
        count: async () => {
            if (hooks.metaCountError) throw hooks.metaCountError;
            return hooks.metaCounts.metaContactLink;
        },
    },
    metaMessageLog: {
        count: async () => {
            if (hooks.metaCountError) throw hooks.metaCountError;
            return hooks.metaCounts.metaMessageLog;
        },
    },
    metaStagedDocument: {
        count: async () => {
            if (hooks.metaCountError) throw hooks.metaCountError;
            return hooks.metaCounts.metaStagedDocument;
        },
    },
    $queryRaw: async (...args) => {
        if (hooks.queryRawImpl) return hooks.queryRawImpl(...args);
        const sql = Array.isArray(args[0]) ? args[0].join(" ") : String(args[0]);
        if (sql.includes("FOR UPDATE")) return [{ id: args[1] }];
        if (sql.includes("to_regclass")) return [{ oid: args[1] }];
        return [];
    },
    $transaction: async (fn) => {
        hooks.transactionCalled = true;
        return fn(prismaMock);
    },
};

// Inject prisma mock before requiring services/routes
const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: prismaMock,
};

const studentService = require("../services/student.service");
const applicationService = require("../services/application.service");
const metaWebhookService = require("../services/meta-webhook.service");
const metaConfigService = require("../services/meta-config.service");
const notificationRoutes = require("../routes/notification.routes");
const partnerConsultancyRoutes = require("../routes/partner-consultancy.routes");
const recommendationRoutes = require("../routes/recommendation.routes");

function signToken(userId) {
    const user = users.get(userId);
    return jwt.sign(
        {
            userId: user.id,
            role: user.role,
            branchId: user.branchId,
            studentId: user.studentId,
        },
        process.env.JWT_ACCESS_SECRET,
        { expiresIn: "1h" }
    );
}

function buildTestApp() {
    const app = express();
    app.use(express.json());
    app.use("/api/notifications", notificationRoutes);
    app.use("/api/partner-consultancies", partnerConsultancyRoutes);
    app.use("/api/recommendations", recommendationRoutes);
    app.use((err, _req, res, _next) => {
        const status = err.statusCode || 500;
        res.status(status).json({
            success: false,
            error: {
                code: err.code || "INTERNAL_ERROR",
                message: err.message,
            },
        });
    });
    return app;
}

function makeRequest(server, method, path, { token, body } = {}) {
    const addr = server.address();
    return new Promise((resolve, reject) => {
        const payload = body !== undefined ? JSON.stringify(body) : null;
        const req = http.request(
            {
                hostname: "127.0.0.1",
                port: addr.port,
                path,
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
                    try {
                        json = raw ? JSON.parse(raw) : null;
                    } catch {
                        // ignore non-JSON
                    }
                    resolve({ status: res.statusCode, body: json });
                });
            }
        );
        req.on("error", reject);
        if (payload) req.write(payload);
        req.end();
    });
}

describe("Consolidated Backend Stabilization Sprint — Phase B Fixes", () => {
    let server;

    before(async () => {
        const app = buildTestApp();
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    });

    after(async () => {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    beforeEach(() => {
        hooks.queryRawImpl = null;
        hooks.metaCounts = {
            metaLeadSubmission: 0,
            metaContactLink: 0,
            metaMessageLog: 0,
            metaStagedDocument: 0,
        };
        hooks.metaCountError = null;
        hooks.deletedStudentIds = [];
        hooks.transactionCalled = false;
        hooks.updatedApplications = [];
        delete prismaMock.auditLog;
    });

    describe("B1: deleteStudent() transactional locking & Meta table safety", () => {
        it("runs inside $transaction with FOR UPDATE lock and blocks deletion when Meta dependencies exist", async () => {
            const seenSql = [];
            hooks.queryRawImpl = async (...args) => {
                const sql = Array.isArray(args[0]) ? args[0].join(" ") : String(args[0]);
                seenSql.push(sql);
                if (sql.includes("FOR UPDATE")) return [{ id: "stu-co1" }];
                if (sql.includes("to_regclass")) return [{ oid: args[1] }];
                return [];
            };
            hooks.metaCounts.metaContactLink = 2;

            await assert.rejects(
                () => studentService.deleteStudent("stu-co1"),
                (err) => {
                    assert.equal(err.statusCode, 409);
                    assert.equal(err.code, "CANNOT_DELETE_STUDENT_WITH_DEPENDENCIES");
                    assert.match(err.message, /2 Meta contact link\(s\)/);
                    return true;
                }
            );

            assert.equal(hooks.transactionCalled, true);
            assert.equal(seenSql.some((s) => s.includes("FOR UPDATE")), true);
            assert.equal(seenSql.filter((s) => s.includes("to_regclass")).length, 4);
            assert.deepEqual(hooks.deletedStudentIds, []);
        });

        it("skips missing Meta tables cleanly when to_regclass returns null (pre-migration safety)", async () => {
            hooks.queryRawImpl = async (...args) => {
                const sql = Array.isArray(args[0]) ? args[0].join(" ") : String(args[0]);
                if (sql.includes("FOR UPDATE")) return [{ id: "stu-clean" }];
                if (sql.includes("to_regclass")) return [{ oid: null }];
                return [];
            };
            // If delegate.count were invoked despite missing table, it would throw.
            hooks.metaCountError = new Error("Should not query missing Meta table");

            const res = await studentService.deleteStudent("stu-clean");
            assert.deepEqual(res, { id: "stu-clean", deleted: true });
            assert.equal(hooks.transactionCalled, true);
            assert.deepEqual(hooks.deletedStudentIds, ["stu-clean"]);
        });

        it("propagates unexpected database errors on Meta counts instead of swallowing them", async () => {
            hooks.metaCountError = Object.assign(new Error("Connection terminated unexpectedly"), {
                code: "ECONNRESET",
            });

            await assert.rejects(
                () => studentService.deleteStudent("stu-co1"),
                (err) => {
                    assert.equal(err.code, "ECONNRESET");
                    return true;
                }
            );
            assert.deepEqual(hooks.deletedStudentIds, []);
        });

        it("returns 404 STUDENT_NOT_FOUND when FOR UPDATE lock finds no row", async () => {
            hooks.queryRawImpl = async (...args) => {
                const sql = Array.isArray(args[0]) ? args[0].join(" ") : String(args[0]);
                if (sql.includes("FOR UPDATE")) return [];
                return [];
            };

            await assert.rejects(
                () => studentService.deleteStudent("stu-missing"),
                (err) => {
                    assert.equal(err.statusCode, 404);
                    assert.equal(err.code, "STUDENT_NOT_FOUND");
                    return true;
                }
            );
        });
    });

    describe("B2 & B3: Meta webhook retry state guard & atomic AuditLog rollback", () => {
        it("B2: rejects manual retry of RECEIVED webhook event with 409 EVENT_NOT_ATTEMPTED", async () => {
            const client = {
                metaWebhookEvent: {
                    findUnique: async () => ({
                        id: "evt-1",
                        status: "RECEIVED",
                        attemptCount: 0,
                        maxAttempts: 5,
                    }),
                },
            };

            await assert.rejects(
                () => metaWebhookService.retryWebhookEvent({ id: "sa-1", role: "SUPER_ADMIN" }, "evt-1", {}, { prismaClient: client }),
                (err) => {
                    assert.equal(err.statusCode, 409);
                    assert.equal(err.code, "EVENT_NOT_ATTEMPTED");
                    return true;
                }
            );
        });

        it("B3: rolls back retryWebhookEvent() when AuditLog.create fails inside $transaction", async () => {
            let persisted = {
                id: "evt-failed",
                platform: "WHATSAPP_CLOUD",
                externalEventId: "wamid-1",
                status: "FAILED",
                attemptCount: 1,
                maxAttempts: 5,
                deliveryCount: 1,
                lockedAt: null,
                lockToken: null,
                nextRetryAt: null,
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const client = {
                metaWebhookEvent: {
                    findUnique: async () => ({ ...persisted }),
                },
                $transaction: async (fn) => {
                    const snapshot = { ...persisted };
                    const tx = {
                        metaWebhookEvent: {
                            updateMany: async ({ data }) => {
                                persisted = { ...persisted, ...data };
                                return { count: 1 };
                            },
                            findUnique: async () => ({ ...persisted }),
                        },
                        auditLog: {
                            create: async () => {
                                throw new Error("Simulated audit log DB failure");
                            },
                        },
                    };
                    try {
                        return await fn(tx);
                    } catch (err) {
                        persisted = snapshot; // rollback
                        throw err;
                    }
                },
            };

            await assert.rejects(
                () => metaWebhookService.retryWebhookEvent({ id: "sa-1", role: "SUPER_ADMIN" }, "evt-failed", {}, { prismaClient: client }),
                /Simulated audit log DB failure/
            );
            assert.equal(persisted.status, "FAILED");
        });

        it("B3: rolls back upsertIntegrationConfig() when AuditLog.create fails inside $transaction", async () => {
            let persisted = null;
            const env = { NODE_ENV: "test", DOCUMENT_ENCRYPTION_KEY: TEST_ENC_KEY };

            const client = {
                metaIntegrationConfig: {
                    findUnique: async () => persisted,
                },
                $transaction: async (fn) => {
                    const snapshot = persisted;
                    const tx = {
                        metaIntegrationConfig: {
                            findUnique: async () => (persisted ? { ...persisted } : null),
                            create: async ({ data }) => {
                                persisted = { id: "cfg-1", ...data, createdAt: new Date(), updatedAt: new Date() };
                                return persisted;
                            },
                            update: async ({ data }) => {
                                persisted = { ...persisted, ...data, updatedAt: new Date() };
                                return persisted;
                            },
                        },
                        auditLog: {
                            create: async () => {
                                throw new Error("Simulated audit write failure");
                            },
                        },
                    };
                    try {
                        return await fn(tx);
                    } catch (err) {
                        persisted = snapshot; // rollback
                        throw err;
                    }
                },
            };

            await assert.rejects(
                () =>
                    metaConfigService.upsertIntegrationConfig(
                        { id: "sa-1", role: "SUPER_ADMIN" },
                        "WHATSAPP_CLOUD",
                        { accessToken: "EAAG_test_secret_token_12345" },
                        { prismaClient: client, env }
                    ),
                /Simulated audit write failure/
            );
            assert.equal(persisted, null);
        });

        it("B3: rolls back rotateIntegrationCredentials() when AuditLog.create fails inside $transaction", async () => {
            let persisted = {
                id: "cfg-1",
                platform: "WHATSAPP_CLOUD",
                isEnabled: false,
                tokenKeyVersion: 1,
                encryptedAccessToken: "old_cipher",
                tokenFingerprint: "old_fp",
                createdAt: new Date(),
                updatedAt: new Date(),
            };
            const env = { NODE_ENV: "test", DOCUMENT_ENCRYPTION_KEY: TEST_ENC_KEY };

            const client = {
                metaIntegrationConfig: {
                    findUnique: async () => ({ ...persisted }),
                },
                $transaction: async (fn) => {
                    const snapshot = { ...persisted };
                    const tx = {
                        metaIntegrationConfig: {
                            findUnique: async () => ({ ...persisted }),
                            update: async ({ data }) => {
                                persisted = { ...persisted, ...data, updatedAt: new Date() };
                                return { ...persisted };
                            },
                        },
                        auditLog: {
                            create: async () => {
                                throw new Error("Simulated rotation audit failure");
                            },
                        },
                    };
                    try {
                        return await fn(tx);
                    } catch (err) {
                        persisted = snapshot; // rollback
                        throw err;
                    }
                },
            };

            await assert.rejects(
                () =>
                    metaConfigService.rotateIntegrationCredentials(
                        { id: "sa-1", role: "SUPER_ADMIN" },
                        "WHATSAPP_CLOUD",
                        { accessToken: "EAAG_new_rotated_secret_999" },
                        { prismaClient: client, env }
                    ),
                /Simulated rotation audit failure/
            );
            assert.equal(persisted.tokenKeyVersion, 1);
            assert.equal(persisted.encryptedAccessToken, "old_cipher");
        });
    });

    describe("B4-1: POST /api/notifications/send RBAC (closes open email relay)", () => {
        for (const roleUser of ["stu-u-1", "tchr-1", "ra-1"]) {
            it(`denies ${users.get(roleUser).role} with 403 INSUFFICIENT_ROLE`, async () => {
                const res = await makeRequest(server, "POST", "/api/notifications/send", {
                    token: signToken(roleUser),
                    body: { to: "victim@example.com", subject: "Hi", body: "Spam" },
                });
                assert.equal(res.status, 403);
                assert.equal(res.body?.error?.code, "INSUFFICIENT_ROLE");
            });
        }

        for (const staffUser of ["sa-1", "ba-1", "co-1", "fd-1"]) {
            it(`allows ${users.get(staffUser).role} past RBAC guard`, async () => {
                const res = await makeRequest(server, "POST", "/api/notifications/send", {
                    token: signToken(staffUser),
                    body: {}, // triggers validation error, proving RBAC passed
                });
                assert.notEqual(res.status, 403);
                assert.notEqual(res.status, 401);
            });
        }
    });

    describe("B4-2: /api/partner-consultancies RBAC", () => {
        for (const roleUser of ["stu-u-1", "tchr-1", "ra-1"]) {
            it(`denies ${users.get(roleUser).role} on GET and POST with 403`, async () => {
                const token = signToken(roleUser);
                const getRes = await makeRequest(server, "GET", "/api/partner-consultancies", { token });
                const postRes = await makeRequest(server, "POST", "/api/partner-consultancies", {
                    token,
                    body: { name: "Injected Co" },
                });
                assert.equal(getRes.status, 403);
                assert.equal(postRes.status, 403);
            });
        }

        for (const staffUser of ["sa-1", "ba-1", "co-1", "fd-1"]) {
            it(`allows ${users.get(staffUser).role} on GET and POST`, async () => {
                const token = signToken(staffUser);
                const getRes = await makeRequest(server, "GET", "/api/partner-consultancies", { token });
                const postRes = await makeRequest(server, "POST", "/api/partner-consultancies", {
                    token,
                    body: { name: "Valid Partner" },
                });
                assert.equal(getRes.status, 200);
                assert.equal(postRes.status, 201);
            });
        }
    });

    describe("B4-3: /api/recommendations ownership & branch isolation", () => {
        it("allows SUPER_ADMIN to read any student's recommendations", async () => {
            const token = signToken("sa-1");
            const latest = await makeRequest(server, "GET", "/api/recommendations/stu-co2/latest", { token });
            const history = await makeRequest(server, "GET", "/api/recommendations/stu-co2/history", { token });
            assert.equal(latest.status, 200);
            assert.equal(history.status, 200);
        });

        it("restricts STUDENT to their own studentId only", async () => {
            const token = signToken("stu-u-1");
            const own = await makeRequest(server, "GET", "/api/recommendations/stu-co1/latest", { token });
            const other = await makeRequest(server, "GET", "/api/recommendations/stu-co2/latest", { token });
            const otherHist = await makeRequest(server, "GET", "/api/recommendations/stu-co2/history", { token });
            assert.equal(own.status, 200);
            assert.equal(other.status, 403);
            assert.equal(otherHist.status, 403);
        });

        it("restricts COUNSELOR to assigned students only (GET & POST)", async () => {
            const token = signToken("co-1");
            const own = await makeRequest(server, "GET", "/api/recommendations/stu-co1/latest", { token });
            const other = await makeRequest(server, "GET", "/api/recommendations/stu-co2/latest", { token });
            const unassigned = await makeRequest(server, "GET", "/api/recommendations/stu-unassigned-br1/history", { token });
            const postOther = await makeRequest(server, "POST", "/api/recommendations", {
                token,
                body: { studentId: "stu-co2" },
            });
            assert.equal(own.status, 200);
            assert.equal(other.status, 403);
            assert.equal(unassigned.status, 403);
            assert.equal(postOther.status, 403);
        });

        it("restricts BRANCH_ADMIN and FRONT_DESK to same-branch students", async () => {
            for (const branchUser of ["ba-1", "fd-1"]) {
                const token = signToken(branchUser);
                const sameBranch = await makeRequest(server, "GET", "/api/recommendations/stu-unassigned-br1/latest", { token });
                const otherBranch = await makeRequest(server, "GET", "/api/recommendations/stu-co2/latest", { token });
                assert.equal(sameBranch.status, 200);
                assert.equal(otherBranch.status, 403);
            }
        });

        it("denies TEACHER and REFERRAL_AGENT on GET recommendations with 403", async () => {
            for (const roleUser of ["tchr-1", "ra-1"]) {
                const res = await makeRequest(server, "GET", "/api/recommendations/stu-co1/latest", {
                    token: signToken(roleUser),
                });
                assert.equal(res.status, 403);
                assert.equal(res.body?.error?.code, "INSUFFICIENT_ROLE");
            }
        });
    });

    describe("B4-4: application.service.js changeStatus() safeAuditCreate guard", () => {
        it("updates application cleanly without throwing TypeError when prisma.auditLog is undefined", async () => {
            delete prismaMock.auditLog;
            const res = await applicationService.changeStatus(
                "app-1",
                { status: "DEFERRED", deferredToIntake: "Spring 2027" },
                { id: "co-1", userId: "co-1", role: "COUNSELOR", branchId: "br-1" }
            );
            assert.equal(res.status, "DEFERRED");
            assert.equal(hooks.updatedApplications.length, 1);
            assert.equal(hooks.updatedApplications[0].data.status, "DEFERRED");
        });
    });
});
