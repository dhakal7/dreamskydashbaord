import { useState, useMemo } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { BookOpen, Users, ClipboardCheck, ArrowLeft, GraduationCap, Check, X, Plus, FileText, Phone, Trash2, UserMinus } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EmptyState } from '@/components/shared/empty-state'
import { ClassStatusBadge } from '@/components/shared/status-badges'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { SearchableStudentPicker } from '@/components/shared/searchable-student-picker'
import { useAuthStore } from '@/store/auth-store'
import { hasPermission } from '@/lib/rbac'
import { classes as mockAllClasses } from '@/mock'
import { getClassEnrollments, getClassAttendance, getClassMaterials } from './selectors'
import { useAttendanceStore, type StudentPresence } from './attendance-store'
import { useClassMaterialsStore, type AddMaterialData } from './materials-store'
import { StudentClassProfileDialog } from './components/student-class-profile-dialog'
import { isMockMode } from '@/lib/api-client'
import {
  classKeys,
  useClass,
  useClasses,
  useClassAttendance,
  useMarkAttendance,
  useClassContent,
  useEnrollStudent,
  useUnenrollStudent,
} from '@/hooks/use-classes'
import { useStudents } from '@/hooks/use-students'
import { useStudentsStore } from '@/features/students/store'
import { classApi } from '@/api/class-api'
import dayjs from 'dayjs'

const tabs = [
  { id: 'roster', label: 'Roster' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'materials', label: 'Materials' },
]

