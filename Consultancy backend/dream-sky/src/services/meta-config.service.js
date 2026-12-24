"use strict";

const crypto = require("crypto");
const prisma = require("../prisma");
const AppError = require("../utils/apiError");
const {
    encrypt,
    decrypt,
    resolveEncryptionConfig,
    ALGORITHM,
    IV_LENGTH,
    AUTH_TAG_LENGTH,
} = require("../utils/encryption.util");

const VALID_META_PLATFORMS = Object.freeze([
    "FACEBOOK_LEADS",
    "INSTAGRAM_LEADS",
    "INSTAGRAM_DM",
    "WHATSAPP_CLOUD",
]);

const ENCRYPTED_ENVELOPE_PREFIX = "enc:v1:";

const PLATFORM_REQUIRED_ID_FIELD = Object.freeze({
    FACEBOOK_LEADS: "pageId",
    INSTAGRAM_LEADS: "pageId",
    INSTAGRAM_DM: "igAccountId",
    WHATSAPP_CLOUD: "phoneNumberId",
});

/**
 * Strictly enforces SUPER_ADMIN authorization on all Meta integration management actions.
 */
function assertSuperAdmin(currentUser) {
    if (!currentUser || (!currentUser.id && !currentUser.userId)) {
        throw AppError.unauthorized("Authentication required.", "UNAUTHORIZED");
    }
    if (currentUser.role !== "SUPER_ADMIN") {
        throw AppError.forbidden(
            "Only Super Administrators can access or manage Meta integration configurations.",
            "INSUFFICIENT_ROLE"
        );
    }
}

/**
 * Validates platform enum value.
 */
function normalizePlatform(rawPlatform) {
    const normalized = typeof rawPlatform === "string" ? rawPlatform.trim().toUpperCase() : "";
    if (!VALID_META_PLATFORMS.includes(normalized)) {
        throw AppError.badRequest(
            `Invalid Meta platform. Supported platforms: ${VALID_META_PLATFORMS.join(", ")}.`,
            "INVALID_META_PLATFORM"
        );
    }
    return normalized;
}

/**
 * Fail-closed encryption readiness check across ALL environments (including dev and test).
 * Unlike document attachments (which allow unencrypted dev fallback), Meta API credentials
 * MUST NEVER be stored or read without a valid 32-byte AES-256-GCM key.
 */
function assertCredentialEncryptionReady(env = process.env) {
    let config;
    try {
        config = resolveEncryptionConfig(env);
    } catch (_err) {
        throw new AppError(
            "Credential encryption configuration is invalid. Verify DOCUMENT_ENCRYPTION_KEY.",
            503,
            "ENCRYPTION_CONFIG_INVALID"
        );
    }

    if (!config || !config.isConfigured || !Buffer.isBuffer(config.key)) {
        throw new AppError(
            "Credential encryption key (DOCUMENT_ENCRYPTION_KEY) is not configured. Refusing to store or read Meta credentials without AES-256-GCM encryption.",
            503,
            "ENCRYPTION_NOT_CONFIGURED"
        );
    }

    return config;
}

/**
 * Computes a non-reversible SHA-256 fingerprint (`sha256:<12-hex>`) for audit comparison.
 * Exposes zero characters of the original secret.
 */
function computeSecretFingerprint(secret) {
    if (typeof secret !== "string" || !secret.trim()) return null;
    const digest = crypto.createHash("sha256").update(secret.trim(), "utf8").digest("hex");
    return `sha256:${digest.slice(0, 12)}`;
}

/**
 * Encrypts a plaintext credential string with AES-256-GCM into a versioned Base64 envelope.
 * Fails closed in all environments if DOCUMENT_ENCRYPTION_KEY is missing or invalid.
 */
