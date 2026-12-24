# DreamSky CRM — Phase 2B.4 Remaining Blockers & Next Steps

**Date:** December 24, 2026  
**Status:** Local code hardening (**R1**, **R5**, **R7**) is **implemented and mock-tested**. The items below remain before production deployment or Meta Phase 2C activation.

---

## 1. Closed in Phase 2B.4

- **R1** — `deleteStudent()` now protects `Quotation`, `TestBooking`, and `PipelineStageHistory` alongside the 4 Meta relations with `to_regclass` safety and `FOR UPDATE` locking.
- **R5** — `upsertIntegrationConfig()` and `rotateIntegrationCredentials()` now read `existing` inside a serialized transaction with `pg_advisory_xact_lock` and single `P2002` retry.
- **R7 (partial)** — `F-09` future-date fixture fixed (now passing) and stale comment in `src/routes/recommendation.routes.js:10–12` updated.

---

## 2. Outstanding Blockers Before Production / Meta Activation

### Blocker 1 — Disposable DB Schema Drift (`R2`, MEDIUM — Requires Authorization)
- `dreamsky_test_disposable` (Unix socket port `5433`) currently has **44** public tables vs **46** Prisma models:
  - Missing tables: `TestBooking`, `PettyCashEntry`, `Quotation`, `QuotationItem`
  - Missing columns: `Student.intendedIntake`, `VisaCase.checklist`, `Application.deferredToIntake`, `Enrollment.reminder45DaySentAt`
  - Pending migrations (`6`): `20261221_add_student_intended_intake`, `20261221_phase3_visa_checklist_and_application_workflows`, `20261221_phase4_test_booking_and_petty_cash`, `20261221_phase5_enrollment_attendance_and_45day_reminders`, `20261222_compliance_vault_and_quotations`, `20261224_seed_study_destination_countries`
  - Applied via direct `psql` (not in `_prisma_migrations`): `20261224_phase2b2_meta_integration_foundation`
- **Action needed:** Explicit authorization to apply the 5 missing feature migrations on `dreamsky_test_disposable` (port `5433`) before real PostgreSQL integration testing.

### Blocker 2 — Real PostgreSQL Concurrency & Rollback Verification (`R3`, MEDIUM — Requires Authorization)
- Zero live PostgreSQL write/locking/MVCC tests have run. Mocked Prisma cannot prove:
  - `SELECT ... FOR UPDATE` in `deleteStudent()` actually blocks concurrent `MetaContactLink` / `Quotation` inserts.
  - `pg_advisory_xact_lock(hashtext(...))` in `meta-config.service.js` serializes concurrent `upsertIntegrationConfig()` / `rotateIntegrationCredentials()` across two real DB connections.
  - `claimEventForProcessing()` + `lockToken` fencing prevents double-processing under concurrent workers in PostgreSQL `READ COMMITTED`.
  - Real `tx.auditLog.create()` failures roll back mutations cleanly.
- **Action needed:** Explicit authorization for temporary synthetic rows + cleanup strictly on `dreamsky_test_disposable` (port `5433`).

### Blocker 3 — Production Database Migration & Grants (`5432`, HIGH — Separate Authorization Required)
- Production DB (`dreamsky_db`, port `5432`) was **never accessed**.
- Before migrating production:
  1. Take and verify a fresh `pg_dump` backup.
  2. Confirm whether `20261224_seed_study_destination_countries` should run.
  3. Apply `20261224_phase2b2_meta_integration_foundation` (strictly additive).
  4. Grant table privileges to `dreamsky_database` as owner `dreamsky_dreamsky` on all 6 Meta tables.
  5. Reconcile `_prisma_migrations` history only with explicit sign-off.

### Blocker 4 — Product Decision on `counselor-summary` Visibility (LOW — 1 Failing Test)
- `src/tests/dashboard-users-reports-rbac.test.js:165` remains the **only** failing backend test (`1` of `827`).
- Confirm whether counselors **should** see upcoming follow-up dates logged by Front Desk / Branch Admin on their assigned active students:
  - **If YES:** Update the test assertion to match `OR: [{ authorId }, { student: { assignedCounselorId, isActive: true } }]`.
  - **If NO:** Restrict `dashboard.controller.js:285–290` back to `authorId: counselorId`.

### Blocker 5 — Deferred Security Hardening (`R4` & `R6`, LOW)
- **R4 (`POST /api/notifications/send`):** Consider adding email format validation, a modest per-user rate limit, and secret/body-free `AuditLog` tracking once business rules are approved.
- **R6 (`application.service.js` `safeAuditCreate`):** Consider wrapping `application.update()` + `auditLog.create()` inside `prisma.$transaction()` for strict compliance parity.

### Blocker 6 — Uncommitted Working Tree & Meta Phase 2C (Not Started)
- All Phase 2A, 2B.1, 2B.2/2B.2B, Phase B, and Phase 2B.4 changes remain **uncommitted locally**.
- Meta Phase 2C processors (Facebook Lead Ads, Instagram Lead Ads, Instagram DM, WhatsApp Cloud API inbound/outbound, staged document review UI, and cPanel cron retry runner) are **not yet implemented**.

---

## 3. Recommended Immediate Next Step

1. Confirm the `counselor-summary` business rule (**Blocker 4**) and review/commit the Phase 2A–2B.4 working tree.
2. Explicitly authorize **Phase 2B.5: Disposable PostgreSQL Sync & Real MVCC Integration Suite** on `dreamsky_test_disposable` (port `5433`) to clear **Blockers 1 & 2**.
3. Only after Blockers 1–2 pass, begin **Meta Phase 2C** implementation (keeping production deployment gated on Blocker 3).
