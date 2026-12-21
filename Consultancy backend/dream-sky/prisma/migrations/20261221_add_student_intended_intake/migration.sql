-- AlterTable (strictly additive & nullable — zero impact on existing records)
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "intendedIntake" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Student_intendedIntake_idx" ON "Student"("intendedIntake");
