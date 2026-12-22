/**
 * use-documents.ts — TanStack Query hooks for real document REST APIs.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isMockMode } from '@/lib/api-client'
import { documentApi, type UploadDocumentBody, type ReplaceDocumentBody } from '@/api/document-api'
import { useAuthStore } from '@/store/auth-store'

export const documentKeys = {
  all: ['documents'] as const,
  profiles: (search?: string) => [...documentKeys.all, 'profiles', search ?? ''] as const,
  lists: () => [...documentKeys.all, 'list'] as const,
  detail: (id: string) => [...documentKeys.all, 'detail', id] as const,
  history: (id: string) => [...documentKeys.all, 'history', id] as const,
  expiryAlerts: () => [...documentKeys.all, 'expiry-alerts'] as const,
}

export function useDocumentExpiryAlerts() {
  const role = useAuthStore((s) => s.currentUser?.role)
  const allowed = role === 'super_admin' || role === 'branch_admin' || role === 'counselor' || role === 'front_desk'
  return useQuery({
    queryKey: documentKeys.expiryAlerts(),
    queryFn: () => documentApi.getExpiryAlerts(),
    enabled: !isMockMode() && allowed,
    staleTime: 60_000,
  })
}

export function useStudentDocumentProfiles(search?: string) {
  const role = useAuthStore.getState().currentUser?.role
  return useQuery({
    queryKey: documentKeys.profiles(search),
    queryFn: () => documentApi.listStudentProfiles(search),
    enabled: !isMockMode() && role !== 'student',
  })
}

export function useDocumentHistory(id: string | null) {
  return useQuery({
    queryKey: documentKeys.history(id ?? ''),
    queryFn: () => documentApi.getHistory(id!),
    enabled: Boolean(id) && !isMockMode(),
  })
}

export function useUploadDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: UploadDocumentBody) => documentApi.upload(body),
    onSuccess: () => {
      // Use refetchQueries instead of invalidateQueries so new documents
      // appear immediately (no need to wait for next focus/mount cycle)
      qc.invalidateQueries({ queryKey: documentKeys.all })
      qc.refetchQueries({ queryKey: documentKeys.profiles() })
      toast.success('Document uploaded successfully')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useReplaceDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ReplaceDocumentBody }) => documentApi.replace(id, body),
    onSuccess: (_d, { id }) => {
      qc.invalidateQueries({ queryKey: documentKeys.all })
      qc.invalidateQueries({ queryKey: documentKeys.history(id) })
      qc.invalidateQueries({ queryKey: ['visa-cases'] })
      toast.success('Document replaced with new version')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useReviewDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action, comment }: { id: string; action: 'APPROVE' | 'REQUEST_CHANGES'; comment?: string }) =>
      documentApi.review(id, action, comment),
    onSuccess: (_d, { action }) => {
      qc.invalidateQueries({ queryKey: documentKeys.all })
      toast.success(action === 'APPROVE' ? 'Document approved and verified' : 'Change request submitted to counselor')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useRenameDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, customName }: { id: string; customName: string }) => documentApi.rename(id, customName),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: documentKeys.all })
      toast.success('Document renamed')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useDocuments(params: { studentId?: string; category?: string; type?: string; status?: string } = {}) {
  return useQuery({
    queryKey: [...documentKeys.lists(), params],
    queryFn: () => documentApi.list(params),
    enabled: !isMockMode(),
  })
}

export function useVerifyDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, notes }: { id: string; notes?: string }) => documentApi.verify(id, notes),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: documentKeys.all })
      qc.invalidateQueries({ queryKey: ['visa-cases'] })
      toast.success('Document verified')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useRejectDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, rejectionReason }: { id: string; rejectionReason: string }) =>
      documentApi.reject(id, rejectionReason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: documentKeys.all })
      qc.invalidateQueries({ queryKey: ['visa-cases'] })
      toast.success('Document rejected with reason')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useDownloadDocument() {
  return async (id: string, filename: string) => {
    try {
      const blob = await documentApi.download(id, true) // forceDownload=true → browser saves to disk
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed')
    }
  }
}

export function useDeleteDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => documentApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: documentKeys.all })
      toast.success('Document deleted')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}
