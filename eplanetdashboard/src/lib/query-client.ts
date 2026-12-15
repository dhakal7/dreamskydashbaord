import { QueryClient } from '@tanstack/react-query'

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false
  const err = error as {
    status?: number
    code?: string
    isAuthError?: boolean
    response?: { status?: number; data?: { code?: string } }
  } | null
  const status = err?.status ?? err?.response?.status
  const code = err?.code ?? err?.response?.data?.code
  if (
    err?.isAuthError ||
    status === 400 ||
    status === 401 ||
    status === 403 ||
    status === 404 ||
    code === 'INVALID_REFRESH_TOKEN' ||
    code === 'NO_TOKEN' ||
    code === 'NO_REFRESH_TOKEN' ||
    code === 'TOKEN_EXPIRED' ||
    code === 'INVALID_TOKEN' ||
    code === 'FORBIDDEN' ||
    code === 'ACCOUNT_INACTIVE'
  ) {
    return false
  }
  return true
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,          // 30s — mark data stale after 30s
      refetchOnWindowFocus: true, // re-fetch when user switches back to the tab
      refetchOnMount: true,       // re-fetch when component mounts (navigate back)
      retry: shouldRetryQuery,    // auto-retry once on transient errors, never on auth/permission errors
      retryDelay: 2_000,          // wait 2s before retry
    },
  },
})
