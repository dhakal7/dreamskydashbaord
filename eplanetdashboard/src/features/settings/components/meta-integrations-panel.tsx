import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Copy,
  Check,
  RefreshCw,
  KeyRound,
  ShieldCheck,
  AlertTriangle,
  RotateCcw,
  Globe,
  MessageCircle,
  Loader2,
} from 'lucide-react'
import dayjs from 'dayjs'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuthStore } from '@/store/auth-store'
import { isMockMode } from '@/lib/api-client'
import { userApi } from '@/api/user-api'
import {
  ACTIVE_META_PLATFORMS,
  META_WEBHOOK_URL,
  metaIntegrationApi,
  type ActiveMetaPlatform,
  type MetaIntegrationConfigItem,
  type MetaWebhookEventItem,
} from '@/api/meta-integration-api'

const PLATFORM_META: Record<
  ActiveMetaPlatform,
  { title: string; subtitle: string; badge: string }
> = {
  FACEBOOK_LEADS: {
    title: 'Facebook Lead Ads',
    subtitle: 'Instant Form inquiries routed to Front Desk queue',
    badge: 'FB',
  },
  INSTAGRAM_LEADS: {
    title: 'Instagram Lead Ads',
    subtitle: 'IG ad lead forms tagged with source: instagram',
    badge: 'IG',
  },
  WHATSAPP_CLOUD: {
    title: 'WhatsApp Cloud API',
    subtitle: 'Coexistence: current Business App number + Cloud API & document staging',
    badge: 'WA',
  },
}

export function buildPlatformIdentifiersPayload(
  platform: ActiveMetaPlatform,
  form: {
    pageId?: string
    igAccountId?: string
    wabaId?: string
    phoneNumberId?: string
    coexistenceEnabled?: boolean
    embeddedSignupAppId?: string
  },
  existingSettings?: Record<string, any> | null
) {
  if (platform === 'WHATSAPP_CLOUD') {
    return {
      wabaId: form.wabaId?.trim() || null,
      phoneNumberId: form.phoneNumberId?.trim() || null,
      settings: {
        ...(existingSettings || {}),
        coexistenceEnabled: Boolean(form.coexistenceEnabled),
        embeddedSignupAppId: form.embeddedSignupAppId?.trim() || null,
      },
    }
  }
  if (platform === 'INSTAGRAM_LEADS') {
    return { igAccountId: form.igAccountId?.trim() || null }
  }
  return { pageId: form.pageId?.trim() || null }
}

export function canAccessMetaSettings(role?: string | null): boolean {
  return String(role || '').toLowerCase() === 'super_admin'
}

export function maskTokenFingerprint(fingerprint?: string | null, hasToken?: boolean): string {
  if (fingerprint && fingerprint.trim()) {
    return fingerprint.trim()
  }
  return hasToken ? '•••••••• (encrypted)' : 'Not configured'
}

export function canRetryWebhookEvent(event: Pick<MetaWebhookEventItem, 'status' | 'attemptCount' | 'maxAttempts'>): boolean {
  if (event.status !== 'FAILED' && event.status !== 'RETRY_PENDING') return false
  return true
}

function getStatusBadgeClass(status: MetaWebhookEventItem['status']): string {
  switch (status) {
    case 'PROCESSED':
      return 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-400'
    case 'FAILED':
      return 'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-400'
    case 'RETRY_PENDING':
      return 'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-400'
    case 'PROCESSING':
      return 'bg-blue-500/15 text-blue-700 border-blue-500/30 dark:text-blue-400'
    default:
      return 'bg-muted text-muted-foreground border-border'
  }
}

