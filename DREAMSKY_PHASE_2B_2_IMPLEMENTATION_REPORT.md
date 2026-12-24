# DreamSky CRM — Phase 2B.2 Implementation Report
## Durable Meta Integration Foundation

**Date:** December 24, 2026  
**Scope:** Phase 2B.2 ONLY (Additive Prisma Schema & SQL Migration Artifact, AES-256-GCM Encrypted Meta Configuration Service, Durable & Idempotent Webhook Persistence, Bounded Exponential Backoff & Retry Lifecycle, and `SUPER_ADMIN`-Protected `/api/integrations/meta` Management API)  
**Database & External Safety Confirmation:** **ZERO database connections or operations performed.** Migration SQL was authored strictly as a static artifact and NOT executed. Zero Meta Graph API or external network calls were made, zero `.env` files were modified, and zero deployments were executed.

---

## 1. Architecture Discovery

Inspection of `Consultancy backend/dream-sky/` prior to implementation confirmed:
- **Prisma Schema & Migration Conventions (`prisma/schema.prisma`, `prisma/migrations/20261222_compliance_vault_and_quotations/migration.sql`):**
  - PostgreSQL (`prisma-client-js` v7.9.1) uses strictly additive, idempotent SQL migrations (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `ALTER TYPE ... ADD VALUE IF NOT EXISTS`, and `DO $$ BEGIN ... EXCEPTION WHEN duplicate_object THEN NULL; END $$;` foreign-key guards).
  - Existing `Branch`, `User`, `Student`, `Document`, and `CommunicationLog` models use `cuid()` String primary keys and `onDelete: SetNull` / `onDelete: Cascade` relations.
- **Encryption Utility (`src/utils/encryption.util.js`):**
  - Implements AES-256-GCM (`16`-byte random IV + ciphertext + `16`-byte GCM AuthTag) backed by `DOCUMENT_ENCRYPTION_KEY` (`64` hex chars = `32` bytes).
  - **Critical Discovery:** `encryption.util.js:encrypt()` allows an unencrypted buffer fallback when `DOCUMENT_ENCRYPTION_KEY` is omitted in `development` or `test`. For Meta API credentials, an unencrypted fallback is unacceptable — therefore `meta-config.service.js` wraps `resolveEncryptionConfig` with `assertCredentialEncryptionReady()` to **fail closed across ALL environments** (including `development` and `test`).
- **AuditLog & RBAC (`AuditLog`, `src/middlewares/auth.middleware.js`, `src/middlewares/rbac.middleware.js`):**
  - `AuditLog` records `{ actorId, entity, entityId, field, oldValue, newValue, timestamp }`.
  - Protected management routes combine `requireAuth` (fresh DB lookup of `id`, `role`, `status`, `branchId`), `requirePasswordChanged`, and `requireRole("SUPER_ADMIN")`.
- **Retry & Webhook Infrastructure (`src/services/notification.service.js`, `src/middlewares/meta-webhook.middleware.js`):**
  - `notification.service.js` establishes DreamSky's bounded exponential-backoff pattern.
  - Phase 2B.1's `verifyMetaSignature` validates HMAC-SHA256 over `req.rawBody` and sets `req.metaSignatureVerified = true` prior to controller execution.

---

## 2. Files Created and Modified (Phase 2B.2)

