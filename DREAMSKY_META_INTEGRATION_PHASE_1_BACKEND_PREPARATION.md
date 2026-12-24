# DreamSky CRM — Meta Integration
## Phase 1: Backend Preparation & Architecture Verification

**Mode:** STRICT READ-ONLY BACKEND INSPECTION & ARCHITECTURE PLANNING  
**Date:** December 24, 2026  
**Repository:** `/Users/suyogdhakal/Documents/WorkSpace/Projects/eplanetcrm3 2`  
**Backend Root:** `Consultancy backend/dream-sky/`  
**Scope:** WhatsApp Business Cloud API (Option A: Click-to-Chat on live number + dedicated secondary API number), Facebook Lead Ads, Instagram Lead Ads, Instagram Direct Messaging, Front Desk lead assignment, and WhatsApp document staging.  
**Safety Confirmation:** Zero files modified, zero database connections/queries executed, zero migrations created, zero credentials exposed, zero Meta accounts or phone numbers touched.

---

## 1. Existing Backend Architecture Findings

All findings below are verified directly from the repository source code.

### 1.1 Entry Point & Process Lifecycle (`src/server.js`, `src/app.js`)
- **HTTP Entry Point:** `Consultancy backend/dream-sky/src/server.js` loads `dotenv` (`override: false`), imports `app` (`src/app.js`) and `prisma` (`src/prisma`), starts Express on `process.env.PORT || 5000`, optionally starts `notification.poller` (`ENABLE_NOTIFICATION_POLLER === "true"`), and registers `SIGTERM`/`SIGINT` graceful shutdown handlers.
- **Startup Fail-Closed Security Validation (`src/app.js`, lines 18–28):** Before any route or Prisma client loads, `app.js` validates:
  1. `resolveEnvironment(process.env)` (`src/config/environment.js`) — requires explicit `NODE_ENV`.
  2. `createCorsMiddleware(process.env)` (`src/config/cors.js`) — strict origin allowlist.
  3. `validateJwtConfig(process.env)` (`src/utils/jwt.util.js`).
  4. `validateEncryptionConfig(process.env)` (`src/utils/encryption.util.js`) — requires 64-hex-char (32-byte) `DOCUMENT_ENCRYPTION_KEY` in staging/production.
  5. `validateDatabaseUrl(...)` (`src/config/index.js`) — blocks unconfigured or unsafe DB URLs.

### 1.2 Verified Express Middleware Registration Order (`src/app.js`, lines 35–96)
| Order | Line(s) | Middleware | Impact on Meta Integration |
|---:|---:|---|---|
| 1 | 35 | `app.set("trust proxy", 1)` | Ready for cPanel/LiteSpeed reverse proxy & HTTPS. |
| 2 | 38 | `app.use(helmet())` | Compatible with JSON API & webhook endpoints. |
| 3 | 40 | `app.use(corsSetup.middleware)` | **Verified safe for Meta webhooks:** `src/config/cors.js` (lines 147, 157) passes requests with no `Origin` header (`undefined`/`null`/`""`) straight through via `next()`. |
| 4 | 42–54 | `app.use(["/api", "/"], limiter)` | **Gap:** Global `1000 req / 15 min` per IP skips only `/auth/login` and `/auth/refresh`. Meta webhook bursts share Meta egress IPs and should be excluded from this limiter in favor of a dedicated webhook limiter. |
| 5 | 57 | `app.use(express.json({ limit: "50mb" }))` | **Critical Gap:** Parses JSON **without** preserving `req.rawBody`. Breaks Meta `X-Hub-Signature-256` HMAC-SHA256 verification. |
| 6 | 58 | `app.use(express.urlencoded({ extended: true }))` | Standard form parsing. |
| 7 | 61–62 | `app.use(apiMutationGate)` | In `production`/`development`, allows mutations normally. In `API_READ_ONLY_MODE=true`, returns `503` (safe; Meta retries). In `NODE_ENV=test`, blocks POSTs unless disposable session is authorized (important for HTTP tests). |
| 8 | 65 | `app.use(["/api", "/"], router)` | Mounts `src/routes/index.js`. Note dual-mount on both `/api` and `/`! |
| 9 | 68–70 | 404 Handler | Returns `{ success: false, message: "Route not found" }`. |
| 10 | 76–96 | Global Error Handler | Standard `{ success: false, code, message }`; hides stack traces outside `development`. |

