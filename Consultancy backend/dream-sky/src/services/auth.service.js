const prisma = require("../prisma");
const AppError = require("../utils/apiError");
const { hashPassword, comparePassword, generateTempPassword } = require("../utils/password.util");
const { sendWelcomeStudentEmail, isValidEmail } = require("./email.service");
const {
    signAccessToken,
    signRefreshToken,
    verifyRefreshToken,
    hashToken,
    refreshExpiresAt,
} = require("../utils/jwt.util");

// --- Private Helpers ----------------------------------------------------------

/**
 * Build the safe user object we send back to the client.
 * Never expose passwordHash, twoFactorSecret, etc.
 *
 * Includes:
 *   - referralAgentProfileId  (REFERRAL_AGENT only) — Student.referredByAgentId
 *     references ReferralAgentProfile.id, NOT User.id, so the frontend needs
 *     this to correctly scope "my referrals" queries.
 *   - branchName — included via the branch relation so the topbar can display
 *     it without a second round-trip to the server.
 */
const sanitizeUser = (user) => ({
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone ?? null,
    role: user.role,
    status: user.status,
    branchId: user.branchId ?? null,
    branchName: user.branch?.name ?? null,
    mustChangePassword: user.mustChangePassword ?? false,
    studentId: user.studentId ?? null,
    // Only set for REFERRAL_AGENT — counselor/teacher/front_desk use user.id directly.
    referralAgentProfileId: user.role === "REFERRAL_AGENT"
        ? (user.referralAgentProfile?.id ?? null)
        : null,
});

/**
 * Build JWT payload — this is Contract #2 from the backend split doc.
 * Track B imports the middleware and reads these claims.
 */
const buildTokenPayload = (user) => ({
    userId: user.id,
    role: user.role,
    branchId: user.branchId ?? null,
    studentId: user.studentId ?? null,
    // Included so downstream middleware can scope referral-agent queries without
    // a DB round-trip.  null for every other role.
    referralAgentProfileId: user.role === "REFERRAL_AGENT"
        ? (user.referralAgentProfile?.id ?? null)
        : null,
    mustChangePassword: user.mustChangePassword,
});

/**
 * Store a hashed refresh token in the DB and return the raw token.
 * Cleans up expired tokens for this user on every new login (housekeeping).
 */
const storeRefreshToken = async (userId, rawRefreshToken) => {
    const tokenHash = hashToken(rawRefreshToken);
    const expiresAt = refreshExpiresAt();

    // Housekeep: remove all expired tokens for this user
    await prisma.refreshToken.deleteMany({
        where: { userId, expiresAt: { lt: new Date() } },
    });

    await prisma.refreshToken.create({
        data: { tokenHash, userId, expiresAt },
    });
};

// --- Service Methods ----------------------------------------------------------

/**
 * LOGIN
 * Works for all roles: staff and students use the same endpoint.
 * Security: always respond with the same error for bad email OR bad password
 * to prevent user enumeration attacks.
 */
const login = async ({ email, password }) => {
    const user = await prisma.user.findUnique({
        where: { email: email.toLowerCase().trim() },
        include: {
            branch: { select: { id: true, name: true } },
            // Only needed for REFERRAL_AGENT — Prisma loads null for others.
            referralAgentProfile: { select: { id: true } },
        },
    });

    // Same error for "user not found" and "wrong password" � no information leakage
    if (!user) throw AppError.unauthorized("Email or password is incorrect.", "INVALID_CREDENTIALS");

    if (user.status !== "ACTIVE")
        throw AppError.unauthorized(
            "Your account is inactive. Please contact your administrator.",
            "ACCOUNT_INACTIVE"
        );

    if (user.role === "STUDENT" && user.studentId) {
        const student = await prisma.student.findUnique({
            where: { id: user.studentId },
            select: { id: true, isActive: true },
        });
        if (!student || student.isActive === false) {
            throw AppError.unauthorized(
                "Your student account is inactive or has been suspended. Please contact your administrator.",
                "STUDENT_ACCOUNT_INACTIVE"
            );
        }
    }

    const passwordMatch = await comparePassword(password, user.passwordHash);
    if (!passwordMatch)
        throw AppError.unauthorized("Email or password is incorrect.", "INVALID_CREDENTIALS");

    // Generate token pair
    const payload = buildTokenPayload(user);
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken({ userId: user.id });

    // Persist hashed refresh token
    await storeRefreshToken(user.id, refreshToken);

    // Update last login timestamp
    await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
    });

    return {
        accessToken,
        refreshToken,
        user: sanitizeUser(user),
    };
};

