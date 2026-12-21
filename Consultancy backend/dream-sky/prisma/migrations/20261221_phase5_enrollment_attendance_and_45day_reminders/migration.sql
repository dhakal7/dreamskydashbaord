-- Strictly additive columns & index on Enrollment for Phase 5:
--   - Attendance 4+ consecutive absent sessions Front Desk alert tracking
--   - IELTS/PTE 45-day class reminder tracking & extension support
-- Zero modifications or deletions to existing enrollments, students, classes, or attendance records.

ALTER TABLE "Enrollment" ADD COLUMN IF NOT EXISTS "courseDurationDays" INTEGER NOT NULL DEFAULT 45;
ALTER TABLE "Enrollment" ADD COLUMN IF NOT EXISTS "extendedUntil" TIMESTAMP(3);
ALTER TABLE "Enrollment" ADD COLUMN IF NOT EXISTS "reminder45DaySentAt" TIMESTAMP(3);
ALTER TABLE "Enrollment" ADD COLUMN IF NOT EXISTS "consecutiveAbsenceAlertedAt" TIMESTAMP(3);
ALTER TABLE "Enrollment" ADD COLUMN IF NOT EXISTS "lastConsecutiveAbsentCount" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "Enrollment_enrolledAt_reminder45DaySentAt_idx" ON "Enrollment"("enrolledAt", "reminder45DaySentAt");
