"use strict";

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET ||
    "test_access_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";
process.env.JWT_REFRESH_SECRET =
    process.env.JWT_REFRESH_SECRET ||
    "test_refresh_secret_minimum_64_chars_1234567890abcdef1234567890abcdef";
process.env.DOCUMENT_ENCRYPTION_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const jwt = require("jsonwebtoken");

const store = {
    students: new Map(),
    contactLinks: new Map(), // key: `${platform}:${externalUserId}`
    messageLogs: new Map(), // key: externalMessageId
    stagedDocs: new Map(), // key: id
    commLogs: [],
    notifications: [],
    auditLogs: [],
    documents: [],
    diskFiles: new Map(), // key: relativePath -> Buffer
    deletedFiles: [],
    users: new Map([
        ["sa-1", { id: "sa-1", role: "SUPER_ADMIN", branchId: null, status: "ACTIVE", mustChangePassword: false }],
        ["ba-br1", { id: "ba-br1", role: "BRANCH_ADMIN", branchId: "br-1", status: "ACTIVE", mustChangePassword: false }],
        ["fd-br1", { id: "fd-br1", role: "FRONT_DESK", branchId: "br-1", status: "ACTIVE", mustChangePassword: false }],
        ["fd-br2", { id: "fd-br2", role: "FRONT_DESK", branchId: "br-2", status: "ACTIVE", mustChangePassword: false }],
        ["co-br1", { id: "co-br1", role: "COUNSELOR", branchId: "br-1", status: "ACTIVE", mustChangePassword: false }],
        ["co-br2", { id: "co-br2", role: "COUNSELOR", branchId: "br-2", status: "ACTIVE", mustChangePassword: false }],
        ["stu-u1", { id: "stu-u1", role: "STUDENT", branchId: null, status: "ACTIVE", mustChangePassword: false }],
        ["tchr-1", { id: "tchr-1", role: "TEACHER", branchId: "br-1", status: "ACTIVE", mustChangePassword: false }],
        ["ra-1", { id: "ra-1", role: "REFERRAL_AGENT", branchId: null, status: "ACTIVE", mustChangePassword: false }],
    ]),
    idSeq: 1,
};

function nextId(prefix) {
    store.idSeq += 1;
    return `${prefix}-${store.idSeq}`;
}

function hydrateStudent(studentId) {
    const s = store.students.get(studentId);
    if (!s) return null;
    return {
        ...s,
        assignedCounselor: s.assignedCounselorId ? store.users.get(s.assignedCounselorId) || null : null,
    };
}

function matchSimple(row, where = {}) {
    for (const [k, cond] of Object.entries(where || {})) {
        if (k === "OR") {
            if (!cond.some((sub) => matchSimple(row, sub))) return false;
            continue;
        }
        if (k === "AND") {
            if (!cond.every((sub) => matchSimple(row, sub))) return false;
            continue;
        }
        if (cond && typeof cond === "object" && !Array.isArray(cond) && !(cond instanceof Date)) {
            if (cond.in && !cond.in.includes(row[k])) return false;
            if (cond.not !== undefined && row[k] === cond.not) return false;
            if (cond.contains !== undefined) {
                const hay = String(row[k] || "");
                const needle = String(cond.contains || "");
                if (cond.mode === "insensitive") {
                    if (!hay.toLowerCase().includes(needle.toLowerCase())) return false;
                } else if (!hay.includes(needle)) return false;
            }
            if (cond.equals !== undefined) {
                const hay = String(row[k] || "");
                const needle = String(cond.equals || "");
                if (cond.mode === "insensitive") {
                    if (hay.toLowerCase() !== needle.toLowerCase()) return false;
                } else if (row[k] !== cond.equals) return false;
            }
        } else if (cond !== undefined && row[k] !== cond) {
            return false;
        }
    }
    return true;
}

