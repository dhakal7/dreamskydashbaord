import { describe, it, expect } from 'vitest'
import {
  ACTIVE_META_PLATFORMS,
  META_WEBHOOK_URL,
} from '@/api/meta-integration-api'
import {
  canAccessMetaSettings,
  maskTokenFingerprint,
  canRetryWebhookEvent,
  buildPlatformIdentifiersPayload,
} from '@/features/settings/components/meta-integrations-panel'
import {
  formatMessageSourceLabel,
  canSendFreeFormReply,
  canSendTemplateReply,
} from '@/features/students/components/whatsapp-thread-card'
import {
  STAGED_DOCUMENT_TYPES,
  formatStagedFileSize,
  validateStagedRejectReason,
  buildApprovePayload,
} from '@/features/documents/components/staged-documents-panel'

describe('Phase 2C Step 3 — Meta Integrations Panel & Staged Documents Review UI', () => {
  it('exposes Facebook Lead Ads, Instagram Lead Ads, and WhatsApp Cloud API (excludes deferred Instagram DM)', () => {
    expect(ACTIVE_META_PLATFORMS).toEqual([
      'FACEBOOK_LEADS',
      'INSTAGRAM_LEADS',
      'WHATSAPP_CLOUD',
    ])
    expect(ACTIVE_META_PLATFORMS as readonly string[]).not.toContain('INSTAGRAM_DM')
    expect(META_WEBHOOK_URL).toBe('https://dreamsky.com.np/api/webhooks/meta')
  })

  it('strictly gates Meta Integrations settings panel to SUPER_ADMIN only', () => {
    expect(canAccessMetaSettings('super_admin')).toBe(true)
    expect(canAccessMetaSettings('SUPER_ADMIN')).toBe(true)
    for (const role of ['branch_admin', 'front_desk', 'counselor', 'teacher', 'student', 'referral_agent', '']) {
      expect(canAccessMetaSettings(role)).toBe(false)
    }
  })

  it('displays masked token fingerprints and never exposes unconfigured secrets', () => {
    expect(maskTokenFingerprint('EAAG••••9x2f', true)).toBe('EAAG••••9x2f')
    expect(maskTokenFingerprint(null, true)).toBe('•••••••• (encrypted)')
    expect(maskTokenFingerprint(null, false)).toBe('Not configured')
  })

  it('enables manual Retry button only for FAILED and RETRY_PENDING webhook events', () => {
    expect(canRetryWebhookEvent({ status: 'FAILED', attemptCount: 2, maxAttempts: 5 })).toBe(true)
    expect(canRetryWebhookEvent({ status: 'RETRY_PENDING', attemptCount: 1, maxAttempts: 5 })).toBe(true)
    expect(canRetryWebhookEvent({ status: 'PROCESSED', attemptCount: 1, maxAttempts: 5 })).toBe(false)
    expect(canRetryWebhookEvent({ status: 'RECEIVED', attemptCount: 0, maxAttempts: 5 })).toBe(false)
    expect(canRetryWebhookEvent({ status: 'PROCESSING', attemptCount: 1, maxAttempts: 5 })).toBe(false)
    expect(canRetryWebhookEvent({ status: 'IGNORED', attemptCount: 0, maxAttempts: 5 })).toBe(false)
  })

  it('includes NOC, PASSPORT, IELTS and builds clean approve payloads for staged documents', () => {
    const types = STAGED_DOCUMENT_TYPES.map((t) => t.value)
    expect(types).toContain('NOC')
    expect(types).toContain('PASSPORT')
    expect(types).toContain('IELTS')

    expect(
      buildApprovePayload({
        studentId: 'stu-123',
        type: 'NOC',
        documentNumber: '  NOC-2026-009  ',
        issueDate: '2026-12-01',
        expiryDate: '2027-06-01',
      })
    ).toEqual({
      studentId: 'stu-123',
      type: 'NOC',
      documentNumber: 'NOC-2026-009',
      issueDate: '2026-12-01',
      expiryDate: '2027-06-01',
    })
  })

  it('requires mandatory rejection reason and formats staged file sizes cleanly', () => {
    expect(validateStagedRejectReason('')).toBeTruthy()
    expect(validateStagedRejectReason('   ')).toBeTruthy()
    expect(validateStagedRejectReason('Blurry scan')).toBeNull()

    expect(formatStagedFileSize(512)).toBe('1 KB')
    expect(formatStagedFileSize(20480)).toBe('20 KB')
    expect(formatStagedFileSize(2 * 1024 * 1024)).toBe('2.00 MB')
  })

  it('builds Coexistence platform ID payloads for wabaId, phoneNumberId, pageId, and igAccountId', () => {
    expect(
      buildPlatformIdentifiersPayload(
        'WHATSAPP_CLOUD',
        {
          wabaId: ' 123456 ',
          phoneNumberId: ' 987654 ',
          coexistenceEnabled: true,
          embeddedSignupAppId: ' app-001 ',
        },
        { existingKey: 'keep' }
      )
    ).toEqual({
      wabaId: '123456',
      phoneNumberId: '987654',
      settings: {
        existingKey: 'keep',
        coexistenceEnabled: true,
        embeddedSignupAppId: 'app-001',
      },
    })

    expect(buildPlatformIdentifiersPayload('FACEBOOK_LEADS', { pageId: ' 555 ' })).toEqual({ pageId: '555' })
    expect(buildPlatformIdentifiersPayload('INSTAGRAM_LEADS', { igAccountId: ' 777 ' })).toEqual({ igAccountId: '777' })
  })

  it('labels inbound, Business App echo, and CRM Cloud API messages and enforces 24h reply composer gating', () => {
    expect(formatMessageSourceLabel({ direction: 'INBOUND', isEcho: false })).toBe('Student')
    expect(formatMessageSourceLabel({ direction: 'OUTBOUND', isEcho: true })).toBe('Business App')
    expect(formatMessageSourceLabel({ direction: 'OUTBOUND', isEcho: false })).toBe('CRM Cloud API')

    expect(canSendFreeFormReply(true, 'Hello!')).toBe(true)
    expect(canSendFreeFormReply(true, '   ')).toBe(false)
    expect(canSendFreeFormReply(false, 'Hello!')).toBe(false)
    expect(canSendTemplateReply('followup_reminder')).toBe(true)
    expect(canSendTemplateReply('   ')).toBe(false)
  })
})
