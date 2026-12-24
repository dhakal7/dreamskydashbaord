# DreamSky CRM — Final Stabilization Review & Release Readiness Audit

**Date:** December 24, 2026  
**Execution Mode:** STRICT READ-ONLY INDEPENDENT REVIEW  
**Modifications Made:** Zero source edits, zero test edits, zero commits/pushes, zero DB writes, zero migrations, zero port-`5432` access, zero Meta API calls, zero deployments.  
**Reviewed Reports:**
- `DREAMSKY_BACKEND_STABILIZATION_AUDIT.md`
- `DREAMSKY_BACKEND_FIX_REPORT.md`
- `DREAMSKY_COMPREHENSIVE_TEST_REPORT.md`
- `DREAMSKY_REMAINING_WORK_ROADMAP.md`

---

## 1. Executive Verdict

The stabilization sprint fixes (**B1–B4-4**) are **substantially sound, correctly scoped, and free of critical regressions**, and the two remaining backend test failures are **genuinely pre-existing** (confirmed via `git log` and source inspection).

However, this independent review uncovered **4 real gaps** not surfaced in the prior sprint reports — most notably that **`deleteStudent()` omits `Quotation` (`onDelete: Cascade`) and `TestBooking` (`onDelete: SetNull`)**, and that **`dreamsky_test_disposable` (port `5433`) is missing 4 tables and 4 columns** relative to `prisma/schema.prisma`.

**Overall Release Readiness:** **PASS WITH GAPS** (ready for commit after reviewing the uncommitted bundle, further local development, and authorized disposable PostgreSQL integration testing — **NOT** ready for production migration, Meta Phase 2C activation, or production deployment yet).

---

## 2. Independent Code & Diff Review

Reviewed the full `git diff` (19 tracked non-`dist` files: `+613 / -119`), all untracked backend/frontend/test files, and SHA-256 hashes of the schema and Meta migration:
- `prisma/schema.prisma` SHA-256: `aa78571d9e89a02a6431079e609eb5590405e3ec32e139921a5d205cfd29b294` *(matches Phase 2B.3)*
- `prisma/migrations/20261224_phase2b2_meta_integration_foundation/migration.sql` SHA-256: `89b86b8f4d1faa70fabfdb4d6a9cf484b052083b5ba875b3b7d7ba5b0d1ee0f3` *(matches Phase 2B.3)*

### Area-by-Area Findings

