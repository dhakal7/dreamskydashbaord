import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  BookOpen, UserPlus, Users, Clock, Search, ChevronRight, ClipboardCheck, Pencil, UserCheck, Phone, ClipboardList, Plus as PlusIcon, GraduationCap
} from 'lucide-react'
import dayjs from 'dayjs'

import { useAuthStore } from '@/store/auth-store'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { PersonAvatar } from '@/components/ui/avatar'
import { EmptyState } from '@/components/shared/empty-state'
import { SearchableStudentPicker } from '@/components/shared/searchable-student-picker'

import { api, isMockMode } from '@/lib/api-client'
import { hasPermission } from '@/lib/rbac'
import { canBranchAdminViewRecord, isBranchAdmin } from '@/lib/data-visibility'
import { resolveLeadCategory } from '@/lib/lead-category'
import { useClasses, useEnrollStudent, useMarkAttendance, useUpdateClass } from '@/hooks/use-classes'
import { useCreateLiveLead, useDeleteLiveLead } from '@/hooks/use-leads-live'
import { useStudents } from '@/hooks/use-students'
import { getClassesForRole } from './selectors'
import { useStudentsStore } from '@/features/students/store'
import { useAttendanceStore } from '@/features/classes/attendance-store'
import { teachers as mockTeachers } from '@/mock/staff'

interface FormattedClass {
  id: string
  name: string
  subject: 'IELTS' | 'PTE' | string
  teacherId?: string
  teacherName: string
  schedule: string
  room: string
  capacity: number
  enrolledCount: number
  status: string
  startDate: string
}

interface RosterStudent {
  id: string
  studentId: string
  name: string
  email: string
  phone: string
  enrolledAt: string
  stage: string
}

// Class Capture List: students who enquired only for language/test-prep classes
interface ClassCaptureEntry {
  id: string
  name: string
  phone: string
  email: string
  course: string   // e.g. "IELTS", "PTE"
  note: string
  addedAt: string
}


