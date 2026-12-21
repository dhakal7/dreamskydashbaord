import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  isPublicWebsitePath,
  resolvePublicGateDecision,
} from '@/components/auth/public-website-gate'
import { dashboardPaths } from '@/lib/rbac'

describe('PublicWebsiteGate routing decisions', () => {
  it('shows neutral loader while site-config is loading (prevents landing page flash)', () => {
    expect(
      resolvePublicGateDecision({
        isLoading: true,
        landingPageEnabled: true,
        isAuthenticated: false,
        userRole: null,
      })
    ).toEqual({ action: 'loading' })
  })

  it('redirects unauthenticated visitors to /login when landing page is OFF', () => {
    expect(
      resolvePublicGateDecision({
        isLoading: false,
        landingPageEnabled: false,
        isAuthenticated: false,
        userRole: null,
      })
    ).toEqual({ action: 'redirect', to: '/login' })
  })

  it('redirects authenticated staff straight to their role dashboard when landing page is OFF', () => {
    expect(
      resolvePublicGateDecision({
        isLoading: false,
        landingPageEnabled: false,
        isAuthenticated: true,
        userRole: 'front_desk',
      })
    ).toEqual({ action: 'redirect', to: dashboardPaths.front_desk })

    expect(
      resolvePublicGateDecision({
        isLoading: false,
        landingPageEnabled: false,
        isAuthenticated: true,
        userRole: 'super_admin',
      })
    ).toEqual({ action: 'redirect', to: dashboardPaths.super_admin })
  })

  it('renders public landing page for both visitors and logged-in staff when ON (Option A)', () => {
    expect(
      resolvePublicGateDecision({
        isLoading: false,
        landingPageEnabled: true,
        isAuthenticated: false,
        userRole: null,
      })
    ).toEqual({ action: 'render' })

    expect(
      resolvePublicGateDecision({
        isLoading: false,
        landingPageEnabled: true,
        isAuthenticated: true,
        userRole: 'super_admin',
      })
    ).toEqual({ action: 'render' })
  })

  it('identifies public website paths so login never bounces users back to /', () => {
    expect(isPublicWebsitePath('/')).toBe(true)
    expect(isPublicWebsitePath('/australia')).toBe(true)
    expect(isPublicWebsitePath('/team')).toBe(true)
    expect(isPublicWebsitePath('/website/contact')).toBe(true)
    expect(isPublicWebsitePath('/dashboard/super-admin')).toBe(false)
    expect(isPublicWebsitePath('/leads/ielts-pte')).toBe(false)
    expect(isPublicWebsitePath('/settings')).toBe(false)
  })

  it('ConsultationModal displays inline success and error feedback instead of closing silently', () => {
    const modalSource = fs.readFileSync(
      path.resolve(__dirname, 'components/ConsultationModal.tsx'),
      'utf8'
    )
    expect(modalSource).toContain('Thank you! Your consultation request has been submitted')
    expect(modalSource).toContain('onError:')
    expect(modalSource).toContain('role="alert"')
    expect(modalSource).toContain("feedback?.type === 'success'")
  })
})