const REFRESH_COALESCE_WINDOW_MS = 10 * 1000;
const MAX_RECENT_ROTATIONS = 500;
const recentRefreshRotations = new Map();
const inFlightRefreshes = new Map();

const pruneRecentRotations = (nowMs = Date.now()) => {
    for (const [key, entry] of recentRefreshRotations.entries()) {
        if (!entry || entry.expiresAtMs <= nowMs) {
            recentRefreshRotations.delete(key);
        }
    }
    while (recentRefreshRotations.size > MAX_RECENT_ROTATIONS) {
        const oldestKey = recentRefreshRotations.keys().next().value;
        if (!oldestKey) break;
        recentRefreshRotations.delete(oldestKey);
    }
};

const clearUserRotations = (userId) => {
    if (!userId) return;
    for (const [key, entry] of recentRefreshRotations.entries()) {
        if (entry?.userId === userId) {
            recentRefreshRotations.delete(key);
        }
    }
};

const _clearRefreshCoalesceCacheForTesting = () => {
    recentRefreshRotations.clear();
    inFlightRefreshes.clear();
};

/**
 * REFRESH TOKEN
 * Validates the refresh token, rotates it (issues new pair), invalidates old one.
 * Uses single-flight in-flight deduplication and a short 10s rotation coalescing
 * window so concurrent multi-tab refreshes do not falsely invalidate a valid session.
 */
const refreshToken = async ({ refreshToken: rawToken }) => {
    // 1. Always verify JWT signature and expiry first
    let decoded;
    try {
        decoded = verifyRefreshToken(rawToken);
    } catch {
        throw AppError.unauthorized("Invalid or expired refresh token.", "INVALID_REFRESH_TOKEN");
    }

    const tokenHash = hashToken(rawToken);

    // 2. Deduplicate exact concurrent requests for the same token hash
    if (inFlightRefreshes.has(tokenHash)) {
        return inFlightRefreshes.get(tokenHash);
    }

    // 3. Short bounded coalescing window for tabs racing a few ms/sec apart
    const nowMs = Date.now();
    pruneRecentRotations(nowMs);
    const recentEntry = recentRefreshRotations.get(tokenHash);
    if (recentEntry && recentEntry.expiresAtMs > nowMs && recentEntry.userId === decoded.userId) {
        const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
        if (!user || user.status !== "ACTIVE") {
            recentRefreshRotations.delete(tokenHash);
            throw AppError.unauthorized("Account not found or inactive.", "ACCOUNT_INACTIVE");
        }
        return recentEntry.tokens;
    }

    const rotationPromise = (async () => {
        // 4. Look up the stored hash
        const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });

        if (!stored || stored.expiresAt < new Date())
            throw AppError.unauthorized("Refresh token has been revoked or expired.", "INVALID_REFRESH_TOKEN");

        // 5. Load the user
        const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
        if (!user || user.status !== "ACTIVE")
            throw AppError.unauthorized("Account not found or inactive.", "ACCOUNT_INACTIVE");

        // 6. Atomically consume old token (rotation) without P2025 crashes on concurrent delete
        if (typeof prisma.refreshToken.deleteMany === "function") {
            const deleted = await prisma.refreshToken.deleteMany({ where: { tokenHash } });
            if (deleted && deleted.count === 0) {
                const raced = recentRefreshRotations.get(tokenHash);
                if (raced && raced.expiresAtMs > Date.now() && raced.userId === decoded.userId) {
                    return raced.tokens;
                }
                throw AppError.unauthorized("Refresh token has been revoked or expired.", "INVALID_REFRESH_TOKEN");
            }
        } else {
            await prisma.refreshToken.delete({ where: { tokenHash } });
        }

        // 7. Issue new token pair
        const payload = buildTokenPayload(user);
        const newAccessToken = signAccessToken(payload);
        const newRefreshToken = signRefreshToken({ userId: user.id });

        await storeRefreshToken(user.id, newRefreshToken);

        const tokens = { accessToken: newAccessToken, refreshToken: newRefreshToken };
        pruneRecentRotations();
        recentRefreshRotations.set(tokenHash, {
            userId: user.id,
            tokens,
            expiresAtMs: Date.now() + REFRESH_COALESCE_WINDOW_MS,
        });

        return tokens;
    })();

    inFlightRefreshes.set(tokenHash, rotationPromise);
    try {
        return await rotationPromise;
    } finally {
        inFlightRefreshes.delete(tokenHash);
    }
};

