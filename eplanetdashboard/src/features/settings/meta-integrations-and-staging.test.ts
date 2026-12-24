import { describe, it, expect } from 'vitest'
import {
  ACTIVE_META_PLATFORMS,
  META_WEBHOOK_URL,
} from '@/api/meta-integration-api'
import {
  canAccessMetaSettings,
  maskTokenFingerprint,
  canRetryWebhookEvent,
} from '@/features/settings/components/meta-integrations-panel'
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
})
