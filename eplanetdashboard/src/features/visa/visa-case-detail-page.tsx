import { useMemo, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, ShieldAlert, ShieldCheck, ChevronRight, CheckCircle2, Clock, Circle,
  MapPin, GraduationCap, Mail, Phone, Loader2, Trash2, Lock, Award, AlertTriangle, RotateCcw, FolderKanban, Pencil, DollarSign, BookOpen,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PersonAvatar } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { useVisaStore } from './store'
import { useStudentsStore } from '@/features/students/store'
import { useAuthStore } from '@/store/auth-store'
import { hasPermission } from '@/lib/rbac'
import { Stepper, type Step, type TerminalStep } from '@/components/shared/stepper'
import { VisaStatusBadge, visaStatusMeta } from '@/components/shared/status-badges'
import type { VisaCase, VisaChecklistEntry, VisaStep, VisaStatus } from '@/types'
import { isMockMode } from '@/lib/api-client'
import { useVisaCase, useChangeVisaStatus, useDeleteVisaCase, useUpdateVisaChecklist, useUpdateVisaCase } from '@/hooks/use-visa'
import { useStudent } from '@/hooks/use-students'
import { adaptApiStudentToStudent } from '@/lib/student-adapter'
import { VisaRefusalDialog } from './components/visa-refusal-dialog'
import { evaluateVisaChecklist, resolveVisaCountryLabel } from './lib/visa-checklist'
import { getCountryFlag } from '@/lib/country-flags'
import { formatCountryTuition, getCountryCurrency } from '@/lib/country-currency'
import { EditPlacementDialog, resolveEffectiveTuitionFee } from '@/components/shared/edit-placement-dialog'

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

const visaStepLabels: Record<VisaStep, string> = {
  medical: 'Medical Exam',
  biometric: 'Biometric Enrollment',
  financial: 'Financial Verification',
  interview: 'Visa Interview',
  embassy_submission: 'Embassy Submission',
  decision: 'Final Decision',
}

const visaStepDescriptions: Record<VisaStep, string> = {
  medical: 'Health examination completed',
  biometric: 'Fingerprints & photo captured',
  financial: 'Proof of funds verified',
  interview: 'Consulate interview attended',
  embassy_submission: 'Application submitted to embassy',
  decision: 'Visa outcome received',
}

