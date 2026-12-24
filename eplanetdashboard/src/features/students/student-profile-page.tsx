import { useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { Phone, Mail, ArrowLeft, FileStack, FolderKanban, Clock3, CalendarClock, Trash2, KeyRound, Loader2, AlertTriangle, Calendar, MessageCircle } from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PersonAvatar } from '@/components/ui/avatar'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EmptyState } from '@/components/shared/empty-state'
import { StudentStatusBadge } from '@/components/shared/status-badges'
import { Badge } from '@/components/ui/badge'
import { hasPermission } from '@/lib/rbac'
import { useStudentsStore } from './store'
import { useStudent, useDeleteStudent, useResendCredentials } from '@/hooks/use-students'
import { adaptApiStudentToStudent } from '@/lib/student-adapter'
import { isMockMode } from '@/lib/api-client'
import { useAuthStore } from '@/store/auth-store'
import { toast } from 'sonner'
import { PersonalTab } from './components/profile-tabs/personal-tab'
import { AcademicTab } from './components/profile-tabs/academic-tab'
import { EnglishTestTab } from './components/profile-tabs/english-test-tab'
import { PreferencesTab } from './components/profile-tabs/preferences-tab'
import { ParentsTab } from './components/profile-tabs/parents-tab'
import { DocumentsTab } from './components/profile-tabs/documents-tab'
import { ApplicationsTab } from './components/profile-tabs/applications-tab'
import { VisaTab } from './components/profile-tabs/visa-tab'
import { ActivityTab } from './components/profile-tabs/activity-tab'
import { TimelineTab } from './components/profile-tabs/timeline-tab'
import { LifecycleTab } from './components/profile-tabs/lifecycle-tab'
import { ProfileNotes } from './components/profile-notes'
import { FollowUpCreateDialog } from '@/features/followups/components/followup-create-dialog'
import { EditStudyPreferencesDialog } from './components/section-edit-dialogs'
import { isStudentIntakeMissing } from './lib/intake-options'
import { TrashLeadDialog } from '@/features/leads/components/trash-lead-dialog'
import { WhatsAppMessageDialog } from './components/whatsapp-message-dialog'
import { WhatsAppThreadCard } from './components/whatsapp-thread-card'
import { normalizeWhatsAppPhone } from '@/lib/whatsapp'

const tabs = [
  { id: 'personal', label: 'Personal' },
  { id: 'academic', label: 'Academic' },
  { id: 'english', label: 'English Test' },
  { id: 'preferences', label: 'Study Preferences' },
  { id: 'parents', label: 'Parents' },
  { id: 'documents', label: 'Documents' },
  { id: 'applications', label: 'Applications' },
  { id: 'visa', label: 'Visa' },
  { id: 'lifecycle', label: 'Lifecycle' },
  { id: 'activity', label: 'Activity' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'timeline', label: 'Timeline' },
]

