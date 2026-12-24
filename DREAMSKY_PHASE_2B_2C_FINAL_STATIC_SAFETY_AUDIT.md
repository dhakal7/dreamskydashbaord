# DreamSky CRM — Phase 2B.2C
## Final Static Source & Migration Safety Audit

**Execution Mode:** STRICT READ-ONLY STATIC REVIEW & MOCKED VERIFICATION  
**Date:** December 24, 2026  
**Repository:** `/Users/suyogdhakal/Documents/WorkSpace/Projects/eplanetcrm3 2`  
**Database Operations Executed:** **0 (ZERO)** — No connections to port 5432, port 5433, or production.  
**Files Modified During Audit:** **0** (this report file only).

---

## 1. Exact Files Inspected

### Source & Schema Files
- `Consultancy backend/dream-sky/prisma/schema.prisma` (lines 102–109, 457, 1158–1387)
- `Consultancy backend/dream-sky/prisma/migrations/20261224_phase2b2_meta_integration_foundation/migration.sql` (lines 1–406)
- `Consultancy backend/dream-sky/src/services/meta-config.service.js` (lines 175–250, full module verified via grep/earlier reads)
- `Consultancy backend/dream-sky/src/services/meta-webhook.service.js` (lines 330–1010)
- `Consultancy backend/dream-sky/src/services/student.service.js` (`deleteStudent`, lines 1871–1955)
- `Consultancy backend/dream-sky/src/controllers/meta-webhook.controller.js` (lines 1–93)
- `Consultancy backend/dream-sky/src/middlewares/meta-webhook.middleware.js` (lines 1–188)
- `Consultancy backend/dream-sky/src/controllers/meta-integration.controller.js` (lines 1–124)
- `Consultancy backend/dream-sky/src/routes/meta-integration.routes.js` (lines 1–27)

### Automated Test Suites Executed (Offline / Mocked Prisma)
- `src/tests/phase2b2b-remediation-and-concurrency.test.js`
- `src/tests/phase2b2-meta-durable-foundation.test.js`
- `src/tests/phase2b1-meta-webhook-security.test.js`
- `src/tests/phase2a-whatsapp-click-to-chat.test.js`
- `src/tests/deletion-protection-phase8b.test.js`
- `src/tests/branch-authorization-phase8e.test.js`
- Plus 11 existing CRM regression suites (`compliance-vault-and-noc-gate`, `dynamic-quotations`, `phase2-student-intake-and-section-edit`, `phase3-visa-and-application-workflows`, `phase4-test-booking-and-petty-cash`, `phase5-attendance-and-45day-reminders`, `payment-frontdesk-authz-integrity`, `public-site-config`, `staff-monitoring-and-alerts`, `consultancy-productivity-features`, `visa-followup-phase44`)

---

## 2. Verified Implementation Findings

| Area | Verification Result | Exact File & Line References |
|---|---|---|
| **Environment-only webhook secret consistency** | **VERIFIED.** `verifyMetaWebhook` and `verifyMetaSignature` read strictly from `process.env.META_WEBHOOK_VERIFY_TOKEN` and `process.env.META_APP_SECRET`. `evaluatePlatformReadiness()` and `resolveDecryptedPlatformCredentials()` now read strictly from `env` as well; DB-stored `encryptedAppSecret`/`encryptedVerifyToken` never satisfy readiness. | `meta-webhook.controller.js:18–21`, `meta-webhook.middleware.js:116–118`, `meta-config.service.js:194–228`, `meta-config.service.js:704–720` |
| **RBAC & Auth on Management API** | **VERIFIED.** All `/api/integrations/meta/*` endpoints apply `requireAuth`, `requirePasswordChanged`, and `requireRole("SUPER_ADMIN")` at router level plus `assertSuperAdmin()` in service layer. | `meta-integration.routes.js:11`, `meta-integration.controller.js:1–124` |
| **No `lockToken` or secret leakage** | **VERIFIED.** Grep scan across all 7 Meta backend modules confirmed zero hardcoded tokens, zero production hostnames/DB names, and `formatRedactedEvent()` omits `lockToken` entirely. | `meta-webhook.service.js:765–792` |
| **Atomic duplicate delivery counting** | **VERIFIED.** `persistSingleEvent()` handles `P2002` by executing `deliveryCount: { increment: 1 }` and setting `lastDuplicateAt: now` (no read-modify-write race). | `meta-webhook.service.js:364–381` |

