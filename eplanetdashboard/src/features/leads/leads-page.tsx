import { useMemo, useState } from 'react'
import dayjs from 'dayjs'
import { Link, useSearchParams } from 'react-router-dom'
import { BookOpen, LayoutGrid, Plus, Table2, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { DataTable } from '@/components/shared/data-table'
import { useLeadsStore } from './store'
import { getLeadColumns } from './components/lead-columns'
import { LeadsPipeline } from './components/leads-pipeline'
import { LeadFiltersBar, defaultLeadFilters, type LeadFilters } from './components/lead-filters'
import { LeadFormDialog } from './components/lead-form-dialog'
import { LeadsTrashView } from './components/leads-trash-view'
import { useAuthStore } from '@/store/auth-store'
import { visibleLeads } from '@/lib/data-visibility'
import { hasPermission } from '@/lib/rbac'
import { isMockMode } from '@/lib/api-client'
import { resolveLeadCategory } from '@/lib/lead-category'
import { useLiveLeads, useMoveLiveLead } from '@/hooks/use-leads-live'
import type { Lead, LeadStage } from '@/types'

type ViewMode = 'table' | 'pipeline' | 'trash'
type LeadQuickFilter = 'all' | 'recent30' | 'high_urgent' | 'won_month'

export function isLeadWonThisMonth(lead: Pick<Lead, 'stage' | 'lastContact' | 'createdAt'>, refDate = dayjs()): boolean {
  if (lead.stage !== 'completed') return false
  return dayjs(lead.lastContact || lead.createdAt).isSame(refDate, 'month')
}

export default function LeadsPage() {
  const [searchParams] = useSearchParams()
  const mockLeads = useLeadsStore((s) => s.leads)
  const moveMockLead = useLeadsStore((s) => s.moveLead)
  const currentUser = useAuthStore((s) => s.currentUser)

  const initialView: ViewMode = searchParams.get('view') === 'trash' ? 'trash' : 'pipeline'
  const initialStage = searchParams.get('stage') || 'all'
  const rawQuick = searchParams.get('quick')
  const initialQuick: LeadQuickFilter =
    rawQuick === 'recent30' || rawQuick === 'high_urgent' || rawQuick === 'won_month'
      ? rawQuick
      : 'all'

  const [view, setView] = useState<ViewMode>(initialView)
  const [quickFilter, setQuickFilter] = useState<LeadQuickFilter>(initialQuick)
  const [filters, setFilters] = useState<LeadFilters>({
    ...defaultLeadFilters,
    stage: initialStage,
  })
  const [isLeadDialogOpen, setIsLeadDialogOpen] = useState(false)
  const [editingLead, setEditingLead] = useState<Lead | null>(null)

  // Live mode: fetch LEAD/PROSPECT students from backend
  const {
    leads: liveLeads,
    totalCount: liveTotalCount,
    isError: isLiveError,
    error: liveError,
    refetch: refetchLiveLeads,
  } = useLiveLeads()
  const moveLiveLead = useMoveLiveLead()

  // Merge: use live data in real mode, mock data in mock mode
  const allLeads = isMockMode() ? mockLeads : liveLeads
  const leads = useMemo(
    () => allLeads.filter((l) => resolveLeadCategory(l) === 'CONSULTANCY'),
    [allLeads]
  )
  const ieltsCount = useMemo(
    () => allLeads.filter((l) => resolveLeadCategory(l) === 'IELTS').length,
    [allLeads]
  )
  const pteCount = useMemo(
    () => allLeads.filter((l) => resolveLeadCategory(l) === 'PTE').length,
    [allLeads]
  )

  const handleMove = (id: string, stage: LeadStage) => {
    if (isMockMode()) {
      moveMockLead(id, stage)
    } else {
      moveLiveLead.mutate({ id, stage })
    }
  }

  const scopedLeads = useMemo(() => {
    return visibleLeads(currentUser, leads, { verifiedBranchScopedApi: !isMockMode() })
  }, [currentUser, leads])

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    const thirtyDaysAgo = dayjs().subtract(30, 'day')
    return scopedLeads.filter((l) => {
      if (q && !`${l.name} ${l.email} ${l.phone}`.toLowerCase().includes(q)) return false
      if (filters.stage !== 'all' && l.stage !== filters.stage) return false
      if (filters.source !== 'all' && l.source !== filters.source) return false
      if (filters.priority !== 'all' && l.priority !== filters.priority) return false
      if (filters.counselorId !== 'all' && l.counselorId !== filters.counselorId) return false
      if (quickFilter === 'recent30' && !dayjs(l.createdAt || l.lastContact).isAfter(thirtyDaysAgo)) return false
      if (quickFilter === 'high_urgent' && l.priority !== 'urgent' && l.priority !== 'high') return false
      if (quickFilter === 'won_month' && !isLeadWonThisMonth(l)) return false
      return true
    })
  }, [scopedLeads, filters, quickFilter])

  const totalLeadsCount = isMockMode() ? scopedLeads.length : (liveTotalCount ? scopedLeads.length : 0)
  const recentLeadsCount = useMemo(() => {
    const thirtyDaysAgo = dayjs().subtract(30, 'day')
    return scopedLeads.filter((l) => dayjs(l.createdAt || l.lastContact).isAfter(thirtyDaysAgo)).length
  }, [scopedLeads])

  const hotLeads = useMemo(
    () => scopedLeads.filter((l) => l.priority === 'urgent' || l.priority === 'high').length,
    [scopedLeads]
  )
  const wonThisMonthCount = useMemo(
    () => scopedLeads.filter((l) => isLeadWonThisMonth(l)).length,
    [scopedLeads]
  )
  const toggleQuickFilter = (next: LeadQuickFilter) => {
    if (view === 'trash') setView('pipeline')
    setQuickFilter((prev) => (prev === next ? 'all' : next))
  }
  const canChangeStage = hasPermission(currentUser.role, 'leads.change-stage')
  const canManageLeads = hasPermission(currentUser.role, 'leads.manage')
  const canAccessTrash =
    currentUser.role === 'super_admin' ||
    currentUser.role === 'branch_admin' ||
    currentUser.role === 'front_desk' ||
    currentUser.role === 'counselor'
  const showLiveErrorState = !isMockMode() && isLiveError

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leads"
        description="Track and convert prospective study-abroad consultancy students through your pipeline."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {currentUser.role !== 'counselor' && (
              <Button variant="outline" size="sm" asChild>
                <Link to="/leads/ielts-pte">
                  <BookOpen className="size-3.5" /> IELTS / PTE Leads ({ieltsCount + pteCount})
                </Link>
              </Button>
            )}
            {canManageLeads && (
              <Button size="sm" onClick={() => setIsLeadDialogOpen(true)}>
                <Plus /> Add Lead
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setQuickFilter('all')
            setFilters(defaultLeadFilters)
            if (view === 'trash') setView('pipeline')
          }}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            quickFilter === 'all' && filters.stage === 'all' && filters.priority === 'all' && view !== 'trash' &&
              'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">Total Leads (All Time)</p>
          <p className="mt-1 text-xl font-semibold font-tabular">{showLiveErrorState ? '—' : totalLeadsCount}</p>
        </button>
        <button
          type="button"
          onClick={() => toggleQuickFilter('recent30')}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            quickFilter === 'recent30' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">New (Last 30 Days)</p>
          <p className="mt-1 text-xl font-semibold font-tabular text-brand-600 dark:text-brand-400">{showLiveErrorState ? '—' : recentLeadsCount}</p>
        </button>
        <button
          type="button"
          onClick={() => toggleQuickFilter('high_urgent')}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            quickFilter === 'high_urgent' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">High / Urgent</p>
          <p className="mt-1 text-xl font-semibold font-tabular">{showLiveErrorState ? '—' : hotLeads}</p>
        </button>
        <button
          type="button"
          onClick={() => toggleQuickFilter('won_month')}
          className={cn(
            'rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            quickFilter === 'won_month' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <p className="text-xs text-muted-foreground">Won This Month</p>
          <p className="mt-1 text-xl font-semibold font-tabular">{showLiveErrorState ? '—' : wonThisMonthCount}</p>
        </button>
      </div>

      {showLiveErrorState && view !== 'trash' && (
        <Card className="p-4 border-destructive/40 bg-destructive/5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-destructive">Failed to load leads</p>
            <p className="text-xs text-muted-foreground">
              {(liveError as Error)?.message || 'Unable to fetch leads from the server.'}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => refetchLiveLeads()}>
            Retry
          </Button>
        </Card>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {view !== 'trash' ? (
          <LeadFiltersBar filters={filters} onChange={setFilters} />
        ) : (
          <div className="text-xs text-muted-foreground italic">
            Trash view: showing soft-deleted leads scoped to your branch authorization.
          </div>
        )}
        <div className="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-secondary/50 p-1">
          <button
            onClick={() => setView('pipeline')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
              view === 'pipeline' ? 'bg-background shadow-soft text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <LayoutGrid className="size-3.5" /> Pipeline
          </button>
          <button
            onClick={() => setView('table')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
              view === 'table' ? 'bg-background shadow-soft text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Table2 className="size-3.5" /> Table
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
        <LeadsTrashView categoryFilter="CONSULTANCY" />
      ) : view === 'pipeline' ? (
        <LeadsPipeline leads={filtered} onMove={handleMove} canChangeStage={canChangeStage} />
      ) : (
        <DataTable
          columns={getLeadColumns((lead) => setEditingLead(lead))}
          data={filtered}
          enableRowSelection
          pageSize={10}
          onRowClick={(lead) => setEditingLead(lead)}
        />
      )}

      <LeadFormDialog
        open={isLeadDialogOpen || Boolean(editingLead)}
        onOpenChange={(open) => {
          if (!open) {
            setIsLeadDialogOpen(false)
            setEditingLead(null)
          } else {
            setIsLeadDialogOpen(true)
          }
        }}
        leadToEdit={editingLead}
      />
    </div>
  )
}
