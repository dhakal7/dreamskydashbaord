-- Phase 1 (Compliance Document Vault & Dynamic Quotation Generator)
-- Strictly additive & idempotent PostgreSQL migration — zero data loss.

-- 1. Add NOC to DocumentType enum
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'NOC';

-- 2. Additive compliance & audit columns on Document
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "statusUpdatedById" TEXT;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "issueDate" TIMESTAMP(3);
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "documentNumber" TEXT;

DO $$ BEGIN
    ALTER TABLE "Document"
        ADD CONSTRAINT "Document_statusUpdatedById_fkey"
        FOREIGN KEY ("statusUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "Document_studentId_type_status_idx" ON "Document"("studentId", "type", "status");
CREATE INDEX IF NOT EXISTS "Document_expiryDate_idx" ON "Document"("expiryDate");

-- 3. Additive rejection history columns on DocumentVersion
ALTER TABLE "DocumentVersion" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "DocumentVersion" ADD COLUMN IF NOT EXISTS "reviewedById" TEXT;
ALTER TABLE "DocumentVersion" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);

DO $$ BEGIN
    ALTER TABLE "DocumentVersion"
        ADD CONSTRAINT "DocumentVersion_reviewedById_fkey"
        FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 4. QuotationStatus enum
DO $$ BEGIN
    CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT', 'SHARED', 'LOCKED', 'ACCEPTED', 'ARCHIVED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 5. Quotation table
CREATE TABLE IF NOT EXISTS "Quotation" (
    "id" TEXT NOT NULL,
    "quoteNumber" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "branchId" TEXT,
    "createdById" TEXT,
    "title" TEXT NOT NULL,
    "intake" TEXT,
    "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "validUntil" TIMESTAMP(3),
    "notes" TEXT,
    "fxRates" JSONB,
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Quotation_quoteNumber_key" ON "Quotation"("quoteNumber");
CREATE INDEX IF NOT EXISTS "Quotation_studentId_createdAt_idx" ON "Quotation"("studentId", "createdAt");
CREATE INDEX IF NOT EXISTS "Quotation_branchId_status_idx" ON "Quotation"("branchId", "status");

DO $$ BEGIN
    ALTER TABLE "Quotation"
        ADD CONSTRAINT "Quotation_studentId_fkey"
        FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "Quotation"
        ADD CONSTRAINT "Quotation_branchId_fkey"
        FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "Quotation"
        ADD CONSTRAINT "Quotation_createdById_fkey"
        FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 6. QuotationItem table
CREATE TABLE IF NOT EXISTS "QuotationItem" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "courseId" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "applicationId" TEXT,
    "customTuitionFee" DOUBLE PRECISION,
    "scholarshipAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "scholarshipLabel" TEXT,
    "livingExpenses" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "applicationFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "visaFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "insuranceFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otherFees" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otherFeesLabel" TEXT,
    "notes" TEXT,
    "lockedTuitionFee" DOUBLE PRECISION,
    "lockedCurrency" TEXT,
    "lockedTotal" DOUBLE PRECISION,
    "lockedCourseName" TEXT,
    "lockedUniversityName" TEXT,
    "lockedCountryName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuotationItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "QuotationItem_quotationId_sortOrder_idx" ON "QuotationItem"("quotationId", "sortOrder");
CREATE INDEX IF NOT EXISTS "QuotationItem_courseId_idx" ON "QuotationItem"("courseId");

DO $$ BEGIN
    ALTER TABLE "QuotationItem"
        ADD CONSTRAINT "QuotationItem_quotationId_fkey"
        FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "QuotationItem"
        ADD CONSTRAINT "QuotationItem_courseId_fkey"
        FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "QuotationItem"
        ADD CONSTRAINT "QuotationItem_universityId_fkey"
        FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "QuotationItem"
        ADD CONSTRAINT "QuotationItem_applicationId_fkey"
        FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
