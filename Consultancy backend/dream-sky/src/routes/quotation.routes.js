const { Router } = require("express");
const quotationController = require("../controllers/quotation.controller");
const { requireAuth } = require("../middlewares/auth.middleware");
const { requireRole } = require("../middlewares/rbac.middleware");

const router = Router();

router.use(requireAuth);

// View & print: Admin, Counselor, and Front Desk
router.get(
    "/",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"),
    quotationController.list
);
router.get(
    "/:id",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"),
    quotationController.getOne
);

// Create, Edit, Lock/Unlock, Delete: Admin & Counselor only
router.post(
    "/",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR"),
    quotationController.create
);
router.put(
    "/:id",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR"),
    quotationController.update
);
router.post(
    "/:id/lock",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR"),
    quotationController.lock
);
router.post(
    "/:id/unlock",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR"),
    quotationController.unlock
);
router.delete(
    "/:id",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR"),
    quotationController.remove
);

module.exports = router;
