import { api } from '@/lib/api-client'

export type QuotationStatus = 'DRAFT' | 'SHARED' | 'LOCKED' | 'ACCEPTED' | 'ARCHIVED'

export interface ApiQuotationItem {
  id: string
  quotationId: string
  sortOrder: number
  courseId: string
  universityId: string
  applicationId: string | null
  customTuitionFee: number | null
  scholarshipAmount: number
  scholarshipLabel: string | null
  livingExpenses: number
  applicationFee: number
  visaFee: number
  insuranceFee: number
  otherFees: number
  otherFeesLabel: string | null
  notes: string | null
  // Hydrated fields from server
  courseName: string
  courseLevel: string | null
  durationMonths: number | null
  universityName: string
  countryName: string
  countryCode: string
  liveCourseTuitionFee: number
  effectiveTuitionFee: number
  isLiveSynced: boolean
  currency: string
  currencySymbol: string
  netTuition: number
  totalEstimatedCost: number
  fxRateToNpr: number | null
  estNprEquivalent: number | null
}

export interface ApiQuotation {
  id: string
  quoteNumber: string
  studentId: string
  studentName: string
  branchId: string | null
  createdById: string | null
  title: string
  intake: string | null
  status: QuotationStatus
  validUntil: string | null
  notes: string | null
  fxRates: Record<string, number> | null
  isLocked: boolean
  lockedAt: string | null
  createdAt: string
  updatedAt: string
  student?: {
    id: string
    firstName: string
    lastName: string
    email?: string | null
    phone?: string | null
    intendedIntake?: string | null
  }
  createdBy?: {
    id: string
    firstName: string
    lastName: string
    email?: string | null
    role?: string
  } | null
  items: ApiQuotationItem[]
}

export interface QuotationItemInput {
  courseId: string
  universityId?: string
  applicationId?: string | null
  customTuitionFee?: number | null
  scholarshipAmount?: number
  scholarshipLabel?: string
  livingExpenses?: number
  applicationFee?: number
  visaFee?: number
  insuranceFee?: number
  otherFees?: number
  otherFeesLabel?: string
  notes?: string
}

export interface CreateQuotationBody {
  studentId: string
  title: string
  intake?: string
  status?: QuotationStatus
  validUntil?: string | null
  notes?: string
  fxRates?: Record<string, number> | null
  items: QuotationItemInput[]
}

export interface UpdateQuotationBody {
  title?: string
  intake?: string
  status?: QuotationStatus
  validUntil?: string | null
  notes?: string
  fxRates?: Record<string, number> | null
  items?: QuotationItemInput[]
}

export interface QuotationListParams {
  studentId?: string
  status?: string
  search?: string
}

export const quotationApi = {
  list(params?: QuotationListParams): Promise<{ quotations: ApiQuotation[]; total: number }> {
    return api.get('/quotations', { params })
  },
  getOne(id: string): Promise<ApiQuotation> {
    return api.get(`/quotations/${id}`)
  },
  create(body: CreateQuotationBody): Promise<ApiQuotation> {
    return api.post('/quotations', body)
  },
  update(id: string, body: UpdateQuotationBody): Promise<ApiQuotation> {
    return api.put(`/quotations/${id}`, body)
  },
  lock(id: string): Promise<ApiQuotation> {
    return api.post(`/quotations/${id}/lock`, {})
  },
  unlock(id: string): Promise<ApiQuotation> {
    return api.post(`/quotations/${id}/unlock`, {})
  },
  remove(id: string): Promise<void> {
    return api.delete(`/quotations/${id}`)
  },
}