function encryptSecretString(plaintext, env = process.env) {
    if (typeof plaintext !== "string" || !plaintext.trim()) {
        throw AppError.badRequest("Credential value must be a non-empty string.", "EMPTY_CREDENTIAL");
    }

    const config = assertCredentialEncryptionReady(env);
    const plainBuf = Buffer.from(plaintext.trim(), "utf8");

    let encryptedBuf;
    if (env === process.env) {
        encryptedBuf = encrypt(plainBuf);
    } else {
        const iv = crypto.randomBytes(IV_LENGTH);
        const cipher = crypto.createCipheriv(ALGORITHM, config.key, iv);
        const ciphertext = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
        const authTag = cipher.getAuthTag();
        encryptedBuf = Buffer.concat([iv, ciphertext, authTag]);
    }

    if (!Buffer.isBuffer(encryptedBuf) || encryptedBuf.length < IV_LENGTH + AUTH_TAG_LENGTH + 1) {
        throw new AppError("Credential encryption failed.", 500, "CREDENTIAL_ENCRYPTION_FAILED");
    }

    return `${ENCRYPTED_ENVELOPE_PREFIX}${encryptedBuf.toString("base64")}`;
}

/**
 * Decrypts a versioned AES-256-GCM credential envelope.
 * Fails closed if encryption key is unconfigured or if the authentication tag fails verification.
 */
function decryptSecretString(envelope, env = process.env) {
    if (typeof envelope !== "string" || !envelope.startsWith(ENCRYPTED_ENVELOPE_PREFIX)) {
        throw new AppError(
            "Stored credential envelope is missing or malformed.",
            500,
            "INVALID_CREDENTIAL_ENVELOPE"
        );
    }

    const config = assertCredentialEncryptionReady(env);
    const b64 = envelope.slice(ENCRYPTED_ENVELOPE_PREFIX.length);
    if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
        throw new AppError(
            "Stored credential ciphertext is malformed.",
            500,
            "INVALID_CREDENTIAL_ENVELOPE"
        );
    }

    const encryptedBuf = Buffer.from(b64, "base64");
    if (encryptedBuf.length < IV_LENGTH + AUTH_TAG_LENGTH + 1) {
        throw new AppError(
            "Stored credential ciphertext is truncated or corrupted.",
            500,
            "CREDENTIAL_DECRYPTION_FAILED"
        );
    }

    try {
        if (env === process.env) {
            return decrypt(encryptedBuf).toString("utf8");
        }
        const iv = encryptedBuf.subarray(0, IV_LENGTH);
        const authTag = encryptedBuf.subarray(encryptedBuf.length - AUTH_TAG_LENGTH);
        const ciphertext = encryptedBuf.subarray(IV_LENGTH, encryptedBuf.length - AUTH_TAG_LENGTH);
        const decipher = crypto.createDecipheriv(ALGORITHM, config.key, iv);
        decipher.setAuthTag(authTag);
        return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    } catch (_err) {
        throw new AppError(
            "Failed to decrypt stored Meta credential (key mismatch or corrupted ciphertext).",
            500,
            "CREDENTIAL_DECRYPTION_FAILED"
        );
    }
}

/**
 * Evaluates offline readiness for a platform record without making any external network calls.
 */
function evaluatePlatformReadiness(record, platform, env = process.env) {
    const missing = [];
    let encryptionReady = false;
    try {
        const cfg = resolveEncryptionConfig(env);
        encryptionReady = Boolean(cfg && cfg.isConfigured);
    } catch (_err) {
        encryptionReady = false;
    }

    if (!encryptionReady) missing.push("DOCUMENT_ENCRYPTION_KEY");

    const hasEnvAppSecret = Boolean(typeof env.META_APP_SECRET === "string" && env.META_APP_SECRET.trim());
    const hasEnvVerifyToken = Boolean(
        typeof env.META_WEBHOOK_VERIFY_TOKEN === "string" && env.META_WEBHOOK_VERIFY_TOKEN.trim()
    );

    // Single source of truth: shared global /api/webhooks/meta verifies strictly against
    // environment variables (META_APP_SECRET and META_WEBHOOK_VERIFY_TOKEN).
    // DB-stored encryptedAppSecret / encryptedVerifyToken are reserved/unused and MUST NOT
    // falsely satisfy webhook readiness.
    const hasAccessToken = Boolean(record?.encryptedAccessToken);
    const hasAppSecret = hasEnvAppSecret;
    const hasVerifyToken = hasEnvVerifyToken;

    if (!hasAccessToken) missing.push("accessToken");
    if (!hasAppSecret) missing.push("META_APP_SECRET");
    if (!hasVerifyToken) missing.push("META_WEBHOOK_VERIFY_TOKEN");
    if (!record?.defaultBranchId) missing.push("defaultBranchId");

    const requiredIdField = PLATFORM_REQUIRED_ID_FIELD[platform];
    if (requiredIdField && !record?.[requiredIdField]) {
        missing.push(requiredIdField);
    }

    return {
        isReady: missing.length === 0,
        isEnabled: Boolean(record?.isEnabled),
        encryptionReady,
        webhookSecretConfigured: hasAppSecret,
        webhookVerifyTokenConfigured: hasVerifyToken,
        webhookSecretSource: "ENV",
        dbReservedAppSecretPresent: Boolean(record?.encryptedAppSecret),
        dbReservedVerifyTokenPresent: Boolean(record?.encryptedVerifyToken),
        missingRequirements: missing,
    };
}

