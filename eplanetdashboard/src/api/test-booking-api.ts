import { api } from '@/lib/api-client'

export type TestBookingType = 'IELTS' | 'PTE'
export type TestBookingStatus = 'BOOKED' | 'COMPLETED' | 'CANCELLED' | 'RESCHEDULED'
export type TestCandidateType = 'INTERNAL' | 'EXTERNAL'

export interface ApiTestBooking {
  id: string
  branchId: string | null
  candidateType: TestCandidateType
  studentId: string | null
  candidateName: string
  candidatePhone: string
  candidateEmail: string | null
  passportNumber: string | null
  testType: TestBookingType
  testFormat: string | null
  testProvider: string | null
  testDate: string
  examTime: string | null
  testCenter: string | null
  feeAmount: number
  paidAmount: number
  dueAmount: number
  paidByStudent: boolean
  paymentStatus: 'PENDING' | 'PARTIAL' | 'PAID'
  paidToTestCenter: boolean
  paidToTestCenterAt: string | null
  testCenterPaymentRef: string | null
  currency: string
  paymentMethod: string
  receiptNumber: string | null
  status: TestBookingStatus
  notes: string | null
  createdAt: string
  updatedAt: string
  student?: { id: string; firstName: string; lastName: string; phone: string | null; email: string | null } | null
  branch?: { id: string; name: string } | null
  createdBy?: { id: string; firstName: string; lastName: string; role: string } | null
}

export interface TestBookingsSummary {
  totalBookings: number
  ieltsCount: number
  pteCount: number
  internalCount: number
  externalCount: number
  unpaidByStudentCount: number
  pendingCenterPaymentCount: number
  upcoming7DaysCount: number
  totalFeeAmount: number
  totalPaidAmount: number
  totalDueAmount: number
}

export interface TestBookingsListResponse {
  bookings: ApiTestBooking[]
  summary: TestBookingsSummary
}

export interface TestBookingListParams {
  testType?: string
  candidateType?: string
  status?: string
  paidByStudent?: string
  paidToTestCenter?: string
  upcomingDays?: number
  search?: string
  from?: string
  to?: string
  branchId?: string
}

export interface CreateTestBookingBody {
  candidateType: TestCandidateType
  studentId?: string | null
  candidateName?: string
  candidatePhone?: string
  candidateEmail?: string
  passportNumber?: string
  testType: TestBookingType
  testFormat?: string
  testProvider?: string
  testDate: string
  examTime?: string
  testCenter?: string
  feeAmount: number
  paidAmount?: number
  currency?: string
  paymentMethod?: string
  receiptNumber?: string
  paidToTestCenter?: boolean
  paidToTestCenterAt?: string | null
  testCenterPaymentRef?: string
  status?: TestBookingStatus
  notes?: string
  branchId?: string
}

export const testBookingApi = {
  list(params?: TestBookingListParams): Promise<TestBookingsListResponse> {
    return api.get('/test-bookings', { params })
  },
  create(body: CreateTestBookingBody): Promise<ApiTestBooking> {
    return api.post('/test-bookings', body)
  },
  update(id: string, body: Partial<CreateTestBookingBody>): Promise<ApiTestBooking> {
    return api.patch(`/test-bookings/${id}`, body)
  },
  remove(id: string): Promise<{ deleted: boolean; id: string }> {
    return api.delete(`/test-bookings/${id}`)
  },
}
