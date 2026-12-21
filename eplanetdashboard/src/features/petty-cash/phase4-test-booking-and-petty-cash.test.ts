import { describe, expect, it } from 'vitest'
import { parsePettyCashCsv } from './petty-cash-import'
import { buildTestBookingReceiptHtml } from '@/features/test-bookings/test-booking-receipt'
import { hasPermission } from '@/lib/rbac'

describe('Phase 4: Petty Cash CSV/TSV Import Parser', () => {
  it('parses valid CSV with header, backdated dates, type aliases, and quoted commas', () => {
    const csv = [
      'date,type,category,description,amount,referenceNo',
      '2026-10-01,IN,Opening,"Opening cash, vault",15000,REF-01',
      '2026-10-02,EXPENSE,Stationery,Marker pack,"1,250",',
      '2026-10-03,CASH_IN,Refund,Courier refund,500,REF-03',
      '2026-10-04,OUT,Refreshments,Tea & coffee,320',
    ].join('\n')

    const rows = parsePettyCashCsv(csv)
    expect(rows).toHaveLength(4)
    expect(rows.every((r) => r.valid)).toBe(true)
    expect(rows[0].entry).toEqual({
      entryDate: '2026-10-01',
      type: 'CASH_IN',
      category: 'Opening',
      description: 'Opening cash, vault',
      amount: 15000,
      referenceNo: 'REF-01',
    })
    expect(rows[1].entry?.type).toBe('CASH_OUT')
    expect(rows[1].entry?.amount).toBe(1250)
    expect(rows[1].entry?.referenceNo).toBeUndefined()
    expect(rows[2].entry?.type).toBe('CASH_IN')
    expect(rows[3].entry?.type).toBe('CASH_OUT')
  })

  it('parses TSV without header and flags invalid rows cleanly', () => {
    const tsv = [
      '2026-11-01\tRECEIVED\tDeposit\tCash float\t5000\tTSV-1',
      'bad-date\tCASH_IN\tMisc\tInvalid date\t100',
      '2026-11-02\tUNKNOWN\tMisc\tInvalid type\t100',
      '2026-11-03\tCASH_OUT\tMisc\tZero amount\t0',
      '2026-11-04\tCASH_OUT\tMisc\t\t250',
      'only\tthree\tcols',
    ].join('\n')

    const rows = parsePettyCashCsv(tsv)
    expect(rows).toHaveLength(6)
    expect(rows[0].valid).toBe(true)
    expect(rows[0].entry?.type).toBe('CASH_IN')
    expect(rows[1].valid).toBe(false)
    expect(rows[1].error).toMatch(/Invalid date/)
    expect(rows[2].valid).toBe(false)
    expect(rows[2].error).toMatch(/Invalid type/)
    expect(rows[3].valid).toBe(false)
    expect(rows[3].error).toMatch(/Invalid amount/)
    expect(rows[4].valid).toBe(false)
    expect(rows[4].error).toMatch(/Description is required/)
    expect(rows[5].valid).toBe(false)
    expect(rows[5].error).toMatch(/at least 5 columns/)
  })
})

describe('Phase 4: Test Booking Receipt HTML', () => {
  it('escapes HTML, calculates due balance, and includes self-contained ledger notice', () => {
    const html = buildTestBookingReceiptHtml({
      receiptNumber: 'TB-20261221-ABCD',
      candidateName: '<script>alert(1)</script> Aarav',
      candidatePhone: '9841000001',
      candidateEmail: 'aarav@example.com',
      candidateType: 'EXTERNAL',
      testType: 'IELTS',
      testFormat: 'Academic (Computer)',
      testProvider: 'IDP',
      testDate: '2027-01-15',
      examTime: '09:00 AM',
      testCenter: 'Kathmandu <Hub>',
      passportNumber: 'PA123456',
      feeAmount: 31500,
      paidAmount: 20000,
      paidToTestCenter: true,
      testCenterPaymentRef: 'IDP-REF-99',
      currency: 'NPR',
      paymentMethod: 'CASH',
      notes: 'Includes <b>fluctuating</b> exam rate',
    })

    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; Aarav')
    expect(html).toContain('Kathmandu &lt;Hub&gt;')
    expect(html).toContain('09:00 AM')
    expect(html).toContain('IDP-REF-99')
    expect(html).toContain('PARTIAL PAYMENT')
    expect(html).toContain('NPR 31,500')
    expect(html).toContain('NPR 20,000')
    expect(html).toContain('NPR 11,500')
    expect(html).toContain('maintained separately from the main consultancy Fees Ledger')
  })

  it('shows PAID IN FULL and UNPAID badges appropriately', () => {
    const base = {
      receiptNumber: null,
      candidateName: 'Sita',
      candidatePhone: '9800000000',
      candidateEmail: null,
      candidateType: 'INTERNAL' as const,
      testType: 'PTE' as const,
      testFormat: null,
      testProvider: 'Pearson',
      testDate: '2027-02-01',
      examTime: '01:30 PM',
      testCenter: null,
      passportNumber: null,
      feeAmount: 28000,
      paidToTestCenter: false,
      testCenterPaymentRef: null,
      currency: 'NPR',
      paymentMethod: 'ONLINE',
      notes: null,
    }
    expect(buildTestBookingReceiptHtml({ ...base, paidAmount: 28000 })).toContain('PAID IN FULL')
    expect(buildTestBookingReceiptHtml({ ...base, paidAmount: 0 })).toContain('UNPAID')
  })
})

describe('Phase 4: Frontend RBAC permissions', () => {
  it('allows Admin and Front Desk only for Test Bookings (Phase 1) and Petty Cash', () => {
    for (const role of ['super_admin', 'branch_admin', 'front_desk'] as const) {
      expect(hasPermission(role, 'test-bookings.view')).toBe(true)
      expect(hasPermission(role, 'test-bookings.manage')).toBe(true)
      expect(hasPermission(role, 'petty-cash.view')).toBe(true)
      expect(hasPermission(role, 'petty-cash.manage')).toBe(true)
    }

    for (const role of ['counselor', 'teacher', 'student', 'referral_agent'] as const) {
      expect(hasPermission(role, 'test-bookings.view')).toBe(false)
      expect(hasPermission(role, 'test-bookings.manage')).toBe(false)
      expect(hasPermission(role, 'petty-cash.view')).toBe(false)
      expect(hasPermission(role, 'petty-cash.manage')).toBe(false)
    }
  })
})