### 1.3 Existing Webhook, Auth, Routing & Model State
- **Existing Webhook Routes:** **None.** A codebase grep across `Consultancy backend/dream-sky/src/` confirmed zero webhook routes, zero `rawBody` hooks, and zero Meta/WhatsApp API clients exist today.
- **Authentication & RBAC (`src/middlewares/auth.middleware.js`, `src/middlewares/rbac.middleware.js`):**
  - `requireAuth` validates JWT Bearer token and performs a fresh DB lookup (`id`, `role`, `status`, `branchId`), failing closed if inactive or missing.
  - `requireRole(...allowedRoles)` enforces the 7 `Role` enum values: `SUPER_ADMIN`, `BRANCH_ADMIN`, `COUNSELOR`, `FRONT_DESK`, `TEACHER`, `REFERRAL_AGENT`, `STUDENT`.
- **Unified Lead/Student Model (`prisma/schema.prisma`, lines 318–361; `src/services/student.service.js`):**
  - Leads and Students share the `Student` table (`currentStage: LEAD | PROSPECT` = Lead).
  - `Student.source` is `String?` (already accepts `"facebook"`, `"instagram"`, `"whatsapp"`, `"instagram_dm"` with zero enum migration).
  - **CRITICAL BRANCH-SCOPING FINDING (`student.service.js`, lines 488–517 & 2569–2573; `followup.service.js`, lines 147–150):** Unassigned leads (`assignedCounselorId: null`) are visible to `FRONT_DESK` and `BRANCH_ADMIN` **ONLY** when `academicBackground.branchId` is populated with their branch ID. When `createStudent(data, null)` is called from a system/webhook context (`currentUser = null`), it skips user-branch injection — therefore **webhook lead ingestion MUST explicitly inject `academicBackground.branchId = defaultBranchId`**.
  - **Null Email Resilience (`student.service.js`, lines 541–554):** Live PostgreSQL may still enforce `NOT NULL` on `Student.email` (`P2011`). `createStudent()` already catches `P2011` and falls back to `lead.<uuid>@no-email.internal`, and `checkDuplicateStudent()` already ignores `@no-email.internal`.
- **Communication Logs (`CommunicationLog`, `src/services/followup.service.js`, `src/validators/followup.validator.js`):**
  - `CommunicationChannel` enum ALREADY includes `WHATSAPP` (`EMAIL | PHONE | WHATSAPP | IN_PERSON | MEETING`).
  - `CommunicationDirection` enum ALREADY includes `INBOUND | OUTBOUND`.
  - `followup.service.js` currently sends real external delivery only for `EMAIL`; `WHATSAPP` is logged in DB only.
- **Notifications (`Notification`, `NotificationTemplate`, `src/services/notification.service.js`):**
  - `NotificationChannel` enum ALREADY includes `WHATSAPP` (`IN_APP | EMAIL | SMS | WHATSAPP | PUSH`).
  - `sendNotification()` supports `IN_APP` + `EMAIL` with compare-and-swap retry tracking.
- **Documents & Encryption (`src/services/document.service.js`, `src/utils/encryption.util.js`, `src/utils/storage.util.js`):**
  - AES-256-GCM buffer encryption (`encrypt`/`decrypt`) + path-traversal-safe disk storage (`saveFile`/`readFile`/`deleteFile`) + optional Sharp image compression + full Compliance Vault (`Document`, `DocumentVersion`).
