const prisma = require("../prisma");
const { sendSuccess } = require("../utils/response.util");
const AppError = require("../utils/apiError");
const staffMonitoringService = require("../services/staff-monitoring.service");
const staffReminderService = require("../services/staff-reminder.service");
const siteConfigService = require("../services/site-config.service");

function isValidBranchId(value) {
    return typeof value === "string" && value.trim().length > 0;
}

const SUMMARY_ALLOWED_ROLES = Object.freeze(["SUPER_ADMIN", "BRANCH_ADMIN", "FRONT_DESK"]);
const COUNSELOR_SUMMARY_ALLOWED_ROLES = Object.freeze(["SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR"]);

/**
 * GET /dashboard/summary
 *
 * Returns all super-admin / branch-admin dashboard stats in a single request.
 * Previously the frontend made 7 parallel requests — this consolidates them
 * server-side so only one HTTP round-trip is needed from the browser.
 *
 * For BRANCH_ADMIN, all counts are strictly scoped to the authenticated user's
 * branch (`req.user.branchId`) via verified Prisma relationships:
 * - Student: `assignedCounselor: { branchId }`
 * - CommunicationLog: `student: { isActive: true, assignedCounselor: { branchId } }`
 * - Application (and Offer Letters): `student: { isActive: true, assignedCounselor: { branchId } }`
 * - VisaCase: `application: { student: { isActive: true, assignedCounselor: { branchId } } }`
 *
 * Response shape:
 * {
 *   totalStudents:  number,   // ENROLLED + all downstream stages
 *   newLeads:       number,   // LEAD or PROSPECT created in last 30 days
 *   pendingFollowUps: number, // follow-ups with nextFollowUpAt today (NPT)
 *   applications:   number,   // active Application records
 *   offerLetters:   number,   // active Application records with >= 1 Offer
 *   visaCases:      number,   // active VisaCase records (non-terminal)
 *   enrolledOnly:   number,   // ENROLLED only
 *   totalLeads:     number,   // all LEAD + PROSPECT
 * }
 */
