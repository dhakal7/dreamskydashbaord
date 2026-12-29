const prisma = require("../prisma");
const AppError = require("../utils/apiError");
const { sendNotificationEmail } = require("./email.service");

// ─── Status transition rules ─────────────────────────────────────────────────
const ALLOWED_TRANSITIONS = {
    NOT_APPLIED: ["PREPARING"],
    PREPARING: ["SUBMITTED"],
    SUBMITTED: ["APPROVED", "REFUSED"],
    REFUSED: ["RESUBMITTING"],
    RESUBMITTING: ["SUBMITTED"],
    APPROVED: [],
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

const DEFAULT_VISA_CHECKLIST_STEPS = Object.freeze([
    { step: "medical", label: "Medical Exam" },
    { step: "biometric", label: "Biometric Enrollment" },
    { step: "financial", label: "Financial Verification" },
    { step: "interview", label: "Visa Interview" },
    { step: "embassy_submission", label: "Embassy Submission" },
]);

const isPlaceholderCountry = (val) => {
    if (typeof val !== "string") return true;
    const normalized = val.trim().toLowerCase();
    return !normalized || normalized === "general" || normalized === "n/a" || normalized === "unknown";
};

const parseFirstCountryFromNotes = (notes) => {
    if (typeof notes !== "string" || !notes.trim()) return null;
    const match = notes.match(/Interested Countries:\s*([^|]+)/i);
    if (!match) return null;
    const first = match[1].split(",")[0]?.trim();
    return first && !isPlaceholderCountry(first) ? first : null;
};

const resolveVisaCountry = (vc) => {
    if (!vc || typeof vc !== "object") return null;
    if (!isPlaceholderCountry(vc.country)) return vc.country.trim();
    const uniCountry = vc.application?.university?.country?.name;
    if (!isPlaceholderCountry(uniCountry)) return uniCountry.trim();
    if (!isPlaceholderCountry(vc.embassy)) return vc.embassy.trim();
    const preferred = vc.application?.student?.academicBackground?.preferredCountries;
    if (Array.isArray(preferred) && preferred.length > 0 && !isPlaceholderCountry(preferred[0])) {
        return preferred[0].trim();
    }
    return parseFirstCountryFromNotes(vc.application?.student?.notes);
};

const normalizeVisaChecklist = (rawChecklist) => {
    const existingMap = new Map();
    if (Array.isArray(rawChecklist)) {
        for (const entry of rawChecklist) {
            if (!entry || typeof entry !== "object" || typeof entry.step !== "string") continue;
            existingMap.set(entry.step, entry);
        }
    }
    return DEFAULT_VISA_CHECKLIST_STEPS.map(({ step, label }) => {
        const saved = existingMap.get(step);
        const na = Boolean(saved?.na);
        const completed = na ? false : Boolean(saved?.completed);
        return {
            step,
            label,
            completed,
            na,
            completedAt: (completed || na) && saved?.completedAt ? String(saved.completedAt) : null,
        };
    });
};

const computeVisaProgress = (checklist, status, hasPersistedChecklist) => {
    const normStatus = String(status || "NOT_APPLIED").toUpperCase();
    if (normStatus === "NOT_APPLIED") return 0;
    if (normStatus === "APPROVED") return 100;
    if (normStatus === "PREPARING" || normStatus === "RESUBMITTING") {
        if (!hasPersistedChecklist) return 0;
    }
    if (normStatus === "SUBMITTED" && !hasPersistedChecklist) {
        return 100; // Backward compatibility for legacy submitted cases
    }
    if (normStatus === "REFUSED" && !hasPersistedChecklist) {
        return 0;
    }
    if (!Array.isArray(checklist) || checklist.length === 0) return 0;
    const resolved = checklist.filter((item) => item && (item.completed === true || item.na === true)).length;
    return Math.round((resolved / checklist.length) * 100);
};

const COMPLIANCE_DOC_TYPES = Object.freeze([
    "NOC",
    "PASSPORT",
    "IELTS",
    "PTE",
    "TOEFL",
    "DUOLINGO",
    "ENGLISH_TEST",
]);

const ENGLISH_TEST_DOC_TYPES = new Set(["IELTS", "PTE", "TOEFL", "DUOLINGO", "ENGLISH_TEST"]);

function evaluateDocRequirement(matchingDocs, now = new Date()) {
    if (!Array.isArray(matchingDocs) || matchingDocs.length === 0) {
        return { status: "MISSING", documentId: null, expiryDate: null, documentNumber: null };
    }
    const nowMs = now.getTime();
    const validVerified = matchingDocs.find(
        (d) =>
            String(d.status || "").toUpperCase() === "VERIFIED" &&
            (!d.expiryDate || new Date(d.expiryDate).getTime() > nowMs)
    );
    if (validVerified) {
        return {
            status: "VERIFIED",
            documentId: validVerified.id,
            expiryDate: validVerified.expiryDate || null,
            documentNumber: validVerified.documentNumber || null,
        };
    }
    const expiredDoc = matchingDocs.find(
        (d) => d.expiryDate && new Date(d.expiryDate).getTime() <= nowMs
    );
    if (expiredDoc) {
        return {
            status: "EXPIRED",
            documentId: expiredDoc.id,
            expiryDate: expiredDoc.expiryDate,
            documentNumber: expiredDoc.documentNumber || null,
        };
    }
    const rejectedDoc = matchingDocs.find((d) => String(d.status || "").toUpperCase() === "REJECTED");
    if (rejectedDoc) {
        return {
            status: "REJECTED",
            documentId: rejectedDoc.id,
            expiryDate: rejectedDoc.expiryDate || null,
            documentNumber: rejectedDoc.documentNumber || null,
        };
    }
    const first = matchingDocs[0];
    return {
        status: "PENDING",
        documentId: first.id,
        expiryDate: first.expiryDate || null,
        documentNumber: first.documentNumber || null,
    };
}

function buildComplianceGateFromDocs(docs = [], now = new Date()) {
    const nocDocs = docs.filter((d) => String(d.type || "").toUpperCase() === "NOC");
    const passportDocs = docs.filter((d) => String(d.type || "").toUpperCase() === "PASSPORT");
    const englishDocs = docs.filter((d) => ENGLISH_TEST_DOC_TYPES.has(String(d.type || "").toUpperCase()));

    const noc = evaluateDocRequirement(nocDocs, now);
    const passport = evaluateDocRequirement(passportDocs, now);
    const englishTest = evaluateDocRequirement(englishDocs, now);

    const blockers = [];
    if (noc.status !== "VERIFIED") {
        blockers.push(
            noc.status === "MISSING"
                ? "NOC (No Objection Certificate) has not been uploaded."
                : noc.status === "EXPIRED"
                  ? "NOC (No Objection Certificate) is expired."
                  : noc.status === "REJECTED"
                    ? "NOC (No Objection Certificate) was rejected and must be re-uploaded and verified."
                    : "NOC (No Objection Certificate) is pending verification."
        );
    }
    if (passport.status !== "VERIFIED") {
        blockers.push(
            passport.status === "MISSING"
                ? "Passport has not been uploaded."
                : passport.status === "EXPIRED"
                  ? "Passport is expired."
                  : passport.status === "REJECTED"
                    ? "Passport was rejected and must be re-uploaded and verified."
                    : "Passport is pending verification."
        );
    }

    return {
        canSubmit: noc.status === "VERIFIED" && passport.status === "VERIFIED",
        noc,
        passport,
        englishTest,
        blockers,
    };
}

async function evaluateVisaComplianceGate(studentId, options = {}) {
    const db = options.prismaClient || prisma;
    const now = options.now ? new Date(options.now) : new Date();
    if (!studentId || !db.document || typeof db.document.findMany !== "function") {
        return buildComplianceGateFromDocs([], now);
    }
    const docs = await db.document.findMany({
        where: {
            studentId,
            type: { in: COMPLIANCE_DOC_TYPES },
        },
        select: {
            id: true,
            studentId: true,
            type: true,
            status: true,
            expiryDate: true,
            documentNumber: true,
        },
        orderBy: { updatedAt: "desc" },
    });
    return buildComplianceGateFromDocs(docs, now);
}

const formatVisaCase = (vc, complianceGate = undefined) => {
    if (!vc) return null;
    const hasPersistedChecklist = Array.isArray(vc.checklist) && vc.checklist.length > 0;
    const checklist = normalizeVisaChecklist(vc.checklist);
    return {
        ...vc,
        country: resolveVisaCountry(vc),
        checklist,
        progress: computeVisaProgress(checklist, vc.status, hasPersistedChecklist),
        refusalReason: typeof vc.refusalReason === "string" && vc.refusalReason.trim() ? vc.refusalReason.trim() : null,
        ...(complianceGate !== undefined ? { complianceGate } : {}),
    };
};

const includeRelations = {
    application: {
        select: {
            id: true,
            universityId: true,
            courseId: true,
            tuitionFee: true,
            status: true,
            intake: true,
            student: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                    notes: true,
                    assignedCounselorId: true,
                    academicBackground: true,
                    assignedCounselor: {
                        select: { id: true, branchId: true },
                    },
                },
            },
            university: {
                select: {
                    id: true,
                    name: true,
                    country: { select: { id: true, name: true, code: true } },
                },
            },
            course: { select: { id: true, name: true, level: true, tuitionFee: true, currency: true } },
        },
    },
};

