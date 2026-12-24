# DreamSky CRM — Meta Ecosystem Integration
## Phase 1: Complete Architecture Inspection & Integration Feasibility Assessment

**Audit Mode:** STRICT READ-ONLY CODEBASE INSPECTION & TECHNICAL FEASIBILITY REVIEW  
**Date:** December 24, 2026  
**Repository:** `/Users/suyogdhakal/Documents/WorkSpace/Projects/eplanetcrm3 2`  
**Scope:** Facebook (Lead Ads), Instagram (Lead Ads + Direct Messages), and WhatsApp (Click-to-Chat + Cloud API + Document Exchange)  
**Production Safety Status:** Zero files modified, zero database commands executed, zero Meta accounts or phone numbers touched.

---

### Epistemic Legend (Used Throughout This Report)
- **[VERIFIED CODEBASE]** — Confirmed directly from source files in this repository.
- **[OFFICIAL META API]** — Verified against official Meta for Developers documentation (URLs cited in Section 11 & 12).
- **[PROPOSED ARCHITECTURE]** — Recommended design for Phase 2+ implementation (not yet implemented).
- **[UNVERIFIED / REQUIRES CHECK]** — External account, regional, or runtime state that cannot be verified without live Meta Business Manager / cPanel inspection.
- **[DECISION REQUIRED]** — Business or operational choice requiring client sign-off before coding begins.

---

## 1. Existing Architecture Findings `[VERIFIED CODEBASE]`

### 1.1 Tech Stack & Deployment Topology
| Layer | Verified Implementation | Exact Source Path |
|---|---|---|
| **Frontend** | React + TypeScript + Vite + React Query + Zustand + Tailwind + Lucide icons | `eplanetdashboard/src/` |
| **Backend** | Node.js (CommonJS, Express `^5.2.1`, Helmet `^8.3.0`, CORS `^2.8.6`, `express-rate-limit ^8.6.1`, Multer `^2.2.0`, Nodemailer `^9.0.4`, Sharp `^0.35.3`) | `Consultancy backend/dream-sky/package.json`, `src/app.js` |
| **Database & ORM** | PostgreSQL + Prisma `^7.9.1` (`@prisma/adapter-pg`) | `Consultancy backend/dream-sky/prisma/schema.prisma` |
| **Hosting (Production)** | cPanel static hosting (`public_html`) + Passenger Node.js backend (`/home4/dreamsky/backend`) + PostgreSQL (`127.0.0.1:5432`) | Verified from live production setup |

### 1.2 Unified Lead & Student Data Model
A critical architectural finding: **DreamSky CRM does NOT have a separate `Lead` table.** Both Leads and enrolled Students live in the unified `Student` model (`prisma/schema.prisma`, lines 318–361):
- **Stage separation:** `Student.currentStage` (`PipelineStage` enum: `LEAD`, `PROSPECT`, `ENROLLED`, `APPLIED`, `OFFER_RECEIVED`, `VISA_APPLIED`, `VISA_APPROVED`, `DEPARTED`, `LOST`).
  - Leads are `Student` rows with `currentStage IN ('LEAD', 'PROSPECT')`.
  - Granular Kanban lead stages (`new`, `follow_up`, `assigned`, `not_contracted`, `counseling`, `interested`, etc.) are resolved via `resolveLeadStage()` in `src/services/student.service.js` (lines 20–34) from `academicBackground.leadStage` or `currentStage`.
- **Lead Category:** `CONSULTANCY`, `IELTS`, or `PTE` resolved via `resolveLeadCategory()` (`src/services/student.service.js`, lines 36–61).
- **Lead Source:** `Student.source` is a free-text `String?` column in PostgreSQL — **no database enum migration is needed to store `"whatsapp"`**, `"facebook"`, or `"instagram"`!
  - On the frontend, `LeadSource` in `eplanetdashboard/src/types/index.ts` (lines 37–44), `lead-filters.tsx` (line 22), and `lead-form-dialog.tsx` (line 32) currently lists: `'website' | 'facebook' | 'referral_agent' | 'walk_in' | 'education_fair' | 'google_ads' | 'instagram'`.
  - **Finding:** `'facebook'` and `'instagram'` ALREADY exist in the frontend `LeadSource` union and filter dropdowns; `'whatsapp'` (and optionally `'instagram_dm'`) only needs to be added to the TypeScript union and filter UI.
- **Contact Fields:** `Student.phone` (`String?`, non-unique) and `Student.email` (`String? @unique`). Note that `email` is `@unique` in PostgreSQL, so missing emails for leads must remain `null` (or avoid colliding dummy emails).
- **Trash / Soft Delete:** `Student.isActive` (`Boolean @default(true)`), with trash metadata stored in `academicBackground`.

### 1.3 Existing Communication, Notification, Document & Auth Architecture
- **Communication Logs (`CommunicationLog`):** Already exists (`prisma/schema.prisma`, lines 468–479) with `CommunicationChannel` enum = `EMAIL | PHONE | WHATSAPP | IN_PERSON | MEETING` and `CommunicationDirection` = `INBOUND | OUTBOUND`.
  - Managed via `src/services/followup.service.js` and `src/routes/followup.routes.js` (`/api/follow-ups`).
  - **Finding:** `WHATSAPP` is ALREADY a valid enum value in PostgreSQL! Currently, only `EMAIL` triggers real external delivery (`followup.service.js`, lines 62–69); `WHATSAPP` logs are manual records only.
- **Notifications (`Notification` & `NotificationTemplate`):** Already exists (`prisma/schema.prisma`, lines 898–931) with `NotificationChannel` enum = `IN_APP | EMAIL | SMS | WHATSAPP | PUSH`.
  - `src/services/notification.service.js` already has a template renderer (`{{token}}`), retry/CAS delivery state machine, and `IN_APP` + `EMAIL` delivery. WhatsApp provider delivery is not yet wired.
- **Public Inquiry Ingestion (`PublicInquiry`):** Exists in `src/routes/public.routes.js` (`/api/public/inquiry`) and `src/controllers/public.controller.js`. Website inquiries land in `PublicInquiry` for manual conversion rather than auto-creating `Student` rows.
- **Document Storage & Encryption (`Document` & `DocumentVersion`):**
  - `src/middlewares/upload.middleware.js`: Multer memory storage, 15 MB limit, JPG/PNG/WEBP/PDF.
  - `src/services/document.service.js`: Optional Sharp image compression → AES-256-GCM encryption (`src/utils/encryption.util.js`) → disk write via `src/utils/storage.util.js` (with path traversal protection).
  - Full Compliance Vault workflow (`PENDING`, `IN_REVIEW`, `VERIFIED`, `REJECTED`, `EXPIRED`, `NOC`, expiry tracking) is already live.