/**
 * Produces a strictly redacted public representation of a MetaIntegrationConfig row.
 * NEVER includes encrypted ciphertexts or plaintext secrets.
 */
function sanitizeConfigRecord(record, platformOverride = null, env = process.env) {
    const platform = platformOverride || record?.platform;
    const readiness = evaluatePlatformReadiness(record, platform, env);

    if (!record) {
        return {
            id: null,
            platform,
            configured: false,
            isEnabled: false,
            defaultBranchId: null,
            pageId: null,
            igAccountId: null,
            wabaId: null,
            phoneNumberId: null,
            businessAccountId: null,
            hasAccessToken: false,
            hasAppSecretOverride: false,
            hasVerifyTokenOverride: false,
            tokenFingerprint: null,
            tokenKeyVersion: 0,
            tokenRotatedAt: null,
            formFieldMappings: null,
            settings: null,
            updatedById: null,
            createdAt: null,
            updatedAt: null,
            readiness,
        };
    }

    return {
        id: record.id,
        platform: record.platform,
        configured: true,
        isEnabled: Boolean(record.isEnabled),
        defaultBranchId: record.defaultBranchId || null,
        pageId: record.pageId || null,
        igAccountId: record.igAccountId || null,
        wabaId: record.wabaId || null,
        phoneNumberId: record.phoneNumberId || null,
        businessAccountId: record.businessAccountId || null,
        hasAccessToken: Boolean(record.encryptedAccessToken),
        hasAppSecretOverride: Boolean(record.encryptedAppSecret),
        hasVerifyTokenOverride: Boolean(record.encryptedVerifyToken),
        tokenFingerprint: record.tokenFingerprint || null,
        tokenKeyVersion: record.tokenKeyVersion ?? 1,
        tokenRotatedAt: record.tokenRotatedAt ? new Date(record.tokenRotatedAt).toISOString() : null,
        formFieldMappings: record.formFieldMappings ?? null,
        settings: record.settings ?? null,
        updatedById: record.updatedById || null,
        createdAt: record.createdAt ? new Date(record.createdAt).toISOString() : null,
        updatedAt: record.updatedAt ? new Date(record.updatedAt).toISOString() : null,
        readiness,
    };
}

function cleanOptionalString(val) {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val !== "string") {
        throw AppError.badRequest("Expected string or null configuration field.", "VALIDATION_ERROR");
    }
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
}

async function validateBranchIfProvided(prismaClient, branchId) {
    if (!branchId) return;
    const branch = await prismaClient.branch.findUnique({
        where: { id: branchId },
        select: { id: true, isActive: true },
    });
    if (!branch) {
        throw AppError.notFound("Specified defaultBranchId does not exist.", "BRANCH_NOT_FOUND");
    }
    if (branch.isActive === false) {
        throw AppError.badRequest("Specified defaultBranchId is inactive.", "INACTIVE_BRANCH");
    }
}

