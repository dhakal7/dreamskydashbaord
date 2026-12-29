const prisma = require("../prisma");
const AppError = require("../utils/apiError");

// ─── Status transition rules ─────────────────────────────────────────────────
const ALLOWED_TRANSITIONS = {
    DRAFT: ["SUBMITTED", "UNDER_REVIEW", "DEFERRED", "WITHDRAWN", "REJECTED"],
    SUBMITTED: ["UNDER_REVIEW", "DEFERRED", "WITHDRAWN", "REJECTED"],
    UNDER_REVIEW: ["ACCEPTED", "REJECTED", "DEFERRED", "WITHDRAWN"],
    DEFERRED: ["SUBMITTED", "UNDER_REVIEW", "ACCEPTED", "WITHDRAWN"],
    ACCEPTED: ["DEFERRED", "WITHDRAWN"],
    REJECTED: ["SUBMITTED", "UNDER_REVIEW"],
    WITHDRAWN: ["DRAFT", "SUBMITTED"],
};

const extractLegacyRejectionReason = (notes) => {
    if (typeof notes !== "string" || !notes.trim()) return null;
    const matches = [...notes.matchAll(/\[REJECTION\]\s*(.+)$/gim)];
    if (matches.length === 0) return null;
    const last = matches[matches.length - 1][1]?.trim();
    return last || null;
};

const formatApplication = (app) => {
    if (!app) return null;
    const rawOverride = app.tuitionFee;
    const overrideFee =
        rawOverride !== undefined && rawOverride !== null && rawOverride !== "" && Number.isFinite(Number(rawOverride))
            ? Number(rawOverride)
            : null;
    const rawCourseFee = app.course?.tuitionFee;
    const courseFee =
        rawCourseFee !== undefined && rawCourseFee !== null && rawCourseFee !== "" && Number.isFinite(Number(rawCourseFee))
            ? Number(rawCourseFee)
            : null;
    return {
        ...app,
        tuitionFee: overrideFee,
        effectiveTuitionFee: overrideFee !== null ? overrideFee : courseFee,
        deferredToIntake:
            typeof app.deferredToIntake === "string" && app.deferredToIntake.trim()
                ? app.deferredToIntake.trim()
                : null,
        rejectionReason:
            (typeof app.rejectionReason === "string" && app.rejectionReason.trim()
                ? app.rejectionReason.trim()
                : null) || extractLegacyRejectionReason(app.notes),
        withdrawnReason:
            typeof app.withdrawnReason === "string" && app.withdrawnReason.trim()
                ? app.withdrawnReason.trim()
                : null,
    };
};

const STUDENT_AUTHZ_SELECT = {
    id: true,
    isActive: true,
    assignedCounselorId: true,
    academicBackground: true,
    assignedCounselor: { select: { id: true, branchId: true } },
};

function isValidBranchId(value) {
    return typeof value === "string" && value.trim().length > 0;
}

function resolveStudentBranchId(student) {
    if (!student || typeof student !== "object") return null;

    const hasAssignedCounselor =
        (student.assignedCounselorId !== undefined &&
            student.assignedCounselorId !== null &&
            String(student.assignedCounselorId).trim().length > 0) ||
        (student.assignedCounselor !== undefined &&
            student.assignedCounselor !== null &&
            typeof student.assignedCounselor === "object");

    if (hasAssignedCounselor) {
        const counselorBranchId = student.assignedCounselor?.branchId;
        return isValidBranchId(counselorBranchId) ? counselorBranchId.trim() : null;
    }

    const bg = student.academicBackground;
    if (bg && typeof bg === "object" && isValidBranchId(bg.branchId)) {
        return bg.branchId.trim();
    }

    return null;
}

const buildApplicationScopeWhere = (currentUser) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    const actorRole = currentUser.role;
    const actorId = currentUser.userId || currentUser.id;

    if (actorRole === "SUPER_ADMIN") {
        return {};
    }

    if (actorRole === "COUNSELOR") {
        return {
            student: {
                assignedCounselorId: actorId,
            },
        };
    }

    if (actorRole === "BRANCH_ADMIN" || actorRole === "FRONT_DESK") {
        if (!isValidBranchId(currentUser.branchId)) {
            throw AppError.forbidden(`${actorRole} lacks assigned branch context.`, "NO_BRANCH_CONTEXT");
        }
        const authorizedBranchId = currentUser.branchId.trim();
        return {
            student: {
                OR: [
                    { assignedCounselor: { branchId: authorizedBranchId } },
                    {
                        assignedCounselorId: null,
                        academicBackground: { path: ["branchId"], equals: authorizedBranchId },
                    },
                ],
            },
        };
    }

    throw AppError.forbidden("You are not authorized to access applications.", "INSUFFICIENT_ROLE");
};

