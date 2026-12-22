import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppShell } from '@/components/layout/app-shell'
import { NotFoundPage } from '@/components/shared/not-found-page'
import { UnauthorizedPage } from '@/components/auth/unauthorized-page'
import { ProtectedRoute, RoleGuard } from '@/components/auth/route-guards'
import { PublicWebsiteGate } from '@/components/auth/public-website-gate'
import { dashboardPaths, type Permission } from '@/lib/rbac'
import { useAuthStore } from '@/store/auth-store'

const PublicSiteFrame = lazy(() => import('@/features/website/components/PublicSiteFrame'))

const DashboardPage = lazy(() => import('@/features/dashboard/dashboard-page'))
const LeadsPage = lazy(() => import('@/features/leads/leads-page'))
const IeltsPteLeadsPage = lazy(() => import('@/features/leads/ielts-pte-leads-page'))
const StudentsPage = lazy(() => import('@/features/students/students-page'))
const StudentProfilePage = lazy(() => import('@/features/students/student-profile-page'))
const FollowUpsPage = lazy(() => import('@/features/followups/followups-page'))
const AppointmentsPage = lazy(() => import('@/features/appointments/appointments-page'))
const ApplicationsPage = lazy(() => import('@/features/applications/applications-page'))
const ApplicationDetailPage = lazy(() => import('@/features/applications/application-detail-page'))
const VisaPage = lazy(() => import('@/features/visa/visa-page'))
const VisaCaseDetailPage = lazy(() => import('@/features/visa/visa-case-detail-page'))
const VisaGrantedPage = lazy(() => import('@/features/visa/visa-granted-page'))
const DocumentsPage = lazy(() => import('@/features/documents/documents-page'))
const UniversitiesPage = lazy(() => import('@/features/universities/universities-page'))
const CountriesPage = lazy(() => import('@/features/countries/countries-page'))
const CoursesPage = lazy(() => import('@/features/courses/courses-page'))
const ClassesPage = lazy(() => import('@/features/classes/classes-page'))
const ClassDetailPage = lazy(() => import('@/features/classes/class-detail-page'))
const MaterialsPage = lazy(() => import('@/features/materials/materials-page'))
const CommissionLedgerPage = lazy(() => import('@/features/commissions/commission-ledger-page'))
const EventsPage = lazy(() => import('@/features/events/events-page'))
const ReportsPage = lazy(() => import('@/features/reports/reports-page'))
const SettingsPage = lazy(() => import('@/features/settings/settings-page'))
const UsersPage = lazy(() => import('@/features/users/users-page'))
const AuditLogPage = lazy(() => import('@/features/audit/audit-log-page'))
const StaffMonitoringPage = lazy(() => import('@/features/monitoring/staff-monitoring-page'))
const ReceptionPage = lazy(() => import('@/features/reception/reception-page'))
const FeesPage = lazy(() => import('@/features/reception/fees-page'))
const TestBookingsPage = lazy(() => import('@/features/test-bookings/test-bookings-page'))
const PettyCashPage = lazy(() => import('@/features/petty-cash/petty-cash-page'))
const QuotationsPage = lazy(() => import('@/features/quotations/quotations-page'))
const ReferralsPage = lazy(() => import('@/features/referrals/referrals-page'))
const LoginPage = lazy(() => import('@/features/auth/login-page'))

function protectedPage(element: React.ReactNode, permission: Permission) {
  return <ProtectedRoute permissions={[permission]}>{element}</ProtectedRoute>
}

function DashboardRedirect() {
  const role = useAuthStore((state) => state.currentUser?.role ?? 'super_admin')
  const targetPath = dashboardPaths[role] || '/dashboard/super-admin'
  return <Navigate to={targetPath} replace />
}

function roleDashboard(roles: [keyof typeof dashboardPaths, ...Array<keyof typeof dashboardPaths>]) {
  return <RoleGuard roles={roles}>{<DashboardPage />}</RoleGuard>
}