/**
 * Asserts that the authenticated actor has authorization to access or mutate a visa case.
 * @param {object} visaCase - Loaded visa case with application.student relation
 * @param {object} currentUser - Authenticated user context
 * @param {string} action - Action description ("delete", "view", "update", "modify")
 */
const assertVisaCaseAuthorization = (visaCase, currentUser, action = "modify") => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    const actorRole = currentUser.role;
    const actorId = currentUser.userId || currentUser.id;

    if (actorRole === "SUPER_ADMIN") {
        return; // Full global access
    }

    if (actorRole === "COUNSELOR") {
        const assignedCounselorId = visaCase.application?.student?.assignedCounselorId;
        if (!assignedCounselorId || assignedCounselorId !== actorId) {
            throw AppError.forbidden(`You are not authorized to ${action} this visa case.`, "FORBIDDEN");
        }
        return;
    }

    if (actorRole === "BRANCH_ADMIN") {
        if (!isValidBranchId(currentUser.branchId)) {
            throw AppError.forbidden("Branch Admin lacks assigned branch context.", "NO_BRANCH_CONTEXT");
        }
        const authorizedBranchId = currentUser.branchId.trim();
        const studentBranchId = resolveStudentBranchId(visaCase.application?.student);
        if (!studentBranchId || studentBranchId !== authorizedBranchId) {
            throw AppError.forbidden(`You are not authorized to ${action} this visa case.`, "FORBIDDEN");
        }
        return;
    }

    throw AppError.forbidden(`You are not authorized to ${action} this visa case.`, "FORBIDDEN");
};

