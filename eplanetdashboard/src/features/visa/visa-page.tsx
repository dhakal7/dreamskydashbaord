import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PlaneTakeoff, CheckCircle2, Clock, XCircle, FileStack, Plus, Trash2, Award, AlertTriangle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { PersonAvatar } from '@/components/ui/avatar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { useVisaStore } from './store'
import { useStudentsStore } from '@/features/students/store'
import { useAuthStore } from '@/store/auth-store'
import { visibleVisaCases } from '@/lib/data-visibility'
import { VisaStatusBadge } from '@/components/shared/status-badges'
import { EmptyState } from '@/components/shared/empty-state'
import { toast } from 'sonner'
import { getCountryFlag } from '@/lib/country-flags'
import { useCountryOptions } from '@/hooks/use-universities'
import type { VisaCase, VisaStatus } from '@/types'
import { useVisaCases, useDeleteVisaCase } from '@/hooks/use-visa'
import { hasPermission } from '@/lib/rbac'
import { VisaFormDialog } from './components/visa-form-dialog'
import { resolveVisaCountryLabel } from './lib/visa-checklist'



import { isMockMode } from '@/lib/api-client'

const BACKEND_VISA_STATUS_MAP: Record<string, VisaStatus> = {
  NOT_APPLIED: 'not_started',
  PREPARING: 'in_progress',
  SUBMITTED: 'submitted',
  APPROVED: 'approved',
  REFUSED: 'rejected',
  RESUBMITTING: 'in_progress',
}

function resolveVisaStatus(status?: string): VisaStatus {
  if (!status) return 'not_started'
  return BACKEND_VISA_STATUS_MAP[status.toUpperCase()] ?? (status.toLowerCase() as VisaStatus)
}

/**
 * Approved visa cases move to the Visa Granted section and must be removed
 * from the Visa Processing queue.
 */
export function filterVisaProcessingCases<T extends { overallStatus: VisaStatus }>(cases: T[]): T[] {
  return cases.filter((vc) => vc.overallStatus !== 'approved')
}

