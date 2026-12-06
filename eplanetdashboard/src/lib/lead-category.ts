import type { LeadCategory } from '@/types'

export interface LeadCategoryInput {
  leadCategory?: unknown
  isClassOnly?: unknown
  notes?: unknown
  academicBackground?: Record<string, unknown> | null
}

/**
 * Resolves the canonical lead category ('CONSULTANCY' | 'IELTS' | 'PTE')
 * from a frontend Lead/Student or backend ApiStudent object.
 */
export function resolveLeadCategory(record: LeadCategoryInput | null | undefined): LeadCategory {
  if (!record || typeof record !== 'object') return 'CONSULTANCY'

  const bg =
    record.academicBackground && typeof record.academicBackground === 'object'
      ? record.academicBackground
      : {}

  const candidates = [record.leadCategory, bg.leadCategory, bg.testPrepCourse, bg.course]
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue
    const normalized = raw.trim().toUpperCase()
    if (normalized === 'IELTS') return 'IELTS'
    if (normalized === 'PTE') return 'PTE'
    if (normalized === 'CONSULTANCY') return 'CONSULTANCY'
  }

  const isClassOnly = Boolean(
    record.isClassOnly ||
      bg.isClassOnly ||
      bg.serviceType === 'CLASS_ONLY' ||
      bg.enrollmentType === 'CLASS_ONLY' ||
      bg.type === 'CLASS_ONLY'
  )

  if (isClassOnly && typeof record.notes === 'string') {
    if (/\bPTE\b/i.test(record.notes)) return 'PTE'
    if (/\bIELTS\b/i.test(record.notes)) return 'IELTS'
  }

  return 'CONSULTANCY'
}

/**
 * Checks whether a class batch belongs to the requested test-prep category ('IELTS' or 'PTE').
 */
export function matchesTestPrepCourse(
  classItem: { subject?: string | null; name?: string | null } | null | undefined,
  category: 'IELTS' | 'PTE'
): boolean {
  if (!classItem) return false
  const subject = String(classItem.subject ?? '').trim().toUpperCase()
  const name = String(classItem.name ?? '').trim().toUpperCase()
  if (subject) {
    return subject === category || subject.includes(category)
  }
  return name.includes(category)
}
