/**
 * dashboard-api.ts
 *
 * Axios wrappers for the dream-sky /dashboard endpoints.
 * Uses the consolidated summary endpoint to avoid 7 parallel browser calls.
 */

import { api } from '@/lib/api-client'

export interface DashboardSummary {
  totalStudents: number
  newLeads: number
  pendingFollowUps: number
  applications: number
  offerLetters: number
  visaCases: number
  enrolledOnly: number
  totalLeads: number
}

export interface CounselorSummary {
  stageBreakdown: Array<{ stage: string; count: number }>
  leadStageBreakdown?: Array<{ stage: string; count: number }>
  totalStudents: number
  activeStudents: number
  upcomingFollowUps: Array<{
    id: string
    studentId?: string | null
    studentName: string
    reminder: string
    date: string
  }>
  commission: {
    earned: number
    paid: number
    pending: number
    count: number
  }
}

export interface OverdueTask {
  id: string
  type: string
  studentId: string
  classId?: string | null
  studentName: string
  isLead?: boolean
  branchId?: string | null
  responsibleEmployee: string
  responsibleEmployeeId: string | null
  scheduledAt: string
  hoursOverdue: number
  description: string
}

export interface AdminMonitoringData {
  counts: {
    totalActiveLeads: number
    newLeads: number
    frontDeskFollowUps: number
    assignedLeads: number
    counselorFollowUps: number
    notContracted: number
    interestedLeads: number
    trash: number
    upcomingAppointments: number
    overdueFollowUps: number
  }
  missedAttendanceCount?: number
  overdueTasks: OverdueTask[]
  totalOverdueTasks: number
}

export interface StaffDailyActionItem {
  type: string
  description: string
  timestamp: string
  studentId?: string
  classId?: string
}

export interface StaffDailyWorkMember {
  id: string
  name: string
  email: string
  role: string
  branchId: string | null
  branchName: string | null
  lastLoginAt: string | null
  metrics: {
    leadsCreated: number
    leadsAssigned?: number
    profileUpdates?: number
    followUpsLogged: number
    stageUpdates: number
    appointmentsCompleted: number
    appointmentsScheduled: number
    documentsProcessed: number
    paymentsRecorded: number
    feesCollectedAmount: number
    attendanceRecordsMarked: number
    classesMarkedToday: number
    activeClassesCount: number
    classContentCreated: number
    enrollmentsCreated?: number
    otherActions?: number
    totalActions: number
  }
  overdueCount: number
  teamOverdueCount: number
  status: 'ACTIVE' | 'NEEDS_ATTENTION' | 'ONLINE_NO_TASKS' | 'NO_ACTIVITY'
  onlineToday?: boolean
  hasValidEmail?: boolean
  lastActivityAt: string | null
  recentActions: StaffDailyActionItem[]
}

export interface StaffDailyWorkResponse {
  date: string
  summary: {
    totalStaff: number
    activeToday: number
    noActivityToday: number
    onlineOnlyToday?: number
    needsAttention: number
    totalActionsToday: number
    totalFollowUpsToday: number
    totalLeadsCreatedToday: number
    totalFeesCollectedToday: number
    totalOverdueTasks: number
  }
  staff: StaffDailyWorkMember[]
}

export interface StaffReminderConfig {
  enabled: boolean
  slotsNpt: string[]
  workingDays: number[]
  targetRoles: string[]
  crmUrl: string
}

export interface StaffReminderLogItem {
  id: string
  createdAt: string
  staffId: string
  staffName: string
  role: string
  email: string
  dateStr: string
  slotLabel: string
  trigger: string
  totalPendingItems: number
  summaryText: string
  emailDeliveryStatus: string
  emailError: string | null
}

export interface StaffReminderOverviewResponse {
  config: StaffReminderConfig
  smtpConfigured: boolean
  activeSlotNow: string | null
  nptClock: {
    dateStr: string
    dayOfWeek: number
    hhmm: string
  }
  staffEmailHealth: {
    total: number
    validCount: number
    invalidStaff: Array<{
      id: string
      name: string
      role: string
      email: string
    }>
  }
  todayStats: {
    remindersSentToday: number
    emailsSentToday: number
    skippedInvalidEmailToday: number
  }
  recentLogs: StaffReminderLogItem[]
}

export interface SendRemindersNowResponse {
  skipped: boolean
  reason?: string
  dateStr?: string
  trigger?: string
  slotLabel?: string
  smtpConfigured?: boolean
  checkedCount: number
  remindedCount: number
  emailsSent: number
  skippedActiveToday?: number
  skippedNoPendingWork?: number
  skippedAlreadySent?: number
  skippedInvalidEmail?: number
  failedEmails?: number
}

export interface StaffPerformanceMember {
  id: string
  name: string
  email: string
  role: string
  branchId: string | null
  branchName: string | null
  leadsHandled: number
  leadsCreated: number
  convertedStudents: number
  conversionRate: number
  applicationsSubmitted: number
  visaApproved: number
  followUpsLogged: number
  appointmentsCompleted: number
  appointmentsMissed: number
  documentsProcessed: number
  paymentsRecorded: number
  feesCollectedAmount: number
  classesTaught: number
  enrolledStudentsCount: number
  attendanceSessionsMarked: number
  avgClassAttendancePct: number
  materialsPosted: number
  overdueCount: number
  score: number
  tier: 'EXCELLENT' | 'GOOD' | 'NEEDS_ATTENTION' | 'AT_RISK'
}