function buildAuditSnapshot(sanitized) {
    return JSON.stringify({
        platform: sanitized.platform,
        isEnabled: sanitized.isEnabled,
        defaultBranchId: sanitized.defaultBranchId,
        pageId: sanitized.pageId,
        igAccountId: sanitized.igAccountId,
        wabaId: sanitized.wabaId,
        phoneNumberId: sanitized.phoneNumberId,
        businessAccountId: sanitized.businessAccountId,
        hasAccessToken: sanitized.hasAccessToken,
        hasAppSecretOverride: sanitized.hasAppSecretOverride,
        hasVerifyTokenOverride: sanitized.hasVerifyTokenOverride,
        tokenFingerprint: sanitized.tokenFingerprint,
        tokenKeyVersion: sanitized.tokenKeyVersion,
    });
}

/**
 * Lists sanitized configuration & readiness status for all 4 supported Meta platforms.
 */
async function listIntegrationConfigs(currentUser, options = {}) {
    assertSuperAdmin(currentUser);
    const prismaClient = options.prismaClient || prisma;
    const env = options.env || process.env;

    const rows = await prismaClient.metaIntegrationConfig.findMany({
        orderBy: { platform: "asc" },
    });

    const byPlatform = new Map((rows || []).map((r) => [r.platform, r]));
    return VALID_META_PLATFORMS.map((platform) =>
        sanitizeConfigRecord(byPlatform.get(platform) || null, platform, env)
    );
}

/**
 * Retrieves sanitized configuration & readiness status for a single Meta platform.
 */
async function getIntegrationConfig(currentUser, rawPlatform, options = {}) {
    assertSuperAdmin(currentUser);
    const platform = normalizePlatform(rawPlatform);
    const prismaClient = options.prismaClient || prisma;
    const env = options.env || process.env;

    const row = await prismaClient.metaIntegrationConfig.findUnique({
        where: { platform },
    });

    return sanitizeConfigRecord(row || null, platform, env);
}

/**
 * Runs a Meta integration configuration mutation inside a serialized transaction:
 * - Acquires a PostgreSQL transaction-scoped advisory lock per platform when
 *   `tx.$executeRaw` is available so concurrent creates/updates/rotations serialize.
 * - Retries once on Prisma `P2002` unique constraint conflict (for concurrent
 *   create-vs-create when advisory locking is unavailable), then returns 409.
 */
async function runMetaConfigTransaction(prismaClient, platform, workFn) {
    const lockKey = `meta_integration_config:${platform}`;
    const executeOnce = async () => {
        const runner = async (tx) => {
            if (typeof tx.$executeRaw === "function") {
                await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
            }
            return workFn(tx);
        };
        return typeof prismaClient.$transaction === "function"
            ? prismaClient.$transaction(runner)
            : runner(prismaClient);
    };

    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            return await executeOnce();
        } catch (err) {
            if (err && err.code === "P2002") {
                if (attempt < maxAttempts) continue;
                throw AppError.conflict(
                    `Concurrent configuration update detected for ${platform}. Please retry.`,
                    "CONCURRENT_CONFIG_UPDATE"
                );
            }
            throw err;
        }
    }
}

/**
 * Creates or updates a Meta platform configuration with AES-256-GCM encrypted credentials
 * and records an AuditLog entry containing redacted fingerprints only.
 * Reads the existing row INSIDE the serialized transaction to avoid TOCTOU races.
 */
