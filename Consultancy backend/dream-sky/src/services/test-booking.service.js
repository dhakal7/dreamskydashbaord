const crypto = require("crypto");
const prisma = require("../prisma");
const AppError = require("../utils/apiError");

/**
 * Phase 1 allowed roles for IELTS/PTE Test Booking.
 * Phase 2 rollout: simply add "COUNSELOR" here (and in frontend rbac.ts) to enable Counselor access.
 */
const TEST_BOOKING_ALLOWED_ROLES = Object.freeze([
    "SUPER_ADMIN",
    "BRANCH_ADMIN",
    "FRONT_DESK",
]);

const VALID_TEST_TYPES = new Set(["IELTS", "PTE"]);
const VALID_STATUSES = new Set(["BOOKED", "COMPLETED", "CANCELLED", "RESCHEDULED"]);
const VALID_PAYMENT_METHODS = new Set(["CASH", "BANK_TRANSFER", "CARD", "ONLINE", "CHEQUE"]);
const VALID_CANDIDATE_TYPES = new Set(["INTERNAL", "EXTERNAL"]);

const isValidBranchId = (value) => typeof value === "string" && value.trim().length > 0;

function generateReceiptNumber() {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = String(now.getUTCDate()).padStart(2, "0");
    const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
    return `TB-${y}${m}${d}-${rand}`;
}

function assertTestBookingRole(currentUser) {
    if (!currentUser) throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    if (!TEST_BOOKING_ALLOWED_ROLES.includes(currentUser.role)) {
        throw AppError.forbidden("You are not authorized to access IELTS/PTE Test Bookings.", "FORBIDDEN");
    }
}

function resolveAuthorizedBranchScope(currentUser, requestedBranchId) {
    assertTestBookingRole(currentUser);
    if (currentUser.role === "SUPER_ADMIN") {
        return isValidBranchId(requestedBranchId) ? requestedBranchId.trim() : null;
    }
    if (!isValidBranchId(currentUser.branchId)) {
        throw AppError.forbidden("Your account lacks an assigned branch context.", "NO_BRANCH_CONTEXT");
    }
    return currentUser.branchId.trim();
}

function resolveWriteBranchId(currentUser, requestedBranchId) {
    const scoped = resolveAuthorizedBranchScope(currentUser, requestedBranchId);
    if (scoped) return scoped;
    if (currentUser.role === "SUPER_ADMIN" && isValidBranchId(currentUser.branchId)) {
        return currentUser.branchId.trim();
    }
    return null;
}

function formatBooking(b) {
    if (!b) return null;
    const feeAmount = Number(b.feeAmount || 0);
    const paidAmount = Number(b.paidAmount || 0);
    const dueAmount = Math.max(0, feeAmount - paidAmount);
    const paymentStatus = paidAmount <= 0 ? "PENDING" : paidAmount >= feeAmount ? "PAID" : "PARTIAL";
    const paidByStudent = feeAmount > 0 ? paidAmount >= feeAmount : paidAmount > 0;
    return {
        ...b,
        examTime: b.examTime || null,
        paidToTestCenter: Boolean(b.paidToTestCenter),
        paidToTestCenterAt: b.paidToTestCenterAt || null,
        testCenterPaymentRef: b.testCenterPaymentRef || null,
        feeAmount,
        paidAmount,
        dueAmount,
        paidByStudent,
        paymentStatus,
    };
}

const includeBookingRelations = {
    student: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
    branch: { select: { id: true, name: true } },
    createdBy: { select: { id: true, firstName: true, lastName: true, role: true } },
};