### Created Files
| File Path | Purpose |
|---|---|
| `Consultancy backend/dream-sky/prisma/migrations/20261224_phase2b2_meta_integration_foundation/migration.sql` | Strictly additive, idempotent PostgreSQL migration SQL artifact (not executed). |
| `Consultancy backend/dream-sky/src/services/meta-config.service.js` | AES-256-GCM encrypted Meta configuration CRUD, credential rotation, secret fingerprinting, `AuditLog` recording, and offline readiness evaluation. |
| `Consultancy backend/dream-sky/src/services/meta-webhook.service.js` | Multi-platform webhook event extraction, durable idempotent persistence, duplicate delivery counter, bounded retry/backoff state machine, and deep secret/PII redaction. |
| `Consultancy backend/dream-sky/src/controllers/meta-integration.controller.js` | Express HTTP controllers for `/api/integrations/meta/*`. |
| `Consultancy backend/dream-sky/src/routes/meta-integration.routes.js` | `SUPER_ADMIN`-protected router (`requireAuth`, `requirePasswordChanged`, `requireRole("SUPER_ADMIN")`). |
| `Consultancy backend/dream-sky/src/tests/phase2b2-meta-durable-foundation.test.js` | Comprehensive automated test suite covering schema/SQL safety, encryption, rotation, RBAC, durable persistence, idempotency, retries, and redaction. |

### Modified Files
| File Path | Summary of Changes |
|---|---|
| `Consultancy backend/dream-sky/prisma/schema.prisma` | Added 4 additive Meta enums, 6 additive Meta models, non-destructive reverse relation fields on `Branch`/`User`/`Student`/`Document`/`CommunicationLog`, `@@index([phone])` on `Student`, and `INSTAGRAM` on `CommunicationChannel`. |
| `Consultancy backend/dream-sky/src/controllers/meta-webhook.controller.js` | Connected `receiveMetaWebhook` to `metaWebhookService.ingestVerifiedWebhookPayload(...)`, returning `200 OK` only after durable persistence succeeds and `503` if persistence fails. |
| `Consultancy backend/dream-sky/src/routes/index.js` | Mounted `/integrations/meta` (`require("./meta-integration.routes")`). |
| `Consultancy backend/dream-sky/src/tests/phase2b1-meta-webhook-security.test.js` | Updated fail-closed `503` error-code assertion from placeholder `WEBHOOK_PERSISTENCE_NOT_ENABLED` to `WEBHOOK_PERSISTENCE_FAILED` when mocked persistence returns `null`. |

---

## 3. Prisma Schema Changes

1. **Evaluation of Optional Additions (Both Included Additively):**
   - **`Student` `@@index([phone])`:** Included. `Student.phone` previously had no index; indexing it prevents full-table scans during incoming WhatsApp and Lead Ads duplicate matching without altering existing rows.
   - **`CommunicationChannel.INSTAGRAM`:** Included. Approved scope covers Instagram Direct Messaging alongside WhatsApp; adding `INSTAGRAM` to `CommunicationChannel` allows uniform `CommunicationLog` timelines across both messaging channels.
2. **New Additive Enums:**
   - `MetaPlatform`: `FACEBOOK_LEADS`, `INSTAGRAM_LEADS`, `INSTAGRAM_DM`, `WHATSAPP_CLOUD`
   - `MetaWebhookEventStatus`: `RECEIVED`, `PROCESSING`, `PROCESSED`, `RETRY_PENDING`, `FAILED`, `IGNORED`
   - `MetaMessageDeliveryStatus`: `QUEUED`, `SENT`, `DELIVERED`, `READ`, `RECEIVED`, `FAILED`
   - `MetaStagedDocumentStatus`: `PENDING_REVIEW`, `REGISTERED`, `REJECTED`