export default function ClassDetailPage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const role = useAuthStore((s) => s.currentUser?.role ?? 'front_desk')
  const submitAttendanceMock = useAttendanceStore((s) => s.submitAttendance)
  const unenrollStudentMock = useAttendanceStore((s) => s.unenrollStudent)
  const addMaterialMock = useClassMaterialsStore((s) => s.addMaterial)
  const removeMaterialMock = useClassMaterialsStore((s) => s.removeMaterial)
  const markAttendanceApi = useMarkAttendance()
  const enrollStudentMock = useAttendanceStore((s) => s.enrollStudent)
  const enrollMutation = useEnrollStudent()
  const unenrollMutation = useUnenrollStudent()
  const canFetchStudents = !['teacher', 'student'].includes(role)
  const { data: liveStudentsData } = useStudents({ limit: 100, type: 'all' }, { enabled: canFetchStudents })
  const mockStudents = useStudentsStore((s) => s.students)
  const [admitDialogOpen, setAdmitDialogOpen] = useState(false)
  const [targetStudentId, setTargetStudentId] = useState('')
  const [isAdmitting, setIsAdmitting] = useState(false)

  const today = dayjs().format('YYYY-MM-DD')
  const [todayPresence, setTodayPresence] = useState<Record<string, boolean>>({})

  // Student profile dialog state
  const [profileDialogOpen, setProfileDialogOpen] = useState(false)
  const [selectedStudent, setSelectedStudent] = useState<{ id: string; name: string } | null>(null)

  // Add material dialog state
  const [materialDialogOpen, setMaterialDialogOpen] = useState(false)
  const [newMaterialTitle, setNewMaterialTitle] = useState('')
  const [newMaterialType, setNewMaterialType] = useState<string>('material')
  const [newMaterialDescription, setNewMaterialDescription] = useState('')
  const [newMaterialDueDate, setNewMaterialDueDate] = useState('')
  const [newMaterialUrl, setNewMaterialUrl] = useState('')
  const [newMaterialFile, setNewMaterialFile] = useState<File | null> (null)
  const [newMaterialFileName, setNewMaterialFileName] = useState('')
  const [isUploadingMaterial, setIsUploadingMaterial] = useState(false)

  const canManageMaterials = isMockMode()
    ? role !== 'student'
    : role === 'super_admin' || role === 'branch_admin' || role === 'teacher'

  // Live mode: fetch class from backend; mock mode: read from mock store
  const {
    data: liveClass,
    isLoading: isClassLoading,
    isError: isClassError,
    error: classError,
    refetch: refetchClass,
  } = useClass(id!)
  const {
    data: liveContent,
    isLoading: isContentLoading,
    isError: isContentError,
    refetch: refetchContent,
  } = useClassContent(id!)
  const {
    data: liveAttendance,
    isLoading: isAttendanceLoading,
    isError: isAttendanceError,
    refetch: refetchAttendance,
  } = useClassAttendance(id!)
  const { data: allClassesData, isLoading: isClassesListLoading } = useClasses()

  const availableStudents = useMemo(() => {
    if (!isMockMode()) {
      const rawStudents = liveStudentsData?.students || (Array.isArray(liveStudentsData) ? liveStudentsData : [])
      return rawStudents.map((s: any) => ({
        id: s.id,
        studentId: s.studentId || s.id,
        name: `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.email || 'Student',
        email: s.email || '',
        phone: s.phone || '',
      }))
    }
    return mockStudents.map((s) => ({ id: s.id, studentId: s.studentId || s.id, name: s.name, email: s.email, phone: s.phone || '' }))
  }, [liveStudentsData, mockStudents])

  const liveClassFromList = Array.isArray(allClassesData)
    ? (allClassesData as any).find((c: any) => c.id === id)
    : (allClassesData as any)?.classes?.find((c: any) => c.id === id)

  const activeLiveClass = liveClass || liveClassFromList

  const mockCls = mockAllClasses.find((c) => c.id === id)
  const mockEnrollCount = getClassEnrollments(id!).length || mockCls?.enrolledCount || 0

  // In live mode, never fall back to mockCls or mock enrollment counts
  const cls = !isMockMode()
    ? activeLiveClass
      ? {
          id: activeLiveClass.id,
          name: activeLiveClass.name,
          subject: (activeLiveClass.subject ?? 'IELTS') as any,
          teacherId: activeLiveClass.teacherId,
          teacherName: activeLiveClass.teacher
            ? `${activeLiveClass.teacher.firstName || ''} ${activeLiveClass.teacher.lastName || ''}`.trim()
            : 'Unassigned',
          schedule: (activeLiveClass.schedule as any)?.timing || String(activeLiveClass.schedule || 'Unscheduled'),
          room: activeLiveClass.room || 'Assigned Room',
          startDate: activeLiveClass.startDate ?? activeLiveClass.createdAt,
          endDate: activeLiveClass.endDate ?? activeLiveClass.createdAt,
          capacity: activeLiveClass.capacity || 20,
          enrolledCount: Array.isArray(activeLiveClass.enrollments)
            ? activeLiveClass.enrollments.length
            : (activeLiveClass._count?.enrollments ?? 0),
          status: (activeLiveClass.status?.toLowerCase() ?? 'ongoing') as any,
          nextSessionAt: activeLiveClass.startDate ?? activeLiveClass.createdAt,
        }
      : null
    : mockCls
      ? {
          ...mockCls,
          enrolledCount: mockEnrollCount,
        }
      : null

  if (!isMockMode() && (isClassLoading || isClassesListLoading) && !cls) {
    return (
      <div className="flex items-center justify-center p-12 text-sm text-muted-foreground">
        Loading class details...
      </div>
    )
  }

  if (!isMockMode() && isClassError && !cls) {
    return (
      <div className="space-y-5">
        <PageHeader title="Class Details" />
        <Card className="p-6 border-destructive/40 bg-destructive/5 flex flex-col items-center justify-center gap-2 text-center">
          <p className="text-sm font-semibold text-destructive">Failed to load class details</p>
          <p className="text-xs text-muted-foreground">
            {(classError as Error)?.message || 'Unable to fetch class information from the server.'}
          </p>
          <div className="flex items-center gap-2 mt-1">
            <Button size="sm" variant="outline" onClick={() => refetchClass()}>
              Retry
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link to="/classes">Back to Classes</Link>
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  if (!cls) {
    return (
      <div className="space-y-5">
        <PageHeader title="Class Details" />
        <EmptyState
          icon={BookOpen}
          title="Class not found"
          description={`No class found with ID ${id}.`}
          action={
            <Button asChild variant="outline" className="mt-2">
              <Link to="/classes">Back to Classes</Link>
            </Button>
          }
        />
      </div>
    )
  }

  const handleTogglePresence = (studentId: string) => {
    setTodayPresence((prev) => ({
      ...prev,
      [studentId]: !prev[studentId],
    }))
  }

  const handleSubmitAttendance = () => {
    if (!cls) return

    if (!isMockMode()) {
      // Live mode: get roster from live class enrollments
      const liveRoster = activeLiveClass?.enrollments ?? []
      const records = liveRoster.map((e: any) => ({
        studentId: e.studentId,
        status: (todayPresence[e.studentId] ?? false) ? 'PRESENT' : 'ABSENT',
      }))
      markAttendanceApi.mutate(
        { classId: cls.id, body: { records, date: today } },
        {
          onSuccess: () => {
            setTodayPresence({})
          },
        }
      )
    } else {
      // Mock mode: write to local store
      const roster = getClassEnrollments(cls.id)
      const presenceList: StudentPresence[] = roster.map((e) => ({
        studentId: e.studentId,
        present: todayPresence[e.studentId] ?? false,
      }))
      submitAttendanceMock(cls.id, cls.name, today, presenceList)
      setTodayPresence({})
      toast.success('Attendance submitted successfully')
    }
  }

  const handleOpenStudentProfile = (studentId: string, studentName: string) => {
    setSelectedStudent({ id: studentId, name: studentName })
    setProfileDialogOpen(true)
  }

  const handleAddMaterial = async () => {
    if (!cls || !newMaterialTitle.trim()) return
    setIsUploadingMaterial(true)
    try {
      if (!isMockMode()) {
        const trimmedDescription = newMaterialDescription.trim() || undefined
        const trimmedUrl = newMaterialUrl.trim() || undefined
        // Live mode: call backend API to create class content with aligned fields
        await classApi.createContent(cls.id, {
          title: newMaterialTitle.trim(),
          type: newMaterialType.toUpperCase(),
          body: trimmedDescription,
          description: trimmedDescription,
          fileUrl: trimmedUrl,
          url: trimmedUrl,
          dueDate: newMaterialDueDate || undefined,
        })
        await qc.invalidateQueries({ queryKey: classKeys.content(cls.id) })
        toast.success('Material added successfully')
      } else {
        // Mock mode: write to local store
        await addMaterialMock(cls.id, {
          title: newMaterialTitle.trim(),
          type: newMaterialType as AddMaterialData['type'],
          dueDate: newMaterialDueDate || undefined,
          file: newMaterialFile || undefined,
        })
        toast.success('Material added successfully')
      }
      setNewMaterialTitle('')
      setNewMaterialType('material')
      setNewMaterialDescription('')
      setNewMaterialDueDate('')
      setNewMaterialUrl('')
      setNewMaterialFile(null)
      setNewMaterialFileName('')
      setMaterialDialogOpen(false)
    } catch (err: any) {
      toast.error(err.message || 'Failed to add material')
    } finally {
      setIsUploadingMaterial(false)
    }
  }

  const handleMaterialFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      setNewMaterialFile(file)
      setNewMaterialFileName(file.name)
    }
  }

  const handleUnenroll = (studentId: string, studentName: string) => {
    if (!cls) return
    if (!window.confirm(`Are you sure you want to remove "${studentName}" from this class?`)) {
      return
    }
    if (!isMockMode()) {
      unenrollMutation.mutate({ classId: cls.id, studentId })
    } else {
      unenrollStudentMock(cls.id, studentId)
      toast.success(`${studentName} removed from class`)
    }
  }

  const handleDeleteMaterial = async (materialId: string, title: string) => {
    if (!cls) return
    if (!window.confirm(`Are you sure you want to delete material "${title}"?`)) {
      return
    }
    if (!isMockMode()) {
      try {
        await classApi.deleteContent(cls.id, materialId)
        await qc.invalidateQueries({ queryKey: classKeys.content(cls.id) })
        toast.success(`Material "${title}" deleted`)
      } catch (err: any) {
        toast.error(err.message || 'Failed to delete material')
      }
    } else {
      removeMaterialMock(materialId)
      toast.success(`Material "${title}" deleted`)
    }
  }

  const handleAdmitSubmit = () => {
    if (!cls || !targetStudentId) {
      toast.error('Please select a student to admit')
      return
    }
    if (cls.capacity > 0 && cls.enrolledCount >= cls.capacity) {
      toast.error(`Class has reached maximum capacity (${cls.capacity} seats).`)
      return
    }
    const student = availableStudents.find((s) => s.id === targetStudentId)
    setIsAdmitting(true)
    if (!isMockMode()) {
      enrollMutation.mutate(
        { classId: cls.id, studentId: targetStudentId },
        {
          onSuccess: () => {
            setIsAdmitting(false)
            setAdmitDialogOpen(false)
            setTargetStudentId('')
          },
          onError: () => {
            setIsAdmitting(false)
          },
        }
      )
    } else {
      enrollStudentMock({
        id: `enr-${Date.now()}`,
        classId: cls.id,
        studentId: targetStudentId,
        studentName: student?.name || 'Student',
        studentEmail: student?.email || '',
        studentPhone: student?.phone || '',
        enrolledAt: new Date().toISOString(),
        attendancePct: 0,
        progress: 0,
      })
      setIsAdmitting(false)
      setAdmitDialogOpen(false)
      setTargetStudentId('')
      toast.success(`Enrolled ${student?.name || 'Student'} into ${cls.name}!`)
    }
  }

  const liveEnrollments = activeLiveClass?.enrollments
  const liveStudentStatsMap = new Map<string, { attendancePct: number | null; consecutiveAbsentCount: number }>()
  if (!isMockMode() && Array.isArray(liveAttendance?.studentStats)) {
    for (const stat of liveAttendance.studentStats) {
      liveStudentStatsMap.set(stat.studentId, {
        attendancePct: stat.attendancePct,
        consecutiveAbsentCount: stat.consecutiveAbsentCount,
      })
    }
  }
  const storeEnrollments = (getClassEnrollments(cls?.id ?? '').length > 0 ? getClassEnrollments(cls?.id ?? '') : getClassEnrollments(id!))
  const roster = !isMockMode()
    ? Array.isArray(liveEnrollments)
      ? liveEnrollments.map((e: any) => {
          const stat = liveStudentStatsMap.get(e.studentId)
          const streak = Math.max(
            stat?.consecutiveAbsentCount ?? 0,
            typeof e.lastConsecutiveAbsentCount === 'number' ? e.lastConsecutiveAbsentCount : 0
          )
          return {
            id: e.id,
            classId: cls.id,
            studentId: e.studentId,
            studentName: e.student ? `${e.student.firstName || ''} ${e.student.lastName || ''}`.trim() : 'Student',
            studentPhone: e.student?.phone || '',
            enrolledAt: e.enrolledAt,
            attendancePct: stat?.attendancePct ?? null,
            consecutiveAbsentCount: streak,
            progress: null as number | null,
          }
        })
      : []
    : storeEnrollments
  const attendance = !isMockMode()
    ? (liveAttendance?.sessions ?? []).map((s) => ({
        id: s.id,
        classId: cls.id,
        className: cls.name,
        date: s.date,
        presentCount: s.presentCount + s.lateCount,
        absentCount: s.absentCount,
        lateCount: s.lateCount,
        excusedCount: s.excusedCount,
        totalCount: s.totalCount,
      }))
    : getClassAttendance(cls?.id ?? '')
  const materials = !isMockMode()
    ? (liveContent ?? []).map((c) => {
        const resolvedFileUrl = c.fileUrl ?? c.url ?? undefined
        const resolvedDescription = c.body ?? c.description ?? undefined
        return {
          id: c.id,
          classId: c.classId,
          title: c.title,
          type: (c.type?.toLowerCase() as any) ?? 'material',
          uploadedAt: c.createdAt,
          dueDate: c.dueDate ?? undefined,
          fileUrl: resolvedFileUrl,
          fileName: resolvedFileUrl ? c.title : undefined,
          fileSize: undefined,
          fileType: undefined,
          description: resolvedDescription,
        }
      })
    : getClassMaterials(cls?.id ?? '')
  const enrollmentPct = cls && cls.capacity > 0 ? Math.round((cls.enrolledCount / cls.capacity) * 100) : 0

  return (
    <>
      <div className="space-y-5">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" className="size-8 -ml-2 text-muted-foreground hover:text-foreground">
            <Link to="/classes"><ArrowLeft /></Link>
          </Button>
          <PageHeader title={cls.name} description={cls.schedule} />
        </div>

        <Card className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 mb-1">
                <h2 className="text-xl font-bold">{cls.name}</h2>
                <ClassStatusBadge status={cls.status} />
              </div>
              <p className="text-sm text-muted-foreground">{cls.room} · {cls.schedule}</p>
            </div>
            <div className="flex shrink-0 items-center gap-6">
              <div className="text-center">
                <p className="text-xs text-muted-foreground">Enrolled</p>
                <p className="text-lg font-bold font-tabular">{cls.enrolledCount}<span className="text-muted-foreground font-normal">/{cls.capacity}</span></p>
              </div>
              <div className="text-center">
                <p className="text-xs text-muted-foreground">Fill</p>
                <p className={`text-lg font-bold font-tabular ${cls.capacity > 0 && cls.enrolledCount > cls.capacity ? 'text-rose-600' : ''}`}>
                  {enrollmentPct}%
                </p>
              </div>
            </div>
          </div>
          {cls.capacity > 0 && cls.enrolledCount > cls.capacity && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-800">
              <strong>Over Capacity Warning:</strong> This batch currently has {cls.enrolledCount} enrolled students against a capacity of {cls.capacity} seats ({enrollmentPct}%). Existing enrollments are preserved; new student admissions are blocked until seats open.
            </div>
          )}
        </Card>

        <Tabs defaultValue="roster" className="w-full">
          <TabsList className="w-full justify-start sm:w-auto h-10 min-w-max">
            {tabs.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id}>{tab.label}</TabsTrigger>
            ))}
          </TabsList>

          <div className="mt-5 space-y-4">
            <TabsContent value="roster">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle>Class Roster</CardTitle>
                    <CardDescription>{roster.length} enrolled students</CardDescription>
                  </div>
                  {hasPermission(role, 'classes.manage') && (
                    <Button
                      size="sm"
                      className="gap-1.5 h-8 text-xs bg-primary hover:bg-primary/90 text-white"
                      disabled={cls.capacity > 0 && cls.enrolledCount >= cls.capacity}
                      onClick={() => setAdmitDialogOpen(true)}
                    >
                      <Plus className="size-3.5" />
                      {cls.capacity > 0 && cls.enrolledCount >= cls.capacity ? 'Class Full' : '+ Admit Student'}
                    </Button>
                  )}
                </CardHeader>
                <CardContent>
                  {roster.length === 0 && (
                    <EmptyState icon={Users} title="No students enrolled yet" className="py-8" />
                  )}
                  <div className="space-y-2.5">
                    {roster.map((e) => {
                      const isPresent = todayPresence[e.studentId]
                      const isToggled = e.studentId in todayPresence
                      return (
                        <div
                          key={e.id}
                          onClick={() => handleTogglePresence(e.studentId)}
                          className={`rounded-lg border p-3 flex items-center justify-between cursor-pointer transition-colors ${
                            isToggled
                              ? isPresent
                                ? 'border-green-400 bg-green-50/40 dark:bg-green-950/20'
                                : 'border-red-400 bg-red-50/40 dark:bg-red-950/20'
                              : 'border-border/70 hover:bg-accent/50'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className={`size-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 ${
                              isToggled
                                ? isPresent
                                  ? 'bg-green-500'
                                  : 'bg-red-500'
                                : 'bg-muted-foreground/30'
                            }`}>
                              {isToggled ? (
                                isPresent ? <Check className="size-4" /> : <X className="size-4" />
                              ) : (
                                '?'
                              )}
                            </div>
                            <div>
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation()
                                  handleOpenStudentProfile(e.studentId, e.studentName)
                                }}
                                className="text-[13px] font-medium hover:text-primary hover:underline text-left"
                              >
                                {e.studentName}
                              </button>
                              <div className="flex items-center gap-2">
                                <p className="text-xs text-muted-foreground">Enrolled {dayjs(e.enrolledAt).format('MMM D, YYYY')}</p>
                                {(e as any).studentPhone && (
                                  <a
                                    href={`tel:${(e as any).studentPhone}`}
                                    onClick={(ev) => ev.stopPropagation()}
                                    className="flex items-center gap-0.5 text-[11px] text-primary hover:underline"
                                  >
                                    <Phone className="size-2.5" />
                                    {(e as any).studentPhone}
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-4 text-xs text-muted-foreground">
                            {e.progress !== null && e.progress !== undefined && (
                              <span className="font-tabular">{e.progress}% progress</span>
                            )}
                            {typeof (e as any).consecutiveAbsentCount === 'number' && (e as any).consecutiveAbsentCount >= 4 && (
                              <Badge className="bg-rose-600 text-white text-[10px] py-0 px-1.5">
                                {(e as any).consecutiveAbsentCount} Absent in a row
                              </Badge>
                            )}
                            {e.attendancePct !== null && e.attendancePct !== undefined && (
                              <span className="font-tabular">{e.attendancePct}% attendance</span>
                            )}
                            {hasPermission(role, 'classes.manage') && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-7 text-muted-foreground hover:text-red-600 hover:bg-red-50"
                                disabled={unenrollMutation.isPending}
                                onClick={(ev) => {
                                  ev.stopPropagation()
                                  handleUnenroll(e.studentId, e.studentName)
                                }}
                                title="Remove student from class"
                              >
                                <UserMinus className="size-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  {role !== 'student' && roster.length > 0 && (
                    <div className="mt-4 flex justify-end border-t pt-4">
                      <Button onClick={handleSubmitAttendance} disabled={markAttendanceApi.isPending} className="gap-2">
                        <ClipboardCheck className="size-4" />
                        {markAttendanceApi.isPending ? 'Submitting…' : 'Submit Attendance'}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="attendance">
              <Card>
                <CardHeader>
                  <CardTitle>Attendance History</CardTitle>
                  <CardDescription>Recent session records</CardDescription>
                </CardHeader>
                <CardContent>
                  {!isMockMode() && isAttendanceLoading ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">
                      Loading attendance records…
                    </div>
                  ) : !isMockMode() && isAttendanceError ? (
                    <div className="py-6 flex flex-col items-center justify-center gap-2 text-center">
                      <p className="text-xs font-semibold text-destructive">Failed to load attendance history</p>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => refetchAttendance()}>
                        Retry
                      </Button>
                    </div>
                  ) : attendance.length === 0 ? (
                    <EmptyState
                      icon={ClipboardCheck}
                      title="No attendance recorded yet"
                      description="Select present or absent for each student in the Roster tab and click 'Submit Attendance' to save daily attendance records."
                      className="py-8"
                    />
                  ) : null}
                  <div className="space-y-2.5">
                    {attendance.map((a) => {
                      const pct = a.totalCount > 0 ? Math.round((a.presentCount / a.totalCount) * 100) : 0
                      return (
                        <div key={a.id} className="rounded-lg border border-border/70 p-3">
                          <div className="flex items-center justify-between text-[13px]">
                            <span className="font-medium">{a.className}</span>
                            <span className="text-xs text-muted-foreground font-tabular">{dayjs(a.date).format('MMM D, YYYY')}</span>
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <Progress value={pct} className="flex-1" />
                            <span className="w-24 shrink-0 text-right text-xs text-muted-foreground font-tabular">
                              {a.presentCount}/{a.totalCount} ({pct}%)
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="materials">
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle>Materials & Assignments</CardTitle>
                      <CardDescription>{materials.length} items</CardDescription>
                    </div>
                    {canManageMaterials && (
                      <Button size="sm" onClick={() => setMaterialDialogOpen(true)} className="gap-1">
                        <Plus className="size-4" />
                        Add Material
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {!isMockMode() && isContentLoading ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">
                      Loading class materials…
                    </div>
                  ) : !isMockMode() && isContentError ? (
                    <div className="py-6 flex flex-col items-center justify-center gap-2 text-center">
                      <p className="text-xs font-semibold text-destructive">Failed to load class materials</p>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => refetchContent()}>
                        Retry
                      </Button>
                    </div>
                  ) : materials.length === 0 ? (
                    <EmptyState icon={GraduationCap} title="No materials uploaded yet" className="py-8" />
                  ) : null}
                  <div className="space-y-2.5">
                    {materials.map((m) => (
                      <div key={m.id} className="rounded-lg border border-border/70 p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="text-[13px] font-medium">{m.title}</p>
                              <Badge variant={m.type === 'assignment' ? 'default' : 'secondary'} className="text-[10px] py-0 shrink-0">
                                {m.type}
                              </Badge>
                            </div>
                            {(m as any).description && (
                              <p className="mt-1 text-xs text-muted-foreground">{(m as any).description}</p>
                            )}
                            {(m.fileName || m.fileUrl) && (
                              <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                                <FileText className="size-3" />
                                <span>{m.fileName || m.title}</span>
                                {m.fileSize !== undefined && (
                                  <>
                                    <span>•</span>
                                    <span>{m.fileSize} KB</span>
                                  </>
                                )}
                                {m.fileUrl && (
                                  <>
                                    <span>•</span>
                                    <a
                                      href={m.fileUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      download={isMockMode() ? m.fileName : undefined}
                                      className="text-primary hover:underline"
                                    >
                                      {isMockMode() ? 'Download' : 'Open Resource'}
                                    </a>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                          {canManageMaterials && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-red-600 hover:bg-red-50 shrink-0"
                              onClick={() => handleDeleteMaterial(m.id, m.title)}
                              title="Delete material"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Uploaded {dayjs(m.uploadedAt).format('MMM D, YYYY')}
                          {m.dueDate && <span> • Due {dayjs(m.dueDate).format('MMM D')}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </div>
        </Tabs>
      </div>

      {/* ── Student Class Profile Dialog ── */}
      {selectedStudent && isMockMode() && (
        <StudentClassProfileDialog
          open={profileDialogOpen}
          onOpenChange={setProfileDialogOpen}
          studentId={selectedStudent.id}
          studentName={selectedStudent.name}
          classId={cls.id}
          className={cls.name}
        />
      )}

      {/* ── Add Material Dialog ── */}
      <Dialog open={materialDialogOpen} onOpenChange={setMaterialDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Material</DialogTitle>
            <DialogDescription>
              {isMockMode()
                ? 'Upload a new material or assignment for this class.'
                : 'Publish a material, assignment, or resource link for this class.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Title</label>
              <Input
                placeholder="e.g. IELTS Reading Practice"
                value={newMaterialTitle}
                onChange={(e) => setNewMaterialTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Type</label>
              <Select value={newMaterialType} onValueChange={setNewMaterialType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="material">Material</SelectItem>
                  <SelectItem value="assignment">Assignment</SelectItem>
                  <SelectItem value="note">Note</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Description / Notes (optional)</label>
              <Input
                placeholder="Instructions or summary..."
                value={newMaterialDescription}
                onChange={(e) => setNewMaterialDescription(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Due Date (optional)</label>
              <Input
                type="date"
                value={newMaterialDueDate}
                onChange={(e) => setNewMaterialDueDate(e.target.value)}
              />
            </div>

            {!isMockMode() ? (
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Resource URL (optional)</label>
                <Input
                  type="url"
                  placeholder="https://drive.google.com/..."
                  value={newMaterialUrl}
                  onChange={(e) => setNewMaterialUrl(e.target.value)}
                />
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="file"
                  id="class-material-file-input"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"
                  className="hidden"
                  onChange={handleMaterialFileChange}
                />
                <label htmlFor="class-material-file-input">
                  <Button variant="outline" size="sm" className="w-full cursor-pointer" asChild>
                    <span>
                      <FileText className="mr-2 size-4" /> Choose File to Upload
                    </span>
                  </Button>
                </label>

                {newMaterialFileName && (
                  <div className="rounded-lg bg-primary/5 border border-primary/20 p-2.5">
                    <p className="text-xs text-muted-foreground">Selected file:</p>
                    <p className="text-sm font-medium text-primary mt-1">{newMaterialFileName}</p>
                    {newMaterialFile && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {(newMaterialFile.size / 1024).toFixed(1)} KB
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMaterialDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddMaterial} disabled={isUploadingMaterial || !newMaterialTitle.trim()}>
              {isUploadingMaterial ? 'Saving...' : 'Add Material'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ADMIT STUDENT MODAL */}
      <Dialog open={admitDialogOpen} onOpenChange={setAdmitDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <GraduationCap className="size-4 text-primary" />
              Admit Student into {cls?.name || 'Class'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Search and select an enrolled student to add them directly to this class roster.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Select Student</label>
              <SearchableStudentPicker
                students={availableStudents}
                value={targetStudentId}
                onChange={setTargetStudentId}
                placeholder="Type student name, email, or phone to search..."
                emptyMessage="No matching students found"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAdmitDialogOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleAdmitSubmit} disabled={isAdmitting || !targetStudentId}>
              {isAdmitting ? 'Admitting…' : 'Admit Student'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
