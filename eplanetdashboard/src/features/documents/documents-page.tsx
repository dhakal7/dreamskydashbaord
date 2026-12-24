import { useState, useMemo } from 'react'
import dayjs from 'dayjs'
import { Search, Upload, FolderKanban, ChevronRight, Plus, Trash2, MessageCircle } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { metaIntegrationApi } from '@/api/meta-integration-api'
import { StagedDocumentsPanel } from './components/staged-documents-panel'
import { Badge } from '@/components/ui/badge'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PersonAvatar } from '@/components/ui/avatar'
import { Progress } from '@/components/ui/progress'
import { EmptyState } from '@/components/shared/empty-state'
import { DocumentUploadDialog } from './document-upload-dialog'
import { StudentDocumentProfileDialog, formatUploaderName } from './student-document-profile-dialog'
import { useStudentDocumentProfiles, useDocuments, useDeleteDocument } from '@/hooks/use-documents'
import { useStudentsStore } from '@/features/students/store'
import { useDocumentsStore } from './store'
import { useAuthStore } from '@/store/auth-store'
import { toast } from 'sonner'
import type { StudentDocumentProfile, StudentDocument } from '@/types'

import { isMockMode } from '@/lib/api-client'

export default function DocumentsPage() {
  const currentUser = useAuthStore((s) => s.currentUser)
  const students = useStudentsStore((s) => s.students)
  const { documents: mockDocs, deleteDocument: deleteMockDoc } = useDocumentsStore()
  const deleteMutation = useDeleteDocument()

  const [searchQuery, setSearchQuery] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)
  const [selectedProfile, setSelectedProfile] = useState<StudentDocumentProfile | null>(null)
  const [showStagedQueue, setShowStagedQueue] = useState(false)

  const canReviewStaged = ['super_admin', 'branch_admin', 'front_desk', 'counselor'].includes(
    String(currentUser?.role || '').toLowerCase()
  )
  const { data: stagedCountData } = useQuery({
    queryKey: ['meta-integrations', 'staged-documents', 'PENDING_REVIEW'],
    queryFn: () => metaIntegrationApi.listStagedDocuments('PENDING_REVIEW'),
    enabled: canReviewStaged && !isMockMode(),
    refetchOnWindowFocus: false,
  })
  const pendingStagedCount = isMockMode() ? 0 : (stagedCountData?.items?.length ?? 0)

  const PAGE_SIZE = 9

  const handleSearchChange = (val: string) => {
    setSearchQuery(val)
    setCurrentPage(1)
  }

  const handleDeleteProfile = (profile: StudentDocumentProfile) => {
    if (!isMockMode()) {
      toast.warning(
        'Bulk document profile deletion is disabled in live mode to protect student files and version history. To archive a student, move their profile to Trash from the Students page.'
      )
      return
    }
    if (confirm(`Are you sure you want to delete the mock document profile for ${profile.studentName}?`)) {
      profile.documents.forEach((doc) => {
        deleteMockDoc(doc.id)
      })
      toast.success(`Deleted mock document profile for ${profile.studentName}`)
      if (selectedProfile?.studentId === profile.studentId) {
        setSelectedProfile(null)
      }
    }
  }

  // Fetch real student document profiles from backend REST API
  const { data: apiProfiles, isLoading, isError, refetch } = useStudentDocumentProfiles(searchQuery)
  const { data: apiDocsData } = useDocuments()

  // Generate fallback student profile cards if using mock store or before backend response
  const profiles: StudentDocumentProfile[] = useMemo(() => {
    if (!isMockMode()) {
      return (apiProfiles ?? [])
        .filter((p: any) => (Array.isArray(p.documents) && p.documents.length > 0) || Number(p.totalDocuments) > 0)
        .map((p: any) => ({
          ...p,
          documents: (p.documents || []).map((d: any) => ({
            ...d,
            uploadedBy: formatUploaderName(d.uploadedBy),
            fileName: d.fileName || d.originalName || `${d.type || 'document'}.pdf`,
            fileSizeKb: d.fileSizeKb ?? (d.fileSize ? Math.round(d.fileSize / 1024) : 0),
            version: d.version || d.currentVersion || 1,
            uploadedAt: d.uploadedAt || d.createdAt || new Date().toISOString(),
            status: (d.status || 'pending').toLowerCase(),
          })),
        }))
    }

    // Adapt students + documents store into Student Profile Cards
    const docsToUse = apiDocsData?.documents && apiDocsData.documents.length > 0
      ? apiDocsData.documents.map((d: any) => ({
          id: d.id,
          studentId: d.studentId,
          studentName: d.student ? `${d.student.firstName} ${d.student.lastName}` : 'Student',
          category: (d.category || 'other').toLowerCase() as any,
          type: (d.type || 'other').toLowerCase(),
          customName: d.customName,
          fileName: d.originalName || `${d.type}.pdf`,
          fileSizeKb: d.sizeBytes ? Math.round(d.sizeBytes / 1024) : 150,
          version: d.currentVersion || 1,
          uploadedAt: d.createdAt,
          uploadedBy: d.uploadedBy ? `${d.uploadedBy.firstName} ${d.uploadedBy.lastName}` : 'Counselor',
          status: (d.status || 'uploaded').toLowerCase() as any,
          reviewComment: d.reviewComment,
          reviewedAt: d.reviewedAt,
        }))
      : mockDocs

    // Group documents by student ID
    const docsByStudentId = new Map<string, StudentDocument[]>()
    docsToUse.forEach((d: StudentDocument) => {
      const existing = docsByStudentId.get(d.studentId) || []
      existing.push(d)
      docsByStudentId.set(d.studentId, existing)
    })

    const isCounselor = String(currentUser?.role).toLowerCase() === 'counselor'

    // Filter students by counselor assignment & search query
    const q = searchQuery.toLowerCase().trim()
    const matchingStudents = students.filter((s) => {
      // Role check: Counselors only see assigned students
      if (isCounselor) {
        const matchName = Boolean(currentUser?.name && s.counselorName?.toLowerCase().includes(currentUser.name.toLowerCase()))
        const matchId = (s as any).counselorId === currentUser?.id || (s as any).counselorId === currentUser?.linkedId
        if (!matchName && !matchId) return false
      }

      if (!q) return true
      return (
        s.name.toLowerCase().includes(q) ||
        (s.studentId && s.studentId.toLowerCase().includes(q)) ||
        (s.passportNumber && s.passportNumber.toLowerCase().includes(q)) ||
        (s.counselorName && s.counselorName.toLowerCase().includes(q))
      )
    })

    const REQUIRED_TARGET = 15

    const computedProfiles = matchingStudents.map((s) => {
      const sDocs = docsByStudentId.get(s.id) || []
      const verified = sDocs.filter((d) => d.status === 'verified').length
      const pending = sDocs.filter((d) => ['uploaded', 'pending_student_review', 're_uploaded', 'pending_review', 'pending'].includes(d.status)).length
      const changesRequested = sDocs.filter((d) => d.status === 'changes_requested').length
      const completionPercentage = Math.min(Math.round((verified / REQUIRED_TARGET) * 100), 100)
      const lastUpdated = sDocs.length > 0 ? sDocs[0].uploadedAt : s.createdAt

      return {
        studentId: s.id,
        studentName: s.name,
        applicationId: s.studentId || `EP-2026-${s.id.slice(-4).toUpperCase()}`,
        passportNumber: s.passportNumber || 'PA-PENDING',
        assignedCounselor: s.counselorName || 'Counselor',
        totalDocuments: sDocs.length,
        verifiedDocuments: verified,
        pendingDocuments: pending,
        changesRequestedDocuments: changesRequested,
        completionPercentage,
        lastUpdated,
        documents: sDocs,
      }
    })

    return computedProfiles.filter((p) => p.totalDocuments > 0)
  }, [apiProfiles, apiDocsData, mockDocs, students, searchQuery, currentUser])

  // Sync selectedProfile if updated
  const activeProfile = selectedProfile
    ? profiles.find((p) => p.studentId === selectedProfile.studentId) || selectedProfile
    : null

  const totalPages = Math.ceil(profiles.length / PAGE_SIZE) || 1
  const validCurrentPage = Math.min(Math.max(currentPage, 1), totalPages)
  const paginatedProfiles = profiles.slice((validCurrentPage - 1) * PAGE_SIZE, validCurrentPage * PAGE_SIZE)

  return (
    <div className="space-y-6">
      {/* ── Page Header ── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader
          title="Student Documents"
          description="Manage student document profiles, version history, and verification workflows."
        />
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canReviewStaged && (
            <Button
              variant={showStagedQueue ? 'default' : 'outline'}
              onClick={() => setShowStagedQueue((v) => !v)}
              className="gap-2 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
            >
              <MessageCircle className="size-4" />
              WhatsApp Queue
              {pendingStagedCount > 0 && (
                <Badge className="ml-0.5 bg-emerald-600 text-white px-1.5 py-0 text-[10px]">
                  {pendingStagedCount}
                </Badge>
              )}
            </Button>
          )}
          <Button onClick={() => setUploadDialogOpen(true)} className="gap-2 shrink-0 shadow-soft">
            <Upload className="size-4" /> Upload Document
          </Button>
        </div>
      </div>

      {canReviewStaged && showStagedQueue && <StagedDocumentsPanel />}

      {/* ── Search & Filter Controls Top Bar ── */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search by Student Name, Application ID, Passport Number, or Counselor..."
              className="pl-9 text-sm"
            />
          </div>
          <Button variant="outline" onClick={() => handleSearchChange('')} className="shrink-0 text-xs">
            Clear Search
          </Button>
        </div>
      </Card>

      {/* ── Student Profile Cards Grid (Student-Centric Primary View) ── */}
      {isLoading && profiles.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted-foreground">Loading student document profiles...</div>
      ) : isError && !isMockMode() ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <div className="rounded-full bg-destructive/10 p-4">
            <FolderKanban className="size-8 text-destructive/60" />
          </div>
          <p className="text-sm font-semibold text-foreground">Failed to load document profiles</p>
          <p className="text-xs text-muted-foreground max-w-xs">Could not connect to the server. Please check your connection and try again.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-1 gap-2">
            Retry
          </Button>
        </div>
      ) : profiles.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No Student Document Profiles Found"
          description={
            searchQuery
              ? `No student matching "${searchQuery}" was found.`
              : 'Start building student document profiles by uploading the first document.'
          }
          action={
            <Button onClick={() => setUploadDialogOpen(true)} className="mt-3 gap-2">
              <Plus className="size-4" /> + Upload First Document
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {paginatedProfiles.map((profile) => (
              <Card
                key={profile.studentId}
                className="flex flex-col justify-between p-5 hover:border-primary/50 transition-all duration-200 shadow-soft hover:shadow-md border-border/80"
              >
                <div className="space-y-4">
                  {/* Profile Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <PersonAvatar name={profile.studentName} className="size-11 font-semibold text-sm" />
                      <div>
                        <h3 className="font-bold text-base text-foreground leading-tight">{profile.studentName}</h3>
                        <p className="text-xs font-tabular font-medium text-muted-foreground mt-0.5">{profile.applicationId}</p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                      {profile.totalDocuments} Docs
                    </span>
                  </div>

                  {/* Info Pills */}
                  <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground bg-accent/20 p-2.5 rounded-lg border border-border/50">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-muted-foreground/70 block">Counselor</span>
                      <span className="font-medium text-foreground truncate block">{profile.assignedCounselor}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-muted-foreground/70 block">Passport</span>
                      <span className="font-tabular font-medium text-foreground truncate block">{profile.passportNumber}</span>
                    </div>
                  </div>

                  {/* Metrics Breakdown */}
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-green-500/10 p-2 border border-green-500/20">
                      <span className="block text-lg font-extrabold text-green-600 dark:text-green-400">{profile.verifiedDocuments}</span>
                      <span className="text-[10px] font-medium text-muted-foreground">Verified</span>
                    </div>
                    <div className="rounded-lg bg-amber-500/10 p-2 border border-amber-500/20">
                      <span className="block text-lg font-extrabold text-amber-600 dark:text-amber-400">{profile.pendingDocuments}</span>
                      <span className="text-[10px] font-medium text-muted-foreground">Pending</span>
                    </div>
                    <div className="rounded-lg bg-red-500/10 p-2 border border-red-500/20">
                      <span className="block text-lg font-extrabold text-red-600 dark:text-red-400">{profile.changesRequestedDocuments}</span>
                      <span className="text-[10px] font-medium text-muted-foreground">Requested</span>
                    </div>
                  </div>

                  {/* Document Completion Progress Bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-muted-foreground">Completion</span>
                      <span className="text-primary font-bold">{profile.completionPercentage}%</span>
                    </div>
                    <Progress value={profile.completionPercentage} className="h-2" />
                  </div>
                </div>

                {/* Action Button */}
                <div className="mt-5 pt-3 border-t border-border/60 flex items-center justify-between">
                  <span className="text-[11px] text-muted-foreground">
                    Updated {dayjs(profile.lastUpdated).format('MMM D, YYYY')}
                  </span>
                  <div className="flex items-center gap-2">
                    {isMockMode() && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-destructive/80 hover:text-destructive hover:bg-destructive/10"
                        title="Delete Mock Student Document Profile"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDeleteProfile(profile)
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                    <Button
                      onClick={() => setSelectedProfile(profile)}
                      size="sm"
                      className="gap-1.5 text-xs font-semibold px-3 shadow-soft"
                    >
                      Open Documents <ChevronRight className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* ── Pagination Controls ── */}
          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-border/60">
              <p className="text-xs text-muted-foreground">
                Showing {(validCurrentPage - 1) * PAGE_SIZE + 1}–{Math.min(validCurrentPage * PAGE_SIZE, profiles.length)} of {profiles.length} document profiles
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  disabled={validCurrentPage <= 1}
                  className="text-xs h-8 px-3"
                >
                  Previous
                </Button>
                <span className="text-xs font-medium px-2">
                  Page {validCurrentPage} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  disabled={validCurrentPage >= totalPages}
                  className="text-xs h-8 px-3"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Main Document Upload Modal ── */}
      <DocumentUploadDialog
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
      />

      {/* ── Full Student Document Profile Modal ── */}
      <StudentDocumentProfileDialog
        profile={activeProfile}
        open={Boolean(activeProfile)}
        onOpenChange={(open) => !open && setSelectedProfile(null)}
        onDeleteDocument={(docId) => {
          if (isMockMode()) {
            deleteMockDoc(docId)
          } else {
            deleteMutation.mutate(docId)
          }
        }}
      />
    </div>
  )
}