const prismaMock = {
    user: {
        findUnique: async ({ where }) => store.users.get(where.id) || null,
        findMany: async ({ where }) => Array.from(store.users.values()).filter((u) => matchSimple(u, where)),
    },
    student: {
        findUnique: async ({ where }) => hydrateStudent(where.id),
        findMany: async ({ where }) =>
            Array.from(store.students.values())
                .filter((s) => matchSimple(s, where))
                .map((s) => hydrateStudent(s.id)),
        create: async ({ data }) => {
            const row = { id: nextId("stu"), ...data, createdAt: new Date(), updatedAt: new Date() };
            store.students.set(row.id, row);
            return hydrateStudent(row.id);
        },
    },
    metaContactLink: {
        findUnique: async ({ where }) => {
            if (where.platform_externalUserId) {
                const { platform, externalUserId } = where.platform_externalUserId;
                return store.contactLinks.get(`${platform}:${externalUserId}`) || null;
            }
            return null;
        },
        create: async ({ data }) => {
            const row = { id: nextId("mcl"), ...data, createdAt: new Date(), updatedAt: new Date() };
            store.contactLinks.set(`${row.platform}:${row.externalUserId}`, row);
            return row;
        },
        update: async ({ where, data }) => {
            for (const [key, row] of store.contactLinks.entries()) {
                if (row.id === where.id) {
                    const next = { ...row, ...data, updatedAt: new Date() };
                    store.contactLinks.set(key, next);
                    return next;
                }
            }
            return null;
        },
        upsert: async ({ where, update, create }) => {
            const key = `${where.platform_externalUserId.platform}:${where.platform_externalUserId.externalUserId}`;
            const cur = store.contactLinks.get(key);
            const next = cur
                ? { ...cur, ...update, updatedAt: new Date() }
                : { id: nextId("mcl"), ...create, createdAt: new Date(), updatedAt: new Date() };
            store.contactLinks.set(key, next);
            return next;
        },
    },
    metaMessageLog: {
        findUnique: async ({ where }) => {
            if (where.externalMessageId) return store.messageLogs.get(where.externalMessageId) || null;
            return null;
        },
        create: async ({ data }) => {
            const row = { id: nextId("mml"), ...data, createdAt: new Date(), updatedAt: new Date() };
            store.messageLogs.set(row.externalMessageId, row);
            return row;
        },
        update: async ({ where, data }) => {
            for (const [key, row] of store.messageLogs.entries()) {
                if (row.id === where.id) {
                    const next = { ...row, ...data, updatedAt: new Date() };
                    store.messageLogs.set(key, next);
                    return next;
                }
            }
            return null;
        },
    },
    metaStagedDocument: {
        findUnique: async ({ where, include }) => {
            let found = null;
            if (where.id) found = store.stagedDocs.get(where.id) || null;
            else if (where.externalMediaId) {
                found =
                    Array.from(store.stagedDocs.values()).find(
                        (d) => d.externalMediaId === where.externalMediaId
                    ) || null;
            }
            if (!found) return null;
            if (include?.student) {
                return { ...found, student: found.studentId ? hydrateStudent(found.studentId) : null };
            }
            return { ...found };
        },
        findMany: async ({ where, include }) => {
            let rows = Array.from(store.stagedDocs.values());
            if (where?.status) rows = rows.filter((r) => r.status === where.status);
            if (where?.branchId) rows = rows.filter((r) => r.branchId === where.branchId);
            if (where?.student?.assignedCounselorId) {
                rows = rows.filter((r) => {
                    const s = r.studentId ? store.students.get(r.studentId) : null;
                    return s && s.assignedCounselorId === where.student.assignedCounselorId;
                });
            }
            if (include?.student) {
                return rows.map((r) => ({ ...r, student: r.studentId ? hydrateStudent(r.studentId) : null }));
            }
            return rows;
        },
        create: async ({ data }) => {
            const row = { id: nextId("msd"), ...data, createdAt: new Date(), updatedAt: new Date() };
            store.stagedDocs.set(row.id, row);
            return row;
        },
        update: async ({ where, data }) => {
            const cur = store.stagedDocs.get(where.id);
            if (!cur) return null;
            const next = { ...cur, ...data, updatedAt: new Date() };
            store.stagedDocs.set(where.id, next);
            return next;
        },
    },
    communicationLog: {
        create: async ({ data }) => {
            const row = { id: nextId("clog"), ...data, createdAt: new Date() };
            store.commLogs.push(row);
            return row;
        },
    },
    notification: {
        create: async ({ data }) => {
            const row = { id: nextId("notif"), ...data, createdAt: new Date() };
            store.notifications.push(row);
            return row;
        },
    },
    auditLog: {
        create: async ({ data }) => {
            const row = { id: nextId("aud"), ...data, createdAt: new Date() };
            store.auditLogs.push(row);
            return row;
        },
    },
    metaIntegrationConfig: {
        findMany: async () => [],
        findUnique: async () => null,
    },
    $transaction: async (fn) => fn(prismaMock),
};

