import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  FileStack, Plus, GraduationCap, CheckCircle2, FileCheck, CalendarClock, Ban, XCircle,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/shared/data-table'
import { cn } from '@/lib/utils'
import { useApplicationsStore } from './store'
import { applicationColumns } from './components/application-columns'
import { ApplicationFiltersBar, defaultApplicationFilters, type ApplicationFilters } from './components/application-filters'
import { useAuthStore } from '@/store/auth-store'
import { useStudentsStore } from '@/features/students/store'
import { visibleApplications } from '@/lib/data-visibility'
import { hasPermission } from '@/lib/rbac'
import type { Application } from '@/types'
import { useApplications } from '@/hooks/use-applications'
import { ApplicationFormDialog } from './components/application-form-dialog'
import { isMockMode } from '@/lib/api-client'
import { resolveAppStage, resolveRejectionReason } from './lib/application-stage'

type ApplicationQuickFilter = 'all' | 'under_review' | 'offers' | 'accepted' | 'deferred' | 'withdrawn' | 'rejected'

export default function ApplicationsPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const mockApplications = useApplicationsStore((s) => s.applications)
  const { data: apiAppData } = useApplications()
  const students = useStudentsStore((s) => s.students)
  const currentUser = useAuthStore((s) => s.currentUser)
  const canManage = hasPermission(currentUser.role, 'applications.manage')
  const rawQuick = searchParams.get('quick')
  const initialQuick: ApplicationQuickFilter =
    rawQuick === 'under_review' ||
    rawQuick === 'offers' ||
    rawQuick === 'accepted' ||
    rawQuick === 'deferred' ||
    rawQuick === 'withdrawn' ||
    rawQuick === 'rejected'
      ? rawQuick
      : 'all'
  const [quickFilter, setQuickFilter] = useState<ApplicationQuickFilter>(initialQuick)
  const [filters, setFilters] = useState<ApplicationFilters>({
    ...defaultApplicationFilters,
    stage: searchParams.get('stage') || 'all',
  })
  const [formOpen, setFormOpen] = useState(false)

  const rawApiApps = !isMockMode() ? (apiAppData?.applications ?? []) : []

  const applications: Application[] = !isMockMode()
    ? rawApiApps.map((app) => ({
        id: app.id,
        applicationRef: app.id.length > 12 ? `APP-${app.id.slice(-6).toUpperCase()}` : app.id,
        studentId: app.studentId,
        studentName: app.student ? `${app.student.firstName} ${app.student.lastName}` : 'Unknown Student',
        universityId: app.universityId ?? '',
        universityName: app.university?.name ?? 'Unknown University',
        courseId: app.courseId ?? '',
        courseName: app.course?.name ?? 'Course',
        countryName: (app.university as any)?.country?.name || (app.university as any)?.countryName || 'Country Unspecified',
        stage: resolveAppStage(app.status, app.offers),
        counselorId: '',
        counselorName: 'Counselor',
        submittedDate: app.submittedAt ?? app.createdAt,
        intake: (app as any).intake || (app.intakeMonth && app.intakeYear ? `${app.intakeMonth} ${app.intakeYear}` : 'Upcoming'),
        deferredToIntake: app.deferredToIntake ?? null,
        rejectionReason: resolveRejectionReason(app),
        withdrawnReason: app.withdrawnReason ?? null,
        tuitionUsd:
          typeof app.tuitionFee === 'number'
            ? app.tuitionFee
            : typeof app.effectiveTuitionFee === 'number'
              ? app.effectiveTuitionFee
              : typeof (app.course as any)?.tuitionFee === 'number'
                ? (app.course as any).tuitionFee
                : 0,
        lastUpdate: app.updatedAt ?? app.createdAt,
      }))
    : mockApplications

  const scopedApplications = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    const baseList = isMockMode()
      ? visibleApplications(currentUser, applications, students)
      : applications

    return baseList.filter((app) => {
      if (q && !`${app.studentName} ${app.applicationRef} ${app.courseName} ${app.universityName} ${app.deferredToIntake || ''} ${app.rejectionReason || ''}`.toLowerCase().includes(q)) {
        return false
      }
      if (filters.country !== 'all' && app.countryName !== filters.country) return false
      if (filters.university !== 'all' && app.universityName !== filters.university) return false
      if (filters.counselor !== 'all' && app.counselorName !== filters.counselor) return false
      return true
    })
  }, [applications, currentUser, filters.search, filters.country, filters.university, filters.counselor, students])

  const filtered = useMemo(() => {
    return scopedApplications.filter((app) => {
      if (filters.stage !== 'all' && app.stage !== filters.stage) return false
      if (quickFilter === 'under_review' && app.stage !== 'university_review') return false
      if (quickFilter === 'offers' && app.stage !== 'conditional_offer' && app.stage !== 'unconditional_offer') return false
      if (quickFilter === 'accepted' && app.stage !== 'accepted') return false
      if (quickFilter === 'deferred' && app.stage !== 'deferred') return false
      if (quickFilter === 'withdrawn' && app.stage !== 'withdrawn') return false
      if (quickFilter === 'rejected' && app.stage !== 'rejected') return false
      return true
    })
  }, [scopedApplications, filters.stage, quickFilter])

  // Counts computed from unfiltered base list so clicking one card never zeros out siblings
  const totalCount = scopedApplications.length
  const pendingReviewCount = scopedApplications.filter((a) => a.stage === 'university_review').length
  const offerCount = scopedApplications.filter((a) => a.stage === 'conditional_offer' || a.stage === 'unconditional_offer').length
  const acceptedCount = scopedApplications.filter((a) => a.stage === 'accepted').length
  const deferredCount = scopedApplications.filter((a) => a.stage === 'deferred').length
  const withdrawnCount = scopedApplications.filter((a) => a.stage === 'withdrawn').length
  const rejectedCount = scopedApplications.filter((a) => a.stage === 'rejected').length

  const toggleQuick = (next: ApplicationQuickFilter) => {
    setFilters((prev) => ({ ...prev, stage: 'all' }))
    setQuickFilter((prev) => (prev === next ? 'all' : next))
  }

  const handleRowClick = (app: any) => {
    navigate(`/applications/${app.id}`)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Applications"
        description="Track applications from submission through review, offer, acceptance, deferral, withdrawal, or rejection."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="mr-1 size-4" /> Add Application
            </Button>
          ) : undefined
        }
      />

      {/* Primary KPI stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setQuickFilter('all')
            setFilters((prev) => ({ ...prev, stage: 'all' }))
          }}
          className={cn(
            'rounded-xl border border-border/70 bg-card p-3.5 flex items-center justify-between shadow-sm text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            quickFilter === 'all' && filters.stage === 'all' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Total Applications</p>
            <p className="mt-1 text-2xl font-bold font-tabular">{totalCount}</p>
          </div>
          <div className="size-9 rounded-lg bg-brand-50 dark:bg-brand-950/20 text-brand-600 dark:text-brand-400 flex items-center justify-center">
            <FileStack className="size-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleQuick('under_review')}
          className={cn(
            'rounded-xl border border-border/70 bg-card p-3.5 flex items-center justify-between shadow-sm text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            quickFilter === 'under_review' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Under Review</p>
            <p className="mt-1 text-2xl font-bold font-tabular">{pendingReviewCount}</p>
          </div>
          <div className="size-9 rounded-lg bg-blue-50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <GraduationCap className="size-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleQuick('offers')}
          className={cn(
            'rounded-xl border border-border/70 bg-card p-3.5 flex items-center justify-between shadow-sm text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            quickFilter === 'offers' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Offers Received</p>
            <p className="mt-1 text-2xl font-bold font-tabular">{offerCount}</p>
          </div>
          <div className="size-9 rounded-lg bg-warning-50 dark:bg-warning-950/20 text-warning-600 dark:text-warning-400 flex items-center justify-center">
            <FileCheck className="size-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleQuick('accepted')}
          className={cn(
            'rounded-xl border border-border/70 bg-card p-3.5 flex items-center justify-between shadow-sm text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            quickFilter === 'accepted' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Enrolled / Accepted</p>
            <p className="mt-1 text-2xl font-bold font-tabular">{acceptedCount}</p>
          </div>
          <div className="size-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="size-4" />
          </div>
        </button>
      </div>

      {/* Defer / Withdraw / Rejected summary cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => toggleQuick('deferred')}
          className={cn(
            'rounded-xl border border-border/70 border-l-4 border-l-amber-500 bg-card p-3.5 flex items-center justify-between shadow-sm text-left transition-all hover:border-amber-400 hover:shadow-md cursor-pointer',
            quickFilter === 'deferred' && 'ring-2 ring-amber-500 bg-amber-500/[0.04]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Defer</p>
            <p className="mt-1 text-2xl font-bold font-tabular text-amber-600 dark:text-amber-400">{deferredCount}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Shows deferred students &amp; new intake</p>
          </div>
          <div className="size-9 rounded-lg bg-amber-50 dark:bg-amber-950/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <CalendarClock className="size-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleQuick('withdrawn')}
          className={cn(
            'rounded-xl border border-border/70 border-l-4 border-l-slate-500 bg-card p-3.5 flex items-center justify-between shadow-sm text-left transition-all hover:border-slate-400 hover:shadow-md cursor-pointer',
            quickFilter === 'withdrawn' && 'ring-2 ring-slate-500 bg-slate-500/[0.04]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Withdraw</p>
            <p className="mt-1 text-2xl font-bold font-tabular text-slate-700 dark:text-slate-300">{withdrawnCount}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Shows withdrawn applications</p>
          </div>
          <div className="size-9 rounded-lg bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 flex items-center justify-center">
            <Ban className="size-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleQuick('rejected')}
          className={cn(
            'rounded-xl border border-border/70 border-l-4 border-l-red-500 bg-card p-3.5 flex items-center justify-between shadow-sm text-left transition-all hover:border-red-400 hover:shadow-md cursor-pointer',
            quickFilter === 'rejected' && 'ring-2 ring-red-500 bg-red-500/[0.04]'
          )}
        >
          <div>
            <p className="text-xs text-muted-foreground font-medium">Rejected</p>
            <p className="mt-1 text-2xl font-bold font-tabular text-red-600 dark:text-red-400">{rejectedCount}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Includes recorded rejection reason</p>
          </div>
          <div className="size-9 rounded-lg bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 flex items-center justify-center">
            <XCircle className="size-4" />
          </div>
        </button>
      </div>

      <div className="space-y-4">
        <ApplicationFiltersBar filters={filters} onChange={setFilters} />

        <DataTable
          columns={applicationColumns}
          data={filtered}
          enableRowSelection={false}
          onRowClick={handleRowClick}
          pageSize={10}
          emptyState={
            <div className="py-12 flex flex-col items-center justify-center text-center">
              <FileStack className="size-10 text-muted-foreground/50 mb-3" />
              <h3 className="font-semibold text-lg">No Applications Found</h3>
              <p className="text-sm text-muted-foreground max-w-sm mt-1">
                Try adjusting your filters or search terms to locate specific records.
              </p>
            </div>
          }
        />
      </div>

      <ApplicationFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  )
}
