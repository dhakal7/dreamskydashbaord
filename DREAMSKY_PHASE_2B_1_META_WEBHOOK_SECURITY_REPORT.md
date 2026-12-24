# DreamSky CRM — Phase 2B.1 Implementation Report
## Meta Webhook Security & Backend Foundation

**Date:** December 24, 2026  
**Scope:** Phase 2B.1 ONLY (Raw Body Preservation, Webhook Rate Limiting, HMAC-SHA256 `X-Hub-Signature-256` Verification, GET Challenge Verification, & Safe Fail-Closed Route Preparation)  
**Safety Confirmation:** Zero Prisma schema changes, zero database migrations, zero database connections/queries, zero frontend modifications, zero Meta API calls, zero production `.env` edits, and zero deployments.

---

## 1. Files Modified and Created (Phase 2B.1)

### Created Files
| File Path | Purpose |
|---|---|
| `Consultancy backend/dream-sky/src/middlewares/meta-webhook.middleware.js` | Scoped `captureMetaWebhookRawBody` hook, `isMetaWebhookRequest` matcher, constant-time `timingSafeStringEqual`, dedicated `createMetaWebhookRateLimiter` / `metaWebhookRateLimiter`, `verifyMetaSignature` HMAC-SHA256 middleware, and secret-free security logger. |
| `Consultancy backend/dream-sky/src/controllers/meta-webhook.controller.js` | `verifyMetaWebhook` (`GET` subscription challenge handler) and `receiveMetaWebhook` (`POST` fail-closed `503` gate pending Phase 2B.2 durable persistence). |
| `Consultancy backend/dream-sky/src/routes/meta-webhook.routes.js` | Dedicated Meta webhook router applying `metaWebhookRateLimiter` to `GET /` and `verifyMetaSignature` + `receiveMetaWebhook` to `POST /`. |
| `Consultancy backend/dream-sky/src/tests/phase2b1-meta-webhook-security.test.js` | Automated isolated unit & HTTP security test suite (8 multi-assertion tests) exercising `src/app.js` over HTTP without live DB or Meta dependencies. |

### Modified Files
| File Path | Summary of Changes |
|---|---|
| `Consultancy backend/dream-sky/src/app.js` | Added `verify: captureMetaWebhookRawBody` to `express.json({ limit: "50mb" })`; excluded Meta webhook requests from the global CRM rate limiter; replaced Express 5 array mounts `app.use(["/api", "/"], ...)` with `app.use(limiter)` and separate `app.use("/api", router)` + `app.use("/", router)` mounts so both `/api/webhooks/meta` and `/webhooks/meta` match consistently under Express 5. |
| `Consultancy backend/dream-sky/src/routes/index.js` | Mounted `/webhooks/meta` (`require("./meta-webhook.routes")`) without altering any existing authenticated CRM routes. |

---

## 2. Middleware Ordering (`src/app.js`)

Verified execution sequence on incoming HTTP requests:
1. `app.set("trust proxy", 1)` — accurate client IP extraction behind cPanel/LiteSpeed reverse proxy.
2. `helmet()` — security response headers.
3. `corsSetup.middleware` — strict browser Origin allowlist; requests with no `Origin` header (server-to-server Meta webhooks) pass through unchanged.
4. `limiter` (`app.use(limiter)`) — global CRM rate limiter (`1000 req / 15 min`), explicitly **skipping** `/auth/login`, `/auth/refresh`, and `isMetaWebhookRequest(req)` (`/api/webhooks/meta` & `/webhooks/meta`).
5. `express.json({ limit: "50mb", verify: captureMetaWebhookRawBody })` — preserves 50 MB JSON limit globally and copies raw unparsed bytes to `req.rawBody` **exclusively** when `isMetaWebhookRequest(req)` is `true`.
6. `express.urlencoded({ extended: true })`.
7. `apiMutationGate` — normal pass-through in `development`/`production`; honors `API_READ_ONLY_MODE=true` (`503`) and disposable test isolation (`NODE_ENV=test`).
8. `app.use("/api", router)` & `app.use("/", router)` → `/webhooks/meta`:
   - `metaWebhookRateLimiter` (dedicated webhook burst limiter).
   - `GET /`: `verifyMetaWebhook`.
   - `POST /`: `verifyMetaSignature` → `receiveMetaWebhook` (`503 WEBHOOK_PERSISTENCE_NOT_ENABLED`).
