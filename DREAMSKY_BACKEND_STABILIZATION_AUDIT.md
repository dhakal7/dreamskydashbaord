# DreamSky CRM — Consolidated Backend Stabilization Audit (Phase A)

**Date:** December 24, 2026  
**Scope:** Complete backend architecture review across `Consultancy backend/dream-sky/src/` and `prisma/` (authentication, RBAC, branch isolation, leads/students, follow-ups, commissions, documents, notifications, audit logs, error handling, rate limiting, schema, and Meta integration foundation).  
**Baseline Test Run:** `NODE_ENV=test node --test src/tests/*.test.js` → **787 tests: 778 passed, 7 failed, 2 skipped**.

---

## 1. Architecture Readiness by Domain

| Domain | Status | Key Verified Findings |
|---|---|---|
| **1. Auth, JWT & Sessions** | **Strong** | Fail-closed JWT validation (`src/utils/jwt.util.js`), DB-backed freshness check in `requireAuth` (`auth.middleware.js`), refresh-token rotation coalescing (`auth-refresh-and-pool-reliability.test.js` passed). |
| **2. RBAC & Branch Isolation** | **3 Gaps Found** | Most modules (`students`, `follow-ups`, `appointments`, `documents`, `applications`, `visa`, `payments`, `test-bookings`, `petty-cash`, `quotations`, `integrations/meta`) enforce strict route + service RBAC. **3 endpoints had missing guards** (see Defects B4-1, B4-2, B4-3 below). |
| **3. Student & Lead Lifecycle** | **1 TOCTOU Gap** | Unified `Student` model (`LEAD`/`PROSPECT`→`ENROLLED`+), `P2011` blank-email fallback, phone normalization (`phone.util.js`), and duplicate checking (`checkDuplicateStudent`). `deleteStudent()` lacked transactional locking (Defect B1). |
| **4. Follow-ups & Comms** | **Strong** | `createFollowUp()` enforces branch/counselor student ownership (Phase 2A); `CommunicationChannel` includes `WHATSAPP` and `INSTAGRAM` (in schema + disposable DB). |
| **5. Counselor Assignment & Commissions** | **Strong** | `commission-branch-isolation.test.js` & `runtime-commission-phase8c.test.js` pass; branch scope & dispute rules verified. |
| **6. Documents & Compliance Vault** | **Strong** | AES-256-GCM encryption, path-traversal protection (`storage.util.js`), 15 MB Multer limit, MIME/ext validation, NOC/Passport expiry & Visa gate. *(Note: `security-phase6.test.js` requires `UPLOAD_DIR` env var in test mode.)* |
| **7. Notifications & Background Poller** | **1 HIGH Defect** | Email retry CAS state machine and poller shutdown safeguards pass. **Defect B4-1:** `POST /api/notifications/send` lacked `requireRole(...)`. |
| **8. Audit Logging** | **1 Atomicity Gap + 1 Guard Gap** | `retryWebhookEvent()` and `meta-config.service.js` wrote `AuditLog` outside `$transaction` (Defect B3). `application.service.js:376` called `prisma.auditLog.create(...).catch()` without checking `prisma.auditLog` existence (Defect B4-4). |
| **9. Rate Limiting & Webhooks** | **Strong** | Express 5 dual-mount fix applied (`app.js`), raw-body HMAC-SHA256 verification, constant-time `timingSafeEqual`, dedicated webhook limiter, secret-free logs. |
| **10. Meta Integration Foundation** | **2 Hardening Gaps** | Env-only webhook secret consistency, atomic `updateMany` CAS claims, `lockToken` fencing, and `{ increment: 1 }` duplicate counting are in place. `retryWebhookEvent()` still accepted `RECEIVED` status (Defect B2) and wrote `AuditLog` non-transactionally (Defect B3). |

---

## 2. Prioritized Verified Defects (Targeted in Phase B)

