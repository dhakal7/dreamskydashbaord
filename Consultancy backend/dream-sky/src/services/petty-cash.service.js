const prisma = require("../prisma");
const AppError = require("../utils/apiError");

/**
 * Petty Cash is STRICTLY restricted to Admin & Front Desk only.
 * All other roles (Counselor, Teacher, Student, Referral Agent) receive HTTP 403.
 */
const PETTY_CASH_ALLOWED_ROLES = Object.freeze([
    "SUPER_ADMIN",
    "BRANCH_ADMIN",
    "FRONT_DESK",
]);

const VALID_TYPES = new Set(["CASH_IN", "CASH_OUT"]);
const isValidBranchId = (value) => typeof value === "string" && value.trim().length > 0;

function assertPettyCashRole(currentUser) {
    if (!currentUser) throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    if (!PETTY_CASH_ALLOWED_ROLES.includes(currentUser.role)) {
        throw AppError.forbidden("Petty Cash is strictly restricted to Admin and Front Desk staff.", "FORBIDDEN");
    }
}

function resolveBranchScope(currentUser, requestedBranchId) {
    assertPettyCashRole(currentUser);
    if (currentUser.role === "SUPER_ADMIN") {
        return isValidBranchId(requestedBranchId) ? requestedBranchId.trim() : null;
    }
    if (!isValidBranchId(currentUser.branchId)) {
        throw AppError.forbidden("Your account lacks an assigned branch context.", "NO_BRANCH_CONTEXT");
    }
    return currentUser.branchId.trim();
}

function resolveWriteBranchId(currentUser, requestedBranchId) {
    const scoped = resolveBranchScope(currentUser, requestedBranchId);
    if (scoped) return scoped;
    if (currentUser.role === "SUPER_ADMIN" && isValidBranchId(currentUser.branchId)) {
        return currentUser.branchId.trim();
    }
    return null;
}

const includeEntryRelations = {
    branch: { select: { id: true, name: true } },
    recordedBy: { select: { id: true, firstName: true, lastName: true, role: true } },
    voidedBy: { select: { id: true, firstName: true, lastName: true, role: true } },
};

function validateEntryPayload(raw = {}, rowLabel = "") {
    const prefix = rowLabel ? `${rowLabel}: ` : "";
    const type = String(raw.type || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (!VALID_TYPES.has(type)) {
        throw AppError.badRequest(`${prefix}type must be CASH_IN or CASH_OUT.`, "VALIDATION_ERROR");
    }
    const amount = Number(raw.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
        throw AppError.badRequest(`${prefix}amount must be a positive number.`, "VALIDATION_ERROR");
    }
    const category = typeof raw.category === "string" && raw.category.trim() ? raw.category.trim() : "Misc";
    const description = typeof raw.description === "string" ? raw.description.trim() : "";
    if (!description) {
        throw AppError.badRequest(`${prefix}description is required.`, "VALIDATION_ERROR");
    }
    const entryDate = raw.entryDate ? new Date(raw.entryDate) : new Date();
    if (Number.isNaN(entryDate.getTime())) {
        throw AppError.badRequest(`${prefix}entryDate is invalid.`, "VALIDATION_ERROR");
    }
    const referenceNo = typeof raw.referenceNo === "string" && raw.referenceNo.trim() ? raw.referenceNo.trim() : null;
    return { type, amount, category, description, entryDate, referenceNo };
}

function getTodayDateString() {
    const npt = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });
    return npt;
}

async function listPettyCash(query = {}, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    const branchScope = resolveBranchScope(currentUser, query.branchId);
    const includeVoided = query.includeVoided !== "false" && query.includeVoided !== false;

    const where = {};
    if (branchScope) where.branchId = branchScope;
    if (query.from || query.to) {
        where.entryDate = {};
        if (query.from) where.entryDate.gte = new Date(query.from);
        if (query.to) where.entryDate.lte = new Date(query.to);
    }

    const allRows = await db.pettyCashEntry.findMany({
        where,
        include: includeEntryRelations,
        orderBy: [{ entryDate: "asc" }, { createdAt: "asc" }],
        take: Math.min(Math.max(parseInt(query.limit, 10) || 1000, 1), 2000),
    });

    // Compute chronological running balance excluding voided rows
    let balance = 0;
    const withBalance = allRows.map((entry) => {
        const amt = Number(entry.amount || 0);
        if (!entry.isVoided) {
            balance += entry.type === "CASH_IN" ? amt : -amt;
        }
        return {
            ...entry,
            amount: amt,
            runningBalance: balance,
        };
    });

    const todayStr = getTodayDateString();
    const activeEntries = withBalance.filter((e) => !e.isVoided);
    const totalCashIn = activeEntries.filter((e) => e.type === "CASH_IN").reduce((s, e) => s + e.amount, 0);
    const totalCashOut = activeEntries.filter((e) => e.type === "CASH_OUT").reduce((s, e) => s + e.amount, 0);
    const todayEntries = activeEntries.filter((e) => {
        const d = new Date(e.entryDate).toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });
        return d === todayStr;
    });

    const summary = {
        totalCashIn,
        totalCashOut,
        netBalance: totalCashIn - totalCashOut,
        todayCashIn: todayEntries.filter((e) => e.type === "CASH_IN").reduce((s, e) => s + e.amount, 0),
        todayCashOut: todayEntries.filter((e) => e.type === "CASH_OUT").reduce((s, e) => s + e.amount, 0),
        activeCount: activeEntries.length,
        voidedCount: withBalance.length - activeEntries.length,
    };

    const searchQ = typeof query.search === "string" ? query.search.trim().toLowerCase() : "";
    const typeFilter = query.type && VALID_TYPES.has(String(query.type).toUpperCase())
        ? String(query.type).toUpperCase()
        : null;
    const categoryFilter = typeof query.category === "string" && query.category.trim() && query.category !== "all"
        ? query.category.trim().toLowerCase()
        : null;

    const filtered = withBalance
        .filter((e) => {
            if (!includeVoided && e.isVoided) return false;
            if (typeFilter && e.type !== typeFilter) return false;
            if (categoryFilter && String(e.category || "").toLowerCase() !== categoryFilter) return false;
            if (searchQ) {
                const hay = `${e.description || ""} ${e.category || ""} ${e.referenceNo || ""} ${e.voidReason || ""}`.toLowerCase();
                if (!hay.includes(searchQ)) return false;
            }
            return true;
        })
        .reverse(); // Most recent entries at the top for viewing

    return { entries: filtered, summary };
}