---

## 3. Lease-Token (`lockToken`) Lifecycle Analysis

Verified end-to-end across `src/services/meta-webhook.service.js`:
1. **Creation (`claimEventForProcessing`, lines 488–522):** Generates `crypto.randomUUID()` (unless explicitly overridden in tests) and atomically writes `status: "PROCESSING"`, `attemptCount: { increment: 1 }`, `lockedAt: now`, and `lockToken` inside a conditional `updateMany`.
2. **Post-Claim Verification (lines 524–534):** Re-reads the row after `count === 1` and verifies `claimed.lockToken === lockToken && claimed.status === "PROCESSING"`, throwing `409 STALE_EVENT_LEASE` if reclaimed instantaneously.
3. **Completion Fencing (`markEventProcessed`, lines 625–658):** Requires non-empty `options.lockToken` (`400 MISSING_LEASE_TOKEN` if absent) and executes `updateMany({ where: { id, status: "PROCESSING", lockToken }, data: { status: "PROCESSED", processedAt: now, lockedAt: null, lockToken: null, nextRetryAt: null, ... } })`. Rejects stale workers with `409 STALE_EVENT_LEASE`.
4. **Failure Fencing (`recordEventFailure`, lines 668–729):** Requires `options.lockToken`, checks `existing.status === "PROCESSING" && existing.lockToken === lockToken`, and executes `updateMany({ where: { id, status: "PROCESSING", lockToken }, data: { status: nextStatus, nextRetryAt, lockedAt: null, lockToken: null, ... } })`. Rejects stale workers with `409 STALE_EVENT_LEASE`.
5. **Orchestration (`processWebhookEvent`, lines 736–763):** Passes `claimed.lockToken`, `claimed.attemptCount`, and `claimed.maxAttempts` into fenced completion/failure calls and returns `{ ok: false, staleLease: true, code: "STALE_EVENT_LEASE", event: null }` cleanly if fenced out.
6. **Attempt-Limit Exhaustion Clearing (lines 576–599):** Conditional `updateMany` marks exhausted rows `FAILED` and clears both `lockedAt: null` and `lockToken: null`.
7. **Manual Retry Clearing (`retryWebhookEvent`, lines 942–956):** Clears `lockedAt: null` and `lockToken: null` upon transitioning back to `RETRY_PENDING`, guarding `lockToken` and expired `lockedAt` when `existing.status === "PROCESSING"`.

**Lease Lifecycle Verdict:** **Sound.** Every transition into `PROCESSING` mints a unique `lockToken`, every exit clears it to `null`, and no stale worker can mutate another worker's lease.

---

## 4. Concurrency and Retry Analysis

- **Simultaneous Claims:** Safe under PostgreSQL row-level locking via `updateMany` CAS (`WHERE id = $1 AND attemptCount < maxAttempts AND maxAttempts = $2 AND (status = 'RECEIVED' OR ...)`). Tested with 5 concurrent stale-snapshot workers → strictly 1 winner, 4 `409 EVENT_ALREADY_PROCESSING`.
- **Expired Lease Recovery:** Reclaims `PROCESSING` rows where `lockedAt IS NULL OR lockedAt <= now - 5m` atomically, issuing a new `lockToken` and incrementing `attemptCount`.
- **Manual Retry Concurrency:** Guards `updateMany` on `{ id, status, attemptCount, maxAttempts }` (plus `lockToken` + expired `lockedAt` when `status === "PROCESSING"`). Tested with 2 concurrent stale-snapshot retries → strictly 1 transition, 1 `409 CONCURRENT_STATE_CHANGE`.
- **Minor Finding (LOW — `meta-webhook.service.js:900–965`):** `retryWebhookEvent()` does not explicitly reject `status === "RECEIVED"` (calling manual retry on an unattempted `RECEIVED` row transitions it to `RETRY_PENDING` with `nextRetryAt: now`). Functionally harmless since workers claim both states.
- **Minor Finding (LOW — `meta-webhook.service.js:967–984`):** The `AuditLog` write after `retryWebhookEvent()` executes outside a `$transaction`, so a transient failure right after `updateMany` would leave the retry queued without an audit row.
- **UNVERIFIED (Runtime PostgreSQL):** Actual PostgreSQL MVCC row-lock contention, `TIMESTAMP(3)` truncation edge cases, and `P2002` retry behavior under real multi-connection load have **not** been tested against a live PostgreSQL server (prohibited in this static phase; should be verified on the disposable database once authorized).