// ─── CREATE ───────────────────────────────────────────────────────────────────
const createVisaCase = async (data, currentUser = null) => {
    return prisma.$transaction(async (tx) => {
        let applicationId = data.applicationId;
        let targetStudent = null;

        if (applicationId) {
            const [lockedApp] = await tx.$queryRaw`
                SELECT id FROM "Application" WHERE id = ${applicationId} FOR UPDATE
            `;
            if (!lockedApp) {
                throw AppError.notFound("Application not found.", "APPLICATION_NOT_FOUND");
            }

            const app = await tx.application.findUnique({
                where: { id: applicationId },
                select: {
                    id: true,
                    status: true,
                    studentId: true,
                    student: {
                        select: {
                            id: true,
                            assignedCounselorId: true,
                            academicBackground: true,
                            isActive: true,
                            assignedCounselor: {
                                select: { id: true, branchId: true },
                            },
                        },
                    },
                },
            });
            if (!app) throw AppError.notFound("Application not found.", "APPLICATION_NOT_FOUND");

            // Guard against client passing mismatched studentId and applicationId
            if (data.studentId && app.studentId !== data.studentId) {
                throw AppError.badRequest("Application does not belong to the specified student.", "APPLICATION_STUDENT_MISMATCH");
            }

            if (!currentUser) {
                throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
            }
            assertVisaCaseAuthorization({ application: app }, currentUser, "create");
            targetStudent = app.student;
            if (targetStudent && targetStudent.isActive === false) {
                throw AppError.badRequest("Cannot create a visa case for a student in Trash. Please restore the student first.", "STUDENT_IN_TRASH");
            }
        } else if (data.studentId) {
            targetStudent = await tx.student.findUnique({
                where: { id: data.studentId },
                select: {
                    id: true,
                    assignedCounselorId: true,
                    academicBackground: true,
                    isActive: true,
                    assignedCounselor: {
                        select: { id: true, branchId: true },
                    },
                },
            });
            if (!targetStudent) throw AppError.notFound("Student not found.", "STUDENT_NOT_FOUND");

            if (!currentUser) {
                throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
            }
            assertVisaCaseAuthorization({ application: { student: targetStudent } }, currentUser, "create");

            if (targetStudent.isActive === false) {
                throw AppError.badRequest("Cannot create a visa case for a student in Trash. Please restore the student first.", "STUDENT_IN_TRASH");
            }

            // Find existing application for this student
            let app = await tx.application.findFirst({
                where: { studentId: data.studentId },
                orderBy: { createdAt: "desc" },
            });

            if (app) {
                const [lockedApp] = await tx.$queryRaw`
                    SELECT id FROM "Application" WHERE id = ${app.id} FOR UPDATE
                `;
                if (!lockedApp) {
                    app = await tx.application.findFirst({
                        where: { studentId: data.studentId },
                        orderBy: { createdAt: "desc" },
                    });
                    if (app) {
                        const [reLocked] = await tx.$queryRaw`
                            SELECT id FROM "Application" WHERE id = ${app.id} FOR UPDATE
                        `;
                        if (!reLocked) {
                            app = null;
                        }
                    }
                }
            }

            if (!app) {
                let university = null;
                if (data.country) {
                    const country = await tx.country.findFirst({
                        where: { name: { contains: data.country, mode: "insensitive" } },
                        include: { universities: true },
                    });
                    if (country && country.universities.length > 0) {
                        university = country.universities[0];
                    }
                }
                if (!university) {
                    university = await tx.university.findFirst();
                }
                const course = university
                    ? await tx.course.findFirst({ where: { universityId: university.id } })
                    : await tx.course.findFirst();

                app = await tx.application.create({
                    data: {
                        studentId: data.studentId,
                        universityId: university?.id || null,
                        courseId: course?.id || null,
                        status: "ACCEPTED",
                        intake: "Upcoming",
                        notes: "Created for Visa processing",
                    },
                });
            } else if (app.status !== "ACCEPTED") {
                app = await tx.application.update({
                    where: { id: app.id },
                    data: { status: "ACCEPTED" },
                });
            }

            applicationId = app.id;
        }

        if (!applicationId) {
            throw AppError.badRequest("Unable to link or create an application for this visa case.", "APPLICATION_REQUIRED");
        }

        // Check for existing visa case (unique constraint will also catch this)
        const existing = await tx.visaCase.findUnique({ where: { applicationId } });
        if (existing) throw AppError.conflict("A visa case already exists for this application.", "VISA_CASE_EXISTS");

        let resolvedCountry = !isPlaceholderCountry(data.country) ? data.country.trim() : null;
        if (!resolvedCountry && targetStudent) {
            const preferred = targetStudent.academicBackground?.preferredCountries;
            if (Array.isArray(preferred) && preferred.length > 0 && !isPlaceholderCountry(preferred[0])) {
                resolvedCountry = preferred[0].trim();
            }
        }

        const created = await tx.visaCase.create({
            data: {
                applicationId,
                country: resolvedCountry,
                checklist: null,
                visaType: data.visaType?.trim() || null,
                embassy: data.embassy?.trim() || resolvedCountry || null,
                notes: data.notes?.trim() || null,
            },
            include: includeRelations,
        });
        return formatVisaCase(created);
    });
};

// ─── GET ONE ──────────────────────────────────────────────────────────────────
const getVisaCaseById = async (id, currentUser = null) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }
    const vc = await prisma.visaCase.findUnique({
        where: { id },
        include: includeRelations,
    });
    if (!vc) throw AppError.notFound("Visa case not found.", "VISA_CASE_NOT_FOUND");

    try {
        assertVisaCaseAuthorization(vc, currentUser, "view");
    } catch {
        throw AppError.notFound("Visa case not found.", "VISA_CASE_NOT_FOUND");
    }
    const studentId = vc.application?.student?.id;
    const complianceGate = await evaluateVisaComplianceGate(studentId);
    return formatVisaCase(vc, complianceGate);
};

const buildVisaScopeWhere = (currentUser = null, existingApplicationFilter = undefined) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }

    const actorRole = currentUser.role;
    const actorId = currentUser.userId || currentUser.id;

    if (actorRole === "SUPER_ADMIN") {
        return existingApplicationFilter ? { application: existingApplicationFilter } : {};
    }

    if (actorRole === "COUNSELOR") {
        return {
            application: {
                ...(existingApplicationFilter || {}),
                student: {
                    ...(existingApplicationFilter?.student || {}),
                    assignedCounselorId: actorId,
                },
            },
        };
    }

    if (actorRole === "BRANCH_ADMIN") {
        if (!isValidBranchId(currentUser.branchId)) {
            throw AppError.forbidden("Branch Admin lacks assigned branch context.", "NO_BRANCH_CONTEXT");
        }
        const authorizedBranchId = currentUser.branchId.trim();
        return {
            application: {
                ...(existingApplicationFilter || {}),
                student: {
                    ...(existingApplicationFilter?.student || {}),
                    OR: [
                        {
                            assignedCounselor: {
                                branchId: authorizedBranchId,
                            },
                        },
                        {
                            assignedCounselorId: null,
                            academicBackground: {
                                path: ["branchId"],
                                equals: authorizedBranchId,
                            },
                        },
                    ],
                },
            },
        };
    }

    throw AppError.forbidden("You are not authorized to view visa cases.", "FORBIDDEN");
};

