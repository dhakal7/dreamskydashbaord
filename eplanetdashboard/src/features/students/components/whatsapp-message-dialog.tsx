import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { MessageCircle, ExternalLink, AlertTriangle, CheckCircle2, FileText, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import {
  WHATSAPP_TEMPLATES,
  buildWhatsAppClickToChatUrl,
  formatWhatsAppInitiatedLogContent,
  normalizeWhatsAppPhone,
  renderWhatsAppTemplate,
} from '@/lib/whatsapp'
import { followUpApi } from '@/api/followup-api'
import { followUpKeys } from '@/hooks/use-followups'
import { isMockMode } from '@/lib/api-client'

export interface WhatsAppRecipient {
  id: string
  name: string
  phone?: string | null
  country?: string | null
  intake?: string | null
  counselorName?: string | null
  feeType?: string | null
  currency?: string | null
  amount?: number | string | null
  dueAmount?: number | string | null
  paidAmount?: number | string | null
  totalAmount?: number | string | null
  dueDate?: string | null
}

interface WhatsAppMessageDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  recipient: WhatsAppRecipient | null
  initialTemplateId?: string
}

export function WhatsAppMessageDialog({
  open,
  onOpenChange,
  recipient,
  initialTemplateId,
}: WhatsAppMessageDialogProps) {
  const queryClient = useQueryClient()
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(WHATSAPP_TEMPLATES[0].id)
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [logError, setLogError] = useState<string | null>(null)

  const phoneCheck = useMemo(() => normalizeWhatsAppPhone(recipient?.phone), [recipient?.phone])

  const templateContext = useMemo(
    () => ({
      name: recipient?.name,
      country: recipient?.country,
      intake: recipient?.intake,
      counselor: recipient?.counselorName,
      feeType: recipient?.feeType,
      currency: recipient?.currency,
      amount: recipient?.amount,
      dueAmount: recipient?.dueAmount,
      paidAmount: recipient?.paidAmount,
      totalAmount: recipient?.totalAmount,
      dueDate: recipient?.dueDate,
    }),
    [
      recipient?.name,
      recipient?.country,
      recipient?.intake,
      recipient?.counselorName,
      recipient?.feeType,
      recipient?.currency,
      recipient?.amount,
      recipient?.dueAmount,
      recipient?.paidAmount,
      recipient?.totalAmount,
      recipient?.dueDate,
    ]
  )

  useEffect(() => {
    if (open && recipient) {
      const defaultTpl =
        WHATSAPP_TEMPLATES.find((t) => t.id === initialTemplateId) || WHATSAPP_TEMPLATES[0]
      setSelectedTemplateId(defaultTpl.id)
      setMessage(renderWhatsAppTemplate(defaultTpl.body, templateContext))
      setLogError(null)
    }
  }, [open, recipient?.id, initialTemplateId, templateContext])

  const handleSelectTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId)
    const tpl = WHATSAPP_TEMPLATES.find((t) => t.id === templateId)
    if (tpl) {
      setMessage(renderWhatsAppTemplate(tpl.body, templateContext))
      setLogError(null)
    }
  }

  const trimmedMessage = message.trim()
  const canLaunch = Boolean(recipient && phoneCheck.valid && trimmedMessage.length > 0 && !isSubmitting)

  const handleOpenWhatsApp = async () => {
    if (!recipient) return

    const urlResult = buildWhatsAppClickToChatUrl(recipient.phone, trimmedMessage)
    if (!urlResult.valid || !urlResult.url) {
      toast.error(urlResult.error || 'Cannot open WhatsApp: invalid phone number.')
      return
    }
    if (!trimmedMessage) {
      toast.error('Please enter a message before opening WhatsApp.')
      return
    }

    setLogError(null)

    // Open WhatsApp directly from the click gesture so browsers do not block the popup
    const popup = window.open(urlResult.url, '_blank', 'noopener,noreferrer')
    if (!popup) {
      toast.warning('Popup was blocked by your browser. Please allow popups for this site and try again.')
    }

    if (isMockMode()) {
      toast.success('WhatsApp Click-to-Chat opened (Mock Mode — communication log not persisted).')
      onOpenChange(false)
      return
    }

    setIsSubmitting(true)
    try {
      await followUpApi.create({
        studentId: recipient.id,
        channel: 'WHATSAPP',
        direction: 'OUTBOUND',
        content: formatWhatsAppInitiatedLogContent(trimmedMessage),
      })
      queryClient.invalidateQueries({ queryKey: followUpKeys.all })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('WhatsApp opened and logged as initiated.')
      onOpenChange(false)
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to save WhatsApp communication log.'
      setLogError(errMsg)
      toast.error(`WhatsApp opened, but communication log failed: ${errMsg}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <MessageCircle className="size-4" />
            </span>
            WhatsApp Click-to-Chat
          </DialogTitle>
          <DialogDescription>
            Prepare an editable message for <span className="font-medium text-foreground">{recipient?.name || 'Student'}</span> and open it in WhatsApp.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Phone Validation Banner */}
          {phoneCheck.valid && phoneCheck.e164 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>
                  WhatsApp recipient: <strong className="font-tabular">{phoneCheck.e164}</strong>
                </span>
              </div>
              <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                {phoneCheck.isNepal ? 'Nepal (+977)' : 'International E.164'}
              </Badge>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-xs text-destructive">
              <AlertTriangle className="size-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Valid WhatsApp phone number required</p>
                <p className="mt-0.5 text-destructive/90">
                  {phoneCheck.error || 'No valid phone number is saved for this contact.'}
                  {recipient?.phone ? ` (Saved: "${recipient.phone}")` : ''}
                </p>
              </div>
            </div>
          )}

          {/* Template Picker */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <FileText className="size-3.5" />
              Message Templates
            </label>
            <div className="flex flex-wrap gap-1.5">
              {WHATSAPP_TEMPLATES.map((tpl) => {
                const active = selectedTemplateId === tpl.id
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl.id)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-border bg-muted/40 text-foreground hover:bg-muted'
                    )}
                  >
                    {tpl.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Editable Message Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="wa-message-editor" className="text-xs font-medium text-muted-foreground">
                Message (editable before sending)
              </label>
              <span className="text-[11px] font-tabular text-muted-foreground">
                {message.length} chars
              </span>
            </div>
            <textarea
              id="wa-message-editor"
              rows={4}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value)
                setLogError(null)
              }}
              placeholder="Type your WhatsApp message..."
              disabled={isSubmitting}
              className="flex min-h-[96px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm shadow-soft transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>

          {/* Live Preview */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Message Preview</p>
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed whitespace-pre-wrap text-foreground">
              {trimmedMessage || <span className="italic text-muted-foreground">Your message preview will appear here...</span>}
            </div>
          </div>

          {logError && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              <strong>Log warning:</strong> {logError}
            </div>
          )}

          <p className="text-[11px] text-muted-foreground">
            Click-to-Chat opens WhatsApp directly and logs this message as <strong>initiated</strong> in Communication History. Actual delivery and read status are not tracked automatically.
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleOpenWhatsApp}
            disabled={!canLaunch}
            className="bg-emerald-600 text-white hover:bg-emerald-700 gap-1.5"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                Logging...
              </>
            ) : (
              <>
                <MessageCircle className="size-3.5" />
                Open WhatsApp
                <ExternalLink className="size-3" />
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
