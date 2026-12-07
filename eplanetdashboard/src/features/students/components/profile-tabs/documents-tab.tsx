import { useMemo, useState } from 'react'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import { Download, CheckCircle2, AlertTriangle, Send, AlertCircle, RefreshCw, Mail, MessageSquare, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { DocumentStatusBadge } from '@/components/shared/status-badges'
import { useDocumentsStore } from '@/features/documents/store'
import { useRemindersStore } from '@/features/documents/reminders-store'
import { useAuthStore } from '@/store/auth-store'
import { hasPermission } from '@/lib/rbac'
import { isMockMode } from '@/lib/api-client'
import { useDocuments, useDownloadDocument } from '@/hooks/use-documents'
import { notificationApi } from '@/api/notification-api'
import { followUpApi } from '@/api/followup-api'
import { buildMissingDocsMessage, evaluateDocumentChecklist } from '@/features/students/lib/document-checklist'
import type { Student, DocumentType, StudentDocument } from '@/types'

dayjs.extend(relativeTime)

function buildWhatsAppUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '')
  if (!digits) return ''
  const normalized = digits.length === 10 && digits.startsWith('9') ? `977${digits}` : digits
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`
}

function hasRecentReminder(
  reminders: { studentId: string; docType: DocumentType; sentAt: string }[],
  studentId: string,
  docType: DocumentType
) {
  const threeDaysAgo = dayjs().subtract(3, 'day')
  return reminders.some(
    (r) =>
      r.studentId === studentId &&
      r.docType === docType &&
      dayjs(r.sentAt).isAfter(threeDaysAgo)
  )
}

export function DocumentsTab({ student }: { student: Student }) {
  const mockMode = isMockMode()
  const mockDocs = useDocumentsStore((s) => s.documents)
  const currentUser = useAuthStore((s) => s.currentUser)
  const { reminders, sendReminder } = useRemindersStore()
  const downloadDoc = useDownloadDocument()

  const [requestOpen, setRequestOpen] = useState(false)
  const [selectedDocLabels, setSelectedDocLabels] = useState<string[]>([])
  const [customMessage, setCustomMessage] = useState('')
  const [isSendingEmail, setIsSendingEmail] = useState(false)

  const {
    data: apiDocsData,
    isLoading,
    isError,
    error,
    refetch,
  } = useDocuments({ studentId: student.id })

  const studentDocs: StudentDocument[] = useMemo(() => {
    if (mockMode) {
      return mockDocs.filter((d) => d.studentId === student.id)
    }

    return (apiDocsData?.documents ?? []).map((d: any) => ({
      id: d.id,
      studentId: d.studentId,
      studentName: d.student ? `${d.student.firstName} ${d.student.lastName}` : student.name,
      category: (d.category || 'other').toLowerCase() as any,
      type: (d.type || 'other').toLowerCase(),
      customName: d.customName,
      fileName: d.originalName || d.fileName || `${d.type || 'document'}.pdf`,
      fileSizeKb: d.fileSize ? Math.round(d.fileSize / 1024) : (d.fileSizeKb ?? 0),
      version: d.currentVersion || d.version || 1,
      uploadedAt: d.createdAt || d.uploadedAt || new Date().toISOString(),
      uploadedBy: d.uploadedBy
        ? (typeof d.uploadedBy === 'string'
            ? d.uploadedBy
            : `${d.uploadedBy.firstName || ''} ${d.uploadedBy.lastName || ''}`.trim() || 'Staff')
        : 'Staff',
      status: (d.status || 'pending').toLowerCase() as any,
      reviewComment: d.reviewComment,
      reviewedAt: d.reviewedAt,
    }))
  }, [mockMode, mockDocs, apiDocsData, student.id, student.name])

  const checklist = useMemo(() => evaluateDocumentChecklist(studentDocs), [studentDocs])

  if (!mockMode && isLoading) {
    return (
      <div className="space-y-5 animate-pulse">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-4">
            <div className="h-4 w-48 bg-muted rounded" />
            <div className="w-44 h-2 bg-muted rounded" />
          </div>
        </Card>
        <Card className="p-4 divide-y divide-border/50">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="py-3 flex justify-between items-center">
              <div className="h-4 w-32 bg-muted rounded" />
              <div className="h-4 w-16 bg-muted rounded" />
            </div>
          ))}
        </Card>
      </div>
    )
  }

  if (!mockMode && isError) {
    return (
      <Card className="p-6 border-danger/40 bg-danger/5">
        <div className="flex items-start gap-3">
          <AlertCircle className="size-5 text-danger shrink-0 mt-0.5" />
          <div className="flex-1">
            <h4 className="text-sm font-semibold text-danger">Unable to load student documents</h4>
            <p className="mt-1 text-xs text-muted-foreground">
              {error instanceof Error ? error.message : 'A network error occurred while retrieving student documents.'}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="mt-3 h-8 gap-1.5 text-xs"
            >
              <RefreshCw className="size-3" /> Retry
            </Button>
          </div>
        </div>
      </Card>
    )
  }

  const canRemind = hasPermission(currentUser.role, 'documents.manage')
  const validStudentEmail =
    student.email &&
    student.email.includes('@') &&
    !student.email.endsWith('@no-email.internal') &&
    !student.email.endsWith('@walkin.dreamsky')
      ? student.email
      : ''

  const openRequestDialog = (initialLabels?: string[]) => {
    const labels = initialLabels && initialLabels.length > 0
      ? initialLabels
      : checklist.missingItems.map((m) => m.item.label)
    setSelectedDocLabels(labels)
    setCustomMessage(buildMissingDocsMessage(student.name, labels))
    setRequestOpen(true)
  }

  const handleToggleDocLabel = (label: string, checked: boolean) => {
    const next = checked
      ? Array.from(new Set([...selectedDocLabels, label]))
      : selectedDocLabels.filter((l) => l !== label)
    setSelectedDocLabels(next)
    setCustomMessage(buildMissingDocsMessage(student.name, next))
  }

  const handleSendMissingEmail = async () => {
    if (!validStudentEmail || !customMessage.trim()) return
    setIsSendingEmail(true)
    try {
      await notificationApi.sendDirect({
        to: validStudentEmail,
        subject: 'Pending Documents Required — DreamSky Education Consultancy',
        body: customMessage,
      })
      if (!mockMode) {
        await followUpApi
          .create({
            studentId: student.id,
            channel: 'EMAIL',
            direction: 'OUTBOUND',
            content: `Requested missing documents via Email: ${selectedDocLabels.join(', ')}`,
          })
          .catch(() => {})
      }
      toast.success(`Document request sent to ${validStudentEmail}`)
      setRequestOpen(false)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send email request')
    } finally {
      setIsSendingEmail(false)
    }
  }

  const handleSendMissingWhatsApp = () => {
    if (!student.phone) return
    const url = buildWhatsAppUrl(student.phone, customMessage)
    if (!url) return
    window.open(url, '_blank', 'noopener,noreferrer')
    if (!mockMode) {
      followUpApi
        .create({
          studentId: student.id,
          channel: 'WHATSAPP',
          direction: 'OUTBOUND',
          content: `Requested missing documents via WhatsApp: ${selectedDocLabels.join(', ')}`,
        })
        .catch(() => {})
    }
    toast.success('Opened WhatsApp and logged follow-up')
    setRequestOpen(false)
  }

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(customMessage)
      toast.success('Missing documents message copied to clipboard')
    } catch {
      toast.error('Unable to copy message')
    }
  }

  return (
    <div className="space-y-5">
      {/* ── Progress Summary ── */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium">
                {checklist.uploadedCount} of {checklist.totalCount} checklist documents uploaded
              </p>
              <Badge variant="success" className="text-[10px] py-0">
                {checklist.verifiedCount} Verified
              </Badge>
              {checklist.missingCount > 0 && (
                <Badge variant="warning" className="text-[10px] py-0">
                  {checklist.missingCount} Pending
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {checklist.missingCount > 0
                ? `${checklist.missingCount} document${checklist.missingCount !== 1 ? 's' : ''} still needed`
                : 'All standard checklist documents have been uploaded.'}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-36">
              <Progress value={Math.min(100, (checklist.uploadedCount / checklist.totalCount) * 100)} />
            </div>
            {canRemind && checklist.missingItems.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                onClick={() => openRequestDialog()}
              >
                <Send className="size-3.5" />
                Request Missing Docs
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* ── Document Checklist ── */}
      <Card>
        <div className="divide-y divide-border">
          {checklist.rows.map(({ item, matchedDoc: doc, isUploaded }) => {
            const reminderKey = item.key as DocumentType
            return (
              <div key={item.key} className="flex items-center justify-between px-4 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isUploaded ? (
                    <CheckCircle2 className="size-4 shrink-0 text-green-600" />
                  ) : (
                    <AlertTriangle className="size-4 shrink-0 text-amber-500" />
                  )}
                  <span className="text-sm">{item.label}</span>
                  {doc && (
                    <DocumentStatusBadge status={doc.status} className="shrink-0 text-[10px] py-0" />
                  )}
                </div>
                <div className="shrink-0">
                  {!isUploaded && canRemind && (
                    hasRecentReminder(reminders, student.id, reminderKey) ? (
                      <span className="text-xs text-muted-foreground">
                        Reminded {dayjs(
                          reminders.find(
                            (r) => r.studentId === student.id && r.docType === reminderKey
                          )!.sentAt
                        ).fromNow()} ago
                      </span>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs gap-1 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          sendReminder(
                            student.id,
                            student.name,
                            reminderKey,
                            currentUser.name,
                            currentUser.role
                          )
                          openRequestDialog([item.label])
                        }}
                      >
                        <Send className="size-3" />
                        Request
                      </Button>
                    )
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {/* ── Document List ── */}
      {studentDocs.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-muted-foreground">No documents uploaded.</p>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/60">
              <tr>
                <th className="whitespace-nowrap px-3.5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Document</th>
                <th className="whitespace-nowrap px-3.5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Size</th>
                <th className="whitespace-nowrap px-3.5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                <th className="whitespace-nowrap px-3.5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Uploaded</th>
                <th className="whitespace-nowrap px-3.5 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">Action</th>
              </tr>
            </thead>
            <tbody>
              {studentDocs.map((doc) => (
                <tr key={doc.id} className="border-b border-border/70 last:border-0 hover:bg-accent/50">
                  <td className="whitespace-nowrap px-3.5 py-2.5">
                    <p className="text-[13px] font-medium">{doc.fileName}</p>
                    <p className="text-xs text-muted-foreground capitalize">{doc.type.replace(/_/g, ' ')} (v{doc.version})</p>
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-xs text-muted-foreground">
                    {doc.fileSizeKb < 1024 ? `${doc.fileSizeKb} KB` : `${(doc.fileSizeKb / 1024).toFixed(1)} MB`}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2.5">
                    <DocumentStatusBadge status={doc.status} />
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2.5">
                    <p className="text-xs font-tabular">{dayjs(doc.uploadedAt).format('MMM D, YYYY')}</p>
                    <p className="text-[11px] text-muted-foreground">by {doc.uploadedBy}</p>
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      title="Download document"
                      onClick={() => downloadDoc(doc.id, doc.fileName)}
                    >
                      <Download className="size-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Send className="size-4 text-primary" />
              Request Missing Documents
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select the pending documents for {student.name} and send via Email, WhatsApp, or copy the message.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold">Pending Documents</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto rounded-lg border p-2.5">
                {checklist.missingItems.map(({ item }) => {
                  const checked = selectedDocLabels.includes(item.label)
                  return (
                    <label key={item.key} className="flex items-center gap-2 text-xs cursor-pointer">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) => handleToggleDocLabel(item.label, Boolean(v))}
                      />
                      <span>{item.label}</span>
                    </label>
                  )
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Message Preview</label>
              <textarea
                rows={7}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          <DialogFooter className="flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleCopyMessage} className="gap-1.5">
              <Copy className="size-3.5" />
              Copy
            </Button>
            {student.phone && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSendMissingWhatsApp}
                className="gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400"
              >
                <MessageSquare className="size-3.5" />
                WhatsApp
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={!validStudentEmail || !customMessage.trim() || isSendingEmail}
              onClick={handleSendMissingEmail}
              className="gap-1.5"
              title={!validStudentEmail ? 'Student has no valid email address' : undefined}
            >
              <Mail className="size-3.5" />
              {isSendingEmail ? 'Sending...' : 'Send Email'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
