import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ExternalLink } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { isMockMode } from '@/lib/api-client'
import { studentApi } from '@/api/student-api'

interface DuplicateLeadWarningProps {
  phone?: string
  email?: string
  excludeId?: string
  onNavigateExisting?: () => void
}

export function DuplicateLeadWarning({
  phone = '',
  email = '',
  excludeId,
  onNavigateExisting,
}: DuplicateLeadWarningProps) {
  const navigate = useNavigate()
  const debouncedPhone = useDebouncedValue(phone.trim(), 350)
  const debouncedEmail = useDebouncedValue(email.trim(), 350)

  const normalizedDigits = debouncedPhone.replace(/\D/g, '')
  const hasQueryablePhone = normalizedDigits.length >= 6
  const hasQueryableEmail =
    debouncedEmail.includes('@') &&
    debouncedEmail.includes('.') &&
    !debouncedEmail.toLowerCase().endsWith('@no-email.internal')

  const shouldCheck = !isMockMode() && (hasQueryablePhone || hasQueryableEmail)

  const { data } = useQuery({
    queryKey: ['students', 'check-duplicate', { phone: hasQueryablePhone ? debouncedPhone : '', email: hasQueryableEmail ? debouncedEmail : '', excludeId }],
    queryFn: () =>
      studentApi.checkDuplicate({
        phone: hasQueryablePhone ? debouncedPhone : undefined,
        email: hasQueryableEmail ? debouncedEmail : undefined,
        excludeId,
      }),
    enabled: shouldCheck,
    staleTime: 10_000,
  })

  const matches = data?.matches ?? []
  if (!shouldCheck || matches.length === 0) return null

  return (
    <div
      role="alert"
      className="rounded-lg border border-amber-300 bg-amber-50/90 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="size-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="font-semibold">
              Possible Duplicate {matches.length > 1 ? `(${matches.length} matches)` : 'Detected'}
            </p>
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              A record with this {matches[0].matchedBy === 'both' ? 'phone & email' : matches[0].matchedBy} already exists:
            </p>
          </div>

          <div className="space-y-1.5">
            {matches.slice(0, 3).map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200/80 bg-white/80 px-2.5 py-1.5 dark:border-amber-900/60 dark:bg-background/50"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-foreground">{m.name}</span>
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                      {m.leadStage || m.currentStage}
                    </Badge>
                    {!m.isActive && (
                      <Badge variant="danger" className="text-[10px] px-1.5 py-0">
                        In Trash
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {[
                      m.phone,
                      m.email,
                      m.assignedCounselorName ? `Counselor: ${m.assignedCounselorName}` : 'Unassigned',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px] gap-1 shrink-0"
                  onClick={() => {
                    onNavigateExisting?.()
                    navigate(`/students/${m.id}`)
                  }}
                >
                  Open Profile
                  <ExternalLink className="size-3" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
