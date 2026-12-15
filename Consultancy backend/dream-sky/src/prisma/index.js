require("dotenv").config({ override: false });
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");
const { validateDatabaseUrl } = require("../config");
const { buildPoolOptions, attachPoolErrorHandler } = require("./pool-config");

const globalForPrisma = global;

const getClient = () => {
    // Validate database configuration before constructing any pool or client
    const dbUrl = validateDatabaseUrl(process.env.DATABASE_URL, process.env.NODE_ENV);

    const pool = new Pool(buildPoolOptions(dbUrl, process.env));
    attachPoolErrorHandler(pool, console);

    const adapter = new PrismaPg(pool);
    const client = new PrismaClient({
        adapter,
        log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
    });

    client.$pool = pool;
    return client;
};

const prisma = globalForPrisma.prisma ?? getClient();

if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = prisma;
}

module.exports = prisma;
