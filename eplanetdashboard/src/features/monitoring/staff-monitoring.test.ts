import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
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

  it('provides staff daily work, performance, alert scan, and auto-reminder API methods', () => {
    expect(typeof dashboardApi.getStaffDailyWork).toBe('function')
    expect(typeof dashboardApi.getStaffPerformance).toBe('function')
    expect(typeof dashboardApi.scanOverdueAlerts).toBe('function')
    expect(typeof dashboardApi.getStaffReminders).toBe('function')
    expect(typeof dashboardApi.updateStaffReminderConfig).toBe('function')
    expect(typeof dashboardApi.triggerStaffRemindersNow).toBe('function')

    const pageSource = fs.readFileSync(path.resolve(__dirname, 'staff-monitoring-page.tsx'), 'utf8')
    expect(pageSource).toContain('Auto Reminders')
    expect(pageSource).toContain('Send Pending Reminders Now')
    expect(pageSource).toContain('ONLINE_NO_TASKS')

    const dashPageSource = fs.readFileSync(path.resolve(__dirname, '../dashboard/dashboard-page.tsx'), 'utf8')
    expect(dashPageSource).toContain('SuperAdminDashboardSwitcherView')
    expect(dashPageSource).toContain('Front Desk')
    expect(dashPageSource).toContain('EPT Teacher')
  })
})