---

## 5. Student Deletion and Transaction Analysis

- **All 4 Meta Relations Checked (`student.service.js:1875–1936`):** `deleteStudent()` counts `metaLeadSubmission`, `metaContactLink`, `metaMessageLog`, and `metaStagedDocument`, blocking permanent deletion with `409 CANNOT_DELETE_STUDENT_WITH_DEPENDENCIES` if any count is `> 0`.
- **Finding (MEDIUM — TOCTOU Race, `student.service.js:1886–1943`):** The 15 dependency count queries and `prisma.student.delete({ where: { id } })` are **not wrapped in a database transaction** (matching the pre-existing pattern in `deleteStudent()`). Under concurrent load, an incoming Meta webhook worker could insert a `MetaContactLink` (`ON DELETE CASCADE`) or `MetaLeadSubmission` / `MetaMessageLog` / `MetaStagedDocument` (`ON DELETE SET NULL`) between the `count()` check and `student.delete()`, causing the newly created `MetaContactLink` to be cascade-deleted.
  - **Pre-migration `P2021` caveat:** `countMetaRelation()` (`lines 1877–1884`) gracefully returns `0` on `P2021` (missing table prior to migration). **Important:** If `deleteStudent()` is later wrapped in `prisma.$transaction()`, `P2021` inside a PostgreSQL transaction aborts the transaction until rollback — so the `$transaction` wrap should be introduced *after* the migration is applied (or drop the `P2021` catch once migrated).

---

## 6. Full Prisma-to-SQL Comparison

Programmatic comparison executed offline across `schema.prisma` and `20261224_phase2b2_meta_integration_foundation/migration.sql`:

| Model / Enum | Columns | Indexes | Composite Uniques | Foreign Keys | Result |
|---|---:|---:|---:|---:|---|
| `MetaIntegrationConfig` | 20 | 1 | 0 | 2 (`SET NULL`) | **MATCH** (note: `updatedAt` SQL default) |
| `MetaWebhookEvent` (incl. `lockToken`) | 21 | 3 | 0 | 1 (`SET NULL`) | **MATCH** (note: `updatedAt` SQL default) |
| `MetaLeadSubmission` | 22 | 4 | 0 | 3 (`SET NULL`) | **MATCH** (note: `updatedAt` SQL default) |
| `MetaContactLink` | 13 | 3 | 1 (`platform, externalUserId`) | 2 (`Student`: `CASCADE`, `Branch`: `SET NULL`) | **MATCH** (note: `updatedAt` SQL default) |
| `MetaMessageLog` | 25 | 4 | 0 | 6 (`SET NULL`) | **MATCH** (note: `updatedAt` SQL default) |
| `MetaStagedDocument` | 23 | 2 | 0 | 6 (`SET NULL`) | **MATCH** (note: `updatedAt` SQL default) |
| 4 New Meta Enums | — | — | — | — | **EXACT MATCH** |
| `Student_phone_idx` | — | 1 | — | — | **EXACT MATCH** |
| `CommunicationChannel.INSTAGRAM` | — | — | — | — | **MATCH** (enum ordering note below) |

