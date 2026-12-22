const prisma = require("../prisma");
const AppError = require("../utils/apiError");
const { resolveCountryCurrency } = require("../utils/country-currency.util");

const QUOTATION_VIEW_ROLES = Object.freeze(["SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"]);
const QUOTATION_WRITE_ROLES = Object.freeze(["SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR"]);
const VALID_STATUSES = new Set(["DRAFT", "SHARED", "LOCKED", "ACCEPTED", "ARCHIVED"]);

const isValidId = (v) => typeof v === "string" && v.trim().length > 0;

function toNonNegNumber(val, fallback = 0) {
    if (val === undefined || val === null || val === "") return fallback;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function sanitizeFxRates(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const cleaned = {};
    for (const [k, v] of Object.entries(raw)) {
        const code = String(k || "").trim().toUpperCase();
        const num = Number(v);
        if (/^[A-Z]{3}$/.test(code) && Number.isFinite(num) && num > 0) {
            cleaned[code] = num;
        }
    }
    return Object.keys(cleaned).length > 0 ? cleaned : null;
}

function generateQuoteNumber() {
    const now = new Date();
    const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `QT-${ym}-${rand}`;
}

const includeQuotationRelations = {
    student: {
        select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            intendedIntake: true,
            assignedCounselorId: true,
            academicBackground: true,
            assignedCounselor: { select: { id: true, firstName: true, lastName: true, branchId: true } },
        },
    },
    branch: { select: { id: true, name: true } },
    createdBy: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
    items: {
        orderBy: { sortOrder: "asc" },
        include: {
            course: {
                select: {
                    id: true,
                    name: true,
                    level: true,
                    durationMonths: true,
                    tuitionFee: true,
                    currency: true,
                    university: {
                        select: {
                            id: true,
                            name: true,
                            city: true,
                            country: { select: { id: true, name: true, code: true } },
                        },
                    },
                },
            },
            university: {
                select: {
                    id: true,
                    name: true,
                    city: true,
                    country: { select: { id: true, name: true, code: true } },
                },
            },
            application: {
                select: { id: true, status: true, intake: true },
            },
        },
    },
};

function resolveStudentBranchId(student) {
    if (!student || typeof student !== "object") return null;
    if (student.assignedCounselor?.branchId && isValidId(student.assignedCounselor.branchId)) {
        return student.assignedCounselor.branchId.trim();
    }
    const bg = student.academicBackground;
    if (bg && typeof bg === "object" && isValidId(bg.branchId)) {
        return bg.branchId.trim();
    }
    return null;
}

function assertRole(currentUser, allowedRoles, action) {
    if (!currentUser) throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    if (!allowedRoles.includes(currentUser.role)) {
        throw AppError.forbidden(`You are not authorized to ${action} quotations.`, "FORBIDDEN");
    }
}

function assertStudentScope(student, currentUser, action = "access") {
    if (currentUser.role === "SUPER_ADMIN") return;
    const actorId = currentUser.userId || currentUser.id;
    if (currentUser.role === "COUNSELOR") {
        if (!student?.assignedCounselorId || student.assignedCounselorId !== actorId) {
            throw AppError.forbidden(`You are not authorized to ${action} quotations for this student.`, "FORBIDDEN");
        }
        return;
    }
    if (currentUser.role === "BRANCH_ADMIN" || currentUser.role === "FRONT_DESK") {
        if (!isValidId(currentUser.branchId)) {
            throw AppError.forbidden(`${currentUser.role} lacks assigned branch context.`, "NO_BRANCH_CONTEXT");
        }
        const stuBranch = resolveStudentBranchId(student);
        if (stuBranch && stuBranch !== currentUser.branchId.trim()) {
            throw AppError.forbidden(`You are not authorized to ${action} quotations outside your branch.`, "FORBIDDEN");
        }
    }
}

/**
 * Hydrates a quotation with live-synced (when unlocked) or locked snapshot values,
 * dynamic native currency per destination country, and optional NPR equivalent.
 */
