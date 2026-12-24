import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { MessageCircle, Send, RefreshCw, Smartphone, Clock, CheckCheck, AlertTriangle, Loader2 } from 'lucide-react'
import dayjs from 'dayjs'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { isMockMode } from '@/lib/api-client'
import {
  metaIntegrationApi,
  type WhatsAppThreadMessage,
} from '@/api/meta-integration-api'

export function formatMessageSourceLabel(msg: Pick<WhatsAppThreadMessage, 'direction' | 'isEcho'>): string {
  if (msg.direction === 'INBOUND') return 'Student'
  if (msg.isEcho) return 'Business App'
  return 'CRM Cloud API'
}

export function canSendFreeFormReply(serviceWindowOpen: boolean, text: string): boolean {
  return serviceWindowOpen && text.trim().length > 0
}

export function canSendTemplateReply(templateName: string): boolean {
  return templateName.trim().length > 0
}

interface WhatsAppThreadCardProps {
  studentId: string
  studentName: string
  studentPhone?: string | null
}

export function WhatsAppThreadCard({ studentId, studentName, studentPhone }: WhatsAppThreadCardProps) {
  const queryClient = useQueryClient()
  const mockMode = isMockMode()

  const [replyMode, setReplyMode] = useState<'text' | 'template'>('text')
  const [textBody, setTextBody] = useState('')
  const [templateName, setTemplateName] = useState('followup_reminder')
  const [languageCode, setLanguageCode] = useState('en')

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['meta-integrations', 'whatsapp-thread', studentId],
    queryFn: () => metaIntegrationApi.getWhatsAppThread(studentId),
    enabled: !mockMode && Boolean(studentId),
    refetchOnWindowFocus: false,
  })

  const sendMutation = useMutation({
    mutationFn: () => {
      if (replyMode === 'template') {
        return metaIntegrationApi.sendWhatsAppReply(studentId, {
          type: 'template',
          templateName: templateName.trim(),
          languageCode: languageCode.trim() || 'en',
        })
      }
      return metaIntegrationApi.sendWhatsAppReply(studentId, {
        type: 'text',
        text: textBody.trim(),
      })
    },
    onSuccess: () => {
      setTextBody('')
      queryClient.invalidateQueries({ queryKey: ['meta-integrations', 'whatsapp-thread', studentId] })
      toast.success(replyMode === 'template' ? 'Template message sent.' : 'WhatsApp reply sent.')
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to send WhatsApp message.')
    },
  })

  const serviceWindowOpen = Boolean(data?.serviceWindowOpen)
  const messages = data?.messages ?? []
  const effectiveMode = serviceWindowOpen ? replyMode : 'template'

  const canSubmit =
    !mockMode &&
    !sendMutation.isPending &&
    (effectiveMode === 'template'
      ? canSendTemplateReply(templateName)
      : canSendFreeFormReply(serviceWindowOpen, textBody))

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageCircle className="size-4 text-emerald-600" />
            WhatsApp Coexistence Thread — {studentName}
          </CardTitle>
          <CardDescription>
            Shows inbound messages, CRM Cloud API replies, and synced mobile WhatsApp Business App replies ({studentPhone || 'no phone'}).
          </CardDescription>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!mockMode && (
            <Badge
              variant="outline"
              className={
                serviceWindowOpen
                  ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-400'
              }
            >
              <Clock className="mr-1 size-3" />
              {serviceWindowOpen ? '24h Window Open' : '24h Window Closed — Template Only'}
            </Badge>
          )}
          {!mockMode && (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => refetch()}>
              <RefreshCw className="size-3.5" /> Refresh
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Message Thread */}
        <div className="max-h-96 min-h-[160px] overflow-y-auto space-y-2.5 rounded-lg border border-border bg-muted/20 p-3">
          {mockMode ? (
            <p className="py-10 text-center text-xs text-muted-foreground">
              Live WhatsApp Coexistence messages appear when connected to the backend.
            </p>
          ) : isLoading ? (
            <p className="py-10 text-center text-xs text-muted-foreground">Loading WhatsApp thread...</p>
          ) : isError ? (
            <p className="py-10 text-center text-xs text-rose-600">
              Unable to load WhatsApp messages. Please try refreshing.
            </p>
          ) : messages.length === 0 ? (
            <p className="py-10 text-center text-xs text-muted-foreground">
              No WhatsApp Cloud API messages or Business App echoes synced for this student yet.
            </p>
          ) : (
            messages.map((msg) => {
              const isOutbound = msg.direction === 'OUTBOUND'
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-lg px-3 py-2 text-xs shadow-xs ${
                      isOutbound
                        ? msg.isEcho
                          ? 'bg-emerald-600/15 border border-emerald-500/30 text-foreground'
                          : 'bg-primary text-primary-foreground'
                        : 'bg-card border border-border text-foreground'
                    }`}
                  >
                    <div className="mb-1 flex items-center gap-1.5 text-[10px] opacity-80">
                      {msg.isEcho && <Smartphone className="size-3" />}
                      <span className="font-semibold">{formatMessageSourceLabel(msg)}</span>
                      <span>·</span>
                      <span>{dayjs(msg.timestamp).format('MMM D, HH:mm')}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words">{msg.body || `[${msg.messageType}]`}</p>
                    {isOutbound && (
                      <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-80">
                        {msg.deliveryStatus === 'FAILED' ? (
                          <span className="flex items-center gap-0.5 text-rose-500 font-medium">
                            <AlertTriangle className="size-3" /> FAILED {msg.errorCode || ''}
                          </span>
                        ) : (
                          <span className="flex items-center gap-0.5">
                            <CheckCheck className="size-3" /> {msg.deliveryStatus}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Reply Composer */}
        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={effectiveMode === 'text' ? 'default' : 'outline'}
              className="h-7 text-xs"
              disabled={!serviceWindowOpen}
              onClick={() => setReplyMode('text')}
            >
              Free-form Reply
            </Button>
            <Button
              type="button"
              size="sm"
              variant={effectiveMode === 'template' ? 'default' : 'outline'}
              className="h-7 text-xs"
              onClick={() => setReplyMode('template')}
            >
              Approved Template
            </Button>
          </div>

          {effectiveMode === 'text' ? (
            <div className="flex gap-2">
              <textarea
                rows={2}
                value={textBody}
                onChange={(e) => setTextBody(e.target.value)}
                placeholder="Type a WhatsApp reply..."
                disabled={!serviceWindowOpen || sendMutation.isPending}
                className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <Button
                type="button"
                className="h-auto gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={!canSubmit}
                onClick={() => sendMutation.mutate()}
              >
                {sendMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                Send
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Input
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Approved template name"
                className="h-8 text-xs font-mono"
              />
              <Input
                value={languageCode}
                onChange={(e) => setLanguageCode(e.target.value)}
                placeholder="Language code (e.g. en)"
                className="h-8 text-xs font-mono"
              />
              <Button
                type="button"
                className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                disabled={!canSubmit}
                onClick={() => {
                  setReplyMode('template')
                  sendMutation.mutate()
                }}
              >
                {sendMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                Send Template
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