export default function StudentProfilePage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const currentUser = useAuthStore((s) => s.currentUser)
  const isAdmin = currentUser.role === 'super_admin' || currentUser.role === 'branch_admin'
  const canViewApplications = hasPermission(currentUser?.role ?? 'student', 'applications.view')
  const canViewWhatsAppTab = ['super_admin', 'branch_admin', 'front_desk', 'counselor'].includes(currentUser?.role ?? '')
  const visibleTabs = tabs.filter((tab) => tab.id !== 'applications' || canViewApplications)
  const renderedTabs = visibleTabs.filter((tab) => tab.id !== 'whatsapp' || canViewWhatsAppTab)
  const mockStudents = useStudentsStore((s) => s.students)
  const deleteMutation = useDeleteStudent()
  const resendMutation = useResendCredentials()
  const { data: apiStudent, isLoading: isLoadingStudent } = useStudent(id || '')

  const [activeTab, setActiveTab] = useState('personal')
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [whatsappOpen, setWhatsappOpen] = useState(false)
  const [setIntakeOpen, setSetIntakeOpen] = useState(false)
  const [trashDialogOpen, setTrashDialogOpen] = useState(false)
  const canManageStudents = hasPermission(currentUser?.role ?? 'student', 'students.manage')
  const canUseWhatsApp = ['super_admin', 'branch_admin', 'front_desk', 'counselor'].includes(currentUser?.role ?? '')

  const student = !isMockMode() && apiStudent
    ? adaptApiStudentToStudent(apiStudent)
    : isMockMode()
      ? (mockStudents.find((c) => c.id === id || c.studentId === id) ||
         mockStudents.find((c) => id && (c.id.includes(id) || id.includes(c.id))) ||
         (mockStudents.length > 0 ? mockStudents[0] : undefined))
      : undefined

  const handleDeleteProfile = () => {
    if (!student) return
    setTrashDialogOpen(true)
  }

  const handleConfirmTrash = async (reason: string) => {
    if (!student) return
    await deleteMutation.mutateAsync({ id: student.id, reason })
    toast.success(`Student ${student.name} moved to Trash`)
    navigate('/students')
  }

  if (!isMockMode() && isLoadingStudent) {
    return (
      <div className="py-24 flex flex-col items-center justify-center">
        <Loader2 className="size-8 animate-spin text-primary mb-2" />
        <p className="text-sm text-muted-foreground">Loading student profile...</p>
      </div>
    )
  }

  if (!student) {
    return (
      <div className="space-y-5">
        <PageHeader title="Student Profile" />
        <EmptyState
          icon={ArrowLeft}
          title="Student not found"
          description={`No student found with ID ${id}.`}
          action={
            <Button asChild variant="outline" className="mt-2">
              <Link to="/students">Back to Students</Link>
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="size-8 -ml-2 text-muted-foreground hover:text-foreground">
          <Link to="/students"><ArrowLeft /></Link>
        </Button>
        <PageHeader title="Student Profile" />
      </div>

      <Card className="p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-4">
            <PersonAvatar name={student.name} color={student.photoColor} className="size-16 text-lg" />
            <div>
              <h2 className="text-xl font-bold">{student.name}</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span className="text-sm font-tabular text-muted-foreground">{student.studentId}</span>
                <span className="text-muted-foreground/40">•</span>
                <StudentStatusBadge status={student.status} />
                {student.isClassOnly && (
                  <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 font-semibold text-xs py-0">
                    Class Only
                  </Badge>
                )}
                {student.intendedIntake ? (
                  <Badge variant="info" className="text-xs font-medium py-0 gap-1">
                    <Calendar className="size-3" /> Intake: {student.intendedIntake}
                  </Badge>
                ) : isStudentIntakeMissing(student) ? (
                  <div className="inline-flex items-center gap-1.5">
                    <Badge variant="warning" className="text-xs font-medium py-0 gap-1">
                      <AlertTriangle className="size-3" /> Intake Missing
                    </Badge>
                    {canManageStudents && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-[11px] border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40"
                        onClick={() => setSetIntakeOpen(true)}
                      >
                        Set Intake
                      </Button>
                    )}
                  </div>
                ) : null}
                <span className="text-muted-foreground/40">•</span>
                <span className="text-sm text-muted-foreground">Counselor: {student.counselorName}</span>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                {canViewApplications && (
                  <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => setActiveTab('applications')}>
                    <FileStack className="size-3.5" /> Review Applications
                  </Button>
                )}
                <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => setActiveTab('documents')}>
                  <FolderKanban className="size-3.5" /> Check Documents
                </Button>
                <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => setActiveTab('timeline')}>
                  <Clock3 className="size-3.5" /> Timeline
                </Button>
                <Button size="sm" className="h-8 gap-1.5" onClick={() => setFollowUpOpen(true)}>
                  <CalendarClock className="size-3.5" /> Create Follow-up
                </Button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap shrink-0 items-center gap-2">
            {canUseWhatsApp && (() => {
              const waCheck = normalizeWhatsAppPhone(student.phone)
              return (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 shadow-none gap-1.5 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                  onClick={() => setWhatsappOpen(true)}
                  title={waCheck.valid ? `Open WhatsApp Click-to-Chat (${waCheck.e164})` : (waCheck.error || 'No valid WhatsApp number')}
                >
                  <MessageCircle className="size-3.5" /> WhatsApp
                </Button>
              )
            })()}
            <Button variant="outline" size="sm" className="h-8 shadow-none" onClick={() => window.open(`tel:${student.phone}`)}>
              <Phone /> Call
            </Button>
            <Button variant="outline" size="sm" className="h-8 shadow-none" onClick={() => window.open(`mailto:${student.email}`)}>
              <Mail /> Email
            </Button>
            {(currentUser?.role === 'super_admin' || currentUser?.role === 'branch_admin' || currentUser?.role === 'counselor') && student.email && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 shadow-none gap-1.5"
                onClick={() => resendMutation.mutate(student.id)}
                disabled={resendMutation.isPending}
                title="Send or resend portal login credentials to student email"
              >
                <KeyRound className="size-3.5" />
                {resendMutation.isPending ? 'Sending...' : 'Send Portal Credentials'}
              </Button>
            )}
            {isAdmin && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 shadow-none text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/40"
                onClick={handleDeleteProfile}
                disabled={deleteMutation.isPending}
              >
                <Trash2 className="size-3.5 mr-1" />
                {deleteMutation.isPending ? 'Moving to Trash...' : 'Move to Trash'}
              </Button>
            )}
          </div>
        </div>
      </Card>

      <TrashLeadDialog
        open={trashDialogOpen}
        onOpenChange={setTrashDialogOpen}
        lead={student ? { id: student.id, name: student.name } : null}
        onConfirm={handleConfirmTrash}
        isSubmitting={deleteMutation.isPending}
      />

      <FollowUpCreateDialog
        open={followUpOpen}
        onOpenChange={setFollowUpOpen}
        initialStudentId={student.id}
      />

      <WhatsAppMessageDialog
        open={whatsappOpen}
        onOpenChange={setWhatsappOpen}
        recipient={{
          id: student.id,
          name: student.name,
          phone: student.phone,
          country: student.preferredCountries?.[0] || student.nationality,
          intake: student.intendedIntake,
          counselorName: student.counselorName,
        }}
      />

      <EditStudyPreferencesDialog
        open={setIntakeOpen}
        onOpenChange={setSetIntakeOpen}
        student={student}
      />

      {/* ── Profile Notes ── */}
      <ProfileNotes studentId={student.id} />

      {/* ── Tabs ── */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <div className="overflow-x-auto pb-1 -mb-1">
          <TabsList className="w-full justify-start sm:w-auto h-10 min-w-max">
            {renderedTabs.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id}>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <div className="mt-5">
          <TabsContent value="personal"><PersonalTab student={student} /></TabsContent>
          <TabsContent value="academic"><AcademicTab student={student} /></TabsContent>
          <TabsContent value="english"><EnglishTestTab student={student} /></TabsContent>
          <TabsContent value="preferences"><PreferencesTab student={student} /></TabsContent>
          <TabsContent value="parents"><ParentsTab student={student} /></TabsContent>
          <TabsContent value="documents"><DocumentsTab student={student} /></TabsContent>
          {canViewApplications && (
            <TabsContent value="applications"><ApplicationsTab student={student} /></TabsContent>
          )}
          <TabsContent value="visa"><VisaTab student={student} apiStudent={apiStudent} /></TabsContent>
          <TabsContent value="lifecycle"><LifecycleTab student={student} /></TabsContent>
          <TabsContent value="activity"><ActivityTab student={student} /></TabsContent>
          {canViewWhatsAppTab && (
            <TabsContent value="whatsapp">
              <WhatsAppThreadCard
                studentId={student.id}
                studentName={student.name}
                studentPhone={student.phone}
              />
            </TabsContent>
          )}
          <TabsContent value="timeline"><TimelineTab student={student} /></TabsContent>
        </div>
      </Tabs>
    </div>
  )
}