// Stub ../prisma before loading services/routes
const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: prismaMock,
};

const encryptionUtil = require("../utils/encryption.util");
const whatsappCloud = require("../services/whatsapp-cloud.service");
const metaIntegrationRoutes = require("../routes/meta-integration.routes");

function signToken(userId) {
    const u = store.users.get(userId);
    return jwt.sign(
        { userId: u.id, role: u.role, branchId: u.branchId },
        process.env.JWT_ACCESS_SECRET,
        { expiresIn: "1h" }
    );
}

function resetStore() {
    store.students.clear();
    store.contactLinks.clear();
    store.messageLogs.clear();
    store.stagedDocs.clear();
    store.commLogs = [];
    store.notifications = [];
    store.auditLogs = [];
    store.documents = [];
    store.diskFiles.clear();
    store.deletedFiles = [];
}

function makeRequest(server, method, path, { token, body } = {}) {
    const addr = server.address();
    return new Promise((resolve, reject) => {
        const payload = body !== undefined ? JSON.stringify(body) : null;
        const req = http.request(
            {
                hostname: "127.0.0.1",
                port: addr.port,
                path,
                method,
                headers: {
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
                },
            },
            (res) => {
                let raw = "";
                res.on("data", (c) => (raw += c));
                res.on("end", () => {
                    let json = null;
                    try {
                        json = raw ? JSON.parse(raw) : null;
                    } catch {
                        // ignore
                    }
                    resolve({ status: res.statusCode, body: json });
                });
            }
        );
        req.on("error", reject);
        if (payload) req.write(payload);
        req.end();
    });
}

