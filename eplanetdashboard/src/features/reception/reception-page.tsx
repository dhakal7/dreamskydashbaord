import { useMemo, useState } from 'react'
import dayjs from 'dayjs'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { CalendarDays, Clock, UserPlus, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState } from '@/components/shared/empty-state'
import { PersonAvatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { appointmentStatusMeta, PriorityBadge } from '@/components/shared/status-badges'
import { useAuthStore } from '@/store/auth-store'
import { hasPermission } from '@/lib/rbac'
import { visibleAppointments, visibleFollowUps } from '@/lib/data-visibility'
import { useAppointmentsStore } from '@/features/appointments/store'
import { useAppointments } from '@/hooks/use-appointments'
import { useChangeAppointmentStatus } from '@/hooks/use-appointments'
import { useFollowUps } from '@/hooks/use-followups'
import { useFollowUpsStore } from '@/features/followups/store'
import { isMockMode } from '@/lib/api-client'
import { LeadFormDialog } from '@/features/leads/components/lead-form-dialog'
import type { Appointment, AppointmentStatus, FollowUp } from '@/types'

import { FeeManagementPanel } from './components/fee-management-panel'

export default function ReceptionPage() {
  const currentUser = useAuthStore((s) => s.currentUser)
  const allAppointments = useAppointmentsStore((s) => s.appointments)
  const updateAppointment = useAppointmentsStore((s) => s.updateAppointment)
  const changeStatusApi = useChangeAppointmentStatus()
  const allMockFollowUps = useFollowUpsStore((s) => s.followUps)
  const [leadDialogOpen, setLeadDialogOpen] = useState(false)

  // Live mode: fetch today's appointments from the API
  const counselorScope = currentUser.role === 'counselor' ? (currentUser.linkedId || undefined) : undefined
  const { data: apiAppointments } = useAppointments({ counselorId: counselorScope, limit: 500 })

  // Live mode: fetch recent follow-ups from the API
  const {
    data: apiFollowUps,
    isLoading: isFollowUpsLoading,
    isError: isFollowUpsError,
    error: followUpsError,
    refetch: refetchFollowUps,
  } = useFollowUps({
    authorId: counselorScope,
    limit: 200,
  })

  const liveAppointments: Appointment[] = !isMockMode()
    ? (apiAppointments?.appointments ?? []).map((a) => ({
        id: a.id,
        title: `${(a.type ?? 'Appointment').replace(/_/g, ' ')} — ${a.student ? `${a.student.firstName} ${a.student.lastName}` : 'Student'}`,
        studentId: a.studentId,
        studentName: a.student ? `${a.student.firstName} ${a.student.lastName}` : 'Unknown Student',
        counselorId: a.counselorId ?? '',
        counselorName: a.counselor ? `${a.counselor.firstName} ${a.counselor.lastName}` : 'Counselor',
        counselorIds: a.counselorId ? [a.counselorId] : [],
        counselorNames: a.counselor ? [`${a.counselor.firstName} ${a.counselor.lastName}`] : [],
        type: (a.type?.toLowerCase() as Appointment['type']) ?? 'counseling',
        status: (a.status?.toLowerCase() as AppointmentStatus) ?? 'scheduled',
        start: a.datetime,
        end: new Date(new Date(a.datetime).getTime() + (a.durationMin ?? 30) * 60000).toISOString(),
        location: (a.meetingMode?.toLowerCase() as Appointment['location']) ?? 'branch_office',
      }))
    : allAppointments

  const liveFollowUps: FollowUp[] = useMemo(() => {
    if (isMockMode()) {
      return allMockFollowUps
    }
    return (apiFollowUps?.followUps ?? []).map((f) => {
      const studentName = f.student
        ? `${f.student.firstName} ${f.student.lastName}`.trim()
        : 'Student'
      const counselorName = f.author
        ? `${f.author.firstName} ${f.author.lastName}`.trim()
        : 'Counselor'
      const dueDate = f.nextFollowUpAt
        ? dayjs(f.nextFollowUpAt).format('YYYY-MM-DD')
        : dayjs(f.createdAt).format('YYYY-MM-DD')
      const dueTime = f.nextFollowUpAt
        ? dayjs(f.nextFollowUpAt).format('h:mm A')
        : dayjs(f.createdAt).format('h:mm A')
      const isPending = f.nextFollowUpAt
        ? dayjs(f.nextFollowUpAt).isSame(dayjs(), 'day') || dayjs(f.nextFollowUpAt).isAfter(dayjs())
        : false

      return {
        id: f.id,
        studentId: f.studentId,
        studentName,
        counselorId: f.authorId ?? '',
        counselorName,
        reminder: f.content || 'Follow-up reminder',
        priority: 'medium' as FollowUp['priority'],
        status: (isPending ? 'pending' : 'completed') as FollowUp['status'],
        date: dueDate,
        time: dueTime,
        channel: (f.channel?.toLowerCase() as FollowUp['channel']) ?? 'call',
        notes: '',
      }
    })
  }, [apiFollowUps, allMockFollowUps])

  const todayStr = dayjs().format('YYYY-MM-DD')

  const todaysAppointments = useMemo(() => {
    return visibleAppointments(currentUser, liveAppointments, { verifiedBranchScopedApi: !isMockMode() })
      .filter((a) => dayjs(a.start).format('YYYY-MM-DD') === todayStr)
      .sort((a, b) => dayjs(a.start).valueOf() - dayjs(b.start).valueOf())
  }, [currentUser, liveAppointments, todayStr])

  const todaysFollowUps = useMemo(() => {
    return visibleFollowUps(currentUser, liveFollowUps, { verifiedBranchScopedApi: !isMockMode() })
      .filter((f) => f.date === todayStr && f.status === 'pending')
      .sort((a, b) => a.time.localeCompare(b.time))
  }, [currentUser, liveFollowUps, todayStr])

  function handleCheckIn(appt: { id: string; status: AppointmentStatus; studentName: string }) {
    // Backend only supports SCHEDULED → COMPLETED / CANCELLED / NO_SHOW,
    // so in live mode a check-in marks the appointment as completed.
    if (!isMockMode()) {
      if (appt.status === 'scheduled') {
        changeStatusApi.mutate({ id: appt.id, status: 'COMPLETED' }, {
          onSuccess: () => toast.success(`${appt.studentName} checked in & completed`),
          onError: () => toast.error('Failed to update appointment status'),
        })
      }
    } else if (appt.status === 'scheduled') {
      updateAppointment(appt.id, { status: 'confirmed' })
      toast.success(`${appt.studentName} checked in`)
    } else if (appt.status === 'confirmed') {
      updateAppointment(appt.id, { status: 'completed' })
      toast.success(`Appointment with ${appt.studentName} completed`)
    }
  }

  if (!hasPermission(currentUser.role, 'appointments.view')) {
    return <Navigate to="/unauthorized" replace />
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reception"
        description="Walk-in desk — appointments, check-ins, fee collections, and new leads."
      />

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr] xl:items-start">
        {/* ── Left: Today's Appointments ──────────────────────────────── */}
        <Card className="h-full">
          <CardHeader className="px-4 pb-2 pt-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CalendarDays className="size-4 text-muted-foreground" />
              Today's Appointments
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {todaysAppointments.length} scheduled for today
            </p>
          </CardHeader>
          <CardContent className="space-y-2 px-4 pb-4">
            {todaysAppointments.length === 0 && (
              <EmptyState
                icon={CalendarDays}
                title="No appointments today"
                description="Nothing scheduled — ready for walk-ins."
                className="py-10"
              />
            )}
            {todaysAppointments.map((a) => {
              const meta = appointmentStatusMeta[a.status as AppointmentStatus] ?? appointmentStatusMeta.scheduled
              const canCheckIn = a.status === 'scheduled' || a.status === 'confirmed'
              return (
                <div
                  key={a.id}
                  className="flex items-center gap-3 rounded-lg border border-border/70 p-3 transition-colors hover:bg-accent/40"
                >
                  <PersonAvatar name={a.studentName} className="size-8" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{a.studentName}</p>
                    <p className="truncate text-xs text-muted-foreground capitalize">
                      {a.type.replace('_', ' ')} · {a.counselorName}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="flex items-center gap-1 text-xs font-medium font-tabular text-muted-foreground">
                      <Clock className="size-3" />
                      {dayjs(a.start).format('h:mm A')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={meta.variant} className="text-[10px] py-0">
                        {meta.label}
                      </Badge>
                      {canCheckIn && (
                        <Button
                          size="sm"
                          variant={a.status === 'scheduled' ? 'default' : 'outline'}
                          className="h-6 gap-1 text-[10px]"
                          onClick={() => handleCheckIn(a)}
                        >
                          <CheckCircle2 className="size-3" />
                          {a.status === 'scheduled' ? 'Check In' : 'Done'}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>

        {/* ── Right column ────────────────────────────────────────────── */}
        <div className="space-y-4">
          {/* Quick Walk-in */}
          <Card>
            <CardHeader className="px-4 pb-2 pt-4">
              <CardTitle className="flex items-center gap-2 text-sm">
                <UserPlus className="size-4 text-muted-foreground" />
                New Walk-in
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <p className="text-xs text-muted-foreground mb-3">
                Register a new visitor as a lead with multi-country selection.
              </p>
              <Button className="w-full gap-1.5" onClick={() => setLeadDialogOpen(true)}>
                <UserPlus className="size-3.5" />
                Capture Walk-in
              </Button>
            </CardContent>
          </Card>

          {/* Today's Follow-ups */}
          <Card className="h-full">
            <CardHeader className="px-4 pb-2 pt-4">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Clock className="size-4 text-muted-foreground" />
                Today's Follow-ups
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                {!isMockMode() && isFollowUpsLoading
                  ? 'Loading follow-ups...'
                  : `${todaysFollowUps.length} pending`}
              </p>
            </CardHeader>
            <CardContent className="space-y-2 px-4 pb-4">
              {!isMockMode() && isFollowUpsLoading && (
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-3 rounded-lg border border-border/70 p-2.5 animate-pulse">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="h-3 w-28 rounded bg-muted" />
                        <div className="h-2.5 w-40 rounded bg-muted" />
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <div className="h-2.5 w-12 rounded bg-muted" />
                        <div className="h-4 w-14 rounded bg-muted" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!isMockMode() && isFollowUpsError && (
                <div className="rounded-lg border border-danger/40 bg-danger/5 p-3">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="size-4 text-danger shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="text-xs font-semibold text-danger">Failed to load follow-ups</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {followUpsError instanceof Error ? followUpsError.message : 'Unable to reach server'}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => refetchFollowUps()}
                        className="mt-2 h-6 gap-1 text-[10px]"
                      >
                        <RefreshCw className="size-2.5" /> Retry
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {(!(!isMockMode() && (isFollowUpsLoading || isFollowUpsError))) && todaysFollowUps.length === 0 && (
                <EmptyState
                  icon={CalendarDays}
                  title="All clear"
                  description="No follow-ups pending for today."
                  className="py-8"
                />
              )}

              {(!(!isMockMode() && (isFollowUpsLoading || isFollowUpsError))) &&
                todaysFollowUps.slice(0, 8).map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center gap-3 rounded-lg border border-border/70 p-2.5 transition-colors hover:bg-accent/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{f.studentName}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{f.reminder}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-[11px] font-medium font-tabular text-muted-foreground">
                        {f.time}
                      </span>
                      <PriorityBadge priority={f.priority} className="text-[9px] py-0" />
                    </div>
                  </div>
                ))}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ── Fee Management Panel for Frontdesk Officers ──────────────── */}
      {hasPermission(currentUser.role, 'fees.view') && <FeeManagementPanel />}

      <LeadFormDialog open={leadDialogOpen} onOpenChange={setLeadDialogOpen} />
    </div>
  )
}
