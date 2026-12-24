# DreamSky CRM — Phase 2B.2A
## Pre-Migration Static Safety and Consistency Audit

**Execution Mode:** STRICT READ-ONLY STATIC ANALYSIS & MOCKED VERIFICATION  
**Date:** December 24, 2026  
**Repository:** `/Users/suyogdhakal/Documents/WorkSpace/Projects/eplanetcrm3 2`  
**Audited Artifacts:**
- `Consultancy backend/dream-sky/prisma/schema.prisma`
- `Consultancy backend/dream-sky/prisma/migrations/20261224_phase2b2_meta_integration_foundation/migration.sql`
- `Consultancy backend/dream-sky/src/middlewares/meta-webhook.middleware.js`
- `Consultancy backend/dream-sky/src/controllers/meta-webhook.controller.js`
- `Consultancy backend/dream-sky/src/services/meta-config.service.js`
- `Consultancy backend/dream-sky/src/services/meta-webhook.service.js`
- `Consultancy backend/dream-sky/src/services/student.service.js` (`deleteStudent`)
- `Consultancy backend/dream-sky/src/services/document.service.js` (`deleteDocument`)

**Safety Confirmation:** Zero repository files modified, zero database connections opened, zero SQL executed, zero migrations or `db push` commands run, zero `.env` changes, zero Meta API calls, zero deployments.

---

## Executive Summary & Verdict

| Audit Area | Verdict | Summary |
|---|---|---|
| **1. Prisma & SQL Consistency** | **PASS (minor style/default notes)** | `prisma validate` passes; 0 hard column/type/null/enum/index/FK mismatches across all 6 new models, 4 new enums, 20 FKs, and 24 indexes. |
| **2. Webhook Token / Secret Consistency** | **GAP (HIGH)** | `GET`/`POST /api/webhooks/meta` read **env vars only**, while `MetaIntegrationConfig` & readiness checks also accept DB-stored `encryptedVerifyToken`/`encryptedAppSecret` — risking false `isReady: true`. |
| **3. Event Idempotency** | **PASS WITH MINOR GAPS (LOW–MEDIUM)** | Prefixed global `externalEventId @unique` prevents accidental collisions across current event types, though `@@unique([platform, externalEventId])` vs. global uniqueness needs an explicit contract and `deliveryCount` increment should be atomic (`{ increment: 1 }`). |
| **4. Retry Concurrency & Lease Recovery** | **GAP (HIGH before live workers)** | `claimEventForProcessing()`, `markEventProcessed()`, `recordEventFailure()`, and `retryWebhookEvent()` use non-atomic `findUnique` → `update` without CAS / lease-owner fencing (race conditions under concurrent workers). |
| **5. Relationship & Deletion Safety** | **GAP (MEDIUM)** | `Branch`/`User`/`Document`/`CommunicationLog`/`MetaWebhookEvent` deletions safely `SetNull` (zero audit/staged-doc cascade loss), but `student.service.js:deleteStudent()` does not yet count the 4 new Meta relations (`MetaContactLink` cascades on Student delete). |

**Overall Pre-Migration Recommendation:** **PASS WITH GAPS** — The migration SQL artifact itself is **structurally valid and 100% additive/non-destructive**, with **zero hard Prisma↔SQL mismatches**. However, **2 code-level gaps** (webhook secret single source of truth + atomic CAS event claiming/fencing) and **1 deletion-guard update** (`student.service.js:deleteStudent()`) should be resolved before activating any live webhook worker or Meta configuration UI.

---

## 1. Prisma and SQL Consistency

### 1.1 Offline Prisma CLI Validation
- **Validate command executed (offline, non-routable dummy URL — zero DB connection):**
  ```bash
  DATABASE_URL="postgresql://unused:unused@127.0.0.1:1/unused" npx prisma validate --schema=prisma/schema.prisma
  ```
  - **Result:** `The schema at prisma/schema.prisma is valid 🚀` (exit code `0`).
