import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { groupFeesByStudent, type GroupableFeeRecord } from './lib/fee-grouping'

const panelPath = path.resolve(__dirname, 'components/fee-management-panel.tsx')
const panelSource = fs.readFileSync(panelPath, 'utf8')

describe('Phase 4.10.8 Front Desk Fee Management Panel', () => {
  it('enforces role-based action flags for fee management, reminders, and deletion', () => {
    expect(panelSource).toContain("const canCreateFee = ['super_admin', 'front_desk'].includes(currentUser.role)")
    expect(panelSource).toContain('const canManageFees = canCreateFee')
    expect(panelSource).toContain("const canSendReminder = ['super_admin', 'front_desk'].includes(currentUser.role)")
    expect(panelSource).toContain("const canDeleteFee = currentUser.role === 'super_admin'")
    expect(panelSource).toContain('{canManageFees && !isPaid && !isCancelled && (')
    expect(panelSource).toContain('{!isPaid && !isCancelled && canSendReminder && (')
    expect(panelSource).toContain('{canManageFees && (')
    expect(panelSource).toContain('{canDeleteFee && (')
  })

  it('renders Cancelled badge and blocks Installment and Send Mail actions for cancelled payments', () => {
    expect(panelSource).toContain("const isCancelled = fee.status === 'CANCELLED'")
    expect(panelSource).toContain('{isCancelled && (')
    expect(panelSource).toContain('Cancelled')
    expect(panelSource).toContain('Total Fee Records')
    expect(panelSource).toContain('Outstanding Fee Records')
    expect(panelSource).not.toContain('stats.dbCount')
    expect(panelSource).not.toContain('stats.localDraftCount')
  })

  it('unlocks Update Fee & Record Installment with proper validation and POST /transactions', () => {
    expect(panelSource).not.toContain('Modifying payment amounts or recording transactions is locked in read-only mode')
    expect(panelSource).toContain('await api.post(`/payments/${installmentRecord.id}/transactions`')
    expect(panelSource).toContain('Total amount cannot be lower than already collected amount')
    expect(panelSource).toContain('Installment amount cannot exceed remaining due')
  })

  it('unlocks Send Fee Due Email with server-generated preview and balance/email guards', () => {
    expect(panelSource).not.toContain('Email dispatch is locked during read-only verification')
    expect(panelSource).toContain('await api.post(`/payments/${mailRecord.id}/remind`)')
    expect(panelSource).toContain('mailRecord.dueAmount <= 0')
    expect(panelSource).toContain("!mailRecord.studentEmail.includes('@')")
  })

  it('supports Cash, Fonepay/Bank Transfer, Card, and Cheque payment methods and refreshes dashboard/payments', () => {
    expect(panelSource).toContain('value="Cash"')
    expect(panelSource).toContain('value="Fonepay"')
    expect(panelSource).toContain('value="Bank Transfer"')
    expect(panelSource).toContain('value="Card"')
    expect(panelSource).toContain('value="Cheque"')
    expect(panelSource).toContain("queryClient.invalidateQueries({ queryKey: paymentKeys.all })")
    expect(panelSource).toContain("queryClient.invalidateQueries({ queryKey: ['dashboard'] })")
    expect(panelSource).toContain('IELTS Test Booking')
    expect(panelSource).toContain('PTE Test Booking')
    expect(panelSource).toContain('Missing Fee Records')
    expect(panelSource).toContain('expandedStudents')
    expect(panelSource).toContain('grid-rows-[1fr]')
    expect(panelSource).toContain('grid-rows-[0fr]')
  })

  it('groups multiple fees for the same student (e.g. Class Fee + IELTS Test Booking) into one card sorted by newest activity', () => {
    const records: GroupableFeeRecord[] = [
      {
        id: 'pay-roshan-class',
        studentId: 'stu-roshan',
        studentName: 'Roshan Shah',
        studentEmail: 'roshan@example.com',
        studentPhone: '9818185661',
        feeCategory: 'Class Fee',
        totalAmount: 2500,
        paidAmount: 2500,
        dueAmount: 0,
        currency: 'NPR',
        status: 'FULL_PAID',
        createdAt: '2026-09-10T06:00:00.000Z',
        activityAt: '2026-09-10T06:00:00.000Z',
        source: 'database',
      },
      {
        id: 'pay-roshan-booking',
        studentId: 'stu-roshan',
        studentName: 'Roshan Shah',
        studentEmail: 'roshan@example.com',
        studentPhone: '9818185661',
        feeCategory: 'IELTS Test Booking',
        totalAmount: 36000,
        paidAmount: 36000,
        dueAmount: 0,
        currency: 'NPR',
        status: 'FULL_PAID',
        createdAt: '2026-09-16T06:00:00.000Z',
        activityAt: '2026-09-16T06:00:00.000Z',
        source: 'database',
      },
      {
        id: 'pay-ankit',
        studentId: 'stu-ankit',
        studentName: 'Ankit Shrestha',
        studentEmail: 'ankit@example.com',
        studentPhone: '9802344469',
        feeCategory: 'Class Fee',
        totalAmount: 2999,
        paidAmount: 2999,
        dueAmount: 0,
        currency: 'NPR',
        status: 'FULL_PAID',
        createdAt: '2026-10-16T06:00:00.000Z',
        activityAt: '2026-10-16T06:00:00.000Z',
        source: 'database',
      },
    ]

    const groups = groupFeesByStudent(records)
    expect(groups).toHaveLength(2)
    expect(groups[0].studentId).toBe('stu-ankit')
    expect(groups[1].studentId).toBe('stu-roshan')
    expect(groups[1].records).toHaveLength(2)
    expect(groups[1].totalAmount).toBe(38500)
    expect(groups[1].paidAmount).toBe(38500)
    expect(groups[1].dueAmount).toBe(0)
    expect(groups[1].feeCategories).toEqual(['IELTS Test Booking', 'Class Fee'])
    expect(groups[1].overallStatus).toBe('FULL_PAID')
  })
})
