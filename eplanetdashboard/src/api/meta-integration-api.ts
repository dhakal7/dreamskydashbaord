/**
 * meta-integration-api.ts — Typed Axios wrappers for Meta Integration & Staged Document Queue APIs
 *
 * Note: Instagram DM (INSTAGRAM_DM) is intentionally deferred to Phase 3B and excluded from
 * the Settings UI cards. Configuration/events endpoints remain strictly SUPER_ADMIN-only on
 * the backend; staged-documents endpoints are role- and branch-scoped.
 */
import { api } from '@/lib/api-client'

export type ActiveMetaPlatform = 'FACEBOOK_LEADS' | 'INSTAGRAM_LEADS' | 'WHATSAPP_CLOUD'

export const ACTIVE_META_PLATFORMS: readonly ActiveMetaPlatform[] = [
  'FACEBOOK_LEADS',
  'INSTAGRAM_LEADS',
  'WHATSAPP_CLOUD',
] as const

export const META_WEBHOOK_URL = 'https://dreamsky.com.np/api/webhooks/meta'

export interface MetaPlatformReadiness {
  isReady: boolean
  missingRequirements: string[]
}

export interface MetaIntegrationConfigItem {
  id: string | null
  platform: ActiveMetaPlatform | 'INSTAGRAM_DM'
  configured: boolean
  isEnabled: boolean
  defaultBranchId: string | null
  pageId: string | null
  igAccountId: string | null
  wabaId: string | null
  phoneNumberId: string | null
  businessAccountId: string | null
  hasAccessToken: boolean
  tokenFingerprint: string | null
  tokenKeyVersion: number
  tokenRotatedAt: string | null
  settings?: Record<string, any> | null
  updatedAt: string | null
  readiness?: MetaPlatformReadiness
}

export interface WhatsAppThreadMessage {
  id: string
  externalMessageId: string
  direction: 'INBOUND' | 'OUTBOUND'
  messageType: string
  body: string
  deliveryStatus: 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'RECEIVED' | 'FAILED'
  isEcho: boolean
  errorCode: string | null
  errorMessage: string | null
  timestamp: string
}

export interface WhatsAppThreadResponse {
  studentId: string
  normalizedPhone: string | null
  serviceWindowOpen: boolean
  serviceWindowExpiresAt: string | null
  messages: WhatsAppThreadMessage[]
}

export interface MetaWebhookEventItem {
  id: string
  platform: ActiveMetaPlatform | 'INSTAGRAM_DM'
  objectType: string
  eventType: string
  externalEventId: string
  status: 'RECEIVED' | 'PROCESSING' | 'PROCESSED' | 'RETRY_PENDING' | 'FAILED' | 'IGNORED'
  deliveryCount: number
  attemptCount: number
  maxAttempts: number
  nextRetryAt: string | null
  processedAt: string | null
  lastErrorCode: string | null
  lastErrorMessage: string | null
  createdAt: string | null
}

export interface MetaStagedDocumentItem {
  id: string
  platform: string
  studentId: string | null
  branchId: string | null
  externalMediaId: string
  senderPhone: string | null
  senderName: string | null
  originalName: string | null
  mimeType: string
  fileSize: number
  suggestedType: string
  status: 'PENDING_REVIEW' | 'REGISTERED' | 'REJECTED'
  registeredDocumentId: string | null
  rejectionReason: string | null
  createdAt: string
  student?: {
    id: string
    firstName: string
    lastName: string
    phone?: string | null
  } | null
}

export const metaIntegrationApi = {
  listConfigs: () =>
    api.get<{ configs: MetaIntegrationConfigItem[] }>('/integrations/meta/config'),

  upsertConfig: (
    platform: ActiveMetaPlatform,
    payload: {
      isEnabled?: boolean
      defaultBranchId?: string | null
      pageId?: string | null
      igAccountId?: string | null
      wabaId?: string | null
      phoneNumberId?: string | null
      accessToken?: string
      settings?: Record<string, any> | null
    }
  ) => api.put<MetaIntegrationConfigItem>(`/integrations/meta/config/${platform}`, payload),

  rotateCredentials: (
    platform: ActiveMetaPlatform,
    payload: { accessToken: string }
  ) =>
    api.post<MetaIntegrationConfigItem>(
      `/integrations/meta/config/${platform}/rotate-credentials`,
      payload
    ),

  listEvents: (params?: { limit?: number; status?: string }) =>
    api.get<{ events: MetaWebhookEventItem[]; pagination: { total: number; page: number; limit: number } }>(
      '/integrations/meta/events',
      { params }
    ),

  retryEvent: (eventId: string, payload?: { extendMaxAttempts?: boolean }) =>
    api.post<MetaWebhookEventItem>(`/integrations/meta/events/${eventId}/retry`, payload || {}),

  listStagedDocuments: (status: 'PENDING_REVIEW' | 'REGISTERED' | 'REJECTED' | 'ALL' = 'PENDING_REVIEW') =>
    api.get<{ items: MetaStagedDocumentItem[] }>('/integrations/meta/staged-documents', {
      params: { status },
    }),

  approveStagedDocument: (
    id: string,
    payload: {
      studentId?: string
      type: string
      documentNumber?: string
      issueDate?: string
      expiryDate?: string
      notes?: string
    }
  ) => api.post(`/integrations/meta/staged-documents/${id}/approve`, payload),

  rejectStagedDocument: (id: string, payload: { reason: string }) =>
    api.post(`/integrations/meta/staged-documents/${id}/reject`, payload),

  getWhatsAppThread: (studentId: string) =>
    api.get<WhatsAppThreadResponse>(`/integrations/meta/whatsapp/students/${studentId}/thread`),

  sendWhatsAppReply: (
    studentId: string,
    payload: {
      type: 'text' | 'template'
      text?: string
      templateName?: string
      languageCode?: string
      to?: string
    }
  ) => api.post(`/integrations/meta/whatsapp/students/${studentId}/messages`, payload),
}
