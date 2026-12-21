const { Router } = require("express");
const testBookingController = require("../controllers/test-booking.controller");
const { requireAuth } = require("../middlewares/auth.middleware");
const { requireRole } = require("../middlewares/rbac.middleware");
const { TEST_BOOKING_ALLOWED_ROLES } = require("../services/test-booking.service");

const router = Router();

router.use(requireAuth);
router.use(requireRole(...TEST_BOOKING_ALLOWED_ROLES));

router.get("/", testBookingController.list);
router.post("/", testBookingController.create);
router.patch("/:id", testBookingController.update);
router.delete("/:id", testBookingController.remove);

module.exports = router;
