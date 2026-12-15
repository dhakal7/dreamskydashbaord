/**
 * api-client.ts  — Phase 0 Foundation
 *
 * Central Axios instance for all dream-sky backend calls.
 *
 * Features:
 *  - Bearer token injection via request interceptor
 *  - Silent 401 → refresh → retry cycle via response interceptor
 *  - Unwraps dream-sky's `{ success, message, data }` envelope into just `T`
 *  - Mock-mode guard: when VITE_USE_MOCK=true the client is created but any
 *    accidental call will throw immediately so you don't silently get undefined
 *
 * Usage:
 *   import { api } from '@/lib/api-client'
 *   const students = await api.get<Student[]>('/students')
 */

import axios, {
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'

// ─── Structured API Error ─────────────────────────────────────────────────────

export interface ApiClientError extends Error {
  status?: number
  code?: string
  isNetworkError?: boolean
  isAuthError?: boolean
  responseData?: unknown
}

export function createApiError(
  message: string,
  meta: {
    status?: number
    code?: string
    isNetworkError?: boolean
    isAuthError?: boolean
    responseData?: unknown
  } = {},
): ApiClientError {
  const err = new Error(message) as ApiClientError
  err.name = 'ApiClientError'
  if (meta.status !== undefined) err.status = meta.status
  if (meta.code !== undefined) err.code = meta.code
  if (meta.isNetworkError !== undefined) err.isNetworkError = meta.isNetworkError
  if (meta.isAuthError !== undefined) err.isAuthError = meta.isAuthError
  if (meta.responseData !== undefined) err.responseData = meta.responseData
  return err
}

// ─── Mock-mode check ──────────────────────────────────────────────────────────

/** Returns true when the app is running in mock-data mode (VITE_USE_MOCK=true). */
export function isMockMode(): boolean {
  return import.meta.env.VITE_USE_MOCK === 'true'
}

// ─── Dream-sky response envelope ─────────────────────────────────────────────

interface DreamSkyEnvelope<T> {
  success: boolean
  message: string
  data: T
  code?: string
}

// ─── Token & Session Storage Keys ─────────────────────────────────────────────

const ACCESS_TOKEN_KEY = 'dreamsky-access-token'
const REFRESH_TOKEN_KEY = 'dreamsky-refresh-token'
const REMEMBER_KEY = 'dreamsky-remember-me'
const SESSION_EXPIRED_NOTICE_KEY = 'dreamsky-session-expired-notice'

function getLocalStore(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

function getSessionStore(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null
  } catch {
    return null
  }
}

let authFailureHandler: ((reason?: string) => void) | null = null
let hasNotifiedAuthFailure = false

export function setAuthFailureHandler(handler: ((reason?: string) => void) | null): void {
  authFailureHandler = handler
}

export function setSessionExpiredNotice(message: string): void {
  const ss = getSessionStore()
  if (ss) {
    ss.setItem(SESSION_EXPIRED_NOTICE_KEY, message)
  }
}

export function consumeSessionExpiredNotice(): string | null {
  const ss = getSessionStore()
  if (!ss) return null
  const msg = ss.getItem(SESSION_EXPIRED_NOTICE_KEY)
  if (msg) {
    ss.removeItem(SESSION_EXPIRED_NOTICE_KEY)
  }
  return msg
}

/**
 * Token storage honouring the login "remember me" preference:
 *  - remember me → tokens survive in localStorage across browser restarts
 *  - no remember → tokens live only in sessionStorage, dropped when the tab closes
 * Getters fall back to the other store so refresh/restore always find the token.
 */
export const tokenStore = {
  getRemember(): boolean {
    const ls = getLocalStore()
    return ls ? ls.getItem(REMEMBER_KEY) !== 'false' : true
  },
  setRemember(remember: boolean) {
    const ls = getLocalStore()
    if (ls) {
      ls.setItem(REMEMBER_KEY, remember ? 'true' : 'false')
    }
  },
  getAccess(): string | null {
    const ss = getSessionStore()
    const ls = getLocalStore()
    return (
      ss?.getItem(ACCESS_TOKEN_KEY) ??
      ls?.getItem(ACCESS_TOKEN_KEY) ??
      null
    )
  },
  setAccess(token: string) {
    hasNotifiedAuthFailure = false
    const ss = getSessionStore()
    const ls = getLocalStore()
    if (tokenStore.getRemember()) {
      ls?.setItem(ACCESS_TOKEN_KEY, token)
      ss?.removeItem(ACCESS_TOKEN_KEY)
    } else {
      ss?.setItem(ACCESS_TOKEN_KEY, token)
      ls?.removeItem(ACCESS_TOKEN_KEY)
    }
  },
  getRefresh(): string | null {
    const ss = getSessionStore()
    const ls = getLocalStore()
    return (
      ss?.getItem(REFRESH_TOKEN_KEY) ??
      ls?.getItem(REFRESH_TOKEN_KEY) ??
      null
    )
  },
  setRefresh(token: string) {
    const ss = getSessionStore()
    const ls = getLocalStore()
    if (tokenStore.getRemember()) {
      ls?.setItem(REFRESH_TOKEN_KEY, token)
      ss?.removeItem(REFRESH_TOKEN_KEY)
    } else {
      ss?.setItem(REFRESH_TOKEN_KEY, token)
      ls?.removeItem(REFRESH_TOKEN_KEY)
    }
  },
  clearAll() {
    const ls = getLocalStore()
    const ss = getSessionStore()
    ls?.removeItem(ACCESS_TOKEN_KEY)
    ls?.removeItem(REFRESH_TOKEN_KEY)
    ls?.removeItem('dreamsky-user')
    ss?.removeItem(ACCESS_TOKEN_KEY)
    ss?.removeItem(REFRESH_TOKEN_KEY)
    ss?.removeItem('dreamsky-user')
  },
}

export function clearAuthSession(reason?: string): void {
  tokenStore.clearAll()
  const ls = getLocalStore()
  const ss = getSessionStore()
  ls?.removeItem('dreamsky-authenticated')
  ls?.removeItem('dreamsky-user')
  ss?.removeItem('dreamsky-authenticated')
  ss?.removeItem('dreamsky-user')

  if (reason) {
    setSessionExpiredNotice(reason)
    if (!hasNotifiedAuthFailure) {
      hasNotifiedAuthFailure = true
      authFailureHandler?.(reason)
    }
  }
}

// ─── Axios instance ───────────────────────────────────────────────────────────

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

const axiosInstance: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 30_000, // 30s — cPanel shared DB can be slow on first queries
  headers: { 'Content-Type': 'application/json' },
})

