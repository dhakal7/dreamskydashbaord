/**
 * Standalone cPanel-safe cron script for Document Expiry Alerts
 * (Passport 6-month rule, NOC & English Test 30-day rule).
 *
 * Suggested cPanel Cron (daily at 9:00 AM NPT):
 *   0 9 * * * source /home4/dreamsky/nodevenv/backend/20/bin/activate && cd /home4/dreamsky/backend && node src/scripts/run-document-expiry-alerts.js >> /home4/dreamsky/logs/doc-expiry-alerts.log 2>&1
 */
require("dotenv").config({ override: false, quiet: true });
const prisma = require("../prisma");
const { syncDocumentExpiryAlerts } = require("../services/document-expiry.service");

(async () => {
    try {
        const result = await syncDocumentExpiryAlerts();
        console.log(`[${new Date().toISOString()}] Document expiry sweep complete:`, result);
        await prisma.$disconnect();
        process.exit(0);
    } catch (err) {
        console.error(`[${new Date().toISOString()}] Document expiry sweep failed:`, err);
        await prisma.$disconnect().catch(() => {});
        process.exit(1);
    }
})();
