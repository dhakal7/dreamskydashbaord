/**
 * auth-refresh-and-pool-reliability.test.js
 *
 * Isolated regression tests (in-memory synthetic mocks, zero real DB or network) for:
 * - Concurrent multi-tab refresh token rotation (coalescing without P2025 or false invalidation)
 * - Invalid / revoked / expired refresh token rejection
 * - Logout & password-change invalidation of coalesced rotations
 * - PostgreSQL pool configuration, error event handling without credential leaks
 * - Temporary DB connection failure and recovery in paymentService
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const EventEmitter = require("node:events");
const crypto = require("node:crypto");

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET = "test_access_secret_at_least_32_characters_long_123";
process.env.JWT_REFRESH_SECRET = "test_refresh_secret_at_least_32_characters_long_456";

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

let mockUsers = {};
let mockRefreshTokens = new Map();
let mockPayments = [];
let simulateDbError = null;

const mockPrisma = {
    user: {
        findUnique: async ({ where }) => {
            if (where.email) return mockUsers[where.email] || null;
            if (where.id) return Object.values(mockUsers).find((u) => u.id === where.id) || null;
            return null;
        },
        update: async ({ where, data }) => {
            const user = Object.values(mockUsers).find((u) => u.id === where.id);
            if (user) Object.assign(user, data);
            return user;
        },
    },
    refreshToken: {
        findUnique: async ({ where }) => {
            return mockRefreshTokens.get(where.tokenHash) || null;
        },
        deleteMany: async ({ where }) => {
            if (where.tokenHash) {
                const existed = mockRefreshTokens.delete(where.tokenHash);
                return { count: existed ? 1 : 0 };
            }
            let count = 0;
            for (const [k, v] of mockRefreshTokens.entries()) {
                const matchUser = !where.userId || v.userId === where.userId;
                const matchExpired = !where.expiresAt?.lt || v.expiresAt < where.expiresAt.lt;
                if (matchUser && matchExpired) {
                    mockRefreshTokens.delete(k);
                    count++;
                }
            }
            return { count };
        },
        create: async ({ data }) => {
            mockRefreshTokens.set(data.tokenHash, data);
            return data;
        },
    },
    student: {
        findUnique: async () => null,
        findMany: async () => [],
    },
    payment: {
        findMany: async () => {
            if (simulateDbError) throw simulateDbError;
            return mockPayments;
        },
    },
};

const prismaModulePath = require.resolve("../prisma");
require.cache[prismaModulePath] = {
    id: prismaModulePath,
    filename: prismaModulePath,
    loaded: true,
    exports: mockPrisma,
};

const authService = require("../services/auth.service");
const paymentService = require("../services/payment.service");
const { signRefreshToken } = require("../utils/jwt.util");
const { buildPoolOptions, attachPoolErrorHandler } = require("../prisma/pool-config");

function seedActiveFrontDeskUser() {
    mockUsers = {
        "fd.synthetic@dreamsky.invalid": {
            id: "user-fd-syn",
            email: "fd.synthetic@dreamsky.invalid",
            firstName: "Synthetic",
            lastName: "FrontDesk",
            role: "FRONT_DESK",
            status: "ACTIVE",
            branchId: "br-1",
            mustChangePassword: false,
            studentId: null,
        },
    };
}

test("Scenario 8: Concurrent two-tab refresh coalesces safely without P2025 or false invalidation", async () => {
    authService._clearRefreshCoalesceCacheForTesting();
    mockRefreshTokens.clear();
    seedActiveFrontDeskUser();

    const rawRefresh = signRefreshToken({ userId: "user-fd-syn" });
    mockRefreshTokens.set(hashToken(rawRefresh), {
        tokenHash: hashToken(rawRefresh),
        userId: "user-fd-syn",
        expiresAt: new Date(Date.now() + 60_000),
    });

    // Two tabs call refreshToken at the exact same moment with the same token
    const [res1, res2] = await Promise.all([
        authService.refreshToken({ refreshToken: rawRefresh }),
        authService.refreshToken({ refreshToken: rawRefresh }),
    ]);

    assert.ok(res1.accessToken);
    assert.ok(res1.refreshToken);
    assert.equal(res1.accessToken, res2.accessToken);
    assert.equal(res1.refreshToken, res2.refreshToken);

    // Sequential call a few ms later within the 10s coalescing window also succeeds with same rotated tokens
    const res3 = await authService.refreshToken({ refreshToken: rawRefresh });
    assert.equal(res3.accessToken, res1.accessToken);

    // New rotated refresh token is stored and valid
    assert.equal(mockRefreshTokens.has(hashToken(res1.refreshToken)), true);
    assert.equal(mockRefreshTokens.has(hashToken(rawRefresh)), false);
});

test("Scenarios 4, 5 & 15: Invalid, revoked, and logged-out refresh tokens fail closed with 401", async () => {
    authService._clearRefreshCoalesceCacheForTesting();
    mockRefreshTokens.clear();
    seedActiveFrontDeskUser();

    // Malformed JWT
    await assert.rejects(
        () => authService.refreshToken({ refreshToken: "not-a-valid-jwt" }),
        (err) => err.statusCode === 401 && err.code === "INVALID_REFRESH_TOKEN"
    );

    // Signed JWT whose DB record is missing/revoked
    const revokedToken = signRefreshToken({ userId: "user-fd-syn" });
    await assert.rejects(
        () => authService.refreshToken({ refreshToken: revokedToken }),
        (err) => err.statusCode === 401 && err.code === "INVALID_REFRESH_TOKEN"
    );

    // Valid refresh followed by logout must immediately invalidate coalescing cache too
    const validToken = signRefreshToken({ userId: "user-fd-syn" });
    mockRefreshTokens.set(hashToken(validToken), {
        tokenHash: hashToken(validToken),
        userId: "user-fd-syn",
        expiresAt: new Date(Date.now() + 60_000),
    });

    const rotated = await authService.refreshToken({ refreshToken: validToken });
    assert.ok(rotated.accessToken);

    await authService.logout({ refreshToken: rotated.refreshToken });

    await assert.rejects(
        () => authService.refreshToken({ refreshToken: validToken }),
        (err) => err.statusCode === 401 && err.code === "INVALID_REFRESH_TOKEN"
    );
    await assert.rejects(
        () => authService.refreshToken({ refreshToken: rotated.refreshToken }),
        (err) => err.statusCode === 401 && err.code === "INVALID_REFRESH_TOKEN"
    );
});

test("Scenarios 13 & 14: Hardened pg.Pool handles idle errors without leaking URLs and paymentService recovers after DB blip", async () => {
    const opts = buildPoolOptions("postgresql://secretuser:secretpass@127.0.0.1:5432/dreamsky_test", {});
    assert.equal(opts.max, 10);
    assert.equal(opts.idleTimeoutMillis, 30_000);
    assert.equal(opts.connectionTimeoutMillis, 10_000);
    assert.equal(opts.keepAlive, true);

    const fakePool = new EventEmitter();
    const logged = [];
    attachPoolErrorHandler(fakePool, {
        error: (...args) => logged.push(args.join(" ")),
    });

    // Must not throw uncaught exception and must redact any accidental connection string
    fakePool.emit(
        "error",
        Object.assign(new Error("Connection terminated unexpectedly postgresql://secretuser:secretpass@127.0.0.1:5432/db"), {
            code: "57P01",
        })
    );
    assert.equal(logged.length, 1);
    assert.ok(logged[0].includes("57P01"));
    assert.ok(!logged[0].includes("secretpass"));
    assert.ok(logged[0].includes("[REDACTED_DB_URL]"));

    // Temporary PostgreSQL failure rejects cleanly, then subsequent call recovers
    const frontDeskActor = { userId: "user-fd-syn", role: "FRONT_DESK", branchId: "br-1" };
    simulateDbError = Object.assign(new Error("ECONNRESET"), { code: "ECONNRESET" });

    await assert.rejects(
        () => paymentService.listPayments({ limit: 500 }, frontDeskActor),
        (err) => err.message === "ECONNRESET"
    );

    simulateDbError = null;
    mockPayments = [
        {
            id: "pay-syn-rec-1",
            studentId: "stu-1",
            feeType: "Class Fee",
            totalAmount: 12000,
            currency: "NPR",
            status: "COMPLETED",
            createdAt: new Date(),
            updatedAt: new Date(),
            student: { id: "stu-1", firstName: "Syn", lastName: "Student", email: "s@test.invalid", phone: "9800000000" },
            transactions: [{ id: "tx-1", amount: 12000, method: "CASH", paidAt: new Date(), notes: "" }],
        },
    ];

    const recovered = await paymentService.listPayments({ limit: 500 }, frontDeskActor);
    assert.equal(recovered.total, 1);
    assert.equal(recovered.items[0].paidAmount, 12000);
    assert.equal(recovered.items[0].status, "FULL_PAID");
});