const assertStudentApplicationAccess = (student, currentUser, action = "access") => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    const actorRole = currentUser.role;
    const actorId = currentUser.userId || currentUser.id;

    if (actorRole === "SUPER_ADMIN") {
        return;
    }

    if (actorRole === "COUNSELOR") {
        if (!student || !student.assignedCounselorId || student.assignedCounselorId !== actorId) {
            throw AppError.forbidden(`You are not authorized to ${action} this application.`, "FORBIDDEN");
        }
        return;
    }

    if (actorRole === "BRANCH_ADMIN") {
        if (!isValidBranchId(currentUser.branchId)) {
            throw AppError.forbidden("Branch Admin lacks assigned branch context.", "NO_BRANCH_CONTEXT");
        }
        const authorizedBranchId = currentUser.branchId.trim();
        const studentBranchId = resolveStudentBranchId(student);
        if (!studentBranchId || studentBranchId !== authorizedBranchId) {
            throw AppError.forbidden(`You are not authorized to ${action} this application.`, "FORBIDDEN");
        }
        return;
    }

    if (actorRole === "FRONT_DESK" && action === "view") {
        if (!isValidBranchId(currentUser.branchId)) {
            throw AppError.forbidden("Front Desk lacks assigned branch context.", "NO_BRANCH_CONTEXT");
        }
        const authorizedBranchId = currentUser.branchId.trim();
        const studentBranchId = resolveStudentBranchId(student);
        if (!studentBranchId || studentBranchId !== authorizedBranchId) {
            throw AppError.forbidden(`You are not authorized to ${action} this application.`, "FORBIDDEN");
        }
        return;
    }

    throw AppError.forbidden(`You are not authorized to ${action} this application.`, "FORBIDDEN");
};

const includeRelations = {
    student: { select: { id: true, firstName: true, lastName: true, email: true } },
    university: { select: { id: true, name: true, country: { select: { id: true, name: true, code: true } } } },
    course: { select: { id: true, name: true, level: true, tuitionFee: true, currency: true } },
    offers: true,
    visaCase: { select: { id: true, status: true, country: true } },
};

// ─── CREATE ───────────────────────────────────────────────────────────────────
const createApplication = async (data, currentUser = null) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    const student = await prisma.student.findUnique({
        where: { id: data.studentId },
        select: STUDENT_AUTHZ_SELECT,
    });
    if (!student) throw AppError.notFound("Student not found.", "STUDENT_NOT_FOUND");
    assertStudentApplicationAccess(student, currentUser, "create an application for");

    if (student.isActive === false) throw AppError.badRequest("Cannot create an application for a student in Trash. Please restore the student first.", "STUDENT_IN_TRASH");

    const university = await prisma.university.findUnique({ where: { id: data.universityId }, select: { id: true } });
    if (!university) throw AppError.notFound("University not found.", "UNIVERSITY_NOT_FOUND");

    const course = await prisma.course.findUnique({ where: { id: data.courseId }, select: { id: true } });
    if (!course) throw AppError.notFound("Course not found.", "COURSE_NOT_FOUND");

    const created = await prisma.application.create({
        data: {
            studentId: data.studentId,
            universityId: data.universityId,
            courseId: data.courseId,
            status: "SUBMITTED",
            submittedAt: new Date(),
            intake: data.intake?.trim() || null,
            priority: data.priority || null,
            notes: data.notes?.trim() || null,
        },
        include: includeRelations,
    });
    return formatApplication(created);
};

// ─── GET ONE ──────────────────────────────────────────────────────────────────
const getApplicationById = async (id, currentUser = null) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    const app = await prisma.application.findUnique({
        where: { id },
        include: {
            ...includeRelations,
            student: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                    assignedCounselorId: true,
                    academicBackground: true,
                    assignedCounselor: { select: { id: true, branchId: true } },
                },
            },
        },
    });
    if (!app) throw AppError.notFound("Application not found.", "APPLICATION_NOT_FOUND");

    assertStudentApplicationAccess(app.student, currentUser, "view");
    return formatApplication(app);
};