function hydrateQuotation(quotation) {
    if (!quotation) return null;
    const fxRates = sanitizeFxRates(quotation.fxRates);
    const isLocked = Boolean(quotation.isLocked);

    const hydratedItems = (quotation.items || []).map((item) => {
        const countryObj = item.university?.country || item.course?.university?.country || null;
        const liveCurrencyInfo = countryObj
            ? resolveCountryCurrency({ code: countryObj.code, name: countryObj.name })
            : resolveCountryCurrency({ currency: item.course?.currency });

        const hasCustomOverride =
            item.customTuitionFee !== null &&
            item.customTuitionFee !== undefined &&
            Number.isFinite(Number(item.customTuitionFee));

        const liveTuitionFee = hasCustomOverride
            ? Number(item.customTuitionFee)
            : Number(item.course?.tuitionFee ?? 0);

        const effectiveTuitionFee = isLocked && item.lockedTuitionFee !== null && item.lockedTuitionFee !== undefined
            ? Number(item.lockedTuitionFee)
            : liveTuitionFee;

        const effectiveCurrencyInfo = isLocked && item.lockedCurrency
            ? resolveCountryCurrency({ currency: item.lockedCurrency })
            : liveCurrencyInfo;

        const scholarshipAmount = toNonNegNumber(item.scholarshipAmount, 0);
        const livingExpenses = toNonNegNumber(item.livingExpenses, 0);
        const applicationFee = toNonNegNumber(item.applicationFee, 0);
        const visaFee = toNonNegNumber(item.visaFee, 0);
        const insuranceFee = toNonNegNumber(item.insuranceFee, 0);
        const otherFees = toNonNegNumber(item.otherFees, 0);

        const netTuition = Math.max(0, effectiveTuitionFee - scholarshipAmount);
        const computedTotal = netTuition + livingExpenses + applicationFee + visaFee + insuranceFee + otherFees;
        const totalEstimatedCost =
            isLocked && item.lockedTotal !== null && item.lockedTotal !== undefined
                ? Number(item.lockedTotal)
                : computedTotal;

        const rateToNpr =
            effectiveCurrencyInfo.code === "NPR"
                ? 1
                : fxRates && fxRates[effectiveCurrencyInfo.code]
                  ? Number(fxRates[effectiveCurrencyInfo.code])
                  : null;
        const estNprEquivalent = rateToNpr !== null ? Math.round(totalEstimatedCost * rateToNpr) : null;

        return {
            ...item,
            courseName: isLocked && item.lockedCourseName ? item.lockedCourseName : (item.course?.name || "Course"),
            courseLevel: item.course?.level || null,
            durationMonths: item.course?.durationMonths || null,
            universityName:
                isLocked && item.lockedUniversityName
                    ? item.lockedUniversityName
                    : (item.university?.name || item.course?.university?.name || "University"),
            countryName:
                isLocked && item.lockedCountryName
                    ? item.lockedCountryName
                    : (countryObj?.name || ""),
            countryCode: countryObj?.code || "",
            liveCourseTuitionFee: Number(item.course?.tuitionFee ?? 0),
            effectiveTuitionFee,
            isLiveSynced: !isLocked && !hasCustomOverride,
            currency: effectiveCurrencyInfo.code,
            currencySymbol: effectiveCurrencyInfo.symbol,
            netTuition,
            totalEstimatedCost,
            fxRateToNpr: rateToNpr,
            estNprEquivalent,
        };
    });

    return {
        ...quotation,
        fxRates,
        studentName: quotation.student
            ? `${quotation.student.firstName || ""} ${quotation.student.lastName || ""}`.trim()
            : "Student",
        items: hydratedItems,
    };
}

function validateItemsPayload(items) {
    if (!Array.isArray(items) || items.length === 0) {
        throw AppError.badRequest("At least 1 course item is required for a quotation.", "VALIDATION_ERROR");
    }
    if (items.length > 4) {
        throw AppError.badRequest("A side-by-side quotation supports up to 4 courses.", "VALIDATION_ERROR");
    }

    return items.map((raw, idx) => {
        if (!isValidId(raw?.courseId)) {
            throw AppError.badRequest(`Item #${idx + 1}: courseId is required.`, "VALIDATION_ERROR");
        }
        const customTuitionFee =
            raw.customTuitionFee !== undefined && raw.customTuitionFee !== null && raw.customTuitionFee !== ""
                ? toNonNegNumber(raw.customTuitionFee, null)
                : null;
        return {
            sortOrder: idx,
            courseId: raw.courseId.trim(),
            universityId: isValidId(raw.universityId) ? raw.universityId.trim() : null,
            applicationId: isValidId(raw.applicationId) ? raw.applicationId.trim() : null,
            customTuitionFee,
            scholarshipAmount: toNonNegNumber(raw.scholarshipAmount, 0),
            scholarshipLabel: typeof raw.scholarshipLabel === "string" && raw.scholarshipLabel.trim() ? raw.scholarshipLabel.trim() : null,
            livingExpenses: toNonNegNumber(raw.livingExpenses, 0),
            applicationFee: toNonNegNumber(raw.applicationFee, 0),
            visaFee: toNonNegNumber(raw.visaFee, 0),
            insuranceFee: toNonNegNumber(raw.insuranceFee, 0),
            otherFees: toNonNegNumber(raw.otherFees, 0),
            otherFeesLabel: typeof raw.otherFeesLabel === "string" && raw.otherFeesLabel.trim() ? raw.otherFeesLabel.trim() : null,
            notes: typeof raw.notes === "string" && raw.notes.trim() ? raw.notes.trim() : null,
        };
    });
}