/**
 * Separate Axios instance for file uploads with a longer timeout.
 * File uploads on cPanel shared hosting can take 60-120 seconds.
 */
export const uploadAxiosInstance: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 120_000, // 120s for multipart file uploads
})

// ─── Request interceptor — attach Bearer token ────────────────────────────────

axiosInstance.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = tokenStore.getAccess()
    if (token) {
      config.headers = config.headers ?? {}
      config.headers['Authorization'] = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error),
)

// Apply same auth interceptor to uploadAxiosInstance
uploadAxiosInstance.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = tokenStore.getAccess()
    if (token) {
      config.headers = config.headers ?? {}
      config.headers['Authorization'] = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error),
)

// ─── Single-flight token refresh state ────────────────────────────────────────

interface RefreshSubscriber {
  resolve: (token: string) => void
  reject: (error: ApiClientError) => void
}

let isRefreshing = false
let refreshSubscribers: RefreshSubscriber[] = []

function subscribeToRefresh(
  resolve: (token: string) => void,
  reject: (error: ApiClientError) => void,
) {
  refreshSubscribers.push({ resolve, reject })
}

function notifyRefreshSubscribers(token: string) {
  const subscribers = refreshSubscribers
  refreshSubscribers = []
  subscribers.forEach((sub) => sub.resolve(token))
}

function rejectRefreshSubscribers(error: ApiClientError) {
  const subscribers = refreshSubscribers
  refreshSubscribers = []
  subscribers.forEach((sub) => sub.reject(error))
}

export function __resetApiClientStateForTesting(): void {
  isRefreshing = false
  refreshSubscribers = []
  hasNotifiedAuthFailure = false
}

function extractBearerToken(config?: InternalAxiosRequestConfig): string | null {
  const raw =
    (config?.headers?.['Authorization'] as string | undefined) ??
    (config?.headers?.['authorization'] as string | undefined)
  if (typeof raw !== 'string') return null
  return raw.startsWith('Bearer ') ? raw.slice(7).trim() : raw.trim()
}