async function upsertIntegrationConfig(currentUser, rawPlatform, body = {}, options = {}) {
    assertSuperAdmin(currentUser);
    const platform = normalizePlatform(rawPlatform);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw AppError.badRequest("Configuration payload must be a JSON object.", "VALIDATION_ERROR");
    }

    const prismaClient = options.prismaClient || prisma;
    const env = options.env || process.env;
    const actorId = currentUser.userId || currentUser.id;

    const hasSecretInput =
        body.accessToken !== undefined ||
        body.appSecret !== undefined ||
        body.verifyToken !== undefined;

    if (hasSecretInput) {
        assertCredentialEncryptionReady(env);
    }

    const baseUpdateData = {
        updatedById: actorId,
    };

    if (body.isEnabled !== undefined) {
        if (typeof body.isEnabled !== "boolean") {
            throw AppError.badRequest("Field 'isEnabled' must be a boolean.", "VALIDATION_ERROR");
        }
        baseUpdateData.isEnabled = body.isEnabled;
    }

    for (const field of [
        "defaultBranchId",
        "pageId",
        "igAccountId",
        "wabaId",
        "phoneNumberId",
        "businessAccountId",
    ]) {
        if (body[field] !== undefined) {
            baseUpdateData[field] = cleanOptionalString(body[field]);
        }
    }

    if (body.formFieldMappings !== undefined) {
        if (body.formFieldMappings !== null && typeof body.formFieldMappings !== "object") {
            throw AppError.badRequest("Field 'formFieldMappings' must be an object or null.", "VALIDATION_ERROR");
        }
        baseUpdateData.formFieldMappings = body.formFieldMappings;
    }

    if (body.settings !== undefined) {
        if (body.settings !== null && typeof body.settings !== "object") {
            throw AppError.badRequest("Field 'settings' must be an object or null.", "VALIDATION_ERROR");
        }
        baseUpdateData.settings = body.settings;
    }

    let rotatedToken = false;
    if (body.accessToken !== undefined) {
        if (body.accessToken === null) {
            baseUpdateData.encryptedAccessToken = null;
            baseUpdateData.tokenFingerprint = null;
        } else {
            baseUpdateData.encryptedAccessToken = encryptSecretString(body.accessToken, env);
            baseUpdateData.tokenFingerprint = computeSecretFingerprint(body.accessToken);
            rotatedToken = true;
        }
    }

    if (body.appSecret !== undefined) {
        baseUpdateData.encryptedAppSecret =
            body.appSecret === null ? null : encryptSecretString(body.appSecret, env);
        if (body.appSecret !== null) rotatedToken = true;
    }

    if (body.verifyToken !== undefined) {
        baseUpdateData.encryptedVerifyToken =
            body.verifyToken === null ? null : encryptSecretString(body.verifyToken, env);
        if (body.verifyToken !== null) rotatedToken = true;
    }

    return runMetaConfigTransaction(prismaClient, platform, async (tx) => {
        const existing = await tx.metaIntegrationConfig.findUnique({
            where: { platform },
        });

        const nextDefaultBranchId =
            body.defaultBranchId !== undefined
                ? cleanOptionalString(body.defaultBranchId)
                : (existing?.defaultBranchId ?? null);

        await validateBranchIfProvided(tx, nextDefaultBranchId);

        const updateData = { ...baseUpdateData };
        if (rotatedToken) {
            updateData.tokenKeyVersion = (existing?.tokenKeyVersion ?? 0) + 1;
            updateData.tokenRotatedAt = new Date();
        }

        // Fail-closed readiness check if enabling the integration
        const mergedCandidate = {
            ...(existing || {}),
            ...updateData,
            platform,
        };
        if (mergedCandidate.isEnabled === true) {
            const readiness = evaluatePlatformReadiness(mergedCandidate, platform, env);
            if (!readiness.isReady) {
                throw AppError.badRequest(
                    `Cannot enable ${platform} while required configuration is missing: ${readiness.missingRequirements.join(", ")}.`,
                    "INTEGRATION_NOT_READY"
                );
            }
        }

        const savedRow = existing
            ? await tx.metaIntegrationConfig.update({
                  where: { platform },
                  data: updateData,
              })
            : await tx.metaIntegrationConfig.create({
                  data: {
                      platform,
                      isEnabled: false,
                      tokenKeyVersion: rotatedToken ? 1 : 0,
                      ...updateData,
                  },
              });

        const sanitizedOldLocal = sanitizeConfigRecord(existing || null, platform, env);
        const sanitizedNewLocal = sanitizeConfigRecord(savedRow, platform, env);

        await tx.auditLog.create({
            data: {
                actorId,
                entity: "MetaIntegrationConfig",
                entityId: savedRow.id || platform,
                field: existing ? "config_updated" : "config_created",
                oldValue: existing ? buildAuditSnapshot(sanitizedOldLocal) : null,
                newValue: buildAuditSnapshot(sanitizedNewLocal),
            },
        });

        return sanitizedNewLocal;
    });
}

/**
 * Rotates encrypted Meta credentials for a platform, increments `tokenKeyVersion`,
 * stamps `tokenRotatedAt`, and logs a secret-free AuditLog entry.
 * Reads the existing row INSIDE the serialized transaction to avoid lost updates.
 */