async function resolveCourseUniversities(items, db) {
    const courseIds = Array.from(new Set(items.map((i) => i.courseId)));
    const courses = await db.course.findMany({
        where: { id: { in: courseIds } },
        select: { id: true, universityId: true },
    });
    const map = new Map(courses.map((c) => [c.id, c]));
    return items.map((item, idx) => {
        const course = map.get(item.courseId);
        if (!course) {
            throw AppError.notFound(`Item #${idx + 1}: Course not found.`, "COURSE_NOT_FOUND");
        }
        return {
            ...item,
            universityId: item.universityId || course.universityId,
        };
    });
}

async function listQuotations(query = {}, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    assertRole(currentUser, QUOTATION_VIEW_ROLES, "view");

    const where = {};
    const actorId = currentUser.userId || currentUser.id;
    if (currentUser.role === "COUNSELOR") {
        where.student = { assignedCounselorId: actorId };
    } else if (currentUser.role === "BRANCH_ADMIN" || currentUser.role === "FRONT_DESK") {
        if (!isValidId(currentUser.branchId)) {
            throw AppError.forbidden(`${currentUser.role} lacks assigned branch context.`, "NO_BRANCH_CONTEXT");
        }
        const branchId = currentUser.branchId.trim();
        where.OR = [
            { branchId },
            { student: { assignedCounselor: { branchId } } },
        ];
    }

    if (isValidId(query.studentId)) where.studentId = query.studentId.trim();
    if (query.status && VALID_STATUSES.has(String(query.status).toUpperCase())) {
        where.status = String(query.status).toUpperCase();
    }

    const rows = await db.quotation.findMany({
        where,
        include: includeQuotationRelations,
        orderBy: { updatedAt: "desc" },
        take: Math.min(Math.max(parseInt(query.limit, 10) || 100, 1), 300),
    });

    const searchQ = typeof query.search === "string" ? query.search.trim().toLowerCase() : "";
    const hydrated = rows.map(hydrateQuotation).filter((q) => {
        if (!searchQ) return true;
        const hay = `${q.quoteNumber} ${q.title} ${q.studentName} ${q.intake || ""}`.toLowerCase();
        return hay.includes(searchQ);
    });

    return { quotations: hydrated, total: hydrated.length };
}

async function getQuotationById(id, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    assertRole(currentUser, QUOTATION_VIEW_ROLES, "view");

    const row = await db.quotation.findUnique({
        where: { id },
        include: includeQuotationRelations,
    });
    if (!row) throw AppError.notFound("Quotation not found.", "QUOTATION_NOT_FOUND");
    assertStudentScope(row.student, currentUser, "view");
    return hydrateQuotation(row);
}

async function createQuotation(body = {}, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    assertRole(currentUser, QUOTATION_WRITE_ROLES, "create");

    if (!isValidId(body.studentId)) {
        throw AppError.badRequest("studentId is required.", "VALIDATION_ERROR");
    }
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) {
        throw AppError.badRequest("Quotation title is required.", "VALIDATION_ERROR");
    }

    const student = await db.student.findUnique({
        where: { id: body.studentId.trim() },
        select: {
            id: true,
            isActive: true,
            assignedCounselorId: true,
            academicBackground: true,
            assignedCounselor: { select: { id: true, branchId: true } },
        },
    });
    if (!student || student.isActive === false) {
        throw AppError.notFound("Active student not found.", "STUDENT_NOT_FOUND");
    }
    assertStudentScope(student, currentUser, "create");

    const validatedItems = validateItemsPayload(body.items);
    const resolvedItems = await resolveCourseUniversities(validatedItems, db);

    const actorId = currentUser.userId || currentUser.id;
    const branchId = resolveStudentBranchId(student) || (isValidId(currentUser.branchId) ? currentUser.branchId.trim() : null);
    const fxRates = sanitizeFxRates(body.fxRates);

    const created = await db.quotation.create({
        data: {
            quoteNumber: generateQuoteNumber(),
            studentId: student.id,
            branchId,
            createdById: actorId,
            title,
            intake: typeof body.intake === "string" && body.intake.trim() ? body.intake.trim() : null,
            status: body.status && VALID_STATUSES.has(String(body.status).toUpperCase()) ? String(body.status).toUpperCase() : "DRAFT",
            validUntil: body.validUntil ? new Date(body.validUntil) : null,
            notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null,
            fxRates,
            items: {
                create: resolvedItems,
            },
        },
        include: includeQuotationRelations,
    });

    return hydrateQuotation(created);
}

