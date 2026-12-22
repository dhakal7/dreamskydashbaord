import dayjs from 'dayjs'
import type { StudentDocument } from '@/types'

export const COMPLIANCE_METADATA_TYPES = new Set([
  'PASSPORT',
  'NOC',
  'IELTS',
  'PTE',
  'TOEFL',
  'DUOLINGO',
  'ENGLISH_TEST',
  'BANK_CERTIFICATE',
])

export const PASSPORT_WARNING_DAYS = 180
export const DEFAULT_WARNING_DAYS = 30

export interface DocumentExpiryBadgeInfo {
  status: 'expired' | 'expiring_soon' | 'valid'
  label: string
  daysRemaining: number
  variant: 'danger' | 'warning' | 'slate'
}

export function getDocumentExpiryBadge(
  expiryDate?: string | null,
  docType?: string | null,
  now: Date = new Date()
): DocumentExpiryBadgeInfo | null {
  if (!expiryDate) return null
  const expiry = new Date(expiryDate)
  if (Number.isNaN(expiry.getTime())) return null

  const msPerDay = 24 * 60 * 60 * 1000
  const daysRemaining = Math.ceil((expiry.getTime() - now.getTime()) / msPerDay)
  const threshold =
    String(docType || '').toUpperCase() === 'PASSPORT'
      ? PASSPORT_WARNING_DAYS
      : DEFAULT_WARNING_DAYS

  if (daysRemaining <= 0) {
    const ago = Math.abs(daysRemaining)
    return {
      status: 'expired',
      label: ago === 0 ? 'Expires today' : `Expired ${ago} day${ago === 1 ? '' : 's'} ago`,
      daysRemaining,
      variant: 'danger',
    }
  }
  if (daysRemaining <= threshold) {
    return {
      status: 'expiring_soon',
      label: `Expires in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`,
      daysRemaining,
      variant: 'warning',
    }
  }
  return {
    status: 'valid',
    label: `Valid until ${dayjs(expiry).format('MMM D, YYYY')}`,
    daysRemaining,
    variant: 'slate',
  }
}

export type NocComplianceState = 'verified' | 'expired' | 'rejected' | 'pending' | 'missing'

export function getNocComplianceStatus(
  docs: Array<Pick<StudentDocument, 'type' | 'status'> & { expiryDate?: string | null }>,
  now: Date = new Date()
): NocComplianceState {
  const nocDocs = docs.filter((d) => String(d.type || '').toUpperCase() === 'NOC')
  if (nocDocs.length === 0) return 'missing'

  const nowMs = now.getTime()
  const hasValidVerified = nocDocs.some(
    (d) =>
      String(d.status || '').toLowerCase() === 'verified' &&
      (!d.expiryDate || new Date(d.expiryDate).getTime() > nowMs)
  )
  if (hasValidVerified) return 'verified'

  const hasExpired = nocDocs.some((d) => d.expiryDate && new Date(d.expiryDate).getTime() <= nowMs)
  if (hasExpired) return 'expired'

  const hasRejected = nocDocs.some((d) => String(d.status || '').toLowerCase() === 'rejected')
  if (hasRejected) return 'rejected'

  return 'pending'
}
