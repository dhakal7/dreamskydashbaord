const { Router } = require("express");
const router = Router();
const partnerController = require("../controllers/partner-consultancy.controller");
const { requireAuth } = require("../middlewares/auth.middleware");
const { requireRole } = require("../middlewares/rbac.middleware");

router.use(requireAuth);

router.get(
    "/",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"),
    partnerController.getAllPartnerConsultancies
);
router.post(
    "/",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"),
    partnerController.createOrFindPartnerConsultancy
);

module.exports = router;