- **Authentication & RBAC:**
  - `src/middlewares/auth.middleware.js`: `requireAuth` validates JWT Bearer token + fresh DB lookup (`id`, `role`, `status`, `branchId`).
  - `src/middlewares/rbac.middleware.js`: `requireRole(...allowedRoles)` with 7 roles: `SUPER_ADMIN`, `BRANCH_ADMIN`, `COUNSELOR`, `FRONT_DESK`, `TEACHER`, `REFERRAL_AGENT`, `STUDENT`.
  - Frontend RBAC: `eplanetdashboard/src/lib/rbac.ts` (`rolePermissions` + `hasPermission`).
- **HTTP Pipeline & Webhook Readiness (`src/app.js`):**
  - `app.set("trust proxy", 1)` — already configured for cPanel/LiteSpeed reverse proxy.
  - `src/config/cors.js` (lines 145–147): Requests with **no `Origin` header** (server-to-server webhooks from Meta) pass through without CORS rejection.
  - **CRITICAL GAP FOUND in `src/app.js` (line 58):** `app.use(express.json({ limit: "50mb" }))` parses JSON **without preserving `req.rawBody`**. Meta's `X-Hub-Signature-256` HMAC-SHA256 verification **requires the exact raw unparsed request bytes**. We MUST add a `verify` callback (or route-scoped raw body capture) before implementing any Meta webhook.
  - **Rate Limiter (`src/app.js`, lines 43–54):** Global `1000 req / 15 min` per IP applies to `/api` and `/`. Meta webhook bursts share Meta egress IPs — the webhook route should have its own signature-verified / dedicated rate limit or exclusion from the general CRM limiter.
  - **API Mutation Gate (`src/middleware/api-mutation-gate.js`):** In `production`/`development`, normal `POST` requests pass through; in `API_READ_ONLY_MODE=true`, webhook POSTs would return `503` (causing Meta to retry).

---

## 2. Existing Reusable Modules `[VERIFIED CODEBASE]`

| Existing Module | File Path | How Meta Integration Will Reuse It |
|---|---|---|
| **Duplicate Detection & Phone Normalizer** | `Consultancy backend/dream-sky/src/services/student.service.js` (`normalizePhoneDigits`, `checkDuplicateStudent`, lines 2520–2636) | Reuse & generalize last-10-digit + E.164 normalization for matching incoming FB/IG/WhatsApp leads against existing `Student` records. |
| **Student/Lead Creation** | `src/services/student.service.js` (`createStudent`, `formatStudentRecord`, `resolveLeadStage`) | Entry point (or shared internal helper) for creating new `LEAD` records with `source: 'facebook' | 'instagram' | 'whatsapp'`. |
| **Communication Logs** | `src/services/followup.service.js` (`createFollowUp`) & `CommunicationLog` model | Log outbound WhatsApp Click-to-Chat clicks, inbound/outbound WhatsApp Cloud API messages, and incoming IG DM / Lead Ad submissions on the student's existing Timeline & Follow-ups views. |
| **AES-256-GCM Encryption** | `src/utils/encryption.util.js` (`encrypt`, `decrypt`) | Reuse the exact AES-256-GCM encryption pattern to encrypt Meta System User / Page / WhatsApp access tokens at rest in PostgreSQL. |
| **Encrypted File Storage & Document Vault** | `src/utils/storage.util.js` & `src/services/document.service.js` | Save incoming WhatsApp Cloud API media attachments (passports, transcripts, PDFs) as encrypted `Document` records attached directly to the matched `Student`. |
| **In-App & Email Notifications** | `src/services/notification.service.js` (`sendNotification`) | Alert assigned Counselors, Front Desk, and Admins in real time when a new Facebook/Instagram/WhatsApp lead or WhatsApp document arrives. |
| **Audit Logging** | `AuditLog` model & `src/services/audit.service.js` | Audit all Meta config changes, token rotations, webhook toggles, and outbound WhatsApp messages. |
| **Admin Settings Pattern** | `src/services/site-config.service.js` & `eplanetdashboard/src/features/settings/components/public-website-visibility-card.tsx` | Established UI & security pattern for `SUPER_ADMIN` integration toggles inside `SettingsPage` (`eplanetdashboard/src/features/settings/settings-page.tsx`). |
| **Student Profile Header Actions** | `eplanetdashboard/src/features/students/student-profile-page.tsx` (lines 176–205) | Already renders `Call` (`tel:`) and `Email` (`mailto:`) action buttons — ideal slot for the new **WhatsApp** button + template modal! |

---

## 3. Facebook Integration Feasibility (Lead Ads) `[OFFICIAL META API]`

