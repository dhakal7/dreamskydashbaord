"use strict";

/**
 * Additive, non-destructive seeder for DreamSky CRM study destination countries.
 * Safely inserts missing study destinations (Malta, Cyprus, France, Spain, etc.)
 * into the `Country` table without modifying or deleting any existing countries.
 *
 * Usage:
 *   node src/scripts/seed-study-countries.js
 */

const STUDY_DESTINATION_COUNTRIES = Object.freeze([
  { name: "Australia", code: "AU" },
  { name: "United Kingdom", code: "UK" },
  { name: "Canada", code: "CA" },
  { name: "United States", code: "US" },
  { name: "New Zealand", code: "NZ" },
  { name: "Malta", code: "MT" },
  { name: "Cyprus", code: "CY" },
  { name: "France", code: "FR" },
  { name: "Spain", code: "ES" },
  { name: "Germany", code: "DE" },
  { name: "Ireland", code: "IE" },
  { name: "Italy", code: "IT" },
  { name: "Netherlands", code: "NL" },
  { name: "Denmark", code: "DK" },
  { name: "Finland", code: "FI" },
  { name: "Sweden", code: "SE" },
  { name: "Japan", code: "JP" },
  { name: "South Korea", code: "KR" },
  { name: "United Arab Emirates", code: "AE" },
]);

async function seedStudyDestinationCountries(prismaClient) {
  const client = prismaClient || require("../prisma");
  const existing = await client.country.findMany();

  const existingNames = new Set(
    existing
      .map((c) => (typeof c.name === "string" ? c.name.trim().toLowerCase() : ""))
      .filter(Boolean)
  );
  const existingCodes = new Set(
    existing
      .map((c) => (typeof c.code === "string" ? c.code.trim().toUpperCase() : ""))
      .filter(Boolean)
  );
  // UK and GB represent the same destination
  if (existingCodes.has("UK")) existingCodes.add("GB");
  if (existingCodes.has("GB")) existingCodes.add("UK");

  const created = [];
  const skipped = [];

  for (const dest of STUDY_DESTINATION_COUNTRIES) {
    const normName = dest.name.trim().toLowerCase();
    const normCode = dest.code.trim().toUpperCase();

    if (existingNames.has(normName) || existingCodes.has(normCode)) {
      skipped.push(dest);
      continue;
    }

    const row = await client.country.create({
      data: {
        name: dest.name,
        code: normCode,
      },
    });
    created.push(row);
    existingNames.add(normName);
    existingCodes.add(normCode);
  }

  return { created, skipped };
}

if (require.main === module) {
  require("dotenv").config();
  const prisma = require("../prisma");
  seedStudyDestinationCountries(prisma)
    .then(({ created, skipped }) => {
      console.log(
        `[seed-study-countries] Added ${created.length} new country record(s); preserved ${skipped.length} existing.`
      );
      for (const c of created) {
        console.log(`  + ${c.name} (${c.code})`);
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error("[seed-study-countries] Failed:", err.message);
      process.exit(1);
    });
}

module.exports = {
  STUDY_DESTINATION_COUNTRIES,
  seedStudyDestinationCountries,
};
