import type { Student } from '@/types'

export const INTENDED_INTAKE_OPTIONS: readonly string[] = [
  'Jan/Feb 2026',
  'May/Jun 2026',
  'Sep/Oct 2026',
  'Jan/Feb 2027',
  'May/Jun 2027',
  'Sep/Oct 2027',
  'Jan/Feb 2028',
  'Sep/Oct 2028',
]

export function normalizeIntendedIntake(value?: string | null): string {
  if (typeof value !== 'string') return ''
  return value.trim()
}

export function isStudentIntakeMissing(
  student: Pick<Student, 'intendedIntake' | 'isClassOnly' | 'leadCategory'> | null | undefined
): boolean {
  if (!student) return false
  if (student.isClassOnly) return false
  if (student.leadCategory === 'IELTS' || student.leadCategory === 'PTE') return false
  return normalizeIntendedIntake(student.intendedIntake).length === 0
}

export function mergeIntakeOptions(values: Array<string | null | undefined>): string[] {
  const seen = new Map<string, string>()
  for (const raw of [...INTENDED_INTAKE_OPTIONS, ...values]) {
    const cleaned = normalizeIntendedIntake(raw)
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (!seen.has(key)) seen.set(key, cleaned)
  }
  return Array.from(seen.values())
}