- **Format check (executed on temporary copy `/tmp/dreamsky_schema_fmt_check.prisma`, original untouched):**
  - Only minor whitespace/alignment diffs exist on `Notification`, `TestBooking`, and relation-type padding on `MetaMessageLog` (`schema.prisma:1338–1343`). Zero structural or syntax issues.

### 1.2 Full Model-by-Model Schema vs. Migration SQL Comparison
Verified programmatically across all 6 new models, 4 new enums, 2 reused enums (`CommunicationDirection`, `DocumentType`), 20 foreign keys, and 24 indexes:

| Item | Prisma Schema | Migration SQL | Status |
|---|---|---|---|
| `MetaPlatform` enum | `FACEBOOK_LEADS, INSTAGRAM_LEADS, INSTAGRAM_DM, WHATSAPP_CLOUD` | Exact match (`migration.sql:12–21`) | **MATCH** |
| `MetaWebhookEventStatus` enum | `RECEIVED, PROCESSING, PROCESSED, RETRY_PENDING, FAILED, IGNORED` | Exact match (`migration.sql:23–34`) | **MATCH** |
| `MetaMessageDeliveryStatus` enum | `QUEUED, SENT, DELIVERED, READ, RECEIVED, FAILED` | Exact match (`migration.sql:36–47`) | **MATCH** |
| `MetaStagedDocumentStatus` enum | `PENDING_REVIEW, REGISTERED, REJECTED` | Exact match (`migration.sql:49–57`) | **MATCH** |
| `CommunicationChannel.INSTAGRAM` | Added (`schema.prisma:106`) | `ALTER TYPE "CommunicationChannel" ADD VALUE IF NOT EXISTS 'INSTAGRAM';` (`migration.sql:6`) | **MATCH (see note 1.3b)** |
| `Student.phone` index | `@@index([phone])` (`schema.prisma:457`) | `CREATE INDEX IF NOT EXISTS "Student_phone_idx" ON "Student"("phone");` (`migration.sql:9`) | **MATCH** |
| `MetaIntegrationConfig` | 20 cols, 1 index, 1 unique (`platform`), 2 FKs | Exact match (`migration.sql:60–103`) | **MATCH (see note 1.3a)** |
| `MetaWebhookEvent` | 20 cols, 3 indexes, 1 unique (`externalEventId`), 1 FK | Exact match (`migration.sql:106–143`) | **MATCH (see note 1.3a)** |
| `MetaLeadSubmission` | 22 cols, 4 indexes, 1 unique (`externalLeadId`), 3 FKs | Exact match (`migration.sql:146–205`) | **MATCH (see note 1.3a)** |
| `MetaContactLink` | 13 cols, 3 indexes, 1 composite unique (`platform, externalUserId`), 2 FKs | Exact match (`migration.sql:208–247`) | **MATCH (see note 1.3a)** |
| `MetaMessageLog` | 25 cols, 4 indexes, 1 unique (`externalMessageId`), 6 FKs | Exact match (`migration.sql:250–341`) | **MATCH (see note 1.3a)** |
| `MetaStagedDocument` | 23 cols, 2 indexes, 1 unique (`externalMediaId`), 6 FKs | Exact match (`migration.sql:344–405`) | **MATCH (see note 1.3a)** |
| **Total Constraints / Indexes** | 20 FKs (20 unique names), 24 indexes/uniques (24 unique names) | Exact match; **0** `DROP`/`TRUNCATE`/`DELETE` statements | **MATCH** |

### 1.3 Minor Drift Notes (Non-Blocking)
- **Note 1.3a (`updatedAt` default):** All 6 new tables specify `"updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP` in SQL, while Prisma uses `@updatedAt` without `@default(now())`. This matches existing DreamSky migration convention (e.g., `Quotation` in `20261222_compliance_vault_and_quotations/migration.sql`) and prevents `NOT NULL` errors on raw SQL inserts, but will appear as a cosmetic diff in `prisma migrate diff` unless `@default(now())` is also added to Prisma's `updatedAt` fields.
- **Note 1.3b (`CommunicationChannel` enum ordering):** In `schema.prisma:102–109`, `INSTAGRAM` sits between `WHATSAPP` and `IN_PERSON`, whereas PostgreSQL's `ALTER TYPE ... ADD VALUE IF NOT EXISTS 'INSTAGRAM'` appends `'INSTAGRAM'` after `'MEETING'`. Functionally harmless (values compare by label, not position), but moving `INSTAGRAM` to the end of the enum in `schema.prisma` aligns schema order with physical PostgreSQL OID order.

