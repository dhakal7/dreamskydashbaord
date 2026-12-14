import { useSearchParams } from 'react-router-dom'
import { Eye, LayoutDashboard, RotateCcw, UserCheck, Users, BookOpen } from 'lucide-react'
import { useAuthStore } from '@/store/auth-store'
import { useCounselors } from '@/hooks/use-counselors'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SuperAdminDashboard } from './role-dashboards/super-admin-dashboard'
import { FrontDeskDashboard } from './role-dashboards/front-desk-dashboard'
import { CounselorDashboard } from './role-dashboards/counselor-dashboard'
import { TeacherDashboard } from './role-dashboards/teacher-dashboard'
import { StudentDashboard } from './role-dashboards/student-dashboard'
import { ReferralAgentDashboard } from './role-dashboards/agent-dashboard'

type DashboardViewMode = 'super_admin' | 'front_desk' | 'counselor' | 'teacher'

const VIEW_OPTIONS: Array<{
  id: DashboardViewMode
  label: string
  icon: typeof LayoutDashboard
}> = [
  { id: 'super_admin', label: 'Super Admin', icon: LayoutDashboard },
  { id: 'front_desk', label: 'Front Desk', icon: Users },
  { id: 'counselor', label: 'Counselor', icon: UserCheck },
  { id: 'teacher', label: 'EPT Teacher', icon: BookOpen },
]

export function SuperAdminDashboardSwitcherView() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawView = searchParams.get('view')
  const viewMode: DashboardViewMode =
    rawView === 'front_desk' || rawView === 'counselor' || rawView === 'teacher'
      ? rawView
      : 'super_admin'

  const { data: counselors = [], isLoading: isCounselorsLoading } = useCounselors(viewMode === 'counselor')
  const requestedCounselorId = searchParams.get('counselorId') || ''
  const selectedCounselor =
    counselors.find((c) => c.id === requestedCounselorId) || counselors[0] || null
  const activeCounselorId = selectedCounselor?.id || requestedCounselorId || undefined
  const activeCounselorName = selectedCounselor?.name || 'Counselor'

  const setView = (nextView: DashboardViewMode, nextCounselorId?: string) => {
    const next = new URLSearchParams()
    if (nextView !== 'super_admin') {
      next.set('view', nextView)
      if (nextView === 'counselor' && (nextCounselorId || activeCounselorId)) {
        next.set('counselorId', String(nextCounselorId || activeCounselorId))
      }
    }
    setSearchParams(next, { replace: true })
  }

  return (
    <div className="space-y-4">
      {/* Super Admin Dashboard Role Switcher Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card/80 px-3.5 py-2.5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground mr-1">
            <Eye className="size-3.5 text-primary" />
            <span>Dashboard View:</span>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/60 p-1 border border-border/50">
            {VIEW_OPTIONS.map((opt) => {
              const Icon = opt.icon
              const isActive = viewMode === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setView(opt.id)}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-background text-foreground shadow-sm font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="size-3.5" />
                  <span>{opt.label}</span>
                </button>
              )
            })}
          </div>

          {viewMode === 'counselor' && counselors.length > 0 && (
            <Select
              value={activeCounselorId || ''}
              onValueChange={(val) => setView('counselor', val)}
            >
              <SelectTrigger className="h-8 w-52 text-xs">
                <SelectValue placeholder="Select counselor..." />
              </SelectTrigger>
              <SelectContent>
                {counselors.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {viewMode !== 'super_admin' && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info" className="text-[11px] py-0.5 px-2">
              Previewing{' '}
              {viewMode === 'front_desk'
                ? 'Front Desk Dashboard'
                : viewMode === 'counselor'
                  ? `${activeCounselorName}'s Dashboard`
                  : 'EPT Teacher Dashboard'}
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1 px-2.5"
              onClick={() => setView('super_admin')}
            >
              <RotateCcw className="size-3" />
              Back to Super Admin
            </Button>
          </div>
        )}
      </div>

      {viewMode === 'super_admin' && <SuperAdminDashboard />}
      {viewMode === 'front_desk' && <FrontDeskDashboard />}
      {viewMode === 'counselor' && (
        !activeCounselorId ? (
          <div className="rounded-xl border border-border/70 bg-card p-8 text-center text-xs text-muted-foreground">
            {isCounselorsLoading ? 'Loading counselor dashboards...' : 'No active counselors found.'}
          </div>
        ) : (
          <CounselorDashboard
            counselorId={activeCounselorId}
            counselorName={activeCounselorName}
          />
        )
      )}
      {viewMode === 'teacher' && <TeacherDashboard previewAsAdmin />}
    </div>
  )
}

export default function DashboardPage() {
  const role = useAuthStore((s) => s.currentUser.role)

  switch (role) {
    case 'super_admin':
      return <SuperAdminDashboardSwitcherView />
    case 'front_desk':
      return <FrontDeskDashboard />
    case 'counselor':
      return <CounselorDashboard />
    case 'teacher':
      return <TeacherDashboard />
    case 'student':
      return <StudentDashboard />
    case 'referral_agent':
      return <ReferralAgentDashboard />
    default:
      return <SuperAdminDashboard />
  }
}
