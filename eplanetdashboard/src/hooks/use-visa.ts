/**
 * use-visa.ts  — Phase F3
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isMockMode } from '@/lib/api-client'
import {
  visaApi,
  type VisaCaseListParams,
  type CreateVisaCaseBody,
  type UpdateVisaCaseBody,
} from '@/api/visa-api'

export const visaKeys = {
  all: ['visa-cases'] as const,
  lists: () => [...visaKeys.all, 'list'] as const,
  list: (p: VisaCaseListParams) => [...visaKeys.lists(), p] as const,
  detail: (id: string) => [...visaKeys.all, 'detail', id] as const,
  granted: (p?: any) => [...visaKeys.all, 'granted', p] as const,
  grantedAnalytics: () => [...visaKeys.all, 'granted-analytics'] as const,
}

export function useVisaGrantedStudents(params: any = {}) {
  return useQuery({
    queryKey: visaKeys.granted(params),
    queryFn: () => visaApi.listGranted(params),
  })
}

export function useVisaGrantedAnalytics() {
  return useQuery({
    queryKey: visaKeys.grantedAnalytics(),
    queryFn: () => visaApi.grantedAnalytics(),
  })
}

export function useUpdateDeparture() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ studentId, body }: { studentId: string; body: any }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return visaApi.updateDeparture(studentId, body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: visaKeys.all })
      qc.invalidateQueries({ queryKey: ['students'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      qc.invalidateQueries({ queryKey: ['commissions'] })
      toast.success('Departure status updated successfully')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to update departure status'),
  })
}

export function useVisaCases(params: VisaCaseListParams = {}) {
  return useQuery({
    queryKey: visaKeys.list(params),
    queryFn: () => visaApi.list(params),
    enabled: !isMockMode(),
  })
}

export function useVisaCase(id: string) {
  return useQuery({
    queryKey: visaKeys.detail(id),
    queryFn: () => visaApi.getOne(id),
    enabled: !isMockMode() && !!id,
  })
}

export function useCreateVisaCase() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateVisaCaseBody) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return visaApi.create(body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: visaKeys.lists() })
      qc.invalidateQueries({ queryKey: ['applications'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('Visa case created')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useUpdateVisaCase() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateVisaCaseBody }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return visaApi.update(id, body)
    },
    onSuccess: (_d, { id }) => {
      qc.invalidateQueries({ queryKey: visaKeys.all })
      qc.invalidateQueries({ queryKey: visaKeys.detail(id) })
      qc.invalidateQueries({ queryKey: ['applications'] })
      qc.invalidateQueries({ queryKey: ['students'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('Visa case placement & fee updated')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to update visa case'),
  })
}

export function useUpdateVisaChecklist() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, checklist }: { id: string; checklist: Array<{ step: string; completed: boolean; na: boolean }> }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return visaApi.updateChecklist(id, checklist)
    },
    onSuccess: (_d, { id }) => {
      qc.invalidateQueries({ queryKey: visaKeys.detail(id) })
      qc.invalidateQueries({ queryKey: visaKeys.lists() })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to update checklist'
      toast.error(msg)
    },
  })
}

export function useChangeVisaStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      status,
      refusalReason,
      notes,
      overrideComplianceGate,
      overrideReason,
    }: {
      id: string
      status: string
      refusalReason?: string
      notes?: string
      overrideComplianceGate?: boolean
      overrideReason?: string
    }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return visaApi.changeStatus(id, status, { refusalReason, notes, overrideComplianceGate, overrideReason })
    },
    onSuccess: (_d, { id }) => {
      qc.invalidateQueries({ queryKey: visaKeys.all })
      qc.invalidateQueries({ queryKey: visaKeys.detail(id) })
      qc.invalidateQueries({ queryKey: ['students'] })
      qc.invalidateQueries({ queryKey: ['applications'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('Visa status updated')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useDeleteVisaCase() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => {
      if (isMockMode()) return Promise.resolve()
      return visaApi.remove(id)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: visaKeys.lists() })
      qc.invalidateQueries({ queryKey: ['applications'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('Visa case deleted')
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || err.message || 'Failed to delete visa case'
      toast.error(msg)
    },
  })
}