---

## 2. Webhook Verification Token & App Secret Consistency

### 2.1 Actual Observed Behavior
| Component | File & Lines | Source Read for `verifyToken` / `appSecret` |
|---|---|---|
| `GET /api/webhooks/meta` | `src/controllers/meta-webhook.controller.js:18–21` | **`process.env.META_WEBHOOK_VERIFY_TOKEN` ONLY** |
| `POST /api/webhooks/meta` (`verifyMetaSignature`) | `src/middlewares/meta-webhook.middleware.js:116–118` | **`process.env.META_APP_SECRET` ONLY** |
| Readiness check (`evaluatePlatformReadiness`) | `src/services/meta-config.service.js:194–202` | `record.encryptedAppSecret \|\| env.META_APP_SECRET` and `record.encryptedVerifyToken \|\| env.META_WEBHOOK_VERIFY_TOKEN` |
| Config upsert & rotation | `src/services/meta-config.service.js:447–455, 556–564` | Persists/rotates DB `encryptedAppSecret` and `encryptedVerifyToken` |
| Internal credential resolver | `src/services/meta-config.service.js:704–716` | Prefers DB `encryptedAppSecret`/`encryptedVerifyToken` with env fallback |

### 2.2 Identified Risk (`HIGH`)
Because `GET` and `POST /api/webhooks/meta` never query `MetaIntegrationConfig`, **DB-stored `encryptedVerifyToken` and `encryptedAppSecret` are currently dead fields for live webhook handling**, yet `evaluatePlatformReadiness()` reports `isReady: true` when only those DB columns are populated (and `process.env.META_APP_SECRET` / `META_WEBHOOK_VERIFY_TOKEN` are unset). That creates a split-brain configuration trap where:
- `GET /api/integrations/meta/readiness` says a platform is **ready**,
- `PUT /api/integrations/meta/config/:platform` allows `isEnabled: true`,
- yet **Meta's `GET` handshake returns `403 WEBHOOK_VERIFY_TOKEN_NOT_CONFIGURED`** and **`POST` returns `503 WEBHOOK_SECRET_NOT_CONFIGURED`**.

### 2.3 Recommended Single Consistent Design
**Use Environment Variables as the single source of truth for the shared global `/api/webhooks/meta` endpoint:**
- `META_APP_SECRET` (env only) → HMAC-SHA256 verification (zero DB round-trip before cryptographic authentication, supports unverified flood rejection without DB load).
- `META_WEBHOOK_VERIFY_TOKEN` (env only) → `GET` subscription challenge verification.
- `MetaIntegrationConfig.encryptedAccessToken` (DB, AES-256-GCM) → per-platform Graph API / Page / WhatsApp tokens (supports live rotation without Passenger restart).
- **Required follow-up fix:** Update `evaluatePlatformReadiness()` to require `env.META_APP_SECRET` and `env.META_WEBHOOK_VERIFY_TOKEN` directly (and either remove or mark `encryptedAppSecret`/`encryptedVerifyToken` as reserved/unused in API docs & responses) so readiness always matches runtime behavior 1:1.

---

## 3. Event Idempotency Analysis

