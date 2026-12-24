# DreamSky CRM — Phase 2B.4 Test & Verification Report

**Date:** December 24, 2026  
**Important Distinction:** All backend concurrency, locking, retry, and rollback tests below ran against **mocked Prisma** — **NO real PostgreSQL concurrency, MVCC, advisory-lock, or transaction-rollback tests were executed** in Phase 2B.4.

---

## 1. Exact Verification Results

| Check | Command / Scope | Exact Result | Status |
|---|---|---|---|
| **Prisma Schema Validation (Offline)** | `DATABASE_URL="postgresql://unused:unused@127.0.0.1:1/unused" npx prisma validate --schema=prisma/schema.prisma` | `The schema at prisma/schema.prisma is valid 🚀` (`exit 0`) | **PASS** |
| **Prisma Client Generation (Offline)** | `DATABASE_URL="postgresql://unused:unused@127.0.0.1:1/unused" npx prisma generate --schema=prisma/schema.prisma` | `Generated Prisma Client (v7.9.1) to ./node_modules/@prisma/client in 611ms` (`exit 0`) | **PASS** |
| **Full Backend Regression Suite (Mocked Prisma)** | `NODE_ENV=test UPLOAD_DIR=/Users/suyogdhakal/.dreamsky_test_uploads_5433 node --test src/tests/*.test.js` | **827 tests: 824 passed, 1 failed, 2 skipped** (`5.62s`) | **PASS WITH 1 PRE-EXISTING FAILURE** |
| **Phase 2B.4 Regression Suite** | `src/tests/phase2b4-hardening-regression.test.js` *(included above)* | **12 / 12 passed** | **PASS** |
| **Stabilization Sprint Suite** | `src/tests/backend-stabilization-sprint.test.js` *(included above)* | **28 / 28 passed** | **PASS** |
| **Event Reschedule Test (`F-09`)** | `src/tests/notification-dispatch-reliability-phase34e10-7.test.js` *(included above)* | **PASS** (fixed by deterministic future dates) | **PASS** |
| **Frontend Test Suite** | `cd eplanetdashboard && npx vitest run` | **23 / 23 files, 100 / 100 tests passed** (`5.52s`) | **PASS** |
| **Frontend Type-Check & Prod Build** | `cd eplanetdashboard && npx tsc -b && npm run build` | `3314` modules transformed, built in `853ms` (`exit 0`) | **PASS** |
| **Backend Module Startup Check** | Load `src/app.js` with mocked Prisma in `NODE_ENV=test` | `APP_LOAD_OK total_routes=460` (`exit 0`) | **PASS** |
| **Diff Secret Scan** | Regex scan on `git diff --unified=0` | `NO_SECRETS_DETECTED_IN_DIFF` | **PASS** |

---

## 2. Backend Progression Across Sprints

| Metric | Phase A Baseline | Post-Phase B | Post-Phase 2B.4 |
|---|---|---|---|
| Total tests | 787 | 815 | **827** |
| Passed | 778 | 810 | **824** |
| Failed | 7 | 3 (2 assertions + 1 suite) | **1** (pre-existing) |
| Skipped | 2 | 2 | **2** |

---

## 3. Exact Remaining Failure (1 of 827)

- **File:** `src/tests/dashboard-users-reports-rbac.test.js:165`
- **Test:** `counselor-summary: COUNSELOR cannot read another counselor's data via ?counselorId`
- **Assertion (line `176`):** `assert.ok(followUpCalls.every((c) => c.args?.where?.authorId === IDENTITIES.COUNSELOR.id))`
- **Reason:** `src/controllers/dashboard.controller.js:285–290` (unchanged since commit `b44bd681`, Dec 21, 2026) scopes `communicationLog` using `OR: [{ authorId: counselorId }, { student: { assignedCounselorId: counselorId, isActive: true } }]`. Zero cross-counselor leakage exists; test was intentionally **not** weakened or modified pending business-rule confirmation.

---

## 4. What Phase 2B.4 Regression Tests Cover (All Mocked Prisma)

`src/tests/phase2b4-hardening-regression.test.js` (12 tests):
1. Hard-delete blocked by `Quotation` (`409 CANNOT_DELETE_STUDENT_WITH_DEPENDENCIES`, rollback flag verified, `deletedIds` empty).
2. Hard-delete blocked by `TestBooking` (`409`, `deletedIds` empty).
3. Hard-delete blocked by `PipelineStageHistory` (`409`, `deletedIds` empty).
4. Hard-delete reports combined `Quotation`, `TestBooking`, `PipelineStageHistory`, `MetaLeadSubmission`, and `MetaContactLink` dependencies together.
5. Hard-delete skips missing `Quotation`, `TestBooking`, and Meta tables cleanly when `to_regclass` returns `null` (asserts all `7` `to_regclass` checks executed).
6. Hard-delete rolls back and propagates unexpected DB error (`40001 Serialization failure`) on `Quotation` count.
7. Soft-delete (`softDeleteStudent`) sets `isActive: false`, stores `trashReason`, writes `2` `AuditLog` entries, and never calls `student.delete()`.
8. Soft-delete rejects `ENROLLED` students (`400 CANNOT_TRASH_ENROLLED_STUDENT`) and cross-branch `FRONT_DESK` (`403`).
9. Soft-delete rejects `COUNSELOR` (`403`) and blank `reason` (`400 MISSING_TRASH_REASON`).
10. `upsertIntegrationConfig()` retries once on `P2002` create-vs-create conflict, yields 1 row with `tokenKeyVersion: 2`, accurate `oldValue` (`tokenKeyVersion: 1`), AES-256-GCM ciphertext stored, and zero plaintext leakage.
11. `upsertIntegrationConfig()` returns `409 CONCURRENT_CONFIG_UPDATE` with `0` audit logs if `P2002` persists after retry.
12. 3 concurrent `rotateIntegrationCredentials()` calls serialize via `pg_advisory_xact_lock`, execute 3 lock acquisitions, produce monotonic `tokenKeyVersion` (`1`, `2`, `3`), preserve accurate `oldValue`/`newValue` chains, and leak zero plaintext secrets.

---

## 5. Build Notes
- Vite emitted its standard chunk-size informational warning for `dist/assets/index-*.js` (`649.78 kB` raw / `201.26 kB` gzipped > `500 kB`). Build exited `0`.
- **No real PostgreSQL test claims are made:** Live multi-connection locking, `pg_advisory_xact_lock` serialization, `to_regclass` execution, and real `ROLLBACK` verification remain pending authorization on `dreamsky_test_disposable` (port `5433`).
