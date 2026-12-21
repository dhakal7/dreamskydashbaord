import type { VisaChecklistEntry, VisaStatus } from '@/types'

export const DEFAULT_VISA_CHECKLIST: readonly VisaChecklistEntry[] = [
  { step: 'medical', label: 'Medical Exam', completed: false, na: false, completedAt: null },
  { step: 'biometric', label: 'Biometric Enrollment', completed: false, na: false, completedAt: null },
  { step: 'financial', label: 'Financial Verification', completed: false, na: false, completedAt: null },
  { step: 'interview', label: 'Visa Interview', completed: false, na: false, completedAt: null },
  { step: 'embassy_submission', label: 'Embassy Submission', completed: false, na: false, completedAt: null },
]

export function isPlaceholderCountry(value?: string | null): boolean {
  if (typeof value !== 'string') return true
  const normalized = value.trim().toLowerCase()
  return !normalized || normalized === 'general' || normalized === 'n/a' || normalized === 'unknown'
}

export function resolveVisaCountryLabel(input: {
  country?: string | null
  universityCountry?: string | null
  embassy?: string | null
  studentPreferredCountries?: string[] | null
  studentNotes?: string | null
}): string {
  if (!isPlaceholderCountry(input.country)) return input.country!.trim()
  if (!isPlaceholderCountry(input.universityCountry)) return input.universityCountry!.trim()
  if (!isPlaceholderCountry(input.embassy)) return input.embassy!.trim()
  const firstPref = input.studentPreferredCountries?.[0]
  if (!isPlaceholderCountry(firstPref)) return firstPref!.trim()
  if (typeof input.studentNotes === 'string') {
    const match = input.studentNotes.match(/Interested Countries:\s*([^|]+)/i)
    const firstNoteCountry = match?.[1]?.split(',')[0]?.trim()
    if (!isPlaceholderCountry(firstNoteCountry)) return firstNoteCountry!
  }
  return 'Country Unspecified'
}

export function evaluateVisaChecklist(
  entries: VisaChecklistEntry[] | null | undefined,
  status: VisaStatus
): {
  items: VisaChecklistEntry[]
  resolvedCount: number
  totalCount: number
  remainingCount: number
  progressPct: number
  isComplete: boolean
} {
  const items = Array.isArray(entries) && entries.length > 0 ? entries : [...DEFAULT_VISA_CHECKLIST]
  const totalCount = items.length
  const resolvedCount = items.filter((item) => item.completed || item.na).length
  const remainingCount = Math.max(0, totalCount - resolvedCount)
  const isComplete = totalCount > 0 && remainingCount === 0

  let progressPct = 0
  if (status === 'not_started') {
    progressPct = 0
  } else if (status === 'approved') {
    progressPct = 100
  } else {
    progressPct = totalCount > 0 ? Math.round((resolvedCount / totalCount) * 100) : 0
  }

  return {
    items,
    resolvedCount,
    totalCount,
    remainingCount,
    progressPct,
    isComplete,
  }
}