| Area | Independent Finding | Verdict |
|---|---|---|
| **`deleteStudent()` transaction & row lock (`student.service.js:1878–1977`)** | Properly wraps dependency checks and `tx.student.delete()` inside `prisma.$transaction()`, locks the row via `SELECT "id" FROM "Student" WHERE "id" = ${id} FOR UPDATE`, and returns `404 STUDENT_NOT_FOUND` if missing. **Two gaps found:** (1) **`Quotation`** (`schema.prisma:1114`, `onDelete: Cascade`) and **`TestBooking`** (`schema.prisma:1051`, `onDelete: SetNull`) — plus `PipelineStageHistory` (`474`, `onDelete: Cascade`) — are **NOT counted**, so deleting a student with quotations/test bookings would cascade-delete quotations or null out booking links. (2) HTTP `DELETE /api/students/:id` calls `softDeleteStudent()`, **not** `deleteStudent()` (`student.controller.js:69–78`), so `deleteStudent()` is an internal service guard rather than an HTTP-exposed endpoint. | **PASS WITH GAPS** |
| **`to_regclass` missing-table handling (`student.service.js:1895–1914`)** | Checks `SELECT to_regclass('public."<table>"')::text AS oid` before querying each Meta table (`MetaLeadSubmission`, `MetaContactLink`, `MetaMessageLog`, `MetaStagedDocument`). Safely prevents PostgreSQL `P2021` from aborting the enclosing transaction pre-migration, and **does not swallow** unexpected DB errors (non-`P2021` propagates). Minor edge case: hardcodes schema name `public`. | **PASS** |
| **Webhook retry state validation (`meta-webhook.service.js:881–945`)** | `retryWebhookEvent()` requires `SUPER_ADMIN`, rejects `RECEIVED` (`409 EVENT_NOT_ATTEMPTED`), `PROCESSED`, `IGNORED`, active `PROCESSING` leases, and exhausted retries (unless `extendMaxAttempts: true` within `HARD_MAX_RETRY_ATTEMPTS`), and fences CAS `updateMany` with `status`, `attemptCount`, `maxAttempts`, and `lockToken`. | **PASS** |
| **`AuditLog` transaction consistency (`meta-webhook.service.js:948–999`, `meta-config.service.js:483–518, 575–612`)** | Mutations and `tx.auditLog.create()` execute atomically inside `$transaction()`. **Minor TOCTOU gap in `meta-config.service.js`:** `existing` is queried *outside* `$transaction()` (lines `383` and `551`), so two simultaneous `SUPER_ADMIN` upserts/rotations for the same `platform` could race on `tokenKeyVersion`, `create` vs `update` (`P2002`), or `oldValue` audit snapshots. | **PASS WITH GAPS** |
| **Notification email relay (`notification.routes.js:46–50`, `notification.controller.js:173–183`)** | Adds `requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK")`, closing the open SMTP relay for `STUDENT`, `TEACHER`, and `REFERRAL_AGENT`. **Residual risk:** `sendDirectNotification()` (`notification.service.js:832–842`) still allows any staff role to send emails to arbitrary external `to` addresses without recipient validation, per-user rate limit, or `AuditLog` tracking. | **PASS WITH GAPS** |
| **Partner consultancy RBAC (`partner-consultancy.routes.js:9–18`)** | Adds `requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK")` to both `GET /` and `POST /`. Matches sole frontend caller (`personal-tab.tsx`). Clean. | **PASS** |
| **Recommendation ownership & branch scoping (`recommendation.controller.js:12–63`)** | `assertRecommendationAccess()` enforces `SUPER_ADMIN` global, `STUDENT` own `studentId`, `COUNSELOR` assigned-only, `BRANCH_ADMIN`/`FRONT_DESK` same-branch-only, and denies `TEACHER`/`REFERRAL_AGENT` (`403`). Matches frontend callers (`preferences-tab.tsx` / `recommendation-api.ts`, always passing `studentId`). Minor stale comment on `recommendation.routes.js:11`. | **PASS** |
| **`safeAuditCreate` (`application.service.js:375–421`)** | Guards against undefined `prisma.auditLog` / non-function `create`, wraps with `Promise.resolve(...).catch(() => {})` so audit logging never crashes status updates on partial clients/mocks. **Note:** Swallowing `auditLog.create` failures silently matches prior `.catch(() => {})` behavior; future compliance hardening may prefer transactional audit logging for status transitions too. | **PASS WITH GAPS** |
| **Refactor & Phase 2A/2B.1 checks** | `normalizePhoneDigits` moved cleanly from `student.service.js` to `src/utils/phone.util.js` (imported line `7`, used lines `2668`, `2727`). `followup.controller.js`/`followup.service.js` now enforce branch/counselor ownership on `createFollowUp()`. `app.js` dual-mount Express 5 fix and raw-body HMAC capture are clean. | **PASS** |

---

## 3. Report Claim vs. Source Code Discrepancies

1. **`DREAMSKY_BACKEND_FIX_REPORT.md` (B1):** States dependency protection covers business history broadly and implies an endpoint guard, but omits that `Quotation` (`onDelete: Cascade`) and `TestBooking` (`onDelete: SetNull`) are unchecked, and that HTTP `DELETE /api/students/:id` calls `softDeleteStudent()` instead of `deleteStudent()`.
2. **`DREAMSKY_COMPREHENSIVE_TEST_REPORT.md` (Phase D):** Accurate on every reported count and hash, **but did not highlight** that `dreamsky_test_disposable` is behind `prisma/schema.prisma` by **4 missing tables** and **4 missing columns** (detailed in Section 6).
3. **`DREAMSKY_BACKEND_STABILIZATION_AUDIT.md` & `FIX_REPORT`:** Did not call out the pre-`$transaction` `findUnique()` TOCTOU window in `meta-config.service.js` or the residual external-recipient scope on `POST /api/notifications/send` for staff roles.
4. **Verified Accurate:** Test counts (`815` backend: `810` pass / `3` fail / `2` skip; `100/100` frontend Vitest), `prisma validate` offline pass, `tsc -b && vite build` clean (`1.04s`), `APP_LOAD_OK total_routes=460`, zero secrets detected in diff, and zero port-`5432` access all match source/tool evidence.

---

## 4. Investigation of Failed Tests (Read-Only)

### Failure 1: `src/tests/dashboard-users-reports-rbac.test.js:165`
- **Exact Failing Assertion (line `176`):**
  ```js
  assert.ok(followUpCalls.every((c) => c.args?.where?.authorId === IDENTITIES.COUNSELOR.id));
  ```
- **Actual Code (`src/controllers/dashboard.controller.js:285–290`):**
  ```js
  OR: [
      { authorId: counselorId },
      { student: { assignedCounselorId: counselorId, isActive: true } },
  ],
  ```