const getSummary = async (req, res, next) => {
    try {
        const currentUser = req.user;
        if (!currentUser) {
            throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
        }
        // Defense in depth (route also enforces requireRole): organization-wide KPIs
        // are restricted to administrators and front desk staff.
        if (!SUMMARY_ALLOWED_ROLES.includes(currentUser.role)) {
            throw AppError.forbidden("You are not authorized to view the organization dashboard summary.", "INSUFFICIENT_ROLE");
        }

        let studentBranchFilter = {};
        let relatedStudentFilter = {};
        let visaApplicationFilter = {};

        if (currentUser.role === "BRANCH_ADMIN") {
            if (!isValidBranchId(currentUser.branchId)) {
                throw AppError.forbidden("Branch Admin lacks assigned branch context.", "NO_BRANCH_CONTEXT");
            }
            const authorizedBranchId = currentUser.branchId.trim();
            const ownershipOr = [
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
            ];
            studentBranchFilter = {
                OR: ownershipOr,
            };
            relatedStudentFilter = {
                student: {
                    isActive: true,
                    OR: ownershipOr,
                },
            };
            visaApplicationFilter = {
                application: {
                    student: {
                        isActive: true,
                        OR: ownershipOr,
                    },
                },
            };
        }

        const now = new Date();
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

        // Calculate Nepal Standard Time (UTC+05:45) calendar-day boundaries for Today's Follow-ups
        const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;
        const nptNow = new Date(now.getTime() + NPT_OFFSET_MS);
        const startOfTodayNPT = new Date(
            Date.UTC(nptNow.getUTCFullYear(), nptNow.getUTCMonth(), nptNow.getUTCDate()) - NPT_OFFSET_MS
        );
        const startOfTomorrowNPT = new Date(
            Date.UTC(nptNow.getUTCFullYear(), nptNow.getUTCMonth(), nptNow.getUTCDate() + 1) - NPT_OFFSET_MS
        );

        // Run all counts in parallel server-side — single DB connection burst
        const [
            totalStudents,
            totalLeads,
            newLeads,
            pendingFollowUps,
            applications,
            offerLetters,
            visaCases,
            enrolledOnly,
        ] = await Promise.all([
            // Total students in Student Section (ENROLLED + processing stages, excluding leads: 90)
            prisma.student.count({
                where: {
                    isActive: true,
                    currentStage: {
                        notIn: ["LEAD", "PROSPECT"],
                    },
                    ...studentBranchFilter,
                },
            }),

            // Total active pipeline leads & prospects (241)
            prisma.student.count({
                where: {
                    isActive: true,
                    currentStage: { in: ["LEAD", "PROSPECT"] },
                    ...studentBranchFilter,
                },
            }),

            // Active stage LEAD only (67)
            prisma.student.count({
                where: {
                    isActive: true,
                    currentStage: "LEAD",
                    ...studentBranchFilter,
                },
            }),

            // Today's follow-ups: startOfTodayNPT <= nextFollowUpAt < startOfTomorrowNPT
            prisma.communicationLog.count({
                where: {
                    nextFollowUpAt: {
                        gte: startOfTodayNPT,
                        lt: startOfTomorrowNPT,
                    },
                    ...relatedStudentFilter,
                },
            }),

            // Active applications — count directly from the Application table
            // (same data source as the Applications page, so numbers always match)
            prisma.application.count({
                where: {
                    status: { notIn: ["WITHDRAWN", "REJECTED"] },
                    ...relatedStudentFilter,
                },
            }),

            // Offer letters — distinct active applications with at least one qualifying Offer
            prisma.application.count({
                where: {
                    status: { notIn: ["WITHDRAWN", "REJECTED"] },
                    offers: { some: {} },
                    ...relatedStudentFilter,
                },
            }),

            // Visa processing — all active visa cases (any non-terminal status)
            // Default initial state is NOT_APPLIED, then PREPARING → SUBMITTED → APPROVED/REFUSED
            prisma.visaCase.count({
                where: {
                    status: { notIn: ["APPROVED", "REFUSED"] },
                    ...visaApplicationFilter,
                },
            }),

            // Enrolled students only (90)
            prisma.student.count({
                where: {
                    isActive: true,
                    currentStage: "ENROLLED",
                    ...studentBranchFilter,
                },
            }),
        ]);

        sendSuccess(res, {
            data: {
                totalStudents,
                totalLeads,
                newLeads,
                pendingFollowUps,
                applications,
                offerLetters,
                visaCases,
                enrolledOnly,
            },
        });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

/**
 * GET /dashboard/counselor-summary?counselorId=...
 *
 * Returns stats for a specific counselor's dashboard.
 */
const getCounselorSummary = async (req, res) => {
    if (!req.user) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }
    // Defense in depth (route also enforces requireRole).
    if (!COUNSELOR_SUMMARY_ALLOWED_ROLES.includes(req.user.role)) {
        throw AppError.forbidden("You are not authorized to view counselor summaries.", "INSUFFICIENT_ROLE");
    }

    const actorId = req.user.userId || req.user.id;
    const rawRequested = req.query.counselorId;
    if (rawRequested !== undefined && (typeof rawRequested !== "string" || !rawRequested.trim())) {
        throw AppError.badRequest("counselorId must be a single non-empty string.", "VALIDATION_ERROR");
    }
    // COUNSELOR is always pinned to their own ID; any counselorId query parameter is ignored.
    const counselorId = req.user.role === "COUNSELOR" ? actorId : (rawRequested ? rawRequested.trim() : actorId);

    // BRANCH_ADMIN may only view counselors belonging to their own branch.
    if (req.user.role === "BRANCH_ADMIN" && counselorId !== actorId) {
        if (!isValidBranchId(req.user.branchId)) {
            throw AppError.forbidden("Branch Admin lacks assigned branch context.", "NO_BRANCH_CONTEXT");
        }
        const target = await prisma.user.findUnique({
            where: { id: counselorId },
            select: { id: true, branchId: true },
        });
        if (!target || target.branchId !== req.user.branchId.trim()) {
            throw AppError.forbidden("You can only view counselors in your own branch.", "CROSS_BRANCH_ACCESS_DENIED");
        }
    }

    const now = new Date();
    const STUDENT_STAGES = [
        "LEAD", "PROSPECT", "ENROLLED", "APPLIED",
        "OFFER_RECEIVED", "VISA_APPLIED", "VISA_APPROVED", "DEPARTED",
    ];

    const [stageCounts, inactiveCount, activeLeads, followUps, commissions] = await Promise.all([
        // Count per stage for this counselor
        Promise.all(
            STUDENT_STAGES.map((stage) =>
                prisma.student.count({
                    where: { assignedCounselorId: counselorId, currentStage: stage, isActive: true },
                }).then((count) => ({ stage, count }))
            )
        ),

        // Inactive/dropped
        prisma.student.count({
            where: { assignedCounselorId: counselorId, isActive: false },
        }),

        // Active leads with academicBackground.leadStage so My Pipeline shows Follow Up / Interested accurately
        prisma.student.findMany({
            where: {
                assignedCounselorId: counselorId,
                currentStage: { in: ["LEAD", "PROSPECT"] },
                isActive: true,
            },
            select: {
                currentStage: true,
                academicBackground: true,
            },
        }),

        // Upcoming follow-ups for this counselor (exclude trashed students & include assigned students)
        prisma.communicationLog.findMany({
            where: {
                student: { isActive: true },
                OR: [
                    { authorId: counselorId },
                    { student: { assignedCounselorId: counselorId, isActive: true } },
                ],
                nextFollowUpAt: { gt: now },
            },
            take: 10,
            orderBy: { nextFollowUpAt: "asc" },
            include: {
                student: { select: { id: true, firstName: true, lastName: true } },
            },
        }),

        // Commissions
        prisma.commission.findMany({
            where: { recipientId: counselorId },
            select: { amount: true, status: true },
        }),
    ]);

    const LEAD_STAGE_NORMALIZE = {
        NEW: "new",
        FOLLOW_UP: "follow_up",
        FRONT_DESK_FOLLOW_UP: "follow_up",
        COUNSELOR_FOLLOW_UP: "follow_up",
        ASSIGNED: "assigned",
        COUNSELING: "counseling",
        INTERESTED: "interested",
        NOT_CONTRACTED: "not_contracted",
        LOST: "not_contracted",
    };

    const leadStageCountsMap = new Map();
    for (const lead of activeLeads || []) {
        const acad = lead && typeof lead.academicBackground === "object" && lead.academicBackground !== null
            ? lead.academicBackground
            : {};
        const rawLeadStage = typeof acad.leadStage === "string" ? acad.leadStage.trim().toUpperCase() : "";
        const normalized =
            LEAD_STAGE_NORMALIZE[rawLeadStage] ||
            (lead.currentStage === "PROSPECT" ? "assigned" : "new");
        leadStageCountsMap.set(normalized, (leadStageCountsMap.get(normalized) ?? 0) + 1);
    }

    const stageMap = Object.fromEntries(stageCounts.map(({ stage, count }) => [stage, count]));
    const activeTotal = STUDENT_STAGES.reduce((sum, s) => sum + (stageMap[s] ?? 0), 0);

    sendSuccess(res, {
        data: {
            stageBreakdown: stageCounts.filter((s) => s.count > 0),
            leadStageBreakdown: Array.from(leadStageCountsMap.entries()).map(([stage, count]) => ({ stage, count })),
            totalStudents: activeTotal + inactiveCount,
            activeStudents: activeTotal,
            upcomingFollowUps: followUps.map((f) => ({
                id: f.id,
                studentId: f.studentId || f.student?.id || null,
                studentName: f.student
                    ? `${f.student.firstName} ${f.student.lastName}`.trim()
                    : "Student",
                reminder: f.content || "Follow-up reminder",
                date: f.nextFollowUpAt,
            })),
            commission: {
                earned: commissions.reduce((s, c) => s + (c.amount ?? 0), 0),
                paid: commissions.filter((c) => c.status === "PAID").reduce((s, c) => s + (c.amount ?? 0), 0),
                pending: commissions.filter((c) => c.status !== "PAID").reduce((s, c) => s + (c.amount ?? 0), 0),
                count: commissions.length,
            },
        },
    });
};

/**
 * GET /dashboard/admin-monitoring
 * Admin Monitoring: Comprehensive stage breakdown across all lead phases and Overdue Task Detection Engine.
 */
const getAdminMonitoring = async (req, res, next) => {
    try {
        const summary = await staffMonitoringService.getAdminMonitoringData(req.user, {
            branchId: req.query?.branchId || null,
        });
        staffMonitoringService.maybeTriggerOverdueAlertSync();
        sendSuccess(res, { data: summary });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

/**
 * GET /dashboard/staff-daily-work
 * Daily work tracker across all active staff for a given Nepal Time calendar date.
 */
const getStaffDailyWork = async (req, res, next) => {
    try {
        const data = await staffMonitoringService.getStaffDailyWork(req.user, req.query || {});
        staffMonitoringService.maybeTriggerOverdueAlertSync();
        sendSuccess(res, { data });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

/**
 * GET /dashboard/staff-performance
 * Whole performance tracker across all active staff roles over a selectable window.
 */
const getStaffPerformance = async (req, res, next) => {
    try {
        const data = await staffMonitoringService.getStaffPerformance(req.user, req.query || {});
        sendSuccess(res, { data });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

/**
 * POST /dashboard/staff-monitoring/scan-alerts
 * Manually trigger an overdue-task alert scan and notify admins (daily deduplicated).
 */
const triggerOverdueAlertScan = async (req, res, next) => {
    try {
        const currentUser = req.user;
        if (!currentUser) throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
        if (currentUser.role !== "SUPER_ADMIN" && currentUser.role !== "BRANCH_ADMIN") {
            throw AppError.forbidden("Only administrators can trigger alert scans.", "FORBIDDEN");
        }
        const branchId =
            currentUser.role === "BRANCH_ADMIN"
                ? currentUser.branchId
                : req.body?.branchId || null;

        const data = await staffMonitoringService.syncOverdueAlertsToAdmins({
            force: true,
            branchId,
        });
        sendSuccess(res, {
            message:
                data.alertsCreated > 0
                    ? `Sent ${data.alertsCreated} overdue task alert(s) to admin notifications.`
                    : "Scan complete — all overdue tasks have already been alerted today.",
            data,
        });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

const getActionQueue = async (req, res, next) => {
    try {
        const data = await staffMonitoringService.getMyActionQueue(req.user, {
            counselorId: req.query?.counselorId || null,
        });
        sendSuccess(res, { data });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

const nudgeStaffForTask = async (req, res, next) => {
    try {
        const data = await staffMonitoringService.nudgeStaffMember(req.user, req.body || {});
        sendSuccess(res, {
            message: `Reminder sent to ${data.recipients.map((r) => r.name).join(", ")}.`,
            data,
        });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

const getStaffReminders = async (req, res, next) => {
    try {
        const data = await staffReminderService.getStaffReminderOverview(req.user, {
            branchId: req.query?.branchId || null,
        });
        sendSuccess(res, { data });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

const updateStaffReminderConfig = async (req, res, next) => {
    try {
        const data = await staffReminderService.updateReminderConfig(req.user, req.body || {});
        sendSuccess(res, {
            message: `Auto-reminder schedule ${data.enabled ? "enabled" : "paused"}.`,
            data,
        });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

const sendStaffRemindersNow = async (req, res, next) => {
    try {
        const currentUser = req.user;
        if (!currentUser) throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
        if (currentUser.role !== "SUPER_ADMIN" && currentUser.role !== "BRANCH_ADMIN") {
            throw AppError.forbidden("Only administrators can trigger staff reminders.", "FORBIDDEN");
        }
        const branchId =
            currentUser.role === "BRANCH_ADMIN"
                ? currentUser.branchId
                : req.body?.branchId || null;

        const data = await staffReminderService.runScheduledStaffReminders({
            trigger: "MANUAL",
            force: true,
            branchId,
            targetStaffId: req.body?.staffUserId || null,
        });
        sendSuccess(res, {
            message:
                data.remindedCount > 0
                    ? `Processed ${data.remindedCount} reminder(s) (${data.emailsSent} email(s) sent).`
                    : "All targeted staff are either active today or have zero pending work.",
            data,
        });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

const getSiteConfig = async (req, res, next) => {
    try {
        const data = await siteConfigService.getAdminSiteConfig(req.user);
        sendSuccess(res, { data });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

const updateSiteConfig = async (req, res, next) => {
    try {
        const data = await siteConfigService.updatePublicSiteConfig(req.user, req.body || {});
        sendSuccess(res, {
            message: `Public landing page ${data.landingPageEnabled ? "enabled" : "hidden (CRM login only)"}.`,
            data,
        });
    } catch (err) {
        if (typeof next === "function") return next(err);
        throw err;
    }
};

module.exports = {
    getSummary,
    getCounselorSummary,
    getAdminMonitoring,
    getStaffDailyWork,
    getStaffPerformance,
    triggerOverdueAlertScan,
    getActionQueue,
    nudgeStaffForTask,
    getStaffReminders,
    updateStaffReminderConfig,
    sendStaffRemindersNow,
    getSiteConfig,
    updateSiteConfig,
};
