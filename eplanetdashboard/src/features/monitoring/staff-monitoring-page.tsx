import { Fragment, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import {
  Activity,
  AlertTriangle,
  Award,
  Bell,
  BellRing,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  MailCheck,
  PhoneCall,
  RefreshCw,
  Search,
  Send,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/page-header'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  dashboardApi,
  type AdminMonitoringData,
  type OverdueTask,
  type StaffDailyWorkMember,
  type StaffDailyWorkResponse,
  type StaffPerformanceMember,
  type StaffPerformanceResponse,
  type StaffReminderOverviewResponse,
} from '@/api/dashboard-api'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { notificationKeys } from '@/hooks/use-notifications'
import { useCounselors } from '@/hooks/use-counselors'
import { useAuthStore } from '@/store/auth-store'
import { studentApi } from '@/api/student-api'
import { studentKeys } from '@/hooks/use-students'
import { exportCsv } from '@/lib/export'
import { cn } from '@/lib/utils'

dayjs.extend(relativeTime)

const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000

function getNptTodayStr(offsetDays = 0): string {
  const target = new Date(Date.now() + NPT_OFFSET_MS + offsetDays * 24 * 60 * 60 * 1000)
  return target.toISOString().slice(0, 10)
}

const ROLE_LABELS: Record<string, string> = {
  ALL: 'All Staff Roles',
  FRONT_DESK: 'Front Desk',
  COUNSELOR: 'Counselor',
  TEACHER: 'Teacher',
  BRANCH_ADMIN: 'Branch Admin',
  REFERRAL_AGENT: 'Referral Agent',
}

function getTierConfig(tier: StaffPerformanceMember['tier']) {
  switch (tier) {
    case 'EXCELLENT':
      return { label: 'Excellent', variant: 'success' as const, barColor: '#10b981' }
    case 'GOOD':
      return { label: 'Good', variant: 'info' as const, barColor: '#3b82f6' }
    case 'NEEDS_ATTENTION':
      return { label: 'Needs Attention', variant: 'warning' as const, barColor: '#f59e0b' }
    case 'AT_RISK':
    default:
      return { label: 'At Risk', variant: 'danger' as const, barColor: '#ef4444' }
  }
}

function getDailyStatusBadge(status: StaffDailyWorkMember['status']) {
  if (status === 'ACTIVE') {
    return <Badge variant="success" dot>Active</Badge>
  }
  if (status === 'NEEDS_ATTENTION') {
    return <Badge variant="warning" dot>Needs Attention</Badge>
  }
  if (status === 'ONLINE_NO_TASKS') {
    return <Badge variant="info" dot>Online (No Tasks Yet)</Badge>
  }
  return <Badge variant="danger" dot>No Activity</Badge>
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function getReminderEmailStatusBadge(status: string) {
  if (status === 'SENT') {
    return <Badge variant="success">Sent</Badge>
  }
  if (status === 'SKIPPED_INVALID_EMAIL') {
    return <Badge variant="warning">No Real Email</Badge>
  }
  if (status === 'SKIPPED_SMTP_NOT_CONFIGURED') {
    return <Badge variant="secondary">SMTP Off</Badge>
  }
  if (status === 'FAILED') {
    return <Badge variant="danger">Failed</Badge>
  }
  return <Badge variant="outline">{status}</Badge>
}

function getOverdueTaskTypeLabel(type: string) {
  switch (type) {
    case 'OVERDUE_FOLLOW_UP':
      return 'Missed Follow-up'
    case 'UNPROCESSED_NEW_LEAD':
      return 'Unprocessed Lead'
    case 'INACTIVE_ASSIGNED_LEAD':
      return 'Inactive Assigned Lead'
    case 'MISSED_APPOINTMENT':
      return 'Missed Appointment'
    case 'MISSED_CLASS_ATTENDANCE':
      return 'Missed Attendance'
    default:
      return type
  }
}

export default function StaffMonitoringPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const currentUser = useAuthStore((s) => s.currentUser)
  const isSuperAdmin = currentUser.role === 'super_admin'
  const [searchParams, setSearchParams] = useSearchParams()

  const activeTabParam = searchParams.get('tab')
  const activeTab =
    activeTabParam === 'alerts' ||
    activeTabParam === 'performance' ||
    activeTabParam === 'daily' ||
    activeTabParam === 'reminders'
      ? activeTabParam
      : 'daily'

  const setTab = (next: string) => {
    setSearchParams({ tab: next }, { replace: true })
  }

  // Daily Work state
  const [dailyDate, setDailyDate] = useState<string>(() => getNptTodayStr(0))
  const [dailyRole, setDailyRole] = useState<string>('ALL')
  const [dailyStatusFilter, setDailyStatusFilter] = useState<string>('ALL')
  const [dailySearch, setDailySearch] = useState<string>('')
  const [expandedStaffId, setExpandedStaffId] = useState<string | null>(null)

  // Performance state
  const [perfRange, setPerfRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d')
  const [perfRole, setPerfRole] = useState<string>('ALL')
  const [perfSearch, setPerfSearch] = useState<string>('')

  // Alerts state
  const [alertTypeFilter, setAlertTypeFilter] = useState<string>('ALL')
  const [alertStaffFilter, setAlertStaffFilter] = useState<string>('ALL')
  const [alertSearch, setAlertSearch] = useState<string>('')
  const [nudgedTaskIds, setNudgedTaskIds] = useState<Record<string, boolean>>({})
  const [reassignTask, setReassignTask] = useState<OverdueTask | null>(null)
  const [selectedCounselorId, setSelectedCounselorId] = useState<string>('')

  const { data: counselors = [] } = useCounselors(Boolean(reassignTask))

  const nudgeMutation = useMutation({
    mutationFn: async (task: OverdueTask) => {
      return dashboardApi.nudgeStaff({
        staffUserId: task.responsibleEmployeeId,
        branchId: task.branchId,
        studentId: task.studentId || null,
        classId: task.classId || null,
        studentName: task.studentName,
        taskType: task.type,
        message: `Admin reminder: Please follow up on ${task.studentName} (${task.description})`,
      })
    },
    onSuccess: (res, task) => {
      setNudgedTaskIds((prev) => ({ ...prev, [task.id]: true }))
      toast.success(`Reminder sent to ${res.recipients.map((r) => r.name).join(', ')}`)
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Unable to send reminder')
    },
  })

  const reassignMutation = useMutation({
    mutationFn: async ({ studentId, counselorId }: { studentId: string; counselorId: string }) => {
      return studentApi.assignCounselor(studentId, counselorId)
    },
    onSuccess: () => {
      toast.success('Lead reassigned successfully')
      setReassignTask(null)
      setSelectedCounselorId('')
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: studentKeys.all })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to reassign lead')
    },
  })

  const dailyQuery = useQuery<StaffDailyWorkResponse>({
    queryKey: ['dashboard', 'staff-daily-work', { date: dailyDate, role: dailyRole }],
    queryFn: () =>
      dashboardApi.getStaffDailyWork({
        date: dailyDate,
        role: dailyRole !== 'ALL' ? dailyRole : undefined,
      }),
  })

  const performanceQuery = useQuery<StaffPerformanceResponse>({
    queryKey: ['dashboard', 'staff-performance', { range: perfRange, role: perfRole }],
    queryFn: () =>
      dashboardApi.getStaffPerformance({
        range: perfRange,
        role: perfRole !== 'ALL' ? perfRole : undefined,
      }),
  })

  const monitoringQuery = useQuery<AdminMonitoringData>({
    queryKey: ['dashboard', 'admin-monitoring'],
    queryFn: () => dashboardApi.getAdminMonitoring(),
    refetchInterval: 30_000,
  })

  const remindersQuery = useQuery<StaffReminderOverviewResponse>({
    queryKey: ['dashboard', 'staff-reminders'],
    queryFn: () => dashboardApi.getStaffReminders(),
  })

  const toggleReminderMutation = useMutation({
    mutationFn: (enabled: boolean) => dashboardApi.updateStaffReminderConfig({ enabled }),
    onSuccess: (cfg) => {
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'staff-reminders'] })
      toast.success(`Automatic staff reminders ${cfg.enabled ? 'enabled' : 'paused'}`)
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to update auto-reminder setting')
    },
  })

  const sendRemindersNowMutation = useMutation({
    mutationFn: () => dashboardApi.triggerStaffRemindersNow(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'staff-reminders'] })
      queryClient.invalidateQueries({ queryKey: notificationKeys.all })
      if (res.remindedCount > 0) {
        toast.success(`Sent ${res.remindedCount} reminder(s) (${res.emailsSent} email(s) delivered)`)
      } else {
        toast.info('All targeted staff already logged work today or have zero pending items')
      }
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to send staff reminders')
    },
  })

  const scanAlertsMutation = useMutation({
    mutationFn: () => dashboardApi.scanOverdueAlerts(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.all })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      if (res.alertsCreated > 0) {
        toast.success(`Sent ${res.alertsCreated} new overdue alert(s) to Admin notifications`)
      } else {
        toast.info('Scan complete — all current overdue tasks have already been alerted today')
      }
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to scan overdue tasks')
    },
  })

  const handleRefreshAll = () => {
    void Promise.all([
      dailyQuery.refetch(),
      performanceQuery.refetch(),
      monitoringQuery.refetch(),
      remindersQuery.refetch(),
    ])
  }

  const isAnyFetching =
    dailyQuery.isFetching || performanceQuery.isFetching || monitoringQuery.isFetching || remindersQuery.isFetching

  const filteredDailyStaff = useMemo(() => {
    const list = dailyQuery.data?.staff || []
    return list.filter((s) => {
      if (dailyStatusFilter !== 'ALL' && s.status !== dailyStatusFilter) return false
      if (dailySearch.trim()) {
        const q = dailySearch.trim().toLowerCase()
        return (
          s.name.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          (ROLE_LABELS[s.role] || s.role).toLowerCase().includes(q) ||
          (s.branchName || '').toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [dailyQuery.data?.staff, dailyStatusFilter, dailySearch])

  const filteredPerformanceStaff = useMemo(() => {
    const list = performanceQuery.data?.staff || []
    if (!perfSearch.trim()) return list
    const q = perfSearch.trim().toLowerCase()
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (ROLE_LABELS[s.role] || s.role).toLowerCase().includes(q) ||
        (s.branchName || '').toLowerCase().includes(q)
    )
  }, [performanceQuery.data?.staff, perfSearch])

  const alertStaffOptions = useMemo(() => {
    const set = new Set<string>()
    for (const t of monitoringQuery.data?.overdueTasks || []) {
      if (t.responsibleEmployee) set.add(t.responsibleEmployee)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [monitoringQuery.data?.overdueTasks])

  const filteredOverdueTasks = useMemo(() => {
    const list = monitoringQuery.data?.overdueTasks || []
    return list.filter((t) => {
      if (alertTypeFilter !== 'ALL' && t.type !== alertTypeFilter) return false
      if (alertStaffFilter !== 'ALL' && t.responsibleEmployee !== alertStaffFilter) return false
      if (alertSearch.trim()) {
        const q = alertSearch.trim().toLowerCase()
        return (
          t.studentName.toLowerCase().includes(q) ||
          t.responsibleEmployee.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [monitoringQuery.data?.overdueTasks, alertTypeFilter, alertStaffFilter, alertSearch])

  const handleExportDailyCsv = () => {
    if (!filteredDailyStaff.length) {
      toast.info('No staff daily records to export')
      return
    }
    exportCsv(
      `staff-daily-work-${dailyDate}.csv`,
      filteredDailyStaff.map((s) => ({
        Name: s.name,
        Role: ROLE_LABELS[s.role] || s.role,
        Branch: s.branchName || 'Global',
        Status: s.status,
        LeadsCreated: s.metrics.leadsCreated,
        FollowUpsLogged: s.metrics.followUpsLogged,
        StageUpdates: s.metrics.stageUpdates,
        AppointmentsCompleted: s.metrics.appointmentsCompleted,
        DocumentsProcessed: s.metrics.documentsProcessed,
        PaymentsRecorded: s.metrics.paymentsRecorded,
        FeesCollectedNPR: s.metrics.feesCollectedAmount,
        ClassesMarkedToday: s.metrics.classesMarkedToday,
        MaterialsPosted: s.metrics.classContentCreated,
        TotalActions: s.metrics.totalActions,
        OpenOverdueTasks: s.overdueCount,
        LastActivity: s.lastActivityAt ? dayjs(s.lastActivityAt).format('YYYY-MM-DD HH:mm') : 'None',
      }))
    )
    toast.success('Daily work report downloaded')
  }

  const handleExportPerformanceCsv = () => {
    if (!filteredPerformanceStaff.length) {
      toast.info('No staff performance records to export')
      return
    }
    exportCsv(
      `staff-performance-${perfRange}.csv`,
      filteredPerformanceStaff.map((s) => ({
        Name: s.name,
        Role: ROLE_LABELS[s.role] || s.role,
        Branch: s.branchName || 'Global',
        Score: s.score,
        Tier: s.tier,
        LeadsHandled: s.leadsHandled,
        ConvertedStudents: s.convertedStudents,
        ConversionRatePct: s.conversionRate,
        FollowUpsLogged: s.followUpsLogged,
        AppointmentsCompleted: s.appointmentsCompleted,
        AppointmentsMissed: s.appointmentsMissed,
        DocumentsProcessed: s.documentsProcessed,
        PaymentsRecorded: s.paymentsRecorded,
        FeesCollectedNPR: s.feesCollectedAmount,
        AttendanceSessionsMarked: s.attendanceSessionsMarked,
        AvgClassAttendancePct: s.avgClassAttendancePct,
        OpenOverdueTasks: s.overdueCount,
      }))
    )
    toast.success('Performance report downloaded')
  }

  const handleOpenOverdueTarget = (task: OverdueTask) => {
    if (task.type === 'MISSED_CLASS_ATTENDANCE' && task.classId) {
      navigate(`/classes/${task.classId}`)
    } else if (task.studentId) {
      navigate(`/students/${task.studentId}`)
    }
  }

  const perfChartData = useMemo(() => {
    return filteredPerformanceStaff.slice(0, 12).map((s) => ({
      name: s.name.split(' ')[0] || s.name,
      fullName: s.name,
      role: ROLE_LABELS[s.role] || s.role,
      score: s.score,
      tier: s.tier,
    }))
  }, [filteredPerformanceStaff])

  const dailySummary = dailyQuery.data?.summary
  const perfSummary = performanceQuery.data?.summary

  return (
    <div className="space-y-5">
      <PageHeader
        title="Staff Monitoring & Performance"
        description="Track every staff member's daily work, overall performance scorecard, and missed-task alerts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="default"
              size="sm"
              onClick={() => scanAlertsMutation.mutate()}
              disabled={scanAlertsMutation.isPending}
              className="gap-1.5"
            >
              {scanAlertsMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <BellRing className="size-3.5" />
              )}
              Scan &amp; Notify Alerts
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefreshAll}
              disabled={isAnyFetching}
              className="gap-1.5"
            >
              <RefreshCw className={cn('size-3.5', isAnyFetching && 'animate-spin')} />
              Refresh
            </Button>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setTab}>
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="daily" className="gap-1.5">
            <Activity className="size-3.5" />
            Daily Work Tracker
            {dailySummary && dailySummary.noActivityToday > 0 && (
              <Badge variant="danger" className="ml-1 px-1.5 py-0 text-[10px]">
                {dailySummary.noActivityToday} idle
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="performance" className="gap-1.5">
            <Award className="size-3.5" />
            Staff Performance
          </TabsTrigger>
          <TabsTrigger value="alerts" className="gap-1.5">
            <AlertTriangle className="size-3.5" />
            Missed Tasks &amp; Alerts
            {(monitoringQuery.data?.totalOverdueTasks ?? 0) > 0 && (
              <Badge variant="danger" className="ml-1 px-1.5 py-0 text-[10px]">
                {monitoringQuery.data?.totalOverdueTasks}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="reminders" className="gap-1.5">
            <Mail className="size-3.5" />
            Auto Reminders
            {remindersQuery.data?.config.enabled ? (
              <Badge variant="success" className="ml-1 px-1.5 py-0 text-[10px]">
                ON
              </Badge>
            ) : remindersQuery.data ? (
              <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                OFF
              </Badge>
            ) : null}
          </TabsTrigger>
        </TabsList>

        {/* ══════════════════════════════════════════════════════════════════
            TAB 1: DAILY WORK TRACKER
           ══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="daily" className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Active Staff</span>
                <Users className="size-4 text-emerald-500" />
              </div>
              <p className="mt-1.5 text-2xl font-bold font-tabular">
                {dailySummary ? `${dailySummary.activeToday} / ${dailySummary.totalStaff}` : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Logged activity on {dailyDate}</p>
            </Card>

            <Card
              className={cn(
                'p-4',
                (dailySummary?.noActivityToday ?? 0) > 0 && 'border-rose-300 dark:border-rose-900'
              )}
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Zero Activity</span>
                <UserX className="size-4 text-rose-500" />
              </div>
              <p
                className={cn(
                  'mt-1.5 text-2xl font-bold font-tabular',
                  (dailySummary?.noActivityToday ?? 0) > 0 ? 'text-rose-600 dark:text-rose-400' : ''
                )}
              >
                {dailySummary?.noActivityToday ?? '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Staff with 0 logged actions</p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Actions Logged</span>
                <Activity className="size-4 text-blue-500" />
              </div>
              <p className="mt-1.5 text-2xl font-bold font-tabular">
                {dailySummary?.totalActionsToday ?? '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {dailySummary?.totalFollowUpsToday ?? 0} follow-ups · {dailySummary?.totalLeadsCreatedToday ?? 0} new leads
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Open Overdue Tasks</span>
                <AlertTriangle className="size-4 text-amber-500" />
              </div>
              <p className="mt-1.5 text-2xl font-bold font-tabular text-amber-600 dark:text-amber-400">
                {dailySummary?.totalOverdueTasks ?? '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Fees collected: NPR {(dailySummary?.totalFeesCollectedToday ?? 0).toLocaleString()}
              </p>
            </Card>
          </div>

          <Card className="p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between pb-4 border-b">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  value={dailyDate}
                  onChange={(e) => e.target.value && setDailyDate(e.target.value)}
                  className="h-8 w-38 text-xs"
                  aria-label="Daily work date"
                />
                <Button
                  variant={dailyDate === getNptTodayStr(0) ? 'default' : 'outline'}
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setDailyDate(getNptTodayStr(0))}
                >
                  Today
                </Button>
                <Button
                  variant={dailyDate === getNptTodayStr(-1) ? 'default' : 'outline'}
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setDailyDate(getNptTodayStr(-1))}
                >
                  Yesterday
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search staff name..."
                    value={dailySearch}
                    onChange={(e) => setDailySearch(e.target.value)}
                    className="h-8 pl-8 text-xs"
                  />
                </div>

                <Select value={dailyRole} onValueChange={setDailyRole}>
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <SelectValue placeholder="All Roles" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ROLE_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={dailyStatusFilter} onValueChange={setDailyStatusFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Statuses</SelectItem>
                    <SelectItem value="ACTIVE">Active</SelectItem>
                    <SelectItem value="NEEDS_ATTENTION">Needs Attention</SelectItem>
                    <SelectItem value="ONLINE_NO_TASKS">Online (No Tasks Yet)</SelectItem>
                    <SelectItem value="NO_ACTIVITY">No Activity</SelectItem>
                  </SelectContent>
                </Select>

                <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={handleExportDailyCsv}>
                  <Download className="size-3.5" />
                  CSV
                </Button>
              </div>
            </div>

            {dailyQuery.isLoading ? (
              <div className="flex items-center justify-center py-12 text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" /> Loading staff daily work...
              </div>
            ) : dailyQuery.isError ? (
              <div className="py-10 text-center text-xs text-rose-500">
                Failed to load daily work data. Click Refresh to try again.
              </div>
            ) : filteredDailyStaff.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No active staff match the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-2.5 pr-3 font-medium">Staff Member</th>
                      <th className="px-2 py-2.5 font-medium">Status</th>
                      <th className="px-2 py-2.5 font-medium text-right">Leads</th>
                      <th className="px-2 py-2.5 font-medium text-right">Follow-ups</th>
                      <th className="px-2 py-2.5 font-medium text-right">Appts Done</th>
                      <th className="px-2 py-2.5 font-medium text-right">Docs / Fees</th>
                      <th className="px-2 py-2.5 font-medium text-right">Attendance</th>
                      <th className="px-2 py-2.5 font-medium text-right">Total Actions</th>
                      <th className="px-2 py-2.5 font-medium text-right">Overdue</th>
                      <th className="pl-2 py-2.5 font-medium text-right">Last Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredDailyStaff.map((member) => {
                      const isExpanded = expandedStaffId === member.id
                      const m = member.metrics
                      return (
                        <Fragment key={member.id}>
                          <tr
                            onClick={() => setExpandedStaffId(isExpanded ? null : member.id)}
                            className="cursor-pointer hover:bg-secondary/40 transition-colors"
                          >
                            <td className="py-2.5 pr-3">
                              <div className="flex items-center gap-2">
                                {isExpanded ? (
                                  <ChevronDown className="size-3.5 text-muted-foreground shrink-0" />
                                ) : (
                                  <ChevronRight className="size-3.5 text-muted-foreground shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <p className="font-semibold text-foreground truncate">{member.name}</p>
                                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                      {ROLE_LABELS[member.role] || member.role}
                                    </Badge>
                                    {member.branchName && (
                                      <span className="text-[10px] text-muted-foreground truncate">
                                        {member.branchName}
                                      </span>
                                    )}
                                    {member.hasValidEmail === false && (
                                      <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                                        No Real Email
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-2 py-2.5">{getDailyStatusBadge(member.status)}</td>
                            <td className="px-2 py-2.5 text-right font-tabular font-medium">{m.leadsCreated}</td>
                            <td className="px-2 py-2.5 text-right font-tabular font-medium">{m.followUpsLogged}</td>
                            <td className="px-2 py-2.5 text-right font-tabular font-medium">{m.appointmentsCompleted}</td>
                            <td className="px-2 py-2.5 text-right font-tabular">
                              <span>{m.documentsProcessed} docs</span>
                              {m.paymentsRecorded > 0 && (
                                <span className="block text-[10px] text-emerald-600 dark:text-emerald-400">
                                  NPR {m.feesCollectedAmount.toLocaleString()}
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-2.5 text-right font-tabular">
                              {member.role === 'TEACHER'
                                ? `${m.classesMarkedToday}/${m.activeClassesCount} cls`
                                : m.classesMarkedToday > 0
                                  ? `${m.classesMarkedToday} cls`
                                  : '—'}
                            </td>
                            <td className="px-2 py-2.5 text-right font-tabular font-bold text-foreground">
                              {m.totalActions}
                            </td>
                            <td className="px-2 py-2.5 text-right font-tabular">
                              {member.overdueCount > 0 ? (
                                <Badge variant="danger" className="text-[10px] px-1.5 py-0">
                                  {member.overdueCount}
                                </Badge>
                              ) : member.teamOverdueCount > 0 ? (
                                <span className="text-[10px] text-amber-600 dark:text-amber-400">
                                  {member.teamOverdueCount} desk queue
                                </span>
                              ) : (
                                <span className="text-muted-foreground">0</span>
                              )}
                            </td>
                            <td className="pl-2 py-2.5 text-right text-muted-foreground whitespace-nowrap">
                              {member.lastActivityAt ? dayjs(member.lastActivityAt).format('h:mm A') : '—'}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-muted/25">
                              <td colSpan={10} className="px-8 py-3">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                                  Activity Log for {member.name} on {dailyDate}
                                </p>
                                {member.recentActions.length === 0 ? (
                                  <p className="text-xs text-muted-foreground">
                                    No actions logged on this date.
                                  </p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {member.recentActions.map((act, idx) => (
                                      <div
                                        key={`${member.id}-act-${idx}`}
                                        className="flex items-center justify-between text-xs rounded-md bg-background px-3 py-1.5 border border-border/60"
                                      >
                                        <span className="text-foreground">{act.description}</span>
                                        <span className="text-[11px] text-muted-foreground shrink-0 ml-3 font-tabular">
                                          {dayjs(act.timestamp).format('h:mm A')}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* ══════════════════════════════════════════════════════════════════
            TAB 2: FULL STAFF PERFORMANCE TRACKER
           ══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="performance" className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Average Staff Score</span>
                <Award className="size-4 text-primary" />
              </div>
              <p className="mt-1.5 text-2xl font-bold font-tabular">
                {perfSummary ? `${perfSummary.avgScore} / 100` : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Across {perfSummary?.totalStaff ?? 0} staff</p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Follow-ups Logged</span>
                <PhoneCall className="size-4 text-blue-500" />
              </div>
              <p className="mt-1.5 text-2xl font-bold font-tabular">{perfSummary?.totalFollowUps ?? '—'}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">In selected period</p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Conversion Rate</span>
                <CheckCircle2 className="size-4 text-emerald-500" />
              </div>
              <p className="mt-1.5 text-2xl font-bold font-tabular">
                {perfSummary ? `${perfSummary.overallConversionRate}%` : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {perfSummary?.totalConverted ?? 0} of {perfSummary?.totalLeadsHandled ?? 0} handled
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Fees Collected</span>
                <AlertTriangle className="size-4 text-amber-500" />
              </div>
              <p className="mt-1.5 text-2xl font-bold font-tabular">
                NPR {(perfSummary?.totalFeesCollected ?? 0).toLocaleString()}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {perfSummary?.totalOverdueTasks ?? 0} open overdue tasks
              </p>
            </Card>
          </div>

          {perfChartData.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Performance Score Comparison</CardTitle>
                <CardDescription>
                  Role-weighted score (0–100) factoring follow-ups, conversions, operations/attendance, and overdue backlog
                </CardDescription>
              </CardHeader>
              <CardContent className="h-64 pl-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={perfChartData} margin={{ left: -8, right: 16 }}>
                    <CartesianGrid vertical={false} stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} className="text-[11px] fill-muted-foreground" />
                    <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={32} className="text-[11px] fill-muted-foreground" />
                    <Tooltip
                      formatter={(val) => [`${val ?? 0} / 100`, 'Score']}
                      labelFormatter={(_label, payload) => {
                        const row = payload?.[0]?.payload
                        return row ? `${row.fullName} (${row.role})` : ''
                      }}
                    />
                    <Bar dataKey="score" radius={[6, 6, 0, 0]} barSize={26}>
                      {perfChartData.map((entry, idx) => (
                        <Cell key={`cell-${idx}`} fill={getTierConfig(entry.tier).barColor} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          <Card className="p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b">
              <div className="flex flex-wrap items-center gap-2">
                <Select value={perfRange} onValueChange={(v) => setPerfRange(v as typeof perfRange)}>
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue placeholder="Range" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7d">Last 7 Days</SelectItem>
                    <SelectItem value="30d">Last 30 Days</SelectItem>
                    <SelectItem value="90d">Last 90 Days</SelectItem>
                    <SelectItem value="all">All Time</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={perfRole} onValueChange={setPerfRole}>
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <SelectValue placeholder="All Roles" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ROLE_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search staff..."
                    value={perfSearch}
                    onChange={(e) => setPerfSearch(e.target.value)}
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={handleExportPerformanceCsv}>
                  <Download className="size-3.5" />
                  CSV
                </Button>
              </div>
            </div>

            {performanceQuery.isLoading ? (
              <div className="flex items-center justify-center py-12 text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" /> Loading staff performance...
              </div>
            ) : performanceQuery.isError ? (
              <div className="py-10 text-center text-xs text-rose-500">
                Failed to load performance metrics. Click Refresh to try again.
              </div>
            ) : filteredPerformanceStaff.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No staff performance records found for this filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-2.5 pr-3 font-medium">Staff Member</th>
                      <th className="px-2 py-2.5 font-medium">Score</th>
                      <th className="px-2 py-2.5 font-medium text-right">Leads / Students</th>
                      <th className="px-2 py-2.5 font-medium text-right">Conversion</th>
                      <th className="px-2 py-2.5 font-medium text-right">Follow-ups</th>
                      <th className="px-2 py-2.5 font-medium text-right">Appointments</th>
                      <th className="px-2 py-2.5 font-medium text-right">Role Output</th>
                      <th className="pl-2 py-2.5 font-medium text-right">Open Overdue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredPerformanceStaff.map((member) => {
                      const tier = getTierConfig(member.tier)
                      return (
                        <tr key={member.id} className="hover:bg-secondary/30 transition-colors">
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-foreground">{member.name}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                {ROLE_LABELS[member.role] || member.role}
                              </Badge>
                              {member.branchName && (
                                <span className="text-[10px] text-muted-foreground">{member.branchName}</span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-3 min-w-[140px]">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-bold font-tabular">{member.score}/100</span>
                              <Badge variant={tier.variant} className="text-[10px] px-1.5 py-0">
                                {tier.label}
                              </Badge>
                            </div>
                            <Progress value={member.score} />
                          </td>
                          <td className="px-2 py-3 text-right font-tabular">
                            <span className="font-medium">{member.leadsHandled}</span>
                            <span className="block text-[10px] text-muted-foreground">
                              {member.convertedStudents} converted
                            </span>
                          </td>
                          <td className="px-2 py-3 text-right font-tabular font-semibold">
                            {member.conversionRate}%
                          </td>
                          <td className="px-2 py-3 text-right font-tabular font-medium">
                            {member.followUpsLogged}
                          </td>
                          <td className="px-2 py-3 text-right font-tabular">
                            <span>{member.appointmentsCompleted} done</span>
                            {member.appointmentsMissed > 0 && (
                              <span className="block text-[10px] text-rose-600 dark:text-rose-400">
                                {member.appointmentsMissed} missed
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-3 text-right font-tabular">
                            {member.role === 'TEACHER' ? (
                              <>
                                <span>{member.attendanceSessionsMarked} sessions</span>
                                <span className="block text-[10px] text-muted-foreground">
                                  {member.avgClassAttendancePct}% avg att · {member.materialsPosted} materials
                                </span>
                              </>
                            ) : member.role === 'FRONT_DESK' ? (
                              <>
                                <span>{member.paymentsRecorded} payments</span>
                                <span className="block text-[10px] text-emerald-600 dark:text-emerald-400">
                                  NPR {member.feesCollectedAmount.toLocaleString()} · {member.documentsProcessed} docs
                                </span>
                              </>
                            ) : (
                              <>
                                <span>{member.applicationsSubmitted} apps</span>
                                <span className="block text-[10px] text-muted-foreground">
                                  {member.visaApproved} visas · {member.documentsProcessed} docs
                                </span>
                              </>
                            )}
                          </td>
                          <td className="pl-2 py-3 text-right font-tabular">
                            {member.overdueCount > 0 ? (
                              <Badge variant="danger" className="text-[10px] px-1.5 py-0">
                                {member.overdueCount}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* ══════════════════════════════════════════════════════════════════
            TAB 3: MISSED TASKS & OVERDUE ALERTS
           ══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="alerts" className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between pb-4 border-b">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <AlertTriangle className="size-4 text-rose-500" />
                  All Overdue Staff Tasks &amp; Missed Follow-ups
                  <Badge variant="danger" className="text-[10px] px-1.5 py-0">
                    {filteredOverdueTasks.length}
                  </Badge>
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Covers overdue lead &amp; student follow-ups, untouched leads (&gt;24h), inactive assigned leads (&gt;48h), missed appointments, and missed class attendance.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search student or staff..."
                    value={alertSearch}
                    onChange={(e) => setAlertSearch(e.target.value)}
                    className="h-8 pl-8 text-xs"
                  />
                </div>

                <Select value={alertStaffFilter} onValueChange={setAlertStaffFilter}>
                  <SelectTrigger className="h-8 w-44 text-xs">
                    <SelectValue placeholder="All Staff" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Staff</SelectItem>
                    {alertStaffOptions.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={alertTypeFilter} onValueChange={setAlertTypeFilter}>
                  <SelectTrigger className="h-8 w-44 text-xs">
                    <SelectValue placeholder="All Task Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Task Types</SelectItem>
                    <SelectItem value="OVERDUE_FOLLOW_UP">Missed Follow-ups</SelectItem>
                    <SelectItem value="UNPROCESSED_NEW_LEAD">Unprocessed Leads (&gt;24h)</SelectItem>
                    <SelectItem value="INACTIVE_ASSIGNED_LEAD">Inactive Leads (&gt;48h)</SelectItem>
                    <SelectItem value="MISSED_APPOINTMENT">Missed Appointments</SelectItem>
                    <SelectItem value="MISSED_CLASS_ATTENDANCE">Missed Attendance</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {monitoringQuery.isLoading ? (
              <div className="flex items-center justify-center py-12 text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" /> Loading overdue alerts...
              </div>
            ) : filteredOverdueTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <CheckCircle2 className="size-9 text-emerald-500 mb-2" />
                <p className="text-sm font-medium text-foreground">No overdue tasks match these filters</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  All staff follow-ups, appointments, and class attendance are caught up.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {filteredOverdueTasks.map((task) => {
                  const hasTarget = Boolean(task.studentId || task.classId)
                  return (
                    <div
                      key={task.id}
                      onClick={() => hasTarget && handleOpenOverdueTarget(task)}
                      className={cn(
                        'flex flex-col gap-2 py-3 px-2 rounded-md sm:flex-row sm:items-center sm:justify-between transition-colors',
                        hasTarget && 'cursor-pointer hover:bg-secondary/40'
                      )}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className={cn(
                            'size-8 rounded-full flex items-center justify-center shrink-0 mt-0.5',
                            task.type === 'OVERDUE_FOLLOW_UP' && 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
                            task.type === 'UNPROCESSED_NEW_LEAD' && 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
                            task.type === 'INACTIVE_ASSIGNED_LEAD' && 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-400',
                            task.type === 'MISSED_APPOINTMENT' && 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400',
                            task.type === 'MISSED_CLASS_ATTENDANCE' && 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-400'
                          )}
                        >
                          {task.type === 'OVERDUE_FOLLOW_UP' && <PhoneCall className="size-4" />}
                          {task.type === 'UNPROCESSED_NEW_LEAD' && <Clock className="size-4" />}
                          {task.type === 'INACTIVE_ASSIGNED_LEAD' && <UserCheck className="size-4" />}
                          {task.type === 'MISSED_APPOINTMENT' && <Calendar className="size-4" />}
                          {task.type === 'MISSED_CLASS_ATTENDANCE' && <BookOpen className="size-4" />}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-foreground">{task.studentName}</span>
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                              {task.responsibleEmployee}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              {getOverdueTaskTypeLabel(task.type)}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">{task.description}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-11 sm:pl-0" onClick={(e) => e.stopPropagation()}>
                        <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 font-tabular bg-rose-50 dark:bg-rose-950/50 px-2.5 py-0.5 rounded-full border border-rose-200 dark:border-rose-900">
                          +{task.hoursOverdue}h overdue
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant={nudgedTaskIds[task.id] ? 'secondary' : 'outline'}
                          className="h-7 px-2 text-[11px] gap-1"
                          disabled={nudgeMutation.isPending}
                          onClick={() => nudgeMutation.mutate(task)}
                        >
                          {nudgedTaskIds[task.id] ? (
                            <>
                              <Check className="size-3 text-emerald-600" />
                              Nudged
                            </>
                          ) : (
                            <>
                              <Bell className="size-3" />
                              Nudge
                            </>
                          )}
                        </Button>
                        {task.studentId && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px] gap-1"
                            onClick={() => {
                              setReassignTask(task)
                              setSelectedCounselorId(task.responsibleEmployeeId || '')
                            }}
                          >
                            <UserPlus className="size-3" />
                            Reassign
                          </Button>
                        )}
                        {hasTarget && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-1.5"
                            title="Open record"
                            onClick={() => handleOpenOverdueTarget(task)}
                          >
                            <ExternalLink className="size-3.5 text-muted-foreground" />
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </TabsContent>
        {/* ══════════════════════════════════════════════════════════════════
            TAB 4: AUTO REMINDER CONTROLS & DELIVERY LOG
           ══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="reminders" className="space-y-4">
          {(() => {
            const rem = remindersQuery.data
            const invalidStaff = rem?.staffEmailHealth.invalidStaff || []
            const workingDayLabels = (rem?.config.workingDays || [0, 1, 2, 3, 4, 5])
              .map((d) => WEEKDAY_NAMES[d] || d)
              .join(', ')

            return (
              <>
                <Card className="p-4">
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <MailCheck className="size-4 text-primary" />
                        <h3 className="text-sm font-semibold text-foreground">
                          Automatic Staff Task Reminder Engine
                        </h3>
                        <Badge variant={rem?.config.enabled ? 'success' : 'secondary'}>
                          {rem?.config.enabled ? 'Automatic ON' : 'Paused'}
                        </Badge>
                        <Badge variant={rem?.smtpConfigured ? 'info' : 'warning'}>
                          {rem?.smtpConfigured ? 'SMTP Ready' : 'SMTP Not Configured'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Runs automatically at{' '}
                        <span className="font-semibold text-foreground">
                          {(rem?.config.slotsNpt || ['11:00', '14:30', '17:30']).join(', ')} NPT
                        </span>{' '}
                        ({workingDayLabels}). Emails any Counselor, Front Desk Officer, EPT Teacher, or Branch Admin who
                        has <span className="font-semibold text-foreground">0 actions logged today</span> AND still has
                        pending work — pausing automatically for the rest of the day once they log CRM tasks.
                      </p>
                      <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-muted-foreground">
                        <span>
                          Today Sent:{' '}
                          <strong className="text-foreground">{rem?.todayStats.remindersSentToday ?? 0}</strong>{' '}
                          ({rem?.todayStats.emailsSentToday ?? 0} emails)
                        </span>
                        <span>
                          Current NPT Slot:{' '}
                          <strong className="text-foreground">{rem?.activeSlotNow || 'Before first slot / Off day'}</strong>
                        </span>
                        <span>
                          Valid Emails:{' '}
                          <strong className="text-foreground">
                            {rem ? `${rem.staffEmailHealth.validCount} / ${rem.staffEmailHealth.total}` : '—'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isSuperAdmin && rem && (
                        <Button
                          type="button"
                          size="sm"
                          variant={rem.config.enabled ? 'outline' : 'default'}
                          disabled={toggleReminderMutation.isPending}
                          onClick={() => toggleReminderMutation.mutate(!rem.config.enabled)}
                          className="h-8 text-xs gap-1.5"
                        >
                          {toggleReminderMutation.isPending && <Loader2 className="size-3.5 animate-spin" />}
                          {rem.config.enabled ? 'Pause Auto Reminders' : 'Enable Auto Reminders'}
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        disabled={sendRemindersNowMutation.isPending}
                        onClick={() => sendRemindersNowMutation.mutate()}
                        className="h-8 text-xs gap-1.5"
                      >
                        {sendRemindersNowMutation.isPending ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Send className="size-3.5" />
                        )}
                        Send Pending Reminders Now
                      </Button>
                    </div>
                  </div>
                </Card>

                {invalidStaff.length > 0 && (
                  <Card className="p-3.5 border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                          <AlertTriangle className="size-4 shrink-0" />
                          <span>
                            {invalidStaff.length} staff member(s) do not have a deliverable real email address yet
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {invalidStaff.map((u) => (
                            <Badge key={u.id} variant="outline" className="text-[10px] bg-background">
                              {u.name} ({u.email})
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs shrink-0"
                        onClick={() => navigate('/users')}
                      >
                        Update in Users
                      </Button>
                    </div>
                  </Card>
                )}

                <Card className="p-4">
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Reminder Delivery Log</h3>
                      <p className="text-xs text-muted-foreground">
                        Recent automatic and manual reminders sent to staff with pending CRM work.
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[11px]">
                      {rem?.recentLogs.length ?? 0} entries
                    </Badge>
                  </div>

                  {remindersQuery.isLoading ? (
                    <div className="flex items-center justify-center py-10 text-xs text-muted-foreground">
                      <Loader2 className="mr-2 size-4 animate-spin" /> Loading reminder logs...
                    </div>
                  ) : !rem || rem.recentLogs.length === 0 ? (
                    <div className="py-10 text-center text-xs text-muted-foreground">
                      No staff reminders dispatched yet. Click &ldquo;Send Pending Reminders Now&rdquo; to run a check immediately.
                    </div>
                  ) : (
                    <div className="overflow-x-auto pt-2">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                            <th className="py-2 pr-3 font-medium">Time</th>
                            <th className="px-2 py-2 font-medium">Staff Member</th>
                            <th className="px-2 py-2 font-medium">Role</th>
                            <th className="px-2 py-2 font-medium">Slot</th>
                            <th className="px-2 py-2 font-medium">Pending Summary</th>
                            <th className="pl-2 py-2 font-medium text-right">Email Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {rem.recentLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-secondary/30">
                              <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground">
                                {dayjs(log.createdAt).format('MMM D, h:mm A')}
                              </td>
                              <td className="px-2 py-2.5">
                                <p className="font-semibold text-foreground">{log.staffName}</p>
                                <p className="text-[10px] text-muted-foreground">{log.email}</p>
                              </td>
                              <td className="px-2 py-2.5">
                                <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                  {ROLE_LABELS[log.role] || log.role}
                                </Badge>
                              </td>
                              <td className="px-2 py-2.5 whitespace-nowrap">
                                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                  {log.slotLabel === 'MANUAL' ? 'Manual' : `${log.slotLabel} NPT`}
                                </Badge>
                              </td>
                              <td className="px-2 py-2.5 text-muted-foreground max-w-sm">
                                <p className="truncate">{log.summaryText || `${log.totalPendingItems} pending items`}</p>
                                {log.emailError && (
                                  <p className="text-[10px] text-rose-500 truncate">{log.emailError}</p>
                                )}
                              </td>
                              <td className="pl-2 py-2.5 text-right whitespace-nowrap">
                                {getReminderEmailStatusBadge(log.emailDeliveryStatus)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </>
            )
          })()}
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(reassignTask)} onOpenChange={(open) => !open && setReassignTask(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <UserPlus className="size-4 text-primary" />
              Reassign Student / Lead
            </DialogTitle>
            <DialogDescription className="text-xs">
              Assign {reassignTask?.studentName} to a counselor for immediate follow-up.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Select Counselor</label>
              <Select value={selectedCounselorId} onValueChange={setSelectedCounselorId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose a counselor..." />
                </SelectTrigger>
                <SelectContent>
                  {counselors.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setReassignTask(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selectedCounselorId || !reassignTask?.studentId || reassignMutation.isPending}
              onClick={() =>
                reassignTask?.studentId &&
                reassignMutation.mutate({
                  studentId: reassignTask.studentId,
                  counselorId: selectedCounselorId,
                })
              }
            >
              {reassignMutation.isPending ? 'Saving...' : 'Confirm Reassign'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
