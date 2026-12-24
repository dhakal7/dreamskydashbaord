# DreamSky CRM — Phase 2B.4 Implementation Report
## Pre-Meta Backend Hardening & Regression Completion

**Date:** December 24, 2026  
**Execution Mode:** Local code changes + mocked automated tests + offline Prisma/build verification.  
**Safety Confirmation:** Zero access to port `5432` (`dreamsky_db`), zero writes/migrations on port `5433` (`dreamsky_test_disposable`), zero commits/pushes, zero deployments, zero Meta API calls or WhatsApp messages.

---

## 1. Exact Files Changed in Phase 2B.4

### Modified
1. `Consultancy backend/dream-sky/src/services/student.service.js` (**R1**)
2. `Consultancy backend/dream-sky/src/services/meta-config.service.js` (**R5**)
3. `Consultancy backend/dream-sky/src/routes/recommendation.routes.js` (**R7** — stale comment only)
4. `Consultancy backend/dream-sky/src/tests/notification-dispatch-reliability-phase34e10-7.test.js` (**R7** — `F-09` future dates)
5. `Consultancy backend/dream-sky/src/tests/backend-stabilization-sprint.test.js` (added `findUnique` to `tx.metaIntegrationConfig` mock to match **R5**)

### Created
6. `Consultancy backend/dream-sky/src/tests/phase2b4-hardening-regression.test.js` (12 regression tests)

*(Note: `prisma/schema.prisma`, `softDeleteStudent()`, `dashboard.controller.js`, `notification.service.js`, and `application.service.js` were **not** modified in Phase 2B.4.)*

---

## 2. Implemented Hardening Changes

### R1 — Complete Student Hard-Delete Dependency Protection (`src/services/student.service.js:1870–1985`)
- Renamed `META_STUDENT_DEP_TABLES` → `OPTIONAL_STUDENT_DEP_TABLES` and added safe checks for:
  - `Quotation` (`delegate: quotation`, Prisma `onDelete: Cascade` — prevents silent cascade deletion of quotations and `QuotationItem` rows).
  - `TestBooking` (`delegate: testBooking`, Prisma `onDelete: SetNull` — prevents silent null-out of IELTS/PTE booking links).
  - `PipelineStageHistory` (`delegate: pipelineStageHistory`, Prisma `onDelete: Cascade` — prevents silent cascade deletion of pipeline history).
  - Preserved all 4 Meta relations (`MetaLeadSubmission`, `MetaContactLink`, `MetaMessageLog`, `MetaStagedDocument`).
- Every optional relation continues to use `SELECT to_regclass('public."<table>"')::text AS oid` inside the existing `prisma.$transaction()` + `FOR UPDATE` row lock so pre-migration missing tables cleanly return `0` without aborting the PostgreSQL transaction, while unexpected (non-`P2021`) DB errors propagate and roll back.
- **Soft-delete contract preserved:** HTTP `DELETE /api/students/:id` continues to call `softDeleteStudent()`, which was left untouched and is now regression-tested separately from `deleteStudent()`.

### R5 — Meta Configuration Transaction Safety (`src/services/meta-config.service.js:367–645`)
- Introduced shared `runMetaConfigTransaction(prismaClient, platform, workFn)`:
  - Wraps the entire operation inside `prismaClient.$transaction(...)` when available.
  - Acquires a PostgreSQL transaction-scoped advisory lock per platform (`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`) when `tx.$executeRaw` is available to serialize concurrent creates/updates/rotations.
  - Retries once on Prisma `P2002` unique constraint conflict (for concurrent create-vs-create when advisory locking is unavailable), then returns `409 Conflict` (`CONCURRENT_CONFIG_UPDATE`) if contention persists.
- Moved `existing = await tx.metaIntegrationConfig.findUnique({ where: { platform } })`, `validateBranchIfProvided(tx, ...)`, `tokenKeyVersion` calculation, `tokenRotatedAt`, readiness evaluation, `create`/`update`, and `auditLog.create` **inside** the serialized transaction in both `upsertIntegrationConfig()` and `rotateIntegrationCredentials()`.
- Preserved AES-256-GCM encryption (computed before lock acquisition to keep lock duration minimal), fail-closed encryption readiness, monotonic `tokenKeyVersion`, secret-free `AuditLog` snapshots, and full response redaction.

### R7 — Test & Maintenance Cleanup
- `src/tests/notification-dispatch-reliability-phase34e10-7.test.js` (`F-09`): replaced hardcoded `2026-11-10T10:00:00Z` / `2026-11-09T10:00:00Z` / `2026-11-20T10:00:00Z` dates with deterministic relative future dates (`Date.now() + 10 days`, `+ 9 days`, `+ 20 days`).
- `src/routes/recommendation.routes.js:10–12`: updated stale comment to accurately describe `assertRecommendationAccess()` ownership and branch-scope enforcement on `GET` endpoints.
- `dashboard-users-reports-rbac.test.js` (`counselor-summary`): **intentionally untouched** (neither `dashboard.controller.js` nor the test assertion was altered — see Section 3 and `DREAMSKY_PHASE_2B4_REMAINING_BLOCKERS.md`).

---

## 3. Read-Only Reviews (No Behavior Changes Made)

### R4 — `POST /api/notifications/send` (`notification.routes.js`, `notification.controller.js:173–183`, `notification.service.js:832–842`)
- **Current state:** Restricted to staff roles (`SUPER_ADMIN`, `BRANCH_ADMIN`, `COUNSELOR`, `FRONT_DESK`). `STUDENT`, `TEACHER`, and `REFERRAL_AGENT` receive `403 INSUFFICIENT_ROLE`.
- **Remaining risks:** No recipient format/allowlist validation (staff can send to any external email address), no dedicated per-user send rate limit (only global 1000 req / 15 min IP limiter), and no `AuditLog` record of who sent what email to whom.
- **Recommended future fix (requires business rule approval):** Add basic email validation + `AuditLog` metadata entry (`actorId`, redacted recipient/domain or recipient, subject, `messageId`, **no body PII**), plus a modest per-user rate limit (e.g., 30 sends/hour) — avoiding arbitrary recipient allowlists that could block legitimate university/parent correspondence.

### R6 — `safeAuditCreate()` (`application.service.js:375–421`)
- **Current state:** Guards against undefined `prisma.auditLog` / missing `.create`, and catches/swallows rejected audit writes via `.catch(() => {})` after `prisma.application.update()`.
- **Remaining risks:** If PostgreSQL rejects an `AuditLog` write during an application status transition (e.g., disk/constraint error), the transition succeeds silently without an audit record.
- **Recommended future fix:** Wrap `application.update()` + `auditLog.create()` inside `prisma.$transaction()` for production compliance parity with `meta-config.service.js` and `meta-webhook.service.js`, keeping the optional-delegate guard only for partial mock fallback.

### `counselor-summary` Follow-Up Visibility (`dashboard.controller.js:285–290`)
- **Current state:** `communicationLog.findMany()` queries `OR: [{ authorId: counselorId }, { student: { assignedCounselorId: counselorId, isActive: true } }]`. Introduced in commit `b44bd681` (Dec 21, 2026).
- **Risk assessment:** **Zero cross-counselor leakage.** All rows are scoped to `counselorId` (authored by them OR belonging to active students assigned to them). The only design question is whether counselors *should* see upcoming follow-up reminders authored by Front Desk/Branch Admin on students assigned to that counselor. Once the business rule is confirmed, either update the test assertion (if intended) or restrict to `authorId: counselorId` (if private).
