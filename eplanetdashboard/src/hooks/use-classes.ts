/**
 * use-classes.ts  — Phase F4
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isMockMode } from '@/lib/api-client'
import { classApi, type ClassListParams, type AttendanceBody, type ApiClass, type ExtendEnrollmentBody } from '@/api/class-api'

export const classKeys = {
  all: ['classes'] as const,
  lists: () => [...classKeys.all, 'list'] as const,
  list: (p: ClassListParams) => [...classKeys.lists(), p] as const,
  detail: (id: string) => [...classKeys.all, 'detail', id] as const,
  attendance: (classId: string) => [...classKeys.all, 'attendance', classId] as const,
  frontDeskAlerts: () => [...classKeys.all, 'front-desk-alerts'] as const,
  myClasses: () => [...classKeys.all, 'my-classes'] as const,
  content: (classId: string) => [...classKeys.all, 'content', classId] as const,
  studentEnrollments: (studentId: string) => [...classKeys.all, 'student-enrollments', studentId] as const,
}

export function useClasses(params: ClassListParams = {}, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: classKeys.list(params),
    queryFn: () => classApi.list(params),
    enabled: !isMockMode() && (options?.enabled ?? true),
  })
}

/** useMyClasses — for TEACHER role, fetches GET /classes/teacher/me */
export function useMyClasses(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: classKeys.myClasses(),
    queryFn: () => classApi.getMyClasses(),
    enabled: !isMockMode() && (options?.enabled ?? true),
  })
}

export function useClass(id: string) {
  return useQuery({
    queryKey: classKeys.detail(id),
    queryFn: () => classApi.getOne(id),
    enabled: !isMockMode() && !!id,
  })
}

export function useClassContent(classId: string) {
  return useQuery({
    queryKey: classKeys.content(classId),
    queryFn: () => classApi.listContent(classId),
    enabled: !isMockMode() && !!classId,
  })
}

export function useCreateClass() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<ApiClass>) => {
      if (isMockMode()) return Promise.resolve(data as any)
      return classApi.create(data as any)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: classKeys.all })
      toast.success('Class created successfully')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useUpdateClass() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<ApiClass> }) => {
      if (isMockMode()) return Promise.resolve(data as any)
      return classApi.update(id, data)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: classKeys.all })
      toast.success('Class updated successfully')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useDeleteClass() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => {
      if (isMockMode()) return Promise.resolve()
      return classApi.remove(id)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: classKeys.all })
      toast.success('Class deleted successfully')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useClassAttendance(classId: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: classKeys.attendance(classId),
    queryFn: () => classApi.getAttendance(classId),
    enabled: !isMockMode() && !!classId && (options?.enabled ?? true),
  })
}

export function useFrontDeskClassAlerts(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: classKeys.frontDeskAlerts(),
    queryFn: () => classApi.getFrontDeskAlerts(),
    enabled: !isMockMode() && (options?.enabled ?? true),
  })
}

export function useExtendEnrollment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ enrollmentId, body }: { enrollmentId: string; body: ExtendEnrollmentBody }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return classApi.extendEnrollment(enrollmentId, body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: classKeys.all })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('Class enrollment duration extended')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useMarkAttendance() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ classId, body }: { classId: string; body: AttendanceBody }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return classApi.markAttendance(classId, body)
    },
    onSuccess: (_d, { classId }) => {
      qc.invalidateQueries({ queryKey: classKeys.detail(classId) })
      qc.invalidateQueries({ queryKey: classKeys.attendance(classId) })
      qc.invalidateQueries({ queryKey: classKeys.frontDeskAlerts() })
      qc.invalidateQueries({ queryKey: classKeys.all })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('Attendance marked')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useEnrollStudent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ classId, studentId }: { classId: string; studentId: string }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return classApi.enrollStudent(classId, studentId)
    },
    onSuccess: (_d, { classId }) => {
      qc.invalidateQueries({ queryKey: classKeys.detail(classId) })
      qc.invalidateQueries({ queryKey: classKeys.all })
      toast.success('Student enrolled')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useUnenrollStudent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ classId, studentId }: { classId: string; studentId: string }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return classApi.unenrollStudent(classId, studentId)
    },
    onSuccess: (_d, { classId }) => {
      qc.invalidateQueries({ queryKey: classKeys.detail(classId) })
      qc.invalidateQueries({ queryKey: classKeys.frontDeskAlerts() })
      qc.invalidateQueries({ queryKey: classKeys.all })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('Student unenrolled')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}