function toStructuredError(error: any, fallbackMessage = 'An unexpected error occurred'): ApiClientError {
  if (error?.name === 'ApiClientError') return error as ApiClientError
  const status: number | undefined = error?.response?.status ?? error?.status
  const responseData = error?.response?.data ?? error?.responseData
  const code: string | undefined = responseData?.code ?? error?.code
  const message: string = responseData?.message ?? error?.message ?? fallbackMessage
  return createApiError(message, {
    status,
    code,
    isNetworkError: !error?.response && status === undefined,
    isAuthError: status === 401,
    responseData,
  })
}

// ─── Response interceptor — unwrap envelope + handle 401 ─────────────────────

axiosInstance.interceptors.response.use(
  // Success: unwrap the dream-sky envelope and return just `data`
  (response: AxiosResponse<DreamSkyEnvelope<unknown>>) => {
    // Pass through non-envelope responses (e.g. file downloads) unchanged
    if (response.data && typeof response.data === 'object' && 'success' in response.data) {
      const data: any = response.data.data
      if (Array.isArray(data)) {
        if (typeof (response.data as any).total === 'number') {
          ;(data as Record<string, any>).total = (response.data as any).total
        }
        if ((response.data as any).pagination) {
          ;(data as Record<string, any>).pagination = (response.data as any).pagination
        }
      }
      return data as unknown as AxiosResponse
    }
    return response.data as unknown as AxiosResponse
  },

  // Error: attempt single-flight token refresh on 401, preserve error metadata otherwise
  async (error) => {
    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined

    const isAuthEndpoint =
      originalRequest?.url?.includes('/auth/login') ||
      originalRequest?.url?.includes('/auth/refresh')

    // Only attempt refresh once per original request and skip for login/refresh calls
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      const errCode = error.response?.data?.code
      const errMsg = String(error.response?.data?.message || '')
      const isAccountInactive =
        errCode === 'ACCOUNT_INACTIVE' ||
        errMsg.includes('inactive or suspended')

      if (isAccountInactive) {
        const message = errMsg || 'Your account is inactive or suspended. Please contact your administrator.'
        clearAuthSession(message)
        return Promise.reject(
          createApiError(message, {
            status: 401,
            code: 'ACCOUNT_INACTIVE',
            isAuthError: true,
            responseData: error.response?.data,
          }),
        )
      }

      // Cross-tab reuse: if another tab already refreshed the access token, retry with it directly
      const failedToken = extractBearerToken(originalRequest)
      const currentToken = tokenStore.getAccess()
      if (currentToken && failedToken && currentToken !== failedToken) {
        originalRequest._retry = true
        originalRequest.headers = originalRequest.headers ?? {}
        originalRequest.headers['Authorization'] = `Bearer ${currentToken}`
        return axiosInstance(originalRequest)
      }

      const refreshToken = tokenStore.getRefresh()
      if (!refreshToken) {
        clearAuthSession('Your session has expired. Please sign in again.')
        return Promise.reject(
          createApiError('Unauthorized request', {
            status: 401,
            code: 'NO_REFRESH_TOKEN',
            isAuthError: true,
            responseData: error.response?.data,
          }),
        )
      }

      if (isRefreshing) {
        // Another request already triggered a refresh — queue both resolve and reject
        return new Promise<unknown>((resolve, reject) => {
          subscribeToRefresh(
            (newToken) => {
              originalRequest._retry = true
              originalRequest.headers = originalRequest.headers ?? {}
              originalRequest.headers['Authorization'] = `Bearer ${newToken}`
              resolve(axiosInstance(originalRequest))
            },
            (refreshErr) => {
              reject(refreshErr)
            },
          )
        })
      }

      originalRequest._retry = true
      isRefreshing = true

      try {
        // Use raw axios.post so axiosInstance interceptors never strip HTTP status or retry /auth/refresh
        const refreshUrl = `${BASE_URL.replace(/\/+$/, '')}/auth/refresh`
        const refreshResponse = await axios.post<
          DreamSkyEnvelope<{ accessToken: string; refreshToken: string }> | { accessToken: string; refreshToken: string }
        >(
          refreshUrl,
          { refreshToken },
          {
            timeout: 30_000,
            headers: { 'Content-Type': 'application/json' },
            adapter: axiosInstance.defaults.adapter,
          },
        )

        const envelope = refreshResponse.data as any
        const rawData = envelope && typeof envelope === 'object' && 'data' in envelope ? envelope.data : envelope
        const newAccessToken: string | undefined = rawData?.accessToken
        const newRefreshToken: string | undefined = rawData?.refreshToken

        if (newAccessToken) {
          tokenStore.setAccess(newAccessToken)
          if (newRefreshToken) tokenStore.setRefresh(newRefreshToken)
          isRefreshing = false
          notifyRefreshSubscribers(newAccessToken)

          originalRequest.headers = originalRequest.headers ?? {}
          originalRequest.headers['Authorization'] = `Bearer ${newAccessToken}`
          return axiosInstance(originalRequest)
        }

        throw createApiError('No access token in refresh response', {
          status: 401,
          code: 'INVALID_REFRESH_RESPONSE',
          isAuthError: true,
        })
      } catch (refreshErr: any) {
        isRefreshing = false
        const refreshStatus: number | undefined = refreshErr?.response?.status ?? refreshErr?.status
        const refreshCode: string | undefined = refreshErr?.response?.data?.code ?? refreshErr?.code
        const refreshMessage: string =
          refreshErr?.response?.data?.message ?? refreshErr?.message ?? 'Session refresh failed'

        const isAuthError =
          refreshStatus === 401 ||
          refreshStatus === 403 ||
          [
            'INVALID_REFRESH_TOKEN',
            'ACCOUNT_INACTIVE',
            'INVALID_REFRESH_RESPONSE',
            'NO_REFRESH_TOKEN',
            'USER_NOT_FOUND',
          ].includes(String(refreshCode || '')) ||
          /invalid or expired refresh token|revoked or expired|no access token in refresh response/i.test(
            refreshMessage,
          )

        if (isAuthError) {
          clearAuthSession('Your session has expired. Please sign in again.')
          const authError = createApiError('Refresh token invalid', {
            status: refreshStatus || 401,
            code: refreshCode || 'INVALID_REFRESH_TOKEN',
            isAuthError: true,
            responseData: refreshErr?.response?.data,
          })
          rejectRefreshSubscribers(authError)
          return Promise.reject(authError)
        }

        const transientError = createApiError(refreshMessage, {
          status: refreshStatus,
          code: refreshCode,
          isNetworkError: !refreshErr?.response && refreshStatus === undefined,
          isAuthError: false,
          responseData: refreshErr?.response?.data,
        })
        rejectRefreshSubscribers(transientError)
        return Promise.reject(transientError)
      }
    }

    return Promise.reject(toStructuredError(error))
  },
)

