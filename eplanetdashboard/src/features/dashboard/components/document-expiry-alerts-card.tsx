import { Link } from 'react-router-dom'
import dayjs from 'dayjs'
import { AlertTriangle, CalendarClock, ChevronRight, FileWarning } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useDocumentExpiryAlerts } from '@/hooks/use-documents'
import { isMockMode } from '@/lib/api-client'

export function DocumentExpiryAlertsCard() {
  const { data, isLoading } = useDocumentExpiryAlerts()

  if (isMockMode() || isLoading || !data || data.counts.total === 0) {
    return null
  }

  const combined = [...data.expired, ...data.expiringSoon].slice(0, 6)

  return (
    <Card className="p-4 border-amber-300/70 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/15">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
            <FileWarning className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Expiring &amp; Expired Compliance Documents
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Passport (6-month rule), NOC &amp; English test scorecards requiring attention
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {data.counts.expired > 0 && (
            <Badge variant="danger" className="text-[10px]">
              {data.counts.expired} Expired
            </Badge>
          )}
          {data.counts.expiringSoon > 0 && (
            <Badge variant="warning" className="text-[10px]">
              {data.counts.expiringSoon} Expiring Soon
            </Badge>
          )}
        </div>
      </div>

      <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-card/90">
        {combined.map((item) => {
          const isExpired = item.severity === 'EXPIRED'
          const ago = Math.abs(item.daysRemaining)
          return (
            <Link
              key={item.documentId}
              to={`/students/${item.studentId}?tab=documents`}
              className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs hover:bg-accent/50 transition"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {isExpired ? (
                  <AlertTriangle className="size-4 shrink-0 text-rose-600" />
                ) : (
                  <CalendarClock className="size-4 shrink-0 text-amber-600" />
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">
                    {item.studentName} · <span className="font-medium">{item.label}</span>
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {item.type.replace(/_/g, ' ')}
                    {item.documentNumber ? ` (#${item.documentNumber})` : ''}
                    {' · '}
                    Expiry: {dayjs(item.expiryDate).format('MMM D, YYYY')}
                    {item.counselorName ? ` · ${item.counselorName}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge variant={isExpired ? 'danger' : 'warning'} className="text-[10px]">
                  {isExpired
                    ? ago === 0
                      ? 'Expires today'
                      : `Expired ${ago}d ago`
                    : `${item.daysRemaining}d left`}
                </Badge>
                <ChevronRight className="size-3.5 text-muted-foreground" />
              </div>
            </Link>
          )
        })}
      </div>
    </Card>
  )
}
