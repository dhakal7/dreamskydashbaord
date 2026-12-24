import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  MessageCircle,
  CheckCircle2,
  XCircle,
  FileText,
  RefreshCw,
  Loader2,
} from 'lucide-react'
import dayjs from 'dayjs'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { isMockMode } from '@/lib/api-client'
import {
  metaIntegrationApi,
  type MetaStagedDocumentItem,
} from '@/api/meta-integration-api'

export const STAGED_DOCUMENT_TYPES = [
  { value: 'PASSPORT', label: 'Passport' },
  { value: 'NOC', label: 'NOC (No Objection Certificate)' },
  { value: 'IELTS', label: 'IELTS Score Report' },
  { value: 'PTE', label: 'PTE Score Report' },
  { value: 'TOEFL', label: 'TOEFL Score Report' },
  { value: 'DUOLINGO', label: 'Duolingo English Test' },
  { value: 'CITIZENSHIP', label: 'Citizenship' },
  { value: 'PLUS_TWO_CERTIFICATE', label: '+2 Certificate' },
  { value: 'BACHELORS_CERTIFICATE', label: "Bachelor's Certificate" },
  { value: 'TRANSCRIPT', label: 'Academic Transcript' },
  { value: 'BANK_STATEMENT', label: 'Bank Statement' },
  { value: 'BANK_CERTIFICATE', label: 'Bank Balance Certificate' },
  { value: 'OFFER_LETTER', label: 'Offer Letter' },
  { value: 'VISA', label: 'Visa Document' },
  { value: 'OTHER', label: 'Other' },
] as const

export function formatStagedFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 KB'
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export function validateStagedRejectReason(reason: string): string | null {
  const trimmed = reason.trim()
  if (!trimmed) return 'A rejection reason is required.'
  return null
}

export function buildApprovePayload(form: {
  studentId?: string | null
  type: string
  documentNumber?: string
  issueDate?: string
  expiryDate?: string
}) {
  return {
    ...(form.studentId ? { studentId: form.studentId } : {}),
    type: form.type,
    ...(form.documentNumber?.trim() ? { documentNumber: form.documentNumber.trim() } : {}),
    ...(form.issueDate?.trim() ? { issueDate: form.issueDate.trim() } : {}),
    ...(form.expiryDate?.trim() ? { expiryDate: form.expiryDate.trim() } : {}),
  }
}