// ─── LIST / FILTER ────────────────────────────────────────────────────────────
const listVisaCases = async (query = {}, currentUser = null) => {
    const { status, applicationId, studentId, country, page, limit } = query;
    const baseApplicationFilter = studentId ? { studentId } : undefined;
    const scopeWhere = buildVisaScopeWhere(currentUser, baseApplicationFilter);
    const where = { ...scopeWhere };

    if (status) where.status = status;
    if (applicationId) where.applicationId = applicationId;

    const normalizedCountry =
        typeof country === "string" && country.trim() && !isPlaceholderCountry(country)
            ? country.trim()
            : null;

    if (normalizedCountry) {
        where.AND = where.AND || [];
        where.AND.push({
            OR: [
                { country: { equals: normalizedCountry, mode: "insensitive" } },
                { embassy: { contains: normalizedCountry, mode: "insensitive" } },
                { application: { university: { country: { name: { equals: normalizedCountry, mode: "insensitive" } } } } },
            ],
        });
    }

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const pageSize = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const skip = (pageNum - 1) * pageSize;

    const [visaCases, total] = await Promise.all([
        prisma.visaCase.findMany({
            where,
            include: includeRelations,
            orderBy: { createdAt: "desc" },
            skip,
            take: pageSize,
        }),
        prisma.visaCase.count({ where }),
    ]);

    // Batch-load compliance documents for all listed students in a single query (zero N+1)
    const studentIds = Array.from(
        new Set(visaCases.map((vc) => vc.application?.student?.id).filter(Boolean))
    );
    const docsByStudent = new Map();
    if (studentIds.length > 0 && prisma.document && typeof prisma.document.findMany === "function") {
        const complianceDocs = await prisma.document.findMany({
            where: {
                studentId: { in: studentIds },
                type: { in: COMPLIANCE_DOC_TYPES },
            },
            select: {
                id: true,
                studentId: true,
                type: true,
                status: true,
                expiryDate: true,
                documentNumber: true,
            },
            orderBy: { updatedAt: "desc" },
        }).catch(() => []);
        for (const d of complianceDocs) {
            if (!docsByStudent.has(d.studentId)) docsByStudent.set(d.studentId, []);
            docsByStudent.get(d.studentId).push(d);
        }
    }

    return {
        visaCases: visaCases.map((vc) => {
            const sid = vc.application?.student?.id;
            const gate = sid ? buildComplianceGateFromDocs(docsByStudent.get(sid) || []) : undefined;
            return formatVisaCase(vc, gate);
        }),
        pagination: { page: pageNum, limit: pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
};

// ─── UPDATE ───────────────────────────────────────────────────────────────────
const updateVisaCase = async (id, data, currentUser = null) => {
    const existing = await prisma.visaCase.findUnique({
        where: { id },
        include: includeRelations,
    });
    if (!existing) throw AppError.notFound("Visa case not found.", "VISA_CASE_NOT_FOUND");

    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }
    assertVisaCaseAuthorization(existing, currentUser, "update");

    const update = {};
    if (data.visaType !== undefined) update.visaType = data.visaType?.trim() || null;
    if (data.embassy !== undefined) update.embassy = data.embassy?.trim() || null;
    if (data.country !== undefined) update.country = isPlaceholderCountry(data.country) ? null : data.country.trim();
    if (data.notes !== undefined) update.notes = data.notes?.trim() || null;
    if (data.resubmissionLink !== undefined) update.resubmissionLink = data.resubmissionLink?.trim() || null;

    // Allow editing linked Application placement (university, course, per-student tuition fee) from Visa Processing
    const appUpdate = {};
    let resolvedUniCountry = null;

    if (data.universityId !== undefined && data.universityId !== null && String(data.universityId).trim() !== "") {
        const university = await prisma.university.findUnique({
            where: { id: String(data.universityId).trim() },
            select: { id: true, name: true, country: { select: { id: true, name: true } } },
        });
        if (!university) throw AppError.notFound("University not found.", "UNIVERSITY_NOT_FOUND");
        appUpdate.universityId = university.id;
        resolvedUniCountry = university.country?.name || null;
    }

    if (data.courseId !== undefined && data.courseId !== null && String(data.courseId).trim() !== "") {
        const course = await prisma.course.findUnique({
            where: { id: String(data.courseId).trim() },
            select: { id: true, universityId: true, name: true },
        });
        if (!course) throw AppError.notFound("Course not found.", "COURSE_NOT_FOUND");
        appUpdate.courseId = course.id;
        if (!appUpdate.universityId && course.universityId && course.universityId !== existing.application?.universityId) {
            const courseUni = await prisma.university.findUnique({
                where: { id: course.universityId },
                select: { id: true, country: { select: { id: true, name: true } } },
            });
            if (courseUni) {
                appUpdate.universityId = courseUni.id;
                resolvedUniCountry = courseUni.country?.name || null;
            }
        }
    }

    if (data.tuitionFee !== undefined) {
        if (data.tuitionFee === null || data.tuitionFee === "") {
            appUpdate.tuitionFee = null;
        } else {
            const parsedFee = Number(data.tuitionFee);
            if (!Number.isFinite(parsedFee) || parsedFee < 0) {
                throw AppError.badRequest("tuitionFee must be a non-negative number.", "VALIDATION_ERROR");
            }
            appUpdate.tuitionFee = parsedFee;
        }
    }

    if (Object.keys(appUpdate).length > 0) {
        const appId = existing.applicationId || existing.application?.id;
        if (!appId) {
            throw AppError.badRequest("No linked application found for this visa case.", "MISSING_APPLICATION");
        }
        await prisma.application.update({
            where: { id: appId },
            data: appUpdate,
        });

        // Keep VisaCase country in sync when university changes (unless country explicitly provided)
        if (resolvedUniCountry && data.country === undefined) {
            update.country = resolvedUniCountry;
        }

        // Best-effort audit logs on the Application record
        const actorId = currentUser.userId || currentUser.id;
        const safeAuditCreate = async (payload) => {
            if (!prisma.auditLog || typeof prisma.auditLog.create !== "function") return null;
            return Promise.resolve(prisma.auditLog.create({ data: payload })).catch(() => {});
        };
        if (appUpdate.universityId && appUpdate.universityId !== existing.application?.universityId) {
            await safeAuditCreate({
                actorId,
                entity: "Application",
                entityId: appId,
                field: "universityId",
                oldValue: existing.application?.universityId || null,
                newValue: appUpdate.universityId,
            });
        }
        if (appUpdate.courseId && appUpdate.courseId !== existing.application?.courseId) {
            await safeAuditCreate({
                actorId,
                entity: "Application",
                entityId: appId,
                field: "courseId",
                oldValue: existing.application?.courseId || null,
                newValue: appUpdate.courseId,
            });
        }
        if (Object.prototype.hasOwnProperty.call(appUpdate, "tuitionFee") && appUpdate.tuitionFee !== existing.application?.tuitionFee) {
            await safeAuditCreate({
                actorId,
                entity: "Application",
                entityId: appId,
                field: "tuitionFee",
                oldValue: existing.application?.tuitionFee != null ? String(existing.application.tuitionFee) : null,
                newValue: appUpdate.tuitionFee != null ? String(appUpdate.tuitionFee) : null,
            });
        }
    }

    const updated = await prisma.visaCase.update({ where: { id }, data: update, include: includeRelations });
    return formatVisaCase(updated);
};

// ─── UPDATE MANUAL CHECKLIST (only allowed in PREPARING / RESUBMITTING) ──────
const updateVisaChecklist = async (id, checklistInput, currentUser = null) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }
    const existing = await prisma.visaCase.findUnique({
        where: { id },
        include: includeRelations,
    });
    if (!existing) throw AppError.notFound("Visa case not found.", "VISA_CASE_NOT_FOUND");

    assertVisaCaseAuthorization(existing, currentUser, "update checklist of");

    if (existing.status !== "PREPARING" && existing.status !== "RESUBMITTING") {
        throw AppError.badRequest(
            "Checklist items can only be updated while the visa case is In Progress.",
            "CHECKLIST_LOCKED"
        );
    }

    if (!Array.isArray(checklistInput)) {
        throw AppError.badRequest("checklist must be an array.", "VALIDATION_ERROR");
    }

    const prevMap = new Map(normalizeVisaChecklist(existing.checklist).map((item) => [item.step, item]));
    const incomingMap = new Map();
    for (const raw of checklistInput) {
        if (!raw || typeof raw !== "object" || typeof raw.step !== "string") continue;
        incomingMap.set(raw.step, raw);
    }

    const nowIso = new Date().toISOString();
    const nextChecklist = DEFAULT_VISA_CHECKLIST_STEPS.map(({ step, label }) => {
        const prev = prevMap.get(step);
        const inc = incomingMap.get(step);
        if (!inc) return prev;
        const na = Boolean(inc.na);
        const completed = na ? false : Boolean(inc.completed);
        const completedAt =
            completed || na
                ? (prev?.completedAt || nowIso)
                : null;
        return { step, label, completed, na, completedAt };
    });

    const updated = await prisma.visaCase.update({
        where: { id },
        data: { checklist: nextChecklist },
        include: includeRelations,
    });
    return formatVisaCase(updated);
};

