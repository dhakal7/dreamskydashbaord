import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { useCounselors } from '@/hooks/use-counselors'
import { useCountryOptions } from '@/hooks/use-universities'
import { getCountryFlag } from '@/lib/country-flags'
import { studentStatusMeta } from '@/components/shared/status-badges'
import { INTENDED_INTAKE_OPTIONS } from '../lib/intake-options'

export interface StudentFilters {
  search: string
  status: string
  studentType: 'all' | 'consultancy' | 'class_only' | 'ielts' | 'pte'
  counselorId: string
  country: string
  intake: string
  level: string
}

export const defaultStudentFilters: StudentFilters = {
  search: '', status: 'all', studentType: 'all', counselorId: 'all', country: 'all', intake: 'all', level: 'all',
}

const levels = ['foundation', 'diploma', 'bachelor', 'master', 'phd']

export function StudentFiltersBar({
  filters,
  onChange,
  intakeOptions,
  countryOptions,
}: {
  filters: StudentFilters
  onChange: (f: StudentFilters) => void
  intakeOptions?: string[]
  countryOptions?: string[]
}) {
  const { data: counselorData } = useCounselors()
  const { countries: configuredCountries } = useCountryOptions()
  const counselorsList = counselorData || []
  const mergedCountries = (() => {
    const map = new Map<string, { name: string; flag: string }>()
    for (const c of configuredCountries) {
      map.set(c.name.toLowerCase(), { name: c.name, flag: c.flag })
    }
    for (const name of countryOptions ?? []) {
      const cleaned = name.trim()
      if (cleaned && !map.has(cleaned.toLowerCase())) {
        map.set(cleaned.toLowerCase(), { name: cleaned, flag: getCountryFlag(cleaned) })
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  })()
  const mergedIntakes = intakeOptions && intakeOptions.length > 0 ? intakeOptions : [...INTENDED_INTAKE_OPTIONS]
  const isFiltered = JSON.stringify(filters) !== JSON.stringify(defaultStudentFilters)

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        icon={<Search />}
        placeholder="Search students..."
        value={filters.search}
        onChange={(e) => onChange({ ...filters, search: e.target.value })}
        className="w-full sm:w-56"
      />

      <Select value={filters.status} onValueChange={(v) => onChange({ ...filters, status: v })}>
        <SelectTrigger className="w-[140px]"><SelectValue placeholder="Status" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          {Object.entries(studentStatusMeta).map(([key, meta]) => (
            <SelectItem key={key} value={key}>{meta.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={filters.studentType}
        onValueChange={(v) => onChange({ ...filters, studentType: v as StudentFilters['studentType'] })}
      >
        <SelectTrigger className="w-[150px]" aria-label="Student type">
          <SelectValue placeholder="All types" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All types</SelectItem>
          <SelectItem value="consultancy">Consultancy</SelectItem>
          <SelectItem value="class_only">Class Only</SelectItem>
          <SelectItem value="ielts">IELTS Students</SelectItem>
          <SelectItem value="pte">PTE Students</SelectItem>
        </SelectContent>
      </Select>

      <Select value={filters.counselorId} onValueChange={(v) => onChange({ ...filters, counselorId: v })}>
        <SelectTrigger className="w-[160px]"><SelectValue placeholder="Counselor" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All counselors</SelectItem>
          {counselorsList.map((c: any) => (
            <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={filters.country} onValueChange={(v) => onChange({ ...filters, country: v })}>
        <SelectTrigger className="w-[160px]" aria-label="Country"><SelectValue placeholder="Country" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All countries</SelectItem>
          {mergedCountries.map((c) => (
            <SelectItem key={c.name} value={c.name}>{c.flag} {c.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={filters.intake} onValueChange={(v) => onChange({ ...filters, intake: v })}>
        <SelectTrigger className="w-[165px]" aria-label="Intended intake"><SelectValue placeholder="Intake" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All intakes</SelectItem>
          <SelectItem value="missing">Intake Missing</SelectItem>
          {mergedIntakes.map((opt) => (
            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={filters.level} onValueChange={(v) => onChange({ ...filters, level: v })}>
        <SelectTrigger className="w-[140px]"><SelectValue placeholder="Level" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All levels</SelectItem>
          {levels.map((l) => (
            <SelectItem key={l} value={l} className="capitalize">{l}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {isFiltered && (
        <Button variant="ghost" size="sm" onClick={() => onChange(defaultStudentFilters)}>
          <X /> Clear
        </Button>
      )}
    </div>
  )
}