async function rotateIntegrationCredentials(currentUser, rawPlatform, body = {}, options = {}) {
    assertSuperAdmin(currentUser);
    const platform = normalizePlatform(rawPlatform);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw AppError.badRequest("Credential rotation payload must be a JSON object.", "VALIDATION_ERROR");
    }

    const hasAnySecret =
        (typeof body.accessToken === "string" && body.accessToken.trim().length > 0) ||
        (typeof body.appSecret === "string" && body.appSecret.trim().length > 0) ||
        (typeof body.verifyToken === "string" && body.verifyToken.trim().length > 0);

    if (!hasAnySecret) {
        throw AppError.badRequest(
            "Provide at least one non-empty credential ('accessToken', 'appSecret', or 'verifyToken') to rotate.",
            "MISSING_ROTATION_CREDENTIAL"
        );
    }

    const prismaClient = options.prismaClient || prisma;
    const env = options.env || process.env;
    const actorId = currentUser.userId || currentUser.id;

    assertCredentialEncryptionReady(env);

    const encryptedMutation = {
        updatedById: actorId,
    };
    const rotatedFields = [];
    if (typeof body.accessToken === "string" && body.accessToken.trim()) {
        encryptedMutation.encryptedAccessToken = encryptSecretString(body.accessToken, env);
        encryptedMutation.tokenFingerprint = computeSecretFingerprint(body.accessToken);
        rotatedFields.push("accessToken");
    }
    if (typeof body.appSecret === "string" && body.appSecret.trim()) {
        encryptedMutation.encryptedAppSecret = encryptSecretString(body.appSecret, env);
        rotatedFields.push("appSecret");
    }
    if (typeof body.verifyToken === "string" && body.verifyToken.trim()) {
        encryptedMutation.encryptedVerifyToken = encryptSecretString(body.verifyToken, env);
        rotatedFields.push("verifyToken");
    }

    return runMetaConfigTransaction(prismaClient, platform, async (tx) => {
        const existing = await tx.metaIntegrationConfig.findUnique({
            where: { platform },
        });

        const nextVersion = (existing?.tokenKeyVersion ?? 0) + 1;
        const now = new Date();
        const mutation = {
            ...encryptedMutation,
            tokenKeyVersion: nextVersion,
            tokenRotatedAt: now,
        };

        const savedRow = existing
            ? await tx.metaIntegrationConfig.update({
                  where: { platform },
                  data: mutation,
              })
            : await tx.metaIntegrationConfig.create({
                  data: {
                      platform,
                      isEnabled: false,
                      ...mutation,
                  },
              });

        await tx.auditLog.create({
            data: {
                actorId,
                entity: "MetaIntegrationConfig",
                entityId: savedRow.id || platform,
                field: "credentials_rotated",
                oldValue: JSON.stringify({
                    platform,
                    tokenKeyVersion: existing?.tokenKeyVersion ?? 0,
                    tokenFingerprint: existing?.tokenFingerprint ?? null,
                }),
                newValue: JSON.stringify({
                    platform,
                    rotatedFields,
                    tokenKeyVersion: savedRow.tokenKeyVersion,
                    tokenFingerprint: savedRow.tokenFingerprint ?? null,
                    rotatedAt: now.toISOString(),
                }),
            },
        });

        return sanitizeConfigRecord(savedRow, platform, env);
    });
}

/**
 * Safe offline connection-readiness check (ZERO external network or Meta Graph API calls).
 * Verifies encryption availability, global webhook secrets, branch assignment, and
 * in-memory decryptability of stored encrypted credentials (without returning plaintext).
 */
