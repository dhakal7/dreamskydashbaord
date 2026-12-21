import { describe, expect, it } from 'vitest'
import {
  computeConsecutiveAbsences,
  computeDaysElapsed,
  computeEnrollmentEndDate,
  formatAbsenceAlertBadge,
  is45DayReminderDue,
} from './components/class-alerts-helpers'

describe('Phase 5: Attendance streak & 45-day reminder helpers', () => {
  it('computes consecutive absences ignoring weekend/holiday gaps and stopping on PRESENT/LATE/EXCUSED', () => {
    expect(
      computeConsecutiveAbsences([
        { date: '2026-12-10', status: 'ABSENT' },
        { date: '2026-12-20', status: 'ABSENT' },
        { date: '2026-12-17', status: 'ABSENT' },
        { date: '2026-12-14', status: 'ABSENT' },
        { date: '2026-12-08', status: 'PRESENT' },
      ])
    ).toBe(4)

    expect(
      computeConsecutiveAbsences([
        { date: '2026-12-20', status: 'ABSENT' },
        { date: '2026-12-19', status: 'EXCUSED' },
        { date: '2026-12-18', status: 'ABSENT' },
      ])
    ).toBe(1)

    expect(computeConsecutiveAbsences([])).toBe(0)
  })

  it('computes effective end date, elapsed days, and 45-day due status accurately', () => {
    const now = new Date('2026-12-21T00:00:00Z')
    const dueParams = { enrolledAt: '2026-11-01T00:00:00Z', courseDurationDays: 45, extendedUntil: null }
    expect(computeDaysElapsed(dueParams.enrolledAt, now)).toBe(50)
    expect(is45DayReminderDue(dueParams, now)).toBe(true)

    const extendedParams = { ...dueParams, extendedUntil: '2027-01-20T00:00:00Z' }
    expect(computeEnrollmentEndDate(extendedParams).toISOString()).toBe('2027-01-20T00:00:00.000Z')
    expect(is45DayReminderDue(extendedParams, now)).toBe(false)

    const freshParams = { enrolledAt: '2026-12-01T00:00:00Z', courseDurationDays: 45, extendedUntil: null }
    expect(is45DayReminderDue(freshParams, now)).toBe(false)
  })

  it('formats consecutive absence alert badge only for 4+ sessions', () => {
    expect(formatAbsenceAlertBadge(0)).toBeNull()
    expect(formatAbsenceAlertBadge(3)).toBeNull()
    expect(formatAbsenceAlertBadge(4)).toBe('4 consecutive absences')
    expect(formatAbsenceAlertBadge(6)).toBe('6 consecutive absences')
  })
})