export default function VisaPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const mockVisaCases = useVisaStore((s) => s.visaCases)
  const removeVisaCase = useVisaStore((s) => s.removeVisaCase)
  const { data: apiVisaData } = useVisaCases()
  const { countries: configuredCountries } = useCountryOptions()
  const deleteVisaCaseMutation = useDeleteVisaCase()
  const students = useStudentsStore((s) => s.students)
  const currentUser = useAuthStore((s) => s.currentUser)

  const visaCases: VisaCase[] = !isMockMode()
    ? (apiVisaData?.visaCases ?? []).map((vc) => {
        const studentObj = vc.application?.student || vc.student
        const studentName = studentObj
          ? `${studentObj.firstName} ${studentObj.lastName}`.trim()
          : 'Student'
        const studentId = studentObj?.id || vc.studentId || ''
        const universityName = vc.application?.university?.name || 'University'
        const studentMatch = students.find((s) => s.id === studentId)
        const countryName = resolveVisaCountryLabel({
          country: vc.country,
          universityCountry: vc.application?.university?.country?.name,
          embassy: vc.embassy,
          studentPreferredCountries:
            (vc.application?.student?.academicBackground as any)?.preferredCountries ||
            studentMatch?.preferredCountries,
          studentNotes: vc.application?.student?.notes,
        })
        const status = resolveVisaStatus(vc.status)
        const computedProgress =
          typeof vc.progress === 'number'
            ? vc.progress
            : status === 'approved'
              ? 100
              : 0

        return {
          id: vc.id,
          studentId,
          studentName,
          countryName,
          universityName,
          checklist: [],
          checklistEntries: Array.isArray(vc.checklist) ? vc.checklist : undefined,
          overallStatus: status,
          rawStatus: vc.status,
          progress: computedProgress,
          submissionDate: vc.submittedAt ?? undefined,
          decisionDate: vc.decisionAt ?? vc.decisionDate ?? undefined,
          refusalReason: vc.refusalReason ?? null,
        }
      })
    : mockVisaCases

  const rawStatus = searchParams.get('status')
  const initialStatus: VisaStatus | 'all' | 'active' =
    rawStatus === 'active' ||
    rawStatus === 'not_started' ||
    rawStatus === 'in_progress' ||
    rawStatus === 'submitted' ||
    rawStatus === 'approved' ||
    rawStatus === 'rejected'
      ? rawStatus
      : 'all'

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<VisaStatus | 'all' | 'active'>(initialStatus)
  const [countryFilter, setCountryFilter] = useState('all')
  const canManage = hasPermission(currentUser.role, 'visa.manage')
  const [formOpen, setFormOpen] = useState(false)

  const allVisible = isMockMode()
    ? visibleVisaCases(currentUser, visaCases, students)
    : visaCases

  // Approved cases live in Visa Granted / Success — exclude them from Visa Processing cards & lists
  const visible = useMemo(() => filterVisaProcessingCases(allVisible), [allVisible])

  const configuredCountryNames = useMemo(
    () => configuredCountries.map((c) => c.name),
    [configuredCountries]
  )

  const countryFlagByName = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of configuredCountries) {
      map.set(c.name, c.flag)
    }
    return map
  }, [configuredCountries])

  const flagFor = (name: string) => countryFlagByName.get(name) ?? getCountryFlag(name)

  const uniqueCountries = useMemo(() => {
    const countrySet = new Set<string>([...configuredCountryNames, ...visible.map((vc) => vc.countryName)])
    return Array.from(countrySet).filter(Boolean).sort()
  }, [visible, configuredCountryNames])

  const countryCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const name of configuredCountryNames) counts.set(name, 0)
    for (const vc of visible) {
      if (!vc.countryName) continue
      counts.set(vc.countryName, (counts.get(vc.countryName) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [visible, configuredCountryNames])

  const scopedBeforeStatus = useMemo(() => {
    const q = search.trim().toLowerCase()
    return visible.filter((vc) => {
      if (q && !`${vc.studentName} ${vc.countryName} ${vc.universityName} ${vc.id}`.toLowerCase().includes(q)) {
        return false
      }
      if (countryFilter !== 'all' && vc.countryName !== countryFilter) return false
      return true
    })
  }, [visible, search, countryFilter])

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return scopedBeforeStatus
    if (statusFilter === 'active') {
      return scopedBeforeStatus.filter(
        (vc) => vc.overallStatus !== 'approved' && vc.overallStatus !== 'rejected'
      )
    }
    return scopedBeforeStatus.filter((vc) => vc.overallStatus === statusFilter)
  }, [scopedBeforeStatus, statusFilter])

  const totalCount = scopedBeforeStatus.length
  const inProgressCount = scopedBeforeStatus.filter((vc) => vc.overallStatus === 'in_progress').length
  const approvedCount = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allVisible.filter((vc) => {
      if (vc.overallStatus !== 'approved') return false
      if (q && !`${vc.studentName} ${vc.countryName} ${vc.universityName} ${vc.id}`.toLowerCase().includes(q)) {
        return false
      }
      if (countryFilter !== 'all' && vc.countryName !== countryFilter) return false
      return true
    }).length
  }, [allVisible, search, countryFilter])
  const rejectedCount = scopedBeforeStatus.filter((vc) => vc.overallStatus === 'rejected').length

  return (
    <div className="space-y-5">
      <PageHeader
        title="Visa Processing"
        description="Track visa applications from medical exams through embassy decision."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link to="/visa-granted">
                <Award className="mr-1.5 size-4 text-emerald-600" /> Visa Granted &amp; Success
              </Link>
            </Button>
            {canManage && (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                <Plus className="mr-1 size-4" /> Start Visa Process
              </Button>
            )}
          </div>
        }
      />

      {/* KPI Stats */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={cn(
            'rounded-xl border border-border/70 bg-card p-4 flex items-center justify-between shadow-sm text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            statusFilter === 'all' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Total Cases</p>
            <p className="mt-1 text-2xl font-bold font-tabular">{totalCount}</p>
          </div>
          <div className="size-10 rounded-lg bg-brand-50 dark:bg-brand-950/20 text-brand-600 dark:text-brand-400 flex items-center justify-center">
            <FileStack className="size-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((prev) => (prev === 'in_progress' ? 'all' : 'in_progress'))}
          className={cn(
            'rounded-xl border border-border/70 bg-card p-4 flex items-center justify-between shadow-sm text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            statusFilter === 'in_progress' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">In Progress</p>
            <p className="mt-1 text-2xl font-bold font-tabular">{inProgressCount}</p>
          </div>
          <div className="size-10 rounded-lg bg-blue-50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Clock className="size-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/visa-granted')}
          className={cn(
            'rounded-xl border border-border/70 bg-card p-4 flex items-center justify-between shadow-sm text-left transition-all hover:border-emerald-400 hover:shadow-md cursor-pointer'
          )}
          title="View approved students in Visa Granted / Success"
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Approved</p>
            <p className="mt-1 text-2xl font-bold font-tabular">{approvedCount}</p>
          </div>
          <div className="size-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="size-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((prev) => (prev === 'rejected' ? 'all' : 'rejected'))}
          className={cn(
            'rounded-xl border border-border/70 bg-card p-4 flex items-center justify-between shadow-sm text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            statusFilter === 'rejected' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Rejected</p>
            <p className="mt-1 text-2xl font-bold font-tabular">{rejectedCount}</p>
          </div>
          <div className="size-10 rounded-lg bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 flex items-center justify-center">
            <XCircle className="size-5" />
          </div>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          placeholder="Search cases..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-[240px] h-9"
        />
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as VisaStatus | 'all' | 'active')}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="active">Active (Non-Terminal)</SelectItem>
            <SelectItem value="not_started">Not Started</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="submitted">Submitted</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
        <Select value={countryFilter} onValueChange={setCountryFilter}>
          <SelectTrigger className="w-[160px] h-9">
            <SelectValue placeholder="Country" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Countries</SelectItem>
            {uniqueCountries.map((c) => (
              <SelectItem key={c} value={c}>{flagFor(c)} {c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Country-wise segregation chips */}
      {countryCounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCountryFilter('all')}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
              countryFilter === 'all'
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40'
            )}
          >
            All Countries ({visible.length})
          </button>
          {countryCounts.map(([countryName, count]) => (
            <button
              key={countryName}
              type="button"
              onClick={() => setCountryFilter((prev) => (prev === countryName ? 'all' : countryName))}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1',
                countryFilter === countryName
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40'
              )}
            >
              <span>{flagFor(countryName)}</span>
              <span>{countryName}</span>
              <span className="font-tabular opacity-80">({count})</span>
            </button>
          ))}
        </div>
      )}

      {/* Dedicated Rejected summary banner when viewing Rejected cases */}
      {statusFilter === 'rejected' && rejectedCount > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Rejected Visa Cases ({rejectedCount})</p>
            <p className="mt-0.5 opacity-90">
              Showing all refused/rejected visa cases along with their recorded rejection reasons. Open any card to review details or start a resubmission.
            </p>
          </div>
        </div>
      )}

      {/* Visa Case Cards */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={PlaneTakeoff}
          title="No visa cases found"
          description="No visa cases match your current filters or scope."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((vc) => {
            const studentData = students.find((s) => s.id === vc.studentId)
            return (
              <Card
                key={vc.id}
                className="p-4 border-border/70 shadow-sm hover:shadow-elevated transition-shadow cursor-pointer"
                onClick={() => navigate(`/visa/${vc.id}`)}
              >
                <div className="flex items-start gap-3">
                  <PersonAvatar
                    name={vc.studentName}
                    color={studentData?.photoColor}
                    className="size-10 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm truncate">{vc.studentName}</p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <VisaStatusBadge status={vc.overallStatus} className="text-[10px] py-0" />
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-6 text-muted-foreground hover:text-red-600 hover:bg-red-50"
                            disabled={deleteVisaCaseMutation.isPending}
                            onClick={async (e) => {
                              e.stopPropagation()
                              if (window.confirm(`Are you sure you want to delete visa case for "${vc.studentName}"?`)) {
                                if (!isMockMode()) {
                                  try {
                                    await deleteVisaCaseMutation.mutateAsync(vc.id)
                                  } catch {
                                    // Error handled by mutation onError toast
                                  }
                                } else {
                                  removeVisaCase(vc.id)
                                  toast.success('Visa case deleted')
                                }
                              }
                            }}
                            title="Delete visa case"
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <span>{flagFor(vc.countryName)}</span>
                        <span>{vc.countryName}</span>
                      </span>
                      <span className="truncate">{vc.universityName}</span>
                    </div>
                    {vc.overallStatus === 'not_started' ? (
                      <div className="mt-2.5">
                        <Badge variant="slate" className="text-[10px] font-medium">
                          Not Started — Click to begin processing
                        </Badge>
                      </div>
                    ) : vc.overallStatus === 'rejected' ? (
                      <div className="mt-2.5 rounded-lg border border-red-200 bg-red-50/80 px-2.5 py-2 text-[11px] text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                        <span className="font-semibold">Rejection Reason: </span>
                        <span>{vc.refusalReason || 'No reason recorded'}</span>
                      </div>
                    ) : (
                      <div className="mt-2.5 space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-muted-foreground font-medium">Checklist Progress</span>
                          <span className="font-tabular font-semibold text-foreground">{vc.progress}%</span>
                        </div>
                        <Progress value={vc.progress} className="h-1.5" />
                      </div>
                    )}
                    {vc.submissionDate && (
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        Submitted: <span className="font-medium text-foreground">{new Date(vc.submissionDate).toLocaleDateString()}</span>
                      </p>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <VisaFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  )
}