3. **Six New Additive Models:**
   - **`MetaIntegrationConfig`**: `@unique` on `platform`; `defaultBranchId` FK → `Branch`; encrypted credential columns (`encryptedAccessToken`, `encryptedAppSecret`, `encryptedVerifyToken`), `tokenFingerprint`, `tokenKeyVersion`, `tokenRotatedAt`, `formFieldMappings`, `settings`, `updatedById` FK → `User`; `@@index([defaultBranchId, isEnabled])`.
   - **`MetaWebhookEvent`**: `@unique` on `externalEventId`; `dedupSource` (`EXTERNAL_ID` | `PAYLOAD_HASH`), `status`, `payload`, `deliveryCount`, `lastDuplicateAt`, `attemptCount`, `maxAttempts`, `nextRetryAt`, `lockedAt`, `processedAt`, `lastErrorCode`, `lastErrorMessage`, `branchId` FK → `Branch`; indexes on `(status, nextRetryAt)`, `(platform, status, createdAt)`, `(branchId, createdAt)`.
   - **`MetaLeadSubmission`**: `@unique` on `externalLeadId`; FKs to `MetaWebhookEvent`, `Student`, and `Branch`; attribution columns (`formId`, `campaignId`, `adsetId`, `adId`, `wasDuplicate`, `matchedBy`, `rawFields`); indexes on `(studentId, createdAt)`, `(branchId, platform, createdAt)`, `(formId)`, `(normalizedPhone)`.
   - **`MetaContactLink`**: `@@unique([platform, externalUserId])`; FKs to `Student` (`onDelete: Cascade`) and `Branch`; tracks `lastInboundAt` and `serviceWindowExpiresAt` (24h/7d messaging windows).
   - **`MetaMessageLog`**: `@unique` on `externalMessageId`; FKs to `MetaWebhookEvent`, `Student`, `Branch`, `CommunicationLog`, `Document`, and `User` (`sentById`); tracks `deliveryStatus` and delivery/read timestamps.
   - **`MetaStagedDocument`**: `@unique` on `externalMediaId`; FKs to `MetaWebhookEvent`, `MetaMessageLog`, `Student`, `Branch`, `Document` (`registeredDocumentId`), and `User` (`reviewedById`); supports encrypted WhatsApp document staging (`PENDING_REVIEW` → `REGISTERED` | `REJECTED`).

---

## 4. Migration SQL Summary