/**
 * LOGOUT
 * Deletes the specific refresh token from DB, invalidating this session.
 * If the token is already gone (e.g. already logged out), we silently succeed.
 */
const logout = async ({ refreshToken: rawToken }) => {
    if (!rawToken) return; // graceful � nothing to revoke
    const tokenHash = hashToken(rawToken);
    recentRefreshRotations.delete(tokenHash);
    try {
        const decoded = verifyRefreshToken(rawToken);
        if (decoded?.userId) clearUserRotations(decoded.userId);
    } catch {
        // Ignore expired/invalid token decode during logout
    }
    await prisma.refreshToken.deleteMany({ where: { tokenHash } }).catch(() => {});
};

/**
 * GET ME
 * Returns the authenticated user's profile.
 * req.user.userId comes from the auth middleware after verifying the JWT.
 */
const getMe = async (userId) => {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
            branch: { select: { id: true, name: true } },
            referralAgentProfile: { select: { id: true } },
        },
    });
    if (!user) throw AppError.notFound("User not found.", "USER_NOT_FOUND");
    return sanitizeUser(user);
};

/**
 * UPDATE ME
 * Allows the authenticated user to update their own name, email, and phone.
 */
const updateMe = async (userId, { firstName, lastName, name, email, phone }) => {
    const existingUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!existingUser) throw AppError.notFound("User not found.", "USER_NOT_FOUND");

    const data = {};

    if (firstName !== undefined) data.firstName = firstName.trim();
    if (lastName !== undefined) data.lastName = lastName.trim();
    if (name !== undefined && firstName === undefined && lastName === undefined) {
        const parts = name.trim().split(/\s+/);
        data.firstName = parts[0];
        data.lastName = parts.slice(1).join(" ");
    }

    if (email !== undefined) {
        const normalizedEmail = email.toLowerCase().trim();
        if (normalizedEmail !== existingUser.email) {
            const conflict = await prisma.user.findUnique({ where: { email: normalizedEmail } });
            if (conflict && conflict.id !== userId) {
                throw AppError.conflict(`Email '${normalizedEmail}' is already in use.`, "EMAIL_EXISTS");
            }
            data.email = normalizedEmail;
        }
    }

    if (phone !== undefined) {
        data.phone = phone === null || phone.trim() === "" ? null : phone.trim();
    }

    const updated = await prisma.user.update({
        where: { id: userId },
        data,
        include: {
            branch: { select: { id: true, name: true } },
            referralAgentProfile: { select: { id: true } },
        },
    });

    return sanitizeUser(updated);
};

/**
 * CHANGE PASSWORD
 * Used for all voluntary password changes AND the mandatory first-login change.
 * After a successful change, mustChangePassword is reset to false.
 */
