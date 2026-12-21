import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isMockMode } from '@/lib/api-client'
import {
  testBookingApi,
  type CreateTestBookingBody,
  type TestBookingListParams,
} from '@/api/test-booking-api'

export const testBookingKeys = {
  all: ['test-bookings'] as const,
  list: (params?: TestBookingListParams) => [...testBookingKeys.all, params ?? {}] as const,
}

export function useTestBookings(params?: TestBookingListParams) {
  return useQuery({
    queryKey: testBookingKeys.list(params),
    queryFn: () => testBookingApi.list(params),
    enabled: !isMockMode(),
  })
}

export function useCreateTestBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateTestBookingBody) => testBookingApi.create(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: testBookingKeys.all })
      toast.success('Test booking saved')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || err?.message || 'Failed to save booking'),
  })
}

export function useUpdateTestBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<CreateTestBookingBody> }) =>
      testBookingApi.update(id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: testBookingKeys.all })
      toast.success('Test booking updated')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || err?.message || 'Failed to update booking'),
  })
}

export function useDeleteTestBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => testBookingApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: testBookingKeys.all })
      toast.success('Test booking deleted')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || err?.message || 'Failed to delete booking'),
  })
}
