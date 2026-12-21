-- Strictly additive enums & tables for Phase 4 (IELTS/PTE Test Booking + Petty Cash).
-- Zero modifications to Student, Payment, Transaction, or any existing client data.

DO $$ BEGIN
  CREATE TYPE "TestBookingType" AS ENUM ('IELTS', 'PTE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "TestBookingStatus" AS ENUM ('BOOKED', 'COMPLETED', 'CANCELLED', 'RESCHEDULED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "PettyCashType" AS ENUM ('CASH_IN', 'CASH_OUT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "TestBooking" (
  "id" TEXT NOT NULL,
  "branchId" TEXT,
  "candidateType" TEXT NOT NULL DEFAULT 'INTERNAL',
  "studentId" TEXT,
  "candidateName" TEXT NOT NULL,
  "candidatePhone" TEXT NOT NULL,
  "candidateEmail" TEXT,
  "passportNumber" TEXT,
  "testType" "TestBookingType" NOT NULL,
  "testFormat" TEXT,
  "testProvider" TEXT,
  "testDate" TIMESTAMP(3) NOT NULL,
  "testCenter" TEXT,
  "feeAmount" DOUBLE PRECISION NOT NULL,
  "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'NPR',
  "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'CASH',
  "receiptNumber" TEXT,
  "status" "TestBookingStatus" NOT NULL DEFAULT 'BOOKED',
  "notes" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TestBooking_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TestBooking_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "TestBooking_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "TestBooking_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "TestBooking_receiptNumber_key" ON "TestBooking"("receiptNumber");
CREATE INDEX IF NOT EXISTS "TestBooking_branchId_testDate_idx" ON "TestBooking"("branchId", "testDate");
CREATE INDEX IF NOT EXISTS "TestBooking_testType_status_idx" ON "TestBooking"("testType", "status");
CREATE INDEX IF NOT EXISTS "TestBooking_studentId_idx" ON "TestBooking"("studentId");

-- Strictly additive columns for Exam Time & Test Center Settlement tracking (safe if table already exists)
ALTER TABLE "TestBooking" ADD COLUMN IF NOT EXISTS "examTime" TEXT;
ALTER TABLE "TestBooking" ADD COLUMN IF NOT EXISTS "paidToTestCenter" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TestBooking" ADD COLUMN IF NOT EXISTS "paidToTestCenterAt" TIMESTAMP(3);
ALTER TABLE "TestBooking" ADD COLUMN IF NOT EXISTS "testCenterPaymentRef" TEXT;

CREATE TABLE IF NOT EXISTS "PettyCashEntry" (
  "id" TEXT NOT NULL,
  "branchId" TEXT,
  "type" "PettyCashType" NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "category" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "referenceNo" TEXT,
  "entryDate" TIMESTAMP(3) NOT NULL,
  "isVoided" BOOLEAN NOT NULL DEFAULT false,
  "voidReason" TEXT,
  "voidedAt" TIMESTAMP(3),
  "voidedById" TEXT,
  "recordedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PettyCashEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PettyCashEntry_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "PettyCashEntry_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "PettyCashEntry_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "PettyCashEntry_branchId_entryDate_idx" ON "PettyCashEntry"("branchId", "entryDate");
CREATE INDEX IF NOT EXISTS "PettyCashEntry_type_isVoided_idx" ON "PettyCashEntry"("type", "isVoided");
