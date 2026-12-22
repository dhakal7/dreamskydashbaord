import {
  LayoutDashboard, Users, UserPlus, CalendarClock, CalendarDays, FileStack,
  PlaneTakeoff, FolderKanban, Landmark, Globe2, GraduationCap, BarChart3, Settings,
  Wallet, Link2, BookOpen, Bookmark, UserCog, CalendarCheck, DollarSign, ShieldAlert,
  Award, Activity, ClipboardCheck, Banknote, Calculator,
} from 'lucide-react'
import type { Role } from '@/types'
import { hasPermission, type Permission } from '@/lib/rbac'
import { dashboardPaths } from '@/lib/rbac'

export interface NavItem {
  label: string
  to: string
  icon: typeof LayoutDashboard
  badge?: number
  permission?: Permission
}

// Full catalog — filtered per role below. Matches the permission matrix in the master plan (§3).
const all: Record<string, NavItem> = {
  dashboard: { label: 'Dashboard', to: '/', icon: LayoutDashboard, permission: 'dashboard.view' },
  reception: { label: 'Reception', to: '/reception', icon: CalendarCheck, permission: 'appointments.view' },
  students: { label: 'Students', to: '/students', icon: Users, permission: 'students.view' },
  leads: { label: 'Leads', to: '/leads', icon: UserPlus, permission: 'leads.view' },
  ieltsPteLeads: { label: 'IELTS / PTE Leads', to: '/leads/ielts-pte', icon: BookOpen, permission: 'leads.view' },
  followUps: { label: 'Follow-ups', to: '/follow-ups', icon: CalendarClock, permission: 'followups.view' },
  appointments: { label: 'Appointments', to: '/appointments', icon: CalendarDays, permission: 'appointments.view' },
  applications: { label: 'Applications', to: '/applications', icon: FileStack, permission: 'applications.view' },
  visa: { label: 'Visa Processing', to: '/visa', icon: PlaneTakeoff, permission: 'visa.view' },
  visaGranted: { label: 'Visa Granted / Success', to: '/visa-granted', icon: Award, permission: 'visa.view' },
  documents: { label: 'Documents', to: '/documents', icon: FolderKanban, permission: 'documents.view' },
  universities: { label: 'Universities', to: '/universities', icon: Landmark, permission: 'universities.view' },
  countries: { label: 'Countries', to: '/countries', icon: Globe2, permission: 'countries.view' },
  courses: { label: 'Courses', to: '/courses', icon: GraduationCap, permission: 'courses.view' },
  classes: { label: 'Classes', to: '/classes', icon: BookOpen, permission: 'classes.view' },
  materials: { label: 'Materials', to: '/materials', icon: Bookmark, permission: 'classes.view' },
  reports: { label: 'Reports', to: '/reports', icon: BarChart3, permission: 'reports.view' },
  settings: { label: 'Settings', to: '/settings', icon: Settings, permission: 'settings.manage' },
  commissions: { label: 'Commission Management', to: '/commissions', icon: Wallet, permission: 'commissions.view' },
  referrals: { label: 'My Referrals', to: '/referrals', icon: Link2, permission: 'commissions.view' },
  commissionRules: { label: 'Commission Management', to: '/commissions?tab=rules', icon: Wallet, permission: 'commissions.view' },
  events: { label: 'Events', to: '/events', icon: CalendarDays, permission: 'events.view' },
  users: { label: 'Users', to: '/users', icon: UserCog, permission: 'users.view' },
  fees: { label: 'Fees & Payments', to: '/fees', icon: DollarSign, permission: 'fees.view' },
  testBookings: { label: 'IELTS/PTE Test Booking', to: '/test-bookings', icon: ClipboardCheck, permission: 'test-bookings.view' },
  pettyCash: { label: 'Petty Cash', to: '/petty-cash', icon: Banknote, permission: 'petty-cash.view' },
  quotations: { label: 'Quotations', to: '/quotations', icon: Calculator, permission: 'quotations.view' },
  auditLogs: { label: 'Activity Log', to: '/audit-logs', icon: ShieldAlert, permission: 'dashboard.view' },
  staffMonitoring: { label: 'Staff Monitoring', to: '/staff-monitoring', icon: Activity, permission: 'dashboard.view' },
}

const byRole: Record<Role, (keyof typeof all)[]> = {
  super_admin: [
    'dashboard', 'staffMonitoring', 'students', 'leads', 'ieltsPteLeads', 'testBookings', 'followUps', 'appointments', 'applications', 'quotations', 'visa', 'visaGranted',
    'documents', 'universities', 'countries', 'courses', 'classes', 'fees', 'pettyCash', 'reports', 'commissions', 'events', 'users', 'auditLogs', 'settings',
  ],
  branch_admin: [
    'dashboard', 'staffMonitoring', 'students', 'leads', 'ieltsPteLeads', 'testBookings', 'followUps', 'appointments', 'applications', 'quotations', 'visa', 'visaGranted',
    'documents', 'universities', 'countries', 'courses', 'classes', 'pettyCash', 'reports', 'commissions', 'events', 'users', 'auditLogs', 'settings',
  ],
  front_desk: ['dashboard', 'reception', 'fees', 'pettyCash', 'leads', 'ieltsPteLeads', 'testBookings', 'students', 'followUps', 'appointments', 'quotations', 'classes', 'visaGranted', 'documents', 'settings'],
  counselor: [
    'dashboard', 'students', 'leads', 'followUps', 'appointments', 'applications', 'quotations', 'visa', 'visaGranted',
    'documents', 'commissions', 'events', 'reports', 'settings',
  ],
  teacher: ['dashboard', 'classes', 'fees', 'reports', 'settings'],
  student: ['dashboard', 'appointments', 'applications', 'visa', 'documents', 'classes', 'materials', 'settings'],
  referral_agent: ['dashboard', 'leads', 'visaGranted', 'referrals', 'commissions', 'settings'],
}

export function getNavItems(role: Role): NavItem[] {
  return byRole[role].map((key) => {
    const item = all[key]
    return key === 'dashboard' ? { ...item, to: dashboardPaths[role] } : item
  }).filter((item) => !item.permission || hasPermission(role, item.permission))
}

// Backwards-compatible default export (super admin's full nav)
export const navItems: NavItem[] = getNavItems('super_admin')
