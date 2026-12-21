import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Users, CheckCircle, XCircle, ChevronRight, UserCheck, CalendarCheck2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { PersonAvatar } from '@/components/ui/avatar'
import { isMockMode } from '@/lib/api-client'
import { useClasses } from '@/hooks/use-classes'
import { computeConsecutiveAbsences } from './class-alerts-helpers'
import { classes, enrollments as mockEnrollments } from '@/mock'
import type { ClassSession, Enrollment } from '@/types'

export function ClassAttendanceWidget() {
  const { data: liveClassesData, isLoading: isClassesLoading, isError: isClassesError } = useClasses()
  const [selectedClassId, setSelectedClassId] = useState<string>('')

  const activeClasses = useMemo(() => {
    if (!isMockMode()) {
      const rawList = Array.isArray(liveClassesData)
        ? liveClassesData
        : (liveClassesData as any)?.classes || []

      return rawList.map((c: any) => {
        const rawEnrollments = Array.isArray(c.enrollments) ? c.enrollments : []
        const rawAttendance = Array.isArray(c.attendanceRecords) ? c.attendanceRecords : []

        const classEnrollments = rawEnrollments.map((e: any) => {
          const studentRecords = rawAttendance.filter((r: any) => r.studentId === e.studentId)
          const presentCount = studentRecords.filter((r: any) => r.status === 'PRESENT' || r.status === 'LATE').length
          const attendancePct = studentRecords.length > 0
            ? Math.round((presentCount / studentRecords.length) * 100)
            : (typeof e.attendancePct === 'number' ? e.attendancePct : null)
          const consecutiveAbsentCount = Math.max(
            computeConsecutiveAbsences(studentRecords),
            typeof e.lastConsecutiveAbsentCount === 'number' ? e.lastConsecutiveAbsentCount : 0
          )

          return {
            id: e.id,
            classId: c.id,
            studentId: e.studentId,
            studentName: e.student ? `${e.student.firstName || ''} ${e.student.lastName || ''}`.trim() || 'Student' : 'Student',
            enrolledAt: e.enrolledAt ? String(e.enrolledAt).slice(0, 10) : 'Enrolled',
            attendancePct,
            consecutiveAbsentCount,
          }
        })

        const totalEnrolled = classEnrollments.length
        const validPcts = classEnrollments
          .map((e: any) => e.attendancePct)
          .filter((pct: any): pct is number => typeof pct === 'number')
        const avgAttendance = validPcts.length > 0
          ? Math.round(validPcts.reduce((acc: number, v: number) => acc + v, 0) / validPcts.length)
          : null

        const presentToday = typeof c.presentToday === 'number'
          ? c.presentToday
          : (avgAttendance !== null ? Math.round(totalEnrolled * (avgAttendance / 100)) : null)
        const absentToday = typeof c.absentToday === 'number'
          ? c.absentToday
          : (presentToday !== null ? Math.max(0, totalEnrolled - presentToday) : null)

        return {
          id: c.id,
          name: c.name,
          subject: c.subject || 'General',
          teacherName: c.teacher ? `${c.teacher.firstName || ''} ${c.teacher.lastName || ''}`.trim() || 'Assigned Instructor' : 'Unassigned',
          schedule: typeof c.schedule === 'string' ? c.schedule : c.schedule?.timing || 'Schedule TBD',
          capacity: typeof c.capacity === 'number' ? c.capacity : null,
          classEnrollments,
          totalEnrolled,
          avgAttendance,
          presentToday,
          absentToday,
        }
      })
    }

    return classes.map((cls: ClassSession) => {
      const classEnrollments = mockEnrollments.filter((e: Enrollment) => e.classId === cls.id)
      const totalEnrolled = classEnrollments.length || cls.enrolledCount || 15
      const avgAttendance = classEnrollments.length > 0
        ? Math.round(classEnrollments.reduce((acc: number, e: Enrollment) => acc + (e.attendancePct || 85), 0) / classEnrollments.length)
        : 88

      return {
        ...cls,
        classEnrollments,
        totalEnrolled,
        avgAttendance,
        presentToday: Math.round(totalEnrolled * (avgAttendance / 100)),
        absentToday: totalEnrolled - Math.round(totalEnrolled * (avgAttendance / 100)),
      }
    })
  }, [liveClassesData])

  const selectedClass = useMemo(() => {
    return activeClasses.find((c: any) => c.id === selectedClassId) || activeClasses[0]
  }, [activeClasses, selectedClassId])

  return (
    <Card className="shadow-sm">
      <CardHeader className="border-b border-border/60 pb-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <CalendarCheck2 className="size-4 text-primary" />
              Student Attendance Across Every Class
            </CardTitle>
            <CardDescription className="text-xs">
              Front Desk live overview of class rosters and student attendance records.
            </CardDescription>
          </div>

          <Link to="/classes">
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1">
              View All Classes & Rosters <ChevronRight className="size-3.5" />
            </Button>
          </Link>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {isClassesLoading && !isMockMode() ? (
          <p className="py-6 text-center text-xs text-muted-foreground">Loading class attendance...</p>
        ) : isClassesError && !isMockMode() ? (
          <p className="py-6 text-center text-xs text-danger-600">Unable to load class attendance from the server.</p>
        ) : activeClasses.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">No active classes available.</p>
        ) : null}

        {/* Class Selector Badges */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {activeClasses.map((cls: any) => {
            const isSelected = cls.id === (selectedClass?.id || selectedClassId)
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedClassId(cls.id)}
                className={`flex items-center gap-2 shrink-0 rounded-lg border px-3 py-2 text-xs transition-colors ${
                  isSelected
                    ? 'border-primary bg-primary/10 text-primary font-semibold shadow-xs'
                    : 'border-border/70 bg-background text-muted-foreground hover:bg-muted/50'
                }`}
              >
                <BookOpen className="size-3.5" />
                <span>{cls.name}</span>
                <Badge variant={isSelected ? 'default' : 'secondary'} className="text-[10px] py-0 px-1.5 font-tabular">
                  {cls.avgAttendance !== null && cls.avgAttendance !== undefined ? `${cls.avgAttendance}%` : `${cls.totalEnrolled} Enrolled`}
                </Badge>
              </button>
            )
          })}
        </div>

        {/* Selected Class Attendance Breakdown */}
        {selectedClass && (
          <div className="rounded-lg border border-border/70 bg-muted/20 p-4 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-border/60 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-foreground">{selectedClass.name}</h4>
                  <Badge variant="outline" className="text-[10px] font-normal uppercase">
                    {selectedClass.subject}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Instructor: <span className="font-medium text-foreground">{selectedClass.teacherName}</span> · Schedule: {selectedClass.schedule}
                </p>
              </div>

              <div className="flex items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 px-2.5 py-1 rounded-md">
                  <CheckCircle className="size-3.5 text-emerald-600" />
                  <span className="font-semibold">{selectedClass.presentToday ?? 'N/A'}</span> Present
                </div>
                <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 text-rose-700 px-2.5 py-1 rounded-md">
                  <XCircle className="size-3.5 text-rose-600" />
                  <span className="font-semibold">{selectedClass.absentToday ?? 'N/A'}</span> Absent
                </div>
                <div className="flex items-center gap-1.5 bg-sky-50 border border-sky-200 text-sky-700 px-2.5 py-1 rounded-md">
                  <Users className="size-3.5 text-sky-600" />
                  <span className="font-semibold">{selectedClass.totalEnrolled}</span> Total
                </div>
              </div>
            </div>

            {/* Student Roster Attendance List */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <UserCheck className="size-3.5 text-muted-foreground" />
                Enrolled Students Attendance Roster ({selectedClass.classEnrollments.length})
              </p>

              {selectedClass.classEnrollments.length === 0 ? (
                <p className="text-xs text-muted-foreground italic py-3 text-center">
                  No active student enrollments logged for this class session.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {selectedClass.classEnrollments.map((enr: any) => {
                    const hasPct = typeof enr.attendancePct === 'number'
                    const pct = hasPct ? enr.attendancePct : null
                    const isGood = pct !== null && pct >= 80
                    const isModerate = pct !== null && pct >= 65 && pct < 80

                    return (
                      <div
                        key={enr.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-background p-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <PersonAvatar name={enr.studentName} className="size-7" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{enr.studentName}</p>
                            <p className="truncate text-[10px] text-muted-foreground">Enrolled: {enr.enrolledAt}</p>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <Badge
                            className={`text-[10px] py-0 font-tabular font-semibold ${
                              pct === null
                                ? 'bg-muted text-muted-foreground border-border'
                                : isGood
                                ? 'bg-emerald-500/15 text-emerald-700 border-emerald-300'
                                : isModerate
                                ? 'bg-amber-500/15 text-amber-700 border-amber-300'
                                : 'bg-rose-500/15 text-rose-700 border-rose-300'
                            }`}
                          >
                            {pct !== null ? `${pct}% Att.` : 'No log'}
                          </Badge>
                          {typeof enr.consecutiveAbsentCount === 'number' && enr.consecutiveAbsentCount >= 4 && (
                            <Badge className="bg-rose-600 text-white text-[9px] py-0 px-1.5 leading-4">
                              {enr.consecutiveAbsentCount} abs
                            </Badge>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
