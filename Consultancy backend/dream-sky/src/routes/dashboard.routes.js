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
  getStaffReminders,
  updateStaffReminderConfig,
  sendStaffRemindersNow,
  getSiteConfig,
  updateSiteConfig,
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

/**
 * GET /dashboard/staff-monitoring/reminders
 * Returns automatic reminder configuration, email health, and recent delivery logs.
 * Accessible by: SUPER_ADMIN, BRANCH_ADMIN
 */
router.get("/staff-monitoring/reminders", requireRole("SUPER_ADMIN", "BRANCH_ADMIN"), getStaffReminders);

/**
 * PATCH /dashboard/staff-monitoring/reminders/config
 * Updates automatic reminder schedule settings (ON/OFF, slots, working days, target roles).
 * Accessible by: SUPER_ADMIN only
 */
router.patch("/staff-monitoring/reminders/config", requireRole("SUPER_ADMIN"), updateStaffReminderConfig);

/**
 * POST /dashboard/staff-monitoring/reminders/send-now
 * Immediately triggers Option A staff reminders for idle staff with pending work.
 * Accessible by: SUPER_ADMIN, BRANCH_ADMIN
 */
router.post("/staff-monitoring/reminders/send-now", requireRole("SUPER_ADMIN", "BRANCH_ADMIN"), sendStaffRemindersNow);

/**
 * GET /dashboard/site-config
 * Returns full public landing page visibility setting & audit metadata.
 * Accessible by: SUPER_ADMIN only
 */
router.get("/site-config", requireRole("SUPER_ADMIN"), getSiteConfig);

/**
 * PATCH /dashboard/site-config
 * Toggles public landing page visibility ON/OFF.
 * Accessible by: SUPER_ADMIN only
 */
router.patch("/site-config", requireRole("SUPER_ADMIN"), updateSiteConfig);

module.exports = router;
