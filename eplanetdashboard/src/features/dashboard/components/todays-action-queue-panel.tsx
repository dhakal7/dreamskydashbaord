import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import {
  AlertCircle,
  CalendarCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ListChecks,
  MessageSquare,
  Phone,
  Plus,
  UserPlus,
} from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { dashboardApi, type ActionQueueItem, type ActionQueueResponse } from '@/api/dashboard-api'
import { appointmentApi } from '@/api/appointment-api'
import { isMockMode } from '@/lib/api-client'
import { FollowUpCreateDialog } from '@/features/followups/components/followup-create-dialog'
import { cn } from '@/lib/utils'

dayjs.extend(relativeTime)

type QueueFilter = 'ALL' | 'OVERDUE' | 'TODAY_FOLLOW_UP' | 'APPOINTMENT' | 'INACTIVE' | 'UNCONTACTED'

export function filterActionQueueItems(items: ActionQueueItem[], filter: QueueFilter): ActionQueueItem[] {
  return items.filter((item) => {
    if (filter === 'ALL') return true
    if (filter === 'OVERDUE') {
      return item.itemType === 'OVERDUE_FOLLOW_UP' || item.itemType === 'MISSED_APPOINTMENT'
    }
    if (filter === 'TODAY_FOLLOW_UP') return item.itemType === 'TODAY_FOLLOW_UP'
    if (filter === 'APPOINTMENT') return item.itemType === 'TODAY_APPOINTMENT'
    if (filter === 'INACTIVE') return item.itemType === 'INACTIVE_ASSIGNED_LEAD'
    if (filter === 'UNCONTACTED') return item.itemType === 'UNCONTACTED_LEAD'
    return true
  })
}

function buildWhatsAppUrl(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10 && digits.startsWith('9')) {
    return `https://wa.me/977${digits}`
  }
  return `https://wa.me/${digits}`
}

function getItemBadge(item: ActionQueueItem) {
  switch (item.itemType) {
    case 'OVERDUE_FOLLOW_UP':
      return <Badge variant="danger" className="text-[10px] px-1.5 py-0">Overdue Follow-up</Badge>
    case 'MISSED_APPOINTMENT':
      return <Badge variant="danger" className="text-[10px] px-1.5 py-0">Missed Appt</Badge>
    case 'TODAY_APPOINTMENT':
      return <Badge variant="info" className="text-[10px] px-1.5 py-0">Today's Appt</Badge>
    case 'TODAY_FOLLOW_UP':
      return <Badge variant="warning" className="text-[10px] px-1.5 py-0">Due Today</Badge>
    case 'INACTIVE_ASSIGNED_LEAD':
      return <Badge variant="warning" className="text-[10px] px-1.5 py-0">Inactive &gt;48h</Badge>
    case 'UNCONTACTED_LEAD':
    default:
      return <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Uncontacted Lead</Badge>
  }
}

