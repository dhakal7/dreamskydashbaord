/* eslint-disable no-console */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env"), override: false });

const prisma = require("../prisma");
const { scanAndNotify45DayReminders } = require("../services/class-reminder.service");

async function main() {
  const result = await scanAndNotify45DayReminders();
  console.log(JSON.stringify(result, null, 2));
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (err) => {
    console.error("[run-class-45day-reminders] Error:", err);
    await prisma.$disconnect().catch(() => {});
    process.exit(1);
  });
