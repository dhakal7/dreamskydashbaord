import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isMockMode } from '@/lib/api-client'
import {
  quotationApi,
  type CreateQuotationBody,
  type QuotationListParams,
  type UpdateQuotationBody,
} from '@/api/quotation-api'

export const quotationKeys = {
  all: ['quotations'] as const,
  lists: () => [...quotationKeys.all, 'list'] as const,
  list: (params: QuotationListParams) => [...quotationKeys.lists(), params] as const,
  detail: (id: string) => [...quotationKeys.all, 'detail', id] as const,
}

export function useQuotations(params: QuotationListParams = {}) {
  return useQuery({
    queryKey: quotationKeys.list(params),
    queryFn: () => quotationApi.list(params),
    enabled: !isMockMode(),
  })
}

export function useQuotation(id: string | null) {
  return useQuery({
    queryKey: quotationKeys.detail(id ?? ''),
    queryFn: () => quotationApi.getOne(id!),
    enabled: !isMockMode() && Boolean(id),
  })
}

export function useCreateQuotation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateQuotationBody) => quotationApi.create(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: quotationKeys.all })
      toast.success('Quotation created successfully')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to create quotation'),
  })
}

export function useUpdateQuotation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateQuotationBody }) => quotationApi.update(id, body),
    onSuccess: (_d, { id }) => {
      qc.invalidateQueries({ queryKey: quotationKeys.all })
      qc.invalidateQueries({ queryKey: quotationKeys.detail(id) })
      toast.success('Quotation updated')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to update quotation'),
  })
}

export function useLockQuotation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => quotationApi.lock(id),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: quotationKeys.all })
      qc.invalidateQueries({ queryKey: quotationKeys.detail(id) })
      toast.success('Quotation snapshot locked')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to lock quotation'),
  })
}

export function useUnlockQuotation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => quotationApi.unlock(id),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: quotationKeys.all })
      qc.invalidateQueries({ queryKey: quotationKeys.detail(id) })
      toast.success('Quotation unlocked — synced to live course fees')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to unlock quotation'),
  })
}

export function useDeleteQuotation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => quotationApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: quotationKeys.all })
      toast.success('Quotation deleted')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to delete quotation'),
  })
}