| ID | Severity | File & Lines | Defect | Fix Strategy |
|---|---|---|---|---|
| **B1** | **HIGH** | `src/services/student.service.js:1871–1955` | TOCTOU race in `deleteStudent()`: 15 dependency counts + `student.delete()` execute without a transaction or row lock; concurrent `MetaContactLink` (`ON DELETE CASCADE`) inserts could be silently destroyed. | Wrap dependency counts + `student.delete()` inside `prisma.$transaction()` with PostgreSQL `SELECT id FROM "Student" WHERE id = $1 FOR UPDATE` lock (and safe `to_regclass` check for pre-migration Meta tables so `P2021` never aborts the transaction). |
| **B2** | **MEDIUM** | `src/services/meta-webhook.service.js:886–965` | `retryWebhookEvent()` permits manually retrying an unattempted `RECEIVED` webhook event (invalid state transition). | Reject `RECEIVED` with `409 EVENT_NOT_ATTEMPTED`; allow manual retry only from `RETRY_PENDING`, `FAILED`, or lease-expired `PROCESSING`. |
| **B3** | **MEDIUM** | `src/services/meta-webhook.service.js:942–985`, `src/services/meta-config.service.js:476–506, 566–599` | `AuditLog.create()` runs **after** the mutation outside a transaction; if audit insertion fails, the retry/config change persists without an audit trail. | Wrap mutation + `AuditLog.create()` inside `prismaClient.$transaction()` so failures roll back atomically. |
| **B4-1** | **HIGH** | `src/routes/notification.routes.js:46` | **Open Email Relay:** `POST /api/notifications/send` has zero `requireRole(...)` check — any authenticated `STUDENT`, `TEACHER`, or `REFERRAL_AGENT` can email arbitrary external recipients via DreamSky's SMTP server. | Add `requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK")`. |
| **B4-2** | **MEDIUM** | `src/routes/partner-consultancy.routes.js:8–9` | Missing `requireRole(...)` on `GET` and `POST /api/partner-consultancies` — allows `STUDENT`, `TEACHER`, and `REFERRAL_AGENT` to list/create partner consultancies. | Add `requireRole("SUPER_ADMIN", "BRANCH_ADMIN", "COUNSELOR", "FRONT_DESK")` to both routes (matches frontend callers in `personal-tab.tsx`). |
| **B4-3** | **MEDIUM** | `src/routes/recommendation.routes.js:18–19`, `src/controllers/recommendation.controller.js:18–115` | `GET /api/recommendations/:recordId/latest` & `history` (and `POST /`) perform zero student ownership or branch-scope authorization — any authenticated user can read any student's recommendation history by ID. | Add `assertRecommendationAccess(recordId, req.user)` enforcing global (`SUPER_ADMIN`), branch (`BRANCH_ADMIN`/`FRONT_DESK`), assigned-student (`COUNSELOR`), or own-record (`STUDENT`) isolation. |
| **B4-4** | **LOW** | `src/services/application.service.js:376–430` | `prisma.auditLog.create(...).catch(() => {})` throws a synchronous `TypeError` (HTTP `500`) after updating the application if `prisma.auditLog` is undefined in a mock/partial client (causes `phase42a` failure). | Guard `if (prisma.auditLog && typeof prisma.auditLog.create === "function")` via a small helper. |

---

## 3. Baseline Test Failures Classified (7 of 787)

| Test File | Failure | Classification |
|---|---|---|
| `src/tests/security-phase6.test.js` (2 tests) | `[STORAGE SECURITY ERROR] UPLOAD_DIR must strictly be configured to '.../.dreamsky_test_uploads_5433'` | Test environment flag missing (pass `UPLOAD_DIR="$HOME/.dreamsky_test_uploads_5433"`). Not a runtime bug. |
| `src/tests/notification-dispatch-reliability-phase34e10-7.test.js` (1 test) | `F-09: Postponing event...` uses hardcoded `2026-11-20T10:00:00Z` (in the past as of `2026-12-24`). | Clock-sensitive fixture date. Not a runtime bug. |
| `src/tests/application-authorization-phase42a.test.js` (1 test + suite summary) | `PATCH /api/applications/app-co1/status` returned `500 !== 200` due to unguarded `prisma.auditLog.create` call. | Real defensive defect (**B4-4** — fixing in Phase B). |
| `src/tests/dashboard-users-reports-rbac.test.js` (1 test + suite summary) | `counselor-summary` now queries `communicationLog` with `OR: [{ authorId: counselorId }, { student: { assignedCounselorId: counselorId, isActive: true } }]` instead of only `authorId`. | Intentional Phase 1 Counselor Dashboard behavior (still strictly pinned to `counselorId` — zero cross-counselor leakage!). Documented; test left untouched (not weakened). |

---

## 4. Items Explicitly Outside This Sprint

- **Production DB migration (`dreamsky_db` / port `5432`)** and **`_prisma_migrations` history reconciliation** (requires separate authorization).
- **Live PostgreSQL synthetic write/MVCC concurrency tests** (zero synthetic inserts permitted in this sprint).
- **Live Meta Graph API connections, WhatsApp/Instagram activation, and deployment.**
