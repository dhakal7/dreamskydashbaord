import type { ColumnDef } from '@tanstack/react-table'
import { ExternalLink } from 'lucide-react'
import type { University } from '@/types'
import { Badge } from '@/components/ui/badge'
import { formatCountryTuition } from '@/lib/country-currency'
import { getCountryFlag } from '@/lib/country-flags'

export function formatUniversityRanking(ranking: number | null | undefined): string {
  if (typeof ranking === 'number' && Number.isFinite(ranking) && ranking > 0) {
    return `#${ranking}`
  }
  return '—'
}

export function formatUniversityAcceptanceRate(rate: number | null | undefined): string {
  if (typeof rate === 'number' && Number.isFinite(rate) && rate >= 0) {
    return `${rate}%`
  }
  return '—'
}

export const universityColumns: ColumnDef<University>[] = [
  {
    accessorKey: 'name',
    header: 'University',
    cell: ({ row }) => {
      const uni = row.original
      const href = uni.website
        ? (/^https?:\/\//i.test(uni.website) ? uni.website : `https://${uni.website}`)
        : null
      return (
        <div className="flex items-center gap-2.5">
          <div className="size-9 rounded-full bg-brand-50 dark:bg-brand-950/20 text-brand-600 dark:text-brand-400 flex items-center justify-center font-bold text-sm shrink-0">
            {uni.logoInitial || (uni.name?.[0] ?? 'U').toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-medium text-foreground truncate">{uni.name}</p>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{uni.city || '—'}</span>
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-primary hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  Website <ExternalLink className="size-2.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      )
    },
  },
  {
    accessorKey: 'countryName',
    header: 'Country',
    cell: ({ row }) => {
      const uni = row.original
      return (
        <span className="flex items-center gap-1.5 text-sm">
          <span>{uni.flag || getCountryFlag(uni.countryName)}</span>
          <span>{uni.countryName}</span>
        </span>
      )
    },
  },
  {
    accessorKey: 'ranking',
    header: 'Ranking',
    cell: ({ row }) => {
      const label = formatUniversityRanking(row.original.ranking)
      return (
        <span className={label === '—' ? 'text-sm text-muted-foreground' : 'font-mono text-sm font-semibold'}>
          {label}
        </span>
      )
    },
    sortingFn: (rowA, rowB) => {
      const a = rowA.original.ranking
      const b = rowB.original.ranking
      if (a == null && b == null) return 0
      if (a == null) return 1
      if (b == null) return -1
      return a - b
    },
  },
  {
    accessorKey: 'acceptanceRate',
    header: 'Acceptance',
    cell: ({ row }) => {
      const label = formatUniversityAcceptanceRate(row.original.acceptanceRate)
      return (
        <span className={label === '—' ? 'text-sm text-muted-foreground' : 'font-tabular text-sm'}>
          {label}
        </span>
      )
    },
    sortingFn: (rowA, rowB) => {
      const a = rowA.original.acceptanceRate
      const b = rowB.original.acceptanceRate
      if (a == null && b == null) return 0
      if (a == null) return 1
      if (b == null) return -1
      return a - b
    },
  },
  {
    accessorKey: 'tuitionFromUsd',
    header: 'Tuition From',
    cell: ({ row }) => {
      const tuition = row.original.tuitionFromUsd
      return (
        <span className="font-tabular text-sm font-medium">
          {typeof tuition === 'number' && tuition > 0
            ? formatCountryTuition(tuition, row.original.countryName)
            : '—'}
        </span>
      )
    },
    sortingFn: 'basic',
  },
  {
    accessorKey: 'scholarshipAvailable',
    header: 'Scholarship',
    cell: ({ row }) => {
      const available = Boolean(row.getValue('scholarshipAvailable'))
      return (
        <Badge variant={available ? 'success' : 'slate'} className="text-[10px] py-0">
          {available ? 'Available' : 'None'}
        </Badge>
      )
    },
  },
  {
    accessorKey: 'applicationDeadline',
    header: 'Deadline',
    cell: ({ row }) => {
      const deadline = row.getValue('applicationDeadline') as string | undefined
      return (
        <span className="font-tabular text-xs text-muted-foreground">
          {deadline || '—'}
        </span>
      )
    },
  },
  {
    accessorKey: 'courseCount',
    header: 'Courses',
    cell: ({ row }) => {
      const count = row.original.courseCount ?? 0
      return (
        <span className="font-tabular text-sm text-center block">
          {count}
        </span>
      )
    },
    sortingFn: 'basic',
  },
]