- **Existing-Table Compatibility (`MEDIUM` — `migration.sql:60–405`):** Because all 6 tables use `CREATE TABLE IF NOT EXISTS` **without** follow-up `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, if any of those 6 tables *already* existed partially (e.g., created from an earlier draft without `lockToken`), PostgreSQL would silently skip creating missing columns.
  - **Impact:** Zero risk on a fresh/clean database where none of the 6 tables exist yet (expected case). Before running on any target DB, confirm via read-only `information_schema.tables` check that none of the 6 tables pre-exist.
- **Migration Ordering & Rerun Behavior:** Statements are cleanly ordered (`ALTER TYPE` → `Student_phone_idx` → enums → tables → unique/secondary indexes → FK constraints). All statements are idempotent on clean reruns once all 6 tables match this full schema.
- **Undocumented Manual DB Commands:** None required for local/disposable PostgreSQL running as table owner. On cPanel production (where DDL owner `dreamsky_dreamsky` differs from runtime app user `dreamsky_database`), a standard `GRANT ALL PRIVILEGES ON TABLE "MetaIntegrationConfig", "MetaWebhookEvent", "MetaLeadSubmission", "MetaContactLink", "MetaMessageLog", "MetaStagedDocument" TO dreamsky_database;` will be required (already documented in Phase 2B.2 report).

---

## 7. Destructive-Operation & Secret Scan

Automated regex scan on `migration.sql` and Meta source modules:
- `DROP TABLE`, `DROP COLUMN`, `DROP TYPE`, `DROP INDEX`: **0 hits**
- `TRUNCATE`, `DELETE FROM`, `RENAME TO/COLUMN`, `ALTER COLUMN`: **0 hits**
- `UPDATE`, `INSERT INTO` (DML in migration): **0 hits**
- Hardcoded Meta tokens (`EAA...`), DB passwords, production DB names/users, or production URLs: **0 hits**

---

## 8. Test and Validation Results

- **Offline Prisma Validation:** `DATABASE_URL="postgresql://unused:unused@127.0.0.1:1/unused" npx prisma validate --schema=prisma/schema.prisma` → **Valid (exit 0)**.
- **Mocked Backend Test Suite (17 suites):** **107 / 107 passed, 0 failed** (`duration_ms: 1533.44ms`).
  - `phase2b2b-remediation-and-concurrency.test.js`: 6 / 6 passed
  - `phase2b2-meta-durable-foundation.test.js`: 6 / 6 passed
  - `phase2b1-meta-webhook-security.test.js`: 8 / 8 passed
  - `phase2a-whatsapp-click-to-chat.test.js`: 9 / 9 passed
  - 13 existing CRM regression suites (incl. `deletion-protection-phase8b` & `branch-authorization-phase8e`): 78 / 78 passed

---

## 9. Classified Issues Summary

| Severity | Count | Details |
|---|---:|---|
| **CRITICAL** | **0** | None found. |
| **HIGH** | **0** | All prior HIGH gaps from Phase 2B.2A (env-secret consistency, atomic CAS claiming, `lockToken` fencing) are resolved and verified. |
| **MEDIUM** | **2** | (1) `student.service.js:deleteStudent()` counts + delete are not wrapped in a DB transaction (TOCTOU race with concurrent `MetaContactLink` inserts — pre-existing pattern; wrap post-migration). (2) `CREATE TABLE IF NOT EXISTS` would not backfill columns if a partial draft table already existed (confirm tables do not pre-exist before applying migration). |
| **LOW** | **4** | (1) `updatedAt` has SQL `DEFAULT CURRENT_TIMESTAMP` while Prisma uses `@updatedAt` only (6 tables). (2) `CommunicationChannel.INSTAGRAM` sits mid-enum in `schema.prisma` vs. appended in PostgreSQL. (3) `retryWebhookEvent()` allows retrying an unattempted `RECEIVED` event. (4) `retryWebhookEvent()` `AuditLog` write is outside a `$transaction`. |

### Explicitly UNVERIFIED Items (Require Authorized Disposable PostgreSQL Verification)
- Real PostgreSQL MVCC locking & concurrency behavior for `updateMany` CAS claims and `P2002` duplicate handling.
- Execution of `20261224_phase2b2_meta_integration_foundation/migration.sql` (including `ALTER TYPE ... ADD VALUE IF NOT EXISTS 'INSTAGRAM'`) and Prisma Client regeneration (`npx prisma generate`).
- Pre-existence check of the 6 Meta tables in target databases.

---

## 10. Final Disposition

**`PASS WITH GAPS`**

The Phase 2B.2B remediation and migration artifact have **0 CRITICAL** and **0 HIGH** issues, **0 destructive SQL statements**, **0 hard Prisma-to-SQL mismatches**, and **107/107 passing offline tests**. The artifact is **safe for authorized disposable-database migration testing**. Resolve or explicitly accept the 2 `MEDIUM` items (transactional `deleteStudent()` post-migration, and verifying none of the 6 tables pre-exist before applying `migration.sql`) prior to any production deployment.

*STOPPING here as instructed. Awaiting explicit authorization before any database connection or disposable migration.*
