-- AlterTable Application (strictly additive & nullable — zero impact on existing records)
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "deferredToIntake" TEXT;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "withdrawnReason" TEXT;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "withdrawnAt" TIMESTAMP(3);

-- AlterTable VisaCase (strictly additive & nullable — zero impact on existing records)
ALTER TABLE "VisaCase" ADD COLUMN IF NOT EXISTS "country" TEXT;
ALTER TABLE "VisaCase" ADD COLUMN IF NOT EXISTS "checklist" JSONB;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VisaCase_country_idx" ON "VisaCase"("country");

-- Idempotent country backfill for existing VisaCases missing a real country (never overwrites valid countries)
UPDATE "VisaCase" vc
SET "country" = c."name"
FROM "Application" a
JOIN "University" u ON u."id" = a."universityId"
JOIN "Country" c ON c."id" = u."countryId"
WHERE vc."applicationId" = a."id"
  AND (vc."country" IS NULL OR TRIM(vc."country") = '' OR LOWER(TRIM(vc."country")) = 'general')
  AND c."name" IS NOT NULL
  AND TRIM(c."name") <> '';
