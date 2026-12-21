const { Router } = require("express");
const multer = require("multer");
const pettyCashController = require("../controllers/petty-cash.controller");
const { requireAuth } = require("../middlewares/auth.middleware");
const { requireRole } = require("../middlewares/rbac.middleware");
const { PETTY_CASH_ALLOWED_ROLES } = require("../services/petty-cash.service");

const router = Router();
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
});

router.use(requireAuth);
router.use(requireRole(...PETTY_CASH_ALLOWED_ROLES));

router.get("/", pettyCashController.list);
router.get("/import-template", pettyCashController.downloadTemplate);
router.post("/", pettyCashController.create);
router.post("/parse-file", upload.single("file"), pettyCashController.parseFile);
router.post("/bulk-import", pettyCashController.bulkImport);
router.patch("/:id/void", pettyCashController.voidEntry);

module.exports = router;