- **Audit Logging (`AuditLog`, `src/services/audit.service.js`):**
  - `AuditLog` (`actorId`, `entity`, `entityId`, `field`, `oldValue`, `newValue`, `timestamp`) is already used by `site-config.service.js`, `student.service.js`, `document.service.js`, and `visa.service.js`.

---

## 2. Exact Webhook Middleware Requirements

To securely support Meta's unified webhook endpoint (`GET` + `POST /api/webhooks/meta`), the following exact middleware behavior is required:

### 2.1 Raw Request-Body Preservation (for `X-Hub-Signature-256`)
In `src/app.js`, update `express.json()` so raw UTF-8 bytes are captured **before** JSON parsing, scoped specifically to webhook paths (avoiding extra memory overhead on 50 MB CRM requests):
```js
app.use(express.json({
  limit: "50mb",
  verify: (req, _res, buf) => {
    if (req.originalUrl && req.originalUrl.includes("/webhooks/meta")) {
      req.rawBody = buf;
    }
  },
}));
```
*(Note: Because `src/app.js` mounts `router` on both `["/api", "/"]`, checking `req.originalUrl.includes("/webhooks/meta")` works for both `/api/webhooks/meta` and `/webhooks/meta`.)*

### 2.2 Rate Limiter Carve-Out
In `src/app.js`, add `req.path.includes("/webhooks/meta")` to the global `limiter.skip` predicate and attach a dedicated webhook rate limiter on `meta-webhook.routes.js` (e.g., `600 req / min` or IP-tolerant bursts) so legitimate Meta webhook surges never trigger `429` and cause Meta to pause subscriptions.

### 2.3 GET Webhook Verification Handshake (`GET /api/webhooks/meta`)
- **No `requireAuth`** (Meta calls this unauthenticated).
- Read `req.query["hub.mode"]`, `req.query["hub.verify_token"]`, `req.query["hub.challenge"]`.
- Resolve configured `META_WEBHOOK_VERIFY_TOKEN` (from env or encrypted `MetaIntegrationConfig`). Fail closed (`403`) if unconfigured.
- Verify `hub.mode === "subscribe"` and compare `hub.verify_token` using `crypto.timingSafeEqual()` (length-checked first).
- Return `200 text/plain` with raw `hub.challenge` (NOT JSON!). Return `403` on mismatch.

### 2.4 POST Signature Verification Middleware (`verifyMetaSignature`)
- **No `requireAuth`** (authenticated strictly via cryptographic HMAC-SHA256 signature).
- Require `X-Hub-Signature-256` header starting with `sha256=` and non-empty `req.rawBody` Buffer.
- Resolve `META_APP_SECRET` (server-side env / encrypted config). Fail closed (`500`/`401`) if missing.
- Compute `expected = "sha256=" + crypto.createHmac("sha256", appSecret).update(req.rawBody).digest("hex")`.
- Compare `Buffer.from(signatureHeader)` vs `Buffer.from(expected)` with `crypto.timingSafeEqual()`.
- On any missing/malformed/mismatched signature: log safe metadata only (timestamp, IP, path — **never** log `appSecret`, computed HMAC, or raw auth tokens) and return `401 { success: false, code: "INVALID_WEBHOOK_SIGNATURE" }`.

---

## 3. Existing Reusable Components

