-- Phase 2B.2: Durable Meta Ecosystem Integration Foundation
-- Strictly additive & idempotent PostgreSQL migration — zero destructive changes, zero data loss.
-- NOTE: Artifact only in Phase 2B.2 (DO NOT execute until explicitly authorized).

-- 1. Additive INSTAGRAM channel on CommunicationChannel enum
ALTER TYPE "CommunicationChannel" ADD VALUE IF NOT EXISTS 'INSTAGRAM';

-- 2. Additive Student phone index for fast webhook duplicate lookups
CREATE INDEX IF NOT EXISTS "Student_phone_idx" ON "Student"("phone");

-- 3. Meta integration enums
DO $$ BEGIN
    CREATE TYPE "MetaPlatform" AS ENUM (
        'FACEBOOK_LEADS',
        'INSTAGRAM_LEADS',
        'INSTAGRAM_DM',
        'WHATSAPP_CLOUD'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "MetaWebhookEventStatus" AS ENUM (
        'RECEIVED',
        'PROCESSING',
        'PROCESSED',
        'RETRY_PENDING',
        'FAILED',
        'IGNORED'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "MetaMessageDeliveryStatus" AS ENUM (
        'QUEUED',
        'SENT',
        'DELIVERED',
        'READ',
        'RECEIVED',
        'FAILED'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "MetaStagedDocumentStatus" AS ENUM (
        'PENDING_REVIEW',
        'REGISTERED',
        'REJECTED'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 4. MetaIntegrationConfig table
CREATE TABLE IF NOT EXISTS "MetaIntegrationConfig" (
    "id" TEXT NOT NULL,
    "platform" "MetaPlatform" NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultBranchId" TEXT,
    "pageId" TEXT,
    "igAccountId" TEXT,
    "wabaId" TEXT,
    "phoneNumberId" TEXT,
    "businessAccountId" TEXT,
    "encryptedAccessToken" TEXT,
    "encryptedAppSecret" TEXT,
    "encryptedVerifyToken" TEXT,
    "tokenFingerprint" TEXT,
    "tokenKeyVersion" INTEGER NOT NULL DEFAULT 1,
    "tokenRotatedAt" TIMESTAMP(3),
    "formFieldMappings" JSONB,
    "settings" JSONB,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaIntegrationConfig_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MetaIntegrationConfig_platform_key" ON "MetaIntegrationConfig"("platform");
CREATE INDEX IF NOT EXISTS "MetaIntegrationConfig_defaultBranchId_isEnabled_idx" ON "MetaIntegrationConfig"("defaultBranchId", "isEnabled");

DO $$ BEGIN
    ALTER TABLE "MetaIntegrationConfig"
        ADD CONSTRAINT "MetaIntegrationConfig_defaultBranchId_fkey"
        FOREIGN KEY ("defaultBranchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaIntegrationConfig"
        ADD CONSTRAINT "MetaIntegrationConfig_updatedById_fkey"
        FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 5. MetaWebhookEvent table
CREATE TABLE IF NOT EXISTS "MetaWebhookEvent" (
    "id" TEXT NOT NULL,
    "platform" "MetaPlatform" NOT NULL,
    "objectType" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "externalEventId" TEXT NOT NULL,
    "dedupSource" TEXT NOT NULL DEFAULT 'EXTERNAL_ID',
    "status" "MetaWebhookEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "payload" JSONB NOT NULL,
    "deliveryCount" INTEGER NOT NULL DEFAULT 1,
    "lastDuplicateAt" TIMESTAMP(3),
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextRetryAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "lockToken" TEXT,
    "processedAt" TIMESTAMP(3),
    "lastErrorCode" TEXT,
    "lastErrorMessage" TEXT,
    "branchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MetaWebhookEvent_externalEventId_key" ON "MetaWebhookEvent"("externalEventId");
CREATE INDEX IF NOT EXISTS "MetaWebhookEvent_status_nextRetryAt_idx" ON "MetaWebhookEvent"("status", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "MetaWebhookEvent_platform_status_createdAt_idx" ON "MetaWebhookEvent"("platform", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "MetaWebhookEvent_branchId_createdAt_idx" ON "MetaWebhookEvent"("branchId", "createdAt");

DO $$ BEGIN
    ALTER TABLE "MetaWebhookEvent"
        ADD CONSTRAINT "MetaWebhookEvent_branchId_fkey"
        FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 6. MetaLeadSubmission table
CREATE TABLE IF NOT EXISTS "MetaLeadSubmission" (
    "id" TEXT NOT NULL,
    "platform" "MetaPlatform" NOT NULL,
    "externalLeadId" TEXT NOT NULL,
    "webhookEventId" TEXT,
    "studentId" TEXT,
    "branchId" TEXT,
    "formId" TEXT,
    "formName" TEXT,
    "campaignId" TEXT,
    "campaignName" TEXT,
    "adsetId" TEXT,
    "adsetName" TEXT,
    "adId" TEXT,
    "adName" TEXT,
    "normalizedPhone" TEXT,
    "normalizedEmail" TEXT,
    "rawFields" JSONB,
    "wasDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "matchedBy" TEXT,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaLeadSubmission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MetaLeadSubmission_externalLeadId_key" ON "MetaLeadSubmission"("externalLeadId");
CREATE INDEX IF NOT EXISTS "MetaLeadSubmission_studentId_createdAt_idx" ON "MetaLeadSubmission"("studentId", "createdAt");
CREATE INDEX IF NOT EXISTS "MetaLeadSubmission_branchId_platform_createdAt_idx" ON "MetaLeadSubmission"("branchId", "platform", "createdAt");
CREATE INDEX IF NOT EXISTS "MetaLeadSubmission_formId_idx" ON "MetaLeadSubmission"("formId");
CREATE INDEX IF NOT EXISTS "MetaLeadSubmission_normalizedPhone_idx" ON "MetaLeadSubmission"("normalizedPhone");

DO $$ BEGIN
    ALTER TABLE "MetaLeadSubmission"
        ADD CONSTRAINT "MetaLeadSubmission_webhookEventId_fkey"
        FOREIGN KEY ("webhookEventId") REFERENCES "MetaWebhookEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaLeadSubmission"
        ADD CONSTRAINT "MetaLeadSubmission_studentId_fkey"
        FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaLeadSubmission"
        ADD CONSTRAINT "MetaLeadSubmission_branchId_fkey"
        FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 7. MetaContactLink table
CREATE TABLE IF NOT EXISTS "MetaContactLink" (
    "id" TEXT NOT NULL,
    "platform" "MetaPlatform" NOT NULL,
    "externalUserId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "branchId" TEXT,
    "externalUsername" TEXT,
    "displayName" TEXT,
    "normalizedPhone" TEXT,
    "lastInboundAt" TIMESTAMP(3),
    "serviceWindowExpiresAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaContactLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MetaContactLink_platform_externalUserId_key" ON "MetaContactLink"("platform", "externalUserId");
CREATE INDEX IF NOT EXISTS "MetaContactLink_studentId_idx" ON "MetaContactLink"("studentId");
CREATE INDEX IF NOT EXISTS "MetaContactLink_normalizedPhone_idx" ON "MetaContactLink"("normalizedPhone");
CREATE INDEX IF NOT EXISTS "MetaContactLink_branchId_idx" ON "MetaContactLink"("branchId");

DO $$ BEGIN
    ALTER TABLE "MetaContactLink"
        ADD CONSTRAINT "MetaContactLink_studentId_fkey"
        FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaContactLink"
        ADD CONSTRAINT "MetaContactLink_branchId_fkey"
        FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 8. MetaMessageLog table
CREATE TABLE IF NOT EXISTS "MetaMessageLog" (
    "id" TEXT NOT NULL,
    "platform" "MetaPlatform" NOT NULL,
    "externalMessageId" TEXT NOT NULL,
    "webhookEventId" TEXT,
    "studentId" TEXT,
    "branchId" TEXT,
    "communicationLogId" TEXT,
    "documentId" TEXT,
    "sentById" TEXT,
    "direction" "CommunicationDirection" NOT NULL,
    "messageType" TEXT NOT NULL DEFAULT 'text',
    "externalRecipientId" TEXT,
    "body" TEXT,
    "mediaId" TEXT,
    "mimeType" TEXT,
    "deliveryStatus" "MetaMessageDeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "rawMetadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaMessageLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MetaMessageLog_externalMessageId_key" ON "MetaMessageLog"("externalMessageId");
CREATE INDEX IF NOT EXISTS "MetaMessageLog_studentId_createdAt_idx" ON "MetaMessageLog"("studentId", "createdAt");
CREATE INDEX IF NOT EXISTS "MetaMessageLog_branchId_platform_createdAt_idx" ON "MetaMessageLog"("branchId", "platform", "createdAt");
CREATE INDEX IF NOT EXISTS "MetaMessageLog_deliveryStatus_idx" ON "MetaMessageLog"("deliveryStatus");
CREATE INDEX IF NOT EXISTS "MetaMessageLog_communicationLogId_idx" ON "MetaMessageLog"("communicationLogId");

DO $$ BEGIN
    ALTER TABLE "MetaMessageLog"
        ADD CONSTRAINT "MetaMessageLog_webhookEventId_fkey"
        FOREIGN KEY ("webhookEventId") REFERENCES "MetaWebhookEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaMessageLog"
        ADD CONSTRAINT "MetaMessageLog_studentId_fkey"
        FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaMessageLog"
        ADD CONSTRAINT "MetaMessageLog_branchId_fkey"
        FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaMessageLog"
        ADD CONSTRAINT "MetaMessageLog_communicationLogId_fkey"
        FOREIGN KEY ("communicationLogId") REFERENCES "CommunicationLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaMessageLog"
        ADD CONSTRAINT "MetaMessageLog_documentId_fkey"
        FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaMessageLog"
        ADD CONSTRAINT "MetaMessageLog_sentById_fkey"
        FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 9. MetaStagedDocument table
CREATE TABLE IF NOT EXISTS "MetaStagedDocument" (
    "id" TEXT NOT NULL,
    "platform" "MetaPlatform" NOT NULL DEFAULT 'WHATSAPP_CLOUD',
    "webhookEventId" TEXT,
    "messageLogId" TEXT,
    "studentId" TEXT,
    "branchId" TEXT,
    "externalMediaId" TEXT NOT NULL,
    "senderPhone" TEXT,
    "senderName" TEXT,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "stagedFileUrl" TEXT NOT NULL,
    "sha256Hash" TEXT,
    "suggestedType" "DocumentType" NOT NULL DEFAULT 'OTHER',
    "status" "MetaStagedDocumentStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "registeredDocumentId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaStagedDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MetaStagedDocument_externalMediaId_key" ON "MetaStagedDocument"("externalMediaId");
CREATE INDEX IF NOT EXISTS "MetaStagedDocument_status_branchId_createdAt_idx" ON "MetaStagedDocument"("status", "branchId", "createdAt");
CREATE INDEX IF NOT EXISTS "MetaStagedDocument_studentId_status_idx" ON "MetaStagedDocument"("studentId", "status");

DO $$ BEGIN
    ALTER TABLE "MetaStagedDocument"
        ADD CONSTRAINT "MetaStagedDocument_webhookEventId_fkey"
        FOREIGN KEY ("webhookEventId") REFERENCES "MetaWebhookEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaStagedDocument"
        ADD CONSTRAINT "MetaStagedDocument_messageLogId_fkey"
        FOREIGN KEY ("messageLogId") REFERENCES "MetaMessageLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaStagedDocument"
        ADD CONSTRAINT "MetaStagedDocument_studentId_fkey"
        FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaStagedDocument"
        ADD CONSTRAINT "MetaStagedDocument_branchId_fkey"
        FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaStagedDocument"
        ADD CONSTRAINT "MetaStagedDocument_registeredDocumentId_fkey"
        FOREIGN KEY ("registeredDocumentId") REFERENCES "Document"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "MetaStagedDocument"
        ADD CONSTRAINT "MetaStagedDocument_reviewedById_fkey"
        FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
