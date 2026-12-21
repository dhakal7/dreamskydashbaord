import type { ApplicationStage } from '@/types'

const BACKEND_STATUS_TO_STAGE: Record<string, ApplicationStage> = {
  DRAFT: 'submitted',
  SUBMITTED: 'submitted',
  UNDER_REVIEW: 'university_review',
  ACCEPTED: 'accepted',
  DEFERRED: 'deferred',
  WITHDRAWN: 'withdrawn',
  REJECTED: 'rejected',
}

export function resolveAppStage(status?: string, offers?: any[]): ApplicationStage {
  const normStatus = (status || '').toUpperCase()
  if (normStatus === 'REJECTED') return 'rejected'
  if (normStatus === 'WITHDRAWN') return 'withdrawn'
  if (normStatus === 'DEFERRED') return 'deferred'

  if (offers && offers.length > 0) {
    const sorted = [...offers].sort(
      (a, b) => new Date(b.receivedAt || b.createdAt || 0).getTime() - new Date(a.receivedAt || a.createdAt || 0).getTime()
    )
    const latestOffer = sorted[0]
    const stageInDetails = latestOffer.details?.stage as ApplicationStage | undefined
    if (stageInDetails) return stageInDetails

    if (latestOffer.type === 'CONDITIONAL') return 'conditional_offer'
    if (latestOffer.type === 'UNCONDITIONAL') {
      if (normStatus === 'ACCEPTED') return 'accepted'
      return 'unconditional_offer'
    }
  }

  if (normStatus === 'ACCEPTED') return 'accepted'
  if (!normStatus) return 'submitted'
  return BACKEND_STATUS_TO_STAGE[normStatus] ?? 'submitted'
}

export function extractLegacyRejectionReason(notes?: string | null): string | null {
  if (typeof notes !== 'string' || !notes.trim()) return null
  const matches = [...notes.matchAll(/\[REJECTION\]\s*(.+)$/gim)]
  if (matches.length === 0) return null
  return matches[matches.length - 1][1]?.trim() || null
}

export function resolveRejectionReason(app: {
  rejectionReason?: string | null
  notes?: string | null
}): string | null {
  if (typeof app.rejectionReason === 'string' && app.rejectionReason.trim()) {
    return app.rejectionReason.trim()
  }
  return extractLegacyRejectionReason(app.notes)
}