export interface StaffPerformanceResponse {
  range: '7d' | '30d' | '90d' | 'all'
  fromDate: string
  toDate: string
  summary: {
    totalStaff: number
    avgScore: number
    totalFollowUps: number
    totalLeadsHandled: number
    totalConverted: number
    overallConversionRate: number
    totalFeesCollected: number
    totalOverdueTasks: number
  }
  staff: StaffPerformanceMember[]
}

export interface ActionQueueItem {
  id: string
  itemType:
    | 'OVERDUE_FOLLOW_UP'
    | 'MISSED_APPOINTMENT'
    | 'TODAY_APPOINTMENT'
    | 'TODAY_FOLLOW_UP'
    | 'INACTIVE_ASSIGNED_LEAD'
    | 'UNCONTACTED_LEAD'
  studentId: string
  appointmentId?: string
  studentName: string
  phone: string | null
  email: string | null
  currentStage: string
  dueAt: string
  reason: string
  urgency: 'high' | 'medium' | 'normal'
}

export interface ActionQueueResponse {
  date: string
  counts: {
    total: number
    overdueFollowUps: number
    missedAppointments?: number
    overdueTotal?: number
    todaysFollowUps: number
    todaysAppointments: number
    inactiveLeads?: number
    uncontactedLeads: number
  }
  items: ActionQueueItem[]
}

export interface AdminSiteConfig {
  landingPageEnabled: boolean
  updatedAt: string | null
  updatedBy: {
    id: string
    name: string
    email: string
  } | null
}

export const dashboardApi = {
  /** GET /dashboard/summary — consolidated super-admin stats */
  getSummary(): Promise<DashboardSummary> {
    return api.get('/dashboard/summary')
  },

  /** GET /dashboard/counselor-summary?counselorId=<id> */
  getCounselorSummary(counselorId?: string): Promise<CounselorSummary> {
    return api.get('/dashboard/counselor-summary', {
      params: counselorId ? { counselorId } : undefined,
    })
  },

  /** GET /dashboard/admin-monitoring — comprehensive lead metrics & overdue tasks */
  getAdminMonitoring(branchId?: string): Promise<AdminMonitoringData> {
    return api.get('/dashboard/admin-monitoring', {
      params: branchId ? { branchId } : undefined,
    })
  },

  /** GET /dashboard/staff-daily-work — daily work tracker across all active staff */
  getStaffDailyWork(params?: { date?: string; role?: string; branchId?: string }): Promise<StaffDailyWorkResponse> {
    return api.get('/dashboard/staff-daily-work', { params })
  },

  /** GET /dashboard/staff-performance — whole performance tracker across staff roles */
  getStaffPerformance(params?: {
    range?: '7d' | '30d' | '90d' | 'all'
    role?: string
    branchId?: string
  }): Promise<StaffPerformanceResponse> {
    return api.get('/dashboard/staff-performance', { params })
  },

  /** POST /dashboard/staff-monitoring/scan-alerts — trigger overdue alert notifications */
  scanOverdueAlerts(): Promise<{ alertsCreated: number; totalOverdueTasks: number; emailsSent: number; scannedAt: string }> {
    return api.post('/dashboard/staff-monitoring/scan-alerts')
  },

  /** GET /dashboard/action-queue — today's priority queue for Counselor & Front Desk */
  getActionQueue(counselorId?: string): Promise<ActionQueueResponse> {
    return api.get('/dashboard/action-queue', {
      params: counselorId ? { counselorId } : undefined,
    })
  },

  /** POST /dashboard/staff-monitoring/nudge — send urgent reminder to staff */
  nudgeStaff(body: {
    staffUserId?: string | null
    branchId?: string | null
    studentId?: string | null
    classId?: string | null
    studentName?: string
    taskType?: string
    message?: string
  }): Promise<{ notifiedCount: number; recipients: Array<{ id: string; name: string; role: string }> }> {
    return api.post('/dashboard/staff-monitoring/nudge', body)
  },

  /** GET /dashboard/staff-monitoring/reminders — auto-reminder config, email health, and logs */
  getStaffReminders(branchId?: string): Promise<StaffReminderOverviewResponse> {
    return api.get('/dashboard/staff-monitoring/reminders', {
      params: branchId ? { branchId } : undefined,
    })
  },

  /** PATCH /dashboard/staff-monitoring/reminders/config — toggle/update auto-reminder settings */
  updateStaffReminderConfig(body: Partial<StaffReminderConfig>): Promise<StaffReminderConfig> {
    return api.patch('/dashboard/staff-monitoring/reminders/config', body)
  },

  /** POST /dashboard/staff-monitoring/reminders/send-now — immediately send pending staff reminders */
  triggerStaffRemindersNow(body?: { staffUserId?: string | null; branchId?: string | null }): Promise<SendRemindersNowResponse> {
    return api.post('/dashboard/staff-monitoring/reminders/send-now', body || {})
  },

  /** GET /dashboard/site-config — SUPER_ADMIN check for public landing page visibility */
  getSiteConfig(): Promise<AdminSiteConfig> {
    return api.get('/dashboard/site-config')
  },

  /** PATCH /dashboard/site-config — toggle public landing page ON/OFF */
  updateSiteConfig(body: { landingPageEnabled: boolean }): Promise<AdminSiteConfig> {
    return api.patch('/dashboard/site-config', body)
  },
}