async function listTestBookings(query = {}, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    const branchScope = resolveAuthorizedBranchScope(currentUser, query.branchId);

    const where = {};
    if (branchScope) where.branchId = branchScope;

    if (query.testType && VALID_TEST_TYPES.has(String(query.testType).toUpperCase())) {
        where.testType = String(query.testType).toUpperCase();
    }
    if (query.candidateType && VALID_CANDIDATE_TYPES.has(String(query.candidateType).toUpperCase())) {
        where.candidateType = String(query.candidateType).toUpperCase();
    }
    if (query.status && VALID_STATUSES.has(String(query.status).toUpperCase())) {
        where.status = String(query.status).toUpperCase();
    }
    if (query.from || query.to) {
        where.testDate = {};
        if (query.from) where.testDate.gte = new Date(query.from);
        if (query.to) where.testDate.lte = new Date(query.to);
    }
    if (query.search && String(query.search).trim()) {
        const q = String(query.search).trim();
        where.OR = [
            { candidateName: { contains: q, mode: "insensitive" } },
            { candidatePhone: { contains: q } },
            { candidateEmail: { contains: q, mode: "insensitive" } },
            { passportNumber: { contains: q, mode: "insensitive" } },
            { receiptNumber: { contains: q, mode: "insensitive" } },
        ];
    }

    const rows = await db.testBooking.findMany({
        where,
        include: includeBookingRelations,
        orderBy: [{ testDate: "desc" }, { createdAt: "desc" }],
        take: Math.min(Math.max(parseInt(query.limit, 10) || 200, 1), 500),
    });

    const allFormatted = rows.map(formatBooking);
    const activeForTotals = allFormatted.filter((b) => b.status !== "CANCELLED");

    const now = new Date();
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const sevenDaysAhead = new Date(todayStart.getTime() + 8 * 24 * 60 * 60 * 1000 - 1);

    const isUpcoming7 = (b) => {
        if (b.status !== "BOOKED" || !b.testDate) return false;
        const d = new Date(b.testDate);
        return d >= todayStart && d <= sevenDaysAhead;
    };

    const summary = {
        totalBookings: allFormatted.length,
        ieltsCount: allFormatted.filter((b) => b.testType === "IELTS").length,
        pteCount: allFormatted.filter((b) => b.testType === "PTE").length,
        internalCount: allFormatted.filter((b) => b.candidateType === "INTERNAL").length,
        externalCount: allFormatted.filter((b) => b.candidateType === "EXTERNAL").length,
        unpaidByStudentCount: activeForTotals.filter((b) => !b.paidByStudent).length,
        pendingCenterPaymentCount: activeForTotals.filter((b) => !b.paidToTestCenter).length,
        upcoming7DaysCount: activeForTotals.filter(isUpcoming7).length,
        totalFeeAmount: activeForTotals.reduce((s, b) => s + b.feeAmount, 0),
        totalPaidAmount: activeForTotals.reduce((s, b) => s + b.paidAmount, 0),
        totalDueAmount: activeForTotals.reduce((s, b) => s + b.dueAmount, 0),
    };

    // Optional post-filters for quick cards (computed after summary so sibling card counts stay accurate)
    let bookings = allFormatted;
    if (query.paidByStudent === "true" || query.paidByStudent === true) {
        bookings = bookings.filter((b) => b.paidByStudent);
    } else if (query.paidByStudent === "false" || query.paidByStudent === false) {
        bookings = bookings.filter((b) => b.status !== "CANCELLED" && !b.paidByStudent);
    }
    if (query.paidToTestCenter === "true" || query.paidToTestCenter === true) {
        bookings = bookings.filter((b) => b.paidToTestCenter);
    } else if (query.paidToTestCenter === "false" || query.paidToTestCenter === false) {
        bookings = bookings.filter((b) => b.status !== "CANCELLED" && !b.paidToTestCenter);
    }
    if (query.upcomingDays) {
        const days = Math.max(1, Math.min(parseInt(query.upcomingDays, 10) || 7, 90));
        const end = new Date(todayStart.getTime() + (days + 1) * 24 * 60 * 60 * 1000 - 1);
        bookings = bookings.filter((b) => {
            if (b.status !== "BOOKED" || !b.testDate) return false;
            const d = new Date(b.testDate);
            return d >= todayStart && d <= end;
        });
    }

    return { bookings, summary };
}