- **Pre-Existing?** **YES.** Verified via `git log -p`: introduced in commit `b44bd681` on **December 21, 2026** (prior to this stabilization sprint).
- **Recent Changes Contributed?** **NO.**
- **Security / Functional Defect?** **NO cross-counselor leakage.** Queries remain strictly pinned to `counselorId` (records authored by that counselor OR active students assigned to that counselor). Minor nuance: if Front Desk/Branch Admin logs a follow-up on a student assigned to Counselor A, Counselor A sees its upcoming follow-up date on their dashboard summary. Product owner should confirm this is intended, then update the test assertion in a future commit.

### Failure 2: `src/tests/notification-dispatch-reliability-phase34e10-7.test.js:1042` (`F-09`)
- **Exact Failing Assertion (line `1086`):**
  ```js
  assert.ok(newReminders.length > 0, "Fresh reminders generated for rescheduled date");
  ```
- **Root Cause:** Test reschedules an event to hardcoded `"2026-11-20T10:00:00Z"`. `src/services/event.service.js:42` executes `if (scheduledFor <= now) continue;`. Relative to `2026-12-24`, `2026-11-20` is 34 days in the past, so `0` reminders are generated.
- **Pre-Existing?** **YES.** Wall-clock fixture rot; unrelated to the stabilization sprint.
- **Recent Changes Contributed?** **NO.**
- **Security / Functional Defect?** **NO.** Skipping past reminders is correct behavior.

*(Note: `fail 3` in the Node test runner output consists of these 2 failing assertions plus 1 parent suite roll-up `Phase 34E.10.7`.)*

---

## 5. Test Coverage Breakdown

| Category | What Is Covered | Key Gaps |
|---|---|---|
| **Unit Tested (Mocked Prisma)** | `deleteStudent()` lock/skip/error logic (`B1`), `retryWebhookEvent()` `RECEIVED` rejection (`B2`), simulated `AuditLog` rollback (`B3`), `safeAuditCreate` (`B4-4`), `phone.util.js`, webhook HMAC/lease/CAS logic (`phase2b1`/`2b2`/`2b2b`), frontend `whatsapp.ts` & Vitest (`100` tests). | No test checks `deleteStudent()` blocking `Quotation`/`TestBooking`. `meta-config.service.js` concurrent double-upsert race untested. |
| **HTTP Integration Tested (Mocked Prisma)** | `POST /api/notifications/send` RBAC (`B4-1`), `GET`/`POST /api/partner-consultancies` RBAC (`B4-2`), `/api/recommendations` ownership & branch isolation (`B4-3`), `/api/applications` authorization (`phase42a`), `/api/webhooks/meta` & `/api/integrations/meta` routes. | `POST /api/notifications/send` tested for `403` denial and RBAC pass-through only (no recipient/rate-limit/SMTP mock validation). |
| **Real PostgreSQL Tested (Read-Only Only)** | Schema existence on `dreamsky_test_disposable` (port `5433`): `44` tables, `6` Meta tables, `lockToken`, `tokenKeyVersion`, `INSTAGRAM` enum, `Student_phone_idx`, `20` FKs, `7` `_prisma_migrations`. | **ZERO** write/transaction/MVCC/locking queries executed against real PostgreSQL. |
| **Not Tested** | Concurrent `deleteStudent()` (`FOR UPDATE`) vs. real PostgreSQL `MetaContactLink` insert; concurrent `claimEventForProcessing()` workers under real PostgreSQL read-committed isolation; real `tx.auditLog.create` failure rollback in PostgreSQL; real `to_regclass` behavior against missing vs. present tables; Meta Phase 2C event processors (not yet implemented); live Meta Graph API/webhook delivery. | All real-DB concurrency & rollback tests remain pending explicit authorization for synthetic writes on a disposable DB. |

---

## 6. Database & Migration Review (READ-ONLY)

Verified strictly via read-only `SELECT`s over Unix socket `/Users/suyogdhakal/.dreamsky_sock_5433` on `dreamsky_test_disposable` (`port=5433`, `sys_id=7699856431808793231`). Cluster stopped cleanly afterward (`EXIT=0`). **Port `5432` (`dreamsky_db`) was NEVER accessed.**

### Migration Inventory (14 directories in `prisma/migrations/`)
- **Applied in disposable `_prisma_migrations` (`7`):**
  `20260801090927_init`, `20261024_add_appointment_reminder`, `20261024_add_notification_dedup_index`, `20261024_add_trash_reason`, `20261025_add_document_versioning_and_review`, `20261102_add_failed_to_reminder_status`, `20261113_add_lead_stage`.