// ─── LIST / FILTER ────────────────────────────────────────────────────────────
const listApplications = async (query, currentUser = null) => {
    const scopeWhere = buildApplicationScopeWhere(currentUser);
    const { studentId, universityId, status, priority, page, limit } = query;
    const where = { ...scopeWhere };

    if (studentId) where.studentId = studentId;
    if (universityId) where.universityId = universityId;
    if (status) where.status = status;
    if (priority) where.priority = priority;

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const pageSize = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const skip = (pageNum - 1) * pageSize;

    const [applications, total] = await Promise.all([
        prisma.application.findMany({
            where,
            include: {
                student: { select: { id: true, firstName: true, lastName: true } },
                university: { select: { id: true, name: true, country: { select: { id: true, name: true, code: true } } } },
                course: { select: { id: true, name: true, level: true, tuitionFee: true, currency: true } },
                offers: { select: { id: true, type: true, details: true, receivedAt: true } },
                visaCase: { select: { id: true, status: true, country: true } },
            },
            orderBy: { createdAt: "desc" },
            skip,
            take: pageSize,
        }),
        prisma.application.count({ where }),
    ]);

    return {
        applications: applications.map(formatApplication),
        pagination: { page: pageNum, limit: pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
};

// ─── UPDATE ───────────────────────────────────────────────────────────────────
const updateApplication = async (id, data, currentUser = null) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    const existing = await prisma.application.findUnique({
        where: { id },
        include: {
            student: { select: STUDENT_AUTHZ_SELECT },
            university: { select: { id: true, name: true, country: { select: { id: true, name: true } } } },
            course: { select: { id: true, name: true, tuitionFee: true } },
            visaCase: { select: { id: true, country: true } },
        },
    });
    if (!existing) throw AppError.notFound("Application not found.", "APPLICATION_NOT_FOUND");

    assertStudentApplicationAccess(existing.student, currentUser, "update");

    const update = {};
    if (data.intake !== undefined) update.intake = data.intake?.trim() || null;
    if (data.priority !== undefined) update.priority = data.priority || null;
    if (data.notes !== undefined) update.notes = data.notes?.trim() || null;

    let newUniversityCountryName = null;
    if (data.universityId !== undefined && data.universityId !== null && String(data.universityId).trim() !== "") {
        const university = await prisma.university.findUnique({
            where: { id: String(data.universityId).trim() },
            select: { id: true, name: true, country: { select: { id: true, name: true } } },
        });
        if (!university) throw AppError.notFound("University not found.", "UNIVERSITY_NOT_FOUND");
        update.universityId = university.id;
        newUniversityCountryName = university.country?.name || null;
    }

    if (data.courseId !== undefined && data.courseId !== null && String(data.courseId).trim() !== "") {
        const course = await prisma.course.findUnique({
            where: { id: String(data.courseId).trim() },
            select: { id: true, universityId: true, name: true },
        });
        if (!course) throw AppError.notFound("Course not found.", "COURSE_NOT_FOUND");
        update.courseId = course.id;
        if (!update.universityId && course.universityId && course.universityId !== existing.universityId) {
            const courseUni = await prisma.university.findUnique({
                where: { id: course.universityId },
                select: { id: true, country: { select: { id: true, name: true } } },
            });
            if (courseUni) {
                update.universityId = courseUni.id;
                newUniversityCountryName = courseUni.country?.name || null;
            }
        }
    }

    if (data.tuitionFee !== undefined) {
        if (data.tuitionFee === null || data.tuitionFee === "") {
            update.tuitionFee = null;
        } else {
            const parsedFee = Number(data.tuitionFee);
            if (!Number.isFinite(parsedFee) || parsedFee < 0) {
                throw AppError.badRequest("tuitionFee must be a non-negative number.", "VALIDATION_ERROR");
            }
            update.tuitionFee = parsedFee;
        }
    }

    const updatedApp = await prisma.application.update({ where: { id }, data: update, include: includeRelations });

    // Keep linked VisaCase country synced if university/country changed
    if (existing.visaCase?.id && newUniversityCountryName && newUniversityCountryName !== existing.visaCase.country) {
        await prisma.visaCase.update({
            where: { id: existing.visaCase.id },
            data: { country: newUniversityCountryName },
        }).catch(() => {});
    }

    // Best-effort audit logs for placement/fee changes
    const actorId = currentUser.userId || currentUser.id;
    const safeAuditCreate = async (payload) => {
        if (!prisma.auditLog || typeof prisma.auditLog.create !== "function") return null;
        return Promise.resolve(prisma.auditLog.create({ data: payload })).catch(() => {});
    };
    if (update.universityId && update.universityId !== existing.universityId) {
        await safeAuditCreate({
            actorId,
            entity: "Application",
            entityId: id,
            field: "universityId",
            oldValue: existing.universityId || null,
            newValue: update.universityId,
        });
    }
    if (update.courseId && update.courseId !== existing.courseId) {
        await safeAuditCreate({
            actorId,
            entity: "Application",
            entityId: id,
            field: "courseId",
            oldValue: existing.courseId || null,
            newValue: update.courseId,
        });
    }
    if (Object.prototype.hasOwnProperty.call(update, "tuitionFee") && update.tuitionFee !== existing.tuitionFee) {
        await safeAuditCreate({
            actorId,
            entity: "Application",
            entityId: id,
            field: "tuitionFee",
            oldValue: existing.tuitionFee != null ? String(existing.tuitionFee) : null,
            newValue: update.tuitionFee != null ? String(update.tuitionFee) : null,
        });
    }

    return formatApplication(updatedApp);
};

// ─── CHANGE STATUS ────────────────────────────────────────────────────────────
const changeStatus = async (id, payload = {}, currentUser = null) => {
    const { status, rejectionReason, notes, deferredToIntake, newIntake, withdrawnReason } = payload;
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    const existing = await prisma.application.findUnique({
        where: { id },
        include: { student: { select: STUDENT_AUTHZ_SELECT } },
    });
    if (!existing) throw AppError.notFound("Application not found.", "APPLICATION_NOT_FOUND");

    assertStudentApplicationAccess(existing.student, currentUser, "update");

    if (existing.status === status && status !== "DEFERRED") {
        return formatApplication(existing);
    }

    if (existing.status !== status) {
        const allowed = ALLOWED_TRANSITIONS[existing.status] || [];
        if (!allowed.includes(status))
            throw AppError.badRequest(
                `Cannot move from ${existing.status} to ${status}. Allowed: ${allowed.join(", ") || "none (terminal)"}`,
                "INVALID_STATUS_TRANSITION"
            );
    }

    const update = { status };
    if ((status === "SUBMITTED" || status === "UNDER_REVIEW") && !existing.submittedAt) {
        update.submittedAt = new Date();
    }
    let trimmedDeferredIntake = null;
    if (status === "DEFERRED") {
        trimmedDeferredIntake = (deferredToIntake || newIntake || "").trim();
        if (!trimmedDeferredIntake) {
            throw AppError.badRequest("A new intake is required when deferring an application.", "MISSING_DEFERRED_INTAKE");
        }
        update.deferredToIntake = trimmedDeferredIntake;
        update.intake = trimmedDeferredIntake;
        if (notes && notes.trim()) {
            update.notes = existing.notes
                ? `${existing.notes}\n[DEFERRED -> ${trimmedDeferredIntake}] ${notes.trim()}`
                : `[DEFERRED -> ${trimmedDeferredIntake}] ${notes.trim()}`;
        }
    }
    let trimmedWithdrawnReason = null;
    if (status === "WITHDRAWN") {
        trimmedWithdrawnReason = (withdrawnReason || notes || "").trim() || null;
        update.withdrawnAt = new Date();
        update.withdrawnReason = trimmedWithdrawnReason;
        if (trimmedWithdrawnReason) {
            update.notes = existing.notes
                ? `${existing.notes}\n[WITHDRAWN] ${trimmedWithdrawnReason}`
                : `[WITHDRAWN] ${trimmedWithdrawnReason}`;
        }
    }
    if (status === "REJECTED") {
        const reasonText = [rejectionReason, notes].filter(Boolean).join(" - ").trim();
        if (!reasonText) {
            throw AppError.badRequest("A valid rejection reason is required when rejecting an application.", "VALIDATION_ERROR");
        }
        update.rejectionReason = reasonText;
        update.notes = existing.notes ? `${existing.notes}\n[REJECTION] ${reasonText}` : `[REJECTION] ${reasonText}`;
    }

    const updated = await prisma.application.update({ where: { id }, data: update, include: includeRelations });

    const actorId = currentUser.userId || currentUser.id;

    const safeAuditCreate = async (data) => {
        if (!prisma.auditLog || typeof prisma.auditLog.create !== "function") {
            return null;
        }
        return Promise.resolve(prisma.auditLog.create({ data })).catch(() => {});
    };

    // ── AUDIT LOG: Application Status Transition ───────────────────────────────
    await safeAuditCreate({
        actorId,
        entity: "Application",
        entityId: id,
        field: "status",
        oldValue: existing.status,
        newValue: status,
    });

    if (status === "DEFERRED" && trimmedDeferredIntake) {
        await safeAuditCreate({
            actorId,
            entity: "Application",
            entityId: id,
            field: "deferredToIntake",
            oldValue: existing.intake || null,
            newValue: trimmedDeferredIntake,
        });
    }

    if (status === "WITHDRAWN" && trimmedWithdrawnReason) {
        await safeAuditCreate({
            actorId,
            entity: "Application",
            entityId: id,
            field: "withdrawnReason",
            oldValue: null,
            newValue: trimmedWithdrawnReason,
        });
    }

    if (status === "REJECTED" && (rejectionReason || notes)) {
        await safeAuditCreate({
            actorId,
            entity: "Application",
            entityId: id,
            field: "rejectionReason",
            oldValue: null,
            newValue: [rejectionReason, notes].filter(Boolean).join(" - ").trim(),
        });
    }

    // ── AUTOMATED PIPELINE: ACCEPTED → VISA PROCESSING ─────────────────────────
    if (status === "ACCEPTED" && existing.studentId) {
        try {
            const existingVisa = await prisma.visaCase.findFirst({
                where: {
                    OR: [
                        { applicationId: id },
                        { studentId: existing.studentId },
                    ],
                },
            });
            if (!existingVisa) {
                await prisma.visaCase.create({
                    data: {
                        applicationId: id,
                        studentId: existing.studentId,
                        status: "NOT_APPLIED",
                        visaType: "STUDENT_VISA",
                    },
                });
            }
        } catch (autoErr) {
            console.warn("[application.service] Auto visaCase initialization note:", autoErr.message);
        }
    }

    return formatApplication(updated);
};

// ─── RECORD OFFER ─────────────────────────────────────────────────────────────
const recordOffer = async (applicationId, data, currentUser = null) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    return prisma.$transaction(async (tx) => {
        const [lockedApp] = await tx.$queryRaw`
            SELECT id FROM "Application" WHERE id = ${applicationId} FOR UPDATE
        `;
        if (!lockedApp) {
            throw AppError.notFound("Application not found.", "APPLICATION_NOT_FOUND");
        }

        const appWithStudent = await tx.application.findUnique({
            where: { id: applicationId },
            select: { id: true, student: { select: STUDENT_AUTHZ_SELECT } },
        });
        assertStudentApplicationAccess(appWithStudent?.student, currentUser, "record an offer for");

        const offer = await tx.offer.create({
            data: {
                applicationId,
                type: data.type,
                details: data.details || null,
            },
        });

        return offer;
    });
};

