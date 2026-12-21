import { useMemo } from 'react'
import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { courses } from '@/mock'
import { useCountryOptions } from '@/hooks/use-universities'
import { getCountryFlag } from '@/lib/country-flags'
import type { StudyLevel } from '@/types'

export interface CourseFilters {
  search: string
  level: string
  country: string
  field: string
}

export const defaultCourseFilters: CourseFilters = {
  search: '',
  level: 'all',
  country: 'all',
  field: 'all',
}

const levelLabels: Record<StudyLevel, string> = {
  bachelor: 'Bachelor',
  master: 'Master',
  diploma: 'Diploma',
  foundation: 'Foundation',
  phd: 'PhD',
}

interface CourseFiltersBarProps {
  filters: CourseFilters
  onChange: (f: CourseFilters) => void
}

export function CourseFiltersBar({ filters, onChange }: CourseFiltersBarProps) {
  const { countries: configuredCountries } = useCountryOptions()
  const isFiltered = JSON.stringify(filters) !== JSON.stringify(defaultCourseFilters)

  const uniqueCountries = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of configuredCountries) map.set(c.name, c.flag)
    for (const c of courses) {
      if (c.countryName && !map.has(c.countryName)) {
        map.set(c.countryName, getCountryFlag(c.countryName))
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [configuredCountries])

  const uniqueFields = useMemo(() => {
    const fieldSet = new Set(courses.map((c) => c.field))
    return Array.from(fieldSet).sort()
  }, [])

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        icon={<Search />}
        placeholder="Search courses..."
        value={filters.search}
        onChange={(e) => onChange({ ...filters, search: e.target.value })}
        className="w-full sm:w-56"
      />

      <Select value={filters.level} onValueChange={(v) => onChange({ ...filters, level: v })}>
        <SelectTrigger className="w-[140px]">
          <SelectValue placeholder="Level" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Levels</SelectItem>
          {Object.entries(levelLabels).map(([key, label]) => (
            <SelectItem key={key} value={key}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={filters.country} onValueChange={(v) => onChange({ ...filters, country: v })}>
        <SelectTrigger className="w-[160px]">
          <SelectValue placeholder="Country" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Countries</SelectItem>
          {uniqueCountries.map(([name, flag]) => (
            <SelectItem key={name} value={name}>
              {flag} {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={filters.field} onValueChange={(v) => onChange({ ...filters, field: v })}>
        <SelectTrigger className="w-[200px]">
          <SelectValue placeholder="Field of Study" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Fields</SelectItem>
          {uniqueFields.map((f) => (
            <SelectItem key={f} value={f}>
              {f}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {isFiltered && (
        <Button variant="ghost" size="sm" onClick={() => onChange(defaultCourseFilters)}>
          <X className="mr-1 size-3.5" /> Clear
        </Button>
      )}
    </div>
  )
}