export default function VisaCaseDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const visaCases = useVisaStore((s) => s.visaCases)
  const removeVisaCase = useVisaStore((s) => s.removeVisaCase)
  const updateChecklistItem = useVisaStore((s) => s.updateChecklistItem)
  const updateOverallStatus = useVisaStore((s) => s.updateOverallStatus)

  const students = useStudentsStore((s) => s.students)
  const currentUser = useAuthStore((s) => s.currentUser)

  const { data: apiVisaCase, isLoading: isLoadingVisaCase } = useVisaCase(id ?? '')
  const changeVisaStatusMutation = useChangeVisaStatus()
  const updateVisaCaseMutation = useUpdateVisaCase()
  const updateChecklistMutation = useUpdateVisaChecklist()
  const deleteVisaCaseMutation = useDeleteVisaCase()

  const visaCase: VisaCase | undefined = useMemo(() => {
    if (!isMockMode()) {
      if (!apiVisaCase) return undefined
      const studentObj = apiVisaCase.application?.student || apiVisaCase.student
      const studentName = studentObj
        ? `${studentObj.firstName} ${studentObj.lastName}`.trim()
        : 'Student'
      const studentId = studentObj?.id || apiVisaCase.studentId || ''
      const universityName = apiVisaCase.application?.university?.name || 'University'
      const countryName = resolveVisaCountryLabel({
        country: apiVisaCase.country,
        universityCountry: apiVisaCase.application?.university?.country?.name,
        embassy: apiVisaCase.embassy,
        studentPreferredCountries: (apiVisaCase.application?.student?.academicBackground as any)?.preferredCountries,
        studentNotes: apiVisaCase.application?.student?.notes,
      })
      const status = resolveVisaStatus(apiVisaCase.status)
      const evalResult = evaluateVisaChecklist(apiVisaCase.checklist, status)
      const progress = typeof apiVisaCase.progress === 'number' ? apiVisaCase.progress : evalResult.progressPct

      return {
        id: apiVisaCase.id,
        studentId,
        studentName,
        countryName,
        universityName,
        checklist: evalResult.items.map((item) => ({
          step: item.step as VisaStep,
          status: item.completed || item.na ? 'approved' : status === 'in_progress' ? 'in_progress' : 'not_started',
          completedDate: item.completedAt ?? undefined,
          na: item.na,
          completed: item.completed,
        })),
        checklistEntries: evalResult.items,
        overallStatus: status,
        rawStatus: apiVisaCase.status,
        progress,
        submissionDate: apiVisaCase.submittedAt ?? undefined,
        decisionDate: apiVisaCase.decisionAt ?? apiVisaCase.decisionDate ?? undefined,
        refusalReason: apiVisaCase.refusalReason ?? null,
      }
    }
    return (
      visaCases.find((vc) => vc.id === id || (vc as any).caseRef === id) ||
      visaCases.find((vc) => id && (vc.id.includes(id) || id.includes(vc.id))) ||
      (visaCases.length > 0 ? visaCases[0] : undefined)
    )
  }, [apiVisaCase, visaCases, id])

  const targetStudentId = visaCase?.studentId ?? ''
  const { data: apiStudentData } = useStudent(targetStudentId)

  const student = useMemo(() => {
    if (!isMockMode()) {
      if (apiStudentData) return adaptApiStudentToStudent(apiStudentData)
      if (visaCase?.studentName) {
        return {
          id: visaCase.studentId,
          studentId: visaCase.studentId.length > 12 ? `STU-${visaCase.studentId.slice(-6).toUpperCase()}` : visaCase.studentId,
          name: visaCase.studentName,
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
          counselorName: 'Counselor',
          preferredCountries: [visaCase.countryName],
          preferredLevel: 'bachelor',
          budgetUsd: 0,
          englishTest: { type: 'None', overallScore: 0, testDate: '' },
          academics: [],
          parents: [],
          documentsUploaded: 0,
          documentsRequired: 7,
          createdAt: visaCase.submissionDate,
          tags: [],
        } as any
      }
      return null
    }
    return visaCase ? (students.find((s) => s.id === visaCase.studentId) || students[0]) : null
  }, [apiStudentData, visaCase, students])

  const canView = isMockMode() ? Boolean(visaCase && student) : Boolean(visaCase)
  const canManage = hasPermission(currentUser.role, 'visa.manage')
  const isSuperAdmin = currentUser.role === 'super_admin'
  const complianceGate = !isMockMode() ? apiVisaCase?.complianceGate : undefined
  const isComplianceBlocked = Boolean(complianceGate && !complianceGate.canSubmit)

  const [refusalDialogOpen, setRefusalDialogOpen] = useState(false)
  const [overrideDialogOpen, setOverrideDialogOpen] = useState(false)
  const [overrideReason, setOverrideReason] = useState('')
  const [editPlacementOpen, setEditPlacementOpen] = useState(false)

  const handleStatusChange = (
    newStatus: VisaStatus,
    refusalMeta?: { reason: string; notes: string; decisionDate?: string },
    overrideMeta?: { overrideComplianceGate: boolean; overrideReason: string }
  ) => {
    if (!visaCase) return
    if (newStatus === 'rejected' && !refusalMeta) {
      setRefusalDialogOpen(true)
      return
    }
    if (newStatus === 'submitted' && isComplianceBlocked && !overrideMeta) {
      if (isSuperAdmin) {
        setOverrideReason('')
        setOverrideDialogOpen(true)
      } else {
        toast.error('Cannot submit until NOC and Passport are verified and valid.')
      }
      return
    }

    if (isMockMode()) {
      updateOverallStatus(visaCase.id, newStatus)
    } else {
      const statusToBackend: Record<VisaStatus, string> = {
        not_started: 'NOT_APPLIED',
        in_progress: 'PREPARING',
        submitted: 'SUBMITTED',
        approved: 'APPROVED',
        rejected: 'REFUSED',
      }
      changeVisaStatusMutation.mutate({
        id: visaCase.id,
        status: statusToBackend[newStatus] ?? 'PREPARING',
        refusalReason: refusalMeta ? `${refusalMeta.reason}${refusalMeta.notes ? ': ' + refusalMeta.notes : ''}` : undefined,
        overrideComplianceGate: overrideMeta?.overrideComplianceGate,
        overrideReason: overrideMeta?.overrideReason,
      })
    }
  }

  const handleConfirmRefusal = async (reason: string, notes: string, decisionDate?: string) => {
    handleStatusChange('rejected', { reason, notes, decisionDate })
  }

  if (!isMockMode() && isLoadingVisaCase) {
    return (
      <div className="py-16 flex flex-col items-center justify-center">
        <Loader2 className="size-8 animate-spin text-primary mb-2" />
        <p className="text-sm text-muted-foreground">Loading visa case details...</p>
      </div>
    )
  }

  if (!visaCase || !canView) {
    return (
      <div className="py-12 flex flex-col items-center justify-center text-center">
        <ShieldAlert className="size-12 text-destructive mb-4 animate-bounce" />
        <h3 className="text-xl font-bold">Visa Case Not Found</h3>
        <p className="text-muted-foreground mt-2">No visa case could be located with ID {id}.</p>
        <Button asChild className="mt-4" variant="outline">
          <Link to="/visa">
            <ArrowLeft className="mr-2 size-4" /> Back to Visa Processing
          </Link>
        </Button>
      </div>
    )
  }

  const steps: Step[] = [
    { key: 'medical', label: visaStepLabels.medical, description: visaStepDescriptions.medical },
    { key: 'biometric', label: visaStepLabels.biometric, description: visaStepDescriptions.biometric },
    { key: 'financial', label: visaStepLabels.financial, description: visaStepDescriptions.financial },
    { key: 'interview', label: visaStepLabels.interview, description: visaStepDescriptions.interview },
    { key: 'embassy_submission', label: visaStepLabels.embassy_submission, description: visaStepDescriptions.embassy_submission },
    { key: 'decision', label: visaStepLabels.decision, description: visaStepDescriptions.decision },
  ]

  const terminalSteps: TerminalStep[] = [
    { key: 'rejected', label: 'Visa Rejected', description: 'Application denied by embassy', variant: 'danger' },
  ]

  const stepDates: Record<string, string> = {}
  visaCase.checklist.forEach((item) => {
    if (item.completedDate) {
      stepDates[item.step] = item.completedDate
    }
  })

  const currentStepIndex = visaCase.checklist.findIndex((item) => item.status === 'in_progress')
  const currentStepKey = currentStepIndex >= 0 ? visaCase.checklist[currentStepIndex].step : 'decision'

  const activeTerminalKey = visaCase.overallStatus === 'rejected' ? 'rejected' : undefined

  const completedSteps = visaCase.checklist
    .filter((item) => item.status === 'approved' && item.completedDate)
    .sort((a, b) => new Date(b.completedDate!).getTime() - new Date(a.completedDate!).getTime())

  const checklistEval = evaluateVisaChecklist(
    visaCase.checklistEntries,
    visaCase.overallStatus
  )
  const isChecklistInteractive = canManage && visaCase.overallStatus === 'in_progress'

  const handleToggleChecklistItem = (entry: VisaChecklistEntry, patch: { completed?: boolean; na?: boolean }) => {
    if (!isChecklistInteractive) return
    if (isMockMode()) {
      const nextStatus: VisaStatus = patch.completed || patch.na ? 'approved' : 'in_progress'
      updateChecklistItem(visaCase.id, entry.step as VisaStep, nextStatus)
      return
    }
    const nextList = checklistEval.items.map((item) => {
      if (item.step !== entry.step) {
        return { step: item.step, completed: item.completed, na: item.na }
      }
      const nextNa = patch.na !== undefined ? patch.na : item.na
      const nextCompleted = nextNa ? false : patch.completed !== undefined ? patch.completed : item.completed
      return { step: item.step, completed: nextCompleted, na: nextNa }
    })
    updateChecklistMutation.mutate({ id: visaCase.id, checklist: nextList })
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumbs & Navigation */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Link to="/visa" className="hover:text-foreground">Visa Processing</Link>
          <ChevronRight className="size-3" />
          <span className="text-foreground font-medium font-mono">{visaCase.id}</span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button asChild variant="outline" size="icon" className="size-9 shrink-0">
              <Link to="/visa">
                <ArrowLeft className="size-4" />
              </Link>
            </Button>
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-sm font-semibold text-muted-foreground bg-muted/60 px-2 py-0.5 rounded">
                  {visaCase.id}
                </span>
                <h1 className="text-2xl font-bold text-foreground">{visaCase.studentName}</h1>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {getCountryFlag(visaCase.countryName)} {visaCase.countryName} — <span className="font-semibold text-foreground">{visaCase.universityName}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <VisaStatusBadge status={visaCase.overallStatus} className="text-sm" />
            {canManage && (
              <>
                <Select
                  value={visaCase.overallStatus}
                  onValueChange={(val) => handleStatusChange(val as VisaStatus)}
                >
                  <SelectTrigger className="w-[160px] h-9 border-border/70">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(visaStatusMeta).map(([k, meta]) => (
                      <SelectItem key={k} value={k}>
                        {meta.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 text-xs border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900/50 dark:hover:bg-red-950/50"
                  disabled={deleteVisaCaseMutation.isPending}
                  onClick={async () => {
                    if (window.confirm(`Are you sure you want to delete this visa case for "${visaCase.studentName}"?`)) {
                      if (!isMockMode()) {
                        try {
                          await deleteVisaCaseMutation.mutateAsync(visaCase.id)
                          navigate('/visa')
                        } catch {
                          // Error handled by hook
                        }
                      } else {
                        removeVisaCase(visaCase.id)
                        toast.success('Visa case deleted')
                        navigate('/visa')
                      }
                    }
                  }}
                >
                  <Trash2 className="mr-1.5 size-3.5" />
                  Delete Case
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Workflow Status Banner & Action Controls */}
      {visaCase.overallStatus === 'approved' && (
        <Card className="p-4 border-l-4 border-l-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300">
            <Award className="size-5 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Visa Approved!</p>
              <p className="text-xs opacity-90">This student has been moved to the Visa Granted &amp; Success registry.</p>
            </div>
          </div>
          <Button size="sm" asChild className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0">
            <Link to="/visa-granted">Open Visa Granted &amp; Success</Link>
          </Button>
        </Card>
      )}

      {visaCase.overallStatus === 'rejected' && (
        <Card className="p-4 border-l-4 border-l-red-500 bg-red-50/60 dark:bg-red-950/25 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5 text-red-800 dark:text-red-300">
            <AlertTriangle className="size-5 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold">Visa Rejected</p>
              <p className="text-xs mt-0.5">
                <strong>Rejection Reason:</strong> {visaCase.refusalReason || 'No reason recorded'}
              </p>
            </div>
          </div>
          {canManage && (
            <Button
              size="sm"
              variant="outline"
              className="border-red-300 text-red-700 hover:bg-red-100 shrink-0 gap-1.5"
              disabled={changeVisaStatusMutation.isPending}
              onClick={() => {
                if (isMockMode()) {
                  handleStatusChange('in_progress')
                } else {
                  changeVisaStatusMutation.mutate({ id: visaCase.id, status: 'RESUBMITTING' })
                }
              }}
            >
              <RotateCcw className="size-3.5" /> Resubmit Application
            </Button>
          )}
        </Card>
      )}

      {/* Progress Summary */}
      <Card className="p-5 border-border/70 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">Overall Progress</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {visaCase.overallStatus === 'not_started'
                ? 'Visa processing has not started yet. Start processing to unlock the manual checklist.'
                : `${checklistEval.resolvedCount} of ${checklistEval.totalCount} checklist items completed or marked N/A`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {visaCase.overallStatus !== 'not_started' && (
              <span className="text-lg font-bold font-tabular text-foreground mr-2">{visaCase.progress}%</span>
            )}
            {canManage && visaCase.overallStatus === 'not_started' && (
              <Button
                size="sm"
                disabled={changeVisaStatusMutation.isPending}
                onClick={() => handleStatusChange('in_progress')}
              >
                Start Visa Processing
              </Button>
            )}
            {canManage && visaCase.overallStatus === 'in_progress' && (
              <Button
                size="sm"
                disabled={
                  changeVisaStatusMutation.isPending ||
                  (!isMockMode() && !checklistEval.isComplete) ||
                  (isComplianceBlocked && !isSuperAdmin)
                }
                onClick={() => handleStatusChange('submitted')}
                title={
                  !checklistEval.isComplete
                    ? `${checklistEval.remainingCount} checklist item(s) remaining`
                    : isComplianceBlocked
                      ? isSuperAdmin
                        ? 'Compliance gate blocked — click to submit with audited Super Admin override'
                        : 'NOC & Passport must be verified and valid before submission'
                      : 'Submit visa application'
                }
              >
                {!checklistEval.isComplete
                  ? `Mark as Submitted (${checklistEval.remainingCount} left)`
                  : isComplianceBlocked
                    ? isSuperAdmin
                      ? 'Submit (Override Gate)'
                      : 'Blocked: Verify NOC & Passport'
                    : 'Mark as Submitted'}
              </Button>
            )}
            {canManage && visaCase.overallStatus === 'submitted' && (
              <>
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  disabled={changeVisaStatusMutation.isPending}
                  onClick={() => handleStatusChange('approved')}
                >
                  Approve Visa
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={changeVisaStatusMutation.isPending}
                  onClick={() => setRefusalDialogOpen(true)}
                >
                  Reject Visa
                </Button>
              </>
            )}
          </div>
        </div>
        {visaCase.overallStatus !== 'not_started' && (
          <Progress value={visaCase.progress} className="h-3" />
        )}
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
          {visaCase.submissionDate && (
            <span>Submitted: <span className="font-semibold text-foreground">{new Date(visaCase.submissionDate).toLocaleDateString()}</span></span>
          )}
          {visaCase.decisionDate && (
            <span>Decision: <span className="font-semibold text-foreground">{new Date(visaCase.decisionDate).toLocaleDateString()}</span></span>
          )}
          {visaCase.visaOfficer && (
            <span>Officer: <span className="font-semibold text-foreground">{visaCase.visaOfficer}</span></span>
          )}
        </div>
      </Card>

      {/* Compliance & NOC Verification Gate Panel */}
      {complianceGate && (
        <Card
          className={cn(
            'p-4 border-l-4 shadow-sm',
            complianceGate.canSubmit
              ? 'border-l-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/15'
              : 'border-l-amber-500 bg-amber-50/50 dark:bg-amber-950/20'
          )}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {complianceGate.canSubmit ? (
                <ShieldCheck className="size-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="size-5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  NOC &amp; Compliance Verification Gate
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {complianceGate.canSubmit
                    ? 'Both NOC and Passport are verified and valid. Ready for embassy submission once checklist reaches 100%.'
                    : 'Hard gate active: both NOC and Passport must be Verified and non-expired before moving to Submitted.'}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      complianceGate.noc.status === 'VERIFIED'
                        ? 'success'
                        : complianceGate.noc.status === 'PENDING'
                          ? 'warning'
                          : 'danger'
                    }
                    className="text-[11px]"
                  >
                    NOC: {complianceGate.noc.status}
                  </Badge>
                  <Badge
                    variant={
                      complianceGate.passport.status === 'VERIFIED'
                        ? 'success'
                        : complianceGate.passport.status === 'PENDING'
                          ? 'warning'
                          : 'danger'
                    }
                    className="text-[11px]"
                  >
                    Passport: {complianceGate.passport.status}
                  </Badge>
                  <Badge
                    variant={
                      complianceGate.englishTest.status === 'VERIFIED'
                        ? 'success'
                        : complianceGate.englishTest.status === 'MISSING'
                          ? 'slate'
                          : 'warning'
                    }
                    className="text-[11px]"
                  >
                    English Test: {complianceGate.englishTest.status}
                  </Badge>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {visaCase.studentId && (
                <Button size="sm" variant="outline" asChild className="gap-1.5 text-xs">
                  <Link to={`/students/${visaCase.studentId}?tab=documents`}>
                    <FolderKanban className="size-3.5" /> Open Student Documents
                  </Link>
                </Button>
              )}
              {isSuperAdmin && isComplianceBlocked && visaCase.overallStatus === 'in_progress' && checklistEval.isComplete && (
                <Button
                  size="sm"
                  variant="destructive"
                  className="text-xs"
                  onClick={() => {
                    setOverrideReason('')
                    setOverrideDialogOpen(true)
                  }}
                >
                  Super Admin Override
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Stepper Card */}
      <Card className="p-6 md:p-8 border-border/70 shadow-sm bg-card/60 backdrop-blur">
        <h2 className="text-sm font-bold text-foreground mb-6 uppercase tracking-wider">Visa Checklist Timeline</h2>
        <Stepper
          steps={steps}
          currentStepKey={currentStepKey}
          terminalSteps={terminalSteps}
          activeTerminalKey={activeTerminalKey}
          stepDates={stepDates}
          orientation="horizontal"
        />
      </Card>

      {/* Main Grid Detail Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Checklist Details + Actions */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-5 border-border/70 shadow-sm">
            <div className="flex items-start justify-between border-b border-border/60 pb-4 mb-4">
              <div>
                <h3 className="font-bold text-lg text-foreground">Manual Checklist Steps</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Check off every required step manually (or toggle N/A for country-specific steps). 100% completion is required before marking as Submitted.
                </p>
              </div>
              {!isChecklistInteractive && (
                <Badge variant="slate" className="gap-1 shrink-0">
                  <Lock className="size-3" />
                  {visaCase.overallStatus === 'not_started' ? 'Locked — Start Processing' : 'Locked'}
                </Badge>
              )}
            </div>

            {!isChecklistInteractive && visaCase.overallStatus === 'not_started' && (
              <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                Checklist items are locked until status is moved to <strong>In Progress</strong>. Click <strong>Start Visa Processing</strong> above to begin.
              </div>
            )}

            <div className="space-y-3">
              {checklistEval.items.map((item) => {
                const isDone = item.completed
                const isNa = item.na
                return (
                  <div
                    key={item.step}
                    className={cn(
                      'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border p-4 transition-colors',
                      isDone
                        ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/15'
                        : isNa
                          ? 'border-border bg-muted/40'
                          : 'border-border/60'
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={isDone}
                        disabled={!isChecklistInteractive || isNa || updateChecklistMutation.isPending}
                        onCheckedChange={(checked) =>
                          handleToggleChecklistItem(item, { completed: Boolean(checked), na: false })
                        }
                        className="mt-0.5"
                      />
                      <div>
                        <p className={cn('text-sm font-semibold', isNa && 'line-through text-muted-foreground')}>
                          {item.label || visaStepLabels[item.step as VisaStep] || item.step}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {isDone
                            ? `Completed${item.completedAt ? ` on ${new Date(item.completedAt).toLocaleDateString()}` : ''}`
                            : isNa
                              ? 'Marked Not Applicable (N/A) for this country'
                              : visaStepDescriptions[item.step as VisaStep] || 'Pending manual verification'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isDone ? (
                        <Badge variant="success" className="text-[10px] gap-1">
                          <CheckCircle2 className="size-3" /> Completed
                        </Badge>
                      ) : isNa ? (
                        <Badge variant="slate" className="text-[10px]">N/A</Badge>
                      ) : visaCase.overallStatus === 'in_progress' ? (
                        <Badge variant="info" className="text-[10px] gap-1">
                          <Clock className="size-3" /> Pending
                        </Badge>
                      ) : (
                        <Badge variant="slate" className="text-[10px] gap-1">
                          <Circle className="size-3" /> Locked
                        </Badge>
                      )}
                      {canManage && (
                        <Button
                          type="button"
                          size="sm"
                          variant={isNa ? 'secondary' : 'outline'}
                          className="h-7 px-2 text-[11px]"
                          disabled={!isChecklistInteractive || updateChecklistMutation.isPending}
                          onClick={() => handleToggleChecklistItem(item, { na: !isNa, completed: false })}
                        >
                          {isNa ? 'Undo N/A' : 'Mark N/A'}
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>

        {/* Sidebar - Student Info & Timeline */}
        <div className="space-y-6">
          {/* Student Card */}
          {student && (
            <Card className="p-5 border-border/70 shadow-sm space-y-4">
              <h3 className="font-bold text-sm text-foreground uppercase tracking-wider">Student Information</h3>
              <div className="flex items-center gap-3">
                <PersonAvatar name={student.name} color={student.photoColor} className="size-11" />
                <div>
                  <Link to={`/students/${student.id}`} className="text-sm font-bold text-brand-600 hover:underline">
                    {student.name}
                  </Link>
                  <p className="text-xs text-muted-foreground font-tabular">{student.studentId}</p>
                </div>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="size-7 rounded-full bg-secondary flex items-center justify-center shrink-0">
                    <Mail className="size-3.5 text-muted-foreground" />
                  </div>
                  <a href={`mailto:${student.email}`} className="font-medium text-foreground hover:underline font-tabular truncate">
                    {student.email}
                  </a>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="size-7 rounded-full bg-secondary flex items-center justify-center shrink-0">
                    <Phone className="size-3.5 text-muted-foreground" />
                  </div>
                  <a href={`tel:${student.phone}`} className="font-medium text-foreground hover:underline font-tabular">
                    {student.phone}
                  </a>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="size-7 rounded-full bg-secondary flex items-center justify-center shrink-0">
                    <MapPin className="size-3.5 text-muted-foreground" />
                  </div>
                  <span className="text-muted-foreground">{student.address}</span>
                </div>
              </div>
            </Card>
          )}

          {/* Timeline Log */}
          <Card className="p-5 border-border/70 shadow-sm space-y-3.5">
            <h3 className="font-bold text-sm text-foreground uppercase tracking-wider">Completion Timeline</h3>
            {completedSteps.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No steps completed yet.</p>
            ) : (
              <div className="space-y-3">
                {completedSteps.map((item) => (
                  <div key={item.step} className="flex items-start gap-3">
                    <div className="mt-1 size-2 rounded-full bg-emerald-500 shrink-0" />
                    <div>
                      <p className="text-sm font-medium">{visaStepLabels[item.step]}</p>
                      <p className="text-[11px] text-muted-foreground font-tabular">{item.completedDate}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* University Info */}
          <Card className="p-5 border-border/70 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-sm text-foreground uppercase tracking-wider">University Details</h3>
              {canManage && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs gap-1"
                  onClick={() => setEditPlacementOpen(true)}
                >
                  <Pencil className="size-3" /> Edit
                </Button>
              )}
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2">
                <GraduationCap className="size-4 text-muted-foreground shrink-0" />
                <span className="font-semibold text-foreground">{visaCase.universityName}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="size-4 text-muted-foreground shrink-0" />
                <span className="text-muted-foreground">{getCountryFlag(visaCase.countryName)} {visaCase.countryName}</span>
              </div>
              {!isMockMode() && apiVisaCase?.application?.course?.name && (
                <div className="flex items-center gap-2">
                  <BookOpen className="size-4 text-muted-foreground shrink-0" />
                  <span className="text-foreground">{apiVisaCase.application.course.name}</span>
                </div>
              )}
              {!isMockMode() && (
                <div className="flex items-center gap-2">
                  <DollarSign className="size-4 text-muted-foreground shrink-0" />
                  <span className="font-medium text-foreground font-tabular">
                    {(() => {
                      const fee = resolveEffectiveTuitionFee(
                        apiVisaCase?.application?.tuitionFee,
                        apiVisaCase?.application?.course?.tuitionFee,
                        0
                      )
                      return fee > 0
                        ? `${formatCountryTuition(fee, visaCase.countryName)} / yr (${getCountryCurrency(visaCase.countryName).code})`
                        : '—'
                    })()}
                  </span>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* Official Visa Refusal Dialog */}
      <VisaRefusalDialog
        open={refusalDialogOpen}
        onOpenChange={setRefusalDialogOpen}
        studentName={student?.name}
        countryName={visaCase?.countryName}
        onConfirm={handleConfirmRefusal}
        isSubmitting={changeVisaStatusMutation.isPending}
      />

      {/* Super Admin Audited Compliance Gate Override Dialog */}
      <Dialog open={overrideDialogOpen} onOpenChange={setOverrideDialogOpen}>
        <DialogContent className="max-w-md">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!overrideReason.trim()) return
              handleStatusChange('submitted', undefined, {
                overrideComplianceGate: true,
                overrideReason: overrideReason.trim(),
              })
              setOverrideDialogOpen(false)
              setOverrideReason('')
            }}
          >
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <ShieldAlert className="size-4" />
                Super Admin Compliance Override
              </DialogTitle>
              <DialogDescription>
                Bypassing the mandatory NOC / Passport gate will be permanently recorded in the Audit Log. Use only for approved edge cases (e.g., onshore transfers where Nepal MoEST NOC does not apply).
              </DialogDescription>
            </DialogHeader>
            {complianceGate && complianceGate.blockers.length > 0 && (
              <div className="my-2 rounded-md border border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-xs text-amber-900 dark:text-amber-300 space-y-1">
                {complianceGate.blockers.map((b, i) => (
                  <p key={i}>• {b}</p>
                ))}
              </div>
            )}
            <div className="py-2">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Mandatory Override Reason *
              </label>
              <textarea
                rows={3}
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Onshore Australia transfer — Nepal MoEST NOC not required"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOverrideDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={!overrideReason.trim() || changeVisaStatusMutation.isPending}>
                Confirm Override &amp; Submit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <EditPlacementDialog
        open={editPlacementOpen}
        onOpenChange={setEditPlacementOpen}
        title="Edit Visa Country, University, Course & Fee"
        initialCountryName={visaCase.countryName}
        initialUniversityId={apiVisaCase?.application?.universityId ?? apiVisaCase?.application?.university?.id ?? null}
        initialCourseId={apiVisaCase?.application?.courseId ?? apiVisaCase?.application?.course?.id ?? null}
        initialTuitionFee={
          !isMockMode()
            ? resolveEffectiveTuitionFee(
                apiVisaCase?.application?.tuitionFee,
                apiVisaCase?.application?.course?.tuitionFee,
                0
              ) || null
            : null
        }
        isPending={updateVisaCaseMutation.isPending}
        onSave={async (values) => {
          if (isMockMode()) {
            toast.success('Updated in mock preview')
            setEditPlacementOpen(false)
            return
          }
          await updateVisaCaseMutation.mutateAsync({
            id: visaCase.id,
            body: {
              country: values.countryName || undefined,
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