9. 404 Handler & Global Error Handler.

---

## 3. Raw-Body Verification Implementation

- Implemented via `captureMetaWebhookRawBody(req, _res, buf)` in `src/middlewares/meta-webhook.middleware.js`.
- Path scoping uses `META_WEBHOOK_PATH_RE = /^(\/api)?\/webhooks\/meta(\/|$)/` evaluated against `(req.originalUrl || req.url || req.path || "").split("?")[0]`.
- When matched, stores an immutable `Buffer.from(buf)` copy on `req.rawBody` **before** `express.json()` parses or normalizes whitespace/Unicode.
- On all non-webhook CRM routes (`/api/students`, `/api/documents/upload`, `/api/follow-ups`, etc.), `captureMetaWebhookRawBody` is a no-op (`req.rawBody === undefined`), introducing zero memory overhead on normal 50 MB CRM requests.

---

## 4. Signature Verification Results

`verifyMetaSignature` enforces 5 sequential fail-closed gates before any `POST` webhook reaches controller logic:
1. **Unconfigured Secret (`META_APP_SECRET` missing/blank):** Rejects with `503 WEBHOOK_SECRET_NOT_CONFIGURED`.
2. **Missing Raw Body (`!Buffer.isBuffer(req.rawBody) || req.rawBody.length === 0`):** Rejects non-JSON / empty requests with `400 MISSING_RAW_BODY`.
3. **Missing Header (`X-Hub-Signature-256` absent/blank):** Rejects with `401 MISSING_WEBHOOK_SIGNATURE`.
4. **Malformed Header (fails `/^sha256=([0-9a-fA-F]{64})$/`):** Rejects wrong algorithms (`sha1=`), missing prefixes, non-hex characters, or wrong digest lengths with `401 MALFORMED_WEBHOOK_SIGNATURE` before buffer decoding.
5. **Cryptographic Digest Comparison:** Computes `crypto.createHmac("sha256", appSecret).update(req.rawBody).digest()` (32 bytes) and compares against `Buffer.from(hex, "hex")` (32 bytes) using `crypto.timingSafeEqual()`. Any 1-byte body tamper or wrong secret rejects with `401 INVALID_WEBHOOK_SIGNATURE`.
6. **Fail-Closed Pre-Persistence Controller Gate:** Validly signed `POST` requests set `req.metaSignatureVerified = true` and reach `receiveMetaWebhook`, which returns **`503 WEBHOOK_PERSISTENCE_NOT_ENABLED`** (never falsely returning `200 OK` before Phase 2B.2 durable persistence is active).

---

## 5. Rate-Limiter Configuration

- **Global CRM Limiter (`src/app.js`):** Unchanged at `1000 req / 15 min` for CRM traffic; skips Meta webhook paths via `isMetaWebhookRequest(req)`.
- **Dedicated Webhook Limiter (`createMetaWebhookRateLimiter`):** Applied on `meta-webhook.routes.js` with default `windowMs = 60,000 ms (1 min)` and `max = 300 req/min per IP` (overridable via `META_WEBHOOK_RATE_LIMIT_MAX` or factory options in tests). Absorbs legitimate Meta Lead Ads / WhatsApp webhook bursts while returning `429 WEBHOOK_RATE_LIMIT_EXCEEDED` under abusive floods.

---

## 6. GET Verification Results

