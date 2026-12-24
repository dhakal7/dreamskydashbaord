# DreamSky CRM — Backend Stabilization Fix Report (Phase B)

**Date:** December 24, 2026  
**Status:** All 7 targeted backend defects (**B1, B2, B3, B4-1, B4-2, B4-3, B4-4**) are **implemented and unit/HTTP-tested** (mocked Prisma). Zero production database access, zero DDL/DML, zero deployments performed.

---

## Summary Table

| ID | Severity | Status | File(s) Modified |
|---|---|---|---|
| **B1** | HIGH | Implemented & Unit-Tested | `Consultancy backend/dream-sky/src/services/student.service.js` |
| **B2** | MEDIUM | Implemented & Unit-Tested | `Consultancy backend/dream-sky/src/services/meta-webhook.service.js` |
| **B3** | MEDIUM | Implemented & Unit-Tested | `Consultancy backend/dream-sky/src/services/meta-webhook.service.js`, `Consultancy backend/dream-sky/src/services/meta-config.service.js` |
| **B4-1** | HIGH | Implemented & HTTP-Tested | `Consultancy backend/dream-sky/src/routes/notification.routes.js` |
| **B4-2** | MEDIUM | Implemented & HTTP-Tested | `Consultancy backend/dream-sky/src/routes/partner-consultancy.routes.js` |
| **B4-3** | MEDIUM | Implemented & HTTP-Tested | `Consultancy backend/dream-sky/src/controllers/recommendation.controller.js` |
| **B4-4** | LOW | Implemented & Unit/HTTP-Tested | `Consultancy backend/dream-sky/src/services/application.service.js` |

---

## Detailed Defect Fixes

### B1 — Transactional Student Deletion & Meta Table Safety (HIGH)
- **Root Cause:** `deleteStudent()` performed 15 dependency count queries followed by `student.delete()` without a transaction or row lock, creating a TOCTOU window where concurrent `MetaContactLink` inserts (`ON DELETE CASCADE`) could be destroyed silently.
- **Fix (`src/services/student.service.js:1871–1977`):**
  - Wrapped all dependency counts and `tx.student.delete()` inside `prisma.$transaction(runDelete)` (with graceful fallback when `prisma.$transaction` is absent in partial mocks).
  - Acquires a PostgreSQL row lock (`SELECT "id" FROM "Student" WHERE "id" = ${id} FOR UPDATE`) before counting dependencies; returns `404 STUDENT_NOT_FOUND` if no row exists.
  - Checks Meta table existence via `SELECT to_regclass('public."<table>"')::text AS oid` before running `count()` on `MetaLeadSubmission`, `MetaContactLink`, `MetaMessageLog`, and `MetaStagedDocument`. Pre-migration missing tables cleanly return `0` without aborting the PostgreSQL transaction, while non-`P2021` database errors propagate without being swallowed.
- **Verification Status:** Unit-tested (4 tests in `src/tests/backend-stabilization-sprint.test.js`). Live multi-connection PostgreSQL MVCC race testing was **not** run in this sprint (zero synthetic writes authorized).

### B2 — Reject Manual Retry of Unattempted `RECEIVED` Webhook Events (MEDIUM)
- **Root Cause:** `retryWebhookEvent()` allowed manually queueing `RECEIVED` events before initial processing had been attempted.
- **Fix (`src/services/meta-webhook.service.js:899–904`):** Explicitly throws `409 Conflict` (`EVENT_NOT_ATTEMPTED`) when `existing.status === "RECEIVED"`.
- **Verification Status:** Unit-tested in `backend-stabilization-sprint.test.js`.

