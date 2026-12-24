"use strict";

const { Router } = require("express");
const { requireAuth, requirePasswordChanged } = require("../middlewares/auth.middleware");
const { requireRole } = require("../middlewares/rbac.middleware");
const metaIntegrationController = require("../controllers/meta-integration.controller");

const router = Router();

// Require authentication & password hygiene for all Meta integration endpoints
router.use(requireAuth, requirePasswordChanged);

// ─── Document Staging Queue (Role & Branch Scoped inside service) ─────────────
router.get(
    "/staged-documents",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"),
    metaIntegrationController.listStagedDocuments
);
router.post(
    "/staged-documents/:id/approve",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"),
    metaIntegrationController.approveStagedDocument
);
router.post(
    "/staged-documents/:id/reject",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"),
    metaIntegrationController.rejectStagedDocument
);

// ─── WhatsApp Coexistence Thread & Reply API (Role & Branch Scoped) ──────────
router.get(
    "/whatsapp/students/:studentId/thread",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"),
    metaIntegrationController.getWhatsAppThread
);
router.post(
    "/whatsapp/students/:studentId/messages",
    requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK"),
    metaIntegrationController.sendWhatsAppReply
);

// Strict SUPER_ADMIN-only RBAC for all configuration, readiness, and webhook event APIs
router.use(requireRole("SUPER_ADMIN"));

// ─── Configuration & Credential Rotation ──────────────────────────────────────
router.get("/config", metaIntegrationController.listConfigs);
router.get("/config/:platform", metaIntegrationController.getConfig);
router.put("/config/:platform", metaIntegrationController.upsertConfig);
router.post("/config/:platform/rotate-credentials", metaIntegrationController.rotateCredentials);

// ─── Offline Connection Readiness Check (Zero external Meta network calls) ────
router.get("/readiness", metaIntegrationController.checkReadiness);

// ─── Durable Webhook Event Inspection & Controlled Retry ──────────────────────
router.get("/events", metaIntegrationController.listEvents);
router.get("/events/:id", metaIntegrationController.getEvent);
router.post("/events/:id/retry", metaIntegrationController.retryEvent);

module.exports = router;