describe("Phase 2C Step 2 — WhatsApp Cloud API & Document Staging Queue", () => {
    let server;

    before(async () => {
        const app = express();
        app.use(express.json());
        app.use("/api/integrations/meta", metaIntegrationRoutes);
        app.use((err, _req, res, _next) => {
            res.status(err.statusCode || 500).json({
                success: false,
                error: { code: err.code || "INTERNAL_ERROR", message: err.message },
            });
        });
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    });

    after(async () => {
        if (server) await new Promise((resolve) => server.close(resolve));
    });

    beforeEach(resetStore);

    it("creates unassigned WhatsApp LEAD, MetaContactLink (24h window), logs INBOUND, and notifies branch staff + SA", async () => {
        const now = new Date("2026-12-24T12:00:00Z");
        const evt = {
            id: "wevt-wa-new-1",
            payload: {
                contacts: [{ profile: { name: "Anisha Poudel" }, wa_id: "9779841001122" }],
                message: {
                    id: "wamid.new.1",
                    from: "9779841001122",
                    timestamp: String(Math.floor(now.getTime() / 1000)),
                    type: "text",
                    text: { body: "Hi, I want to study in Canada." },
                },
            },
        };

        const out = await whatsappCloud.processWhatsAppInboundMessage(evt, {
            prismaClient: prismaMock,
            credentials: { accessToken: "EAAG_wa_token", phoneNumberId: "pn-1", defaultBranchId: "br-1" },
            now,
        });

        assert.equal(out.status, "lead_created");
        assert.equal(out.isNewLead, true);
        const stu = store.students.get(out.studentId);
        assert.equal(stu.source, "whatsapp");
        assert.equal(stu.currentStage, "LEAD");
        assert.equal(stu.leadStage, "NEW");
        assert.equal(stu.assignedCounselorId, null);
        assert.equal(stu.academicBackground.branchId, "br-1");
        assert.equal(stu.phone, "+9779841001122");
        assert.match(stu.email, /^lead\.[0-9a-f-]{36}@no-email\.internal$/);

        const link = store.contactLinks.get("WHATSAPP_CLOUD:9779841001122");
        assert.ok(link);
        assert.equal(link.studentId, stu.id);
        assert.equal(link.serviceWindowExpiresAt.getTime() - now.getTime(), 24 * 60 * 60 * 1000);

        assert.equal(store.commLogs.length, 1);
        assert.equal(store.commLogs[0].channel, "WHATSAPP");
        assert.equal(store.commLogs[0].direction, "INBOUND");
        assert.equal(store.messageLogs.get("wamid.new.1").deliveryStatus, "RECEIVED");
        assert.deepEqual(
            store.notifications.map((n) => n.recipientUserId).sort(),
            ["ba-br1", "fd-br1", "sa-1"]
        );
    });

    it("matches existing student by phone (Nepal format), preserves original source, and notifies assigned counselor", async () => {
        store.students.set("stu-ex-1", {
            id: "stu-ex-1",
            firstName: "Bibek",
            lastName: "Thapa",
            phone: "9841998877",
            source: "facebook",
            currentStage: "PROSPECT",
            isActive: true,
            assignedCounselorId: "co-br1",
            academicBackground: { branchId: "br-1" },
        });

        const out = await whatsappCloud.processWhatsAppInboundMessage(
            {
                id: "wevt-wa-ex-1",
                payload: {
                    message: {
                        id: "wamid.ex.1",
                        from: "9779841998877",
                        type: "text",
                        text: { body: "Can we talk tomorrow?" },
                    },
                },
            },
            {
                prismaClient: prismaMock,
                credentials: { accessToken: "EAAG_wa_token", phoneNumberId: "pn-1", defaultBranchId: "br-1" },
            }
        );

        assert.equal(out.status, "message_logged");
        assert.equal(out.matchedBy, "phone");
        assert.equal(store.students.size, 1);
        assert.equal(store.students.get("stu-ex-1").source, "facebook");
        assert.deepEqual(store.notifications.map((n) => n.recipientUserId), ["co-br1"]);
    });

    it("reuses existing MetaContactLink and stays idempotent on duplicate externalMessageId", async () => {
        store.students.set("stu-link-1", {
            id: "stu-link-1",
            firstName: "Deepa",
            lastName: "Magar",
            phone: "+9779801122334",
            source: "instagram",
            currentStage: "LEAD",
            isActive: true,
            assignedCounselorId: null,
            academicBackground: { branchId: "br-1" },
        });
        store.contactLinks.set("WHATSAPP_CLOUD:9779801122334", {
            id: "mcl-1",
            platform: "WHATSAPP_CLOUD",
            externalUserId: "9779801122334",
            studentId: "stu-link-1",
            branchId: "br-1",
        });

        const evt = {
            id: "wevt-wa-lnk-1",
            payload: {
                message: {
                    id: "wamid.lnk.1",
                    from: "9779801122334",
                    type: "text",
                    text: { body: "Following up!" },
                },
            },
        };

        const first = await whatsappCloud.processWhatsAppInboundMessage(evt, {
            prismaClient: prismaMock,
            credentials: { accessToken: "EAAG_wa_token", phoneNumberId: "pn-1", defaultBranchId: "br-1" },
        });
        assert.equal(first.matchedBy, "meta_contact_link");
        assert.equal(store.commLogs.length, 1);

        const second = await whatsappCloud.processWhatsAppInboundMessage(evt, {
            prismaClient: prismaMock,
            credentials: { accessToken: "EAAG_wa_token", phoneNumberId: "pn-1", defaultBranchId: "br-1" },
        });
        assert.equal(second.status, "already_processed");
        assert.equal(second.duplicate, true);
        assert.equal(store.commLogs.length, 1);
    });

    it("updates delivery statuses monotonically (SENT -> DELIVERED -> READ), rejects stale downgrades, and logs FAILED errors safely", async () => {
        store.messageLogs.set("wamid.out.1", {
            id: "mml-out-1",
            externalMessageId: "wamid.out.1",
            deliveryStatus: "SENT",
            sentAt: new Date("2026-12-24T10:00:00Z"),
        });

        const d = await whatsappCloud.processWhatsAppStatusEvent(
            { payload: { status: { id: "wamid.out.1", status: "delivered", timestamp: "1798107000" } } },
            { prismaClient: prismaMock }
        );
        assert.equal(d.deliveryStatus, "DELIVERED");

        const r = await whatsappCloud.processWhatsAppStatusEvent(
            { payload: { status: { id: "wamid.out.1", status: "read", timestamp: "1798107500" } } },
            { prismaClient: prismaMock }
        );
        assert.equal(r.deliveryStatus, "READ");

        const stale = await whatsappCloud.processWhatsAppStatusEvent(
            { payload: { status: { id: "wamid.out.1", status: "sent", timestamp: "1798106000" } } },
            { prismaClient: prismaMock }
        );
        assert.equal(stale.status, "status_skipped_stale");
        assert.equal(store.messageLogs.get("wamid.out.1").deliveryStatus, "READ");

        // Separate failed message with redacted error
        const secret = "EAAG_never_leak_token_888";
        const f = await whatsappCloud.processWhatsAppStatusEvent(
            {
                payload: {
                    status: {
                        id: "wamid.fail.1",
                        status: "failed",
                        errors: [{ code: 131047, title: `Re-engagement message Bearer ${secret}` }],
                    },
                },
            },
            { prismaClient: prismaMock }
        );
        assert.equal(f.deliveryStatus, "FAILED");
        assert.equal(store.messageLogs.get("wamid.fail.1").errorCode, "131047");
        assert.equal(JSON.stringify(f).includes(secret), false);
    });

    it("enforces 24h customer service window on outbound text and permits approved templates outside window", async () => {
        const now = new Date("2026-12-24T12:00:00Z");
        const creds = { accessToken: "EAAG_out_tok", phoneNumberId: "pn-99", defaultBranchId: "br-1" };
        const fetchFn = async () => ({
            ok: true,
            status: 200,
            json: async () => ({ messages: [{ id: "wamid.sent.99" }] }),
        });

        // Closed window -> free-form text blocked
        await assert.rejects(
            () =>
                whatsappCloud.sendWhatsAppMessage(
                    { id: "co-br1", role: "COUNSELOR", branchId: "br-1" },
                    { to: "9841009988", type: "text", text: "Hello!" },
                    { prismaClient: prismaMock, credentials: creds, fetchFn, now }
                ),
            (err) => {
                assert.equal(err.statusCode, 409);
                assert.equal(err.code, "WHATSAPP_SERVICE_WINDOW_CLOSED");
                return true;
            }
        );

        // Template allowed outside 24h window
        const tplRes = await whatsappCloud.sendWhatsAppMessage(
            { id: "co-br1", role: "COUNSELOR", branchId: "br-1" },
            { to: "9841009988", type: "template", templateName: "followup_reminder" },
            { prismaClient: prismaMock, credentials: creds, fetchFn, now }
        );
        assert.equal(tplRes.externalMessageId, "wamid.sent.99");
        assert.equal(tplRes.deliveryStatus, "SENT");
        assert.equal(store.auditLogs.length, 1);
    });

    it("stages inbound WhatsApp PDF with AES-256-GCM encryption, approves to Vault, and cleans up staging file", async () => {
        const originalPdf = Buffer.from("%PDF-1.4 DreamSky Test Passport Scan");
        const captureHeaders = [];
        const fetchFn = async (url, init) => {
            captureHeaders.push({ url, auth: init?.headers?.Authorization });
            if (url.includes("graph.facebook.com")) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        url: "https://lookaside.fbsbx.com/tmp/media-pdf-1",
                        mime_type: "application/pdf",
                        file_size: originalPdf.length,
                    }),
                };
            }
            return {
                ok: true,
                status: 200,
                arrayBuffer: async () => originalPdf,
            };
        };

        const out = await whatsappCloud.processWhatsAppInboundMessage(
            {
                id: "wevt-media-1",
                payload: {
                    contacts: [{ profile: { name: "Hari Lama" } }],
                    message: {
                        id: "wamid.media.1",
                        from: "9779851002233",
                        type: "document",
                        document: { id: "media-pdf-1", mime_type: "application/pdf", filename: "passport.pdf" },
                    },
                },
            },
            {
                prismaClient: prismaMock,
                credentials: { accessToken: "EAAG_media_tok", phoneNumberId: "pn-1", defaultBranchId: "br-1" },
                fetchFn,
                saveFileFn: async (relPath, buf) => {
                    store.diskFiles.set(relPath, buf);
                    return relPath;
                },
            }
        );

        assert.equal(out.status, "media_staged");
        assert.equal(store.documents.length, 0, "must NEVER auto-write to permanent Document table");
        assert.ok(captureHeaders.every((h) => h.auth === "Bearer EAAG_media_tok"));

        const staged = out.stagedDocument;
        assert.equal(staged.status, "PENDING_REVIEW");
        assert.ok(staged.stagedFileUrl.startsWith("staging/whatsapp/"));
        const storedBytes = store.diskFiles.get(staged.stagedFileUrl);
        assert.equal(storedBytes.equals(originalPdf), false, "staging file must be AES-256-GCM encrypted");
        assert.equal(encryptionUtil.decrypt(storedBytes).equals(originalPdf), true);

        // Approve into Vault
        let uploadedPayload = null;
        const approveRes = await whatsappCloud.approveStagedDocument(
            { id: "fd-br1", userId: "fd-br1", role: "FRONT_DESK", branchId: "br-1" },
            staged.id,
            { type: "PASSPORT", documentNumber: "NP-998877", expiryDate: "2030-05-01" },
            {
                prismaClient: prismaMock,
                readFileFn: async (p) => store.diskFiles.get(p),
                deleteFileFn: async (p) => {
                    store.diskFiles.delete(p);
                    store.deletedFiles.push(p);
                },
                uploadDocumentFn: async (file, data) => {
                    uploadedPayload = { file, data };
                    const doc = { id: "doc-vault-1", ...data };
                    store.documents.push(doc);
                    return doc;
                },
            }
        );

        assert.equal(approveRes.stagedDocument.status, "REGISTERED");
        assert.equal(approveRes.stagedDocument.registeredDocumentId, "doc-vault-1");
        assert.equal(uploadedPayload.file.buffer.equals(originalPdf), true);
        assert.equal(uploadedPayload.data.type, "PASSPORT");
        assert.equal(uploadedPayload.data.documentNumber, "NP-998877");
        assert.deepEqual(store.deletedFiles, [staged.stagedFileUrl]);
        assert.equal(store.auditLogs.some((a) => a.field === "staged_document_approved"), true);
    });

    it("blocks disallowed MIME types and >15 MB WhatsApp media before staging", async () => {
        await assert.rejects(
            () =>
                whatsappCloud.downloadWhatsAppMedia("m-bad-mime", "EAAG_tok", {
                    declaredMimeType: "application/x-msdownload",
                    fetchFn: async () => {
                        throw new Error("Should not fetch disallowed declared MIME");
                    },
                }),
            (err) => {
                assert.equal(err.statusCode, 400);
                assert.equal(err.code, "UNSUPPORTED_MEDIA_TYPE");
                return true;
            }
        );

        await assert.rejects(
            () =>
                whatsappCloud.downloadWhatsAppMedia("m-too-big", "EAAG_tok", {
                    fetchFn: async () => ({
                        ok: true,
                        status: 200,
                        json: async () => ({
                            url: "https://lookaside.fbsbx.com/tmp/big",
                            mime_type: "application/pdf",
                            file_size: 16 * 1024 * 1024,
                        }),
                    }),
                }),
            (err) => {
                assert.equal(err.statusCode, 400);
                assert.equal(err.code, "MEDIA_TOO_LARGE");
                return true;
            }
        );
    });

    it("rejects/discards staged document with mandatory reason, deletes staging file, and records AuditLog", async () => {
        store.stagedDocs.set("msd-rej", {
            id: "msd-rej",
            externalMediaId: "m-rej-1",
            studentId: null,
            branchId: "br-1",
            stagedFileUrl: "staging/whatsapp/m_rej_1.pdf.enc",
            status: "PENDING_REVIEW",
            mimeType: "application/pdf",
            fileSize: 100,
        });
        store.diskFiles.set("staging/whatsapp/m_rej_1.pdf.enc", Buffer.from("encrypted"));

        await assert.rejects(
            () =>
                whatsappCloud.rejectStagedDocument(
                    { id: "fd-br1", userId: "fd-br1", role: "FRONT_DESK", branchId: "br-1" },
                    "msd-rej",
                    { reason: "   " },
                    { prismaClient: prismaMock }
                ),
            (err) => {
                assert.equal(err.statusCode, 400);
                assert.equal(err.code, "MISSING_REJECTION_REASON");
                return true;
            }
        );

        const res = await whatsappCloud.rejectStagedDocument(
            { id: "fd-br1", userId: "fd-br1", role: "FRONT_DESK", branchId: "br-1" },
            "msd-rej",
            { reason: "Blurry unreadable scan" },
            {
                prismaClient: prismaMock,
                deleteFileFn: async (p) => {
                    store.diskFiles.delete(p);
                    store.deletedFiles.push(p);
                },
            }
        );

        assert.equal(res.stagedDocument.status, "REJECTED");
        assert.equal(res.stagedDocument.rejectionReason, "Blurry unreadable scan");
        assert.deepEqual(store.deletedFiles, ["staging/whatsapp/m_rej_1.pdf.enc"]);
        assert.equal(store.auditLogs.some((a) => a.field === "staged_document_rejected"), true);
    });

    it("enforces HTTP RBAC on staged-documents while keeping /config strictly SUPER_ADMIN-only", async () => {
        store.stagedDocs.set("msd-br1", {
            id: "msd-br1",
            branchId: "br-1",
            studentId: null,
            status: "PENDING_REVIEW",
            mimeType: "application/pdf",
            fileSize: 120,
            externalMediaId: "m-http-1",
            stagedFileUrl: "staging/whatsapp/m1.pdf.enc",
        });

        // Non-staff denied on staged-documents
        for (const u of ["stu-u1", "tchr-1", "ra-1"]) {
            const r = await makeRequest(server, "GET", "/api/integrations/meta/staged-documents", {
                token: signToken(u),
            });
            assert.equal(r.status, 403);
        }

        // Branch-scoped Front Desk sees br-1 item; br-2 Front Desk sees empty
        const fd1 = await makeRequest(server, "GET", "/api/integrations/meta/staged-documents", {
            token: signToken("fd-br1"),
        });
        assert.equal(fd1.status, 200);
        assert.equal(fd1.body.data.items.length, 1);

        const fd2 = await makeRequest(server, "GET", "/api/integrations/meta/staged-documents", {
            token: signToken("fd-br2"),
        });
        assert.equal(fd2.status, 200);
        assert.equal(fd2.body.data.items.length, 0);

        // /config remains strictly SUPER_ADMIN only
        for (const nonSa of ["ba-br1", "fd-br1", "co-br1", "stu-u1", "tchr-1", "ra-1"]) {
            const cfg = await makeRequest(server, "GET", "/api/integrations/meta/config", {
                token: signToken(nonSa),
            });
            assert.equal(cfg.status, 403);
        }
        const saCfg = await makeRequest(server, "GET", "/api/integrations/meta/config", {
            token: signToken("sa-1"),
        });
        assert.equal(saCfg.status, 200);
    });
});
