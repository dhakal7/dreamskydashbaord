const parsePositiveInt = (raw, fallback) => {
    const parsed = Number.parseInt(String(raw ?? ""), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

/**
 * Builds hardened pg.Pool options without logging or altering credentials.
 *
 * @param {string} dbUrl
 * @param {NodeJS.ProcessEnv} [env=process.env]
 * @returns {import("pg").PoolConfig}
 */
function buildPoolOptions(dbUrl, env = process.env) {
    const isRemoteDb = Boolean(
        dbUrl.includes("supabase") ||
        dbUrl.includes("render.com") ||
        dbUrl.includes("neon.tech") ||
        dbUrl.includes("neon.com") ||
        env.DB_USE_SSL === "true"
    );

    return {
        connectionString: dbUrl,
        ssl: isRemoteDb ? { rejectUnauthorized: false } : false,
        max: parsePositiveInt(env.DB_POOL_MAX, 10),
        idleTimeoutMillis: parsePositiveInt(env.DB_POOL_IDLE_TIMEOUT_MS, 30_000),
        connectionTimeoutMillis: parsePositiveInt(env.DB_POOL_CONNECT_TIMEOUT_MS, 10_000),
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
    };
}

function sanitizePoolErrorMessage(message) {
    return String(message || "Unknown pool error").replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[REDACTED_DB_URL]");
}

/**
 * Attaches a safe error listener to a pg.Pool so idle client drops do not
 * become uncaught exceptions or leak database credentials in logs.
 *
 * @param {import("pg").Pool} pool
 * @param {Pick<Console, "error">} [logger=console]
 */
function attachPoolErrorHandler(pool, logger = console) {
    if (!pool || typeof pool.on !== "function") return;
    pool.on("error", (err) => {
        const code = err?.code || "PG_POOL_ERROR";
        const safeMessage = sanitizePoolErrorMessage(err?.message);
        logger.error(
            "[Database Pool] Idle PostgreSQL client error (pool will reconnect on next query):",
            code,
            safeMessage
        );
    });
}

module.exports = {
    parsePositiveInt,
    buildPoolOptions,
    attachPoolErrorHandler,
    sanitizePoolErrorMessage,
};