- **Present in DB via direct `psql`, NOT recorded in `_prisma_migrations` (`1`):**
  `20261224_phase2b2_meta_integration_foundation` *(6 Meta tables, 4 enums, `INSTAGRAM`, `Student_phone_idx`, `lockToken`, `20` FKs — `0` rows in all 6 tables)*.
- **Pending / Unapplied on `dreamsky_test_disposable` (`6`):**
  1. `20261221_add_student_intended_intake`
  2. `20261221_phase3_visa_checklist_and_application_workflows`
  3. `20261221_phase4_test_booking_and_petty_cash`
  4. `20261221_phase5_enrollment_attendance_and_45day_reminders`
  5. `20261222_compliance_vault_and_quotations`
  6. `20261224_seed_study_destination_countries` *(unrelated additive seed — inserts up to 19 destination countries where name/code do not already exist)*

### Schema Drift: `prisma/schema.prisma` (`46` models) vs. `dreamsky_test_disposable` (`44` tables)
- **Missing tables in disposable DB (`4`):** `TestBooking`, `PettyCashEntry`, `Quotation`, `QuotationItem`
- **Missing columns in disposable DB (`4` checked):** `Student.intendedIntake`, `VisaCase.checklist`, `Application.deferredToIntake`, `Enrollment.reminder45DaySentAt`
- **Present in disposable DB (`checked`):** `Document.expiryDate`, `MetaWebhookEvent.lockToken`, `MetaIntegrationConfig.tokenKeyVersion`
- **Extra tables in disposable DB (`2`):** `NotificationDedupArchive` (historical archive table not in `schema.prisma`), `_prisma_migrations` (Prisma internal).

### Required Authorization Next (Before Any DB Action)
1. **Explicit approval** to apply the 5 missing feature migrations (`20261221_*` and `20261222_*`) and/or `20261224_seed_study_destination_countries` on `dreamsky_test_disposable` (port `5433`) so it matches `prisma/schema.prisma`.
2. **Explicit approval** for temporary synthetic test rows/cleanup on `dreamsky_test_disposable` (port `5433`) to run real PostgreSQL MVCC concurrency, `FOR UPDATE` deletion race, `to_regclass`, and rollback tests.
3. **Separate explicit approval + verified `pg_dump` backup** before any production migration (`dreamsky_db` port `5432`), `_prisma_migrations` baseline reconciliation, or `GRANT ALL PRIVILEGES` for `dreamsky_database`.

---

## 7. Prioritized Defect List

| Priority | ID | Location | Description |
|---|---|---|---|
| **MEDIUM** | **R1** | `src/services/student.service.js:1878–1977` | `deleteStudent()` does not check `Quotation` (`onDelete: Cascade`), `TestBooking` (`onDelete: SetNull`), or `PipelineStageHistory` (`onDelete: Cascade`). |
| **MEDIUM** | **R2** | `dreamsky_test_disposable` (`5433`) | Disposable DB lags `prisma/schema.prisma` by 4 tables (`TestBooking`, `PettyCashEntry`, `Quotation`, `QuotationItem`) and 4 columns; `20261224_phase2b2_*` is applied directly via `psql` without an entry in `_prisma_migrations`. |
| **MEDIUM** | **R3** | Real PostgreSQL Test Gap | Zero live PostgreSQL MVCC/locking/rollback tests executed for `deleteStudent()`, `claimEventForProcessing()`, or `AuditLog` transaction rollback. |
| **LOW** | **R4** | `src/services/notification.service.js:832–842` | `POST /api/notifications/send` is restricted to staff roles, but still allows arbitrary external `to` addresses without recipient allowlist, rate limit, or `AuditLog`. |
| **LOW** | **R5** | `src/services/meta-config.service.js:383, 551` | `existing` row fetched outside `$transaction()` in `upsertIntegrationConfig()` / `rotateIntegrationCredentials()` (small concurrent `SUPER_ADMIN` TOCTOU window). |
| **LOW** | **R6** | `src/services/application.service.js:375–380` | `safeAuditCreate` silently swallows `auditLog.create` errors (non-transactional). |
| **LOW** | **R7** | `src/tests/` (2 pre-existing) + `recommendation.routes.js:11` | Update aged `2026-11-20` fixture (`F-09`), align `counselor-summary` test after confirming product intent, and update stale route comment. |

---

## 8. Release Readiness Matrix