### 3.1 Current Constraint & Key Formats
- `MetaWebhookEvent.externalEventId` has a **global `@unique` constraint** (`schema.prisma:1226`, `migration.sql:127`).
- `extractWebhookEvents()` (`src/services/meta-webhook.service.js:173–284`) constructs keys using explicit namespace prefixes:
  - `FACEBOOK_LEADS` / `INSTAGRAM_LEADS` (Lead Ads): `leadgen:${leadgenId}` (or `${platform}_${field}:sha256:${digest}`)
  - `WHATSAPP_CLOUD` (messages): `wa_msg:${msgId}` (or `wa_msg:sha256:${digest}`)
  - `WHATSAPP_CLOUD` (statuses): `wa_status:${stId}:${stName}:${stTs}` (or `wa_status:sha256:${digest}`)
  - `INSTAGRAM_DM`: `ig_${field}:${mid}` / `ig_${eventType}:${mid}` (or `ig_${eventType}:sha256:${digest}`)
  - Fallback envelope: `${objectType}_envelope:sha256:${digest}`

### 3.2 Evaluation: Global `@unique(externalEventId)` vs. Composite `@@unique([platform, externalEventId])`
- **Is global `@unique` safe today?** **Yes, with the current prefixing scheme**, because `wa_msg:`, `wa_status:`, `ig_`, and `leadgen:` are mutually disjoint across WhatsApp, Instagram DM, and Lead Ads.
- **Edge Case 1 — `FACEBOOK_LEADS` vs. `INSTAGRAM_LEADS` sharing `leadgen:<id>`:** Actually **beneficial** as a global unique key — a single Meta `leadgen_id` represents one unique form submission regardless of whether an upstream payload mislabeled or omitted `platform`.
- **Edge Case 2 — Consistency with `MetaContactLink` & Multi-Tenant Safety:** Composite `@@unique([platform, externalEventId])` aligns with `MetaContactLink` (`@@unique([platform, externalUserId])`) and protects against future key-generator omissions lacking prefixes. **Trade-off:** If a single `leadgen_id` ever arrived with `platform: "fb"` and then `platform: "ig"`, a composite key would allow **2** `MetaWebhookEvent` rows (though `MetaLeadSubmission.externalLeadId @unique` would still prevent duplicate lead submissions).
- **Recommendation:** **Keep global `@unique` on `MetaWebhookEvent.externalEventId`** given the explicit namespace prefixes AND cross-platform `leadgen_id` protection — *or* migrate to `@@unique([platform, externalEventId])` before Phase 2C if you explicitly prefer uniform composite keying (updating `persistSingleEvent()` to query `platform_externalEventId` and replacing `MetaWebhookEvent_externalEventId_key` in `migration.sql`).

### 3.3 Additional Idempotency Catch (`LOW–MEDIUM`)
- **`persistSingleEvent()` (`meta-webhook.service.js:354–364`):** On `P2002`, increments `deliveryCount` via non-atomic read-modify-write:
  ```js
  deliveryCount: (existing.deliveryCount || 1) + 1
  ```
  Under two simultaneous duplicate webhook deliveries, both reads can observe `deliveryCount: 1` and both write `2` (lost count). **Recommended fix:** Use Prisma's atomic `{ increment: 1 }`:
  ```js
  data: { deliveryCount: { increment: 1 }, lastDuplicateAt: now }
  ```

---

## 4. Retry Concurrency and Lease Recovery Audit

### 4.1 Findings in `src/services/meta-webhook.service.js`
| Function | Line Range | Audit Finding | Severity |
|---|---|---|---|
| `claimEventForProcessing()` | `449–528` | **Non-atomic read-then-write (`findUnique` → JS checks → `update({ where: { id } })`).** Two concurrent workers (e.g., overlapping cron runs or two Passenger workers) can both read `RECEIVED` / due `RETRY_PENDING` / expired `PROCESSING`, both pass checks, both compute the same `nextAttempt`, and both execute `processorFn` simultaneously! | **HIGH** |
| `claimEventForProcessing()` lease expiry | `475–481, 493–509` | Logic for reclaiming expired `PROCESSING` leases (`lockAgeMs >= PROCESSING_LEASE_MS`) and halting when `nextAttempt > maxAttempts` is **correct in single-threaded execution**, but vulnerable to the race above under concurrency. | **HIGH (concurrent)** |
| `markEventProcessed()` | `533–549` | **Missing lease-owner fencing:** `update({ where: { id: eventId } })` does not verify `status: "PROCESSING"` and `lockedAt: claimed.lockedAt`. A stale Worker A finishing after Worker B reclaimed an expired lease can overwrite Worker B's state. | **HIGH** |
| `recordEventFailure()` | `555–587` | **Missing lease-owner fencing:** Same issue — reads `existing.attemptCount` and updates by `id` only, risking stale overwrites and miscounted retries when workers overlap. | **HIGH** |
| `retryWebhookEvent()` | `723–805` | **Non-atomic manual retry:** `findUnique` → `update({ where: { id } })` can race against an automated worker transitioning the same event into `PROCESSING` or `PROCESSED` between read and write. | **MEDIUM** |
| `computeNextRetryAt()` | `322–329` | Clean bounded exponential backoff (`[1, 5, 15, 60, 240]` min); returns `null` when `attemptCount >= maxAttempts`. | **PASS** |