### 3.1 How Official Meta Lead Ads Integration Works
1. **Real-Time Webhook (`Page` → `leadgen`):** When a prospective student submits a Facebook Instant Form, Meta sends a lightweight `POST` webhook containing `{ page_id, form_id, leadgen_id, ad_id, adgroup_id, created_time }` (it does **not** include the student's name/phone/email in the webhook body).
2. **Graph API Lead Retrieval:** DreamSky's backend immediately calls:
   ```
   GET https://graph.facebook.com/v21.0/{leadgen_id}?fields=id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,platform&access_token={PAGE_OR_SYSTEM_USER_TOKEN}
   ```
   - Notice the `platform` field (`fb` vs `ig`) — Meta returns which platform originated the lead!
3. **App Installation on Page:** The DreamSky Facebook Page must subscribe to the Meta App via:
   ```
   POST https://graph.facebook.com/v21.0/{page_id}/subscribed_apps?subscribed_fields=leadgen&access_token={PAGE_ACCESS_TOKEN}
   ```
4. **Multiple Ads & Forms:** Subscribing at the **Page** level automatically receives leads from **all** active Lead Ads and Instant Forms on that Page. Per-form field mapping (because each ad form can name custom questions differently, e.g., `"Preferred Country"` vs `"Which country?"`) is handled by a configurable field-mapping layer in DreamSky.
5. **90-Day Retention Limit:** Meta permanently deletes lead data from the Graph API after **90 days**. Real-time webhook capture + a fallback periodic sync cron ensures zero lost leads.

### 3.2 Required Permissions, Tokens & Review
- **Permissions:** `leads_retrieval`, `pages_manage_ads`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`.
- **Recommended Token Type:** **Never-expiring System User Access Token** (created in Meta Business Portfolio → System Users, assigned the DreamSky Facebook Page + Ad Account) used to derive/refresh a long-lived Page Access Token. Avoid personal admin user tokens (they expire every 60 days or break on password change).
- **App Review & Business Verification:**
  - If the Meta App is owned by DreamSky's own Business Portfolio and only accesses DreamSky's own Page/Ad Account via a System User with Admin role, Standard Access works for internal business assets, **however** `leads_retrieval` and `pages_manage_ads` in Live mode for production reliability require **Business Verification** and, if accessing non-role/external assets or publishing publicly, **Meta App Review** (screencast + privacy policy URL).

---

## 4. Instagram Integration Feasibility `[OFFICIAL META API]`

> **CRITICAL ARCHITECTURAL DISTINCTION:** Instagram **Lead Ads** and Instagram **Direct Messages (DMs)** use **two completely different Meta APIs, webhook subscriptions, permissions, and data shapes.**

### 4.1 Instagram Lead Ads (Instant Forms) — Same Pipeline as Facebook Lead Ads
- **How it works:** Instagram Lead Ads are created in Meta Ads Manager and tied to an **Instagram Professional (Business or Creator) Account linked to the DreamSky Facebook Page**.
- **Webhook & API:** Submissions fire the **exact same `Page` → `leadgen` webhook** as Facebook Lead Ads!
- **Distinguishing Instagram vs. Facebook:** When fetching `GET /{leadgen_id}?fields=...,platform`, Meta returns `platform: "ig"` for Instagram Lead Ads and `platform: "fb"` for Facebook Lead Ads.
  - DreamSky's unified webhook handler inspects `platform`:
    - `platform === "ig"` → `Student.source = "instagram"`
    - `platform === "fb"` → `Student.source = "facebook"`
- **Result:** Once Phase 2 (Facebook Lead Ads) is built, **Instagram Lead Ads come almost for free** with minimal extra code (primarily verifying IG account linkage, `platform === "ig"` parsing, and testing an IG Instant Form).

### 4.2 Instagram Direct Messages (DMs) — Separate Messaging API
- **Can we capture Instagram DMs automatically as CRM leads?** **Yes**, via the official **Instagram Messaging API**, with important constraints:
- **Different Webhook & Permissions:**
  - Webhook Object: `Instagram` (fields: `messages`, `messaging_referrals`, `messaging_postbacks`, `message_reactions`).
  - Required Permissions: `instagram_basic`, `instagram_manage_messages`, `pages_manage_metadata` (and `pages_show_list` when using Facebook Login for Business).
  - Requires **Meta App Review** (`instagram_manage_messages`) and **Live/Published App** status to receive DMs from real students (in Development mode, webhooks only fire for app testers/admins).
- **Key Limitations of Instagram DMs vs. Lead Ads:**
  1. **No phone number or email by default:** Unlike Instant Forms, an Instagram DM webhook only gives an Instagram-Scoped User ID (`IGSID`), username/name (via profile lookup), and message text. Staff (or an automated greeting) must ask for phone/email before full phone-based deduplication is possible.
  2. **Strict 24-Hour Messaging Window:** You can only reply via API within **24 hours** of the student's last DM (extended to **7 days** ONLY if the user entered via an Instagram Click-to-Direct Ad with `messaging_referrals`, or with the `HUMAN_AGENT` tag where approved). You **cannot** cold-DM a student after the window expires.
  3. **Noise / Non-Lead DMs:** Story replies, emoji reactions, and spam DMs also trigger `messages` webhooks. Recommendation: Route IG DMs either into an optional **"Social Inbox / Review Queue"** or filter/auto-create leads only on first text inquiry (configurable by Super Admin).

---

## 5. WhatsApp Integration Feasibility `[OFFICIAL META API]` + `[PROPOSED ARCHITECTURE]`

### 5.1 Part A: WhatsApp Button Inside Student Profiles (Click-to-Chat) — Zero Cost, Immediate Value
- **Official Mechanism:** WhatsApp official **Click-to-Chat** URL scheme:
  ```
  https://wa.me/{E164_DIGITS_NO_PLUS}?text={URL_ENCODED_MESSAGE}
  ```
  (e.g., `https://wa.me/9779801234567?text=Hello%20Rohan%2C%20this%20is%20DreamSky%20Consultancy...`)
- **Zero Meta API / Zero Cost / Zero Approval Needed:** Works immediately with DreamSky's existing WhatsApp Business App, WhatsApp Web, or WhatsApp Desktop on every counselor's computer or phone.
- **Proposed UX on `student-profile-page.tsx` (and Leads table):**
  - Display a green **WhatsApp** button next to `Call` and `Email` whenever `student.phone` normalizes to a valid phone number (defaulting local 10-digit Nepal numbers like `98XXXXXXXX` to `+97798XXXXXXXX` when no country code is present).
  - Clicking **WhatsApp** opens a compact **"Send WhatsApp Message"** modal:
    1. **Template Selector** (pre-built consultancy templates: *Initial Follow-up*, *Document Request*, *Offer Letter Update*, *Visa Appointment Reminder*, *Class Attendance Follow-up*, *Quotation Ready*, *Custom*).
    2. **Editable Message Box** pre-filled with dynamic tokens (`[Student Name]`, `[Intended Country]`, `[Intended Intake]`, `[Counselor Name]`).
    3. **"Open WhatsApp & Log Activity" button:** Opens `wa.me/...` in a new tab AND automatically creates an `OUTBOUND` `CommunicationLog` entry with `channel: "WHATSAPP"` via the existing `POST /api/follow-ups` endpoint — keeping Staff Monitoring and student timelines 100% accurate!

### 5.2 Part B: Incoming WhatsApp Inquiries → CRM Leads (WhatsApp Cloud API)
- **Official Mechanism:** Meta **WhatsApp Business Platform — Cloud API** (`whatsapp_business_account` webhook object, `messages` field).
- **Flow:**
  1. Prospective student messages DreamSky's Cloud API WhatsApp number.
  2. Meta sends `POST /api/webhooks/meta` with `entry[].changes[].value.messages[]` (`from` = sender E.164 digits like `9779801234567`, `profile.name`, `type`: `text|image|document|audio`, `id`: `wamid...`, `timestamp`).
  3. Backend verifies `X-Hub-Signature-256`, checks idempotency (`wamid` unique key), normalizes `from` phone number, and queries `Student`.
  4. **If matched to an existing Student/Lead:** Does NOT create a duplicate! Appends an `INBOUND` `CommunicationLog` (`channel: "WHATSAPP"`), updates metadata/last-contact, and sends an `IN_APP` notification to the assigned Counselor (or Front Desk if unassigned).
  5. **If no match exists:** Creates a new `Student` record (`currentStage: "LEAD"`, `source: "whatsapp"`, `academicBackground.leadStage: "NEW"`), logs the initial message as an `INBOUND` `CommunicationLog`, and notifies Front Desk / Admin.
- **Delivery Status Tracking (`statuses` webhook):** Cloud API also sends `sent`, `delivered`, `read`, and `failed` events keyed by `wamid`, which can be stored on a `MetaMessageLog` table in Phase 5/6.

### 5.3 Part C: WhatsApp Document Communication (Feasibility Analysis)
- **Technical Feasibility:** **High — fully supported by WhatsApp Cloud API** and fits cleanly into DreamSky's existing encrypted Document Vault (`document.service.js` + `encryption.util.js` + `storage.util.js`).
- **Official Meta Media Specs `[OFFICIAL META API]`:**
  - **Receiving Documents from Students:**
    - Supports PDFs, JPG, PNG, WEBP, DOC/DOCX, XLS/XLSX, PPT/PPTX up to **100 MB** (DreamSky's current `upload.middleware.js` caps at 15 MB — we should enforce a safe 15–25 MB limit on cPanel disk).
    - Inbound webhook delivers a `media_id` (valid 7 days). Backend calls `GET https://graph.facebook.com/v21.0/{media_id}` → receives a temporary download URL (**expires in 5 minutes!**) → downloads binary with `Authorization: Bearer {TOKEN}` → encrypts with `encryption.util.js` → saves to disk via `storage.util.js` → creates a `Document` record (`status: "UPLOADED"`, `type: "OTHER"` initially until counselor classifies it as `PASSPORT`/`TRANSCRIPT`/`NOC` in the Compliance Vault).
  - **Sending Documents to Students (e.g., Offer Letters, Quotations):**
    - Backend decrypts file → uploads via `POST /{phone_number_id}/media` (`multipart/form-data`, persists 30 days) → sends `document` message referencing `media_id`.
    - **Constraint:** Sending free-form documents is allowed inside the **24-hour customer service window**; outside 24 hours, a pre-approved **Utility** media template is required.

---

## 6. Existing-Number Compatibility Analysis `[OFFICIAL META API]` + `[UNVERIFIED / REQUIRES CHECK]`

> **STOP & READ CAREFULLY BEFORE TOUCHING DREAMSKY'S LIVE WHATSAPP NUMBER:**
> This is the single highest-risk operational decision in the entire project.

You have **three official architectural options** for DreamSky's WhatsApp Business number:

| Option | How It Works | Preserves Existing Mobile App & Chats? | Self-Built Free API Possible? | Pros & Cons |
|---|---|---|---|---|
| **Option 1: Keep Live Number on WhatsApp Business App + Click-to-Chat ONLY** | Staff keep using their existing WhatsApp Business App/Web untouched. CRM adds Click-to-Chat buttons + templates + auto-logging. | **100% Preserved** (zero change to number) | **Yes — $0/month** | **Pros:** Zero risk, instant launch, zero disruption. **Cons:** Cannot auto-capture incoming WhatsApp messages via webhook. |
| **Option 2: WhatsApp Business App Coexistence (Official Meta Feature)** | Links the existing WhatsApp Business App (v2.24.17+) to Cloud API via **Embedded Signup** (`featureType: whatsapp_business_app_onboarding`). Syncs contacts + up to **180 days** of 1:1 text history. Both the mobile app AND Cloud API webhooks work simultaneously. | **Yes** (1:1 text up to 180d synced; companion devices like WhatsApp Web unlink once and must be re-linked; groups/broadcasts/status/calls stay mobile-only and do not sync) | **NO (Major Caveat)** — Meta restricts Coexistence onboarding to **approved Meta Tech Providers / Solution Partners** using Embedded Signup, NOT a standalone self-registered developer app. Also, **Nepal (`+977`) eligibility is evaluated dynamically** during Embedded Signup (not guaranteed in a static public country list `[UNVERIFIED / REQUIRES CHECK]`). | **Pros:** Same number on phone + CRM webhooks. **Cons:** Requires either becoming a Meta Tech Provider or onboarding through a BSP/Tech Provider (often adds monthly fee), plus 20 msg/sec cap & feature limits (disappearing messages disabled). |
| **Option 3: Dedicated Second Number for Cloud API (OR Full Migration)** | **Recommended for Self-Built Zero-BSP-Cost:** Keep DreamSky's current WhatsApp Business App number untouched for existing chats, and register a **new dedicated official DreamSky Nepal SIM/landline number** directly on Meta Cloud API for Ads/Website/CRM automation. *(Alternatively, migrating the existing number directly to Cloud API WITHOUT Coexistence requires **deleting** the WhatsApp Business mobile app account first — permanently losing mobile app access on that number and local chats unless backed up!)* | **New number:** Existing number 100% preserved.<br>**Direct migration of existing number:** **NO** — mobile app stops working on that number. | **Yes — Direct Meta Cloud API, $0 platform fee** (pay Meta only for billable messages). | **Pros:** 100% self-hosted, zero BSP markup, zero risk to existing chats, full webhook + document API. **Cons:** Two WhatsApp numbers (or if migrating existing number, staff must stop using the mobile app and reply via CRM). |

**Architect's Recommendation:**
1. **Never delete or migrate** the existing live WhatsApp Business App number directly to Cloud API without explicit operational readiness (doing so disconnects the mobile app).
2. Launch **Option 1 (Click-to-Chat)** immediately in Phase 4 on the existing number (zero cost, zero risk).
3. For automated incoming WhatsApp lead capture (Phase 5), choose between **Option 3A (Dedicated secondary official DreamSky API number for Click-to-WhatsApp ads & CRM automation — lowest cost, 100% self-built)** OR **Option 2 (Coexistence via an approved Tech Provider — only if single-number mobile+API coexistence is mandatory and `+977` passes Embedded Signup eligibility)**.

---

## 7. Proposed Unified Lead Management Architecture `[PROPOSED ARCHITECTURE]`

### 7.1 End-to-End Ingestion Pipeline
```
Facebook Lead Ads (leadgen, platform=fb) ──┐
Instagram Lead Ads (leadgen, platform=ig) ─┼──> POST /api/webhooks/meta
Instagram DMs (messages, optional) ────────┤      │
WhatsApp Cloud API (messages, statuses) ───┘      ▼
                                     [1. Raw-Body HMAC-SHA256 Verification]
                                     (X-Hub-Signature-256 + App Secret)
                                                  │
                                                  ▼
                                     [2. Fast 200 OK + Persist MetaWebhookEvent]
                                     (Idempotency via unique externalEventId)
                                                  │
                                                  ▼
                                     [3. Platform Normalization & Graph Fetch]
                                     (Fetch /{leadgen_id}, parse fields, E.164 phone)
                                                  │
                                                  ▼
                                     [4. Lead Validation & Duplicate Resolver]
                                     (Match by normalized phone -> email -> externalId)
                                                  │
                       ┌──────────────────────────┴──────────────────────────┐
                       ▼                                                     ▼
            [EXISTING STUDENT / LEAD]                                 [NO MATCH FOUND]
         • Never create duplicate Student                        • Create Student (currentStage: LEAD,
         • Append MetaLeadAttribution / source history             leadStage: NEW, source: fb|ig|whatsapp)
         • Log INBOUND CommunicationLog                          • Store raw form/ad metadata
         • Notify assigned Counselor / Front Desk                • Log INBOUND CommunicationLog
                                                                 • Notify Front Desk / Admin / Auto-assign
```

### 7.2 Duplicate Handling & Idempotency Rules
1. **Webhook Idempotency:** Every incoming event is recorded in `MetaWebhookEvent` with a unique `externalEventId` (`leadgen_id` for Lead Ads, `wamid` for WhatsApp, `mid` for Instagram DM). Duplicate Meta retries immediately hit the unique constraint and return `200 OK` without reprocessing.
2. **Phone Normalization (`src/utils/phone.util.js`):**
   - Strip spaces, dashes, parentheses, leading `00`, and `+`.
   - Store canonical E.164 digits (e.g., Nepal 10-digit `98XXXXXXXX` / `97XXXXXXXX` → `97798XXXXXXXX`) AND match against existing `Student.phone` using the proven last-10-digit comparison already used in `student.service.js:normalizePhoneDigits`.
3. **Matching Priority (Zero Duplicate Students):**
   - Match 1: Normalized phone against active `Student.phone` (and optionally trashed `Student` flagged for review, never silently creating a duplicate).
   - Match 2: Lowercase `Student.email` (excluding placeholder `@no-email.internal` / `@dreamsky.temp`).
   - Match 3: `MetaContactLink` (`whatsappWaId` or `instagramIgsid`).
4. **Preserving Multi-Touch Source History:**
   - Keep `Student.source` as the **original acquisition source** (first touch) so historical reports never mutate.
   - Record every subsequent ad submission or channel contact in a new `MetaLeadSubmission` table (storing `platform`, `formId`, `campaignId`, `adId`, `rawPayload`, `receivedAt`) AND append an `INBOUND` `CommunicationLog` so counselors see the full multi-channel journey on the existing Activity/Timeline tabs.

### 7.3 Existing CRM Workflow Compatibility `[VERIFIED CODEBASE]`
- **Where Meta leads enter:** Directly into `Student` with `currentStage = "LEAD"`, `academicBackground.leadStage = "NEW"`, `academicBackground.leadCategory = "CONSULTANCY"` (or `"IELTS"`/`"PTE"` if the ad form/mapping specifies test prep), and `source = "facebook" | "instagram" | "whatsapp"`.
- **Zero disruption to existing workflows:**
  - Leads immediately appear in `/leads` (`LeadsPage` Kanban & Table views) under the **New** column, filterable by Source (`facebook`, `instagram`, `whatsapp`).
  - Front Desk / Admin assigns a Counselor via existing `assignLeadToCounselor` → Counselor moves through `Follow Up` → `Counseling` → `Interested` → `ENROLLED` (where `intendedIntake` is enforced on conversion, NOT blocking incoming social leads!).
  - Applications, Quotations, Compliance Document Vault, Visa Processing, and Staff Monitoring all work unchanged.

---

## 8. Required Database Changes (Strictly Additive — NOT Created/Applied) `[PROPOSED ARCHITECTURE]`

All proposed schema additions are **100% additive** (new tables + nullable columns/indexes only). **Zero existing columns or rows are altered or deleted.**

| New Table / Change | Purpose | Relationships to Existing Models |
|---|---|---|
| **`MetaIntegrationConfig`** (new table) | Stores encrypted Meta credentials & toggles per platform (`FACEBOOK_LEADS`, `INSTAGRAM_LEADS`, `INSTAGRAM_DM`, `WHATSAPP_CLOUD`), `pageId`, `igAccountId`, `wabaId`, `phoneNumberId`, `encryptedAccessToken`, `webhookVerifyToken`, `isEnabled`, `defaultBranchId`, `autoAssignMode`, `formFieldMappings Json?`. | Optional FK → `Branch(id)`, `User(id)` (`updatedById`). |
| **`MetaWebhookEvent`** (new table) | Raw webhook audit & idempotency ledger (`platform`, `eventType`, `externalEventId @unique`, `status: RECEIVED\|PROCESSED\|FAILED\|IGNORED`, `payload Json`, `errorMessage`, `retryCount`, `processedAt`). | None (standalone audit/queue table). |
| **`MetaLeadSubmission`** (new table) | Stores every FB/IG Lead Ad & WhatsApp/IG DM inquiry submission (`platform`, `externalLeadId @unique`, `formId`, `formName`, `campaignId`, `campaignName`, `adsetId`, `adId`, `adName`, `rawFields Json`, `wasDuplicate Boolean`, `studentId`). Preserves multi-touch attribution without overwriting `Student.source`. | FK → `Student(id)` (`onDelete: Cascade`). |
| **`MetaContactLink`** (new table) | Maps external platform IDs (`whatsappWaId`, `instagramIgsid`, `facebookPsid`) to a `Student` so repeat WhatsApp/IG messages resolve instantly even if phone/email isn't in the payload. | FK → `Student(id)` (`onDelete: Cascade`). Unique on `(platform, externalUserId)`. |
| **`MetaMessageLog`** (new table, Phase 5–6) | Tracks WhatsApp Cloud API / IG DM messages with `externalMessageId @unique` (`wamid`/`mid`), `direction`, `messageType`, `body`, `mediaId`, `deliveryStatus` (`SENT\|DELIVERED\|READ\|FAILED`), `errorCode`, `communicationLogId`, `documentId`. | Optional FKs → `Student(id)`, `CommunicationLog(id)`, `Document(id)`, `User(id)` (`sentById`). |
| **Existing `Student` table** | **No mandatory schema change required!** `Student.source` is already `String?`. Optional additive index `@@index([phone])` recommended to speed up webhook duplicate lookups. | Existing `Student` model (`schema.prisma`). |
| **Existing `CommunicationChannel` enum** | **No change required for WhatsApp** (`WHATSAPP` already exists). Optional `ALTER TYPE "CommunicationChannel" ADD VALUE IF NOT EXISTS 'INSTAGRAM'` in Phase 3B if IG DM logging is enabled. | Existing `CommunicationLog` model. |

---

## 9. Security and Permission Analysis `[VERIFIED CODEBASE]` + `[PROPOSED ARCHITECTURE]`

### 9.1 Role-Based Access Control Matrix (Aligned with `Role` enum & `rbac.ts`)
| Capability | `SUPER_ADMIN` | `BRANCH_ADMIN` | `FRONT_DESK` | `COUNSELOR` | `TEACHER` / `STUDENT` / `REFERRAL_AGENT` |
|---|:---:|:---:|:---:|:---:|:---:|
| Configure Meta App, tokens, webhooks, ON/OFF toggles | Full | View status only (or scoped if approved) | None | None | None |
| View Meta Webhook Logs & Retry Failed Events | Full | Branch-scoped | None | None | None |
| View & Manage Incoming Social Leads (`/leads`) | All branches | Own branch | Own branch | Assigned leads | None |
| Click-to-Chat WhatsApp Button + Templates | All students | Own branch | Own branch | Assigned students only | None |
| Send WhatsApp Cloud API Messages / Documents | All students | Own branch | Own branch | Assigned students only | None |

### 9.2 Credential, Webhook & Transport Security
1. **Zero Frontend Secrets:** Meta App Secret, System User tokens, Page tokens, and WhatsApp tokens live **only** in backend `.env` or encrypted DB columns (`MetaIntegrationConfig.encryptedAccessToken` using AES-256-GCM from `src/utils/encryption.util.js`). Admin UI only displays masked status (`Connected ••••4a9f`).
2. **Webhook Verification (`GET /api/webhooks/meta`):** Validates `hub.mode === "subscribe"` and timing-safe comparison of `hub.verify_token` against `META_WEBHOOK_VERIFY_TOKEN`, returning `hub.challenge` as `text/plain`.
3. **Webhook Signature Validation (`POST /api/webhooks/meta`):**
   - Capture raw bytes via `express.json({ limit: "50mb", verify: (req, _res, buf) => { req.rawBody = buf; } })` in `src/app.js`.
   - Compute `HMAC-SHA256(req.rawBody, META_APP_SECRET)` and compare against `X-Hub-Signature-256` using `crypto.timingSafeEqual()`. Reject missing/invalid signatures with `401` and **never** log secrets or full Authorization headers.
4. **Auditability:** Every config change, token update, webhook retry, and outbound WhatsApp message writes to `AuditLog` (and `CommunicationLog` for student communications).
5. **cPanel HTTPS & Reverse Proxy:** `https://dreamsky.com.np/api/webhooks/meta` already runs over valid TLS (required by Meta) with `trust proxy = 1`.

---

## 10. Meta Developer Setup Checklist `[OFFICIAL META API]`

### Mandatory vs. Optional & Cost Classification
| Step | Mandatory For | Cost | Notes |
|---|---|---|---|
| 1. **Meta Business Portfolio** (formerly Business Manager) | All (FB, IG, WA) | **Free** | Must own DreamSky's Facebook Page, Ad Account, Instagram account, and WhatsApp Business Account. |
| 2. **Business Verification** (legal business docs, domain/email verification) | Production Lead Ads + WhatsApp Cloud API scaling | **Free** | Takes 2–7 business days; requires DreamSky company registration & utility/bank document. |
| 3. **Meta Developer Account & Meta App** (Business type) | All APIs | **Free** | Add products: *Webhooks*, *Marketing API / Lead Ads*, *WhatsApp*, (optional) *Instagram*. |
| 4. **System User + Never-Expiring Access Token** | Production backend automation | **Free** | Created in Business Settings → System Users; assign Page + WABA + Ad Account. |
| 5. **Facebook Page linked to Instagram Professional Account** | FB & IG Lead Ads | **Free** | IG account must be Business or Creator, linked in Page Settings. |
| 6. **Webhook Endpoint (`https://dreamsky.com.np/api/webhooks/meta`)** | FB/IG Lead Ads + WA Cloud API + IG DMs | **Free** | Uses existing cPanel HTTPS domain. |
| 7. **WhatsApp Business Account (WABA) + Phone Number** | Phase 5+ (WhatsApp Cloud API) | **Free to set up** (messaging fees apply per Section 12) | **Not required for Phase 4 Click-to-Chat.** |
| 8. **Meta App Review** (`leads_retrieval`, `pages_manage_ads`, `instagram_manage_messages`, `whatsapp_business_messaging`) | Production live access for non-role users / IG DMs | **Free** | Requires Privacy Policy URL, Data Deletion callback URL, and screencast recordings. |

---

## 11. Official API Requirements & Documentation URLs `[OFFICIAL META API]`

| Platform | Graph API / Webhook Specification | Required Permissions | Official Meta Documentation URL |
|---|---|---|---|
| **Facebook Lead Ads** | Webhook: `Page` → `leadgen`<br>Subscribe: `POST /{page_id}/subscribed_apps`<br>Fetch: `GET /{leadgen_id}?fields=field_data,ad_id,campaign_id,form_id,platform` | `leads_retrieval`, `pages_manage_ads`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata` | https://developers.facebook.com/docs/marketing-api/guides/lead-ads/retrieving |
| **Instagram Lead Ads** | Same `Page` → `leadgen` webhook & `GET /{leadgen_id}` (`platform: "ig"`) | Same as Facebook Lead Ads + linked IG Professional Account | https://developers.facebook.com/docs/marketing-api/guides/lead-ads |
| **Instagram Messaging (DMs)** | Webhook: `Instagram` → `messages`, `messaging_referrals`<br>Reply: `POST /{ig_id}/messages` | `instagram_basic`, `instagram_manage_messages`, `pages_manage_metadata` | https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api |
| **WhatsApp Click-to-Chat** | URL: `https://wa.me/{phone}?text={encoded}` | None (no API required) | https://faq.whatsapp.com/5913398998672934 |
| **WhatsApp Cloud API** | Webhook: `whatsapp_business_account` → `messages`, `statuses`<br>Send: `POST /{phone_number_id}/messages`<br>Media: `GET /{media_id}`, `POST /{phone_number_id}/media` | `whatsapp_business_messaging`, `whatsapp_business_management` | https://developers.facebook.com/docs/whatsapp/cloud-api |
| **WhatsApp Coexistence** | Embedded Signup (`featureType: whatsapp_business_app_onboarding`), Business App v2.24.17+ | Meta Tech Provider / Solution Partner Embedded Signup | https://developers.facebook.com/docs/whatsapp/embedded-signup/custom-flows/onboarding-business-app-users |
| **Webhook Security** | `X-Hub-Signature-256` (`sha256=HMAC_SHA256(rawBody, appSecret)`) | App Secret (server-side only) | https://developers.facebook.com/docs/graph-api/webhooks/getting-started#verification-requests |

---

## 12. Cost & Free-Tier Analysis `[OFFICIAL META API]`

> **Official Pricing Source:** https://developers.facebook.com/docs/whatsapp/pricing *(Meta updates WhatsApp rate cards quarterly on Jan 1, Apr 1, Jul 1, and Oct 1; verify live rates in Meta Business Manager before going live).*

### 12.1 Breakdown by Cost Category

| Cost Category | Platform / Feature | Current Official Cost | Notes |
|---|---|---|---|
| **1. Free API Access** | Facebook Lead Ads API & Webhooks | **$0 (Free)** | No per-call or per-lead API fees. |
| **1. Free API Access** | Instagram Lead Ads API & Webhooks | **$0 (Free)** | Same free Graph API. |
| **1. Free API Access** | Instagram Messaging API (DMs) | **$0 (Free)** | Free within the 24h (or 7d ad-referral) window. |
| **1. Free API Access** | WhatsApp Click-to-Chat (`wa.me`) | **$0 (Free)** | Completely free, unlimited. |
| **1. Free API Access** | WhatsApp Cloud API — **Inbound Messages** | **$0 (Free)** | Receiving student messages & media via webhook is **always free**. |
| **1. Free API Access** | WhatsApp Cloud API — **Service Replies (Free Tier)** | **$0 for first 1,000 service messages/month** per business phone number | Free-form replies inside the 24h customer service window. |
| **1. Free API Access** | WhatsApp **Click-to-WhatsApp Ad Entry Point** | **$0 for 72 hours** | When a student messages from a Click-to-WhatsApp ad or FB Page CTA, replies are free for 72 hours. |
| **2. Meta Messaging Charges** *(Nepal `+977` standalone market, USD per delivered message)* | WhatsApp **Marketing** template | **~$0.0732 / msg** (~NPR 10) | Promotional blasts / offers (paid per delivered message). |
| **2. Meta Messaging Charges** *(Nepal `+977`)* | WhatsApp **Utility** template | **~$0.0034 / msg** (~NPR 0.47) | Transactional updates (offer letter, appointment, doc reminder) outside 24h window. Volume tiers apply. |
| **2. Meta Messaging Charges** *(Nepal `+977`)* | WhatsApp **Authentication** template | **~$0.0034 / msg** (~NPR 0.47) | Local OTPs (Auth-International ~$0.1120 if sent from abroad). |
| **2. Meta Messaging Charges** *(Nepal `+977`)* | WhatsApp **Service** reply (above 1,000/mo free tier) | **~$0.0034 / msg** (~NPR 0.47) | Applies only after 1,000 free monthly service replies are used. |
| **3. Advertising Costs** | Facebook / Instagram Lead Ads & Click-to-WhatsApp Ads | **Client's Ad Spend** | Paid directly to Meta Ads Manager; independent of CRM. |
| **4. Third-Party Platform Costs** | Zapier / Make / Wati / Interakt / BSPs | **$0** (if self-built directly on Meta Graph & Cloud APIs) | **Exception:** If you require **WhatsApp Business App Coexistence** on the existing number, onboarding through a Meta Tech Provider / BSP may incur a third-party monthly fee ($15–$50+/mo). |
| **5. Hosting & Infrastructure** | Existing cPanel + PostgreSQL | **$0 additional** | Fits within existing `dreamsky.com.np` hosting. Only minor disk growth if storing WhatsApp documents (15 MB cap + Sharp compression already built). |

### 12.2 Lowest-Cost Practical Architecture
- **Phase 2 + 3A (FB & IG Lead Ads) + Phase 4 (WhatsApp Click-to-Chat):** **$0/month recurring Meta API cost** (only existing ad spend).
- **Phase 5 (Self-Built WhatsApp Cloud API on a dedicated API number):** **$0/month platform fee** + **~$0–$5/month** in Meta Nepal utility/service fees (1,000 free service replies/month + $0.0034 per utility reminder = 1,000 reminders for ~$3.40 USD).

---

## 13. Technical Architecture Proposal (Files & Endpoints) `[PROPOSED ARCHITECTURE]`

### 13.1 Proposed Backend Modules (`Consultancy backend/dream-sky/src/`)
- `src/utils/phone.util.js` — Canonical E.164 + Nepal `+977` phone normalizer & `wa.me` link builder.
- `src/services/meta-config.service.js` — Encrypted credential storage/retrieval (`MetaIntegrationConfig`), token masking, and `AuditLog` recording.
- `src/services/meta-webhook.service.js` — `X-Hub-Signature-256` validation, `MetaWebhookEvent` persistence, idempotency, retry queue, and platform dispatch.
- `src/services/meta-lead-ingestion.service.js` — Unified Graph API `/{leadgen_id}` fetcher, configurable form-field mapper, duplicate matcher, `Student` (`LEAD`) creation, `MetaLeadSubmission` attribution, and staff notifications.
- `src/services/whatsapp-cloud.service.js` — Inbound WhatsApp message parser, outbound text/template sender, `statuses` updater, and Phase 6 Media download/upload bridge into `document.service.js`.
- `src/controllers/meta-webhook.controller.js` & `src/routes/meta-webhook.routes.js` — Mounted at `/api/webhooks/meta` (unauthenticated, HMAC-SHA256 verified, raw body captured).
- `src/controllers/meta-integration.controller.js` & `src/routes/meta-integration.routes.js` — Mounted at `/api/integrations/meta` (`requireAuth` + `requireRole("SUPER_ADMIN")` for config/tokens/retries; `BRANCH_ADMIN`/`FRONT_DESK`/`COUNSELOR` for authorized WhatsApp template/send actions).
- `src/scripts/sync-meta-leads-fallback.js` — Optional cPanel cron fallback to poll missed leads & retry failed `MetaWebhookEvent` rows (protects against Passenger idling or transient Graph API hiccups).

### 13.2 Proposed Frontend Modules (`eplanetdashboard/src/`)
- `src/lib/whatsapp.ts` — Phone normalizer (`+977` default for 10-digit Nepal mobile numbers), `buildWhatsAppUrl()`, and consultancy message templates.
- `src/features/students/components/whatsapp-message-dialog.tsx` — Template picker + editable message box + "Open WhatsApp & Log Follow-up" action.
- `src/features/students/student-profile-page.tsx` — Add green **WhatsApp** button alongside `Call` and `Email`.
- `src/features/settings/components/meta-integrations-panel.tsx` — Super Admin settings section for Facebook Lead Ads, Instagram Lead Ads/DM, and WhatsApp Cloud API (connection status, masked tokens, webhook URL copy, ON/OFF toggles, test webhook button, field mapping, recent webhook event log with manual Retry).
- `src/types/index.ts`, `lead-filters.tsx`, `lead-form-dialog.tsx` — Add `'whatsapp'` (and `'instagram_dm'` if enabled) to `LeadSource`.

---

## 14. Risks, Limitations & Mitigations

| Risk / Limitation | Impact | Mitigation |
|---|---|---|
| **Existing WhatsApp Number Loss (Direct Cloud API Migration)** | Deleting the mobile app account to move directly to Cloud API disconnects staff phones and loses local chats. | **Never migrate live number directly** without explicit plan. Use Click-to-Chat on live number + dedicated secondary API number (or verified Coexistence). |
| **cPanel Passenger Cold-Start / Webhook Timeout** | Meta expects HTTP `200 OK` within **5–20 seconds**; slow Graph API calls during webhook handling could cause retries or webhook disabling. | Persist `MetaWebhookEvent` and return `200 OK` immediately (or process fast with timeout), plus run a cPanel cron retry script for `FAILED`/`RECEIVED` events. |
| **Raw Body Signature Mismatch (`src/app.js`)** | `express.json()` currently discards raw bytes, breaking `X-Hub-Signature-256`. | Add `verify: (req, _res, buf) => { req.rawBody = buf; }` in `src/app.js` specifically capturing raw bytes before JSON parsing. |
| **Meta 90-Day Lead Retention & 5-Min Media URL Expiry** | Unfetched leads expire after 90 days; WhatsApp media download URLs expire in 5 minutes. | Real-time webhook ingestion + immediate media fetch/encrypt on receipt + daily fallback lead-sync cron. |
| **Meta App Review Delays** | Business Verification & App Review (`leads_retrieval`, `instagram_manage_messages`) can take 1–3 weeks. | Start Meta setup & verification in Week 1 while shipping Phase 4 (WhatsApp Click-to-Chat) immediately with zero Meta approval needed. |
| **Instagram DM Noise & Missing Phone Numbers** | Emoji/story reactions aren't real leads; DMs lack phone numbers for deduplication. | Make IG DM auto-lead creation toggleable & filter non-text/reaction events; link via `MetaContactLink` (`IGSID`). |

---

## 15. Phased Implementation Roadmap & Recommended Order

### Roadmap Overview
- **Phase 1: Meta Developer Setup & Account Readiness** *(Prerequisite for API phases)* — Business Portfolio, Business Verification, Meta App, System User Token, Page↔IG linking, App Review prep. *(Complexity: Low code / Medium admin)*
- **Phase 2: Facebook Lead Ads Integration** — `rawBody` capture, `MetaIntegrationConfig`/`MetaWebhookEvent`/`MetaLeadSubmission` additive migration, `/api/webhooks/meta`, Graph API lead fetch, field mapping, deduplication, Super Admin settings UI. *(Complexity: Medium)*
- **Phase 3: Instagram Lead Ads (+ Optional IG DM Capture)** — `platform: "ig"` routing on `leadgen` webhook (3A: Low), plus optional separate `Instagram` `messages` webhook & review queue (3B: Medium).
- **Phase 4: WhatsApp Click-to-Chat & Student Profile Integration** — `whatsapp.ts`, template modal, WhatsApp button on `StudentProfilePage` & Leads table, automatic `CommunicationLog (channel: WHATSAPP)` logging, add `'whatsapp'` to `LeadSource`. *(Complexity: Low — **zero Meta approval, zero cost**)*
- **Phase 5: WhatsApp Cloud API & Incoming Inquiry Capture** — `whatsapp_business_account` webhook handler, E.164 phone matching, auto-lead creation (`source: "whatsapp"`), `MetaContactLink`, `MetaMessageLog`, delivery statuses, in-app notifications. *(Complexity: Medium-High)*
- **Phase 6: WhatsApp Document Exchange & Advanced Messaging** — 2-step Media API download → encrypt → Compliance Document Vault attachment; outbound document/template sending from CRM. *(Complexity: Medium-High)*
- **Phase 7: Testing, Security Verification & Production Readiness** — HMAC-SHA256 tamper tests, idempotency/duplicate replay tests, RBAC 403 tests, token-encryption-at-rest tests, cPanel webhook live smoke test, monitoring & cron setup. *(Complexity: Medium)*

### Recommended Execution Order (Fastest Business Value)
1. **Start Phase 1 (Meta Business Verification & App Setup)** + **Build & Ship Phase 4 (WhatsApp Click-to-Chat + Templates + Auto-Logging)** immediately — counselors get WhatsApp buttons on Day 1 while Meta reviews paperwork.
2. **Build & Ship Phase 2 + Phase 3A (Facebook + Instagram Lead Ads together)** — they share 95% of the same `leadgen` webhook & ingestion code.
3. **Build & Ship Phase 5 (WhatsApp Cloud API Incoming Leads)** once the WhatsApp number strategy (Section 6) is decided.
4. **Build Phase 6 (WhatsApp Document Exchange)** + **Phase 3B (Instagram DM Capture, if desired)** → **Phase 7 (Security & Production Verification)**.

---

## 16. Estimated Development Complexity

| Phase | Effort / Complexity | Dependencies | Testing Requirements |
|---|---|---|---|
| **Phase 1** (Meta Setup) | 1–2 days setup + 2–14 days Meta review | Client Meta Business Portfolio & legal docs | Meta Webhook Test Console handshake |
| **Phase 4** (WA Click-to-Chat) | **Small** (~0.5–1 day) | None (can ship immediately) | Vitest URL/phone/template tests + UI smoke test |
| **Phase 2 + 3A** (FB & IG Lead Ads) | **Medium** (~2–3 days) | Phase 1 (Page + Token + Webhook) | Unit tests for HMAC, idempotency, phone/email dedup, RBAC; Meta Lead Ads Testing Tool |
| **Phase 3B** (IG DM Capture) | **Medium** (~1.5–2 days) | Phase 1 + `instagram_manage_messages` review | Webhook replay tests, IGSID matching, 24h window handling |
| **Phase 5** (WA Cloud API Leads) | **Medium–High** (~2.5–3.5 days) | Phase 1 + WABA Phone Number decision | Webhook replay, E.164 matching, status updates, RBAC tests |
| **Phase 6** (WA Documents) | **Medium–High** (~2–3 days) | Phase 5 | Mocked Media API fetch, AES-256-GCM encryption, size/MIME validation, Vault visibility |
| **Phase 7** (Security & Prod QA) | **Medium** (~1–2 days) | Phases 2–6 | Full backend `node --test` + frontend `vitest` + live cPanel HTTPS webhook verification |

---

## 17. Questions Requiring Business Decisions `[DECISION REQUIRED]`

Before authorizing Phase 2+ implementation, please confirm these 5 decisions:

1. **WhatsApp Phone Number Strategy (Section 6):**
   - **Option A (Recommended — Zero Risk, $0 BSP Fee):** Keep DreamSky's current WhatsApp Business App number untouched (used with Click-to-Chat in Phase 4), and register a **new dedicated official DreamSky Nepal number** on WhatsApp Cloud API for automated incoming leads & ads (Phase 5–6).
   - **Option B (Coexistence via Tech Provider):** Keep one number on both the mobile app and Cloud API (requires onboarding through an approved Meta Tech Provider/BSP, potential monthly BSP fee, and verifying Nepal `+977` eligibility).
   - **Option C (Full Cloud API Migration):** Disconnect the existing number from the WhatsApp Business mobile app and move it exclusively to Cloud API (staff would reply via CRM instead of the mobile app).
2. **Delivery Order:** Should we ship **Phase 4 (WhatsApp Click-to-Chat + Templates)** first for immediate counselor value while Meta Business Verification runs in parallel, or wait and build Phase 2 (Facebook/Instagram Lead Ads) first?
3. **Instagram DMs (Phase 3B):** Do you want **Instagram Lead Ads only** (shares the Facebook Lead Ads pipeline, no extra App Review needed beyond Lead Ads), or do you also want **Instagram Direct Message (DM) auto-capture**?
4. **Incoming Social Lead Assignment:** When a new Facebook, Instagram, or WhatsApp lead arrives, should it land **unassigned for Front Desk triage** (notifying Front Desk + Admin), or use **round-robin auto-assignment** to active Counselors?
5. **WhatsApp Documents Landing Zone (Phase 6):** When a student sends a document via WhatsApp, should it auto-attach to their Compliance Document Vault as `OTHER` with status `UPLOADED` (for the counselor to classify & verify), or sit in a staging inbox until a counselor clicks "Accept into Documents"?

---

*End of Phase 1 Read-Only Architecture Inspection Report. Awaiting your review and explicit authorization before making any code or schema changes.*
