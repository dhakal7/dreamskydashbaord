# DreamSky CRM — Remaining Work & Production Readiness Roadmap

**Date:** December 24, 2026  
**Purpose:** Clear, prioritized checklist separating what is **already implemented & tested locally** from what still requires **authorization, live DB execution, or Meta platform setup**.

---

## 1. Immediate Housekeeping (Before Next Commit / Deploy)

1. **Review & Commit Uncommitted Local Work**
   - Working tree currently holds uncommitted Phase 2A, Phase 2B.1, Phase 2B.2/2B.2B, Phase B stabilization fixes (`B1–B4-4`), new tests, rebuilt `eplanetdashboard/dist/`, and reports.
   - Review `git status` and commit in logical slices (e.g., stabilization fixes, Meta foundation, frontend Click-to-Chat + rebuilt dist).
2. **Fix 2 Pre-Existing Test Expectations (Low Priority)**
   - `src/tests/notification-dispatch-reliability-phase34e10-7.test.js` (`F-09`): replace hardcoded `2026-11-20T10:00:00Z` with a relative future timestamp (`Date.now() + ...`) so it does not rot with the wall clock.
   - `src/tests/dashboard-users-reports-rbac.test.js` (`counselor-summary`): align assertion with the current `OR: [{ authorId }, { student: { assignedCounselorId, isActive: true } }]` counselor-scoped contract (after confirming product intent).
3. **Update Outdated Comment in `src/routes/recommendation.routes.js:11`**
   - Update comment to reflect that `assertRecommendationAccess()` now enforces ownership & branch isolation on `GET` endpoints.

---

## 2. Pre-Production Database & Migration Tasks (Requires Explicit Authorization)

> [!CAUTION]
> None of the tasks below have been executed against production (`dreamsky_db` / port `5432`). Always take a verified `pg_dump` backup first.

1. **Reconcile Pending Migrations (`prisma/migrations/`)**
   Currently present in repo (14 folders total):
   - Historical (`7` recorded in disposable `_prisma_migrations`): `20260801090927_init` through `20261113_add_lead_stage`.
   - Earlier production feature migrations (already applied directly on production per prior deploy logs; confirm against prod before touching `_prisma_migrations`):
     - `20261221_add_student_intended_intake`
     - `20261221_phase3_visa_checklist_and_application_workflows`
     - `20261221_phase4_test_booking_and_petty_cash`
     - `20261221_phase5_enrollment_attendance_and_45day_reminders`
     - `20261222_compliance_vault_and_quotations`
   - **Not yet applied to production:**
     - `20261224_phase2b2_meta_integration_foundation` (6 additive tables, 4 enums, `CommunicationChannel.INSTAGRAM`, `Student_phone_idx`, `lockToken`).
     - `20261224_seed_study_destination_countries` (unrelated migration present in repo; review its exact SQL and verify whether production already has those countries before running).
2. **Production Privileges Reminder (After Meta Migration)**
   - Run as table owner (`dreamsky_dreamsky`) after applying `20261224_phase2b2_meta_integration_foundation`:
     ```sql
     GRANT ALL PRIVILEGES ON TABLE
       "MetaIntegrationConfig",
       "MetaWebhookEvent",
       "MetaLeadSubmission",
       "MetaContactLink",
       "MetaMessageLog",
       "MetaStagedDocument"
     TO dreamsky_database;
     ```
3. **Live PostgreSQL Concurrency Verification (Staging / Authorized Disposable DB)**
   - When authorized to run temporary synthetic rows on a disposable PostgreSQL instance, run an explicit MVCC integration test verifying:
     - Concurrent `deleteStudent()` (`FOR UPDATE`) vs. `MetaContactLink` insert.
     - Concurrent `claimWebhookEvent()` workers racing on the same event + stale `lockToken` fencing.
     - Concurrent duplicate webhook delivery `{ increment: 1 }`.
4. **Update `backend` Production Deploy Checklist**
   - Deploy Phase B security fixes (**B4-1** open email relay fix on `POST /api/notifications/send`, **B4-2** partner-consultancies RBAC, **B4-3** recommendations ownership/branch isolation) as high priority even **before** enabling Meta integrations.

---

## 3. Meta Ecosystem Activation (Deferred — Separate Phase 2C+)

Only begin after production deploys Phase B + the additive Meta migration:

1. **Environment Secrets (cPanel `.env`)**
   - Configure `DOCUMENT_ENCRYPTION_KEY` (64-char hex, required for AES-256-GCM encryption of Meta access tokens).
   - Configure `META_APP_SECRET` and `META_WEBHOOK_VERIFY_TOKEN` (environment-based webhook verification).
2. **Super Admin UI & Integration Config (`eplanetdashboard/`)**
   - Build Super Admin settings UI for `/api/integrations/meta` (status/readiness, encrypted token rotation, webhook event inspection, manual retry button).
3. **Phase 2C Event Processors (Not Yet Built)**
   - Facebook Lead Ads ingestion → duplicate detection → Front Desk assignment (`MetaLeadSubmission`).
   - Instagram Lead Ads ingestion.
   - Instagram Direct Messaging sync (`MetaContactLink` + `MetaMessageLog` + `CommunicationChannel.INSTAGRAM`).
   - WhatsApp Business Cloud API inbound/outbound messaging + staged document review UI (`MetaStagedDocument`).
4. **Background Worker / cPanel Cron for Webhook Retries**
   - Wire a cPanel-safe retry runner script (similar to `run-document-expiry-alerts.js`) to claim `RECEIVED` / `RETRY_PENDING` / lease-expired `PROCESSING` events safely under Passenger idling.

---

## 4. Minor Follow-Ups from Prior Audits

- **Frontend Bundle Splitting:** `dist/assets/index-*.js` is `649.78 kB` (`201.26 kB` gzipped); optional code-splitting if initial load optimization is desired.
- **Unused Encrypted Secret Columns in `MetaIntegrationConfig`:** `encryptedAppSecret` and `encryptedVerifyToken` remain reserved (webhook verification intentionally reads `META_APP_SECRET` and `META_WEBHOOK_VERIFY_TOKEN` from environment variables). Decide whether to deprecate in a future schema cleanup.
- **Deferred SaaS Features (Out of Current Scope):** QR Walk-in Lead Capture, White-label Branding Settings.
