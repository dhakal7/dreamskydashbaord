import { useMemo, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import dayjs from 'dayjs'
import {
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  LayoutGrid,
  Pencil,
  Phone,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { PersonAvatar } from '@/components/ui/avatar'
import { DataTable } from '@/components/shared/data-table'
import { LeadStageBadge, leadStageMeta, leadStageOrder } from '@/components/shared/status-badges'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/auth-store'
import { visibleLeads } from '@/lib/data-visibility'
import { hasPermission } from '@/lib/rbac'
import { isMockMode } from '@/lib/api-client'
import { resolveLeadCategory } from '@/lib/lead-category'
import { useStudents } from '@/hooks/use-students'
import { adaptStudentToLead, useDeleteLiveLead, useLiveLeads, useMoveLiveLead } from '@/hooks/use-leads-live'
import { useLeadsStore } from './store'
import { LeadsPipeline } from './components/leads-pipeline'
import { LeadsTrashView } from './components/leads-trash-view'
import { TestPrepLeadDialog } from './components/test-prep-lead-dialog'
import { EnrollTestPrepDialog } from './components/enroll-test-prep-dialog'
import { TrashLeadDialog } from './components/trash-lead-dialog'
import type { Lead, LeadStage } from '@/types'

type ViewMode = 'table' | 'pipeline' | 'trash'
type EnrollmentFilter = 'all' | 'enrolled' | 'pending'

const sources = ['walk_in', 'website', 'facebook', 'instagram', 'whatsapp', 'google_ads', 'education_fair', 'referral_agent']

export function TestPrepLeadsPage({ category }: { category: 'IELTS' | 'PTE' }) {
  const currentUser = useAuthStore((s) => s.currentUser)
  const mockLeads = useLeadsStore((s) => s.leads)
  const moveMockLead = useLeadsStore((s) => s.moveLead)
  const removeMockLead = useLeadsStore((s) => s.removeLead)

  const [view, setView] = useState<ViewMode>('table')
  const [search, setSearch] = useState('')
  const [stageFilter, setStageFilter] = useState('all')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [enrollmentFilter, setEnrollmentFilter] = useState<EnrollmentFilter>('all')
  const [recentOnly, setRecentOnly] = useState(false)

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingLead, setEditingLead] = useState<Lead | null>(null)
  const [enrollingLead, setEnrollingLead] = useState<Lead | null>(null)
  const [trashingLead, setTrashingLead] = useState<Lead | null>(null)

  const {
    leads: liveLeads,
    isError: isLiveError,
    error: liveError,
    refetch: refetchLiveLeads,
  } = useLiveLeads()

  const counselorId = currentUser.role === 'counselor' ? (currentUser.linkedId || undefined) : undefined
  const { data: classOnlyData, refetch: refetchClassOnly } = useStudents(
    {
      isClassOnly: true,
      leadCategory: category,
      counselorId,
      limit: 500,
    },
    { enabled: !isMockMode() }
  )

  const moveLiveLead = useMoveLiveLead()
  const deleteLiveLead = useDeleteLiveLead()

  const canManageLeads = hasPermission(currentUser.role, 'leads.manage')
  const canChangeStage = hasPermission(currentUser.role, 'leads.change-stage')
  const canEnrollClasses = hasPermission(currentUser.role, 'classes.manage')
  const canAccessTrash = ['super_admin', 'branch_admin', 'front_desk', 'counselor'].includes(currentUser.role)

  const categoryLeads = useMemo(() => {
    if (isMockMode()) {
      return mockLeads.filter((l) => resolveLeadCategory(l) === category)
    }

    const map = new Map<string, Lead>()
    for (const lead of liveLeads) {
      if (resolveLeadCategory(lead) === category) {
        map.set(lead.id, lead)
      }
    }
    for (const student of classOnlyData?.students ?? []) {
      const adapted = adaptStudentToLead(student as any)
      if (resolveLeadCategory(adapted) === category) {
        map.set(adapted.id, adapted)
      }
    }
    return Array.from(map.values())
  }, [mockLeads, liveLeads, classOnlyData, category])

  const scopedCategoryLeads = useMemo(() => {
    return visibleLeads(currentUser, categoryLeads, { verifiedBranchScopedApi: !isMockMode() })
  }, [currentUser, categoryLeads])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const thirtyDaysAgo = dayjs().subtract(30, 'day')
    return scopedCategoryLeads.filter((l) => {
      if (q && !`${l.name} ${l.email} ${l.phone} ${l.preferredTiming || ''}`.toLowerCase().includes(q)) return false
      if (stageFilter !== 'all' && l.stage !== stageFilter) return false
      if (sourceFilter !== 'all' && l.source !== sourceFilter) return false
      if (recentOnly && !dayjs(l.createdAt || l.lastContact).isAfter(thirtyDaysAgo)) return false
      const isEnrolled = (l.enrollments?.length ?? 0) > 0
      if (enrollmentFilter === 'enrolled' && !isEnrolled) return false
      if (enrollmentFilter === 'pending' && isEnrolled) return false
      return true
    })
  }, [scopedCategoryLeads, search, stageFilter, sourceFilter, enrollmentFilter, recentOnly])

  const recentCount = useMemo(() => {
    const thirtyDaysAgo = dayjs().subtract(30, 'day')
    return scopedCategoryLeads.filter((l) => dayjs(l.createdAt || l.lastContact).isAfter(thirtyDaysAgo)).length
  }, [scopedCategoryLeads])

  const enrolledCount = useMemo(() => {
    return scopedCategoryLeads.filter((l) => (l.enrollments?.length ?? 0) > 0).length
  }, [scopedCategoryLeads])

  const pendingEnrollmentCount = scopedCategoryLeads.length - enrolledCount

  const handleMove = (id: string, stage: LeadStage) => {
    if (isMockMode()) {
      moveMockLead(id, stage)
    } else {
      moveLiveLead.mutate({ id, stage })
    }
  }

  async function handleConfirmTrash(reason: string) {
    if (!trashingLead) return
    if (isMockMode()) {
      removeMockLead(trashingLead.id)
      toast.success(`Lead "${trashingLead.name}" moved to Trash.`)
    } else {
      useLeadsStore.getState().clearStageOverride(trashingLead.id)
      await deleteLiveLead.mutateAsync({ id: trashingLead.id, reason })
      toast.success(`Lead "${trashingLead.name}" moved to Trash.`)
    }
  }

  const columns = useMemo<ColumnDef<Lead, any>[]>(() => [
    {
      accessorKey: 'name',
      header: 'Lead',
      cell: ({ row }) => {
        const l = row.original
        const hasRealEmail = l.email && l.email.includes('@') && !l.email.includes('@walkin.dreamsky') && !l.email.includes('@no-email')
        return (
          <div className="flex items-center gap-2.5">
            <PersonAvatar name={l.name} color={l.photoColor} className="size-8" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium">{l.name}</p>
              {hasRealEmail ? (
                <p className="truncate text-xs text-muted-foreground">{l.email}</p>
              ) : (
                <p className="truncate text-[11px] text-muted-foreground">No email</p>
              )}
            </div>
          </div>
        )
      },
    },
    {
      accessorKey: 'phone',
      header: 'Phone',
      cell: ({ row }) => (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Phone className="size-3" /> {row.original.phone || '—'}
        </span>
      ),
    },
    {
      id: 'timing',
      header: 'Timing / Country',
      cell: ({ row }) => (
        <div className="text-xs">
          {row.original.preferredTiming ? (
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Clock className="size-3 text-muted-foreground" /> {row.original.preferredTiming}
            </span>
          ) : (
            <span className="text-muted-foreground">Flexible timing</span>
          )}
          {row.original.interestedCountry && (
            <p className="text-[11px] text-muted-foreground mt-0.5">{row.original.interestedCountry}</p>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'stage',
      header: 'Stage',
      cell: ({ row }) => <LeadStageBadge stage={row.original.stage} />,
    },
    {
      id: 'enrollment',
      header: `${category} Class`,
      cell: ({ row }) => {
        const enrollments = row.original.enrollments ?? []
        if (enrollments.length === 0) {
          return (
            <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800">
              Not Enrolled
            </Badge>
          )
        }
        return (
          <div className="flex flex-wrap gap-1">
            {enrollments.map((enr) => (
              <Badge
                key={enr.id}
                variant="outline"
                className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800"
              >
                <CheckCircle2 className="mr-1 size-2.5" />
                {enr.class?.name || `${category} Batch`}
              </Badge>
            ))}
          </div>
        )
      },
    },
    {
      accessorKey: 'source',
      header: 'Source',
      cell: ({ row }) => (
        <Badge variant="slate" className="capitalize text-[10px]">
          {row.original.source.replace('_', ' ')}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({ row }) => {
        const lead = row.original
        return (
          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            {canEnrollClasses && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px] gap-1"
                onClick={() => setEnrollingLead(lead)}
              >
                <GraduationCap className="size-3" />
                Enroll
              </Button>
            )}
            {canManageLeads && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 w-7 p-0"
                  title="Edit Lead"
                  onClick={() => setEditingLead(lead)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                  title="Move to Trash"
                  onClick={() => setTrashingLead(lead)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </>
            )}
          </div>
        )
      },
    },
  ], [category, canEnrollClasses, canManageLeads])

  const isFiltered = search !== '' || stageFilter !== 'all' || sourceFilter !== 'all' || enrollmentFilter !== 'all' || recentOnly
  const showLiveErrorState = !isMockMode() && isLiveError

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${category} Leads`}
        description={`Track, manage, and enroll ${category} class enquiries independently from consultancy leads.`}
        actions={
          canManageLeads ? (
            <Button size="sm" onClick={() => setIsFormOpen(true)}>
              <Plus /> Add {category} Lead
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setRecentOnly(false)
            setEnrollmentFilter('all')
            if (view === 'trash') setView('table')
          }}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            !recentOnly && enrollmentFilter === 'all' && view !== 'trash' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">Total {category} Leads</p>
          <p className="mt-1 text-xl font-semibold font-tabular">{showLiveErrorState ? '—' : scopedCategoryLeads.length}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            if (view === 'trash') setView('table')
            setRecentOnly((prev) => !prev)
          }}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            recentOnly && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">New (Last 30 Days)</p>
          <p className="mt-1 text-xl font-semibold font-tabular text-brand-600 dark:text-brand-400">{showLiveErrorState ? '—' : recentCount}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            if (view === 'trash') setView('table')
            setEnrollmentFilter((prev) => (prev === 'enrolled' ? 'all' : 'enrolled'))
          }}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            enrollmentFilter === 'enrolled' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">Enrolled in {category}</p>
          <p className="mt-1 text-xl font-semibold font-tabular text-emerald-600 dark:text-emerald-400">{showLiveErrorState ? '—' : enrolledCount}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            if (view === 'trash') setView('table')
            setEnrollmentFilter((prev) => (prev === 'pending' ? 'all' : 'pending'))
          }}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            enrollmentFilter === 'pending' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">Pending Enrollment</p>
          <p className="mt-1 text-xl font-semibold font-tabular text-amber-600 dark:text-amber-400">{showLiveErrorState ? '—' : pendingEnrollmentCount}</p>
        </button>
      </div>

      {showLiveErrorState && view !== 'trash' && (
        <Card className="p-4 border-destructive/40 bg-destructive/5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-destructive">Failed to load {category} leads</p>
            <p className="text-xs text-muted-foreground">
              {(liveError as Error)?.message || `Unable to fetch ${category} leads from the server.`}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void refetchLiveLeads()
              void refetchClassOnly()
            }}
          >
            Retry
          </Button>
        </Card>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {view !== 'trash' ? (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              icon={<Search />}
              placeholder={`Search ${category} leads...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:w-52"
            />
            <Select value={enrollmentFilter} onValueChange={(v) => setEnrollmentFilter(v as EnrollmentFilter)}>
              <SelectTrigger className="w-[165px]">
                <SelectValue placeholder="Enrollment" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All enrollments</SelectItem>
                <SelectItem value="pending">Pending enrollment</SelectItem>
                <SelectItem value="enrolled">Enrolled in class</SelectItem>
              </SelectContent>
            </Select>
            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Stage" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All stages</SelectItem>
                {leadStageOrder.map((stage) => (
                  <SelectItem key={stage} value={stage}>
                    {leadStageMeta[stage]?.label ?? stage}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sourceFilter} onValueChange={setSourceFilter}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources</SelectItem>
                {sources.map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">
                    {s.replace('_', ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isFiltered && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch('')
                  setStageFilter('all')
                  setSourceFilter('all')
                  setEnrollmentFilter('all')
                  setRecentOnly(false)
                }}
              >
                <X /> Clear
              </Button>
            )}
          </div>
        ) : (
          <div className="text-xs text-muted-foreground italic">
            Trash view: showing soft-deleted {category} leads scoped to your branch authorization.
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-secondary/50 p-1">
          <button
            onClick={() => setView('table')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
              view === 'table' ? 'bg-background shadow-soft text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Table2 className="size-3.5" /> Table
          </button>
          <button
            onClick={() => setView('pipeline')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
              view === 'pipeline' ? 'bg-background shadow-soft text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <LayoutGrid className="size-3.5" /> Pipeline
          </button>
          {canAccessTrash && (
            <button
              onClick={() => setView('trash')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                view === 'trash' ? 'bg-background shadow-soft text-destructive font-semibold' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Trash2 className="size-3.5" /> Trash
            </button>
          )}
        </div>
      </div>

      {view === 'trash' ? (
        <LeadsTrashView categoryFilter={category} />
      ) : view === 'pipeline' ? (
        <LeadsPipeline leads={filtered} onMove={handleMove} canChangeStage={canChangeStage} />
      ) : filtered.length === 0 ? (
        <Card className="flex flex-col items-center justify-center py-14 text-center">
          <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <BookOpen className="size-5" />
          </div>
          <p className="mt-3 text-sm font-semibold">No {category} leads found</p>
          <p className="mt-1 text-xs text-muted-foreground max-w-sm">
            {isFiltered
              ? `No ${category} leads match your active filters.`
              : `Add your first ${category} enquiry to track and enroll students into ${category} batches.`}
          </p>
          {canManageLeads && !isFiltered && (
            <Button size="sm" className="mt-4" onClick={() => setIsFormOpen(true)}>
              <Plus className="size-3.5" /> Add {category} Lead
            </Button>
          )}
        </Card>
      ) : (
        <DataTable
          columns={columns}
          data={filtered}
          pageSize={10}
          onRowClick={(lead) => {
            if (canManageLeads) setEditingLead(lead)
          }}
        />
      )}

      <TestPrepLeadDialog
        open={isFormOpen || Boolean(editingLead)}
        onOpenChange={(open) => {
          if (!open) {
            setIsFormOpen(false)
            setEditingLead(null)
          } else {
            setIsFormOpen(true)
          }
        }}
        defaultCategory={category}
        leadToEdit={editingLead}
      />

      <EnrollTestPrepDialog
        open={Boolean(enrollingLead)}
        onOpenChange={(open) => {
          if (!open) setEnrollingLead(null)
        }}
        lead={enrollingLead}
        category={category}
      />

      {trashingLead && (
        <TrashLeadDialog
          open={Boolean(trashingLead)}
          onOpenChange={(open) => {
            if (!open) setTrashingLead(null)
          }}
          lead={trashingLead}
          onConfirm={handleConfirmTrash}
          isSubmitting={deleteLiveLead.isPending}
        />
      )}
    </div>
  )
}
