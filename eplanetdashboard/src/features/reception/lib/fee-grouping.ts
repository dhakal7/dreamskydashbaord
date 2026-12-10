import type { ApiPaymentTransaction } from '@/api/payment-api'
import type { FeePaymentStatus } from '@/types'

export interface GroupableFeeRecord {
  id: string
  studentId: string
  studentName: string
  studentEmail: string
  studentPhone: string
  feeCategory: string
  totalAmount: number
  paidAmount: number
  dueAmount: number
  currency: string
  status: FeePaymentStatus
  dueDate?: string
  lastPaymentDate?: string
  createdAt?: string
  updatedAt?: string
  activityAt?: string
  lastReminderSentAt?: string
  notes?: string
  transactions?: ApiPaymentTransaction[]
  source: 'database'
}

export interface StudentFeeGroup<T extends GroupableFeeRecord = GroupableFeeRecord> {
  studentId: string
  studentName: string
  studentEmail: string
  studentPhone: string
  currency: string
  totalAmount: number
  paidAmount: number
  dueAmount: number
  feeCategories: string[]
  overallStatus: FeePaymentStatus
  latestActivityMs: number
  records: T[]
}

function toTimestampMs(value?: string | null): number {
  if (!value) return 0
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : 0
}

export function getFeeRecordActivityMs(record: GroupableFeeRecord): number {
  const latestTxMs = (record.transactions || []).reduce(
    (max, tx) => Math.max(max, toTimestampMs(tx?.paidAt)),
    0
  )
  return Math.max(
    toTimestampMs(record.activityAt),
    latestTxMs,
    toTimestampMs(record.updatedAt),
    toTimestampMs(record.lastPaymentDate),
    toTimestampMs(record.createdAt),
    toTimestampMs(record.dueDate)
  )
}

/**
 * Groups multiple fee records belonging to the same student into a single card
 * ordered by most recent payment/activity first.
 */
export function groupFeesByStudent<T extends GroupableFeeRecord>(fees: T[]): StudentFeeGroup<T>[] {
  const byStudent = new Map<string, T[]>()

  for (const fee of fees) {
    const existing = byStudent.get(fee.studentId)
    if (existing) {
      existing.push(fee)
    } else {
      byStudent.set(fee.studentId, [fee])
    }
  }

  const groups: StudentFeeGroup<T>[] = []

  for (const [studentId, rawRecords] of byStudent.entries()) {
    const records = [...rawRecords].sort(
      (a, b) => getFeeRecordActivityMs(b) - getFeeRecordActivityMs(a)
    )
    const primary = records[0]
    const activeRecords = records.filter((r) => r.status !== 'CANCELLED')
    const totalsSource = activeRecords.length > 0 ? activeRecords : records

    const totalAmount = totalsSource.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0)
    const paidAmount = totalsSource.reduce((sum, r) => sum + (Number(r.paidAmount) || 0), 0)
    const dueAmount = totalsSource.reduce((sum, r) => sum + (Number(r.dueAmount) || 0), 0)

    const feeCategories: string[] = []
    for (const rec of records) {
      if (rec.feeCategory && !feeCategories.includes(rec.feeCategory)) {
        feeCategories.push(rec.feeCategory)
      }
    }

    let overallStatus: FeePaymentStatus = 'UNPAID'
    if (activeRecords.length === 0) {
      overallStatus = 'CANCELLED'
    } else if (dueAmount === 0 && paidAmount >= totalAmount && totalAmount > 0) {
      overallStatus = 'FULL_PAID'
    } else if (paidAmount > 0) {
      overallStatus = 'DUE'
    } else {
      overallStatus = 'UNPAID'
    }

    const latestActivityMs = records.reduce(
      (max, rec) => Math.max(max, getFeeRecordActivityMs(rec)),
      0
    )

    groups.push({
      studentId,
      studentName: primary.studentName,
      studentEmail: primary.studentEmail,
      studentPhone: primary.studentPhone,
      currency: primary.currency || 'NPR',
      totalAmount,
      paidAmount,
      dueAmount,
      feeCategories,
      overallStatus,
      latestActivityMs,
      records,
    })
  }

  return groups.sort((a, b) => b.latestActivityMs - a.latestActivityMs)
}
