/**
 * use-payments.ts — Phase 3A Read-Only Payments Query Hook
 *
 * TanStack React Query hook for payment data.
 * Adheres strictly to Phase 3A read-only mode.
 */

import { useQuery } from '@tanstack/react-query'
import { isMockMode } from '@/lib/api-client'
import { useAuthStore } from '@/store/auth-store'
import {
  paymentApi,
  type PaymentListParams,
  type ApiPaymentItem,
  type MissingEnrolledStudentItem,
} from '@/api/payment-api'

export const paymentKeys = {
  all: ['payments'] as const,
  lists: () => [...paymentKeys.all, 'list'] as const,
  list: (params?: PaymentListParams) => [...paymentKeys.lists(), params] as const,
  missingEnrolled: () => [...paymentKeys.all, 'missing-enrolled'] as const,
}

export function usePayments(params?: PaymentListParams) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return useQuery<ApiPaymentItem[], Error>({
    queryKey: paymentKeys.list(params),
    queryFn: () => paymentApi.list(params),
    enabled: !isMockMode() && isAuthenticated,
  })
}

export function useMissingEnrolledPayments() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return useQuery<MissingEnrolledStudentItem[], Error>({
    queryKey: paymentKeys.missingEnrolled(),
    queryFn: () => paymentApi.listMissingEnrolled(),
    enabled: !isMockMode() && isAuthenticated,
  })
}
