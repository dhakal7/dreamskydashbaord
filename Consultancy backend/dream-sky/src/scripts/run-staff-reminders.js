/* eslint-disable no-console */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env"), override: false });

const prisma = require("../prisma");
const { runScheduledStaffReminders } = require("../services/staff-reminder.service");

async function main() {
  const force = process.argv.includes("--force");
  const result = await runScheduledStaffReminders({
    trigger: force ? "CRON_FORCED" : "CRON",
    force,
  });
  console.log(JSON.stringify(result, null, 2));
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (err) => {
    console.error("[run-staff-reminders] Error:", err);
    await prisma.$disconnect().catch(() => {});
    process.exit(1);
  });