`verifyMetaWebhook` (`GET /api/webhooks/meta` and `GET /webhooks/meta`):
- Fails closed with `403 WEBHOOK_VERIFY_TOKEN_NOT_CONFIGURED` when `META_WEBHOOK_VERIFY_TOKEN` is unset or empty (even if an attacker sends an empty `hub.verify_token=""`).
- Validates `hub.mode === "subscribe"`, non-empty `hub.challenge`, and constant-time token equality via `timingSafeStringEqual(providedToken, configuredVerifyToken)`.
- Returns `200` with `Content-Type: text/plain` and the exact original `hub.challenge` string on success, and `403 WEBHOOK_VERIFICATION_FAILED` on any mismatch.

---

## 7. Test Results

Command executed (isolated mocked Prisma in `require.cache`, zero DB connections):
- `NODE_ENV=test node --test src/tests/phase2b1-meta-webhook-security.test.js src/tests/phase2a-whatsapp-click-to-chat.test.js` → **17 / 17 passed, 0 failed** (`phase2b1`: 8/8 passed; `phase2a`: 9/9 passed).
- Full backend regression suites (`11` existing test suites across Compliance Vault, Dynamic Quotations, Student Intake, Visa/Applications, Test Bookings/Petty Cash, Attendance/45-Day Reminders, Payments, Public Site Config, Staff Monitoring, Counselor Productivity, Visa Follow-ups): **51 / 51 passed, 0 failed**.
- **Combined Backend Total:** **68 / 68 passed, 0 failed**.

---

## 8. Phase 2A Regression Results

- All 9 Phase 2A tests (`phase2a-whatsapp-click-to-chat.test.js`) + inline Phase 2A checks inside `phase2b1-meta-webhook-security.test.js` passed (`normalizeToE164`, `buildWhatsAppClickToChatUrl`, `normalizePhoneDigits`, `checkDuplicateStudent`, and `CommunicationLog` RBAC).
- Zero frontend files from Phase 2A were modified.

---

## 9. Security Findings

1. **Important Express 5 Dual-Mount Discovery & Fix (`src/app.js`):**
   - During HTTP testing against Express `5.2.1`, we discovered that `app.use(["/api", "/"], router)` and `app.use(["/api", "/"], limiter)` disable Express's `layer.slash` prefix fast-path when `"/"` is inside an array — causing root-prefixed routes like `/webhooks/meta` to return `404` and root paths to bypass `limiter`!
   - Replacing the array mount with `app.use(limiter)` and separate `app.use("/api", router)` + `app.use("/", router)` mounts fixed dual-path compatibility (`/api/webhooks/meta` and `/webhooks/meta`) and ensured uniform global rate-limit coverage across root paths.
2. **Zero Secret or PII Leakage Verified:**
   - Automated log-interception assertions confirmed that `console.warn` security logs emit only `{ event, reason, method, path, ip, timestamp }` and **never** contain `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, raw signature headers, computed HMAC digests, student phone numbers, or webhook body contents.
3. **Existing CRM Auth Untouched:**
   - Verified via HTTP assertions that `/api/students` and `POST /api/follow-ups` continue rejecting unauthenticated requests with `401 NO_TOKEN`.

---

## 10. Remaining Work for Phase 2B.2

1. **Additive Prisma Schema & Migration (Local Dev/Test First):** Add `MetaIntegrationConfig`, `MetaWebhookEvent`, `MetaLeadSubmission`, `MetaContactLink`, `MetaMessageLog`, and `MetaStagedDocument` (plus optional `Student(phone)` index and `CommunicationChannel.INSTAGRAM`).
2. **Encrypted Config & Durable Event Persistence:** Implement `meta-config.service.js` (AES-256-GCM encrypted token storage + rotation + `AuditLog`) and `meta-webhook.service.js` (idempotent `MetaWebhookEvent` persistence by `externalEventId`), transitioning `receiveMetaWebhook` from fail-closed `503` to durable `200 OK` acknowledgment + retry queue.
3. **Super Admin Integration Management API (`/api/integrations/meta`):** Strictly `SUPER_ADMIN`-gated config/status/event-retry endpoints + secret-redacted Graph API helper (`meta-graph.util.js`).

---

Final status: **PASS**
