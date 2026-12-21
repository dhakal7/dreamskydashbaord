import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { isMockMode } from '@/lib/api-client'
import { publicApi } from '@/api/public-api'
import { dashboardApi, type AdminSiteConfig } from '@/api/dashboard-api'

export const PUBLIC_SITE_CONFIG_KEY = ['public', 'site-config'] as const
export const ADMIN_SITE_CONFIG_KEY = ['dashboard', 'site-config'] as const
const MOCK_LANDING_KEY = 'dreamsky-mock-landing-enabled'

function readMockLandingEnabled(): boolean {
  if (typeof window === 'undefined') return false
  return window.localStorage.getItem(MOCK_LANDING_KEY) === 'true'
}

export function usePublicSiteConfig() {
  const mockMode = isMockMode()

  const query = useQuery({
    queryKey: PUBLIC_SITE_CONFIG_KEY,
    queryFn: async () => {
      if (mockMode) {
        return { landingPageEnabled: readMockLandingEnabled() }
      }
      return publicApi.getSiteConfig()
    },
    staleTime: 30_000,
    retry: 1,
    refetchOnWindowFocus: true,
  })

  // Fail closed: any loading/unresolved/error state treats public site as OFF
  const landingPageEnabled = !query.isError && Boolean(query.data?.landingPageEnabled)

  return {
    landingPageEnabled,
    isLoading: !mockMode && query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  }
}

export function useAdminSiteConfig(enabled: boolean) {
  const mockMode = isMockMode()

  return useQuery({
    queryKey: ADMIN_SITE_CONFIG_KEY,
    queryFn: async (): Promise<AdminSiteConfig> => {
      if (mockMode) {
        return {
          landingPageEnabled: readMockLandingEnabled(),
          updatedAt: null,
          updatedBy: null,
        }
      }
      return dashboardApi.getSiteConfig()
    },
    enabled,
    staleTime: 15_000,
  })
}

export function useUpdateSiteConfig() {
  const qc = useQueryClient()
  const mockMode = isMockMode()

  return useMutation({
    mutationFn: async (landingPageEnabled: boolean): Promise<AdminSiteConfig> => {
      if (mockMode) {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(MOCK_LANDING_KEY, landingPageEnabled ? 'true' : 'false')
        }
        return {
          landingPageEnabled,
          updatedAt: new Date().toISOString(),
          updatedBy: null,
        }
      }
      return dashboardApi.updateSiteConfig({ landingPageEnabled })
    },
    onSuccess: (updated) => {
      qc.setQueryData(ADMIN_SITE_CONFIG_KEY, updated)
      qc.setQueryData(PUBLIC_SITE_CONFIG_KEY, { landingPageEnabled: updated.landingPageEnabled })
      void qc.invalidateQueries({ queryKey: ADMIN_SITE_CONFIG_KEY })
      void qc.invalidateQueries({ queryKey: PUBLIC_SITE_CONFIG_KEY })
    },
  })
}