| Component | Source File | Direct Reuse in Meta Integration |
|---|---|---|
| **Phone Digit Normalizer & Duplicate Checker** | `src/services/student.service.js` (`normalizePhoneDigits`, `checkDuplicateStudent`, lines 2520–2636) | Extract into shared `src/utils/phone.util.js` (adding E.164 / `+977` support) and reuse for WhatsApp, FB Lead Ads, and IG Lead Ads deduplication. |
| **Lead Creation & `P2011` Email Fallback** | `src/services/student.service.js` (`createStudent`, lines 413–570) | Create unassigned Front Desk `LEAD` records with `source` and `academicBackground.branchId` safely. |
| **Communication Logs** | `src/services/followup.service.js` (`createFollowUp`) & `CommunicationLog` | Log outbound Click-to-Chat clicks and inbound/outbound WhatsApp Cloud API messages (`channel: "WHATSAPP"`). |
| **In-App Notifications** | `src/services/notification.service.js` (`sendNotification`) | Alert `FRONT_DESK`, `SUPER_ADMIN`, `BRANCH_ADMIN`, and assigned `COUNSELOR` on new social leads, incoming WhatsApp/IG DMs, and staged WhatsApp documents. |
| **AES-256-GCM Encryption** | `src/utils/encryption.util.js` (`encrypt`, `decrypt`) | Encrypt Meta System User / Page / WhatsApp tokens at rest AND encrypt staged WhatsApp documents on disk. |
| **Encrypted File Storage** | `src/utils/storage.util.js` (`saveFile`, `readFile`, `deleteFile`) | Store staged WhatsApp media under `staging/whatsapp/...enc` with existing path-traversal protection. |
| **Compliance Document Vault** | `src/services/document.service.js` (`uploadDocument`) | Called directly when Front Desk/Counselor approves a staged WhatsApp document for permanent registration. |
| **Audit Logging** | `AuditLog` model & `src/services/audit.service.js` | Record every Meta config/token update, webhook retry, staged document approval/rejection, and outbound WhatsApp send. |
| **Admin Config Pattern** | `src/services/site-config.service.js` | Model for cached, `SUPER_ADMIN`-gated config management. |

---

## 4. Missing Components & Identified Gaps

1. **No Raw Body Capture in `src/app.js`:** `express.json()` currently discards raw bytes — mandatory prerequisite for `X-Hub-Signature-256`.
2. **Global Rate Limiter Covers All Routes (`src/app.js`):** No exclusion or dedicated limiter for `/webhooks/meta`.
3. **No Shared E.164 / Nepal Phone Normalization Utility:** `normalizePhoneDigits` is currently private inside `student.service.js` and only slices the last 10 digits (it does not produce E.164 `97798XXXXXXXX` for `wa.me` or WhatsApp Cloud API `to` fields).
4. **No Encrypted Integration Credential Store:** `site-config.service.js` stores public booleans in `AuditLog`, which is NOT suitable for sensitive Meta tokens. A dedicated `MetaIntegrationConfig` table (or encrypted credential helper) is needed.
5. **No Webhook Idempotency / Retry Ledger:** No `MetaWebhookEvent` table exists to deduplicate Meta retries (`leadgen_id`, `wamid`, `mid`) or recover from Passenger cold-starts / transient Graph API errors.
6. **No Multi-Touch Attribution or External Contact Mapping:** `Student` has only a single `source` string and no `whatsappWaId` / `instagramIgsid` mapping (`MetaLeadSubmission` + `MetaContactLink` needed).
7. **No WhatsApp Document Staging Layer:** `Document` records immediately enter the student's permanent Compliance Vault. Approved Decision #5 requires a staging table (`MetaStagedDocument`) + encrypted staging storage before permanent registration.
8. **No `INSTAGRAM` Value in `CommunicationChannel` Enum:** `WHATSAPP` exists, but logging Instagram DMs in `CommunicationLog` will need an additive `ALTER TYPE "CommunicationChannel" ADD VALUE IF NOT EXISTS 'INSTAGRAM'` (or storing IG DM messages in `MetaMessageLog`).
9. **No Meta Graph API HTTP Client Wrapper:** Backend has no `axios`/`got` dependency in `package.json`, though Node 20 (live on cPanel) includes native `fetch()`. A thin `src/utils/meta-graph.util.js` wrapper using native `fetch()` with timeouts, safe error redaction (never leaking `access_token`), and retryable status detection is needed.

---

## 5. Recommended Implementation Architecture