// ─── CHANGE STATUS ────────────────────────────────────────────────────────────
const changeStatus = async (
    id,
    { status, refusalReason, overrideComplianceGate, overrideReason },
    currentUser = null
) => {
    const existing = await prisma.visaCase.findUnique({
        where: { id },
        include: includeRelations,
    });
    if (!existing) throw AppError.notFound("Visa case not found.", "VISA_CASE_NOT_FOUND");

    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }
    assertVisaCaseAuthorization(existing, currentUser, "change status of");

    const allowed = ALLOWED_TRANSITIONS[existing.status] || [];
    if (!allowed.includes(status))
        throw AppError.badRequest(
            `Cannot move from ${existing.status} to ${status}. Allowed: ${allowed.join(", ") || "none (terminal)"}`,
            "INVALID_STATUS_TRANSITION"
        );

    let complianceOverrideAudit = null;

    // 100% manual checklist gate + Mandatory NOC & Passport compliance gate before submitting
    if (status === "SUBMITTED" && (existing.status === "PREPARING" || existing.status === "RESUBMITTING")) {
        const normalized = normalizeVisaChecklist(existing.checklist);
        const hasPersisted = Array.isArray(existing.checklist) && existing.checklist.length > 0;
        const allDone = hasPersisted && normalized.every((item) => item.completed === true || item.na === true);
        if (!allDone) {
            throw AppError.badRequest(
                "Complete all checklist items (or mark country-specific items as N/A) before marking as Submitted.",
                "INCOMPLETE_CHECKLIST"
            );
        }

        const studentId = existing.application?.student?.id;
        if (studentId) {
            const gate = await evaluateVisaComplianceGate(studentId);
            if (!gate.canSubmit) {
                if (overrideComplianceGate === true) {
                    if (currentUser.role !== "SUPER_ADMIN") {
                        throw AppError.forbidden(
                            "Only a Super Admin can override the NOC & Passport compliance gate.",
                            "COMPLIANCE_OVERRIDE_FORBIDDEN"
                        );
                    }
                    const trimmedReason = String(overrideReason || "").trim();
                    if (!trimmedReason) {
                        throw AppError.badRequest(
                            "An override reason is mandatory when bypassing the NOC & Passport compliance gate.",
                            "MISSING_OVERRIDE_REASON"
                        );
                    }
                    complianceOverrideAudit = {
                        blockers: gate.blockers.join("; "),
                        reason: trimmedReason,
                    };
                } else {
                    const err = AppError.badRequest(
                        `Cannot submit visa application until NOC and Passport are verified and valid: ${gate.blockers.join(" ")}`,
                        "COMPLIANCE_GATE_BLOCKED"
                    );
                    err.details = gate;
                    throw err;
                }
            }
        }
    }

    const update = { status };

    // Auto-set timestamps
    if (status === "SUBMITTED" && !existing.submittedAt) update.submittedAt = new Date();
    if (status === "APPROVED" || status === "REFUSED") update.decisionAt = new Date();
    if (status === "REFUSED" && refusalReason) update.refusalReason = refusalReason.trim();
    // Clear refusal on resubmit
    if (status === "RESUBMITTING") {
        update.refusalReason = null;
        update.decisionAt = null;
    }

    const updated = await prisma.visaCase.update({ where: { id }, data: update, include: includeRelations });

    const actorId = currentUser.userId || currentUser.id;

    // ── AUDIT LOG: Visa Case Status & Refusal Reason ──────────────────────────
    await prisma.auditLog.create({
        data: {
            actorId,
            entity: "VisaCase",
            entityId: id,
            field: "status",
            oldValue: existing.status,
            newValue: status,
        },
    }).catch(() => {});

    if (status === "REFUSED" && refusalReason) {
        await prisma.auditLog.create({
            data: {
                actorId,
                entity: "VisaCase",
                entityId: id,
                field: "refusalReason",
                oldValue: null,
                newValue: refusalReason.trim(),
            },
        }).catch(() => {});
    }

    if (complianceOverrideAudit) {
        await prisma.auditLog.create({
            data: {
                actorId,
                entity: "VisaCase",
                entityId: id,
                field: "complianceGateOverride",
                oldValue: complianceOverrideAudit.blockers,
                newValue: complianceOverrideAudit.reason,
            },
        }).catch(() => {});
    }

    // ── AUTOMATED VISA APPROVAL EVENT HOOKS ──────────────────────────────────
    // When a visa is approved:
    // 1. Advance student to VISA_APPROVED stage and initialize departure tracking
    // 2. Automatically evaluate and generate Counselor & Referral Agent commissions
    if (status === "APPROVED") {
        const student = updated.application?.student;
        if (student?.id) {
            try {
                const currentBg = (student.academicBackground && typeof student.academicBackground === "object")
                    ? { ...student.academicBackground }
                    : {};
                const existingDeparture = currentBg.departureDetails || {};
                currentBg.departureDetails = {
                    status: existingDeparture.status || "VISA_GRANTED",
                    expectedDepartureDate: existingDeparture.expectedDepartureDate || null,
                    actualDepartureDate: existingDeparture.actualDepartureDate || null,
                    updatedAt: new Date().toISOString(),
                };

                await prisma.student.update({
                    where: { id: student.id },
                    data: {
                        currentStage: "VISA_APPROVED",
                        academicBackground: currentBg,
                    },
                });

                // Automated Commission Generation
                const { evaluateVisaApprovalCommissions } = require("./commission.service");
                if (typeof evaluateVisaApprovalCommissions === "function") {
                    await evaluateVisaApprovalCommissions(student.id, updated.id);
                }
            } catch (autoErr) {
                console.error(`[Visa Service] Post-approval automation error for student ${student.id}:`, autoErr);
            }
        }
    }

    // Email the student whenever their visa case status changes
    const student = updated.application?.student;
    if (student?.email) {
        const recipientName = [student.firstName, student.lastName].filter(Boolean).join(" ");
        sendNotificationEmail({
            to: student.email,
            subject: "Visa Status Update — DreamSky Education Consultancy",
            body: `${recipientName ? `Hi ${recipientName},\n\n` : ""}Your visa case status is now ${status.replace(/_/g, " ").toLowerCase()}.\n\nDreamSky Education Consultancy`,
        }).catch(() => {});
    }

    return formatVisaCase(updated);
};