async function updateQuotation(id, body = {}, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    assertRole(currentUser, QUOTATION_WRITE_ROLES, "update");

    const existing = await db.quotation.findUnique({
        where: { id },
        include: includeQuotationRelations,
    });
    if (!existing) throw AppError.notFound("Quotation not found.", "QUOTATION_NOT_FOUND");
    assertStudentScope(existing.student, currentUser, "update");

    if (existing.isLocked) {
        throw AppError.badRequest(
            "This quotation snapshot is locked. Unlock it first if you want to edit items or sync live course fees.",
            "QUOTATION_LOCKED"
        );
    }

    const updateData = {};
    if (body.title !== undefined) {
        const t = String(body.title || "").trim();
        if (!t) throw AppError.badRequest("Title cannot be empty.", "VALIDATION_ERROR");
        updateData.title = t;
    }
    if (body.intake !== undefined) updateData.intake = body.intake?.trim() || null;
    if (body.validUntil !== undefined) updateData.validUntil = body.validUntil ? new Date(body.validUntil) : null;
    if (body.notes !== undefined) updateData.notes = body.notes?.trim() || null;
    if (body.fxRates !== undefined) updateData.fxRates = sanitizeFxRates(body.fxRates);
    if (body.status !== undefined) {
        const st = String(body.status).toUpperCase();
        if (!VALID_STATUSES.has(st)) throw AppError.badRequest("Invalid quotation status.", "VALIDATION_ERROR");
        updateData.status = st;
    }

    let resolvedItems = null;
    if (body.items !== undefined) {
        const validated = validateItemsPayload(body.items);
        resolvedItems = await resolveCourseUniversities(validated, db);
    }

    const updated = await db.$transaction(async (tx) => {
        if (resolvedItems) {
            await tx.quotationItem.deleteMany({ where: { quotationId: id } });
            await tx.quotation.update({
                where: { id },
                data: {
                    ...updateData,
                    items: { create: resolvedItems },
                },
            });
        } else {
            await tx.quotation.update({ where: { id }, data: updateData });
        }
        return tx.quotation.findUnique({ where: { id }, include: includeQuotationRelations });
    });

    return hydrateQuotation(updated);
}

async function lockQuotation(id, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    assertRole(currentUser, QUOTATION_WRITE_ROLES, "lock");

    const existing = await db.quotation.findUnique({
        where: { id },
        include: includeQuotationRelations,
    });
    if (!existing) throw AppError.notFound("Quotation not found.", "QUOTATION_NOT_FOUND");
    assertStudentScope(existing.student, currentUser, "lock");

    const hydrated = hydrateQuotation(existing);
    const now = new Date();

    const updated = await db.$transaction(async (tx) => {
        for (const item of hydrated.items) {
            await tx.quotationItem.update({
                where: { id: item.id },
                data: {
                    lockedTuitionFee: item.effectiveTuitionFee,
                    lockedCurrency: item.currency,
                    lockedTotal: item.totalEstimatedCost,
                    lockedCourseName: item.courseName,
                    lockedUniversityName: item.universityName,
                    lockedCountryName: item.countryName,
                },
            });
        }
        return tx.quotation.update({
            where: { id },
            data: {
                isLocked: true,
                lockedAt: now,
                status: "LOCKED",
            },
            include: includeQuotationRelations,
        });
    });

    return hydrateQuotation(updated);
}

async function unlockQuotation(id, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    assertRole(currentUser, QUOTATION_WRITE_ROLES, "unlock");

    const existing = await db.quotation.findUnique({
        where: { id },
        include: includeQuotationRelations,
    });
    if (!existing) throw AppError.notFound("Quotation not found.", "QUOTATION_NOT_FOUND");
    assertStudentScope(existing.student, currentUser, "unlock");

    const updated = await db.quotation.update({
        where: { id },
        data: {
            isLocked: false,
            lockedAt: null,
            status: existing.status === "LOCKED" ? "DRAFT" : existing.status,
        },
        include: includeQuotationRelations,
    });

    return hydrateQuotation(updated);
}

async function deleteQuotation(id, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    assertRole(currentUser, QUOTATION_WRITE_ROLES, "delete");

    const existing = await db.quotation.findUnique({
        where: { id },
        include: { student: includeQuotationRelations.student },
    });
    if (!existing) throw AppError.notFound("Quotation not found.", "QUOTATION_NOT_FOUND");
    assertStudentScope(existing.student, currentUser, "delete");

    await db.quotation.delete({ where: { id } });
}

module.exports = {
    QUOTATION_VIEW_ROLES,
    QUOTATION_WRITE_ROLES,
    hydrateQuotation,
    listQuotations,
    getQuotationById,
    createQuotation,
    updateQuotation,
    lockQuotation,
    unlockQuotation,
    deleteQuotation,
};