### 5.1 Unified Ingestion & Messaging Flow
- **Single Verified Entry Point:** `GET/POST /api/webhooks/meta` routes by `payload.object`:
  - `object === "page"` → `leadgen` events → `meta-lead-ingestion.service.js` (fetches `GET /{leadgen_id}?fields=...,platform` → routes `platform === "ig"` to `source: "instagram"`, `platform === "fb"` to `source: "facebook"`).
  - `object === "instagram"` → `messages` / `messaging_referrals` events → `instagram-dm.service.js` (matches `MetaContactLink` by `IGSID`, creates/updates lead with `source: "instagram_dm"`, logs message, notifies Front Desk / Counselor, respects 24h / 7d ad-referral reply window).
  - `object === "whatsapp_business_account"` → `messages` & `statuses` events → `whatsapp-cloud.service.js`:
    - `statuses`: updates `MetaMessageLog.deliveryStatus` (`SENT` → `DELIVERED` → `READ` / `FAILED`).
    - `messages`: matches `Student` by normalized E.164 / last-10-digit phone or `MetaContactLink`; if unmatched, creates `LEAD` (`source: "whatsapp"`, `assignedCounselorId: null`, `academicBackground.branchId: defaultBranchId`); logs `INBOUND` `CommunicationLog (channel: "WHATSAPP")`; notifies Front Desk (or assigned Counselor if existing student).
    - **Media messages (`document` / `image`):** immediately fetches temporary media URL (`GET /{media_id}`, expires in 5 min), downloads binary (enforcing max 15 MB & allowed MIME types), encrypts via `encryption.util.js`, writes to `staging/whatsapp/...enc` via `storage.util.js`, and creates a `MetaStagedDocument (status: "PENDING_REVIEW")` row. Front Desk/Counselor previews, selects `DocumentType` + optional expiry metadata, and clicks **Approve & Register** (which invokes `document.service.js:uploadDocument()` and deletes the staging file) or **Reject/Discard**.

