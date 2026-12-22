import { describe, expect, it } from 'vitest'
import {
  COMPLIANCE_METADATA_TYPES,
  getDocumentExpiryBadge,
  getNocComplianceStatus,
} from './lib/document-expiry'
import { evaluateDocumentChecklist } from '@/features/students/lib/document-checklist'

describe('Phase 3: Compliance Document Vault helpers', () => {
  const now = new Date('2026-12-22T00:00:00.000Z')

  it('flags Passport within 180 days, NOC/IELTS within 30 days, and expired documents accurately', () => {
    const expired = getDocumentExpiryBadge('2026-12-10', 'NOC', now)
    expect(expired?.status).toBe('expired')
    expect(expired?.variant).toBe('danger')
    expect(expired?.label).toMatch(/Expired 12 days ago/)

    const passportSoon = getDocumentExpiryBadge('2027-04-20', 'PASSPORT', now)
    expect(passportSoon?.status).toBe('expiring_soon')
    expect(passportSoon?.variant).toBe('warning')

    const ieltsValid = getDocumentExpiryBadge('2027-03-01', 'IELTS', now)
    expect(ieltsValid?.status).toBe('valid')
    expect(ieltsValid?.variant).toBe('slate')
    expect(ieltsValid?.label).toMatch(/Valid until/)

    const nocSoon = getDocumentExpiryBadge('2027-01-10', 'NOC', now)
    expect(nocSoon?.status).toBe('expiring_soon')
    expect(nocSoon?.variant).toBe('warning')
  })

  it('computes NOC compliance state across missing, pending, rejected, expired, and verified', () => {
    expect(getNocComplianceStatus([], now)).toBe('missing')
    expect(getNocComplianceStatus([{ type: 'noc' as any, status: 'pending' }], now)).toBe('pending')
    expect(getNocComplianceStatus([{ type: 'noc' as any, status: 'rejected' }], now)).toBe('rejected')
    expect(
      getNocComplianceStatus([{ type: 'noc' as any, status: 'verified', expiryDate: '2026-12-01' }], now)
    ).toBe('expired')
    expect(
      getNocComplianceStatus([{ type: 'noc' as any, status: 'verified', expiryDate: '2027-06-01' }], now)
    ).toBe('verified')
  })

  it('includes NOC in standard document checklist and compliance metadata types', () => {
    expect(COMPLIANCE_METADATA_TYPES.has('NOC')).toBe(true)
    expect(COMPLIANCE_METADATA_TYPES.has('PASSPORT')).toBe(true)
    expect(COMPLIANCE_METADATA_TYPES.has('IELTS')).toBe(true)

    const summary = evaluateDocumentChecklist([
      {
        id: 'd1',
        studentId: 's1',
        studentName: 'Aarav',
        category: 'visa',
        type: 'noc' as any,
        fileName: 'noc.pdf',
        fileSizeKb: 120,
        version: 1,
        uploadedAt: '2026-12-20',
        uploadedBy: 'Counselor',
        status: 'verified',
      },
    ])
    const nocRow = summary.rows.find((r) => r.item.key === 'noc')
    expect(nocRow).toBeDefined()
    expect(nocRow?.isVerified).toBe(true)
    expect(nocRow?.isUploaded).toBe(true)
  })
})