| Major Area | Verdict | Explanation |
|---|---|---|
| **Auth, JWT, Session & Core RBAC** | **PASS** | Strong existing controls; B4-1, B4-2, and B4-3 closed verified authorization gaps. |
| **Student Deletion Guard (`B1`)** | **PASS WITH GAPS** | Transaction, `FOR UPDATE`, and `to_regclass` are correct; missing `Quotation`/`TestBooking` checks (**R1**) and untested under real PostgreSQL concurrency (**R3**). |
| **Meta Webhook Security & Retry Engine (`B2`/`B3`)** | **PASS WITH GAPS** | HMAC raw-body check, `RECEIVED` rejection, CAS `lockToken`, and transactional `AuditLog` look solid; `meta-config.service.js` pre-tx read (**R5**) and real PG concurrency untested (**R3**). |
| **Notification, Partner & Recommendation Security (`B4-1`–`B4-3`)** | **PASS WITH GAPS** | Open student/teacher/agent email relay closed; residual staff external-recipient risk & missing audit (**R4**). |
| **Test Suite Health** | **PASS WITH GAPS** | `810/815` backend pass (`2` pre-existing non-defect failures, `2` skipped); `100/100` frontend Vitest pass. |
| **Schema & Migration Consistency** | **PASS WITH GAPS** | `schema.prisma` validates offline and Meta SQL SHA matches Phase 2B.3; disposable DB has 4-table/4-column drift and unrecorded Meta migration (**R2**). |
| **Live Production Readiness (`5432`)** | **NOT VERIFIED** | Production DB untouched by design; real PG concurrency tests, backup, migration, and grants have not been run. |

### Readiness Decision for Each Target Milestone

| # | Milestone | Decision | Rationale |
|---|---|---|---|
| 1 | **Further local development** | **PASS** | Clean build, clean startup, isolated mock tests passing. |
| 2 | **Disposable PostgreSQL integration testing** | **PASS WITH GAPS** | Authorize syncing `dreamsky_test_disposable` (5 missing migrations) and temporary synthetic rows first (**R2**, **R3**). |
| 3 | **Commit** | **PASS WITH GAPS** | Safe to commit after reviewing `git diff` (consider fixing **R1** and **R7** first or immediately after). Note `eplanetdashboard/dist/` rebuilds are included in working tree. |
| 4 | **Production migration (`5432`)** | **NOT VERIFIED** | Requires **R2** reconciliation plan, verified `pg_dump` backup, review of `20261224_seed_study_destination_countries`, and `GRANT ALL PRIVILEGES` plan. |
| 5 | **Meta Phase 2C implementation** | **PASS WITH GAPS** | Safe to start building Phase 2C locally **after** completing **R1** + real PostgreSQL concurrency verification (**R3**) on the disposable DB. |
| 6 | **Production deployment** | **FAIL (HOLD)** | Do not deploy yet: uncommitted tree, **R1** `Quotation`/`TestBooking` gap in `deleteStudent()`, no real-DB concurrency verification (**R3**), and unapplied production Meta migration. *(Exception: security hotfixes B4-1/B4-2/B4-3 can be cherry-picked/deployed separately if desired once committed.)* |

---

## 9. Exact Next Recommended Implementation Phase

**Recommended Next Phase:** **Pre-Meta Hardening & Real PostgreSQL Disposable Verification (Phase 2B.4)**
1. **Small Code Hardening (1 focused PR):**
   - Add `Quotation` and `TestBooking` dependency checks (with safe `to_regclass` guards if needed) to `deleteStudent()` (**R1**).
   - Move `existing = await tx.metaIntegrationConfig.findUnique(...)` inside `$transaction()` in `upsertIntegrationConfig()` and `rotateIntegrationCredentials()` (**R5**).
   - Optionally add `AuditLog` + recipient validation/logging note for `POST /api/notifications/send` (**R4**), fix `F-09` relative date, align `counselor-summary` test expectation, and update `recommendation.routes.js:11` comment (**R7**).
2. **Disposable PostgreSQL Sync & Real MVCC Integration Suite (Requires Explicit User Authorization):**
   - Apply the 5 missing feature migrations to `dreamsky_test_disposable` (port `5433`) so all 46 Prisma models exist.
   - Run real multi-connection PostgreSQL integration tests for `deleteStudent()` (`FOR UPDATE` vs. `MetaContactLink` insert), `claimEventForProcessing()` concurrent worker races + `lockToken` fencing, `{ increment: 1 }` duplicate counting, and real `AuditLog` rollback.
3. **Commit Milestone:** Commit the stabilized codebase cleanly before beginning **Meta Phase 2C** (Facebook/Instagram Lead Ads, Instagram DM, WhatsApp Cloud API processors).
