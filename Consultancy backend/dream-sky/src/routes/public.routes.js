const { Router } = require("express");
const rateLimit = require("express-rate-limit");
const publicController = require("../controllers/public.controller");
const { requireAuth } = require("../middlewares/auth.middleware");
const { requireRole } = require("../middlewares/rbac.middleware");

// Dedicated spam protection for public inquiry form once website is enabled
const inquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
  message: {
    success: false,
    code: "RATE_LIMIT_EXCEEDED",
    message: "Too many inquiry submissions from this IP. Please try again in 15 minutes.",
  },
});

// ─── Public router (unauthenticated) ─────────────────────────────────────────
const router = Router();

router.get("/site-config", publicController.getPublicSiteConfig);
router.get("/countries", publicController.listPublicCountries);
router.get("/universities", publicController.listPublicUniversities);
router.get("/universities/:universityId", publicController.getPublicUniversity);
router.get("/courses", publicController.listPublicCourses);
router.post("/inquiry", inquiryLimiter, publicController.submitPublicInquiry);

// ─── Inquiry management router (authenticated staff) ──────────────────────────
const inquiryRouter = Router();

inquiryRouter.use(requireAuth);
inquiryRouter.get(
  "/",
  requireRole("SUPER_ADMIN", "COUNSELOR"),
  publicController.listInquiries
);
inquiryRouter.get(
  "/:id",
  requireRole("SUPER_ADMIN", "COUNSELOR"),
  publicController.getInquiry
);
inquiryRouter.patch(
  "/:id/convert",
  requireRole("SUPER_ADMIN", "COUNSELOR"),
  publicController.markInquiryConverted
);

module.exports = { publicRouter: router, inquiryRouter };
