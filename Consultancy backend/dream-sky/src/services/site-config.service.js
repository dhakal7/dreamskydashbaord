const prisma = require("../prisma");
const AppError = require("../utils/apiError");

const ENTITY = "PublicSiteConfig";
const ENTITY_ID = "global";
const FIELD = "landing_page_visibility";
const CACHE_TTL_MS = 15 * 1000;

let cachedState = null; // { landingPageEnabled, updatedAt, updatedBy, expiresAtMs }

function clearSiteConfigCache() {
  cachedState = null;
}

function parseStoredValue(raw) {
  if (!raw || typeof raw !== "string") return { landingPageEnabled: false };
  try {
    const parsed = JSON.parse(raw);
    return {
      landingPageEnabled: Boolean(parsed && parsed.landingPageEnabled === true),
    };
  } catch {
    return { landingPageEnabled: false };
  }
}

async function readLatestConfigRecord(prismaClient = prisma, useCache = true) {
  const isDefaultPrisma = prismaClient === prisma;
  const nowMs = Date.now();
  if (useCache && isDefaultPrisma && cachedState && cachedState.expiresAtMs > nowMs) {
    return {
      landingPageEnabled: cachedState.landingPageEnabled,
      updatedAt: cachedState.updatedAt,
      updatedBy: cachedState.updatedBy,
    };
  }

  const latest = await prismaClient.auditLog.findFirst({
    where: {
      entity: ENTITY,
      entityId: ENTITY_ID,
      field: FIELD,
    },
    orderBy: { timestamp: "desc" },
    select: {
      newValue: true,
      timestamp: true,
      actor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  });

  const parsed = parseStoredValue(latest?.newValue);
  const updatedAt = latest?.timestamp ? new Date(latest.timestamp).toISOString() : null;
  const updatedBy = latest?.actor
    ? {
        id: latest.actor.id,
        name: `${latest.actor.firstName || ""} ${latest.actor.lastName || ""}`.trim() || latest.actor.email,
        email: latest.actor.email,
      }
    : null;

  if (isDefaultPrisma) {
    cachedState = {
      landingPageEnabled: parsed.landingPageEnabled,
      updatedAt,
      updatedBy,
      expiresAtMs: nowMs + CACHE_TTL_MS,
    };
  }

  return {
    landingPageEnabled: parsed.landingPageEnabled,
    updatedAt,
    updatedBy,
  };
}

/**
 * Unauthenticated public site configuration getter.
 * Fails closed to { landingPageEnabled: false } so CRM login is never blocked on DB hiccups.
 */
async function getPublicSiteConfig(options = {}) {
  const prismaClient = options.prismaClient || prisma;
  try {
    const state = await readLatestConfigRecord(prismaClient, options.useCache !== false);
    return { landingPageEnabled: Boolean(state.landingPageEnabled) };
  } catch (err) {
    console.error("[SiteConfig] Failed to read public visibility state, defaulting to OFF:", err?.message || err);
    return { landingPageEnabled: false };
  }
}

/**
 * Admin-only getter for full visibility setting metadata.
 */
async function getAdminSiteConfig(currentUser, options = {}) {
  if (!currentUser) {
    throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
  }
  if (currentUser.role !== "SUPER_ADMIN") {
    throw AppError.forbidden("Only Super Administrators can view public website visibility settings.", "INSUFFICIENT_ROLE");
  }

  const prismaClient = options.prismaClient || prisma;
  const state = await readLatestConfigRecord(prismaClient, options.useCache !== false);
  return {
    landingPageEnabled: Boolean(state.landingPageEnabled),
    updatedAt: state.updatedAt,
    updatedBy: state.updatedBy,
  };
}

/**
 * Admin-only toggle updater. Persists an AuditLog row (zero Prisma migrations required).
 */
async function updatePublicSiteConfig(currentUser, body = {}, options = {}) {
  if (!currentUser) {
    throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
  }
  if (currentUser.role !== "SUPER_ADMIN") {
    throw AppError.forbidden("Only Super Administrators can update public website visibility.", "INSUFFICIENT_ROLE");
  }

  if (!body || typeof body.landingPageEnabled !== "boolean") {
    throw AppError.badRequest("Field 'landingPageEnabled' must be a strict boolean.", "VALIDATION_ERROR");
  }

  const prismaClient = options.prismaClient || prisma;
  const previous = await readLatestConfigRecord(prismaClient, false);
  const nextVal = body.landingPageEnabled;
  const actorId = currentUser.userId || currentUser.id || null;

  const created = await prismaClient.auditLog.create({
    data: {
      actorId,
      entity: ENTITY,
      entityId: ENTITY_ID,
      field: FIELD,
      oldValue: JSON.stringify({ landingPageEnabled: Boolean(previous.landingPageEnabled) }),
      newValue: JSON.stringify({ landingPageEnabled: nextVal }),
    },
    select: {
      timestamp: true,
      actor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  });

  clearSiteConfigCache();

  const updatedAt = created?.timestamp ? new Date(created.timestamp).toISOString() : new Date().toISOString();
  const updatedBy = created?.actor
    ? {
        id: created.actor.id,
        name: `${created.actor.firstName || ""} ${created.actor.lastName || ""}`.trim() || created.actor.email,
        email: created.actor.email,
      }
    : actorId
    ? {
        id: actorId,
        name: `${currentUser.firstName || ""} ${currentUser.lastName || ""}`.trim() || currentUser.email || "Super Admin",
        email: currentUser.email || "",
      }
    : null;

  if (prismaClient === prisma) {
    cachedState = {
      landingPageEnabled: nextVal,
      updatedAt,
      updatedBy,
      expiresAtMs: Date.now() + CACHE_TTL_MS,
    };
  }

  return {
    landingPageEnabled: nextVal,
    updatedAt,
    updatedBy,
  };
}

module.exports = {
  getPublicSiteConfig,
  getAdminSiteConfig,
  updatePublicSiteConfig,
  clearSiteConfigCache,
};