const changePassword = async (userId, { currentPassword, newPassword }) => {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw AppError.notFound("User not found.", "USER_NOT_FOUND");

    const match = await comparePassword(currentPassword, user.passwordHash);
    if (!match)
        throw AppError.badRequest("Current password is incorrect.", "WRONG_PASSWORD");

    const newHash = await hashPassword(newPassword);

    await prisma.user.update({
        where: { id: userId },
        data: { passwordHash: newHash, mustChangePassword: false },
    });

    // Revoke all existing refresh tokens � forces re-login on all devices
    clearUserRotations(userId);
    await prisma.refreshToken.deleteMany({ where: { userId } });
};

/**
 * ACTIVATE STUDENT PORTAL
 * Creates a User account linked to an existing Student record.
 * Only callable by SUPER_ADMIN, BRANCH_ADMIN, or COUNSELOR (enforced in route).
 *
 * Design doc note: email with credentials is a future enhancement (Phase 14).
 * For now, tempPassword is returned in the response.
 */
const activateStudentPortal = async ({ studentId, currentUser = null }) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    // 1. Find the student
    const student = await prisma.student.findUnique({
        where: { id: studentId },
        select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            isActive: true,
            assignedCounselorId: true,
            assignedCounselor: { select: { id: true, branchId: true } },
        },
    });
    if (!student) throw AppError.notFound("Student not found.", "STUDENT_NOT_FOUND");

    if (student.isActive === false) {
        throw AppError.badRequest("Cannot activate portal for a student in Trash. Please restore the student first.", "STUDENT_IN_TRASH");
    }

    if (!student.email || !isValidEmail(student.email)) {
        throw AppError.badRequest("Student must have a valid email address before portal activation.", "INVALID_EMAIL");
    }

    // Authorization check
    const actorRole = currentUser.role;
    const actorId = currentUser.userId || currentUser.id;
    if (actorRole === "SUPER_ADMIN") {
        // Full access
    } else if (actorRole === "BRANCH_ADMIN") {
        if (!currentUser.branchId || (student.assignedCounselor?.branchId && student.assignedCounselor.branchId !== currentUser.branchId)) {
            throw AppError.forbidden("You are not authorized to activate portal for a student outside your branch.", "FORBIDDEN");
        }
    } else if (actorRole === "COUNSELOR") {
        if (!student.assignedCounselorId || student.assignedCounselorId !== actorId) {
            throw AppError.forbidden("You can only activate portal for students assigned to you.", "FORBIDDEN");
        }
    } else {
        throw AppError.forbidden("You are not authorized to activate student portal.", "FORBIDDEN");
    }

    // 2. Check if portal already activated (User exists for this student)
    const existingUser = await prisma.user.findFirst({ where: { studentId } });
    if (existingUser)
        throw AppError.conflict(
            "Student portal is already activated for this student.",
            "ALREADY_ACTIVATED"
        );

    // 3. Generate temp password
    const tempPassword = generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);

    // 4. Create the User account linked to the student
    const newUser = await prisma.user.create({
        data: {
            email: student.email,
            passwordHash,
            firstName: student.firstName,
            lastName: student.lastName,
            role: "STUDENT",
            status: "ACTIVE",
            mustChangePassword: true,
            studentId: student.id,
        },
    });

    // 5. Email the student the portal URL + temp password (fire-and-forget).
    //    A failure here must never block portal activation.
    sendWelcomeStudentEmail({
        to: newUser.email,
        studentName: `${newUser.firstName} ${newUser.lastName}`.trim(),
        tempPassword,
    }).catch((err) => console.error("[auth] welcome email failed:", err.message));

    return {
        message: "Student portal credentials generated and welcome email sent.",
        loginEmail: newUser.email,
    };
};

module.exports = {
    login,
    refreshToken,
    logout,
    getMe,
    updateMe,
    changePassword,
    activateStudentPortal,
    _clearRefreshCoalesceCacheForTesting,
};
