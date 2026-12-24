const { Router } = require("express");
const recommendationController = require("../controllers/recommendation.controller");
const { requireAuth } = require("../middlewares/auth.middleware");
const { requireRole } = require("../middlewares/rbac.middleware");

const router = Router();

router.use(requireAuth);

// POST: SUPER_ADMIN or COUNSELOR only (counselor triggers "Get Recommendations" for an assigned student)
// GET reads: assertRecommendationAccess() enforces SUPER_ADMIN global, STUDENT own-only,
// COUNSELOR assigned-only, and BRANCH_ADMIN/FRONT_DESK branch-scoped access (others 403).
router.post(
  "/",
  requireRole("SUPER_ADMIN", "COUNSELOR"),
  recommendationController.generateRecommendations
);

router.get("/:recordId/latest", recommendationController.getLatestRecommendation);
router.get("/:recordId/history", recommendationController.getRecommendationHistory);

module.exports = router;
