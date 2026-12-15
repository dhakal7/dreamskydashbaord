import { describe, it, expect, beforeEach, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios'

const storageHelpers = vi.hoisted(() => {
  function createMemoryStorage(): Storage {
    const map = new Map<string, string>()
    return {
      get length() {
        return map.size
      },
      clear() {
        map.clear()
      },
      getItem(key: string) {
        return map.has(key) ? map.get(key)! : null
      },
      key(index: number) {
        return Array.from(map.keys())[index] ?? null
      },
      removeItem(key: string) {
        map.delete(key)
      },
      setItem(key: string, value: string) {
        map.set(key, String(value))
      },
    }
  }

  const localStorage = createMemoryStorage()
  const sessionStorage = createMemoryStorage()
  const listeners = new Map<string, Set<(event: any) => void>>()

  const mockWindow = {
    localStorage,
    sessionStorage,
    location: {
      search: '',
      pathname: '/fees',
      hash: '',
      href: 'https://dreamsky.com.np/fees',
    },
    history: {
      replaceState: () => {},
    },
    addEventListener(type: string, cb: (event: any) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(cb)
    },
    removeEventListener(type: string, cb: (event: any) => void) {
      listeners.get(type)?.delete(cb)
    },
    dispatchStorage(key: string, newValue: string | null) {
      for (const cb of listeners.get('storage') ?? []) {
        cb({ key, newValue })
      }
    },
  }

  ;(globalThis as any).window = mockWindow
  ;(globalThis as any).localStorage = localStorage
  ;(globalThis as any).sessionStorage = sessionStorage

  return { localStorage, sessionStorage, mockWindow }
})

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}))

import axiosInstance, {
  __resetApiClientStateForTesting,
  consumeSessionExpiredNotice,
  isMockMode,
  tokenStore,
} from './api-client'
import { shouldRetryQuery } from './query-client'
import { isAuthRejectionError, useAuthStore } from '@/store/auth-store'
import { paymentApi } from '@/api/payment-api'

function makeAxiosResponse(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
): AxiosResponse {
  return {
    data,
    status,
    statusText: String(status),
    headers: {},
    config,
  }
}

function makeAxiosHttpError(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
) {
  const err: any = new Error((data as any)?.message || `Request failed with status code ${status}`)
  err.config = config
  err.isAxiosError = true
  err.response = makeAxiosResponse(config, status, data)
  return err
}

function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const SYNTHETIC_FRONT_DESK_USER = {
  id: 'fd-user-1',
  email: 'frontdesk.test@dreamsky.invalid',
  firstName: 'Test',
  lastName: 'FrontDesk',
  role: 'FRONT_DESK' as const,
  status: 'ACTIVE',
  branchId: 'br-1',
  branchName: 'Kathmandu',
  mustChangePassword: false,
  studentId: null,
  referralAgentProfileId: null,
}

const SYNTHETIC_PAYMENTS = [
  {
    id: 'pay-syn-1',
    studentId: 'stu-syn-1',
    studentName: 'Synthetic Student',
    studentEmail: 'student.test@dreamsky.invalid',
    studentPhone: '9800000001',
    feeCategory: 'Class Fee',
    totalAmount: 15000,
    paidAmount: 10000,
    dueAmount: 5000,
    currency: 'NPR',
    status: 'DUE',
    transactions: [],
  },
]