async function createTestBooking(body = {}, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    const branchId = resolveWriteBranchId(currentUser, body.branchId);
    const actorId = currentUser.userId || currentUser.id;

    const candidateType = String(body.candidateType || "INTERNAL").toUpperCase();
    if (!VALID_CANDIDATE_TYPES.has(candidateType)) {
        throw AppError.badRequest("candidateType must be INTERNAL or EXTERNAL.", "VALIDATION_ERROR");
    }

    const testType = String(body.testType || "").toUpperCase();
    if (!VALID_TEST_TYPES.has(testType)) {
        throw AppError.badRequest("testType must be IELTS or PTE.", "VALIDATION_ERROR");
    }

    const testDate = body.testDate ? new Date(body.testDate) : null;
    if (!testDate || Number.isNaN(testDate.getTime())) {
        throw AppError.badRequest("A valid testDate is required.", "VALIDATION_ERROR");
    }

    const feeAmount = Number(body.feeAmount);
    const paidAmount = body.paidAmount !== undefined && body.paidAmount !== "" ? Number(body.paidAmount) : 0;
    if (!Number.isFinite(feeAmount) || feeAmount < 0) {
        throw AppError.badRequest("feeAmount must be a non-negative number.", "VALIDATION_ERROR");
    }
    if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > feeAmount) {
        throw AppError.badRequest("paidAmount must be between 0 and feeAmount.", "VALIDATION_ERROR");
    }

    const paymentMethod = String(body.paymentMethod || "CASH").toUpperCase();
    if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
        throw AppError.badRequest("Invalid paymentMethod.", "VALIDATION_ERROR");
    }

    const status = String(body.status || "BOOKED").toUpperCase();
    if (!VALID_STATUSES.has(status)) {
        throw AppError.badRequest("Invalid booking status.", "VALIDATION_ERROR");
    }

    let studentId = null;
    let candidateName = typeof body.candidateName === "string" ? body.candidateName.trim() : "";
    let candidatePhone = typeof body.candidatePhone === "string" ? body.candidatePhone.trim() : "";
    let candidateEmail = typeof body.candidateEmail === "string" && body.candidateEmail.trim()
        ? body.candidateEmail.trim().toLowerCase()
        : null;

    if (candidateType === "INTERNAL") {
        if (!body.studentId || typeof body.studentId !== "string" || !body.studentId.trim()) {
            throw AppError.badRequest("studentId is required for INTERNAL candidates.", "VALIDATION_ERROR");
        }
        const student = await db.student.findUnique({
            where: { id: body.studentId.trim() },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                email: true,
                isActive: true,
                academicBackground: true,
                assignedCounselor: { select: { branchId: true } },
            },
        });
        if (!student || student.isActive === false) {
            throw AppError.notFound("Selected student not found or inactive.", "STUDENT_NOT_FOUND");
        }
        if (currentUser.role !== "SUPER_ADMIN" && branchId) {
            const studentBranch = student.assignedCounselor?.branchId || student.academicBackground?.branchId || null;
            if (!studentBranch || studentBranch !== branchId) {
                throw AppError.forbidden("You can only book tests for students in your branch.", "FORBIDDEN");
            }
        }
        studentId = student.id;
        if (!candidateName) candidateName = `${student.firstName || ""} ${student.lastName || ""}`.trim();
        if (!candidatePhone) candidatePhone = student.phone || "N/A";
        if (!candidateEmail && student.email && !student.email.includes("@no-email")) {
            candidateEmail = student.email;
        }
    } else {
        if (!candidateName) {
            throw AppError.badRequest("candidateName is required for EXTERNAL candidates.", "VALIDATION_ERROR");
        }
        if (!candidatePhone) {
            throw AppError.badRequest("candidatePhone is required for EXTERNAL candidates.", "VALIDATION_ERROR");
        }
    }

    const receiptNumber =
        (typeof body.receiptNumber === "string" && body.receiptNumber.trim()) ||
        (paidAmount > 0 ? generateReceiptNumber() : null);

    const paidToTestCenter = Boolean(body.paidToTestCenter);
    const paidToTestCenterAt = paidToTestCenter
        ? (body.paidToTestCenterAt ? new Date(body.paidToTestCenterAt) : new Date())
        : null;
    const examTime = typeof body.examTime === "string" && body.examTime.trim() ? body.examTime.trim() : null;
    const testCenterPaymentRef =
        typeof body.testCenterPaymentRef === "string" && body.testCenterPaymentRef.trim()
            ? body.testCenterPaymentRef.trim()
            : null;

    // Self-contained record — intentionally NEVER writes to prisma.payment
    const created = await db.testBooking.create({
        data: {
            branchId,
            candidateType,
            studentId,
            candidateName,
            candidatePhone,
            candidateEmail,
            passportNumber: typeof body.passportNumber === "string" && body.passportNumber.trim() ? body.passportNumber.trim() : null,
            testType,
            testFormat: typeof body.testFormat === "string" && body.testFormat.trim() ? body.testFormat.trim() : null,
            testProvider: typeof body.testProvider === "string" && body.testProvider.trim() ? body.testProvider.trim() : null,
            testDate,
            examTime,
            testCenter: typeof body.testCenter === "string" && body.testCenter.trim() ? body.testCenter.trim() : null,
            feeAmount,
            paidAmount,
            currency: typeof body.currency === "string" && body.currency.trim() ? body.currency.trim().toUpperCase() : "NPR",
            paymentMethod,
            receiptNumber,
            paidToTestCenter,
            paidToTestCenterAt,
            testCenterPaymentRef,
            status,
            notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null,
            createdById: actorId,
        },
        include: includeBookingRelations,
    });

    if (db.auditLog?.create) {
        await db.auditLog.create({
            data: {
                actorId,
                entity: "TestBooking",
                entityId: created.id,
                field: "created",
                oldValue: null,
                newValue: `${testType} (${candidateType}) - ${candidateName} - ${feeAmount}`,
            },
        }).catch(() => {});
    }

    return formatBooking(created);
}

