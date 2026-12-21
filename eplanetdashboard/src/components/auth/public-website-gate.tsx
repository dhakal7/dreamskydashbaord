import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { usePublicSiteConfig } from '@/hooks/use-public-site-config'
import { useAuthStore } from '@/store/auth-store'
import { dashboardPaths } from '@/lib/rbac'
import type { Role } from '@/types'

export const PUBLIC_WEBSITE_PATHS = new Set<string>([
  '/',
  '/australia',
  '/canada',
  '/uk',
  '/usa',
  '/newzealand',
  '/europe',
  '/team',
  '/mission-vision',
  '/privacy',
  '/terms',
  '/website',
])

export function isPublicWebsitePath(path?: string | null): boolean {
  if (!path || typeof path !== 'string') return false
  const clean = path.split('?')[0].split('#')[0]
  return PUBLIC_WEBSITE_PATHS.has(clean) || clean.startsWith('/website/')
}

export interface PublicGateInput {
  isLoading: boolean
  landingPageEnabled: boolean
  isAuthenticated: boolean
  userRole?: Role | null
}

export type PublicGateDecision =
  | { action: 'loading' }
  | { action: 'redirect'; to: string }
  | { action: 'render' }

export function resolvePublicGateDecision({
  isLoading,
  landingPageEnabled,
  isAuthenticated,
  userRole,
}: PublicGateInput): PublicGateDecision {
  if (isLoading) {
    return { action: 'loading' }
  }

  if (!landingPageEnabled) {
    if (isAuthenticated && userRole) {
      return { action: 'redirect', to: dashboardPaths[userRole] || '/dashboard/super-admin' }
    }
    return { action: 'redirect', to: '/login' }
  }

  return { action: 'render' }
}

export function PublicWebsiteGate({ children }: { children: ReactNode }) {
  const { landingPageEnabled, isLoading } = usePublicSiteConfig()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const userRole = useAuthStore((state) => state.currentUser?.role)

  const decision = resolvePublicGateDecision({
    isLoading,
    landingPageEnabled,
    isAuthenticated,
    userRole,
  })

  if (decision.action === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        <div className="flex items-center gap-3 text-sm">
          <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span>Loading DreamSky...</span>
        </div>
      </div>
    )
  }

  if (decision.action === 'redirect') {
    return <Navigate to={decision.to} replace />
  }

  return <>{children}</>
}
