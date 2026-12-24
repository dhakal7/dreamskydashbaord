/**
 * use-universities.ts  — Phase F5
 */

import { useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isMockMode } from '@/lib/api-client'
import { getCountryFlag } from '@/lib/country-flags'
import { useCountriesStore } from '@/features/countries/store'
import { universityApi, courseApi, type UniversityListParams, type CourseListParams, type CountryListParams } from '@/api/university-api'

export const universityKeys = {
  all: ['universities'] as const,
  lists: () => [...universityKeys.all, 'list'] as const,
  list: (p: UniversityListParams) => [...universityKeys.lists(), p] as const,
  detail: (id: string) => [...universityKeys.all, 'detail', id] as const,
  countries: () => [...universityKeys.all, 'countries'] as const,
  countryList: (p: CountryListParams) => [...universityKeys.countries(), p] as const,
}

export const courseKeys = {
  all: ['courses'] as const,
  lists: () => [...courseKeys.all, 'list'] as const,
  list: (p: CourseListParams) => [...courseKeys.lists(), p] as const,
  detail: (id: string) => [...courseKeys.all, 'detail', id] as const,
}

// ── Countries ─────────────────────────────────────────────────────────────────

export interface CountryOption {
  id: string
  name: string
  code: string
  flag: string
}

export function useCountries(params: CountryListParams = {}) {
  return useQuery({
    queryKey: universityKeys.countryList(params),
    queryFn: () => universityApi.listCountries(params),
    enabled: !isMockMode(),
    staleTime: 5 * 60_000, // countries change rarely
  })
}

/**
 * Single source of truth for country options across forms, filters, dropdowns, and chips.
 * Pulls live countries from the Countries API (and falls back to the mock store in mock mode),
 * with dynamic flag emojis derived from ISO code or name.
 */
export function useCountryOptions(params: CountryListParams = {}): {
  countries: CountryOption[]
  isLoading: boolean
  isError: boolean
} {
  const mock = isMockMode()
  const storeCountries = useCountriesStore((s) => s.countries)
  const query = useCountries(params)

  const countries = useMemo<CountryOption[]>(() => {
    if (mock) {
      return storeCountries
        .filter((c) => c && c.name && c.code !== 'OTHER')
        .map((c) => ({
          id: c.id,
          name: c.name,
          code: c.code,
          flag: getCountryFlag({ code: c.code, name: c.name, flag: c.flag }),
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
    }

    const raw = Array.isArray(query.data)
      ? query.data
      : (query.data?.countries ?? [])

    return (raw as any[])
      .filter((c) => c && c.name && c.isActive !== false && String(c.code || '').toUpperCase() !== 'OTHER')
      .map((c) => ({
        id: String(c.id),
        name: String(c.name),
        code: String(c.code || ''),
        flag: getCountryFlag({ code: c.code, name: c.name, flag: c.flagUrl ?? c.flag }),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [mock, storeCountries, query.data])

  return {
    countries,
    isLoading: !mock && query.isLoading,
    isError: !mock && query.isError,
  }
}

// ── Universities ──────────────────────────────────────────────────────────────

export function useUniversities(params: UniversityListParams = {}) {
  return useQuery({
    queryKey: universityKeys.list(params),
    queryFn: () => universityApi.list(params),
    enabled: !isMockMode(),
    staleTime: 5 * 60_000,
  })
}

export function useUniversity(id: string) {
  return useQuery({
    queryKey: universityKeys.detail(id),
    queryFn: () => universityApi.getOne(id),
    enabled: !isMockMode() && !!id,
  })
}

// ── Courses ───────────────────────────────────────────────────────────────────

export function useCourses(params: CourseListParams = {}) {
  return useQuery({
    queryKey: courseKeys.list(params),
    queryFn: () => courseApi.list(params),
    enabled: !isMockMode(),
    staleTime: 5 * 60_000,
  })
}

export function useCourse(id: string) {
  return useQuery({
    queryKey: courseKeys.detail(id),
    queryFn: () => courseApi.getOne(id),
    enabled: !isMockMode() && !!id,
  })
}

// ── Mutations (SUPER_ADMIN only) ──────────────────────────────────────────────

export function useCreateUniversity() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Parameters<typeof universityApi.create>[0]) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return universityApi.create(body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: universityKeys.lists() })
      qc.invalidateQueries({ queryKey: universityKeys.countries() })
      toast.success('University created')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useUpdateUniversity() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Parameters<typeof universityApi.update>[1] }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return universityApi.update(id, body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: universityKeys.all })
      toast.success('University updated')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useDeleteUniversity() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return universityApi.remove(id)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: universityKeys.all })
      toast.success('University deleted')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useCreateCourse() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Parameters<typeof courseApi.create>[0]) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return courseApi.create(body)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: courseKeys.all }); toast.success('Course created') },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useUpdateCourse() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Parameters<typeof courseApi.update>[1] }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return courseApi.update(id, body)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: courseKeys.all }); toast.success('Course updated') },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useDeleteCourse() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return courseApi.remove(id)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: courseKeys.all }); toast.success('Course deleted') },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useCreateCountry() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Parameters<typeof universityApi.createCountry>[0]) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return universityApi.createCountry(body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: universityKeys.countries() })
      qc.invalidateQueries({ queryKey: ['public', 'countries'] })
      toast.success('Country created')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useUpdateCountry() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Parameters<typeof universityApi.updateCountry>[1] }) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return universityApi.updateCountry(id, body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: universityKeys.countries() })
      qc.invalidateQueries({ queryKey: ['public', 'countries'] })
      toast.success('Country updated')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export function useDeleteCountry() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => {
      if (isMockMode()) return Promise.resolve(null as never)
      return universityApi.deleteCountry(id)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: universityKeys.countries() })
      qc.invalidateQueries({ queryKey: ['public', 'countries'] })
      toast.success('Country deleted')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}