const MOCK_CONFIGS: MetaIntegrationConfigItem[] = [
  {
    id: null,
    platform: 'FACEBOOK_LEADS',
    configured: false,
    isEnabled: false,
    defaultBranchId: null,
    pageId: null,
    igAccountId: null,
    wabaId: null,
    phoneNumberId: null,
    businessAccountId: null,
    hasAccessToken: false,
    tokenFingerprint: null,
    tokenKeyVersion: 0,
    tokenRotatedAt: null,
    updatedAt: null,
    readiness: { isReady: false, missingRequirements: ['accessToken', 'defaultBranchId'] },
  },
  {
    id: null,
    platform: 'INSTAGRAM_LEADS',
    configured: false,
    isEnabled: false,
    defaultBranchId: null,
    pageId: null,
    igAccountId: null,
    wabaId: null,
    phoneNumberId: null,
    businessAccountId: null,
    hasAccessToken: false,
    tokenFingerprint: null,
    tokenKeyVersion: 0,
    tokenRotatedAt: null,
    updatedAt: null,
    readiness: { isReady: false, missingRequirements: ['accessToken', 'defaultBranchId'] },
  },
  {
    id: null,
    platform: 'WHATSAPP_CLOUD',
    configured: false,
    isEnabled: false,
    defaultBranchId: null,
    pageId: null,
    igAccountId: null,
    wabaId: null,
    phoneNumberId: null,
    businessAccountId: null,
    hasAccessToken: false,
    tokenFingerprint: null,
    tokenKeyVersion: 0,
    tokenRotatedAt: null,
    updatedAt: null,
    readiness: { isReady: false, missingRequirements: ['accessToken', 'phoneNumberId', 'defaultBranchId'] },
  },
]

