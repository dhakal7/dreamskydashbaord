export interface AttendanceRecordLike {
  date?: string | Date
  status?: string
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Counts leading consecutive ABSENT class sessions from attendance records.
 * Records are sorted newest-first (`date DESC`), so weekends/holidays never break streaks.
 */
export function computeConsecutiveAbsences(records: AttendanceRecordLike[]): number {
  if (!Array.isArray(records) || records.length === 0) return 0
  const sorted = [...records].sort((a, b) => {
    const tA = a.date ? new Date(a.date).getTime() : 0
    const tB = b.date ? new Date(b.date).getTime() : 0
    return tB - tA
  })

  let streak = 0
  for (const r of sorted) {
    const status = String(r.status || '').toUpperCase()
    if (status === 'ABSENT') {
      streak += 1
    } else if (status === 'PRESENT' || status === 'LATE' || status === 'EXCUSED') {
      break
    }
  }
  return streak
}

export function computeEnrollmentEndDate(params: {
  enrolledAt: string | Date
  courseDurationDays?: number | null
  extendedUntil?: string | Date | null
}): Date {
  if (params.extendedUntil) {
    const ext = new Date(params.extendedUntil)
    if (!Number.isNaN(ext.getTime())) return ext
  }
  const enrolled = new Date(params.enrolledAt)
  const durationDays =
    typeof params.courseDurationDays === 'number' && params.courseDurationDays > 0
      ? params.courseDurationDays
      : 45
  return new Date(enrolled.getTime() + durationDays * DAY_MS)
}

export function computeDaysElapsed(enrolledAt: string | Date, now: Date = new Date()): number {
  const start = new Date(enrolledAt).getTime()
  if (Number.isNaN(start)) return 0
  return Math.max(0, Math.floor((now.getTime() - start) / DAY_MS))
}

export function is45DayReminderDue(
  params: {
    enrolledAt: string | Date
    courseDurationDays?: number | null
    extendedUntil?: string | Date | null
  },
  now: Date = new Date()
): boolean {
  const end = computeEnrollmentEndDate(params)
  return now.getTime() >= end.getTime()
}

export function formatAbsenceAlertBadge(consecutiveAbsentCount: number): string | null {
  if (consecutiveAbsentCount < 4) return null
  return `${consecutiveAbsentCount} consecutive absences`
}