// ─── DELETE ───────────────────────────────────────────────────────────────────
const deleteVisaCase = async (id, currentUser = null) => {
    if (!currentUser) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }
    const existing = await prisma.visaCase.findUnique({
        where: { id },
        include: includeRelations,
    });
    if (!existing) throw AppError.notFound("Visa case not found.", "VISA_CASE_NOT_FOUND");

    assertVisaCaseAuthorization(existing, currentUser, "delete");

    await prisma.visaCase.delete({ where: { id } });
};

// ─── DASHBOARD STATS ──────────────────────────────────────────────────────────
const getDashboardStats = async (currentUser = null) => {
    const scopeWhere = buildVisaScopeWhere(currentUser);
    const statuses = ["NOT_APPLIED", "PREPARING", "SUBMITTED", "APPROVED", "REFUSED", "RESUBMITTING"];

    const counts = await Promise.all(
        statuses.map((s) => prisma.visaCase.count({ where: { ...scopeWhere, status: s } }))
    );

    const result = {};
    statuses.forEach((s, i) => {
        const key = s.toLowerCase().replace(/_([a-z])/g, (_, c) => c.toUpperCase());
        result[key] = counts[i];
    });
    return result;
};

// ─── VISA GRANTED & SUCCESS STUDENTS ──────────────────────────────────────────

/**
 * List all Visa Granted / Success Students with role-based scoping and filters.
 */