describe('Auth, Session Restoration & Payment Loading Reliability', () => {
  beforeEach(() => {
    storageHelpers.localStorage.clear()
    storageHelpers.sessionStorage.clear()
    __resetApiClientStateForTesting()
    useAuthStore.setState({
      isAuthenticated: false,
      isLoading: false,
      sessionExpiredMessage: null,
    })
  })

  it('1. Normal login stores tokens, authenticates user, and clears session-expired notice', async () => {
    expect(isMockMode()).toBe(false)
    useAuthStore.setState({ sessionExpiredMessage: 'Old notice' })

    const adapter: AxiosAdapter = async (config) => {
      if (config.url?.includes('/auth/login')) {
        return makeAxiosResponse(config, 200, {
          success: true,
          message: 'Logged in',
          data: {
            accessToken: 'access-login-1',
            refreshToken: 'refresh-login-1',
            user: SYNTHETIC_FRONT_DESK_USER,
          },
        })
      }
      throw new Error(`Unexpected URL: ${config.url}`)
    }
    axiosInstance.defaults.adapter = adapter

    const ok = await useAuthStore.getState().login('frontdesk.test@dreamsky.invalid', 'TestPass123!', true)
    expect(ok).toBe(true)
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().currentUser.role).toBe('front_desk')
    expect(useAuthStore.getState().sessionExpiredMessage).toBeNull()
    expect(tokenStore.getAccess()).toBe('access-login-1')
    expect(tokenStore.getRefresh()).toBe('refresh-login-1')
  })

  it('2. Valid access token loads synthetic payments cleanly', async () => {
    tokenStore.setAccess('valid-access-token')
    tokenStore.setRefresh('valid-refresh-token')

    const seenHeaders: string[] = []
    axiosInstance.defaults.adapter = async (config) => {
      seenHeaders.push(String(config.headers?.Authorization || ''))
      return makeAxiosResponse(config, 200, {
        success: true,
        message: 'Success',
        data: SYNTHETIC_PAYMENTS,
      })
    }

    const items = await paymentApi.list({ limit: 500 })
    expect(seenHeaders).toEqual(['Bearer valid-access-token'])
    expect(items).toHaveLength(1)
    expect(items[0].totalAmount).toBe(15000)
  })

  it('3 & 11. Expired access token refreshes once and reloads payment records', async () => {
    tokenStore.setAccess('expired-access-token')
    tokenStore.setRefresh('valid-refresh-token')

    let refreshCount = 0
    axiosInstance.defaults.adapter = async (config) => {
      if (config.url?.endsWith('/auth/refresh')) {
        refreshCount++
        return makeAxiosResponse(config, 200, {
          success: true,
          message: 'Refreshed',
          data: {
            accessToken: 'fresh-access-token',
            refreshToken: 'fresh-refresh-token',
          },
        })
      }
      if (config.url?.includes('/payments')) {
        if (config.headers?.Authorization === 'Bearer expired-access-token') {
          throw makeAxiosHttpError(config, 401, {
            success: false,
            code: 'TOKEN_EXPIRED',
            message: 'Token has expired. Please refresh.',
          })
        }
        expect(config.headers?.Authorization).toBe('Bearer fresh-access-token')
        return makeAxiosResponse(config, 200, {
          success: true,
          message: 'Success',
          data: SYNTHETIC_PAYMENTS,
        })
      }
      throw new Error(`Unexpected request: ${config.url}`)
    }

    const items = await paymentApi.list({ limit: 500 })
    expect(refreshCount).toBe(1)
    expect(items).toHaveLength(1)
    expect(tokenStore.getAccess()).toBe('fresh-access-token')
    expect(tokenStore.getRefresh()).toBe('fresh-refresh-token')
  })

  it('4 & 5. Invalid and revoked refresh tokens clear tokens, flip auth state, and set session-expired notice', async () => {
    for (const backendPayload of [
      { code: 'INVALID_REFRESH_TOKEN', message: 'Invalid or expired refresh token.' },
      { code: 'INVALID_REFRESH_TOKEN', message: 'Refresh token has been revoked or expired.' },
    ]) {
      __resetApiClientStateForTesting()
      tokenStore.setAccess('expired-access-token')
      tokenStore.setRefresh('revoked-or-invalid-refresh')
      useAuthStore.setState({ isAuthenticated: true, sessionExpiredMessage: null })

      let refreshCalls = 0
      axiosInstance.defaults.adapter = async (config) => {
        if (config.url?.endsWith('/auth/refresh')) {
          refreshCalls++
          throw makeAxiosHttpError(config, 401, { success: false, ...backendPayload })
        }
        throw makeAxiosHttpError(config, 401, {
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Token has expired. Please refresh.',
        })
      }

      await expect(paymentApi.list()).rejects.toThrow('Refresh token invalid')
      expect(refreshCalls).toBe(1) // never retries /auth/refresh
      expect(tokenStore.getAccess()).toBeNull()
      expect(tokenStore.getRefresh()).toBeNull()
      expect(useAuthStore.getState().isAuthenticated).toBe(false)
      expect(useAuthStore.getState().sessionExpiredMessage).toContain('session has expired')
      expect(consumeSessionExpiredNotice()).toContain('session has expired')
    }
  })

  it('6. Multiple simultaneous API requests trigger exactly ONE single-flight refresh and all resolve', async () => {
    tokenStore.setAccess('expired-access-token')
    tokenStore.setRefresh('valid-refresh-token')
    useAuthStore.setState({ isAuthenticated: true })

    const refreshGate = createDeferred<void>()
    let refreshCount = 0

    axiosInstance.defaults.adapter = async (config) => {
      if (config.url?.endsWith('/auth/refresh')) {
        refreshCount++
        await refreshGate.promise
        return makeAxiosResponse(config, 200, {
          success: true,
          message: 'Refreshed',
          data: {
            accessToken: 'single-flight-new-access',
            refreshToken: 'single-flight-new-refresh',
          },
        })
      }
      if (config.headers?.Authorization === 'Bearer expired-access-token') {
        throw makeAxiosHttpError(config, 401, {
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Token has expired. Please refresh.',
        })
      }
      if (config.url?.includes('/payments/missing-enrolled')) {
        return makeAxiosResponse(config, 200, { success: true, data: [] })
      }
      if (config.url?.includes('/payments')) {
        return makeAxiosResponse(config, 200, { success: true, data: SYNTHETIC_PAYMENTS })
      }
      if (config.url?.includes('/auth/me')) {
        return makeAxiosResponse(config, 200, { success: true, data: SYNTHETIC_FRONT_DESK_USER })
      }
      throw new Error(`Unexpected URL: ${config.url}`)
    }

    const p1 = axiosInstance.get('/auth/me')
    const p2 = paymentApi.list()
    const p3 = paymentApi.listMissingEnrolled()

    await Promise.resolve()
    refreshGate.resolve()

    const [me, payments, missing] = await Promise.all([p1, p2, p3])
    expect(refreshCount).toBe(1)
    expect((me as any).id).toBe('fd-user-1')
    expect(payments).toHaveLength(1)
    expect(missing).toEqual([])
  })

  it('7 & 12. Refresh failure with multiple queued requests rejects EVERY queued promise (zero pending promises)', async () => {
    tokenStore.setAccess('expired-access-token')
    tokenStore.setRefresh('bad-refresh-token')
    useAuthStore.setState({ isAuthenticated: true })

    const refreshGate = createDeferred<void>()
    let refreshCount = 0

    axiosInstance.defaults.adapter = async (config) => {
      if (config.url?.endsWith('/auth/refresh')) {
        refreshCount++
        await refreshGate.promise
        throw makeAxiosHttpError(config, 401, {
          success: false,
          code: 'INVALID_REFRESH_TOKEN',
          message: 'Invalid or expired refresh token.',
        })
      }
      throw makeAxiosHttpError(config, 401, {
        success: false,
        code: 'TOKEN_EXPIRED',
        message: 'Token has expired. Please refresh.',
      })
    }

    const p1 = axiosInstance.get('/auth/me')
    const p2 = paymentApi.list()
    const p3 = paymentApi.listMissingEnrolled()

    await Promise.resolve()
    refreshGate.resolve()

    // Race against a tight timeout so an unresolved subscriber promise fails immediately
    const settled = await Promise.race([
      Promise.allSettled([p1, p2, p3]),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Queued requests hung indefinitely!')), 500),
      ),
    ])

    expect(refreshCount).toBe(1)
    expect(settled.every((r) => r.status === 'rejected')).toBe(true)
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(tokenStore.getAccess()).toBeNull()
  })

  it('8. Two browser tabs: reuses fresher token written by another tab without firing duplicate refresh', async () => {
    tokenStore.setAccess('tab1-old-access')
    tokenStore.setRefresh('tab1-old-refresh')

    let refreshCount = 0
    axiosInstance.defaults.adapter = async (config) => {
      if (config.url?.endsWith('/auth/refresh')) {
        refreshCount++
        throw new Error('Should not call /auth/refresh when another tab already updated tokenStore')
      }
      if (config.headers?.Authorization === 'Bearer tab1-old-access') {
        // Simulate Tab B having already rotated tokens in shared localStorage before Tab A's 401 returned
        tokenStore.setAccess('tab2-fresh-access')
        tokenStore.setRefresh('tab2-fresh-refresh')
        throw makeAxiosHttpError(config, 401, {
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Token has expired. Please refresh.',
        })
      }
      expect(config.headers?.Authorization).toBe('Bearer tab2-fresh-access')
      return makeAxiosResponse(config, 200, { success: true, data: SYNTHETIC_PAYMENTS })
    }

    const items = await paymentApi.list()
    expect(refreshCount).toBe(0)
    expect(items).toHaveLength(1)
  })

  it('9. Page reload with valid session deduplicates concurrent restoreSession() calls', async () => {
    tokenStore.setAccess('valid-access-token')
    tokenStore.setRefresh('valid-refresh-token')

    let meCalls = 0
    const gate = createDeferred<void>()
    axiosInstance.defaults.adapter = async (config) => {
      if (config.url?.includes('/auth/me')) {
        meCalls++
        await gate.promise
        return makeAxiosResponse(config, 200, { success: true, data: SYNTHETIC_FRONT_DESK_USER })
      }
      throw new Error(`Unexpected URL: ${config.url}`)
    }

    const r1 = useAuthStore.getState().restoreSession()
    const r2 = useAuthStore.getState().restoreSession()
    gate.resolve()
    await Promise.all([r1, r2])

    expect(meCalls).toBe(1)
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().currentUser.email).toBe('frontdesk.test@dreamsky.invalid')
  })

  it('10. Page reload with invalid session clears tokens and prevents ghost authenticated state', async () => {
    tokenStore.setAccess('dead-access-token')
    tokenStore.setRefresh('dead-refresh-token')
    storageHelpers.localStorage.setItem('dreamsky-authenticated', 'true')
    useAuthStore.setState({ isAuthenticated: true })

    axiosInstance.defaults.adapter = async (config) => {
      if (config.url?.endsWith('/auth/refresh')) {
        throw makeAxiosHttpError(config, 401, {
          success: false,
          code: 'INVALID_REFRESH_TOKEN',
          message: 'Invalid or expired refresh token.',
        })
      }
      throw makeAxiosHttpError(config, 401, {
        success: false,
        code: 'TOKEN_EXPIRED',
        message: 'Token has expired. Please refresh.',
      })
    }

    await useAuthStore.getState().restoreSession()

    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(tokenStore.getAccess()).toBeNull()
    expect(tokenStore.getRefresh()).toBeNull()
    expect(storageHelpers.localStorage.getItem('dreamsky-authenticated')).toBeNull()
    expect(useAuthStore.getState().sessionExpiredMessage).toContain('session has expired')
  })

  it('15. Logout clears session and subsequent login restores authenticated payment access', async () => {
    tokenStore.setAccess('active-access')
    tokenStore.setRefresh('active-refresh')
    useAuthStore.setState({ isAuthenticated: true })

    axiosInstance.defaults.adapter = async (config) => {
      if (config.url?.includes('/auth/logout')) {
        return makeAxiosResponse(config, 200, { success: true, message: 'Logged out' })
      }
      if (config.url?.includes('/auth/login')) {
        return makeAxiosResponse(config, 200, {
          success: true,
          data: {
            accessToken: 'relogin-access',
            refreshToken: 'relogin-refresh',
            user: SYNTHETIC_FRONT_DESK_USER,
          },
        })
      }
      if (config.url?.includes('/payments')) {
        expect(config.headers?.Authorization).toBe('Bearer relogin-access')
        return makeAxiosResponse(config, 200, { success: true, data: SYNTHETIC_PAYMENTS })
      }
      throw new Error(`Unexpected URL: ${config.url}`)
    }

    await useAuthStore.getState().logout()
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(tokenStore.getAccess()).toBeNull()

    await useAuthStore.getState().login('frontdesk.test@dreamsky.invalid', 'TestPass123!', true)
    expect(useAuthStore.getState().isAuthenticated).toBe(true)

    const items = await paymentApi.list()
    expect(items).toHaveLength(1)
  })

  it('Query retry policy & auth-rejection helper distinguish auth errors from transient errors', () => {
    expect(shouldRetryQuery(0, { status: 401, isAuthError: true })).toBe(false)
    expect(shouldRetryQuery(0, { status: 403, code: 'FORBIDDEN' })).toBe(false)
    expect(shouldRetryQuery(0, { status: 503 })).toBe(true)
    expect(shouldRetryQuery(1, { status: 503 })).toBe(false)

    expect(isAuthRejectionError({ message: 'Invalid or expired refresh token.' })).toBe(true)
    expect(isAuthRejectionError({ message: 'Refresh token has been revoked or expired.' })).toBe(true)
    expect(isAuthRejectionError({ status: 401 })).toBe(true)
    expect(isAuthRejectionError({ status: 503, message: 'Service Unavailable' })).toBe(false)
  })

  it('FeeManagementPanel does not display NPR 0 during loading/error and gates queries on isAuthenticated', () => {
    const panelSource = fs.readFileSync(
      path.resolve(__dirname, '../features/reception/components/fee-management-panel.tsx'),
      'utf8',
    )
    const hookSource = fs.readFileSync(
      path.resolve(__dirname, '../hooks/use-payments.ts'),
      'utf8',
    )
    const loginSource = fs.readFileSync(
      path.resolve(__dirname, '../features/auth/login-page.tsx'),
      'utf8',
    )

    expect(panelSource).toContain('const hasUnverifiedPaymentState = !isMock && (isPaymentsLoading || isPaymentsError)')
    expect(panelSource).toContain('Failed to load verified payment records')
    expect(hookSource).toContain('enabled: !isMockMode() && isAuthenticated')
    expect(loginSource).toContain('consumeSessionExpiredNotice')
  })
})