### 4.2 Recommended Atomic Fix (Before Phase 2C Live Worker)
1. **Atomic Claim (`updateMany` CAS):** Use a single conditional SQL update matching eligible state (`RECEIVED`, due `RETRY_PENDING`, or stale `PROCESSING` with `lockedAt < now - PROCESSING_LEASE_MS`) AND `attemptCount < maxAttempts`, incrementing `attemptCount: { increment: 1 }` and setting a unique `lockedAt` timestamp (or claim token). Require `count === 1` before invoking `processorFn`.
2. **Lease-Fenced Completion / Failure:** Include `status: "PROCESSING"` and `lockedAt: claimed.lockedAt` in the `where` clause of `markEventProcessed()` and `recordEventFailure()` (`updateMany`), aborting cleanly if `count === 0` (meaning another worker reclaimed the lease).
3. **Atomic Manual Retry:** Guard `retryWebhookEvent()` with `updateMany({ where: { id, status: { in: ["FAILED", "RETRY_PENDING", "RECEIVED"] }, attemptCount: existing.attemptCount }, ... })` (allowing expired `PROCESSING` explicitly), rejecting with `409` if `count === 0`.

---

## 5. Relationship and Deletion Safety Audit

### 5.1 Foreign-Key Deletion Policy Matrix (Verified Across `schema.prisma` & `migration.sql`)
| Child Model | FK Column → Parent | `onDelete` Policy | Risk Assessment |
|---|---|---|---|
| `MetaIntegrationConfig` | `defaultBranchId` → `Branch` | `SET NULL` | Safe — config preserved (readiness naturally flags missing `defaultBranchId`). |
| `MetaIntegrationConfig` | `updatedById` → `User` | `SET NULL` | Safe — config preserved. |
| `MetaWebhookEvent` | `branchId` → `Branch` | `SET NULL` | Safe — webhook audit trail preserved. |
| `MetaLeadSubmission` | `webhookEventId` → `MetaWebhookEvent` | `SET NULL` | Safe — attribution preserved. |
| `MetaLeadSubmission` | `studentId` → `Student` | `SET NULL` | Safe from cascade, **but see Gap 5.2a**. |
| `MetaLeadSubmission` | `branchId` → `Branch` | `SET NULL` | Safe — attribution preserved. |
| `MetaContactLink` | `studentId` → `Student` | **`CASCADE`** | **GAP 5.2a** — silently destroyed if `Student` is hard-deleted. |
| `MetaContactLink` | `branchId` → `Branch` | `SET NULL` | Safe. |
| `MetaMessageLog` | `webhookEventId`, `studentId`, `branchId`, `communicationLogId`, `documentId`, `sentById` | All `SET NULL` | Safe from cascade loss (see Gap 5.2a / 5.2b for unlink awareness). |
| `MetaStagedDocument` | `webhookEventId`, `messageLogId`, `studentId`, `branchId`, `registeredDocumentId`, `reviewedById` | All `SET NULL` | Safe — staged document row & `stagedFileUrl` are never cascade-deleted! |