const listVisaGrantedStudents = async (query = {}, currentUser = null) => {
    if (!currentUser) throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");

    const actorRole = currentUser.role;
    const actorId = currentUser.userId || currentUser.id;
    const { counselorId, referralAgentId, country, university, departureStatus, search } = query;

    const where = {
        isActive: true,
        OR: [
            { currentStage: { in: ["VISA_APPROVED", "DEPARTED"] } },
            { applications: { some: { visaCase: { status: "APPROVED" } } } },
        ],
    };

    // Role-based scoping
    if (actorRole === "COUNSELOR") {
        where.assignedCounselorId = actorId;
    } else if (actorRole === "REFERRAL_AGENT") {
        where.referredByAgent = { userId: actorId };
    } else if (actorRole === "BRANCH_ADMIN") {
        if (!isValidBranchId(currentUser.branchId)) {
            throw AppError.forbidden("Branch Admin lacks assigned branch context.", "NO_BRANCH_CONTEXT");
        }
        where.OR = [
            { assignedCounselor: { branchId: currentUser.branchId.trim() } },
            { assignedCounselorId: null, academicBackground: { path: ["branchId"], equals: currentUser.branchId.trim() } },
        ];
    } else if (actorRole === "FRONT_DESK" || actorRole === "SUPER_ADMIN") {
        if (counselorId && counselorId !== "all") {
            where.assignedCounselorId = counselorId.trim();
        }
        if (referralAgentId && referralAgentId !== "all") {
            where.referredByAgentId = referralAgentId.trim();
        }
    } else {
        throw AppError.forbidden("You do not have permission to view Visa Granted students.", "FORBIDDEN");
    }

    if (search && search.trim()) {
        const q = search.trim();
        where.AND = where.AND || [];
        where.AND.push({
            OR: [
                { firstName: { contains: q, mode: "insensitive" } },
                { lastName: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
                { phone: { contains: q, mode: "insensitive" } },
                { id: { contains: q, mode: "insensitive" } },
            ],
        });
    }

    const students = await prisma.student.findMany({
        where,
        include: {
            assignedCounselor: {
                select: { id: true, firstName: true, lastName: true, email: true },
            },
            referredByAgent: {
                include: {
                    user: { select: { id: true, firstName: true, lastName: true, email: true } },
                },
            },
            applications: {
                where: { status: { notIn: ["WITHDRAWN", "REJECTED"] } },
                include: {
                    university: { select: { id: true, name: true, country: { select: { id: true, name: true, code: true } } } },
                    course: { select: { id: true, name: true } },
                    visaCase: {
                        select: {
                            id: true,
                            status: true,
                            visaType: true,
                            embassy: true,
                            submittedAt: true,
                            decisionAt: true,
                            updatedAt: true,
                        },
                    },
                },
                take: 1,
                orderBy: { updatedAt: "desc" },
            },
            commissions: {
                select: {
                    id: true,
                    amount: true,
                    currency: true,
                    status: true,
                    paidAt: true,
                    recipientId: true,
                    recipient: { select: { id: true, firstName: true, lastName: true, role: true } },
                },
            },
        },
        orderBy: { updatedAt: "desc" },
    });

    let formatted = students.map((s) => {
        const app = s.applications[0];
        const vc = app?.visaCase;
        const bg = s.academicBackground && typeof s.academicBackground === "object" ? s.academicBackground : {};
        const departure = bg.departureDetails || {};

        const counselorCommission = s.commissions.find((c) => c.recipientId === s.assignedCounselorId);
        const agentCommission = s.referredByAgent?.userId
            ? s.commissions.find((c) => c.recipientId === s.referredByAgent.userId)
            : null;

        const depStatus = departure.status || (s.currentStage === "DEPARTED" ? "DEPARTED" : "VISA_GRANTED");

        return {
            id: s.id,
            studentId: s.id,
            studentCode: s.id.length > 8 ? `EP-${s.id.slice(-6).toUpperCase()}` : s.id,
            firstName: s.firstName,
            lastName: s.lastName,
            studentName: `${s.firstName} ${s.lastName}`.trim(),
            email: s.email,
            phone: s.phone,
            photoUrl: bg.profilePhoto || null,
            assignedCounselorId: s.assignedCounselorId,
            assignedCounselorName: s.assignedCounselor
                ? `${s.assignedCounselor.firstName} ${s.assignedCounselor.lastName}`.trim()
                : "Unassigned",
            referredByAgentId: s.referredByAgentId,
            referralAgentName: s.referredByAgent?.user
                ? `${s.referredByAgent.user.firstName} ${s.referredByAgent.user.lastName}`.trim()
                : null,
            referralCode: s.referredByAgent?.referralCode || null,
            countryName: app?.university?.country?.name || app?.university?.countryName || "General",
            countryFlag: app?.university?.country?.code || "🎓",
            universityName: app?.university?.name || "University",
            courseName: app?.course?.name || "Course",
            intake: app?.intake || "Upcoming",
            visaGrantDate: vc?.decisionAt || vc?.updatedAt || s.updatedAt,
            visaApplicationDate: vc?.submittedAt || null,
            visaCaseId: vc?.id || null,
            departureStatus: depStatus,
            departureDetails: {
                status: depStatus,
                expectedDepartureDate: departure.expectedDepartureDate || null,
                actualDepartureDate: departure.actualDepartureDate || null,
                destinationAirport: departure.destinationAirport || null,
                flightNumber: departure.flightNumber || null,
                notes: departure.notes || null,
                updatedAt: departure.updatedAt || null,
                updatedByName: departure.updatedByName || null,
            },
            counselorCommission: counselorCommission
                ? {
                      id: counselorCommission.id,
                      amount: counselorCommission.amount,
                      currency: counselorCommission.currency,
                      status: counselorCommission.status,
                      paidAt: counselorCommission.paidAt,
                  }
                : null,
            agentCommission: agentCommission
                ? {
                      id: agentCommission.id,
                      amount: agentCommission.amount,
                      currency: agentCommission.currency,
                      status: agentCommission.status,
                      paidAt: agentCommission.paidAt,
                  }
                : null,
        };
    });

    if (country && country !== "all") {
        formatted = formatted.filter((item) => item.countryName.toLowerCase() === country.toLowerCase());
    }
    if (university && university !== "all") {
        formatted = formatted.filter((item) => item.universityName.toLowerCase().includes(university.toLowerCase()));
    }
    if (departureStatus && departureStatus !== "all") {
        formatted = formatted.filter((item) => item.departureStatus.toUpperCase() === departureStatus.toUpperCase());
    }

    return formatted;
};

/**
 * Get aggregate analytics for Visa Granted students
 */
const getVisaGrantedAnalytics = async (currentUser) => {
    const list = await listVisaGrantedStudents({}, currentUser);

    const totalApproved = list.length;
    const preparingDeparture = list.filter((s) => s.departureStatus === "PREPARING" || s.departureStatus === "PREPARING_DEPARTURE").length;
    const ticketBooked = list.filter((s) => s.departureStatus === "TICKET_BOOKED").length;
    const departed = list.filter((s) => s.departureStatus === "DEPARTED").length;
    const visaGrantedOnly = list.filter((s) => s.departureStatus === "VISA_APPROVED" || s.departureStatus === "VISA_GRANTED").length;

    // Counselor Breakdown
    const counselorMap = new Map();
    for (const s of list) {
        const id = s.assignedCounselorId || "unassigned";
        const name = s.assignedCounselorName || "Unassigned";
        const existing = counselorMap.get(id) || { id, name, approvedCount: 0, departedCount: 0 };
        existing.approvedCount += 1;
        if (s.departureStatus === "DEPARTED") existing.departedCount += 1;
        counselorMap.set(id, existing);
    }

    // Referral Agent Breakdown
    const agentMap = new Map();
    for (const s of list) {
        if (!s.referredByAgentId) continue;
        const id = s.referredByAgentId;
        const name = s.referralAgentName || "Referral Agent";
        const existing = agentMap.get(id) || { id, name, approvedCount: 0, departedCount: 0 };
        existing.approvedCount += 1;
        if (s.departureStatus === "DEPARTED") existing.departedCount += 1;
        agentMap.set(id, existing);
    }

    // Country Breakdown
    const countryMap = new Map();
    for (const s of list) {
        const c = s.countryName || "General";
        countryMap.set(c, (countryMap.get(c) || 0) + 1);
    }

    return {
        summary: {
            totalApproved,
            visaGrantedOnly,
            preparingDeparture,
            ticketBooked,
            departed,
            departureRate: totalApproved > 0 ? Math.round((departed / totalApproved) * 100) : 0,
        },
        counselors: Array.from(counselorMap.values()).sort((a, b) => b.approvedCount - a.approvedCount),
        referralAgents: Array.from(agentMap.values()).sort((a, b) => b.approvedCount - a.approvedCount),
        countries: Array.from(countryMap.entries()).map(([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count),
    };
};

/**
 * Update departure details for a student.
 * Counselors are explicitly permitted to update their own assigned students.
 */
const updateStudentDepartureStatus = async (studentId, payload, currentUser) => {
    if (!currentUser) throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");

    const student = await prisma.student.findUnique({
        where: { id: studentId },
        select: {
            id: true,
            assignedCounselorId: true,
            academicBackground: true,
            currentStage: true,
        },
    });
    if (!student) throw AppError.notFound("Student not found.", "STUDENT_NOT_FOUND");

    const actorRole = currentUser.role;
    const actorId = currentUser.userId || currentUser.id;

    // Check permissions:
    // SUPER_ADMIN, FRONT_DESK, BRANCH_ADMIN: authorized
    // COUNSELOR: authorized ONLY for their own assigned students!
    if (actorRole === "COUNSELOR") {
        if (!student.assignedCounselorId || student.assignedCounselorId !== actorId) {
            throw AppError.forbidden("Counselors can only update departure status for their own assigned students.", "FORBIDDEN");
        }
    } else if (!["SUPER_ADMIN", "BRANCH_ADMIN", "FRONT_DESK"].includes(actorRole)) {
        throw AppError.forbidden("You do not have permission to update departure status.", "FORBIDDEN");
    }

    const { status, expectedDepartureDate, actualDepartureDate, destinationAirport, flightNumber, notes } = payload || {};

    const validDepartureStatuses = ["VISA_APPROVED", "VISA_GRANTED", "PREPARING", "PREPARING_DEPARTURE", "TICKET_BOOKED", "DEPARTURE_DELAYED", "DELAYED", "DEPARTED"];
    if (status && !validDepartureStatuses.includes(status)) {
        throw AppError.badRequest(`Invalid departure status. Must be one of: ${validDepartureStatuses.join(", ")}.`, "VALIDATION_ERROR");
    }

    const bg = student.academicBackground && typeof student.academicBackground === "object" ? { ...student.academicBackground } : {};
    const existing = bg.departureDetails || {};

    const newDepStatus = status || existing.status || "VISA_GRANTED";
    const actorName = `${currentUser.firstName || ""} ${currentUser.lastName || ""}`.trim() || actorRole;

    bg.departureDetails = {
        ...existing,
        status: newDepStatus,
        expectedDepartureDate: expectedDepartureDate !== undefined ? expectedDepartureDate : (existing.expectedDepartureDate || null),
        actualDepartureDate: actualDepartureDate !== undefined ? actualDepartureDate : (existing.actualDepartureDate || null),
        destinationAirport: destinationAirport !== undefined ? (destinationAirport?.trim() || null) : (existing.destinationAirport || null),
        flightNumber: flightNumber !== undefined ? (flightNumber?.trim() || null) : (existing.flightNumber || null),
        notes: notes !== undefined ? (notes?.trim() || null) : (existing.notes || null),
        updatedAt: new Date().toISOString(),
        updatedById: actorId,
        updatedByName: actorName,
    };

    const updateData = { academicBackground: bg };
    if (newDepStatus === "DEPARTED") {
        updateData.currentStage = "DEPARTED";
    }

    const updatedStudent = await prisma.student.update({
        where: { id: studentId },
        data: updateData,
        select: { id: true, currentStage: true, academicBackground: true },
    });

    // ── AUDIT LOG: Departure Milestone & Delay Reason ──────────────────────────
    await prisma.auditLog.create({
        data: {
            actorId,
            entity: "Student",
            entityId: studentId,
            field: "departureStatus",
            oldValue: existing.status || "VISA_GRANTED",
            newValue: newDepStatus,
        },
    }).catch(() => {});

    if ((newDepStatus === "DEPARTURE_DELAYED" || newDepStatus === "DELAYED") && notes) {
        await prisma.auditLog.create({
            data: {
                actorId,
                entity: "Student",
                entityId: studentId,
                field: "departureDelayReason",
                oldValue: null,
                newValue: notes.trim(),
            },
        }).catch(() => {});
    }

    return updatedStudent.academicBackground?.departureDetails;
};

module.exports = {
    createVisaCase,
    getVisaCaseById,
    listVisaCases,
    updateVisaCase,
    updateVisaChecklist,
    changeStatus,
    deleteVisaCase,
    getDashboardStats,
    listVisaGrantedStudents,
    getVisaGrantedAnalytics,
    updateStudentDepartureStatus,
    assertVisaCaseAuthorization,
    buildVisaScopeWhere,
    DEFAULT_VISA_CHECKLIST_STEPS,
    resolveVisaCountry,
    normalizeVisaChecklist,
    computeVisaProgress,
    formatVisaCase,
    evaluateVisaComplianceGate,
    buildComplianceGateFromDocs,
};