// ─── DELETE ───────────────────────────────────────────────────────────────────
const deleteApplication = async (id, currentUser = null) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    return prisma.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw`
            SELECT id FROM "Application" WHERE id = ${id} FOR UPDATE
        `;
        if (!locked) {
            throw AppError.notFound("Application not found.", "APPLICATION_NOT_FOUND");
        }

        const appWithStudent = await tx.application.findUnique({
            where: { id },
            select: { id: true, student: { select: STUDENT_AUTHZ_SELECT } },
        });
        assertStudentApplicationAccess(appWithStudent?.student, currentUser, "delete");

        const [offersCount, visaCase] = await Promise.all([
            tx.offer.count({ where: { applicationId: id } }),
            tx.visaCase.findUnique({ where: { applicationId: id }, select: { id: true } }),
        ]);

        if (offersCount > 0 || visaCase) {
            throw AppError.conflict(
                "Cannot delete an application with associated offer letters or visa cases. Please mark the application status as WITHDRAWN instead.",
                "CANNOT_DELETE_APPLICATION_WITH_DEPENDENCIES"
            );
        }

        try {
            await tx.application.delete({ where: { id } });
        } catch (err) {
            if (err.code === "P2025") {
                throw AppError.notFound("Application not found.", "APPLICATION_NOT_FOUND");
            }
            throw err;
        }

        return { message: "Application deleted successfully" };
    });
};

// ─── DASHBOARD STATS ──────────────────────────────────────────────────────────
const getDashboardStats = async (currentUser = null) => {
    const scopeWhere = buildApplicationScopeWhere(currentUser);
    const statuses = ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "ACCEPTED", "REJECTED", "DEFERRED", "WITHDRAWN"];

    const counts = await Promise.all(
        statuses.map((s) => prisma.application.count({ where: { ...scopeWhere, status: s } }))
    );

    const result = {};
    statuses.forEach((s, i) => {
        // camelCase keys
        const key = s.toLowerCase().replace(/_([a-z])/g, (_, c) => c.toUpperCase());
        result[key] = counts[i];
    });
    return result;
};

module.exports = {
    createApplication,
    getApplicationById,
    listApplications,
    updateApplication,
    changeStatus,
    recordOffer,
    deleteApplication,
    getDashboardStats,
    assertStudentApplicationAccess,
    buildApplicationScopeWhere,
    resolveStudentBranchId,
    extractLegacyRejectionReason,
    formatApplication,
};
