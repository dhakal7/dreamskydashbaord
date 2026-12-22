import { useMemo, useState } from 'react'
import dayjs from 'dayjs'
import {
  Calculator,
  Edit2,
  Loader2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/page-header'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { EmptyState } from '@/components/shared/empty-state'
import {
  useDeleteQuotation,
  useLockQuotation,
  useQuotations,
  useUnlockQuotation,
} from '@/hooks/use-quotations'
import { useAuthStore } from '@/store/auth-store'
import { hasPermission } from '@/lib/rbac'
import { formatCountryTuition } from '@/lib/country-currency'
import { getCountryFlag } from '@/lib/country-flags'
import { cn } from '@/lib/utils'
import { QuotationBuilderDialog } from './quotation-builder-dialog'
import { openQuotationPrintWindow } from './quotation-print'
import type { ApiQuotation } from '@/api/quotation-api'

const STATUS_BADGE: Record<string, { label: string; variant: 'slate' | 'info' | 'warning' | 'success' }> = {
  DRAFT: { label: 'Draft', variant: 'slate' },
  SHARED: { label: 'Shared', variant: 'info' },
  LOCKED: { label: 'Locked', variant: 'warning' },
  ACCEPTED: { label: 'Accepted', variant: 'success' },
  ARCHIVED: { label: 'Archived', variant: 'slate' },
}

export default function QuotationsPage() {
  const role = useAuthStore((s) => s.currentUser.role)
  const canManage = hasPermission(role, 'quotations.manage')

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [builderOpen, setBuilderOpen] = useState(false)
  const [editingQuotation, setEditingQuotation] = useState<ApiQuotation | null>(null)
  const [exportPromptQuote, setExportPromptQuote] = useState<ApiQuotation | null>(null)

  const { data, isLoading, isError } = useQuotations({
    search: search.trim() || undefined,
    status: statusFilter !== 'all' ? statusFilter : undefined,
  })

  const lockMutation = useLockQuotation()
  const unlockMutation = useUnlockQuotation()
  const deleteMutation = useDeleteQuotation()

  const quotations = data?.quotations ?? []

  const counts = useMemo(() => {
    const all = quotations.length
    const live = quotations.filter((q) => !q.isLocked).length
    const locked = quotations.filter((q) => q.isLocked).length
    const accepted = quotations.filter((q) => q.status === 'ACCEPTED').length
    return { all, live, locked, accepted }
  }, [quotations])

  const handlePrintClick = (q: ApiQuotation) => {
    if (q.isLocked || !canManage) {
      const ok = openQuotationPrintWindow(q)
      if (!ok) toast.error('Pop-up blocked — please allow pop-ups to print/save PDF.')
      return
    }
    // Prompt user to lock snapshot before exporting PDF
    setExportPromptQuote(q)
  }

  const handleLockAndPrint = async () => {
    if (!exportPromptQuote) return
    const locked = await lockMutation.mutateAsync(exportPromptQuote.id)
    setExportPromptQuote(null)
    const ok = openQuotationPrintWindow(locked)
    if (!ok) toast.error('Pop-up blocked — please allow pop-ups to print/save PDF.')
  }

  const handlePrintWithoutLocking = () => {
    if (!exportPromptQuote) return
    const q = exportPromptQuote
    setExportPromptQuote(null)
    const ok = openQuotationPrintWindow(q)
    if (!ok) toast.error('Pop-up blocked — please allow pop-ups to print/save PDF.')
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Course Quotations"
        description="Dynamic multi-currency cost estimates live-linked to Courses & Applications. Compare up to 4 courses side-by-side and export parent-ready PDFs."
        actions={
          canManage ? (
            <Button
              size="sm"
              onClick={() => {
                setEditingQuotation(null)
                setBuilderOpen(true)
              }}
            >
              <Plus className="mr-1 size-4" /> New Quotation
            </Button>
          ) : undefined
        }
      />

      {/* Clickable Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        {[
          { key: 'all', label: 'Total Quotations', value: counts.all },
          { key: 'DRAFT', label: 'Live Synced', value: counts.live },
          { key: 'LOCKED', label: 'Locked Snapshots', value: counts.locked },
          { key: 'ACCEPTED', label: 'Accepted', value: counts.accepted },
        ].map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setStatusFilter(card.key)}
            className={cn(
              'rounded-xl border border-border bg-card p-4 text-left transition hover:border-primary/50 hover:shadow-md cursor-pointer',
              statusFilter === card.key && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
            )}
          >
            <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
            <p className="mt-1 text-2xl font-bold font-tabular">{card.value}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            placeholder="Search quote #, student, title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="DRAFT">Draft</SelectItem>
            <SelectItem value="SHARED">Shared</SelectItem>
            <SelectItem value="LOCKED">Locked</SelectItem>
            <SelectItem value="ACCEPTED">Accepted</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Quotation List */}
      {isLoading ? (
        <Card className="flex items-center justify-center py-14 text-sm text-muted-foreground gap-2">
          <Loader2 className="size-4 animate-spin" /> Loading quotations...
        </Card>
      ) : isError ? (
        <Card className="py-12 text-center text-sm text-destructive">Failed to load quotations.</Card>
      ) : quotations.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={Calculator}
            title="No quotations yet"
            description="Create a side-by-side multi-currency course cost comparison to share with students and parents."
            className="py-10"
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {quotations.map((q) => {
            const st = STATUS_BADGE[q.status] ?? STATUS_BADGE.DRAFT
            return (
              <Card key={q.id} className="p-4 space-y-3 border-border/80 hover:border-primary/40 transition">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded">
                        {q.quoteNumber}
                      </span>
                      <h3 className="text-sm font-bold text-foreground truncate">{q.title}</h3>
                      <Badge variant={st.variant} className="text-[10px]">{st.label}</Badge>
                      <Badge variant={q.isLocked ? 'warning' : 'success'} className="text-[10px] gap-1">
                        {q.isLocked ? <Lock className="size-2.5" /> : <RefreshCw className="size-2.5" />}
                        {q.isLocked ? 'Locked Snapshot' : 'Live Fee Sync'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Student: <strong className="text-foreground">{q.studentName}</strong>
                      {q.intake ? ` · Intake: ${q.intake}` : ''}
                      {' · '}Updated {dayjs(q.updatedAt).format('MMM D, YYYY')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1.5"
                      onClick={() => handlePrintClick(q)}
                    >
                      <Printer className="size-3.5" /> Print / PDF
                    </Button>
                    {canManage && !q.isLocked && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs gap-1"
                        onClick={() => {
                          setEditingQuotation(q)
                          setBuilderOpen(true)
                        }}
                      >
                        <Edit2 className="size-3.5" /> Edit
                      </Button>
                    )}
                    {canManage && (
                      q.isLocked ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs gap-1 text-amber-700 hover:bg-amber-50"
                          disabled={unlockMutation.isPending}
                          onClick={() => unlockMutation.mutate(q.id)}
                          title="Unlock to edit and re-sync live course tuition fees"
                        >
                          <Unlock className="size-3.5" /> Unlock
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs gap-1"
                          disabled={lockMutation.isPending}
                          onClick={() => lockMutation.mutate(q.id)}
                          title="Lock current tuition fees as an immutable snapshot"
                        >
                          <Lock className="size-3.5" /> Lock
                        </Button>
                      )
                    )}
                    {canManage && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs text-rose-600 hover:bg-rose-50"
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          if (window.confirm(`Delete quotation ${q.quoteNumber}?`)) {
                            deleteMutation.mutate(q.id)
                          }
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Mini Side-by-Side Course Summary Grid */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {q.items.map((item) => {
                    const flag = getCountryFlag({ code: item.countryCode, name: item.countryName })
                    return (
                      <div key={item.id} className="rounded-lg border border-border/70 bg-muted/25 p-2.5 text-xs">
                        <p className="font-semibold text-foreground truncate">
                          {flag} {item.universityName}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">{item.courseName}</p>
                        <div className="mt-1.5 flex items-baseline justify-between gap-2">
                          <span className="font-bold font-tabular text-primary">
                            {formatCountryTuition(item.totalEstimatedCost, { currency: item.currency })}
                          </span>
                          {item.estNprEquivalent !== null && (
                            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 font-tabular">
                              ≈ NPR {new Intl.NumberFormat('en-US').format(item.estNprEquivalent)}
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* Builder Modal */}
      <QuotationBuilderDialog
        open={builderOpen}
        onOpenChange={setBuilderOpen}
        editingQuotation={editingQuotation}
      />

      {/* Lock Snapshot Prompt on PDF Export */}
      <Dialog open={Boolean(exportPromptQuote)} onOpenChange={(o) => !o && setExportPromptQuote(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="size-4 text-primary" />
              Lock Quotation Snapshot Before Export?
            </DialogTitle>
            <DialogDescription>
              Lock this quotation snapshot so future course fee changes don&apos;t alter this quote? You can unlock it later at any time if you need to re-sync live fees.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={handlePrintWithoutLocking}>
              Print Without Locking
            </Button>
            <Button type="button" disabled={lockMutation.isPending} onClick={handleLockAndPrint}>
              {lockMutation.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Lock &amp; Print PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
