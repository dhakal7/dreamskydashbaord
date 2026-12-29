import { useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, Mail, Phone, GraduationCap, MapPin, Calendar, DollarSign, User, ShieldAlert, Award, FileText, ChevronRight, Loader2, PlaneTakeoff, CalendarClock, Ban, AlertTriangle, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { useApplicationsStore } from './store'
import { useStudentsStore } from '@/features/students/store'
import { Stepper, type Step, type TerminalStep } from '@/components/shared/stepper'
import { universities } from '@/mock'
import type { Application, ApplicationStage } from '@/types'
import { ApplicationStageBadge, applicationStageMeta } from '@/components/shared/status-badges'
import { useAuthStore } from '@/store/auth-store'
import { hasPermission } from '@/lib/rbac'
import { isMockMode } from '@/lib/api-client'
import { useApplication, useChangeApplicationStatus, useUpdateApplication, applicationKeys } from '@/hooks/use-applications'
import { useStudent } from '@/hooks/use-students'
import { adaptApiStudentToStudent } from '@/lib/student-adapter'
import { applicationApi } from '@/api/application-api'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { useVisaCases } from '@/hooks/use-visa'
import { StartVisaDialog } from '@/features/students/components/profile-tabs/start-visa-dialog'
import { ApplicationRejectionDialog } from './components/application-rejection-dialog'
import { INTENDED_INTAKE_OPTIONS } from '@/features/students/lib/intake-options'
import { resolveAppStage as sharedResolveAppStage, resolveRejectionReason } from './lib/application-stage'
import { formatCountryTuition, getCountryCurrency } from '@/lib/country-currency'
import { EditPlacementDialog, resolveEffectiveTuitionFee } from '@/components/shared/edit-placement-dialog'

// Helper to add days to a YYYY-MM-DD string
function addDays(dateStr: string, days: number): string {
  try {
    const date = new Date(dateStr)
    date.setDate(date.getDate() + days)
    const today = new Date()
    // Make sure we don't generate a date in the future relative to today
    const finalDate = date > today ? today : date
    return finalDate.toISOString().split('T')[0]
  } catch {
    return dateStr
  }
}

export function resolveAppStage(status?: string, offers?: any[]): ApplicationStage {
  return sharedResolveAppStage(status, offers)
}

export default function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>()
  
  const applications = useApplicationsStore((s) => s.applications)
  const moveApplication = useApplicationsStore((s) => s.moveApplication)
  
  const students = useStudentsStore((s) => s.students)
  const currentUser = useAuthStore((s) => s.currentUser)

  const { data: apiApp, isLoading: isLoadingApiApp } = useApplication(id ?? '')
  const { data: apiVisaData } = useVisaCases()
  const changeStatusMutation = useChangeApplicationStatus()
  const updateApplicationMutation = useUpdateApplication()
  const queryClient = useQueryClient()
  const [isUpdatingStage, setIsUpdatingStage] = useState(false)
  const [editPlacementOpen, setEditPlacementOpen] = useState(false)
  const [visaDialogOpen, setVisaDialogOpen] = useState(false)
  const [rejectionDialogOpen, setRejectionDialogOpen] = useState(false)
  const [deferDialogOpen, setDeferDialogOpen] = useState(false)
  const [deferIntake, setDeferIntake] = useState('')
  const [customDeferIntake, setCustomDeferIntake] = useState('')
  const [deferNotes, setDeferNotes] = useState('')
  const [withdrawDialogOpen, setWithdrawDialogOpen] = useState(false)
  const [withdrawReason, setWithdrawReason] = useState('')
  const canStartVisa = hasPermission(currentUser.role, 'visa.manage') ||
    (currentUser.role !== 'student' && currentUser.role !== 'referral_agent')
  const canEditPlacement = hasPermission(currentUser.role, 'applications.manage') ||
    (currentUser.role !== 'student' && currentUser.role !== 'referral_agent')

  const hasStartedVisa = useMemo(() => {
    if (isMockMode()) return false
    if ((apiApp as any)?.visaCase) return true
    if (apiVisaData?.visaCases?.some((vc) => vc.applicationId === id || vc.application?.id === id)) return true
    return false
  }, [apiApp, apiVisaData, id])

  const app: Application | undefined = useMemo(() => {
    if (!isMockMode()) {
      if (!apiApp) return undefined
      const resolvedCountry =
        (apiApp.university as any)?.country?.name ||
        (apiApp.university as any)?.countryName ||
        universities.find((u) => u.id === apiApp.universityId || u.name === apiApp.university?.name)?.countryName ||
        'Country Unspecified'

      return {
        id: apiApp.id,
        applicationRef: apiApp.id.length > 12 ? `APP-${apiApp.id.slice(-6).toUpperCase()}` : apiApp.id,
        studentId: apiApp.studentId,
        studentName: apiApp.student ? `${apiApp.student.firstName} ${apiApp.student.lastName}` : 'Unknown Student',
        universityId: apiApp.universityId ?? '',
        universityName: apiApp.university?.name ?? 'Unknown University',
        courseId: apiApp.courseId ?? '',
        courseName: apiApp.course?.name ?? 'Course',
        countryName: resolvedCountry,
        stage: resolveAppStage(apiApp.status, apiApp.offers),
        counselorId: '',
        counselorName: 'Counselor',
        submittedDate: apiApp.submittedAt ?? apiApp.createdAt,
        intake: (apiApp as any).intake || (apiApp.intakeMonth && apiApp.intakeYear ? `${apiApp.intakeMonth} ${apiApp.intakeYear}` : 'Upcoming'),
        deferredToIntake: apiApp.deferredToIntake ?? null,
        rejectionReason: resolveRejectionReason(apiApp),
        withdrawnReason: apiApp.withdrawnReason ?? null,
        tuitionUsd: resolveEffectiveTuitionFee(
          apiApp.tuitionFee ?? apiApp.effectiveTuitionFee,
          (apiApp.course as any)?.tuitionFee,
          0
        ),
        lastUpdate: apiApp.updatedAt ?? apiApp.createdAt,
      }
    }
    return (
      applications.find((candidate) => candidate.id === id || candidate.applicationRef === id) ||
      applications.find((candidate) => id && (candidate.id.includes(id) || id.includes(candidate.id))) ||
      (applications.length > 0 ? applications[0] : undefined)
    )
  }, [apiApp, applications, id])

  const targetStudentId = app?.studentId ?? ''
  const { data: apiStudentData } = useStudent(targetStudentId)

  const student = useMemo(() => {
    if (!isMockMode()) {
      if (apiStudentData) return adaptApiStudentToStudent(apiStudentData)
      if (app?.studentName) {
        return {
          id: app.studentId,
          studentId: app.studentId.length > 12 ? `STU-${app.studentId.slice(-6).toUpperCase()}` : app.studentId,
          name: app.studentName,
          photoColor: '#0F172A',
          email: '',
          phone: '',
          dob: '',
          gender: 'other',
          nationality: '',
          passportNumber: '',
          address: '',
          status: 'active',
          counselorId: '',
          counselorName: app.counselorName,
          preferredCountries: [],
          preferredLevel: 'bachelor',
          budgetUsd: 0,
          englishTest: { type: 'None', overallScore: 0, testDate: '' },
          academics: [],
          parents: [],
          documentsUploaded: 0,
          documentsRequired: 7,
          createdAt: app.submittedDate,
          tags: [],
        } as any
      }
      return null
    }
    return app ? (students.find((s) => s.id === app.studentId) || students[0]) : null
  }, [apiStudentData, app, students])

  const canView = isMockMode() ? Boolean(app && student) : Boolean(app)
  const canManage = hasPermission(currentUser.role, 'applications.manage')
  const uni = app ? (universities.find((u) => u.id === app.universityId) || universities[0]) : null

  if (!isMockMode() && isLoadingApiApp) {
    return (
      <div className="py-16 flex flex-col items-center justify-center">
        <Loader2 className="size-8 animate-spin text-primary mb-2" />
        <p className="text-sm text-muted-foreground">Loading application details...</p>
      </div>
    )
  }

  if (!app || !canView) {
    return (
      <div className="py-12 flex flex-col items-center justify-center text-center">
        <ShieldAlert className="size-12 text-destructive mb-4 animate-bounce" />
        <h3 className="text-xl font-bold">Application Not Found</h3>
        <p className="text-muted-foreground mt-2">No application could be located with ID {id}.</p>
        <Button asChild className="mt-4" variant="outline">
          <Link to="/applications">
            <ArrowLeft className="mr-2 size-4" /> Back to Applications
          </Link>
        </Button>
      </div>
    )
  }

  // Linear progression steps
  const steps: Step[] = [
    { key: 'submitted', label: 'Application Submitted', description: 'Submitted to university portals' },
    { key: 'university_review', label: 'University Review', description: 'Under evaluation by admissions' },
    { key: 'conditional_offer', label: 'Conditional Offer', description: 'Pending academic/language conditions' },
    { key: 'unconditional_offer', label: 'Unconditional Offer', description: 'All conditions satisfied' },
    { key: 'accepted', label: 'Accepted', description: 'Deposit paid, place confirmed' },
  ]

  const terminalSteps: TerminalStep[] = [
    { key: 'rejected', label: 'Application Rejected', description: 'Rejected by admissions', variant: 'danger' },
    { key: 'deferred', label: 'Intake Deferred', description: app.deferredToIntake ? `Deferred to ${app.deferredToIntake}` : 'Moved to a future intake', variant: 'danger' },
    { key: 'withdrawn', label: 'Application Withdrawn', description: 'Withdrawn by student / consultancy', variant: 'danger' },
  ]

  // Construct dates for stages based on submittedDate and lastUpdate
  const stepDates: Record<string, string> = {
    submitted: app.submittedDate,
  }

  // Deterministic milestones
  const uReviewDate = addDays(app.submittedDate, 5)
  const condOfferDate = addDays(app.submittedDate, 14)
  const uncondOfferDate = addDays(app.submittedDate, 22)

  if (app.stage === 'university_review') {
    stepDates.university_review = app.lastUpdate
  } else if (app.stage === 'conditional_offer') {
    stepDates.university_review = uReviewDate
    stepDates.conditional_offer = app.lastUpdate
  } else if (app.stage === 'unconditional_offer') {
    stepDates.university_review = uReviewDate
    stepDates.conditional_offer = condOfferDate
    stepDates.unconditional_offer = app.lastUpdate
  } else if (app.stage === 'accepted') {
    stepDates.university_review = uReviewDate
    stepDates.conditional_offer = condOfferDate
    stepDates.unconditional_offer = uncondOfferDate
    stepDates.accepted = app.lastUpdate
  } else if (app.stage === 'rejected') {
    // If rejected, simulate dates up to when rejection occurred (e.g. at university review level)
    stepDates.university_review = uReviewDate
    stepDates.rejected = app.lastUpdate
  }

  // Next stage transition sequence helper
  const linearFlow: ApplicationStage[] = ['submitted', 'university_review', 'conditional_offer', 'unconditional_offer', 'accepted']
  const nextStageIndex = linearFlow.indexOf(app.stage) + 1
  const nextStage = nextStageIndex < linearFlow.length ? linearFlow[nextStageIndex] : null

  const handleStageChange = async (
    newStage: ApplicationStage,
    meta?: { reason?: string; notes?: string; deferredToIntake?: string; withdrawnReason?: string }
  ) => {
    if (!app) return
    if (newStage === 'rejected' && !meta?.reason) {
      setRejectionDialogOpen(true)
      return
    }
    if (newStage === 'deferred' && !meta?.deferredToIntake) {
      setDeferDialogOpen(true)
      return
    }
    if (newStage === 'withdrawn' && meta === undefined) {
      setWithdrawDialogOpen(true)
      return
    }

    if (isMockMode()) {
      moveApplication(app.id, newStage)
      return
    }

    setIsUpdatingStage(true)
    try {
      if (newStage === 'conditional_offer') {
        await applicationApi.recordOffer(app.id, {
          type: 'CONDITIONAL',
          details: { stage: 'conditional_offer' },
        })
        toast.success('Stage updated to Conditional Offer')
      } else if (newStage === 'unconditional_offer') {
        await applicationApi.recordOffer(app.id, {
          type: 'UNCONDITIONAL',
          details: { stage: 'unconditional_offer' },
        })
        toast.success('Stage updated to Unconditional Offer')
      } else if (newStage === 'accepted') {
        await applicationApi.recordOffer(app.id, {
          type: 'UNCONDITIONAL',
          details: { stage: 'accepted' },
        })
        try {
          await applicationApi.changeStatus(app.id, 'ACCEPTED')
        } catch {
          // Status might already be ACCEPTED
        }
        toast.success('Application marked as Accepted')
      } else if (newStage === 'university_review') {
        if (apiApp?.offers && apiApp.offers.length > 0) {
          await applicationApi.recordOffer(app.id, {
            type: 'CONDITIONAL',
            details: { stage: 'university_review' },
          })
        }
        if (apiApp?.status === 'DRAFT') {
          await applicationApi.changeStatus(app.id, 'SUBMITTED')
        }
        await applicationApi.changeStatus(app.id, 'UNDER_REVIEW')
        toast.success('Stage updated to University Review')
      } else if (newStage === 'submitted') {
        if (apiApp?.offers && apiApp.offers.length > 0) {
          await applicationApi.recordOffer(app.id, {
            type: 'CONDITIONAL',
            details: { stage: 'submitted' },
          })
        }
        await applicationApi.changeStatus(app.id, 'SUBMITTED')
        toast.success('Stage updated to Submitted')
      } else if (newStage === 'deferred') {
        await applicationApi.changeStatus(app.id, 'DEFERRED', {
          deferredToIntake: meta?.deferredToIntake,
          notes: meta?.notes,
        })
        toast.success(`Application deferred to ${meta?.deferredToIntake}`)
      } else if (newStage === 'withdrawn') {
        await applicationApi.changeStatus(app.id, 'WITHDRAWN', {
          withdrawnReason: meta?.withdrawnReason,
        })
        toast.success('Application marked as Withdrawn')
      } else if (newStage === 'rejected') {
        await applicationApi.changeStatus(app.id, 'REJECTED', {
          rejectionReason: meta?.reason,
          notes: meta?.notes,
        })
        toast.success('Application marked as Rejected with recorded reason')
      }

      await queryClient.invalidateQueries({ queryKey: applicationKeys.detail(app.id) })
      await queryClient.invalidateQueries({ queryKey: applicationKeys.lists() })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to update application stage')
    } finally {
      setIsUpdatingStage(false)
    }
  }

  const handleConfirmRejection = async (reason: string, notes: string) => {
    await handleStageChange('rejected', { reason, notes })
  }

  const handleConfirmDefer = async (e: React.FormEvent) => {
    e.preventDefault()
    const nextIntake = deferIntake === '__custom__' ? customDeferIntake.trim() : deferIntake.trim()
    if (!nextIntake) {
      toast.error('Please select or enter the new intake.')
      return
    }
    await handleStageChange('deferred', { deferredToIntake: nextIntake, notes: deferNotes.trim() || undefined })
    setDeferDialogOpen(false)
    setDeferIntake('')
    setCustomDeferIntake('')
    setDeferNotes('')
  }

  const handleConfirmWithdraw = async (e: React.FormEvent) => {
    e.preventDefault()
    await handleStageChange('withdrawn', { withdrawnReason: withdrawReason.trim() || undefined })
    setWithdrawDialogOpen(false)
    setWithdrawReason('')
  }

  const handleNextStage = () => {
    if (nextStage && app.stage !== 'deferred' && app.stage !== 'withdrawn' && app.stage !== 'rejected') {
      handleStageChange(nextStage)
    }
  }

  const handleReopen = () => {
    handleStageChange('submitted')
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumbs & Navigation */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Link to="/applications" className="hover:text-foreground">Applications</Link>
          <ChevronRight className="size-3" />
          <span className="text-foreground font-medium font-mono">{app.applicationRef}</span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button asChild variant="outline" size="icon" className="size-9 shrink-0">
              <Link to="/applications">
                <ArrowLeft className="size-4" />
              </Link>
            </Button>
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-sm font-semibold text-muted-foreground bg-muted/60 px-2 py-0.5 rounded">
                  {app.applicationRef}
                </span>
                <h1 className="text-2xl font-bold text-foreground">{app.studentName}</h1>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Managed by Counselor: <span className="font-semibold text-foreground">{app.counselorName}</span>
              </p>
            </div>
          </div>

          {/* Quick Actions / Advancement */}
          <div className="flex items-center gap-2.5">
            {canManage ? (
              <div className="flex items-center gap-1.5 bg-card border border-border rounded-lg px-3 py-1.5 shadow-sm">
                <span className="text-xs text-muted-foreground font-medium">Stage:</span>
                <Select
                  value={app.stage}
                  onValueChange={(val) => handleStageChange(val as ApplicationStage)}
                  disabled={isUpdatingStage || changeStatusMutation.isPending}
                >
                  <SelectTrigger className="w-[170px] h-7 border-none bg-transparent shadow-none focus:ring-0 p-0 text-sm font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(applicationStageMeta).map(([k, meta]) => (
                      <SelectItem key={k} value={k}>
                        {meta.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 bg-card border border-border rounded-lg px-3 py-1.5 shadow-sm">
                <span className="text-xs text-muted-foreground font-medium">Stage:</span>
                <ApplicationStageBadge stage={app.stage} />
              </div>
            )}

            {canManage && (app.stage === 'rejected' || app.stage === 'withdrawn') && (
              <Button size="sm" variant="outline" onClick={handleReopen} disabled={isUpdatingStage} className="h-9">
                Reopen Application
              </Button>
            )}
            {canManage && app.stage !== 'rejected' && app.stage !== 'withdrawn' && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDeferDialogOpen(true)}
                  disabled={isUpdatingStage}
                  className="h-9 gap-1.5 border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                >
                  <CalendarClock className="size-3.5" /> Defer Intake
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setWithdrawDialogOpen(true)}
                  disabled={isUpdatingStage}
                  className="h-9 gap-1.5 text-muted-foreground hover:text-foreground"
                >
                  <Ban className="size-3.5" /> Withdraw
                </Button>
              </>
            )}
            {canManage && app.stage !== 'rejected' && app.stage !== 'deferred' && app.stage !== 'withdrawn' && nextStage && (
              <Button
                size="sm"
                onClick={handleNextStage}
                disabled={isUpdatingStage || changeStatusMutation.isPending}
                className="h-9 bg-brand-600 hover:bg-brand-700 text-white font-medium disabled:opacity-70"
              >
                {(isUpdatingStage || changeStatusMutation.isPending) && <Loader2 className="mr-2 size-4 animate-spin" />}
                Move to Next Stage
              </Button>
            )}
            {hasStartedVisa && (
              <Button asChild size="sm" className="h-9 bg-brand-600 hover:bg-brand-700 text-white font-semibold gap-2 shadow-sm">
                <Link to="/visa">
                  <PlaneTakeoff className="size-4" />
                  View in Visa Processing
                </Link>
              </Button>
            )}
            {!hasStartedVisa && canStartVisa && app.stage === 'accepted' && (
              <Button
                size="sm"
                onClick={() => setVisaDialogOpen(true)}
                className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-2 shadow-sm"
              >
                <PlaneTakeoff className="size-4" />
                Start Visa Processing
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Visa Processing Active Alert */}
      {hasStartedVisa && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
          <PlaneTakeoff className="size-4 shrink-0" />
          <span>Visa processing has started for this student. This application is active in Visa Processing.</span>
          <Link to="/visa" className="ml-auto underline font-semibold hover:opacity-80">
            Open Visa Processing &rarr;
          </Link>
        </div>
      )}

      {/* Terminal / Special Workflow Status Banners */}
      {app.stage === 'deferred' && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs">
          <CalendarClock className="size-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Application Deferred</p>
            <p className="mt-0.5">
              New Intended Intake: <strong>{app.deferredToIntake || app.intake}</strong>
            </p>
          </div>
        </div>
      )}

      {app.stage === 'withdrawn' && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-slate-500/10 border border-slate-500/30 text-slate-800 dark:text-slate-300 text-xs">
          <Ban className="size-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Application Withdrawn</p>
            {app.withdrawnReason && <p className="mt-0.5">Reason: {app.withdrawnReason}</p>}
          </div>
        </div>
      )}

      {app.stage === 'rejected' && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-800 dark:text-red-300 text-xs">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Application Rejected</p>
            <p className="mt-0.5">
              Rejection Reason: <strong>{app.rejectionReason || 'No reason recorded'}</strong>
            </p>
          </div>
        </div>
      )}

      {/* Stepper Card */}
      <Card className="p-6 md:p-8 border-border/70 shadow-sm bg-card/60 backdrop-blur">
        <h2 className="text-sm font-bold text-foreground mb-6 uppercase tracking-wider">Application Tracking Timeline</h2>
        <Stepper
          steps={steps}
          currentStepKey={app.stage}
          terminalSteps={terminalSteps}
          activeTerminalKey={
            app.stage === 'rejected'
              ? 'rejected'
              : app.stage === 'deferred'
                ? 'deferred'
                : app.stage === 'withdrawn'
                  ? 'withdrawn'
                  : undefined
          }
          stepDates={stepDates}
          orientation="horizontal"
        />
      </Card>

      {/* Main Grid Detail Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Course & Uni Details */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-5 border-border/70 shadow-sm">
            <div className="flex items-start justify-between border-b border-border/60 pb-4 mb-4">
              <div>
                <h3 className="font-bold text-lg text-foreground">Course & University Information</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Academic placement records</p>
              </div>
              <div className="flex items-center gap-2">
                {canEditPlacement && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs"
                    onClick={() => setEditPlacementOpen(true)}
                  >
                    <Pencil className="size-3.5" /> Edit
                  </Button>
                )}
                <div className="size-10 rounded-full bg-brand-50 dark:bg-brand-950/20 text-brand-600 dark:text-brand-400 flex items-center justify-center font-bold">
                  {uni?.logoInitial || 'U'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground block font-medium">University</span>
                <span className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                  <span>{uni?.flag}</span>
                  <span>{app.universityName}</span>
                </span>
                <span className="text-xs text-muted-foreground block mt-0.5">
                  Ranking: <span className="font-semibold text-foreground">{uni?.ranking ? `#${uni.ranking}` : 'N/A'}</span>
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-muted-foreground block font-medium">Course Program</span>
                <span className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                  <GraduationCap className="size-4 text-muted-foreground" />
                  <span>{app.courseName}</span>
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-muted-foreground block font-medium">Tuition Fees</span>
                <span className="font-semibold text-foreground text-sm flex items-center gap-1.5 font-tabular">
                  <DollarSign className="size-4 text-muted-foreground" />
                  <span>
                    {formatCountryTuition(app.tuitionUsd, app.countryName)} / Year ({getCountryCurrency(app.countryName).code})
                  </span>
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-muted-foreground block font-medium">Intake Session</span>
                <span className="font-semibold text-foreground text-sm flex items-center gap-1.5 font-tabular">
                  <Calendar className="size-4 text-muted-foreground" />
                  <span>{app.intake}</span>
                </span>
              </div>
            </div>
          </Card>

          {/* Student Profile Card (if found) */}
          {student && (
            <Card className="p-5 border-border/70 shadow-sm">
              <div className="flex items-start justify-between border-b border-border/60 pb-4 mb-4">
                <div>
                  <h3 className="font-bold text-lg text-foreground">Student Academic & English Assessment</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Submitted eligibility credentials</p>
                </div>
                <div className="size-10 rounded-full bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <User className="size-5" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground block font-medium">Academic GPA</span>
                  <span className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                    <Award className="size-4 text-emerald-500" />
                    <span>{student.academics[0]?.gpaOrPercentage || 'N/A'}</span>
                  </span>
                  <span className="text-[10px] text-muted-foreground block">
                    {student.academics[0]?.institution}
                  </span>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground block font-medium">English Test</span>
                  <span className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                    <FileText className="size-4 text-blue-500" />
                    <span>{student.englishTest?.type} ({student.englishTest?.overallScore || 'N/A'})</span>
                  </span>
                  <span className="text-[10px] text-muted-foreground block">
                    Date: {student.englishTest?.testDate || 'N/A'}
                  </span>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground block font-medium">Country Preference</span>
                  <span className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                    <MapPin className="size-4 text-rose-500" />
                    <span>{student.preferredCountries.join(', ')}</span>
                  </span>
                </div>
              </div>
            </Card>
          )}
        </div>

        {/* Sidebar Info - Student Contacts & Dates */}
        <div className="space-y-6">
          <Card className="p-5 border-border/70 shadow-sm space-y-4">
            <h3 className="font-bold text-sm text-foreground uppercase tracking-wider">Contact & Basic Info</h3>
            
            {student ? (
              <div className="space-y-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="size-8 rounded-full bg-secondary flex items-center justify-center shrink-0">
                    <User className="size-4 text-muted-foreground" />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block font-medium">Student Name</span>
                    <Link to={`/students/${student.id}`} className="text-sm font-semibold text-brand-600 hover:underline">
                      {student.name}
                    </Link>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="size-8 rounded-full bg-secondary flex items-center justify-center shrink-0">
                    <Mail className="size-4 text-muted-foreground" />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block font-medium">Email Address</span>
                    <a href={`mailto:${student.email}`} className="text-sm font-semibold text-foreground hover:underline font-tabular">
                      {student.email}
                    </a>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="size-8 rounded-full bg-secondary flex items-center justify-center shrink-0">
                    <Phone className="size-4 text-muted-foreground" />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block font-medium">Phone Number</span>
                    <a href={`tel:${student.phone}`} className="text-sm font-semibold text-foreground hover:underline font-tabular">
                      {student.phone}
                    </a>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No student details found</p>
            )}
          </Card>

          <Card className="p-5 border-border/70 shadow-sm space-y-3.5">
            <h3 className="font-bold text-sm text-foreground uppercase tracking-wider">Timeline Milestones</h3>
            <div className="space-y-2.5 text-xs text-muted-foreground font-tabular">
              <div className="flex justify-between">
                <span>Submitted:</span>
                <span className="font-semibold text-foreground">{app.submittedDate}</span>
              </div>
              <div className="flex justify-between">
                <span>Last Updated:</span>
                <span className="font-semibold text-foreground">{app.lastUpdate}</span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Start Visa Processing Dialog */}
      {student && app && (
        <StartVisaDialog
          open={visaDialogOpen}
          onOpenChange={setVisaDialogOpen}
          student={student}
          application={{
            id: app.id,
            universityName: app.universityName,
            courseName: app.courseName,
            countryName: app.countryName,
          }}
        />
      )}

      {/* Application Rejection Dialog */}
      {app && (
        <ApplicationRejectionDialog
          open={rejectionDialogOpen}
          onOpenChange={setRejectionDialogOpen}
          application={{
            id: app.id,
            studentName: app.studentName,
            universityName: app.universityName,
            courseName: app.courseName,
          }}
          onConfirm={handleConfirmRejection}
          isSubmitting={isUpdatingStage}
        />
      )}

      {/* Defer Intake Dialog */}
      <Dialog open={deferDialogOpen} onOpenChange={setDeferDialogOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleConfirmDefer}>
            <DialogHeader>
              <DialogTitle>Defer Application Intake</DialogTitle>
              <DialogDescription>
                Move <strong>{app.studentName}</strong>&apos;s application at <strong>{app.universityName}</strong> to a new intake.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">New Intake *</label>
                <Select value={deferIntake} onValueChange={setDeferIntake}>
                  <SelectTrigger><SelectValue placeholder="Select new intake..." /></SelectTrigger>
                  <SelectContent>
                    {INTENDED_INTAKE_OPTIONS.map((opt) => (
                      <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                    ))}
                    <SelectItem value="__custom__">Other (enter custom intake)</SelectItem>
                  </SelectContent>
                </Select>
                {deferIntake === '__custom__' && (
                  <Input
                    placeholder="e.g. Nov 2026"
                    value={customDeferIntake}
                    onChange={(e) => setCustomDeferIntake(e.target.value)}
                    required
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Notes (optional)</label>
                <Input
                  placeholder="Reason for deferral..."
                  value={deferNotes}
                  onChange={(e) => setDeferNotes(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeferDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isUpdatingStage}>
                {isUpdatingStage && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                Confirm Deferral
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Withdraw Application Dialog */}
      <Dialog open={withdrawDialogOpen} onOpenChange={setWithdrawDialogOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleConfirmWithdraw}>
            <DialogHeader>
              <DialogTitle>Withdraw Application</DialogTitle>
              <DialogDescription>
                Mark <strong>{app.studentName}</strong>&apos;s application at <strong>{app.universityName}</strong> as withdrawn.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Withdrawal Reason (optional)</label>
                <Input
                  placeholder="e.g. Student chose another university"
                  value={withdrawReason}
                  onChange={(e) => setWithdrawReason(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setWithdrawDialogOpen(false)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={isUpdatingStage}>
                {isUpdatingStage && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                Confirm Withdraw
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <EditPlacementDialog
        open={editPlacementOpen}
        onOpenChange={setEditPlacementOpen}
        title="Edit Application Placement & Fee"
        initialCountryName={app.countryName}
        initialUniversityId={app.universityId}
        initialCourseId={apiApp?.courseId ?? (app as any).courseId ?? null}
        initialTuitionFee={isMockMode() ? app.tuitionUsd : (apiApp?.tuitionFee ?? app.tuitionUsd)}
        isPending={updateApplicationMutation.isPending}
        onSave={async (values) => {
          if (isMockMode()) {
            toast.success('Updated in mock preview')
            setEditPlacementOpen(false)
            return
          }
          await updateApplicationMutation.mutateAsync({
            id: app.id,
            body: {
              universityId: values.universityId,
              ...(values.courseId ? { courseId: values.courseId } : {}),
              tuitionFee: values.tuitionFee,
            },
          })
          setEditPlacementOpen(false)
        }}
      />
    </div>
  )
}
