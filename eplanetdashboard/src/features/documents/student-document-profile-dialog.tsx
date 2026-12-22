import { useState } from 'react'
import dayjs from 'dayjs'
import { toast } from 'sonner'
import {
  FolderKanban, Eye, Download, Edit2, Replace, History, Trash2, AlertCircle, Plus, Loader2, CheckCircle2, XCircle, ShieldCheck, CalendarClock,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { DocumentStatusBadge } from '@/components/shared/status-badges'
import { PersonAvatar } from '@/components/ui/avatar'
import { DocumentUploadDialog } from './document-upload-dialog'
import { VersionHistoryDialog } from './version-history-dialog'
import {
  useDownloadDocument,
  useReplaceDocument,
  useRenameDocument,
  useDeleteDocument,
  useVerifyDocument,
  useRejectDocument,
} from '@/hooks/use-documents'
import { documentApi } from '@/api/document-api'
import { useAuthStore } from '@/store/auth-store'
import { getDocumentExpiryBadge, getNocComplianceStatus } from './lib/document-expiry'
import type { StudentDocumentProfile, StudentDocument, DocumentCategory } from '@/types'
import { Input } from '@/components/ui/input'

interface StudentDocumentProfileDialogProps {
  profile: StudentDocumentProfile | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeleteDocument?: (docId: string) => void
}

const CATEGORIES: { id: DocumentCategory; label: string }[] = [
  { id: 'identity', label: 'Identity' },
  { id: 'academic', label: 'Academic' },
  { id: 'english_test', label: 'English / Test' },
  { id: 'finance', label: 'Finance' },
  { id: 'visa', label: 'Visa' },
  { id: 'other', label: 'Other' },
]

export function formatUploaderName(uploadedBy: unknown): string {
  if (!uploadedBy) return 'Counselor'
  if (typeof uploadedBy === 'string') return uploadedBy
  if (typeof uploadedBy === 'object' && uploadedBy !== null) {
    const obj = uploadedBy as { firstName?: string; lastName?: string; name?: string; email?: string }
    const fullName = `${obj.firstName || ''} ${obj.lastName || ''}`.trim()
    return fullName || obj.name || obj.email || 'Counselor'
  }
  return 'Counselor'
}

export function StudentDocumentProfileDialog({
  profile,
  open,
  onOpenChange,
  onDeleteDocument,
}: StudentDocumentProfileDialogProps) {
  const [activeCategory, setActiveCategory] = useState<DocumentCategory>('identity')
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)
  const [historyDocId, setHistoryDocId] = useState<string | null>(null)
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null)
  const [replaceDoc, setReplaceDoc] = useState<StudentDocument | null>(null)
  const [replaceFile, setReplaceFile] = useState<File | null>(null)
  const [replaceNotes, setReplaceNotes] = useState('')
  const [replaceDocNumber, setReplaceDocNumber] = useState('')
  const [replaceIssueDate, setReplaceIssueDate] = useState('')
  const [replaceExpiryDate, setReplaceExpiryDate] = useState('')
  const [rejectDoc, setRejectDoc] = useState<StudentDocument | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [renameDocId, setRenameDocId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const currentUserRole = useAuthStore((s) => s.currentUser.role)
  const canVerifyOrReject =
    currentUserRole === 'super_admin' ||
    currentUserRole === 'branch_admin' ||
    currentUserRole === 'counselor'

  const downloadFn = useDownloadDocument()
  const replaceMutation = useReplaceDocument()
  const renameMutation = useRenameDocument()
  const deleteMutation = useDeleteDocument()
  const verifyMutation = useVerifyDocument()
  const rejectMutation = useRejectDocument()

  /**
   * Opens a document in a new browser tab by fetching it through the
   * secure /documents/:id/download API endpoint (decrypts the .enc file
   * on the backend and returns the real content). This avoids the
   * "page not found" error that occurred when trying to open the raw
   * encrypted file path directly as a URL.
   */
  const previewInNewTab = async (doc: StudentDocument) => {
    setPreviewLoadingId(doc.id)
    try {
      const blob = await documentApi.download(doc.id)
      const blobUrl = URL.createObjectURL(blob)
      const tab = window.open(blobUrl, '_blank')
      if (!tab) {
        toast.error('Pop-up blocked — please allow pop-ups for this site and try again.')
      }
      // Revoke after a short delay so the new tab has time to load the blob
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not open document. Try downloading instead.')
    } finally {
      setPreviewLoadingId(null)
    }
  }

  if (!profile) return null

  const documents = profile.documents || []

  // Group documents by category
  const docsByCategory: Record<DocumentCategory, StudentDocument[]> = {
    identity: [],
    academic: [],
    english_test: [],
    finance: [],
    visa: [],
    other: [],
  }

  documents.forEach((doc) => {
    // Normalize to lowercase so 'ACADEMIC', 'Academic', 'academic' all match
    const rawCat = (doc.category || 'other').toLowerCase().trim() as DocumentCategory
    if (docsByCategory[rawCat]) {
      docsByCategory[rawCat].push(doc)
    } else {
      docsByCategory.other.push(doc)
    }
  })

  // Category counts
  const categoryCounts: Record<DocumentCategory, { total: number; verified: number }> = {
    identity: { total: docsByCategory.identity.length, verified: docsByCategory.identity.filter((d) => d.status === 'verified').length },
    academic: { total: docsByCategory.academic.length, verified: docsByCategory.academic.filter((d) => d.status === 'verified').length },
    english_test: { total: docsByCategory.english_test.length, verified: docsByCategory.english_test.filter((d) => d.status === 'verified').length },
    finance: { total: docsByCategory.finance.length, verified: docsByCategory.finance.filter((d) => d.status === 'verified').length },
    visa: { total: docsByCategory.visa.length, verified: docsByCategory.visa.filter((d) => d.status === 'verified').length },
    other: { total: docsByCategory.other.length, verified: docsByCategory.other.filter((d) => d.status === 'verified').length },
  }

  const handleReplaceSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!replaceDoc || !replaceFile) return

    replaceMutation.mutate(
      {
        id: replaceDoc.id,
        body: {
          file: replaceFile,
          notes: replaceNotes.trim() || undefined,
          documentNumber: replaceDocNumber.trim() || undefined,
          issueDate: replaceIssueDate || undefined,
          expiryDate: replaceExpiryDate || undefined,
        },
      },
      {
        onSuccess: () => {
          setReplaceDoc(null)
          setReplaceFile(null)
          setReplaceNotes('')
          setReplaceDocNumber('')
          setReplaceIssueDate('')
          setReplaceExpiryDate('')
        },
      }
    )
  }

  const handleConfirmReject = (e: React.FormEvent) => {
    e.preventDefault()
    if (!rejectDoc || !rejectReason.trim()) return
    rejectMutation.mutate(
      { id: rejectDoc.id, rejectionReason: rejectReason.trim() },
      {
        onSuccess: () => {
          setRejectDoc(null)
          setRejectReason('')
        },
      }
    )
  }

  const nocState = getNocComplianceStatus(documents as any)
  const nocBadgeMeta: Record<string, { label: string; variant: 'success' | 'warning' | 'danger' | 'slate' }> = {
    verified: { label: 'NOC Verified', variant: 'success' },
    pending: { label: 'NOC Pending', variant: 'warning' },
    rejected: { label: 'NOC Rejected', variant: 'danger' },
    expired: { label: 'NOC Expired', variant: 'danger' },
    missing: { label: 'NOC Missing', variant: 'slate' },
  }

  const handleSaveRename = (docId: string) => {
    if (!renameValue.trim()) return
    renameMutation.mutate(
      { id: docId, customName: renameValue.trim() },
      {
        onSuccess: () => {
          setRenameDocId(null)
          setRenameValue('')
        },
      }
    )
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-6 overflow-hidden">
          <DialogHeader className="pb-2 border-b border-border/60">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <PersonAvatar name={profile.studentName} className="size-12 text-base font-semibold" />
                <div>
                  <DialogTitle className="text-xl font-bold">{profile.studentName}</DialogTitle>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-tabular font-medium text-foreground">{profile.applicationId}</span>
                    <span>•</span>
                    <span>Passport: {profile.passportNumber}</span>
                    <span>•</span>
                    <span>Counselor: {profile.assignedCounselor}</span>
                  </div>
                </div>
              </div>

              <Button onClick={() => setUploadDialogOpen(true)} className="gap-1.5 shrink-0 shadow-soft">
                <Plus className="size-4" /> Upload Document
              </Button>
            </div>

            {/* Document Progress Summary Header */}
            <div className="mt-4 rounded-xl bg-accent/30 p-3.5 border border-border/70">
              <div className="flex items-center justify-between gap-4 mb-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Overall Document Progress</span>
                    <Badge variant={nocBadgeMeta[nocState].variant} className="text-[10px] py-0 gap-1">
                      <ShieldCheck className="size-3" />
                      {nocBadgeMeta[nocState].label}
                    </Badge>
                  </div>
                  <p className="text-sm font-bold mt-0.5">
                    {profile.verifiedDocuments} Verified / {profile.totalDocuments} Total Uploaded
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-lg font-extrabold text-primary">{profile.completionPercentage}%</span>
                  <p className="text-[11px] text-muted-foreground">Last updated {dayjs(profile.lastUpdated).format('MMM D, YYYY')}</p>
                </div>
              </div>
              <Progress value={profile.completionPercentage} className="h-2" />
            </div>
          </DialogHeader>

          {/* Category Tabs */}
          <div className="flex-1 overflow-hidden flex flex-col py-2">
            <Tabs value={activeCategory} onValueChange={(v) => setActiveCategory(v as DocumentCategory)} className="flex-1 flex flex-col min-h-0">
              <TabsList className="w-full justify-start overflow-x-auto h-11 p-1 bg-accent/30 rounded-xl mb-4 gap-1">
                {CATEGORIES.map((cat) => {
                  const counts = categoryCounts[cat.id]
                  return (
                    <TabsTrigger key={cat.id} value={cat.id} className="text-xs font-medium px-3 py-1.5 rounded-lg data-[state=active]:bg-background data-[state=active]:shadow-sm">
                      {cat.label}
                      <span className="ml-1.5 rounded-full bg-muted/80 px-1.5 py-0.2 text-[10px] font-bold">
                        {counts.verified}/{counts.total}
                      </span>
                    </TabsTrigger>
                  )
                })}
              </TabsList>

              {CATEGORIES.map((cat) => (
                <TabsContent key={cat.id} value={cat.id} className="flex-1 overflow-y-auto pr-1 min-h-0 space-y-3">
                  <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
                    <span className="font-semibold text-foreground">{cat.label} Documents ({docsByCategory[cat.id].length})</span>
                    <span>{categoryCounts[cat.id].verified} Verified</span>
                  </div>

                  {docsByCategory[cat.id].length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border/80 p-8 text-center bg-accent/10">
                      <FolderKanban className="size-8 mx-auto text-muted-foreground/60 mb-2" />
                      <p className="text-sm font-medium text-foreground">No {cat.label} Documents Uploaded Yet</p>
                      <p className="text-xs text-muted-foreground mt-1">Click below to upload the first document in this category.</p>
                      <Button variant="outline" size="sm" onClick={() => setUploadDialogOpen(true)} className="mt-3 gap-1.5">
                        <Plus className="size-3.5" /> Upload {cat.label} Document
                      </Button>
                    </div>
                  ) : (
                    docsByCategory[cat.id].map((doc) => {
                      const isRenaming = renameDocId === doc.id
                      const docTitle = doc.customName || doc.fileName || (doc as any).originalName || doc.type?.replace(/_/g, ' ') || 'Document'
                      const sizeKb = doc.fileSizeKb ?? ((doc as any).fileSize ? Math.round((doc as any).fileSize / 1024) : 0)

                      const docAny = doc as any
                      const expiryBadge = getDocumentExpiryBadge(docAny.expiryDate, doc.type)
                      return (
                        <Card key={doc.id} className="p-4 space-y-3 border-border/80 hover:border-primary/40 transition shadow-soft">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                {isRenaming ? (
                                  <div className="flex items-center gap-2 max-w-sm">
                                    <Input
                                      value={renameValue}
                                      onChange={(e) => setRenameValue(e.target.value)}
                                      className="h-8 text-xs"
                                      autoFocus
                                    />
                                    <Button size="sm" className="h-8 text-xs px-2.5" onClick={() => handleSaveRename(doc.id)}>
                                      Save
                                    </Button>
                                    <Button size="sm" variant="ghost" className="h-8 text-xs px-2" onClick={() => setRenameDocId(null)}>
                                      Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <>
                                    <h4 className="text-sm font-semibold text-foreground truncate">{docTitle}</h4>
                                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                                      v{doc.version || docAny.currentVersion || 1}
                                    </span>
                                    {docAny.documentNumber && (
                                      <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                                        Doc #: {docAny.documentNumber}
                                      </span>
                                    )}
                                    {expiryBadge && (
                                      <Badge variant={expiryBadge.variant} className="text-[10px] py-0 gap-1 shrink-0">
                                        <CalendarClock className="size-3" />
                                        {expiryBadge.label}
                                      </Badge>
                                    )}
                                  </>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-2">
                                <span>Uploaded {dayjs(doc.uploadedAt || docAny.createdAt).format('MMM D, YYYY')}</span>
                                <span>•</span>
                                <span>By {formatUploaderName(doc.uploadedBy)}</span>
                                {sizeKb > 0 && (
                                  <>
                                    <span>•</span>
                                    <span>{sizeKb} KB</span>
                                  </>
                                )}
                              </p>
                              {doc.status === 'verified' && (docAny.verifiedBy || docAny.verifiedAt) && (
                                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 flex items-center gap-1">
                                  <CheckCircle2 className="size-3 shrink-0" />
                                  Verified
                                  {docAny.verifiedBy ? ` by ${formatUploaderName(docAny.verifiedBy)}` : ''}
                                  {docAny.verifiedAt ? ` on ${dayjs(docAny.verifiedAt).format('MMM D, YYYY')}` : ''}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                              <DocumentStatusBadge status={doc.status} />

                              {/* Inline Verify / Reject actions (Admin & Counselor only) */}
                              {canVerifyOrReject && (
                                <div className="flex items-center gap-1">
                                  {doc.status !== 'verified' && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 px-2 text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 gap-1"
                                      disabled={verifyMutation.isPending}
                                      title="Mark document as Verified"
                                      onClick={() => verifyMutation.mutate({ id: doc.id })}
                                    >
                                      <CheckCircle2 className="size-3.5" /> Verify
                                    </Button>
                                  )}
                                  {doc.status !== 'rejected' && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 px-2 text-xs text-rose-700 border-rose-300 hover:bg-rose-50 dark:text-rose-400 dark:border-rose-800 gap-1"
                                      disabled={rejectMutation.isPending}
                                      title="Reject document with mandatory reason"
                                      onClick={() => {
                                        setRejectDoc(doc)
                                        setRejectReason('')
                                      }}
                                    >
                                      <XCircle className="size-3.5" /> Reject
                                    </Button>
                                  )}
                                </div>
                              )}

                              {/* Document Action Buttons */}
                              <div className="flex items-center gap-1 bg-accent/40 rounded-lg p-1 border border-border/60">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-muted-foreground hover:text-foreground"
                                  title="Open in new tab"
                                  disabled={previewLoadingId === doc.id}
                                  onClick={() => previewInNewTab(doc)}
                                >
                                  {previewLoadingId === doc.id
                                    ? <Loader2 className="size-3.5 animate-spin" />
                                    : <Eye className="size-3.5" />}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-muted-foreground hover:text-foreground"
                                  title="Download"
                                  onClick={() => downloadFn(doc.id, doc.fileName || (doc as any).originalName || `${doc.type}.pdf`)}
                                >
                                  <Download className="size-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-muted-foreground hover:text-foreground"
                                  title="Rename"
                                  onClick={() => {
                                    setRenameDocId(doc.id)
                                    setRenameValue(doc.customName || doc.fileName || (doc as any).originalName || doc.type)
                                  }}
                                >
                                  <Edit2 className="size-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-muted-foreground hover:text-foreground"
                                  title="Replace with new version"
                                  onClick={() => setReplaceDoc(doc)}
                                >
                                  <Replace className="size-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-muted-foreground hover:text-foreground"
                                  title="View Version History"
                                  onClick={() => setHistoryDocId(doc.id)}
                                >
                                  <History className="size-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                                  title={
                                    doc.status === 'verified' || (doc.version || (doc as any).currentVersion || 1) > 1
                                      ? 'Verified or versioned documents cannot be permanently deleted; upload a new version instead'
                                      : 'Delete Document'
                                  }
                                  disabled={deleteMutation.isPending}
                                  onClick={() => {
                                    const ver = doc.version || (doc as any).currentVersion || 1
                                    if (doc.status === 'verified' || ver > 1) {
                                      toast.warning(
                                        'Verified documents and documents with version history are protected from deletion. Use "Replace with new version" instead.'
                                      )
                                      return
                                    }
                                    if (confirm(`Are you sure you want to delete "${doc.customName || doc.fileName || doc.type}"?`)) {
                                      if (onDeleteDocument) {
                                        onDeleteDocument(doc.id)
                                      } else {
                                        deleteMutation.mutate(doc.id)
                                      }
                                    }
                                  }}
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </div>
                          </div>

                          {/* Rejection Reason Banner + One-Click Re-upload */}
                          {doc.status === 'rejected' && (
                            <div className="rounded-lg bg-rose-50/80 dark:bg-rose-950/30 border border-rose-300/80 dark:border-rose-900/60 p-2.5 text-xs text-rose-800 dark:text-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <XCircle className="size-4 shrink-0 mt-0.5" />
                                <div>
                                  <span className="font-semibold">
                                    Rejected{docAny.statusUpdatedBy ? ` by ${formatUploaderName(docAny.statusUpdatedBy)}` : ''}:
                                  </span>{' '}
                                  &ldquo;{docAny.rejectionReason || docAny.notes || 'No reason recorded'}&rdquo;
                                </div>
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs border-rose-300 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:text-rose-300 shrink-0 gap-1"
                                onClick={() => setReplaceDoc(doc)}
                              >
                                <Replace className="size-3" /> Re-upload Replacement
                              </Button>
                            </div>
                          )}

                          {/* Student Feedback / Changes Requested Notification Box */}
                          {doc.status === 'changes_requested' && doc.reviewComment && (
                            <div className="rounded-lg bg-destructive/10 border border-destructive/30 p-2.5 text-xs text-destructive flex items-start gap-2">
                              <AlertCircle className="size-4 shrink-0 mt-0.5" />
                              <div>
                                <span className="font-semibold">Student Change Request:</span> "{doc.reviewComment}"
                              </div>
                            </div>
                          )}
                        </Card>
                      )
                    })
                  )}
                </TabsContent>
              ))}
            </Tabs>
          </div>
        </DialogContent>
      </Dialog>

      {/* Internal Continuous Upload Dialog */}
      <DocumentUploadDialog
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
        preselectedStudentId={profile.studentId}
      />

      {/* Version History Modal */}
      <VersionHistoryDialog
        documentId={historyDocId}
        open={Boolean(historyDocId)}
        onOpenChange={(op) => !op && setHistoryDocId(null)}
      />

      {/* Preview is handled by previewInNewTab — no modal needed */}

      {/* Replace Document Modal */}
      {replaceDoc && (
        <Dialog open={Boolean(replaceDoc)} onOpenChange={(op) => !op && setReplaceDoc(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Replace Document (Upload New Version)</DialogTitle>
              <DialogDescription>
                Replacing <span className="font-semibold text-foreground">{replaceDoc.customName || replaceDoc.fileName || replaceDoc.type}</span> will create <span className="font-bold text-primary">Version {(replaceDoc.version || 1) + 1}</span> while keeping Version {replaceDoc.version || 1} available in history.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleReplaceSubmit} className="space-y-4 py-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Select New File *</label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setReplaceFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-muted-foreground file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Doc / Ref No.</label>
                  <Input
                    value={replaceDocNumber}
                    onChange={(e) => setReplaceDocNumber(e.target.value)}
                    placeholder="Optional"
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Issue Date</label>
                  <Input
                    type="date"
                    value={replaceIssueDate}
                    onChange={(e) => setReplaceIssueDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Expiry Date</label>
                  <Input
                    type="date"
                    value={replaceExpiryDate}
                    onChange={(e) => setReplaceExpiryDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Notes for this version (Optional)</label>
                <Input
                  value={replaceNotes}
                  onChange={(e) => setReplaceNotes(e.target.value)}
                  placeholder="e.g. Re-uploaded clearer passport scan"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setReplaceDoc(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!replaceFile || replaceMutation.isPending}>
                  {replaceMutation.isPending ? 'Uploading...' : 'Upload New Version'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Mandatory Rejection Reason Modal */}
      {rejectDoc && (
        <Dialog open={Boolean(rejectDoc)} onOpenChange={(op) => !op && setRejectDoc(null)}>
          <DialogContent className="max-w-md">
            <form onSubmit={handleConfirmReject}>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
                  <XCircle className="size-4" />
                  Reject Document
                </DialogTitle>
                <DialogDescription>
                  Provide a clear reason for rejecting <strong>{rejectDoc.customName || rejectDoc.fileName || rejectDoc.type}</strong>. The assigned counselor and student will be notified to re-upload a corrected copy.
                </DialogDescription>
              </DialogHeader>
              <div className="py-3">
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Rejection Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Blurry scan, expired passport, or missing MoEST seal on NOC"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setRejectDoc(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="destructive" disabled={!rejectReason.trim() || rejectMutation.isPending}>
                  {rejectMutation.isPending ? 'Rejecting...' : 'Confirm Rejection'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