async function checkIntegrationReadiness(currentUser, options = {}) {
    assertSuperAdmin(currentUser);
    const prismaClient = options.prismaClient || prisma;
    const env = options.env || process.env;

    let encryptionConfigured = false;
    let encryptionError = null;
    try {
        assertCredentialEncryptionReady(env);
        encryptionConfigured = true;
    } catch (err) {
        encryptionConfigured = false;
        encryptionError = err.code || "ENCRYPTION_NOT_CONFIGURED";
    }

    const rows = await prismaClient.metaIntegrationConfig.findMany({
        orderBy: { platform: "asc" },
    });
    const byPlatform = new Map((rows || []).map((r) => [r.platform, r]));

    const platforms = [];
    for (const platform of VALID_META_PLATFORMS) {
        const row = byPlatform.get(platform) || null;
        const baseReadiness = evaluatePlatformReadiness(row, platform, env);
        let credentialsDecryptable = null;

        if (row && (row.encryptedAccessToken || row.encryptedAppSecret || row.encryptedVerifyToken)) {
            if (!encryptionConfigured) {
                credentialsDecryptable = false;
            } else {
                try {
                    if (row.encryptedAccessToken) decryptSecretString(row.encryptedAccessToken, env);
                    if (row.encryptedAppSecret) decryptSecretString(row.encryptedAppSecret, env);
                    if (row.encryptedVerifyToken) decryptSecretString(row.encryptedVerifyToken, env);
                    credentialsDecryptable = true;
                } catch (_err) {
                    credentialsDecryptable = false;
                }
            }
        }

        platforms.push({
            platform,
            configured: Boolean(row),
            isEnabled: Boolean(row?.isEnabled),
            isReady: baseReadiness.isReady && credentialsDecryptable !== false,
            credentialsDecryptable,
            missingRequirements: baseReadiness.missingRequirements,
        });
    }

    return {
        checkedAt: new Date().toISOString(),
        externalNetworkCallsPerformed: false,
        encryptionConfigured,
        encryptionError,
        globalWebhookAppSecretConfigured: Boolean(
            typeof env.META_APP_SECRET === "string" && env.META_APP_SECRET.trim()
        ),
        globalWebhookVerifyTokenConfigured: Boolean(
            typeof env.META_WEBHOOK_VERIFY_TOKEN === "string" && env.META_WEBHOOK_VERIFY_TOKEN.trim()
        ),
        platforms,
    };
}

/**
 * Internal server-only credential resolver for future ingestion/messaging workers.
 * NEVER expose this function through any HTTP controller.
 */
async function resolveDecryptedPlatformCredentials(rawPlatform, options = {}) {
    if (!options || options.internalCaller !== true) {
        throw AppError.forbidden(
            "Decrypted platform credentials are restricted to internal server services.",
            "INTERNAL_ONLY"
        );
    }

    const platform = normalizePlatform(rawPlatform);
    const prismaClient = options.prismaClient || prisma;
    const env = options.env || process.env;

    assertCredentialEncryptionReady(env);

    const row = await prismaClient.metaIntegrationConfig.findUnique({
        where: { platform },
    });
    if (!row) return null;

    return {
        platform: row.platform,
        isEnabled: Boolean(row.isEnabled),
        defaultBranchId: row.defaultBranchId || null,
        pageId: row.pageId || null,
        igAccountId: row.igAccountId || null,
        wabaId: row.wabaId || null,
        phoneNumberId: row.phoneNumberId || null,
        businessAccountId: row.businessAccountId || null,
        accessToken: row.encryptedAccessToken ? decryptSecretString(row.encryptedAccessToken, env) : null,
        // Shared webhook verification secrets always resolve strictly from environment variables.
        appSecret:
            typeof env.META_APP_SECRET === "string" && env.META_APP_SECRET.trim()
                ? env.META_APP_SECRET.trim()
                : null,
        verifyToken:
            typeof env.META_WEBHOOK_VERIFY_TOKEN === "string" && env.META_WEBHOOK_VERIFY_TOKEN.trim()
                ? env.META_WEBHOOK_VERIFY_TOKEN.trim()
                : null,
    };
}

module.exports = {
    VALID_META_PLATFORMS,
    ENCRYPTED_ENVELOPE_PREFIX,
    assertSuperAdmin,
    normalizePlatform,
    assertCredentialEncryptionReady,
    computeSecretFingerprint,
    encryptSecretString,
    decryptSecretString,
    sanitizeConfigRecord,
    listIntegrationConfigs,
    getIntegrationConfig,
    upsertIntegrationConfig,
    rotateIntegrationCredentials,
    checkIntegrationReadiness,
    resolveDecryptedPlatformCredentials,
};
