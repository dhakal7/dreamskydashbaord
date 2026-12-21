import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { PersonAvatar } from '@/components/ui/avatar'
import { EmptyState } from '@/components/shared/empty-state'
import { BookOpen, Clock, ChevronRight, Loader2 } from 'lucide-react'
import { RoleStatCards } from './shared'
import { getTeacherDashboard } from '../role-selectors'
import { useAuthStore } from '@/store/auth-store'
import { isMockMode } from '@/lib/api-client'
import { useMyClasses, useClasses } from '@/hooks/use-classes'
import type { ApiClass } from '@/api/class-api'

const DEFAULT_SCHEDULE_TEXT = 'Sun-Fri · 07:00 AM - 08:00 AM'

export function formatClassSchedule(schedule: unknown, fallback = DEFAULT_SCHEDULE_TEXT): string {
  if (typeof schedule === 'string') {
    const trimmed = schedule.trim()
    return trimmed.length > 0 ? trimmed : fallback
  }

  if (schedule && typeof schedule === 'object' && !Array.isArray(schedule)) {
    const record = schedule as Record<string, unknown>

    if (typeof record.timing === 'string' && record.timing.trim().length > 0) {
      return record.timing.trim()
    }

    const days = typeof record.days === 'string' ? record.days.trim() : ''
    const time = typeof record.time === 'string' ? record.time.trim() : ''
    if (days && time) {
      return `${days} · ${time}`
    }
    if (days || time) {
      return days || time
    }
  }

  return fallback
}

