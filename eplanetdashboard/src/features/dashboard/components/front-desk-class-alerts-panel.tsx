import { useState } from 'react'
import { Link } from 'react-router-dom'
import dayjs from 'dayjs'
import { AlertTriangle, CalendarPlus, Clock, Phone, RefreshCw, UserMinus, ExternalLink } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useFrontDeskClassAlerts, useUnenrollStudent, useExtendEnrollment } from '@/hooks/use-classes'
import { isMockMode } from '@/lib/api-client'
import type { ApiDue45DayEnrollment } from '@/api/class-api'

export function FrontDeskClassAlertsPanel() {
  const isMock = isMockMode()
  const { data, isLoading, isError, refetch, isFetching } = useFrontDeskClassAlerts({ enabled: !isMock })
  const unenrollMutation = useUnenrollStudent()
  const extendMutation = useExtendEnrollment()

  const [extendTarget, setExtendTarget] = useState<ApiDue45DayEnrollment | null>(null)
  const [customDate, setCustomDate] = useState('')

  if (isMock) return null

  const due45 = data?.due45DayEnrollments ?? []
  const absAlerts = data?.consecutiveAbsenceAlerts ?? []
  const totalAlerts = due45.length + absAlerts.length

  const handleRemove = (item: ApiDue45DayEnrollment) => {
    if (!window.confirm(`Remove "${item.studentName}" from "${item.className}"? Their attendance history remains stored.`)) {
      return
    }
    unenrollMutation.mutate({ classId: item.classId, studentId: item.studentId })
  }

  const handleQuickExtend = (enrollmentId: string, extendDays: number) => {
    extendMutation.mutate(
      { enrollmentId, body: { extendDays } },
      {
        onSuccess: () => {
          setExtendTarget(null)
          setCustomDate('')
        },
      }
    )
  }

  const handleCustomExtend = () => {
    if (!extendTarget || !customDate) return
    extendMutation.mutate(
      { enrollmentId: extendTarget.enrollmentId, body: { extendedUntil: customDate } },
      {
        onSuccess: () => {
          setExtendTarget(null)
          setCustomDate('')
        },
      }
    )
  }

  return (
    <>
      <Card className={totalAlerts > 0 ? 'border-l-4 border-l-amber-500 shadow-sm' : 'shadow-sm'}>
        <CardHeader className="border-b border-border/60 pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base font-bold">
                <AlertTriangle className={totalAlerts > 0 ? 'size-4 text-amber-500' : 'size-4 text-muted-foreground'} />
                Front Desk Class Alerts & 45-Day Reminders
                {totalAlerts > 0 && (
                  <Badge className="bg-amber-500/15 text-amber-700 border-amber-300 text-[10px]">
                    {totalAlerts} action{totalAlerts === 1 ? '' : 's'}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="text-xs">
                IELTS/PTE 45-day course completions (Remove or Extend) and students with 4+ consecutive absent sessions.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              <RefreshCw className={`size-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              Refresh Alerts
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-5">
          {isLoading ? (
            <p className="py-4 text-center text-xs text-muted-foreground">Checking class reminders & absences...</p>
          ) : isError ? (
            <p className="py-4 text-center text-xs text-destructive">Unable to load class alerts from server.</p>
          ) : totalAlerts === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              All clear — no pending 45-day IELTS/PTE completions or 4+ consecutive absence alerts right now.
            </p>
          ) : null}

          {due45.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Clock className="size-3.5 text-amber-600" />
                IELTS/PTE 45-Day Class Completed ({due45.length})
              </div>
              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                {due45.map((item) => (
                  <div
                    key={item.enrollmentId}
                    className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50/40 dark:bg-amber-950/15 dark:border-amber-900/60 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            to={`/students/${item.studentId}`}
                            className="text-sm font-semibold text-foreground hover:text-primary hover:underline truncate"
                          >
                            {item.studentName}
                          </Link>
                          <Badge variant="outline" className="text-[10px] py-0 border-amber-300 text-amber-700 bg-amber-100/60">
                            {item.daysElapsed} days
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          <Link to={`/classes/${item.classId}`} className="hover:underline font-medium text-foreground/80">
                            {item.className}
                          </Link>
                          {' · '}Enrolled {dayjs(item.enrolledAt).format('MMM D, YYYY')}
                        </p>
                        {item.studentPhone && (
                          <a
                            href={`tel:${item.studentPhone}`}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                          >
                            <Phone className="size-3" />
                            {item.studentPhone}
                          </a>
                        )}
                      </div>
                      <Badge variant="secondary" className="text-[10px] shrink-0">
                        Due {dayjs(item.effectiveEndDate).format('MMM D')}
                      </Badge>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                        disabled={extendMutation.isPending}
                        onClick={() => {
                          setExtendTarget(item)
                          setCustomDate(dayjs().add(30, 'day').format('YYYY-MM-DD'))
                        }}
                      >
                        <CalendarPlus className="size-3.5" />
                        Extend
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1 border-rose-300 text-rose-700 hover:bg-rose-50"
                        disabled={unenrollMutation.isPending}
                        onClick={() => handleRemove(item)}
                      >
                        <UserMinus className="size-3.5" />
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {absAlerts.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <AlertTriangle className="size-3.5 text-rose-600" />
                4+ Consecutive Absent Sessions — Please Follow Up ({absAlerts.length})
              </div>
              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                {absAlerts.map((item) => (
                  <div
                    key={item.enrollmentId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50/40 dark:bg-rose-950/15 dark:border-rose-900/60 p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          to={`/students/${item.studentId}`}
                          className="text-sm font-semibold text-foreground hover:text-primary hover:underline truncate"
                        >
                          {item.studentName}
                        </Link>
                        <Badge className="bg-rose-600 text-white text-[10px] py-0">
                          {item.consecutiveAbsentCount} absent in a row
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {item.className}
                        {item.studentPhone && (
                          <>
                            {' · '}
                            <a href={`tel:${item.studentPhone}`} className="text-primary font-medium hover:underline">
                              {item.studentPhone}
                            </a>
                          </>
                        )}
                      </p>
                    </div>
                    <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1 shrink-0">
                      <Link to={`/classes/${item.classId}`}>
                        View <ExternalLink className="size-3" />
                      </Link>
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!extendTarget} onOpenChange={(open) => !open && setExtendTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Extend Class Duration</DialogTitle>
            <DialogDescription>
              {extendTarget
                ? `Extend "${extendTarget.studentName}" in ${extendTarget.className} (currently due ${dayjs(extendTarget.effectiveEndDate).format('MMM D, YYYY')}).`
                : 'Select an extension duration.'}
            </DialogDescription>
          </DialogHeader>

          {extendTarget && (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Quick Extend</p>
                <div className="grid grid-cols-3 gap-2">
                  {[15, 30, 45].map((days) => (
                    <Button
                      key={days}
                      type="button"
                      variant="outline"
                      className="text-xs font-semibold"
                      disabled={extendMutation.isPending}
                      onClick={() => handleQuickExtend(extendTarget.enrollmentId, days)}
                    >
                      +{days} Days
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-medium text-muted-foreground">Or choose a custom end date</p>
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    value={customDate}
                    min={dayjs().add(1, 'day').format('YYYY-MM-DD')}
                    onChange={(e) => setCustomDate(e.target.value)}
                  />
                  <Button
                    type="button"
                    disabled={!customDate || extendMutation.isPending}
                    onClick={handleCustomExtend}
                  >
                    Save Date
                  </Button>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setExtendTarget(null)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
