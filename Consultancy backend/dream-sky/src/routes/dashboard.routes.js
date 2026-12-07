const { Router } = require("express");
const { requireAuth } = require("../middlewares/auth.middleware");
const { requireRole } = require("../middlewares/rbac.middleware");
const {
  getSummary,
  getCounselorSummary,
  getAdminMonitoring,
  getStaffDailyWork,
  getStaffPerformance,
  triggerOverdueAlertScan,
  getActionQueue,
  nudgeStaffForTask,
} = require("../controllers/dashboard.controller");

const router = Router();

// All dashboard endpoints require authentication
router.use(requireAuth);

/**
 * GET /dashboard/summary
 * Returns consolidated super-admin dashboard stats (1 request instead of 7).
 * Accessible by: SUPER_ADMIN, BRANCH_ADMIN (branch-scoped), FRONT_DESK
 * Organization-wide KPIs must never be exposed to COUNSELOR, TEACHER,
 * STUDENT or REFERRAL_AGENT.
 */
router.get("/summary", requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "FRONT_DESK"), getSummary);

/**
 * GET /dashboard/counselor-summary?counselorId=<id>
 * Returns stats scoped to a specific counselor.
 * Accessible by: SUPER_ADMIN, BRANCH_ADMIN (own-branch counselors), COUNSELOR (own stats only)
 */
router.get("/counselor-summary", requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR"), getCounselorSummary);

/**
 * GET /dashboard/action-queue
 * Returns today's prioritized action queue for Counselor & Front Desk (and Admins).
 */
router.get("/action-queue", requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "FRONT_DESK", "COUNSELOR"), getActionQueue);

/**
 * GET /dashboard/admin-monitoring
 * Returns comprehensive CRM stage breakdown & overdue task monitoring.
 * Accessible by: SUPER_ADMIN, BRANCH_ADMIN
 */
router.get("/admin-monitoring", requireRole("SUPER_ADMIN", "BRANCH_ADMIN"), getAdminMonitoring);

/**
 * GET /dashboard/staff-daily-work
 * Returns day-by-day activity breakdown across all active staff.
 * Accessible by: SUPER_ADMIN, BRANCH_ADMIN
 */
router.get("/staff-daily-work", requireRole("SUPER_ADMIN", "BRANCH_ADMIN"), getStaffDailyWork);

/**
 * GET /dashboard/staff-performance
 * Returns overall staff performance scores & metrics across roles.
 * Accessible by: SUPER_ADMIN, BRANCH_ADMIN
 */
router.get("/staff-performance", requireRole("SUPER_ADMIN", "BRANCH_ADMIN"), getStaffPerformance);

/**
 * POST /dashboard/staff-monitoring/scan-alerts
 * Triggers an overdue-task alert scan and persists daily-deduped admin notifications.
 * Accessible by: SUPER_ADMIN, BRANCH_ADMIN
 */
router.post("/staff-monitoring/scan-alerts", requireRole("SUPER_ADMIN", "BRANCH_ADMIN"), triggerOverdueAlertScan);

/**
 * POST /dashboard/staff-monitoring/nudge
 * Sends an urgent reminder notification from Admin to responsible staff.
 * Accessible by: SUPER_ADMIN, BRANCH_ADMIN
 */
router.post("/staff-monitoring/nudge", requireRole("SUPER_ADMIN", "BRANCH_ADMIN"), nudgeStaffForTask);

module.exports = router;