export function TeacherDashboard({ previewAsAdmin = false }: { previewAsAdmin?: boolean } = {}) {
  const navigate = useNavigate()
  const linkedId = useAuthStore((s) => s.currentUser.linkedId)
  const isMock = isMockMode()
  const mockData = getTeacherDashboard(linkedId)
  const myClassesQuery = useMyClasses({ enabled: !previewAsAdmin })
  const allClassesQuery = useClasses({}, { enabled: previewAsAdmin })
  const liveClasses = previewAsAdmin ? allClassesQuery.data : myClassesQuery.data
  const isLoading = previewAsAdmin ? allClassesQuery.isLoading : myClassesQuery.isLoading
  const isError = previewAsAdmin ? allClassesQuery.isError : myClassesQuery.isError
  const error = previewAsAdmin ? allClassesQuery.error : myClassesQuery.error

  const dashboardData = useMemo(() => {
    if (isMock) {
      return {
        ...mockData,
        avgAttendancePct: `${mockData.avgAttendancePct}%`,
        avgProgress: `${mockData.avgProgress}%`,
      }
    }

    const classesList: ApiClass[] = Array.isArray(liveClasses)
      ? liveClasses
      : Array.isArray((liveClasses as { classes?: ApiClass[] } | undefined)?.classes)
        ? (liveClasses as { classes: ApiClass[] }).classes
        : []
    const fallbackTeacherName = previewAsAdmin ? 'EPT Instructor' : (useAuthStore.getState().currentUser.name || 'EPT Instructor')
    const classesMapped = classesList.map((c) => {
      const enrolledCount = Array.isArray(c.enrollments)
        ? c.enrollments.length
        : ((c as ApiClass & { _count?: { enrollments?: number } })._count?.enrollments ?? 0)
      const teacherName = c.teacher
        ? `${c.teacher.firstName || ''} ${c.teacher.lastName || ''}`.trim() || fallbackTeacherName
        : fallbackTeacherName

      return {
        id: c.id,
        name: c.name,
        subject: c.subject || (c.name.includes('PTE') ? 'PTE' : 'IELTS'),
        status: (c.status?.toLowerCase() ?? 'ongoing'),
        schedule: formatClassSchedule(c.schedule),
        room: 'Room 101',
        enrolledCount,
        capacity: c.capacity || 20,
        teacherName,
        nextSessionAt: c.startDate ?? c.createdAt,
      }
    })

    const ongoingCount = classesMapped.filter((c) => c.status === 'ongoing' || c.status === 'active').length
    const upcomingCount = classesMapped.filter((c) => c.status === 'upcoming').length
    const totalStudents = classesMapped.reduce((sum, c) => sum + c.enrolledCount, 0)

    return {
      teacher: { name: fallbackTeacherName },
      classes: classesMapped,
      ongoingCount,
      upcomingCount,
      totalStudents,
      avgAttendancePct: '--',
      avgProgress: '--',
    }
  }, [isMock, liveClasses, mockData, previewAsAdmin])

  if (!isMock && isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <Loader2 className="size-8 animate-spin text-primary mb-3" />
        <p className="text-sm text-muted-foreground">Loading your assigned classes...</p>
      </div>
    )
  }

  if (!isMock && isError) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="text-sm font-medium text-destructive">Failed to load classes</p>
        <p className="text-xs text-muted-foreground mt-1">{error?.message || 'Please check your connection and try again.'}</p>
      </div>
    )
  }

  const stats = [
    { label: 'Ongoing Classes', value: dashboardData.ongoingCount, icon: BookOpen, color: '#2563EB', sub: `${dashboardData.upcomingCount} upcoming`, to: '/classes' },
    { label: 'Total Students', value: dashboardData.totalStudents, icon: BookOpen, color: '#7C3AED', to: '/classes' },
    { label: 'Avg. Attendance', value: dashboardData.avgAttendancePct, icon: BookOpen, color: '#16A34A', to: '/classes' },
    { label: 'Avg. Progress', value: dashboardData.avgProgress, icon: BookOpen, color: '#D97706', to: '/classes' },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title={previewAsAdmin ? 'EPT Teacher Overview' : `Welcome back, ${(dashboardData.teacher?.name || 'Teacher').split(' ')[0]}`}
        description={previewAsAdmin ? 'All active IELTS & PTE class batches, rosters, and daily attendance.' : 'Your assigned class batches at a glance.'}
      />

      <RoleStatCards stats={stats} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <BookOpen className="size-4 text-primary" />
            My Class Batches
          </CardTitle>
          <CardDescription>Click any class batch card to manage daily attendance, roster, and materials</CardDescription>
        </CardHeader>
        <CardContent>
          {dashboardData.classes.length === 0 ? (
            <EmptyState icon={BookOpen} title="No classes assigned" className="py-8" />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {dashboardData.classes.map((classItem) => {
                const subjectName = (classItem as any).subject || (classItem.name.includes('PTE') ? 'PTE' : 'IELTS')
                const isIelts = subjectName.toUpperCase() === 'IELTS'
                const pct = Math.min(100, Math.round((classItem.enrolledCount / classItem.capacity) * 100))
                const teacherName = (classItem as any).teacherName || dashboardData.teacher?.name || 'EPT Instructor'

                return (
                  <Card
                    key={classItem.id}
                    className="group relative overflow-hidden transition-all duration-200 hover:shadow-md hover:border-primary/50 cursor-pointer border-border/80"
                    onClick={() => navigate(`/classes/${classItem.id}`)}
                  >
                    <div className="p-4 space-y-3">
                      {/* Header Tag & Status */}
                      <div className="flex items-center justify-between">
                        <Badge
                          variant="outline"
                          className={
                            isIelts
                              ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold text-[11px]'
                              : 'bg-purple-50 text-purple-700 border-purple-200 font-semibold text-[11px]'
                          }
                        >
                          {subjectName} Batch
                        </Badge>
                        <Badge variant="outline" className="text-[10px] py-0.5 bg-emerald-50 text-emerald-700 border-emerald-200">
                          {classItem.status || 'ongoing'}
                        </Badge>
                      </div>

                      {/* Class Title & Schedule */}
                      <div>
                        <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">
                          {classItem.name}
                        </h3>
                        <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                          <Clock className="size-3.5 text-muted-foreground" />
                          <span>{formatClassSchedule(classItem.schedule)}</span>
                          <span>·</span>
                          <span>{classItem.room || 'Room 101'}</span>
                        </div>
                      </div>

                      {/* Instructor */}
                      <div className="flex items-center justify-between pt-1 border-t border-border/50 text-xs">
                        <div className="flex items-center gap-2">
                          <PersonAvatar name={teacherName} className="size-6 text-[10px]" />
                          <span className="text-muted-foreground">Instructor:</span>
                          <span className="font-medium text-foreground">{teacherName}</span>
                        </div>
                      </div>

                      {/* Enrollment Capacity Progress Bar */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-muted-foreground">Class Capacity</span>
                          <span className="font-semibold text-foreground">
                            {classItem.enrolledCount} / {classItem.capacity} Enrolled ({pct}%)
                          </span>
                        </div>
                        <Progress value={pct} className="h-1.5 bg-muted" />
                      </div>

                      {/* Card Action Footer */}
                      <div className="flex items-center justify-end pt-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs gap-1 text-muted-foreground group-hover:text-foreground"
                          onClick={(e) => {
                            e.stopPropagation()
                            navigate(`/classes/${classItem.id}`)
                          }}
                        >
                          View Details
                          <ChevronRight className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
