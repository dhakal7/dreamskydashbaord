-- Additive per-application tuition fee override (does not alter Course.tuitionFee)
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "tuitionFee" DOUBLE PRECISION;