export default function ClassesPage() {
  const navigate = useNavigate()
  const currentUser = useAuthStore((s) => s.currentUser)
  const role = currentUser?.role ?? 'front_desk'
  const linkedId = currentUser?.linkedId
  const canManageClasses = hasPermission(role, 'classes.manage')

  // Page-level section: 'batches' = admitted class batches | 'capture' = inquiry-only list
  const [sectionTab, setSectionTab] = useState<'batches' | 'capture'>('batches')
  const activeSectionTab = canManageClasses ? sectionTab : 'batches'

  // Class Capture List state (persisted via backend class-only leads in live mode; local state in mock mode)
  const [mockCaptureList, setMockCaptureList] = useState<ClassCaptureEntry[]>([])
  const [captureCourseFilter, setCaptureCourseFilter] = useState<'ALL' | 'IELTS' | 'PTE'>('ALL')
  const [captureDialogOpen, setCaptureDialogOpen] = useState(false)
  const [captureName, setCaptureName] = useState('')
  const [capturePhone, setCapturePhone] = useState('')
  const [captureEmail, setCaptureEmail] = useState('')
  const [captureCourse, setCaptureCourse] = useState('IELTS')
  const [captureNote, setCaptureNote] = useState('')

  const enrollMutation = useEnrollStudent()
  const updateClassMutation = useUpdateClass()
  const markAttendanceMutation = useMarkAttendance()
  const createLeadMutation = useCreateLiveLead()
  const deleteLeadMutation = useDeleteLiveLead()

  function handleAddCapture() {
    if (!captureName.trim() || !capturePhone.trim()) {
      toast.error('Name and phone number are required')
      return
    }

    const mappedCategory = captureCourse === 'IELTS' || captureCourse === 'PTE' ? captureCourse : undefined

    if (!isMockMode()) {
      const nameParts = captureName.trim().split(/\s+/)
      const firstName = nameParts[0]
      const lastName = nameParts.slice(1).join(' ') || firstName
      createLeadMutation.mutate({
        firstName,
        lastName,
        email: captureEmail.trim(),
        phone: capturePhone.trim(),
        source: 'walk_in',
        notes: `Class Enquiry: ${captureCourse}. ${captureNote.trim()}`.trim(),
        academicBackground: {
          isClassOnly: true,
          serviceType: 'CLASS_ONLY',
          testPrepCourse: captureCourse,
          course: captureCourse,
          ...(mappedCategory ? { leadCategory: mappedCategory } : {}),
        },
      })
    } else {
      setMockCaptureList((prev) => [
        ...prev,
        {
          id: `cap-${Date.now()}`,
          name: captureName.trim(),
          phone: capturePhone.trim(),
          email: captureEmail.trim(),
          course: captureCourse,
          note: captureNote.trim(),
          addedAt: new Date().toISOString(),
        },
      ])
      toast.success('Inquiry added to Class Capture List')
    }

    setCaptureName('')
    setCapturePhone('')
    setCaptureEmail('')
    setCaptureCourse('IELTS')
    setCaptureNote('')
    setCaptureDialogOpen(false)
  }

  function handleDeleteCapture(id: string) {
    if (!isMockMode()) {
      deleteLeadMutation.mutate(
        { id, reason: 'Removed from Class Capture List' },
        {
          onSuccess: () => {
            toast.success('Inquiry removed from Capture List')
          },
        }
      )
      return
    }
    setMockCaptureList((prev) => prev.filter((c) => c.id !== id))
    toast.success('Inquiry removed from Capture List')
  }

  // Data queries
  const canFetchStudents = !['teacher', 'student'].includes(role)
  const { data: liveClassesData, isLoading: isLoadingClasses, isError: isClassesError, error: classesError, refetch: refetchClasses } = useClasses()
  const { data: liveStudentsData } = useStudents({ limit: 100, type: 'all' }, { enabled: canFetchStudents })
  const { data: liveClassOnlyData } = useStudents(
    { isClassOnly: true, limit: 200 },
    { enabled: !isMockMode() && canManageClasses }
  )

  const captureList = useMemo<ClassCaptureEntry[]>(() => {
    if (isMockMode()) return mockCaptureList
    const rows = liveClassOnlyData?.students ?? []
    return rows.map((s) => {
      const cat = resolveLeadCategory(s as any)
      const bg = (s.academicBackground as Record<string, unknown> | null) || {}
      const rawCourse =
        cat === 'IELTS' || cat === 'PTE'
          ? cat
          : (typeof bg.testPrepCourse === 'string' && bg.testPrepCourse) ||
            (typeof bg.course === 'string' && bg.course) ||
            'Other'
      return {
        id: s.id,
        name: `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'Student',
        phone: s.phone || '',
        email: s.email || '',
        course: rawCourse,
        note: s.notes || '',
        addedAt: s.createdAt,
      }
    })
  }, [mockCaptureList, liveClassOnlyData])

  const filteredCaptureList = useMemo(() => {
    if (captureCourseFilter === 'ALL') return captureList
    return captureList.filter((entry) => entry.course.toUpperCase() === captureCourseFilter)
  }, [captureList, captureCourseFilter])
  const mockClasses = getClassesForRole(role, linkedId, currentUser?.branchId)
  const mockStudents = useStudentsStore((s) => s.students)
  const mockEnroll = useAttendanceStore((s) => s.enrollments)

  // Live Teachers state
  const [liveTeachers, setLiveTeachers] = useState<Array<{ id: string; name: string; email: string }>>([])

  useEffect(() => {
    if (!isMockMode() && canManageClasses) {
      api.get<any[]>('/users')
        .then((users) => {
          if (Array.isArray(users)) {
            const scopedUsers = isBranchAdmin(currentUser)
              ? users.filter((u) => canBranchAdminViewRecord(currentUser, u))
              : users
            const staffList = scopedUsers.map((u) => ({
              id: u.id,
              name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email,
              email: u.email,
            }))
            setLiveTeachers(staffList)
          }
        })
        .catch(() => {})
    }
  }, [currentUser, canManageClasses])

  // Component state
  const [searchQuery, setSearchQuery] = useState('')
  const [subjectFilter, setSubjectFilter] = useState<'ALL' | 'IELTS' | 'PTE' | 'EPT'>('ALL')

  // Admission Modal State
  const [enrollDialogOpen, setEnrollDialogOpen] = useState(false)
  const [targetClassId, setTargetClassId] = useState('')
  const [targetStudentId, setTargetStudentId] = useState('')
  const [isEnrolling, setIsEnrolling] = useState(false)

  // Edit Class & Assign Teacher State
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [editingClass, setEditingClass] = useState<FormattedClass | null>(null)
  const [editName, setEditName] = useState('')
  const [editSchedule, setEditSchedule] = useState('')
  const [editTeacherId, setEditTeacherId] = useState('')
  const [isUpdatingClass, setIsUpdatingClass] = useState(false)

  // Class Detail Drawer State
  const [selectedClass, setSelectedClass] = useState<FormattedClass | null>(null)
  const [activeTab, setActiveTab] = useState<'roster' | 'attendance' | 'materials'>('roster')
  const [todayPresence, setTodayPresence] = useState<Record<string, boolean>>({})

  // Format classes array
  const formattedClasses = useMemo<FormattedClass[]>(() => {
    if (!isMockMode()) {
      const rawList = Array.isArray(liveClassesData)
        ? liveClassesData
        : (liveClassesData as any)?.classes || []

      const scopedRawList = isBranchAdmin(currentUser)
        ? rawList.filter((c: any) => canBranchAdminViewRecord(currentUser, c, { verifiedBranchScopedApi: true }))
        : rawList

      return scopedRawList.map((c: any) => {
        const subject = c.subject || (c.name?.toUpperCase().includes('PTE') ? 'PTE' : (c.name?.toUpperCase().includes('EPT') ? 'EPT' : 'IELTS'))
        const schedule = typeof c.schedule === 'string' ? c.schedule : c.schedule?.timing || 'Unscheduled'
        const enrolledCount = Array.isArray(c.enrollments)
          ? c.enrollments.length
          : (c._count?.enrollments ?? 0)

        return {
          id: c.id,
          name: c.name,
          subject,
          teacherId: c.teacherId,
          teacherName: c.teacher
            ? `${c.teacher.firstName || ''} ${c.teacher.lastName || ''}`.trim()
            : 'Unassigned',
          schedule,
          room: c.room || 'Assigned Room',
          capacity: c.capacity || 20,
          enrolledCount,
          status: c.status || 'Ongoing',
          startDate: c.startDate || c.createdAt,
        }
      })
    }

    return (mockClasses as any[]).map((c) => {
      const count = mockEnroll.filter((e) => e.classId === c.id).length
      return {
        id: c.id,
        name: c.name,
        subject: c.subject || (c.name.toUpperCase().includes('PTE') ? 'PTE' : (c.name.toUpperCase().includes('EPT') ? 'EPT' : 'IELTS')),
        teacherId: c.teacherId,
        teacherName: c.teacherName || 'EPT Instructor',
        schedule: c.schedule || 'Morning Batch',
        room: c.room || 'Room 101',
        capacity: c.capacity || 20,
        enrolledCount: count,
        status: c.status || 'ongoing',
        startDate: c.startDate || new Date().toISOString(),
      }
    })
  }, [liveClassesData, mockClasses, mockEnroll, currentUser])

  // Filtered classes grid
  const filteredClasses = useMemo(() => {
    return formattedClasses.filter((c) => {
      const matchesSearch =
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.schedule.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.teacherName.toLowerCase().includes(searchQuery.toLowerCase())
      const matchesSubject = subjectFilter === 'ALL' ||
        c.subject.toUpperCase() === subjectFilter ||
        (subjectFilter === 'EPT' && (c.name.toUpperCase().includes('EPT') || c.subject.toUpperCase().includes('EPT')))
      return matchesSearch && matchesSubject
    })
  }, [formattedClasses, searchQuery, subjectFilter])

  // Available students for admission modal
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

  // Open Admission Modal
  function handleOpenAdmitModal(classId: string) {
    setTargetClassId(classId)
    setTargetStudentId('')
    setEnrollDialogOpen(true)
  }

  // Open Edit & Assign Teacher Modal
  function handleOpenEditModal(cls: FormattedClass) {
    setEditingClass(cls)
    setEditName(cls.name)
    setEditSchedule(cls.schedule)
    setEditTeacherId(cls.teacherId || '')
    setEditDialogOpen(true)
  }

  // Submit Class Details & Assign Teacher
  function handleEditSubmit() {
    if (!editingClass) return
    setIsUpdatingClass(true)

    const teacherPool = isMockMode() ? mockTeachers : liveTeachers
    const selectedTeacher = teacherPool.find((t) => t.id === editTeacherId)

    if (!isMockMode()) {
      updateClassMutation.mutate(
        {
          id: editingClass.id,
          data: {
            name: editName.trim(),
            schedule: editSchedule.trim(),
            teacherId: editTeacherId || undefined,
          },
        },
        {
          onSuccess: () => {
            setIsUpdatingClass(false)
            setEditDialogOpen(false)
          },
          onError: () => {
            setIsUpdatingClass(false)
          },
        }
      )
    } else {
      setIsUpdatingClass(false)
      setEditDialogOpen(false)
      toast.success(`Updated ${editName} & assigned ${selectedTeacher?.name || 'Teacher'} successfully!`)
    }
  }

  // Submit Admission / Enrollment
  function handleAdmitSubmit() {
    if (!targetClassId || !targetStudentId) {
      toast.error('Please select both a class and a student.')
      return
    }

    const cls = formattedClasses.find((c) => c.id === targetClassId)
    if (cls && cls.capacity > 0 && cls.enrolledCount >= cls.capacity) {
      toast.error(
        cls.enrolledCount > cls.capacity
          ? `This batch is over capacity (${cls.enrolledCount}/${cls.capacity}). New enrollments are blocked.`
          : `Class has reached maximum capacity (${cls.capacity} seats).`
      )
      return
    }
    const st = availableStudents.find((s) => s.id === targetStudentId)

    setIsEnrolling(true)
    if (!isMockMode()) {
      enrollMutation.mutate(
        { classId: targetClassId, studentId: targetStudentId },
        {
          onSuccess: () => {
            setIsEnrolling(false)
            setEnrollDialogOpen(false)
          },
          onError: () => {
            setIsEnrolling(false)
          },
        }
      )
    } else {
      setIsEnrolling(false)
      setEnrollDialogOpen(false)
      toast.success(`Enrolled ${st?.name || 'Student'} into ${cls?.name || 'Class'}!`)
    }
  }

  // Get active roster students for selected detail class
  const classRoster = useMemo<RosterStudent[]>(() => {
    if (!selectedClass) return []

    if (!isMockMode()) {
      const rawList = Array.isArray(liveClassesData)
        ? liveClassesData
        : (liveClassesData as any)?.classes || []

      const liveRaw = rawList.find((c: any) => c.id === selectedClass.id)

      if (Array.isArray(liveRaw?.enrollments)) {
        return liveRaw.enrollments.map((e: any) => ({
          id: e.id,
          studentId: e.studentId,
          name: e.student ? `${e.student.firstName || ''} ${e.student.lastName || ''}`.trim() : 'Enrolled Student',
          email: e.student?.email || 'N/A',
          phone: e.student?.phone || 'N/A',
          enrolledAt: e.enrolledAt,
          stage: e.student?.currentStage || 'EPT Class Student',
        }))
      }
      return []
    }

    // Mock mode only: read from useAttendanceStore
    const storeEnrollments = useAttendanceStore.getState().getEnrollmentsForClass(selectedClass.id)
    return storeEnrollments.map((e, idx) => ({
      id: e.id || `enr-${selectedClass.id}-${idx + 1}`,
      studentId: e.studentId || `stu-${selectedClass.id}-${idx + 1}`,
      name: e.studentName,
      email: `${e.studentName.toLowerCase().replace(/[^a-z0-9]/g, '.')}@dreamsky.com`,
      phone: '9800000000',
      enrolledAt: e.enrolledAt,
      stage: 'Enrolled Class Student',
    }))
  }, [selectedClass, liveClassesData])

  return (
    <div className="space-y-6">
      {/* Section-Level Tabs: Admitted Batches vs Class Capture List */}
      <div className="flex items-center gap-1 border-b border-border/70 pb-0">
        <button
          onClick={() => setSectionTab('batches')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            activeSectionTab === 'batches'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <BookOpen className="size-4" />
            Admitted Class Batches
          </span>
        </button>
        {canManageClasses && (
          <button
            onClick={() => setSectionTab('capture')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
              activeSectionTab === 'capture'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <ClipboardList className="size-4" />
              Class Capture List
              {captureList.length > 0 && (
                <span className="ml-1 rounded-full bg-primary/10 text-primary text-[10px] font-bold px-1.5 py-0.5">
                  {captureList.length}
                </span>
              )}
            </span>
          </button>
        )}
      </div>

      {/* ========== CLASS CAPTURE LIST TAB ========== */}
      {canManageClasses && activeSectionTab === 'capture' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <ClipboardList className="size-4 text-primary" />
                Class Capture List
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Track students who enquired only for language/test-prep classes (IELTS, PTE, TOEFL). These are separate from study-abroad consultancy leads.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" className="h-8 text-xs" asChild>
                <Link to="/leads/ielts">IELTS Leads</Link>
              </Button>
              <Button size="sm" variant="outline" className="h-8 text-xs" asChild>
                <Link to="/leads/pte">PTE Leads</Link>
              </Button>
              <Button size="sm" className="gap-1.5 text-xs h-8" onClick={() => setCaptureDialogOpen(true)}>
                <PlusIcon className="size-3.5" />
                + Add Enquiry
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {(['ALL', 'IELTS', 'PTE'] as const).map((courseKey) => (
              <Button
                key={courseKey}
                size="sm"
                variant={captureCourseFilter === courseKey ? 'default' : 'outline'}
                className="h-7 text-xs px-3"
                onClick={() => setCaptureCourseFilter(courseKey)}
              >
                {courseKey === 'ALL' ? `All (${captureList.length})` : courseKey}
              </Button>
            ))}
          </div>

          {filteredCaptureList.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No class enquiries yet"
              description="Add students who enquire about IELTS, PTE, or other test-prep classes only, separate from your study-abroad admission leads."
              action={
                <Button size="sm" variant="outline" className="mt-2" onClick={() => setCaptureDialogOpen(true)}>
                  <PlusIcon className="size-3.5 mr-1" /> Add First Enquiry
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredCaptureList.map((entry) => (
                <Card key={entry.id} className="p-4 space-y-2 border-border/70 hover:border-primary/40 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <PersonAvatar name={entry.name} className="size-8" />
                      <div>
                        <p className="text-sm font-bold">{entry.name}</p>
                        <a href={`tel:${entry.phone}`} className="flex items-center gap-0.5 text-xs text-primary hover:underline">
                          <Phone className="size-3" />{entry.phone}
                        </a>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">
                      {entry.course}
                    </Badge>
                  </div>
                  {entry.email && !entry.email.includes('@no-email') && !entry.email.includes('@walkin.dreamsky') && (
                    <p className="text-[11px] text-muted-foreground">{entry.email}</p>
                  )}
                  {entry.note && <p className="text-[11px] text-muted-foreground italic">"{entry.note}"</p>}
                  <div className="flex items-center justify-between pt-1 border-t border-border/50">
                    <p className="text-[10px] text-muted-foreground">{dayjs(entry.addedAt).format('MMM D, YYYY')}</p>
                    <div className="flex items-center gap-1">
                      {!isMockMode() && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-[10px] gap-1 px-2"
                          onClick={() => {
                            setTargetClassId('')
                            setTargetStudentId(entry.id)
                            setEnrollDialogOpen(true)
                          }}
                        >
                          <GraduationCap className="size-3" />
                          Enroll
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 text-[10px] text-red-500 hover:text-red-600 hover:bg-red-50 px-2"
                        onClick={() => handleDeleteCapture(entry.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* Add Enquiry Dialog */}
          <Dialog open={captureDialogOpen} onOpenChange={setCaptureDialogOpen}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-sm font-bold">
                  <ClipboardList className="size-4 text-primary" />
                  Add to Class Capture List
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Record an enquiry from a student interested only in language/test-prep classes.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-1">
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Full Name *</label>
                  <Input value={captureName} onChange={(e) => setCaptureName(e.target.value)} placeholder="Student full name" className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Phone Number *</label>
                  <Input value={capturePhone} onChange={(e) => setCapturePhone(e.target.value)} placeholder="98XXXXXXXX" className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Email (optional)</label>
                  <Input value={captureEmail} onChange={(e) => setCaptureEmail(e.target.value)} placeholder="email@example.com" className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Class / Course</label>
                  <Select value={captureCourse} onValueChange={setCaptureCourse}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="IELTS">IELTS</SelectItem>
                      <SelectItem value="PTE">PTE</SelectItem>
                      <SelectItem value="TOEFL">TOEFL</SelectItem>
                      <SelectItem value="Spoken English">Spoken English</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Note (optional)</label>
                  <Input value={captureNote} onChange={(e) => setCaptureNote(e.target.value)} placeholder="Any note about this enquiry" className="h-8 text-xs" />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setCaptureDialogOpen(false)}>Cancel</Button>
                <Button size="sm" onClick={handleAddCapture}>Save Enquiry</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      )}

      {/* ========== ADMITTED CLASS BATCHES TAB (all existing content, untouched) ========== */}
      {activeSectionTab === 'batches' && (
      <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <BookOpen className="size-5 text-primary" />
            Class Batches & Teacher Assignments
          </h1>
          <p className="text-xs text-muted-foreground">
            Manage IELTS & PTE class timing batches, assign instructors, view enrolled student rosters, and admit new students.
          </p>
        </div>

        {hasPermission(role, 'classes.manage') && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              className="gap-1.5 bg-primary hover:bg-primary/90 text-white text-xs h-9"
              disabled={!formattedClasses.some((c) => !(c.capacity > 0 && c.enrolledCount >= c.capacity))}
              onClick={() => handleOpenAdmitModal('')}
            >
              <UserPlus className="size-4" />
              + Admit Student to Class
            </Button>
          </div>
        )}
      </div>

      {/* Search & Subject Filter Bar */}
      <Card className="p-4 shadow-sm border-border/70">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              placeholder="Search class batch, timing, or teacher…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            <Button
              size="sm"
              variant={subjectFilter === 'ALL' ? 'default' : 'outline'}
              className="h-8 text-xs px-3"
              onClick={() => setSubjectFilter('ALL')}
            >
              All Batches ({formattedClasses.length})
            </Button>
            <Button
              size="sm"
              variant={subjectFilter === 'IELTS' ? 'default' : 'outline'}
              className="h-8 text-xs px-3 bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 border-blue-200"
              onClick={() => setSubjectFilter('IELTS')}
            >
              IELTS Batches
            </Button>
            <Button
              size="sm"
              variant={subjectFilter === 'PTE' ? 'default' : 'outline'}
              className="h-8 text-xs px-3 bg-purple-500/10 text-purple-600 hover:bg-purple-500/20 border-purple-200"
              onClick={() => setSubjectFilter('PTE')}
            >
              PTE Batches
            </Button>
            <Button
              size="sm"
              variant={subjectFilter === 'EPT' ? 'default' : 'outline'}
              className="h-8 text-xs px-3 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 border-emerald-200"
              onClick={() => setSubjectFilter('EPT')}
            >
              EPT Batches
            </Button>
          </div>
        </div>
      </Card>

      {/* Live Loading / Error / Empty / Class Batch Cards Grid */}
      {!isMockMode() && isLoadingClasses ? (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          Loading class batches…
        </Card>
      ) : !isMockMode() && isClassesError ? (
        <Card className="p-6 border-destructive/40 bg-destructive/5 flex flex-col items-center justify-center gap-2 text-center">
          <p className="text-sm font-semibold text-destructive">Failed to load class batches</p>
          <p className="text-xs text-muted-foreground">
            {(classesError as Error)?.message || 'Unable to fetch classes from the server.'}
          </p>
          <Button size="sm" variant="outline" className="mt-1 h-8 text-xs" onClick={() => refetchClasses()}>
            Retry
          </Button>
        </Card>
      ) : filteredClasses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No class batches found"
          description={
            searchQuery || subjectFilter !== 'ALL'
              ? 'No class batches match your current search or subject filter.'
              : 'No class batches are available yet.'
          }
        />
      ) : (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredClasses.map((c) => {
          const isIelts = c.subject.toUpperCase() === 'IELTS'
          const rawPct = c.capacity > 0 ? Math.round((c.enrolledCount / c.capacity) * 100) : 0
          const barPct = Math.min(100, rawPct)
          const isOverCapacity = c.capacity > 0 && c.enrolledCount > c.capacity
          const isAtCapacity = c.capacity > 0 && c.enrolledCount >= c.capacity

          return (
            <Card
              key={c.id}
              className="group relative overflow-hidden transition-all duration-200 hover:shadow-md hover:border-primary/50 cursor-pointer border-border/80"
              onClick={() => {
                navigate(`/classes/${c.id}`)
              }}
            >
              <div className="p-4 space-y-3">
                {/* Header Tag & Status */}
                <div className="flex items-center justify-between gap-2">
                  <Badge
                    variant="outline"
                    className={
                      isIelts
                        ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold text-[11px]'
                        : 'bg-purple-50 text-purple-700 border-purple-200 font-semibold text-[11px]'
                    }
                  >
                    {c.subject} Batch
                  </Badge>
                  <div className="flex items-center gap-1.5">
                    {isOverCapacity && (
                      <Badge variant="outline" className="text-[10px] py-0.5 bg-rose-50 text-rose-700 border-rose-200 font-semibold">
                        Over Capacity (+{c.enrolledCount - c.capacity})
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-[10px] py-0.5 bg-emerald-50 text-emerald-700 border-emerald-200">
                      {c.status}
                    </Badge>
                  </div>
                </div>

                {/* Class Title & Schedule */}
                <div>
                  <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">
                    {c.name}
                  </h3>
                  <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                    <Clock className="size-3.5 text-muted-foreground" />
                    <span>{c.schedule}</span>
                    <span>·</span>
                    <span>{c.room}</span>
                  </div>
                </div>

                {/* Instructor */}
                <div className="flex items-center justify-between pt-1 border-t border-border/50 text-xs">
                  <div className="flex items-center gap-2">
                    <PersonAvatar name={c.teacherName} className="size-6 text-[10px]" />
                    <span className="text-muted-foreground">Instructor:</span>
                    <span className="font-medium text-foreground">{c.teacherName}</span>
                  </div>

                  {hasPermission(role, 'classes.manage') && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 text-[10px] gap-1 text-primary hover:bg-primary/10 px-2"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleOpenEditModal(c)
                      }}
                    >
                      <UserCheck className="size-3" />
                      Assign
                    </Button>
                  )}
                </div>

                {/* Enrollment Progress Bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">Class Capacity</span>
                    <span className={`font-semibold ${isOverCapacity ? 'text-rose-600' : 'text-foreground'}`}>
                      {c.enrolledCount} / {c.capacity} Enrolled ({rawPct}%)
                    </span>
                  </div>
                  <Progress value={barPct} className="h-1.5 bg-muted" />
                  {isOverCapacity && (
                    <p className="text-[11px] font-medium text-rose-600">
                      Batch exceeds seat limit; new enrollments are blocked.
                    </p>
                  )}
                </div>

                {/* Card Action Footer */}
                <div className="flex items-center justify-end pt-2">
                  {hasPermission(role, 'classes.manage') && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isAtCapacity}
                      className="h-8 text-xs gap-1.5 text-primary border-primary/30 hover:bg-primary/10 mr-auto disabled:opacity-60"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleOpenAdmitModal(c.id)
                      }}
                    >
                      <UserPlus className="size-3.5" />
                      {isOverCapacity ? 'Over Capacity' : isAtCapacity ? 'Batch Full' : 'Admit'}
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs gap-1 text-muted-foreground group-hover:text-foreground"
                    onClick={(e) => {
                      e.stopPropagation()
                      navigate(`/classes/${c.id}`)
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

      {/* EDIT CLASS & ASSIGN TEACHER MODAL */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Pencil className="size-4 text-primary" />
              Edit Class & Assign Instructor
            </DialogTitle>
            <DialogDescription className="text-xs">
              Assign an instructor to this class and update batch details. The assigned teacher will see this class live on their dashboard.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Class Name</label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="e.g. IELTS Class (07:00-08:00 AM)"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Schedule / Timing</label>
              <Input
                value={editSchedule}
                onChange={(e) => setEditSchedule(e.target.value)}
                placeholder="e.g. 07:00-08:00 AM"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Assign Instructor / Teacher</label>
              <Select value={editTeacherId} onValueChange={setEditTeacherId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose instructor to assign…" />
                </SelectTrigger>
                <SelectContent>
                  {(isMockMode() ? mockTeachers : liveTeachers).map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!isMockMode() && liveTeachers.length === 0 && (
                <p className="text-[11px] text-muted-foreground">
                  No staff accounts loaded. Ensure you have permission to view staff users.
                </p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleEditSubmit} disabled={isUpdatingClass}>
              {isUpdatingClass ? 'Saving…' : 'Save & Assign Teacher'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ADMIT STUDENT MODAL */}
      <Dialog open={enrollDialogOpen} onOpenChange={setEnrollDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <UserPlus className="size-4 text-primary" />
              Admit Student into Class Batch
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select an enrolled student to assign them to an IELTS or PTE class schedule.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Select Class Batch</label>
              <Select value={targetClassId} onValueChange={setTargetClassId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select an available class" />
                </SelectTrigger>
                <SelectContent>
                  {formattedClasses.map((c) => {
                    const full = c.capacity > 0 && c.enrolledCount >= c.capacity
                    const over = c.capacity > 0 && c.enrolledCount > c.capacity
                    return (
                      <SelectItem key={c.id} value={c.id} disabled={full}>
                        {c.name} ({c.schedule}) — {c.enrolledCount}/{c.capacity}{over ? ' (Over Capacity)' : full ? ' (Full)' : ''}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </div>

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
            <Button variant="outline" size="sm" onClick={() => setEnrollDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleAdmitSubmit}
              disabled={
                isEnrolling ||
                !targetClassId ||
                !targetStudentId ||
                formattedClasses.some((c) => c.id === targetClassId && c.capacity > 0 && c.enrolledCount >= c.capacity)
              }
            >
              {isEnrolling ? 'Admitting…' : 'Admit Student'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CLASS DETAIL MODAL / DRAWER */}
      {selectedClass && (
        <Dialog open={!!selectedClass} onOpenChange={() => setSelectedClass(null)}>
          <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
            <DialogHeader className="border-b border-border/60 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                    <BookOpen className="size-5 text-primary" />
                    {selectedClass.name}
                  </DialogTitle>
                  <DialogDescription className="text-xs mt-0.5">
                    {selectedClass.room} · {selectedClass.schedule} · Instructor: {selectedClass.teacherName}
                  </DialogDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs gap-1"
                    onClick={() => handleOpenEditModal(selectedClass)}
                  >
                    <Pencil className="size-3.5" />
                    Edit Class / Teacher
                  </Button>
                  <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
                    {classRoster.length} Enrolled Students
                  </Badge>
                </div>
              </div>
            </DialogHeader>

            <div className="py-2 space-y-4">
              <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as any)}>
                <div className="flex items-center justify-between border-b border-border/60 pb-2">
                  <TabsList className="h-9">
                    <TabsTrigger value="roster" className="text-xs">
                      Enrolled Roster ({classRoster.length})
                    </TabsTrigger>
                    <TabsTrigger value="attendance" className="text-xs">
                      Daily Attendance
                    </TabsTrigger>
                    <TabsTrigger value="materials" className="text-xs">
                      Class Materials
                    </TabsTrigger>
                  </TabsList>

                  <Button
                    size="sm"
                    className="h-8 text-xs gap-1.5 bg-primary hover:bg-primary/90 text-white"
                    onClick={() => handleOpenAdmitModal(selectedClass.id)}
                  >
                    <UserPlus className="size-3.5" />
                    + Admit Student
                  </Button>
                </div>

                {/* ROSTER TAB */}
                <TabsContent value="roster" className="pt-3 space-y-3">
                  {classRoster.length === 0 && (
                    <EmptyState
                      icon={Users}
                      title="No students enrolled yet"
                      description="Click '+ Admit Student' above to enroll students into this class."
                    />
                  )}

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {classRoster.map((student: RosterStudent) => (
                      <div
                        key={student.id}
                        className="rounded-lg border border-border/70 bg-card p-3 flex items-center justify-between shadow-xs hover:border-primary/40 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <PersonAvatar name={student.name} className="size-8" />
                          <div>
                            <p className="text-xs font-bold text-foreground">{student.name}</p>
                            <p className="text-[11px] text-muted-foreground">{student.email}</p>
                            <p className="text-[10px] text-muted-foreground">{student.phone}</p>
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px] bg-muted/40">
                          Enrolled
                        </Badge>
                      </div>
                    ))}
                  </div>
                </TabsContent>

                {/* ATTENDANCE TAB */}
                <TabsContent value="attendance" className="pt-3 space-y-3">
                  <div className="rounded-lg border border-border/70 p-3 space-y-2">
                    <div className="flex items-center justify-between border-b pb-2">
                      <p className="text-xs font-semibold">Today's Class Checklist ({dayjs().format('MMM D, YYYY')})</p>
                      <Button
                        size="sm"
                        className="h-7 text-xs gap-1"
                        disabled={classRoster.length === 0 || markAttendanceMutation.isPending}
                        onClick={() => {
                          if (!isMockMode()) {
                            markAttendanceMutation.mutate({
                              classId: selectedClass.id,
                              body: {
                                date: dayjs().format('YYYY-MM-DD'),
                                records: classRoster.map((s) => ({
                                  studentId: s.studentId,
                                  status: (todayPresence[s.studentId] ?? true) ? 'PRESENT' : 'ABSENT',
                                })),
                              },
                            })
                          } else {
                            toast.success('Daily attendance saved!')
                          }
                        }}
                      >
                        <ClipboardCheck className="size-3.5" />
                        {markAttendanceMutation.isPending ? 'Saving…' : 'Save Attendance'}
                      </Button>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      {classRoster.map((student: RosterStudent) => {
                        const isPresent = todayPresence[student.studentId] ?? true
                        return (
                          <div
                            key={student.studentId}
                            className="flex items-center justify-between p-2 rounded-md hover:bg-muted/30 text-xs border border-border/40"
                          >
                            <div className="flex items-center gap-2">
                              <PersonAvatar name={student.name} className="size-6 text-[10px]" />
                              <span className="font-medium text-foreground">{student.name}</span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant={isPresent ? 'default' : 'outline'}
                                className={`h-6 text-[10px] px-2 ${isPresent ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}`}
                                onClick={() =>
                                  setTodayPresence((prev) => ({ ...prev, [student.studentId]: true }))
                                }
                              >
                                Present
                              </Button>
                              <Button
                                size="sm"
                                variant={!isPresent ? 'default' : 'outline'}
                                className={`h-6 text-[10px] px-2 ${!isPresent ? 'bg-rose-600 hover:bg-rose-700 text-white' : ''}`}
                                onClick={() =>
                                  setTodayPresence((prev) => ({ ...prev, [student.studentId]: false }))
                                }
                              >
                                Absent
                              </Button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </TabsContent>

                {/* MATERIALS TAB */}
                <TabsContent value="materials" className="pt-3 space-y-3">
                  {isMockMode() ? (
                    <div className="rounded-lg border border-border/70 p-4 text-xs text-muted-foreground space-y-2">
                      <p className="font-semibold text-foreground">Class Study Materials & Syllabus</p>
                      <p>- Official IELTS / PTE Preparation Syllabus 2026</p>
                      <p>- Speaking Practice Mock Sets & Listening Audio Files</p>
                      <p>- Reading Practice Exam Worksheets</p>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-border/70 p-4 text-xs text-muted-foreground flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-foreground">Live Class Study Materials</p>
                        <p className="mt-0.5">Open the class detail view to browse or publish materials for this batch.</p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs shrink-0"
                        onClick={() => {
                          const targetId = selectedClass.id
                          setSelectedClass(null)
                          navigate(`/classes/${targetId}`)
                        }}
                      >
                        Open Class Materials
                      </Button>
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>

            <DialogFooter className="border-t pt-3">
              <Button size="sm" variant="outline" onClick={() => setSelectedClass(null)}>
                Close Window
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      </>
      )}
    </div>
  )
}