### 5.2 Front Desk Lead Assignment & Duplicate Prevention
- **Front Desk Default Routing (Approved Decision #4):** All newly created Meta leads are created with `currentStage: "LEAD"`, `academicBackground.leadStage: "NEW"`, `assignedCounselorId: null`, and `academicBackground.branchId: config.defaultBranchId` (falling back to the primary active `Branch`), plus an `IN_APP` notification to active `FRONT_DESK` users in that branch (and `SUPER_ADMIN`).
- **Strict Duplicate Prevention:**
  1. Event-level idempotency via `MetaWebhookEvent.externalEventId @unique`.
  2. Lead/Student matching priority: normalized phone (E.164 & last-10-digit) → lowercase email (excluding `@no-email.internal`) → `MetaContactLink (platform, externalUserId)`.
  3. On match: **never** create a duplicate `Student`; record `MetaLeadSubmission (wasDuplicate: true)` + append `INBOUND` `CommunicationLog` + notify the existing assigned Counselor (or Front Desk if unassigned).

### 5.3 Token Storage, Rotation & Retry Handling
- **At-Rest Encryption:** Store `encryptedAccessToken` in `MetaIntegrationConfig` encrypted with AES-256-GCM (`encryption.util.js`), encoded as Base64; decrypt only in memory immediately before Graph API calls.
- **Rotation:** Super Admin can rotate System User / Page / WhatsApp tokens via `PUT /api/integrations/meta/config/:platform` without restarting Passenger, with every rotation logged to `AuditLog` (recording masked fingerprint only, never plaintext).
- **Fast Ack + Retry:** Persist `MetaWebhookEvent` immediately and respond `200 OK` fast so Meta never times out; failed events (`status: "FAILED"`, `retryCount < 5`) are retried via a cPanel-safe cron script (`src/scripts/retry-meta-webhooks.js`) and manual **Retry** button in Super Admin settings.

### 5.4 Additive Database Models (Planned for Later Migration Phase — NOT Created Now)
- `MetaIntegrationConfig` (per-platform encrypted config, `defaultBranchId`, `isEnabled`, `formFieldMappings Json?`)
- `MetaWebhookEvent` (idempotency & retry log, `externalEventId @unique`)
- `MetaLeadSubmission` (ad/form attribution linked to `Student`)
- `MetaContactLink` (`(platform, externalUserId)` unique mapping to `Student`)
- `MetaMessageLog` (`externalMessageId @unique`, delivery statuses, linked to `Student` / `CommunicationLog`)
- `MetaStagedDocument` (WhatsApp staging queue: `status: PENDING_REVIEW | REGISTERED | REJECTED`, `stagedFileUrl`, `mimeType`, `fileSize`, `studentId?`, `registeredDocumentId?`, `reviewedById?`)
- Optional additive index on `Student(phone)` and additive enum value `CommunicationChannel.INSTAGRAM`.

---

## 6. Exact Files Requiring Modification in Phase 2+

### Backend Files to Modify (Existing)
| File | Exact Change Required | Phase |
|---|---|---|
| `Consultancy backend/dream-sky/src/app.js` | Add `verify` callback to `express.json()` to capture `req.rawBody` on `/webhooks/meta`; skip `/webhooks/meta` in global `limiter`. | Phase 2 (Webhook Prep) |
| `Consultancy backend/dream-sky/src/routes/index.js` | Mount `/webhooks/meta` and `/integrations/meta` routers. | Phase 2 |
| `Consultancy backend/dream-sky/src/services/student.service.js` | Import shared `normalizePhoneDigits` from `src/utils/phone.util.js` (zero behavior change to existing callers). | Phase 2 |
| `Consultancy backend/dream-sky/prisma/schema.prisma` | Add the 6 strictly additive Meta tables + optional `Student(phone)` index + `INSTAGRAM` enum value (when DB migration phase is authorized). | Phase 2B / DB Phase |

### Backend Files to Create (New)
- `src/utils/phone.util.js` (E.164 + Nepal `+977` normalizer, `buildWhatsAppClickToChatUrl`)
- `src/utils/meta-graph.util.js` (native `fetch` Graph API client with timeout & secret-safe error handling)
- `src/middlewares/meta-webhook.middleware.js` (`verifyMetaSignature` HMAC-SHA256 + dedicated webhook rate limiter)
- `src/services/meta-config.service.js` (encrypted token CRUD + masking + `AuditLog`)
- `src/services/meta-webhook.service.js` (GET verification, POST event persistence, idempotency, dispatcher, retries)
- `src/services/meta-lead-ingestion.service.js` (FB & IG Lead Ads fetch, mapping, dedup, Front Desk lead creation)
- `src/services/instagram-dm.service.js` (IG DM ingestion, `IGSID` contact linking, 24h/7d window tracking)
- `src/services/whatsapp-cloud.service.js` (WA Cloud API inbound/outbound messages, delivery statuses, media staging + approval bridge into `document.service.js`)
- `src/controllers/meta-webhook.controller.js` & `src/routes/meta-webhook.routes.js`
- `src/controllers/meta-integration.controller.js` & `src/routes/meta-integration.routes.js`
- `src/scripts/retry-meta-webhooks.js` (cPanel-safe cron retry & fallback sync)

### Frontend Files (Strictly Deferred to Phase 4 / Respective UI Phases — Zero Frontend Changes in Phase 1)
- Phase 4 (WhatsApp Click-to-Chat): `eplanetdashboard/src/lib/whatsapp.ts`, `src/features/students/components/whatsapp-message-dialog.tsx`, `src/features/students/student-profile-page.tsx`, `src/types/index.ts`, `src/features/leads/components/lead-filters.tsx`, `src/features/leads/components/lead-form-dialog.tsx`.
- Admin/Staging UI (subsequent phases): `src/features/settings/components/meta-integrations-panel.tsx`, WhatsApp Staged Documents review tab/panel.

---

## 7. Security Considerations

1. **Strict Secret Isolation:** `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, and all Page/System User/WhatsApp tokens remain backend-only. Never return plaintext tokens in any API response; strip `access_token=...` query parameters from any logged URL or error message.
2. **Cryptographic Webhook Integrity:** Reject any `POST /api/webhooks/meta` missing a valid `X-Hub-Signature-256` computed over exact `req.rawBody` bytes using `crypto.timingSafeEqual()`.
3. **RBAC Enforcement:**
   - `SUPER_ADMIN` only: manage Meta tokens, App config, webhook toggles, and manual event retries (`/api/integrations/meta/config`, `/events`).
   - `SUPER_ADMIN`, `BRANCH_ADMIN`, `FRONT_DESK`, `COUNSELOR`: branch/assignment-scoped WhatsApp actions and staged document review (using existing `assertStudentAuthorization` / `resolveStudentBranchId` rules).
   - `TEACHER`, `STUDENT`, `REFERRAL_AGENT`: strictly `403 INSUFFICIENT_ROLE` on all Meta integration endpoints.
4. **Malicious Media Protection (WhatsApp Document Staging):** Validate MIME type + file extension + max byte size (15 MB) **before** writing to disk; store encrypted (`.enc`) outside `public_html`; never execute or serve staged files inline without `Content-Disposition` / safe MIME headers.
5. **Audit Trail:** Every token rotation, integration toggle, outbound WhatsApp message, and staged document approval/rejection creates an `AuditLog` entry.

---

## 8. Testing Strategy

All backend tests will follow the existing `node --test` pattern with mocked Prisma in `require.cache` (zero live DB dependency):
1. **Webhook Security Unit & HTTP Tests:**
   - `GET /api/webhooks/meta`: valid `hub.verify_token` → `200 text/plain` challenge; wrong token or missing mode → `403`.
   - `POST /api/webhooks/meta`: valid `X-Hub-Signature-256` over raw body → `200`; tampered body, wrong secret, or missing header → `401 INVALID_WEBHOOK_SIGNATURE`.
2. **Idempotency & Deduplication Tests:**
   - Replaying the same `leadgen_id`, `wamid`, or `mid` twice processes once and ignores the duplicate.
   - Phone normalization matches `+977 9801234567`, `9779801234567`, `09801234567`, and `980-123-4567` to the same existing `Student` without creating a duplicate.
   - Existing `Student` receives `INBOUND` `CommunicationLog` + `MetaLeadSubmission(wasDuplicate: true)` while preserving original `Student.source`.
3. **Front Desk Assignment & Branch Scoping Tests:**
   - New Meta leads set `assignedCounselorId: null` and `academicBackground.branchId = defaultBranchId`, verified visible to `FRONT_DESK` of that branch and hidden from other branches.
   - Blank-email leads handle PostgreSQL `P2011` fallback cleanly.
4. **WhatsApp Document Staging Tests:**
   - Inbound media webhook downloads mocked binary, encrypts with `encryption.util.js`, writes to `staging/whatsapp/...`, creates `MetaStagedDocument (PENDING_REVIEW)`, and does NOT appear in `Document` until approved.
   - Approval calls `document.service.js:uploadDocument()` and cleans up staging file; rejection deletes staging file and marks `REJECTED`.
5. **RBAC & Secret Redaction Tests:**
   - `COUNSELOR` / `FRONT_DESK` / `STUDENT` receive `403` on `/api/integrations/meta/config`.
   - Config `GET` response never contains plaintext token strings.

---

## 9. Potential Risks & Backward Compatibility Considerations

| Risk | Backward Compatibility Impact | Mitigation |
|---|---|---|
| **Modifying `express.json()` in `src/app.js`** | All existing CRM endpoints rely on `express.json({ limit: "50mb" })`. | Scope `req.rawBody` assignment strictly to `/webhooks/meta` so existing routes have zero memory or behavior change. |
| **Dual Route Mounting (`app.use(["/api", "/"], router)`)** | Existing routes work under both `/api/...` and `/...`. | Ensure `verify` hook and rate-limiter skip match both `/api/webhooks/meta` and `/webhooks/meta`. |
| **Unassigned Leads Invisible to Front Desk** | Front Desk queries filter unassigned leads by `academicBackground.branchId`. | Require `defaultBranchId` on `MetaIntegrationConfig` (with active-branch fallback) and fail/alert if no active branch exists. |
| **cPanel Passenger Cold Starts & 5-Min Media URL Expiry** | Slow webhook responses cause Meta retries; delayed media fetches fail after 5 minutes. | Acknowledge webhooks quickly; download media immediately on webhook receipt (with 10s timeout) and log retryable failures. |
| **Zero Impact on Live Production Data** | Existing `Student`, `Document`, `CommunicationLog`, `Notification` rows must remain untouched. | All future schema changes are 100% additive (new tables + nullable columns + `IF NOT EXISTS`), with `pg_dump` backup and `GRANT ALL PRIVILEGES ... TO dreamsky_database` on deploy. |

---

## 10. Clear Phase 2 Implementation Plan (Awaiting Approval)

Aligned with your approved execution order (**Phase 4 Click-to-Chat first**, followed by Meta backend foundation & webhook integrations):

### Step 2A — Immediate Value (Approved Order: Phase 4 WhatsApp Click-to-Chat — Zero Meta Approval, Zero DB Migration)
1. Create shared phone normalizer (`Consultancy backend/dream-sky/src/utils/phone.util.js` + `eplanetdashboard/src/lib/whatsapp.ts`) supporting Nepal `+977` defaults and international E.164 numbers.
2. Add `'whatsapp'` to frontend `LeadSource` (`types/index.ts`, `lead-filters.tsx`, `lead-form-dialog.tsx`).
3. Build `WhatsAppMessageDialog` (consultancy templates + editable message + dynamic tokens) and add the green **WhatsApp** button to `StudentProfilePage` (and Leads table) that opens `wa.me/...` and automatically logs an `OUTBOUND` `CommunicationLog` (`channel: "WHATSAPP"`).
4. Add Vitest unit tests + verify `tsc -b && vite build`.

### Step 2B — Backend Webhook Security & Foundation (Preparation for FB Lead Ads, IG Lead Ads/DM, WA Cloud API)
1. Update `src/app.js` (`req.rawBody` capture on `/webhooks/meta` + rate-limiter carve-out) and create `src/middlewares/meta-webhook.middleware.js` (`verifyMetaSignature`).
2. Add strictly additive Prisma schema & idempotent SQL migration for `MetaIntegrationConfig`, `MetaWebhookEvent`, `MetaLeadSubmission`, `MetaContactLink`, `MetaMessageLog`, and `MetaStagedDocument` (applied to local test DB only until approved for production).
3. Implement `meta-config.service.js`, `meta-webhook.service.js`, `meta-graph.util.js`, and `/api/webhooks/meta` + `/api/integrations/meta` routes.
4. Run full `node --test` unit & HTTP security/RBAC test suite.

### Step 2C — Platform Rollout (Subsequent Authorized Phases)
- **FB + IG Lead Ads ingestion** (`meta-lead-ingestion.service.js` → Front Desk unassigned `LEAD` creation + dedup).
- **Instagram DM ingestion** (`instagram-dm.service.js` → `MetaContactLink` + 24h/7d window handling).
- **WhatsApp Cloud API (Option A dedicated secondary number)** (`whatsapp-cloud.service.js` → inbound leads, delivery statuses, and `MetaStagedDocument` staging/review workflow).

---

PASS WITH GAPS — Specific prerequisites must be resolved.