Artifact path: `Consultancy backend/dream-sky/prisma/migrations/20261224_phase2b2_meta_integration_foundation/migration.sql`
- 100% additive and idempotent (`IF NOT EXISTS` on all tables/indexes/enum values; `duplicate_object` exception blocks on all types and foreign keys).
- Static test assertion confirmed **zero** `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, or `DELETE FROM` statements exist anywhere in the migration file.
- **Note for Future Authorized Deployment:** On cPanel production PostgreSQL (`dreamsky_DreamSky`), once DDL is executed as owner `dreamsky_dreamsky`, remember to run `GRANT ALL PRIVILEGES ON TABLE "MetaIntegrationConfig", "MetaWebhookEvent", "MetaLeadSubmission", "MetaContactLink", "MetaMessageLog", "MetaStagedDocument" TO dreamsky_database;` followed by `npx prisma generate`.

---

## 5. Encryption Implementation (`meta-config.service.js`)

- **Algorithm & Envelope:** Uses AES-256-GCM from `src/utils/encryption.util.js` (`16`-byte cryptographic random IV + ciphertext + `16`-byte GCM authentication tag), persisted as `"enc:v1:<base64>"`.
- **Universal Fail-Closed Key Enforcement:** `assertCredentialEncryptionReady()` rejects missing, empty, or non-64-hex `DOCUMENT_ENCRYPTION_KEY` values with `503 ENCRYPTION_NOT_CONFIGURED` / `ENCRYPTION_CONFIG_INVALID` across **all** environments (never falling back to plaintext in `development` or `test`).
- **Non-Reversible Fingerprinting & Rotation:** Stores `tokenFingerprint = "sha256:<12-hex>"` (exposing zero characters of the raw token), increments `tokenKeyVersion`, stamps `tokenRotatedAt`, and logs secret-free `AuditLog` snapshots on every upsert and rotation.
- **Internal-Only Decryption Guard:** `resolveDecryptedPlatformCredentials(platform, { internalCaller: true })` throws `403 INTERNAL_ONLY` unless explicitly invoked by internal server workers and is never exposed on any HTTP controller.

---

## 6. Event Persistence and Idempotency Design (`meta-webhook.service.js`)

- **Unverified Guard:** `ingestVerifiedWebhookPayload` throws `401 UNVERIFIED_WEBHOOK_REQUEST` unless `context.signatureVerified === true` (set exclusively by Phase 2B.1's `verifyMetaSignature` HMAC-SHA256 middleware).
- **Deterministic Multi-Platform Extraction:** Splits batched Meta envelopes into discrete events:
  - `page` / `leadgen` → `FACEBOOK_LEADS` or `INSTAGRAM_LEADS` (`platform: "ig"`), `externalEventId = "leadgen:<leadgen_id>"`.
  - `whatsapp_business_account` → `WHATSAPP_CLOUD`, `externalEventId = "wa_msg:<wamid>"` or `"wa_status:<wamid>:<status>:<timestamp>"`.
  - `instagram` → `INSTAGRAM_DM`, `externalEventId = "ig_messages:<mid>"` (or canonical JSON SHA-256 fallback `"<prefix>:sha256:<digest>"` with `dedupSource: "PAYLOAD_HASH"` when external IDs are absent).
- **Auditable Idempotency (Never Silently Discarded):** Duplicate deliveries hit the `@unique` constraint (`P2002`) on `externalEventId`, increment `deliveryCount`, and stamp `lastDuplicateAt` on the existing `MetaWebhookEvent` row without re-triggering downstream creation.
- **Durable HTTP Semantics:** `POST /api/webhooks/meta` returns `200 OK` **only after** Prisma writes succeed. Any database failure returns `503 WEBHOOK_PERSISTENCE_FAILED` so Meta retries delivery.

---

## 7. Retry Architecture

- **Lifecycle States:** `RECEIVED` → `PROCESSING` (5-minute lease on `lockedAt`, `attemptCount + 1`) → `PROCESSED` (terminal) | `RETRY_PENDING` (scheduled backoff) | `FAILED` (terminal after `maxAttempts = 5` or `nonRetryable: true`) | `IGNORED`.
- **Bounded Exponential Backoff (`RETRY_BACKOFF_MINUTES`):** `[1, 5, 15, 60, 240]` minutes across attempts 1–5. Early claim attempts before `nextRetryAt` fail closed with `409 RETRY_BACKOFF_ACTIVE`.
- **Controlled Super Admin Retry:** `retryWebhookEvent` rejects `PROCESSED`/`IGNORED`/active `PROCESSING` events, blocks exhausted events (`5/5`) unless Super Admin explicitly passes `{ extendMaxAttempts: true }` (granting `+1` attempt), enforces a hard ceiling of `HARD_MAX_RETRY_ATTEMPTS = 10`, and writes an `AuditLog` record (`field: "manual_retry_queued"`).

---

## 8. API Endpoints and Authorization

All management routes under `/api/integrations/meta` enforce `requireAuth` + `requirePasswordChanged` + `requireRole("SUPER_ADMIN")` + service-layer `assertSuperAdmin`:

| Method & Path | Purpose | AuthZ |
|---|---|---|
| `GET /api/integrations/meta/config` | List sanitized status & readiness for all 4 Meta platforms | `SUPER_ADMIN` only |
| `GET /api/integrations/meta/config/:platform` | Get sanitized config for one platform | `SUPER_ADMIN` only |
| `PUT /api/integrations/meta/config/:platform` | Create/update platform config & encrypt secrets (blocks enabling incomplete config with `400 INTEGRATION_NOT_READY`) | `SUPER_ADMIN` only |
| `POST /api/integrations/meta/config/:platform/rotate-credentials` | Rotate encrypted credentials, bump `tokenKeyVersion`, log `AuditLog` | `SUPER_ADMIN` only |
| `GET /api/integrations/meta/readiness` | Safe offline readiness & credential-decryptability check (`externalNetworkCallsPerformed: false`) | `SUPER_ADMIN` only |
| `GET /api/integrations/meta/events` | Paginated webhook event ledger (filterable by `platform`, `status`, `eventType`, `failedOnly`) | `SUPER_ADMIN` only |
| `GET /api/integrations/meta/events/:id` | Single event & failed-event inspection with deep secret & PII redaction | `SUPER_ADMIN` only |
| `POST /api/integrations/meta/events/:id/retry` | Controlled manual retry with bounded ceiling & `AuditLog` | `SUPER_ADMIN` only |

---

## 9. Test Results

All tests ran in isolated `NODE_ENV=test` mode with Prisma mocked in `require.cache`:
- **Phase 2B.2 Suite (`src/tests/phase2b2-meta-durable-foundation.test.js`):** **6 / 6 comprehensive multi-assertion tests passed, 0 failed**.
- **Phase 2B.1 Webhook Security Regression (`src/tests/phase2b1-meta-webhook-security.test.js`):** **8 / 8 passed, 0 failed**.
- **Phase 2A WhatsApp Click-to-Chat Regression (`src/tests/phase2a-whatsapp-click-to-chat.test.js`):** **9 / 9 passed, 0 failed**.
- **Existing CRM Regression Suites (`11` suites across Compliance Vault, Quotations, Intake/Section Edit, Visa/Applications, Test Bookings/Petty Cash, Attendance/45-Day Reminders, Payments, Public Site Config, Staff Monitoring, Counselor Productivity, Visa Follow-ups):** **51 / 51 passed, 0 failed**.
- **Total Backend Tests Executed:** **74 / 74 passed, 0 failed**.

---

## 10. Security Findings

1. **Eliminated Dev/Test Plaintext Credential Fallback:** Prevented `encryption.util.js`'s dev/test plaintext fallback from ever applying to Meta credentials via `assertCredentialEncryptionReady()`.
2. **Deep Payload & Error Redaction Verified:** `redactWebhookPayload()` and `sanitizeErrorMessage()` scrub `access_token=...`, `Bearer ...`, `EAA...` tokens, `enc:v1:...` ciphertexts, Lead Ads `field_data` values, message bodies, profile names, phone numbers (`***8877`), and emails (`s***@example.com`).
3. **Premature Enablement Blocked:** `upsertIntegrationConfig` refuses `isEnabled: true` (`400 INTEGRATION_NOT_READY`) unless encryption, webhook secrets, `defaultBranchId`, `accessToken`, and the platform's required identifier (`pageId` / `igAccountId` / `phoneNumberId`) are all present.

---

## 11. Exact Confirmation of Database Operations Performed

- **Database connections opened (local `5432`, disposable `5433`, or production):** **0 (ZERO)**
- **Prisma migration / push / generate commands executed against any database:** **0 (ZERO)**
- **DDL or DML SQL statements executed:** **0 (ZERO)**
- **Production `.env` or live Meta/WhatsApp settings touched:** **0 (ZERO)**

---

## 12. Remaining Gaps and Recommendations (Next Authorized Phases)

1. **Authorized Local Migration & `prisma generate`:** When approved, apply `20261224_phase2b2_meta_integration_foundation/migration.sql` to an authorized disposable/local test database and run `npx prisma generate`.
2. **Phase 2C Platform Processors:** Implement `meta-graph.util.js` (secret-redacted Graph client), `meta-lead-ingestion.service.js` (FB & IG Lead Ads → Front Desk unassigned `LEAD` + phone/email deduplication), `instagram-dm.service.js` (IG DM `MetaContactLink` + 24h/7d reply window), and `whatsapp-cloud.service.js` (inbound WhatsApp leads, delivery statuses, and `MetaStagedDocument` staging review before permanent Compliance Vault registration), plus a cPanel cron worker (`retry-meta-webhooks.js`) to drain `RECEIVED` / due `RETRY_PENDING` events.
3. **Frontend Super Admin Integration Panel:** Add `meta-integrations-panel.tsx` inside Settings for managing toggles, masked credentials, readiness checks, and webhook retry logs.