export function TodaysActionQueuePanel({ counselorId }: { counselorId?: string } = {}) {
  const queryClient = useQueryClient()
  const isMock = isMockMode()
  const [filter, setFilter] = useState<QueueFilter>('ALL')
  const [showAll, setShowAll] = useState(false)
  const [followUpStudentId, setFollowUpStudentId] = useState<string | null>(null)

  const { data, isLoading, isError } = useQuery<ActionQueueResponse>({
    queryKey: ['dashboard', 'action-queue', counselorId || 'self'],
    queryFn: () => dashboardApi.getActionQueue(counselorId),
    enabled: !isMock,
    refetchInterval: 45_000,
  })

  const completeAppointmentMutation = useMutation({
    mutationFn: (appointmentId: string) => appointmentApi.changeStatus(appointmentId, 'COMPLETED'),
    onSuccess: () => {
      toast.success('Appointment marked as completed')
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['appointments'] })
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to update appointment'),
  })

  const filteredItems = useMemo(() => {
    return filterActionQueueItems(data?.items ?? [], filter)
  }, [data?.items, filter])

  if (isMock) return null

  const counts = data?.counts
  const overdueBadgeCount = counts?.overdueTotal ?? ((counts?.overdueFollowUps ?? 0) + (counts?.missedAppointments ?? 0))
  const inactiveCount = counts?.inactiveLeads ?? 0
  const visibleItems = showAll ? filteredItems : filteredItems.slice(0, 12)

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ListChecks className="size-4 text-primary" />
                My Today&apos;s Action Queue
                {counts && counts.total > 0 && (
                  <Badge variant={overdueBadgeCount > 0 ? 'danger' : 'default'} className="text-[10px]">
                    {counts.total} pending
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>
                Prioritized checklist of overdue follow-ups, today&apos;s calls &amp; appointments, inactive leads, and uncontacted leads
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['ALL', `All (${counts?.total ?? 0})`],
                  ['OVERDUE', `Overdue (${overdueBadgeCount})`],
                  ['TODAY_FOLLOW_UP', `Follow-ups (${counts?.todaysFollowUps ?? 0})`],
                  ['APPOINTMENT', `Appointments (${counts?.todaysAppointments ?? 0})`],
                  ['INACTIVE', `Inactive >48h (${inactiveCount})`],
                  ['UNCONTACTED', `New Leads (${counts?.uncontactedLeads ?? 0})`],
                ] as Array<[QueueFilter, string]>
              ).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={filter === key ? 'default' : 'outline'}
                  className="h-7 px-2.5 text-[11px]"
                  onClick={() => {
                    setFilter(key)
                    setShowAll(false)
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/40" />
              ))}
            </div>
          ) : isError ? (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
              <AlertCircle className="size-4 shrink-0" />
              <span>Unable to load today&apos;s action queue.</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 className="size-8 text-emerald-500 mb-1.5" />
              <p className="text-xs font-semibold text-foreground">You&apos;re all caught up!</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                No pending items in this queue for today.
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-border rounded-lg border border-border">
                {visibleItems.map((item) => {
                const waUrl = item.phone ? buildWhatsAppUrl(item.phone) : ''
                return (
                  <div
                    key={item.id}
                    className={cn(
                      'flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between transition-colors hover:bg-muted/20',
                      item.urgency === 'high' && 'bg-rose-50/35 dark:bg-rose-950/10'
                    )}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={cn(
                          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full',
                          item.urgency === 'high'
                            ? 'bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400'
                            : item.urgency === 'medium'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400'
                              : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400'
                        )}
                      >
                        {item.itemType.includes('APPOINTMENT') ? (
                          <CalendarCheck className="size-3.5" />
                        ) : item.itemType === 'UNCONTACTED_LEAD' ? (
                          <UserPlus className="size-3.5" />
                        ) : (
                          <CalendarClock className="size-3.5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            to={`/students/${item.studentId}`}
                            className="text-xs font-semibold text-foreground hover:underline truncate"
                          >
                            {item.studentName}
                          </Link>
                          {getItemBadge(item)}
                          <span className="text-[10px] text-muted-foreground font-tabular flex items-center gap-1">
                            <Clock className="size-2.5" />
                            {dayjs(item.dueAt).format('MMM D, h:mm A')}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {item.reason}
                          {item.phone ? ` · ${item.phone}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {item.phone && (
                        <Button variant="outline" size="sm" className="h-7 px-2 text-[11px] gap-1" asChild>
                          <a href={`tel:${item.phone}`}>
                            <Phone className="size-3" />
                            Call
                          </a>
                        </Button>
                      )}
                      {waUrl && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-[11px] gap-1 border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400"
                          asChild
                        >
                          <a href={waUrl} target="_blank" rel="noopener noreferrer">
                            <MessageSquare className="size-3" />
                            WhatsApp
                          </a>
                        </Button>
                      )}
                      {item.appointmentId && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px] gap-1"
                          disabled={completeAppointmentMutation.isPending}
                          onClick={() => completeAppointmentMutation.mutate(item.appointmentId!)}
                        >
                          <Check className="size-3" />
                          Done
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        className="h-7 px-2.5 text-[11px] gap-1"
                        onClick={() => setFollowUpStudentId(item.studentId)}
                      >
                        <Plus className="size-3" />
                        Log Follow-up
                      </Button>
                    </div>
                  </div>
                )
              })}
              </div>
              {filteredItems.length > 12 && (
                <div className="mt-2.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Showing {visibleItems.length} of {filteredItems.length} pending items
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2.5 text-xs text-primary"
                    onClick={() => setShowAll((prev) => !prev)}
                  >
                    {showAll ? 'Show fewer' : `Show all (${filteredItems.length})`}
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <FollowUpCreateDialog
        open={Boolean(followUpStudentId)}
        initialStudentId={followUpStudentId || undefined}
        onOpenChange={(open) => {
          if (!open) {
            setFollowUpStudentId(null)
            queryClient.invalidateQueries({ queryKey: ['dashboard', 'action-queue'] })
            queryClient.invalidateQueries({ queryKey: ['dashboard'] })
          }
        }}
      />
    </>
  )
}