### B3 — Atomic Mutation + `AuditLog` Transactions (MEDIUM)
- **Root Cause:** `retryWebhookEvent()`, `upsertIntegrationConfig()`, and `rotateIntegrationCredentials()` wrote `AuditLog` rows outside a database transaction after mutating state, permitting un-audited changes if audit insertion failed.
- **Fix:**
  - `src/services/meta-webhook.service.js:948–999`: Wrapped CAS `metaWebhookEvent.updateMany` + `findUnique` + `auditLog.create` inside `prismaClient.$transaction(...)`.
  - `src/services/meta-config.service.js:483–518` & `575–612`: Wrapped `metaIntegrationConfig.create/update` + `auditLog.create` inside `prismaClient.$transaction(...)`.
- **Verification Status:** Unit-tested with simulated `AuditLog.create` failures confirming state rollback across all three paths.

### B4-1 — Closed Open Email Relay on `POST /api/notifications/send` (HIGH)
- **Root Cause:** Route had `requireAuth` only; any `STUDENT`, `TEACHER`, or `REFERRAL_AGENT` could send emails to arbitrary external recipients via DreamSky SMTP.
- **Fix (`src/routes/notification.routes.js:46–50`):** Added `requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK")`.
- **Verification Status:** HTTP RBAC tested — denies `STUDENT`, `TEACHER`, `REFERRAL_AGENT` with `403 INSUFFICIENT_ROLE`; allows all four staff roles past RBAC.

### B4-2 — Added Role Guards on `/api/partner-consultancies` (MEDIUM)
- **Root Cause:** `GET /` and `POST /` allowed non-staff authenticated users to list/create partner consultancies.
- **Fix (`src/routes/partner-consultancy.routes.js:9–18`):** Added `requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK")` to both routes (matches frontend usage in `personal-tab.tsx`).
- **Verification Status:** HTTP RBAC tested — `403` for non-staff roles; `200`/`201` for staff roles.

### B4-3 — Ownership & Branch Isolation on `/api/recommendations` (MEDIUM)
- **Root Cause:** `GET /:recordId/latest`, `GET /:recordId/history`, and `POST /` lacked student ownership and branch-scope authorization.
- **Fix (`src/controllers/recommendation.controller.js:12–63`):** Added `assertRecommendationAccess(recordId, req.user)` invoked by all three handlers:
  - `SUPER_ADMIN`: global access.
  - `STUDENT`: own `studentId` only (`403` otherwise).
  - `COUNSELOR`: assigned students only (`403` otherwise).
  - `BRANCH_ADMIN` / `FRONT_DESK`: same-branch students only (`403` otherwise).
  - `TEACHER` / `REFERRAL_AGENT`: `403 INSUFFICIENT_ROLE`.
- **Verification Status:** HTTP RBAC tested across all 6 roles.

### B4-4 — Defensive `auditLog` Guard in `application.service.js` (LOW)
- **Root Cause:** `changeStatus()` called `prisma.auditLog.create(...).catch(() => {})`, throwing a synchronous `TypeError` (HTTP `500`) after mutating the application whenever `prisma.auditLog` was undefined in partial mocks/clients.
- **Fix (`src/services/application.service.js:375–421`):** Introduced local `safeAuditCreate(data)` checking `if (!prisma.auditLog || typeof prisma.auditLog.create !== "function") return null;` and wrapping the call with `Promise.resolve(...).catch(() => {})`.
- **Verification Status:** Verified both by the new sprint test and by `src/tests/application-authorization-phase42a.test.js` turning green.

---

## Items Intentionally Left Unchanged

- `src/controllers/dashboard.controller.js` (`counselor-summary` `communicationLog` query uses `OR: [{ authorId: counselorId }, { student: { assignedCounselorId: counselorId, isActive: true } }]`) — still strictly scoped to `counselorId` with zero cross-counselor leakage. Existing test `dashboard-users-reports-rbac.test.js` was **not** weakened or deleted.
- `src/tests/notification-dispatch-reliability-phase34e10-7.test.js` (`F-09` hardcoded `2026-11-20T10:00:00Z` fixture date) — left untouched; documented as a clock-sensitive fixture.
- No schema or migration changes were made in Phase B.
- No commits, pushes, or production deployments were performed.