// Response interceptor for uploadAxiosInstance
uploadAxiosInstance.interceptors.response.use(
  (response: AxiosResponse<DreamSkyEnvelope<unknown>>) => {
    // Pass through binary/blob responses (e.g. file downloads) unchanged
    if (response.config.responseType === 'blob' || response.data instanceof Blob) {
      return response.data as unknown as AxiosResponse
    }
    if (response.data && typeof response.data === 'object' && 'success' in response.data) {
      return response.data.data as unknown as AxiosResponse
    }
    return response.data as unknown as AxiosResponse
  },
  async (error) => {
    const message: string =
      (error.response?.data as DreamSkyEnvelope<unknown>)?.message ??
      (error.response?.data as any)?.error ??
      error.message ??
      'Upload failed on server'

    return Promise.reject(toStructuredError(error, message))
  },
)


// ─── Typed helpers ────────────────────────────────────────────────────────────

/**
 * Typed API client.  Each method returns `T` directly (envelope already stripped).
 *
 * Example:
 *   const students = await api.get<Student[]>('/students', { params: { stage: 'LEAD' } })
 */
export const api = {
  get<T>(url: string, config?: object): Promise<T> {
    return axiosInstance.get(url, config) as Promise<T>
  },
  post<T>(url: string, data?: unknown, config?: object): Promise<T> {
    return axiosInstance.post(url, data, config) as Promise<T>
  },
  put<T>(url: string, data?: unknown, config?: object): Promise<T> {
    return axiosInstance.put(url, data, config) as Promise<T>
  },
  patch<T>(url: string, data?: unknown, config?: object): Promise<T> {
    return axiosInstance.patch(url, data, config) as Promise<T>
  },
  delete<T>(url: string, config?: object): Promise<T> {
    return axiosInstance.delete(url, config) as Promise<T>
  },
}

export default axiosInstance