async function updateTestBooking(id, body = {}, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    const branchScope = resolveAuthorizedBranchScope(currentUser, body.branchId);
    const actorId = currentUser.userId || currentUser.id;

    const existing = await db.testBooking.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound("Test booking not found.", "TEST_BOOKING_NOT_FOUND");
    if (currentUser.role !== "SUPER_ADMIN" && branchScope && existing.branchId !== branchScope) {
        throw AppError.forbidden("You can only edit bookings in your branch.", "FORBIDDEN");
    }

    const update = {};
    if (body.testType !== undefined) {
        const t = String(body.testType).toUpperCase();
        if (!VALID_TEST_TYPES.has(t)) throw AppError.badRequest("Invalid testType.", "VALIDATION_ERROR");
        update.testType = t;
    }
    if (body.testFormat !== undefined) update.testFormat = body.testFormat?.trim() || null;
    if (body.testProvider !== undefined) update.testProvider = body.testProvider?.trim() || null;
    if (body.examTime !== undefined) update.examTime = body.examTime?.trim() || null;
    if (body.testCenter !== undefined) update.testCenter = body.testCenter?.trim() || null;
    if (body.testCenterPaymentRef !== undefined) update.testCenterPaymentRef = body.testCenterPaymentRef?.trim() || null;
    if (body.paidToTestCenter !== undefined) {
        const nextPaidCenter = Boolean(body.paidToTestCenter);
        update.paidToTestCenter = nextPaidCenter;
        if (nextPaidCenter && !existing.paidToTestCenter) {
            update.paidToTestCenterAt = body.paidToTestCenterAt ? new Date(body.paidToTestCenterAt) : new Date();
        } else if (!nextPaidCenter) {
            update.paidToTestCenterAt = null;
        }
    }
    if (body.passportNumber !== undefined) update.passportNumber = body.passportNumber?.trim() || null;
    if (body.candidateName !== undefined && body.candidateName.trim()) update.candidateName = body.candidateName.trim();
    if (body.candidatePhone !== undefined && body.candidatePhone.trim()) update.candidatePhone = body.candidatePhone.trim();
    if (body.candidateEmail !== undefined) update.candidateEmail = body.candidateEmail?.trim()?.toLowerCase() || null;
    if (body.notes !== undefined) update.notes = body.notes?.trim() || null;

    if (body.testDate !== undefined) {
        const d = new Date(body.testDate);
        if (Number.isNaN(d.getTime())) throw AppError.badRequest("Invalid testDate.", "VALIDATION_ERROR");
        update.testDate = d;
    }
    if (body.status !== undefined) {
        const s = String(body.status).toUpperCase();
        if (!VALID_STATUSES.has(s)) throw AppError.badRequest("Invalid status.", "VALIDATION_ERROR");
        update.status = s;
    }
    if (body.paymentMethod !== undefined) {
        const m = String(body.paymentMethod).toUpperCase();
        if (!VALID_PAYMENT_METHODS.has(m)) throw AppError.badRequest("Invalid paymentMethod.", "VALIDATION_ERROR");
        update.paymentMethod = m;
    }

    const nextFee = body.feeAmount !== undefined ? Number(body.feeAmount) : Number(existing.feeAmount);
    const nextPaid = body.paidAmount !== undefined ? Number(body.paidAmount) : Number(existing.paidAmount);
    if (!Number.isFinite(nextFee) || nextFee < 0) {
        throw AppError.badRequest("feeAmount must be a non-negative number.", "VALIDATION_ERROR");
    }
    if (!Number.isFinite(nextPaid) || nextPaid < 0 || nextPaid > nextFee) {
        throw AppError.badRequest("paidAmount must be between 0 and feeAmount.", "VALIDATION_ERROR");
    }
    if (body.feeAmount !== undefined) update.feeAmount = nextFee;
    if (body.paidAmount !== undefined) update.paidAmount = nextPaid;
    if (nextPaid > 0 && !existing.receiptNumber) {
        update.receiptNumber = generateReceiptNumber();
    }

    const updated = await db.testBooking.update({
        where: { id },
        data: update,
        include: includeBookingRelations,
    });

    if (db.auditLog?.create) {
        await db.auditLog.create({
            data: {
                actorId,
                entity: "TestBooking",
                entityId: id,
                field: "updated",
                oldValue: null,
                newValue: `${updated.status} fee=${updated.feeAmount} paid=${updated.paidAmount}`,
            },
        }).catch(() => {});
    }

    return formatBooking(updated);
}

async function deleteTestBooking(id, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    const branchScope = resolveAuthorizedBranchScope(currentUser, null);
    const existing = await db.testBooking.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound("Test booking not found.", "TEST_BOOKING_NOT_FOUND");
    if (currentUser.role !== "SUPER_ADMIN" && branchScope && existing.branchId !== branchScope) {
        throw AppError.forbidden("You can only delete bookings in your branch.", "FORBIDDEN");
    }
    await db.testBooking.delete({ where: { id } });
    return { deleted: true, id };
}

module.exports = {
    TEST_BOOKING_ALLOWED_ROLES,
    listTestBookings,
    createTestBooking,
    updateTestBooking,
    deleteTestBooking,
    formatBooking,
};
