import type { ColumnDef } from '@tanstack/react-table'
import type { Application } from '@/types'
import { ApplicationStageBadge } from '@/components/shared/status-badges'
import { getCountryFlag } from '@/lib/country-flags'
import { formatCountryTuition, getCountryCurrency } from '@/lib/country-currency'
import { Link } from 'react-router-dom'
import { Trash2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useDeleteApplication } from '@/hooks/use-applications'

// ── Delete button component (needs hooks so must be a React component) ────────
function DeleteApplicationButton({ app }: { app: Application }) {
  const { mutate: deleteApp, isPending } = useDeleteApplication()

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (window.confirm(`Are you sure you want to delete application "${app.applicationRef}"?`)) {
      deleteApp(app.id)
    }
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-7 text-muted-foreground hover:text-red-600 hover:bg-red-50"
      onClick={handleDelete}
      disabled={isPending}
      title="Delete application"
    >
      {isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
    </Button>
  )
}

export const applicationColumns: ColumnDef<Application>[] = [
  {
    accessorKey: 'applicationRef',
    header: 'Ref / Student',
    cell: ({ row }) => {
      const app = row.original
      return (
        <div className="flex flex-col">
          <span className="font-mono text-xs font-semibold text-muted-foreground">
            {app.applicationRef}
          </span>
          <Link
            to={`/applications/${app.id}`}
            className="font-medium text-foreground hover:text-brand-600 hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {app.studentName}
          </Link>
        </div>
      )
    },
  },
  {
    accessorKey: 'universityName',
    header: 'University',
    cell: ({ row }) => {
      const app = row.original
      const flag = getCountryFlag(app.countryName)
      return (
        <div className="flex flex-col">
          <span className="font-medium text-foreground">{app.universityName}</span>
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <span>{flag}</span>
            <span>{app.countryName}</span>
          </span>
        </div>
      )
    },
  },
  {
    accessorKey: 'courseName',
    header: 'Course',
    cell: ({ row }) => {
      return (
        <span className="text-sm font-medium text-foreground max-w-[200px] truncate block">
          {row.getValue('courseName')}
        </span>
      )
    },
  },
  {
    accessorKey: 'stage',
    header: 'Stage',
    cell: ({ row }) => {
      const app = row.original
      return (
        <div className="space-y-1">
          <ApplicationStageBadge stage={app.stage} />
          {app.stage === 'rejected' && app.rejectionReason && (
            <p className="text-[11px] text-red-600 dark:text-red-400 max-w-[200px] line-clamp-2" title={app.rejectionReason}>
              Reason: {app.rejectionReason}
            </p>
          )}
          {app.stage === 'withdrawn' && app.withdrawnReason && (
            <p className="text-[11px] text-muted-foreground max-w-[200px] line-clamp-2" title={app.withdrawnReason}>
              Reason: {app.withdrawnReason}
            </p>
          )}
        </div>
      )
    },
  },
  {
    accessorKey: 'intake',
    header: 'Intake',
    cell: ({ row }) => {
      const app = row.original
      if (app.stage === 'deferred') {
        const nextIntake = app.deferredToIntake || app.intake
        return (
          <div className="text-xs font-medium">
            <span className="text-amber-700 dark:text-amber-400 font-semibold">Deferred → {nextIntake}</span>
          </div>
        )
      }
      return <span className="text-sm font-medium font-tabular">{app.intake}</span>
    },
  },
  {
    accessorKey: 'tuitionUsd',
    header: 'Tuition Fee',
    cell: ({ row }) => {
      const app = row.original
      const amount = Number(row.getValue('tuitionUsd') ?? 0)
      const currency = getCountryCurrency(app.countryName)
      return (
        <span className="text-sm font-medium font-tabular" title={`${currency.code} (${app.countryName})`}>
          {formatCountryTuition(amount, app.countryName)}
        </span>
      )
    },
  },
  {
    accessorKey: 'submittedDate',
    header: 'Submitted',
    cell: ({ row }) => {
      return <span className="text-xs font-tabular text-muted-foreground">{row.getValue('submittedDate')}</span>
    },
  },
  {
    accessorKey: 'lastUpdate',
    header: 'Last Update',
    cell: ({ row }) => {
      return <span className="text-xs font-tabular text-muted-foreground">{row.getValue('lastUpdate')}</span>
    },
  },
  {
    id: 'actions',
    header: '',
    enableSorting: false,
    cell: ({ row }) => <DeleteApplicationButton app={row.original} />,
  },
]
