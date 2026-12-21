import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isMockMode } from '@/lib/api-client'
import {
  pettyCashApi,
  type CreatePettyCashBody,
  type PettyCashListParams,
} from '@/api/petty-cash-api'

export const pettyCashKeys = {
  all: ['petty-cash'] as const,
  list: (params?: PettyCashListParams) => [...pettyCashKeys.all, params ?? {}] as const,
}

export function usePettyCash(params?: PettyCashListParams) {
  return useQuery({
    queryKey: pettyCashKeys.list(params),
    queryFn: () => pettyCashApi.list(params),
    enabled: !isMockMode(),
  })
}

export function useCreatePettyCash() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreatePettyCashBody) => pettyCashApi.create(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: pettyCashKeys.all })
      toast.success('Petty cash entry recorded')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || err?.message || 'Failed to record entry'),
  })
}

export function useBulkImportPettyCash() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ entries, branchId }: { entries: CreatePettyCashBody[]; branchId?: string }) =>
      pettyCashApi.bulkImport(entries, branchId),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: pettyCashKeys.all })
      toast.success(`Imported ${res.importedCount} historical petty cash entries`)
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || err?.message || 'Bulk import failed'),
  })
}

export function useVoidPettyCash() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, voidReason }: { id: string; voidReason: string }) =>
      pettyCashApi.voidEntry(id, voidReason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: pettyCashKeys.all })
      toast.success('Entry voided')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || err?.message || 'Failed to void entry'),
  })
}