export function MetaIntegrationsPanel() {
  const role = useAuthStore((s) => s.currentUser.role)
  const queryClient = useQueryClient()
  const mockMode = isMockMode()

  const [copiedUrl, setCopiedUrl] = useState(false)
  const [rotatingPlatform, setRotatingPlatform] = useState<ActiveMetaPlatform | null>(null)
  const [newToken, setNewToken] = useState('')
  const [editingIdsPlatform, setEditingIdsPlatform] = useState<ActiveMetaPlatform | null>(null)
  const [idForm, setIdForm] = useState({
    pageId: '',
    igAccountId: '',
    wabaId: '',
    phoneNumberId: '',
    coexistenceEnabled: true,
    embeddedSignupAppId: '',
  })

  const isAllowed = canAccessMetaSettings(role)

  const { data: configsData, isLoading: configsLoading, refetch: refetchConfigs } = useQuery({
    queryKey: ['meta-integrations', 'configs'],
    queryFn: () => metaIntegrationApi.listConfigs(),
    enabled: isAllowed && !mockMode,
    refetchOnWindowFocus: false,
  })

  const { data: eventsData, isLoading: eventsLoading, refetch: refetchEvents } = useQuery({
    queryKey: ['meta-integrations', 'events'],
    queryFn: () => metaIntegrationApi.listEvents({ limit: 25 }),
    enabled: isAllowed && !mockMode,
    refetchOnWindowFocus: false,
  })

  const { data: branches = [] } = useQuery({
    queryKey: ['users', 'branches'],
    queryFn: () => userApi.getBranches(),
    enabled: isAllowed && !mockMode,
    staleTime: 5 * 60 * 1000,
  })

  const updateConfigMutation = useMutation({
    mutationFn: ({
      platform,
      payload,
    }: {
      platform: ActiveMetaPlatform
      payload: {
        isEnabled?: boolean
        defaultBranchId?: string | null
        pageId?: string | null
        igAccountId?: string | null
        wabaId?: string | null
        phoneNumberId?: string | null
        settings?: Record<string, any> | null
      }
    }) => metaIntegrationApi.upsertConfig(platform, payload),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['meta-integrations', 'configs'] })
      if (editingIdsPlatform === vars.platform) setEditingIdsPlatform(null)
      toast.success(`${PLATFORM_META[vars.platform].title} updated.`)
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to update Meta integration configuration.')
    },
  })

  const rotateTokenMutation = useMutation({
    mutationFn: ({ platform, accessToken }: { platform: ActiveMetaPlatform; accessToken: string }) =>
      metaIntegrationApi.rotateCredentials(platform, { accessToken }),
    onSuccess: (_data, vars) => {
      setNewToken('')
      setRotatingPlatform(null)
      queryClient.invalidateQueries({ queryKey: ['meta-integrations', 'configs'] })
      toast.success(`Access token rotated for ${PLATFORM_META[vars.platform].title}.`)
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to rotate access token.')
    },
  })

  const retryEventMutation = useMutation({
    mutationFn: (evt: MetaWebhookEventItem) =>
      metaIntegrationApi.retryEvent(evt.id, {
        extendMaxAttempts: evt.attemptCount >= evt.maxAttempts,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta-integrations', 'events'] })
      toast.success('Webhook event queued for retry.')
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to queue webhook retry.')
    },
  })

  // Strict UI gate (backend enforces SUPER_ADMIN-only as well)
  if (!isAllowed) {
    return null
  }

  const rawConfigs = mockMode ? MOCK_CONFIGS : (configsData?.configs ?? [])
  const configByPlatform = new Map<ActiveMetaPlatform, MetaIntegrationConfigItem>()
  for (const cfg of rawConfigs) {
    if (ACTIVE_META_PLATFORMS.includes(cfg.platform as ActiveMetaPlatform)) {
      configByPlatform.set(cfg.platform as ActiveMetaPlatform, cfg)
    }
  }

  const events = mockMode ? [] : (eventsData?.events ?? [])
  const activeBranches = (Array.isArray(branches) ? branches : []).filter((b) => b.isActive !== false)

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(META_WEBHOOK_URL)
      setCopiedUrl(true)
      toast.success('Webhook URL copied to clipboard.')
      setTimeout(() => setCopiedUrl(false), 2000)
    } catch {
      toast.error('Unable to copy automatically — please copy manually.')
    }
  }

  const handleRotateSubmit = (platform: ActiveMetaPlatform) => {
    const trimmed = newToken.trim()
    if (!trimmed) {
      toast.error('Enter a new access token before rotating.')
      return
    }
    if (mockMode) {
      toast.success('Token rotation disabled in Mock Mode.')
      setNewToken('')
      setRotatingPlatform(null)
      return
    }
    rotateTokenMutation.mutate({ platform, accessToken: trimmed })
  }

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Globe className="size-4 text-primary" />
              Meta Integrations (Super Admin)
            </CardTitle>
            <CardDescription>
              Configure Facebook Lead Ads, Instagram Lead Ads, and WhatsApp Coexistence (current Business App
              number + Cloud API). Credentials are AES-256-GCM encrypted and never displayed in plaintext.
              Instagram DMs remain deferred (Phase 3B).
            </CardDescription>
          </div>
          {!mockMode && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 shrink-0"
              onClick={() => {
                refetchConfigs()
                refetchEvents()
              }}
            >
              <RefreshCw className="size-3.5" /> Refresh
            </Button>
          )}
        </div>

        {/* Copyable Webhook Callback URL */}
        <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Meta Webhook Callback URL
            </p>
            <code className="block truncate text-xs font-mono text-foreground">
              {META_WEBHOOK_URL}
            </code>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 shrink-0"
            onClick={handleCopyWebhook}
          >
            {copiedUrl ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
            {copiedUrl ? 'Copied' : 'Copy URL'}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* 3 Active Platform Cards (NO Instagram DM card yet) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {ACTIVE_META_PLATFORMS.map((platform) => {
            const info = PLATFORM_META[platform]
            const cfg = configByPlatform.get(platform) || MOCK_CONFIGS.find((c) => c.platform === platform)!
            const isReady = Boolean(cfg.readiness?.isReady)
            const isRotatingThis = rotatingPlatform === platform

            return (
              <div
                key={platform}
                className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-card p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-xs font-bold text-primary">
                        {platform === 'WHATSAPP_CLOUD' ? <MessageCircle className="size-4 text-emerald-600" /> : info.badge}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{info.title}</p>
                        <p className="text-[11px] text-muted-foreground leading-snug">{info.subtitle}</p>
                      </div>
                    </div>
                  </div>

                  {/* Readiness & Enabled Badges */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className={
                        isReady
                          ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-400'
                      }
                    >
                      {isReady ? (
                        <><ShieldCheck className="mr-1 size-3" /> Ready</>
                      ) : (
                        <><AlertTriangle className="mr-1 size-3" /> Needs Setup</>
                      )}
                    </Badge>
                    <Badge variant={cfg.isEnabled ? 'default' : 'secondary'}>
                      {cfg.isEnabled ? 'ON' : 'OFF'}
                    </Badge>
                    {cfg.tokenKeyVersion > 0 && (
                      <Badge variant="outline" className="text-[10px]">
                        Key v{cfg.tokenKeyVersion}
                      </Badge>
                    )}
                  </div>

                  {/* Masked Token Fingerprint */}
                  <div className="rounded-md bg-muted/40 px-2.5 py-2 text-xs">
                    <span className="block text-[10px] font-medium uppercase text-muted-foreground">
                      Token Fingerprint
                    </span>
                    <span className="font-mono text-foreground">
                      {maskTokenFingerprint(cfg.tokenFingerprint, cfg.hasAccessToken)}
                    </span>
                  </div>

                  {/* Platform Identifiers Summary (Coexistence wabaId/phoneNumberId, pageId, igAccountId) */}
                  <div className="rounded-md border border-border/60 bg-muted/20 px-2.5 py-2 text-[11px] space-y-1">
                    {platform === 'WHATSAPP_CLOUD' && (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">WABA ID</span>
                          <span className="font-mono text-foreground truncate">{cfg.wabaId || '—'}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">Phone Number ID</span>
                          <span className="font-mono text-foreground truncate">{cfg.phoneNumberId || '—'}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">Coexistence</span>
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            {cfg.settings?.coexistenceEnabled === false ? 'Disabled' : 'Enabled'}
                          </span>
                        </div>
                      </>
                    )}
                    {platform === 'FACEBOOK_LEADS' && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Page ID</span>
                        <span className="font-mono text-foreground truncate">{cfg.pageId || '—'}</span>
                      </div>
                    )}
                    {platform === 'INSTAGRAM_LEADS' && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">IG Account ID</span>
                        <span className="font-mono text-foreground truncate">{cfg.igAccountId || '—'}</span>
                      </div>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 w-full text-[11px] mt-1"
                      onClick={() => {
                        if (editingIdsPlatform === platform) {
                          setEditingIdsPlatform(null)
                          return
                        }
                        setEditingIdsPlatform(platform)
                        setIdForm({
                          pageId: cfg.pageId || '',
                          igAccountId: cfg.igAccountId || '',
                          wabaId: cfg.wabaId || '',
                          phoneNumberId: cfg.phoneNumberId || '',
                          coexistenceEnabled: cfg.settings?.coexistenceEnabled !== false,
                          embeddedSignupAppId: cfg.settings?.embeddedSignupAppId || '',
                        })
                      }}
                    >
                      {editingIdsPlatform === platform ? 'Close ID Editor' : 'Edit Platform IDs'}
                    </Button>
                  </div>

                  {editingIdsPlatform === platform && (
                    <div className="space-y-2 rounded-md border border-border bg-background p-2.5">
                      {platform === 'WHATSAPP_CLOUD' && (
                        <>
                          <div className="space-y-1">
                            <label className="text-[10px] font-medium text-muted-foreground">WABA ID</label>
                            <Input
                              value={idForm.wabaId}
                              onChange={(e) => setIdForm((f) => ({ ...f, wabaId: e.target.value }))}
                              placeholder="e.g. 123456789012345"
                              className="h-8 text-xs font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-medium text-muted-foreground">Phone Number ID</label>
                            <Input
                              value={idForm.phoneNumberId}
                              onChange={(e) => setIdForm((f) => ({ ...f, phoneNumberId: e.target.value }))}
                              placeholder="e.g. 987654321098765"
                              className="h-8 text-xs font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-medium text-muted-foreground">
                              Embedded Signup App ID (optional)
                            </label>
                            <Input
                              value={idForm.embeddedSignupAppId}
                              onChange={(e) => setIdForm((f) => ({ ...f, embeddedSignupAppId: e.target.value }))}
                              placeholder="Meta Tech Provider / BSP App ID"
                              className="h-8 text-xs font-mono"
                            />
                          </div>
                          <label className="flex items-center gap-2 text-[11px] text-foreground cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={idForm.coexistenceEnabled}
                              onChange={(e) => setIdForm((f) => ({ ...f, coexistenceEnabled: e.target.checked }))}
                            />
                            Coexistence mode (sync mobile Business App echoes)
                          </label>
                        </>
                      )}
                      {platform === 'FACEBOOK_LEADS' && (
                        <div className="space-y-1">
                          <label className="text-[10px] font-medium text-muted-foreground">Facebook Page ID</label>
                          <Input
                            value={idForm.pageId}
                            onChange={(e) => setIdForm((f) => ({ ...f, pageId: e.target.value }))}
                            placeholder="e.g. 112233445566"
                            className="h-8 text-xs font-mono"
                          />
                        </div>
                      )}
                      {platform === 'INSTAGRAM_LEADS' && (
                        <div className="space-y-1">
                          <label className="text-[10px] font-medium text-muted-foreground">Instagram Account ID</label>
                          <Input
                            value={idForm.igAccountId}
                            onChange={(e) => setIdForm((f) => ({ ...f, igAccountId: e.target.value }))}
                            placeholder="e.g. 17841400000000000"
                            className="h-8 text-xs font-mono"
                          />
                        </div>
                      )}
                      <div className="flex justify-end gap-1.5 pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => setEditingIdsPlatform(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 text-xs"
                          disabled={mockMode || updateConfigMutation.isPending}
                          onClick={() =>
                            updateConfigMutation.mutate({
                              platform,
                              payload: buildPlatformIdentifiersPayload(platform, idForm, cfg.settings),
                            })
                          }
                        >
                          Save IDs
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Default Branch Selector */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Default Branch (Front Desk Queue)
                    </label>
                    <Select
                      value={cfg.defaultBranchId || 'none'}
                      disabled={mockMode || updateConfigMutation.isPending}
                      onValueChange={(val) =>
                        updateConfigMutation.mutate({
                          platform,
                          payload: { defaultBranchId: val === 'none' ? null : val },
                        })
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Select branch..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Unassigned</SelectItem>
                        {activeBranches.map((b) => (
                          <SelectItem key={b.id} value={b.id}>
                            {b.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Missing Requirements Notice */}
                  {!isReady && cfg.readiness?.missingRequirements?.length ? (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      Missing: {cfg.readiness.missingRequirements.join(', ')}
                    </p>
                  ) : null}
                </div>

                {/* Controls: Toggle + Rotate Token */}
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={cfg.isEnabled ? 'outline' : 'default'}
                      className="h-8 flex-1 text-xs"
                      disabled={mockMode || updateConfigMutation.isPending || configsLoading}
                      onClick={() =>
                        updateConfigMutation.mutate({
                          platform,
                          payload: { isEnabled: !cfg.isEnabled },
                        })
                      }
                    >
                      {cfg.isEnabled ? 'Turn OFF' : 'Turn ON'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1 text-xs"
                      onClick={() => {
                        setRotatingPlatform(isRotatingThis ? null : platform)
                        setNewToken('')
                      }}
                    >
                      <KeyRound className="size-3.5" />
                      Rotate Token
                    </Button>
                  </div>

                  {isRotatingThis && (
                    <div className="space-y-2 rounded-md border border-border bg-muted/20 p-2.5">
                      <Input
                        type="password"
                        value={newToken}
                        onChange={(e) => setNewToken(e.target.value)}
                        placeholder="Paste new Meta access token..."
                        className="h-8 text-xs font-mono"
                        autoComplete="off"
                      />
                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setRotatingPlatform(null)
                            setNewToken('')
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 text-xs gap-1"
                          disabled={rotateTokenMutation.isPending || !newToken.trim()}
                          onClick={() => handleRotateSubmit(platform)}
                        >
                          {rotateTokenMutation.isPending && <Loader2 className="size-3 animate-spin" />}
                          Save Token
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Webhook Events Log */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-foreground">Webhook Events Log</h4>
              <p className="text-xs text-muted-foreground">
                Recent MetaWebhookEvent deliveries (payload secrets redacted). Failed events can be retried manually.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-left text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-semibold">Platform</th>
                  <th className="px-3 py-2 font-semibold">Event</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Attempts</th>
                  <th className="px-3 py-2 font-semibold">Received</th>
                  <th className="px-3 py-2 font-semibold">Error</th>
                  <th className="px-3 py-2 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {eventsLoading && !mockMode ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                      Loading webhook events...
                    </td>
                  </tr>
                ) : events.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                      {mockMode
                        ? 'Webhook events are only displayed in live server mode.'
                        : 'No Meta webhook events received yet.'}
                    </td>
                  </tr>
                ) : (
                  events.map((evt) => (
                    <tr key={evt.id} className="hover:bg-muted/20">
                      <td className="px-3 py-2 font-medium text-foreground whitespace-nowrap">
                        {evt.platform}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                        {evt.eventType}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <Badge variant="outline" className={getStatusBadgeClass(evt.status)}>
                          {evt.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 font-tabular text-muted-foreground whitespace-nowrap">
                        {evt.attemptCount}/{evt.maxAttempts}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                        {evt.createdAt ? dayjs(evt.createdAt).format('MMM D, HH:mm') : '—'}
                      </td>
                      <td className="px-3 py-2 max-w-[220px] truncate text-rose-600 dark:text-rose-400">
                        {evt.lastErrorCode || evt.lastErrorMessage || '—'}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {canRetryWebhookEvent(evt) ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            disabled={retryEventMutation.isPending}
                            onClick={() => retryEventMutation.mutate(evt)}
                          >
                            <RotateCcw className="size-3" />
                            Retry
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