function publicPage(element: ReactNode) {
  return (
    <PublicWebsiteGate>
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-white text-slate-600 text-sm">
            Loading...
          </div>
        }
      >
        {element}
      </Suspense>
    </PublicWebsiteGate>
  )
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: publicPage(
      <PublicSiteFrame
        pageKey="home"
        title="Dream Sky Education Consultancy — Global Education & Visa Experts"
      />
    ),
  },
  {
    path: '/australia',
    element: publicPage(
      <PublicSiteFrame
        pageKey="australia"
        title="Study in Australia — Dream Sky Education Consultancy"
        defaultDestination="Australia"
      />
    ),
  },
  {
    path: '/canada',
    element: publicPage(
      <PublicSiteFrame
        pageKey="canada"
        title="Study in Canada — Dream Sky Education Consultancy"
        defaultDestination="Canada"
      />
    ),
  },
  {
    path: '/uk',
    element: publicPage(
      <PublicSiteFrame
        pageKey="uk"
        title="Study in the United Kingdom — Dream Sky Education Consultancy"
        defaultDestination="United Kingdom"
      />
    ),
  },
  {
    path: '/usa',
    element: publicPage(
      <PublicSiteFrame
        pageKey="usa"
        title="Study in the United States — Dream Sky Education Consultancy"
        defaultDestination="United States"
      />
    ),
  },
  {
    path: '/newzealand',
    element: publicPage(
      <PublicSiteFrame
        pageKey="newzealand"
        title="Study in New Zealand — Dream Sky Education Consultancy"
        defaultDestination="New Zealand"
      />
    ),
  },
  {
    path: '/europe',
    element: publicPage(
      <PublicSiteFrame
        pageKey="europe"
        title="Study in Europe — Dream Sky Education Consultancy"
        defaultDestination="Europe"
      />
    ),
  },
  {
    path: '/team',
    element: publicPage(
      <PublicSiteFrame
        pageKey="team"
        title="Our Team — Dream Sky Education Consultancy"
      />
    ),
  },
  {
    path: '/mission-vision',
    element: publicPage(
      <PublicSiteFrame
        pageKey="mission-vision"
        title="Mission & Vision — Dream Sky Education Consultancy"
      />
    ),
  },
  {
    path: '/privacy',
    element: publicPage(
      <PublicSiteFrame
        pageKey="privacy"
        title="Privacy Policy — Dream Sky Education Consultancy"
      />
    ),
  },
  {
    path: '/terms',
    element: publicPage(
      <PublicSiteFrame
        pageKey="terms"
        title="Terms of Service — Dream Sky Education Consultancy"
      />
    ),
  },
  { path: '/website/*', element: <Navigate to="/" replace /> },
  { path: '/login', element: <LoginPage /> },
  { path: '/unauthorized', element: <UnauthorizedPage /> },
  {
    element: <ProtectedRoute><AppShell /></ProtectedRoute>,
    errorElement: <NotFoundPage />,
    children: [
      { path: 'dashboard', element: <DashboardRedirect /> },
      { path: 'dashboard/super-admin', element: roleDashboard(['super_admin', 'branch_admin']) },
      { path: 'dashboard/frontdesk', element: roleDashboard(['front_desk']) },
      { path: 'dashboard/counselor', element: roleDashboard(['counselor']) },
      { path: 'dashboard/teacher', element: roleDashboard(['teacher']) },
      { path: 'dashboard/student', element: roleDashboard(['student']) },
      { path: 'dashboard/referral', element: roleDashboard(['referral_agent']) },
      { path: 'reception', element: <RoleGuard roles={['super_admin', 'branch_admin', 'front_desk']}><ReceptionPage /></RoleGuard> },
      { path: 'fees', element: <RoleGuard roles={['super_admin', 'front_desk', 'teacher']}><FeesPage /></RoleGuard> },
      { path: 'test-bookings', element: protectedPage(<TestBookingsPage />, 'test-bookings.view') },
      { path: 'petty-cash', element: <RoleGuard roles={['super_admin', 'branch_admin', 'front_desk']}><PettyCashPage /></RoleGuard> },
      { path: 'leads', element: protectedPage(<LeadsPage />, 'leads.view') },
      { path: 'leads/ielts-pte', element: protectedPage(<IeltsPteLeadsPage />, 'leads.view') },
      { path: 'leads/ielts', element: <Navigate to="/leads/ielts-pte?tab=ielts" replace /> },
      { path: 'leads/pte', element: <Navigate to="/leads/ielts-pte?tab=pte" replace /> },
      { path: 'students', element: protectedPage(<StudentsPage />, 'students.view') },
      { path: 'students/:id', element: protectedPage(<StudentProfilePage />, 'students.view') },
      { path: 'follow-ups', element: protectedPage(<FollowUpsPage />, 'followups.view') },
      { path: 'appointments', element: protectedPage(<AppointmentsPage />, 'appointments.view') },
      { path: 'applications', element: protectedPage(<ApplicationsPage />, 'applications.view') },
      { path: 'applications/:id', element: protectedPage(<ApplicationDetailPage />, 'applications.view') },
      { path: 'quotations', element: protectedPage(<QuotationsPage />, 'quotations.view') },
      { path: 'visa', element: protectedPage(<VisaPage />, 'visa.view') },
      { path: 'visa-granted', element: protectedPage(<VisaGrantedPage />, 'visa.view') },
      { path: 'visa/:id', element: protectedPage(<VisaCaseDetailPage />, 'visa.view') },
      { path: 'visa-processing', element: <Navigate to="/visa" replace /> },
      { path: 'visa-processing/:id', element: <Navigate to="/visa" replace /> },
      { path: 'documents', element: protectedPage(<DocumentsPage />, 'documents.view') },
      { path: 'universities', element: protectedPage(<UniversitiesPage />, 'universities.view') },
      { path: 'countries', element: protectedPage(<CountriesPage />, 'countries.view') },
      { path: 'courses', element: protectedPage(<CoursesPage />, 'courses.view') },
      { path: 'classes', element: protectedPage(<ClassesPage />, 'classes.view') },
      { path: 'classes/:id', element: protectedPage(<ClassDetailPage />, 'classes.view') },
      { path: 'materials', element: protectedPage(<MaterialsPage />, 'classes.view') },
      { path: 'commissions', element: protectedPage(<CommissionLedgerPage />, 'commissions.view') },
      { path: 'referrals', element: protectedPage(<ReferralsPage />, 'commissions.view') },
      { path: 'commission-rules', element: protectedPage(<CommissionLedgerPage />, 'commissions.view') },
      { path: 'events', element: protectedPage(<EventsPage />, 'events.view') },
      { path: 'reports', element: protectedPage(<ReportsPage />, 'reports.view') },
      { path: 'users', element: protectedPage(<UsersPage />, 'users.view') },
      { path: 'staff-monitoring', element: <RoleGuard roles={['super_admin', 'branch_admin']}><StaffMonitoringPage /></RoleGuard> },
      { path: 'audit-logs', element: <RoleGuard roles={['super_admin', 'branch_admin']}><AuditLogPage /></RoleGuard> },
      { path: 'settings', element: protectedPage(<SettingsPage />, 'settings.manage') },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])