### 5.2 Specific Deletion Gaps in Existing Services
- **Gap 5.2a — `student.service.js:deleteStudent()` (`lines 1871–1925`) [MEDIUM]:**
  - Checks counts across 11 existing dependencies (`payment`, `commission`, `application`, `document`, `enrollment`, `appointment`, `communicationLog`, `attendanceRecord`, `testScore`, `user`, `recommendationResult`), **but does not yet check the 4 new Meta Student relations**: `metaLeadSubmission`, `metaContactLink`, `metaMessageLog`, `metaStagedDocument`.
  - If a student created solely from a Meta ad/chat (zero legacy records) is permanently deleted, `MetaContactLink` is **cascade-deleted** and `MetaLeadSubmission` / `MetaMessageLog` / `MetaStagedDocument` silently lose their `studentId` link.
  - **Recommended fix:** Add counts for all 4 Meta models to `deleteStudent()`'s dependency guard so clients with Meta history/staged documents cannot be permanently deleted.
- **Gap 5.2b — `document.service.js:deleteDocument()` (`lines 1341–1347`) [LOW / Informational]:**
  - Verified documents and multi-version documents are already blocked (`DOCUMENT_RETENTION_PROTECTED`). Deleting an unverified document leaves `MetaStagedDocument` and `MetaMessageLog` intact with `registeredDocumentId` / `documentId` set to `NULL` (no staged record or encrypted file is lost). Optionally check `metaStagedDocument.count({ where: { registeredDocumentId: id } })` if you want to prevent deleting even unverified documents that originated from WhatsApp.

---

## 6. Database-Independent Tests Executed

All tests ran strictly with mocked Prisma (`require.cache`) and zero database connections:
- `DATABASE_URL="postgresql://unused:unused@127.0.0.1:1/unused" npx prisma validate --schema=prisma/schema.prisma` → **Valid (exit 0)**
- Temporary-copy `prisma format` diff + programmatic Prisma↔SQL schema comparison across all 6 models, 4 new enums, 2 reused enums, 20 FKs, 24 indexes → **0 hard mismatches**
- `NODE_ENV=test node --test` across **14 backend test suites** (`phase2b2`, `phase2b1`, `phase2a`, plus 11 existing CRM regression suites):
  - **74 / 74 passed, 0 failed** (`duration_ms: 1066.78ms`).

---

## 7. Prioritized Recommended Corrections (Before Migration / Phase 2C)

1. **[HIGH — Before Live Webhook Activation]** Unify webhook secret resolution on **environment variables (`META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`)** inside `meta-config.service.js:evaluatePlatformReadiness()` so readiness accurately reflects what `GET`/`POST /api/webhooks/meta` actually validates.
2. **[HIGH — Before Phase 2C Worker]** Upgrade `claimEventForProcessing()`, `markEventProcessed()`, `recordEventFailure()`, and `retryWebhookEvent()` in `meta-webhook.service.js` to use **atomic `updateMany` compare-and-swap + `lockedAt` lease-owner fencing**, and switch `deliveryCount` increment in `persistSingleEvent()` to Prisma `{ increment: 1 }`.
3. **[MEDIUM — Before Phase 2C Live Data]** Add `metaLeadSubmission`, `metaContactLink`, `metaMessageLog`, and `metaStagedDocument` counts to `student.service.js:deleteStudent()`.
4. **[LOW — Cosmetic Schema Hygiene]** Optionally append `INSTAGRAM` at the end of `enum CommunicationChannel` in `schema.prisma` and add `@default(now())` to `updatedAt` on the 6 new models to align cleanly with PostgreSQL physical layout and `migration.sql`.

---

## 8. Database Operations Confirmation

- **Database connections opened:** **0**
- **SQL statements executed:** **0**
- **Migrations / `prisma db push` / `migrate resolve` run:** **0**
- **Repository source or schema files modified during Phase 2B.2A:** **0** (report file only)

---

**Audit Status:** **PASS WITH GAPS** — Migration SQL is structurally valid, strictly additive, and zero-mismatch against Prisma; resolve the 3 code-level gaps listed in Section 7 before enabling live webhook workers or production traffic.
