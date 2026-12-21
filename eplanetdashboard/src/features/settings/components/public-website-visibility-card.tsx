import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Globe, EyeOff, ExternalLink, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuthStore } from '@/store/auth-store'
import { useAdminSiteConfig, useUpdateSiteConfig } from '@/hooks/use-public-site-config'
import { cn } from '@/lib/utils'

interface PublicWebsiteVisibilityCardProps {
  compact?: boolean
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return 'Not changed yet (default OFF)'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Recently updated'
  return d.toLocaleString()
}

export function PublicWebsiteVisibilityCard({ compact = false }: PublicWebsiteVisibilityCardProps) {
  const role = useAuthStore((s) => s.currentUser?.role)
  const isSuperAdmin = role === 'super_admin'
  const { data, isLoading, isError, refetch } = useAdminSiteConfig(isSuperAdmin)
  const updateMutation = useUpdateSiteConfig()
  const [confirmTarget, setConfirmTarget] = useState<boolean | null>(null)

  if (!isSuperAdmin) return null

  const enabled = Boolean(data?.landingPageEnabled)
  const busy = isLoading || updateMutation.isPending

  const handleToggleConfirm = () => {
    if (confirmTarget === null) return
    const nextVal = confirmTarget
    updateMutation.mutate(nextVal, {
      onSuccess: () => {
        toast.success(
          nextVal
            ? 'Public website is now LIVE at / (CRM Login button shown in top navbar).'
            : 'Public website is now HIDDEN (visitors on / redirect to CRM /login).'
        )
        setConfirmTarget(null)
      },
      onError: (err) => {
        toast.error(err instanceof Error ? err.message : 'Failed to update public website visibility.')
        setConfirmTarget(null)
      },
    })
  }

  return (
    <>
      <Card
        className={cn(
          'border transition-colors',
          enabled ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-border/70'
        )}
      >
        <CardHeader className={compact ? 'py-3.5 px-4' : undefined}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border',
                  enabled
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600'
                    : 'border-border bg-muted text-muted-foreground'
                )}
              >
                {enabled ? <Globe className="size-4" /> : <EyeOff className="size-4" />}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className={compact ? 'text-sm font-semibold' : 'text-base'}>
                    Public Landing Page Visibility
                  </CardTitle>
                  <Badge variant={enabled ? 'default' : 'secondary'} className={cn(enabled && 'bg-emerald-600 text-white')}>
                    {isLoading ? 'Checking...' : enabled ? 'LIVE (ON)' : 'HIDDEN (OFF)'}
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  {enabled
                    ? 'Visitors on / see the public DreamSky website with a CRM Login button. Staff routes remain protected.'
                    : 'Visitors on / are redirected directly to CRM /login. Existing CRM authentication and dashboards are unaffected.'}
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-center">
              {enabled && (
                <Button variant="outline" size="sm" asChild className="h-8 gap-1.5 text-xs">
                  <Link to="/">
                    Open Site <ExternalLink className="size-3.5" />
                  </Link>
                </Button>
              )}

              {isError ? (
                <Button variant="outline" size="sm" onClick={() => refetch()}>
                  Retry
                </Button>
              ) : (
                <div className="flex items-center gap-2 rounded-md border border-border/70 bg-background px-3 py-1.5">
                  <span className="text-xs font-medium text-muted-foreground">{enabled ? 'ON' : 'OFF'}</span>
                  <Switch
                    checked={enabled}
                    disabled={busy}
                    onCheckedChange={(checked) => setConfirmTarget(Boolean(checked))}
                    aria-label="Toggle public landing page visibility"
                  />
                </div>
              )}
            </div>
          </div>
        </CardHeader>

        {!compact && (
          <CardContent className="border-t border-border/60 pt-3 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-primary" />
              <span>Super Admin only — zero changes to student, lead, or payment records.</span>
            </div>
            <span>
              Last updated: {formatTimestamp(data?.updatedAt)}
              {data?.updatedBy?.name ? ` by ${data.updatedBy.name}` : ''}
            </span>
          </CardContent>
        )}
      </Card>

      <Dialog open={confirmTarget !== null} onOpenChange={(open) => !open && !updateMutation.isPending && setConfirmTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirmTarget ? 'Publish Public Landing Page?' : 'Hide Public Landing Page?'}
            </DialogTitle>
            <DialogDescription>
              {confirmTarget
                ? 'Visitors going to the main domain (/) will immediately see the public DreamSky website, with a Login button leading to the CRM. All internal CRM routes (/dashboard/*, /leads, /students, /fees) stay protected.'
                : 'Visitors going to the main domain (/) will immediately be redirected to the CRM /login screen. Existing CRM staff sessions remain uninterrupted.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmTarget(null)}
              disabled={updateMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleToggleConfirm}
              disabled={updateMutation.isPending}
              variant={confirmTarget ? 'default' : 'destructive'}
            >
              {updateMutation.isPending
                ? 'Saving...'
                : confirmTarget
                ? 'Turn ON Public Site'
                : 'Turn OFF (CRM Only)'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
