import { useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import dayjs from 'dayjs'
import { Calendar, Clock, Table2, Plus, Phone, Mail, MessageSquare, User, BellOff } from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { DataTable } from '@/components/shared/data-table'
import { PersonAvatar } from '@/components/ui/avatar'
import { PriorityBadge, FollowUpStatusBadge } from '@/components/shared/status-badges'
import { students } from '@/mock'
import type { ColumnDef } from '@tanstack/react-table'
import type { FollowUp } from '@/types'
import { useAuthStore } from '@/store/auth-store'
import { visibleFollowUps } from '@/lib/data-visibility'
import { isMockMode } from '@/lib/api-client'
import { useFollowUps, useCancelFollowUp } from '@/hooks/use-followups'
import { useFollowUpsStore } from './store'
import { FollowUpFiltersBar, defaultFollowUpFilters, type FollowUpFilters } from './components/followup-filters'
import { FollowUpCreateDialog } from './components/followup-create-dialog'
import { FollowUpDetailDialog } from './components/followup-detail-dialog'
import { CalendarView } from './components/calendar-view'
import { TimelineView } from './components/timeline-view'

type ViewMode = 'calendar' | 'timeline' | 'list'

const channelIcons: Record<FollowUp['channel'], typeof Phone> = {
  call: Phone,
  email: Mail,
  whatsapp: MessageSquare,
  in_person: User,
  meeting: User,
  sms: MessageSquare,
}

export function resolveFollowUpStatus(nextFollowUpAt?: string | null, now = new Date()): FollowUp['status'] {
  if (!nextFollowUpAt) return 'completed'
  const ts = new Date(nextFollowUpAt).getTime()
  if (Number.isNaN(ts)) return 'completed'
  return ts > now.getTime() ? 'pending' : 'missed'
}

export default function FollowUpsPage() {
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const mockFollowUps = useFollowUpsStore((s) => s.followUps)
  const currentUser = useAuthStore((s) => s.currentUser)

  // Live mode: scope to user's own follow-ups for front_desk and counselor (server also enforces)
  const authorId =
    currentUser.role === 'counselor' || currentUser.role === 'front_desk'
      ? (currentUser.linkedId || undefined)
      : undefined
  const { data: apiData } = useFollowUps({ authorId, limit: 200 })
  const cancelMutation = useCancelFollowUp()

  type FollowUpItem = FollowUp & { authorRole?: string }

  const followUps: FollowUpItem[] = !isMockMode()
    ? (apiData?.followUps ?? []).map((f) => {
        const localDt = dayjs(f.nextFollowUpAt || f.createdAt)
        return {
          id: f.id,
          studentId: f.studentId,
          studentName: f.student ? `${f.student.firstName} ${f.student.lastName}` : 'Student',
          counselorId: f.authorId ?? '',
          counselorName: f.author ? `${f.author.firstName} ${f.author.lastName}` : 'Staff',
          authorRole: f.author?.role,
          reminder: f.content,
          priority: 'medium' as FollowUp['priority'],
          status: resolveFollowUpStatus(f.nextFollowUpAt),
          date: localDt.format('YYYY-MM-DD'),
          time: f.nextFollowUpAt ? localDt.format('HH:mm') : '09:00',
          channel: (f.channel?.toLowerCase() as FollowUp['channel']) ?? 'call',
          notes: '',
        }
      })
    : mockFollowUps

  const rawStatus = searchParams.get('status')
  const initialStatus =
    rawStatus === 'pending' || rawStatus === 'completed' || rawStatus === 'missed'
      ? rawStatus
      : 'all'

  const [view, setView] = useState<ViewMode>('calendar')
  const [scopeFilter, setScopeFilter] = useState<'all' | 'front_desk' | 'counselor'>('all')
  const [filters, setFilters] = useState<FollowUpFilters>({
    ...defaultFollowUpFilters,
    status: initialStatus,
  })
  const [selectedFollowUp, setSelectedFollowUp] = useState<FollowUp | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const initialStudentId = (location.state as { studentId?: string } | null)?.studentId

  // Map of student colors for avatars
  const studentColors = useMemo(() => {
    const map: Record<string, string> = {}
    students.forEach((s) => {
      map[s.id] = s.photoColor
    })
    return map
  }, [])

  // Scoped base list (before status filter so clicking a status card never zeros siblings)
  const scopedFollowUps = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    const isAdmin = currentUser.role === 'super_admin' || currentUser.role === 'branch_admin'
    return visibleFollowUps(currentUser, followUps, { verifiedBranchScopedApi: !isMockMode() }).filter((f) => {
      if (isAdmin && scopeFilter !== 'all' && !isMockMode()) {
        if (scopeFilter === 'front_desk' && f.authorRole !== 'FRONT_DESK') return false
        if (scopeFilter === 'counselor' && f.authorRole === 'FRONT_DESK') return false
      }
      if (q && !`${f.studentName} ${f.reminder} ${f.counselorName}`.toLowerCase().includes(q)) return false
      if (filters.priority !== 'all' && f.priority !== filters.priority) return false
      if (filters.counselorId !== 'all' && f.counselorId !== filters.counselorId) return false
      if (filters.channel !== 'all' && f.channel !== filters.channel) return false
      return true
    })
  }, [currentUser, followUps, filters.search, filters.priority, filters.counselorId, filters.channel, scopeFilter])

  // Filtered followups
  const filtered = useMemo(() => {
    if (filters.status === 'all') return scopedFollowUps
    return scopedFollowUps.filter((f) => f.status === filters.status)
  }, [scopedFollowUps, filters.status])

  // Count summaries from unfiltered-by-status base list
  const pendingCount = scopedFollowUps.filter((f) => f.status === 'pending').length
  const completedCount = scopedFollowUps.filter((f) => f.status === 'completed').length
  const missedCount = scopedFollowUps.filter((f) => f.status === 'missed').length

  const toggleStatusCard = (status: 'pending' | 'completed' | 'missed') => {
    setFilters((prev) => ({
      ...prev,
      status: prev.status === status ? 'all' : status,
    }))
  }

  const handleOpenDetail = (fu: FollowUp) => {
    setSelectedFollowUp(fu)
    setDetailOpen(true)
  }

  // Column definitions for the List/Table view
  const columns: ColumnDef<FollowUp, any>[] = useMemo(
    () => [
      {
        accessorKey: 'studentName',
        header: 'Student',
        cell: ({ row }) => {
          const color = studentColors[row.original.studentId]
          return (
            <div className="flex items-center gap-2.5">
              <PersonAvatar name={row.original.studentName} color={color} className="size-7" />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium">{row.original.studentName}</p>
                <p className="text-[10px] text-muted-foreground font-tabular">{row.original.studentId}</p>
              </div>
            </div>
          )
        },
      },
      {
        accessorKey: 'counselorName',
        header: 'Counselor',
        cell: ({ row }) => <span className="text-[13px]">{row.original.counselorName}</span>,
      },
      {
        accessorKey: 'reminder',
        header: 'Reminder',
        cell: ({ row }) => <span className="text-[13px] font-medium text-foreground truncate max-w-[200px] block">{row.original.reminder}</span>,
      },
      {
        accessorKey: 'priority',
        header: 'Priority',
        cell: ({ row }) => <PriorityBadge priority={row.original.priority} />,
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <FollowUpStatusBadge status={row.original.status} />,
      },
      {
        accessorKey: 'channel',
        header: 'Channel',
        cell: ({ row }) => {
          const ChannelIcon = channelIcons[row.original.channel] || Phone
          return (
            <div className="flex items-center gap-1 text-[13px] capitalize">
              <ChannelIcon className="size-3.5 text-muted-foreground" />
              {row.original.channel.replace('_', ' ')}
            </div>
          )
        },
      },
      {
        accessorKey: 'date',
        header: 'Date & Time',
        cell: ({ row }) => (
          <div className="text-[13px] font-tabular">
            <p className="font-medium">{row.original.date}</p>
            <p className="text-xs text-muted-foreground">{row.original.time}</p>
          </div>
        ),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) => {
          const isCancelling = cancelMutation.isPending && cancelMutation.variables === row.original.id
          const handleCancel = (e: React.MouseEvent) => {
            e.stopPropagation()
            if (window.confirm(`Are you sure you want to cancel the follow-up reminder for "${row.original.studentName}"? Communication history will be preserved.`)) {
              if (isMockMode()) {
                useFollowUpsStore.getState().removeFollowUp(row.original.id)
              } else {
                cancelMutation.mutate(row.original.id)
              }
            }
          }

          return (
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-amber-600 hover:bg-amber-50"
              onClick={handleCancel}
              disabled={isCancelling}
              title="Cancel follow-up reminder (preserves history)"
            >
              <BellOff className="size-3.5" />
            </Button>
          )
        },
      },
    ],
    [studentColors, cancelMutation]
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title="Follow-ups"
        description="Monitor, schedule, and execute counselor reminders and client touchpoints."
      />

      <div className="flex items-center justify-end">
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="size-4 mr-2" /> New Follow-up
        </Button>
      </div>

      <FollowUpCreateDialog open={createOpen} onOpenChange={setCreateOpen} initialStudentId={initialStudentId} />

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setFilters((prev) => ({ ...prev, status: 'all' }))}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left shadow-soft transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            filters.status === 'all' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">Total Reminders</p>
          <p className="mt-1 text-xl font-semibold font-tabular">{scopedFollowUps.length}</p>
        </button>
        <button
          type="button"
          onClick={() => toggleStatusCard('pending')}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left shadow-soft transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            filters.status === 'pending' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">Pending</p>
          <p className="mt-1 text-xl font-semibold font-tabular text-warning-600">{pendingCount}</p>
        </button>
        <button
          type="button"
          onClick={() => toggleStatusCard('completed')}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left shadow-soft transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            filters.status === 'completed' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">Completed</p>
          <p className="mt-1 text-xl font-semibold font-tabular text-emerald-600">{completedCount}</p>
        </button>
        <button
          type="button"
          onClick={() => toggleStatusCard('missed')}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left shadow-soft transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            filters.status === 'missed' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">Missed</p>
          <p className="mt-1 text-xl font-semibold font-tabular text-danger-600">{missedCount}</p>
        </button>
      </div>

      {/* Segmented Calendar Views for Administrators */}
      {(currentUser.role === 'super_admin' || currentUser.role === 'branch_admin') && (
        <div className="flex items-center gap-1.5 bg-secondary/60 p-1 rounded-lg border w-fit text-xs">
          <button
            onClick={() => setScopeFilter('all')}
            className={cn(
              'px-3 py-1 rounded-md transition-colors',
              scopeFilter === 'all' ? 'bg-background shadow-sm font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            All Reminders
          </button>
          <button
            onClick={() => setScopeFilter('front_desk')}
            className={cn(
              'px-3 py-1 rounded-md transition-colors',
              scopeFilter === 'front_desk' ? 'bg-background shadow-sm font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Front Desk Follow-ups
          </button>
          <button
            onClick={() => setScopeFilter('counselor')}
            className={cn(
              'px-3 py-1 rounded-md transition-colors',
              scopeFilter === 'counselor' ? 'bg-background shadow-sm font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Counselor Follow-ups
          </button>
        </div>
      )}

      {/* Filters and View Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FollowUpFiltersBar filters={filters} onChange={setFilters} />
        <div className="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-secondary/50 p-1 self-start sm:self-auto shadow-soft">
          <button
            onClick={() => setView('calendar')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
              view === 'calendar' ? 'bg-background shadow-soft text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Calendar className="size-3.5" /> Calendar
          </button>
          <button
            onClick={() => setView('timeline')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
              view === 'timeline' ? 'bg-background shadow-soft text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Clock className="size-3.5" /> Timeline
          </button>
          <button
            onClick={() => setView('list')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
              view === 'list' ? 'bg-background shadow-soft text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Table2 className="size-3.5" /> List
          </button>
        </div>
      </div>

      {/* Main Dynamic View Panels */}
      <div className="bg-card border border-border/80 rounded-xl p-4 shadow-soft">
        {view === 'calendar' && (
          <CalendarView followUps={filtered} onSelectFollowUp={handleOpenDetail} />
        )}
        {view === 'timeline' && (
          <TimelineView followUps={filtered} onSelectFollowUp={handleOpenDetail} />
        )}
        {view === 'list' && (
          <DataTable
            columns={columns}
            data={filtered}
            pageSize={10}
            onRowClick={handleOpenDetail}
          />
        )}
      </div>

      {/* Detail Dialog */}
      <FollowUpDetailDialog
        followup={selectedFollowUp}
        open={detailOpen}
        onOpenChange={setDetailOpen}
      />
    </div>
  )
}