export function StagedDocumentsPanel() {
  const queryClient = useQueryClient()
  const mockMode = isMockMode()

  const [approveItem, setApproveItem] = useState<MetaStagedDocumentItem | null>(null)
  const [docType, setDocType] = useState<string>('PASSPORT')
  const [docNumber, setDocNumber] = useState('')
  const [issueDate, setIssueDate] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [targetStudentId, setTargetStudentId] = useState('')

  const [rejectItem, setRejectItem] = useState<MetaStagedDocumentItem | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectError, setRejectError] = useState<string | null>(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['meta-integrations', 'staged-documents', 'PENDING_REVIEW'],
    queryFn: () => metaIntegrationApi.listStagedDocuments('PENDING_REVIEW'),
    enabled: !mockMode,
    refetchOnWindowFocus: false,
  })

  const approveMutation = useMutation({
    mutationFn: () => {
      if (!approveItem) throw new Error('No document selected')
      return metaIntegrationApi.approveStagedDocument(
        approveItem.id,
        buildApprovePayload({
          studentId: targetStudentId.trim() || approveItem.studentId,
          type: docType,
          documentNumber: docNumber,
          issueDate,
          expiryDate,
        })
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta-integrations', 'staged-documents'] })
      queryClient.invalidateQueries({ queryKey: ['documents'] })
      toast.success('WhatsApp document approved and registered into Document Vault.')
      setApproveItem(null)
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to approve staged document.')
    },
  })

  const rejectMutation = useMutation({
    mutationFn: () => {
      if (!rejectItem) throw new Error('No document selected')
      return metaIntegrationApi.rejectStagedDocument(rejectItem.id, {
        reason: rejectReason.trim(),
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta-integrations', 'staged-documents'] })
      toast.success('Staged WhatsApp document rejected and removed.')
      setRejectItem(null)
      setRejectReason('')
      setRejectError(null)
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to reject staged document.')
    },
  })

  const items = mockMode ? [] : (data?.items ?? [])

  const openApprove = (item: MetaStagedDocumentItem) => {
    setApproveItem(item)
    setDocType(item.suggestedType && item.suggestedType !== 'OTHER' ? item.suggestedType : 'PASSPORT')
    setDocNumber('')
    setIssueDate('')
    setExpiryDate('')
    setTargetStudentId(item.studentId || '')
  }

  const openReject = (item: MetaStagedDocumentItem) => {
    setRejectItem(item)
    setRejectReason('')
    setRejectError(null)
  }

  const handleConfirmReject = () => {
    const err = validateStagedRejectReason(rejectReason)
    if (err) {
      setRejectError(err)
      return
    }
    setRejectError(null)
    rejectMutation.mutate()
  }

  return (
    <Card className="border-emerald-500/25">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageCircle className="size-4 text-emerald-600" />
            WhatsApp Staged Documents Review Queue
            {items.length > 0 && (
              <Badge className="bg-emerald-600 text-white">{items.length}</Badge>
            )}
          </CardTitle>
          <CardDescription>
            Encrypted media received via WhatsApp Cloud API awaits staff verification before entering the permanent Document Vault.
          </CardDescription>
        </div>
        {!mockMode && (
          <Button type="button" variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={() => refetch()}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        )}
      </CardHeader>

      <CardContent>
        {isLoading && !mockMode ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading staged WhatsApp documents...</p>
        ) : isError && !mockMode ? (
          <div className="flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
            <span>Failed to load staged WhatsApp documents.</span>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {mockMode
              ? 'Staged WhatsApp documents are displayed when connected to the live backend.'
              : 'No pending WhatsApp documents awaiting review.'}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-left text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-semibold">Sender</th>
                  <th className="px-3 py-2 font-semibold">Matched Student</th>
                  <th className="px-3 py-2 font-semibold">File</th>
                  <th className="px-3 py-2 font-semibold">Size</th>
                  <th className="px-3 py-2 font-semibold">Received</th>
                  <th className="px-3 py-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {items.map((item) => {
                  const matchedName = item.student
                    ? `${item.student.firstName} ${item.student.lastName}`.trim()
                    : null
                  return (
                    <tr key={item.id} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-foreground">{item.senderName || 'Unknown sender'}</p>
                        <p className="text-[11px] text-muted-foreground">{item.senderPhone || '—'}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        {matchedName ? (
                          <span className="font-medium text-foreground">{matchedName}</span>
                        ) : (
                          <Badge variant="outline" className="text-amber-700 border-amber-500/40">
                            Unmatched
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="flex items-center gap-1 font-medium text-foreground">
                          <FileText className="size-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate max-w-[180px]">{item.originalName || item.externalMediaId}</span>
                        </p>
                        <p className="text-[11px] text-muted-foreground">{item.mimeType}</p>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                        {formatStagedFileSize(item.fileSize)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                        {item.createdAt ? dayjs(item.createdAt).format('MMM D, YYYY HH:mm') : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 gap-1 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                            onClick={() => openApprove(item)}
                          >
                            <CheckCircle2 className="size-3" />
                            Approve & Register
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px] border-rose-300 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                            onClick={() => openReject(item)}
                          >
                            <XCircle className="size-3" />
                            Reject
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      {/* Approve & Classify Dialog */}
      <Dialog open={Boolean(approveItem)} onOpenChange={(o) => { if (!o) setApproveItem(null) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Approve & Register Document</DialogTitle>
            <DialogDescription>
              Classify this WhatsApp file before saving it into the encrypted Document Vault.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {!approveItem?.studentId && (
              <div className="space-y-1">
                <label className="text-xs font-medium">Student ID (required for unmatched sender)</label>
                <Input
                  value={targetStudentId}
                  onChange={(e) => setTargetStudentId(e.target.value)}
                  placeholder="Enter CRM student ID..."
                  className="h-9 text-xs"
                />
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs font-medium">Document Type</label>
              <Select value={docType} onValueChange={setDocType}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STAGED_DOCUMENT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Document Number (optional)</label>
              <Input
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="e.g. Passport or NOC reference #"
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Issue Date (optional)</label>
                <Input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Expiry Date (optional)</label>
                <Input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setApproveItem(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={approveMutation.isPending || (!approveItem?.studentId && !targetStudentId.trim())}
              onClick={() => approveMutation.mutate()}
            >
              {approveMutation.isPending && <Loader2 className="size-3.5 animate-spin" />}
              Approve & Register
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject / Discard Modal (mandatory reason) */}
      <Dialog open={Boolean(rejectItem)} onOpenChange={(o) => { if (!o) setRejectItem(null) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-rose-600">Reject & Discard Staged Document</DialogTitle>
            <DialogDescription>
              The temporary encrypted staging file will be deleted and an audit log entry will be recorded.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <label className="text-xs font-medium">Rejection Reason (required)</label>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => {
                setRejectReason(e.target.value)
                if (rejectError) setRejectError(null)
              }}
              placeholder="e.g. Blurry scan, wrong student, duplicate upload..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
            />
            {rejectError && <p className="text-xs text-rose-600">{rejectError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRejectItem(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="gap-1.5"
              disabled={rejectMutation.isPending}
              onClick={handleConfirmReject}
            >
              {rejectMutation.isPending && <Loader2 className="size-3.5 animate-spin" />}
              Confirm Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
