import { describe, it, expect } from 'vitest'
import { getNavItems } from '@/components/layout/nav-items'
import { dashboardApi } from '@/api/dashboard-api'

describe('Staff Monitoring Navigation & API Surface', () => {
  it('exposes /staff-monitoring exclusively to super_admin and branch_admin', () => {
    expect(getNavItems('super_admin').some((n) => n.to === '/staff-monitoring')).toBe(true)
    expect(getNavItems('branch_admin').some((n) => n.to === '/staff-monitoring')).toBe(true)

    expect(getNavItems('front_desk').some((n) => n.to === '/staff-monitoring')).toBe(false)
    expect(getNavItems('counselor').some((n) => n.to === '/staff-monitoring')).toBe(false)
    expect(getNavItems('teacher').some((n) => n.to === '/staff-monitoring')).toBe(false)
    expect(getNavItems('student').some((n) => n.to === '/staff-monitoring')).toBe(false)
    expect(getNavItems('referral_agent').some((n) => n.to === '/staff-monitoring')).toBe(false)
  })

  it('provides staff daily work, performance, and alert scan API methods', () => {
    expect(typeof dashboardApi.getStaffDailyWork).toBe('function')
    expect(typeof dashboardApi.getStaffPerformance).toBe('function')
    expect(typeof dashboardApi.scanOverdueAlerts).toBe('function')
  })
})