async function createPettyCashEntry(body = {}, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    const branchId = resolveWriteBranchId(currentUser, body.branchId);
    const actorId = currentUser.userId || currentUser.id;
    const validated = validateEntryPayload(body);

    const created = await db.pettyCashEntry.create({
        data: {
            branchId,
            ...validated,
            recordedById: actorId,
        },
        include: includeEntryRelations,
    });

    if (db.auditLog?.create) {
        await db.auditLog.create({
            data: {
                actorId,
                entity: "PettyCashEntry",
                entityId: created.id,
                field: "created",
                oldValue: null,
                newValue: `${validated.type} ${validated.amount} (${validated.category})`,
            },
        }).catch(() => {});
    }

    return created;
}

async function bulkImportPettyCash(entries = [], currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    const branchId = resolveWriteBranchId(currentUser, options.branchId);
    const actorId = currentUser.userId || currentUser.id;

    if (!Array.isArray(entries) || entries.length === 0) {
        throw AppError.badRequest("entries must be a non-empty array.", "VALIDATION_ERROR");
    }
    if (entries.length > 500) {
        throw AppError.badRequest("Maximum 500 entries can be imported at once.", "VALIDATION_ERROR");
    }

    // Validate all rows before inserting so import is atomic
    const validatedRows = entries.map((row, idx) => validateEntryPayload(row, `Row ${idx + 1}`));

    const createdRows = await db.$transaction(async (tx) => {
        const results = [];
        for (const row of validatedRows) {
            const rec = await tx.pettyCashEntry.create({
                data: {
                    branchId,
                    ...row,
                    recordedById: actorId,
                },
            });
            results.push(rec);
        }
        return results;
    });

    if (db.auditLog?.create) {
        await db.auditLog.create({
            data: {
                actorId,
                entity: "PettyCashEntry",
                entityId: "bulk-import",
                field: "bulk_imported",
                oldValue: null,
                newValue: `${createdRows.length} historical entries imported`,
            },
        }).catch(() => {});
    }

    return { importedCount: createdRows.length, entries: createdRows };
}

async function voidPettyCashEntry(id, body = {}, currentUser = null, options = {}) {
    const db = options.prismaClient || prisma;
    const branchScope = resolveBranchScope(currentUser, null);
    const actorId = currentUser.userId || currentUser.id;
    const voidReason = typeof body.voidReason === "string" ? body.voidReason.trim() : "";

    if (!voidReason) {
        throw AppError.badRequest("A void reason is mandatory to void a petty cash entry.", "MISSING_VOID_REASON");
    }

    const existing = await db.pettyCashEntry.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound("Petty cash entry not found.", "PETTY_CASH_NOT_FOUND");
    if (currentUser.role !== "SUPER_ADMIN" && branchScope && existing.branchId !== branchScope) {
        throw AppError.forbidden("You can only void entries in your own branch.", "FORBIDDEN");
    }
    if (existing.isVoided) {
        throw AppError.badRequest("This petty cash entry is already voided.", "ALREADY_VOIDED");
    }

    const updated = await db.pettyCashEntry.update({
        where: { id },
        data: {
            isVoided: true,
            voidReason,
            voidedAt: new Date(),
            voidedById: actorId,
        },
        include: includeEntryRelations,
    });

    if (db.auditLog?.create) {
        await db.auditLog.create({
            data: {
                actorId,
                entity: "PettyCashEntry",
                entityId: id,
                field: "voided",
                oldValue: `${existing.type} ${existing.amount}`,
                newValue: voidReason,
            },
        }).catch(() => {});
    }

    return updated;
}

module.exports = {
    PETTY_CASH_ALLOWED_ROLES,
    listPettyCash,
    createPettyCashEntry,
    bulkImportPettyCash,
    voidPettyCashEntry,
    validateEntryPayload,
};
