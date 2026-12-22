import { describe, expect, it } from 'vitest'
import { buildQuotationComparisonHtml } from './quotation-print'
import { hasPermission } from '@/lib/rbac'
import type { ApiQuotation } from '@/api/quotation-api'

const sampleQuotation: ApiQuotation = {
  id: 'qt-1',
  quoteNumber: 'QT-202612-ABCD',
  studentId: 'stu-1',
  studentName: '<script>alert(1)</script> Aarav Sharma',
  branchId: 'b-1',
  createdById: 'u-1',
  title: 'UK vs Australia Masters',
  intake: 'Sep 2026',
  status: 'DRAFT',
  validUntil: '2027-01-31',
  notes: 'Scholarship subject to GPA >= 3.2',
  fxRates: { GBP: 172, AUD: 88 },
  isLocked: false,
  lockedAt: null,
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
  createdBy: { id: 'u-1', firstName: 'Sita', lastName: 'Gurung', email: 'sita@dreamsky.com.np' },
  items: [
    {
      id: 'qi-1',
      quotationId: 'qt-1',
      sortOrder: 0,
      courseId: 'crs-1',
      universityId: 'uni-1',
      applicationId: null,
      customTuitionFee: null,
      scholarshipAmount: 2000,
      scholarshipLabel: 'Merit Award',
      livingExpenses: 10000,
      applicationFee: 100,
      visaFee: 490,
      insuranceFee: 776,
      otherFees: 0,
      otherFeesLabel: null,
      notes: null,
      courseName: 'MSc Data Science',
      courseLevel: 'MASTER',
      durationMonths: 12,
      universityName: 'University of Leeds',
      countryName: 'United Kingdom',
      countryCode: 'GB',
      liveCourseTuitionFee: 18000,
      effectiveTuitionFee: 18000,
      isLiveSynced: true,
      currency: 'GBP',
      currencySymbol: '£',
      netTuition: 16000,
      totalEstimatedCost: 27366,
      fxRateToNpr: 172,
      estNprEquivalent: 4706952,
    },
    {
      id: 'qi-2',
      quotationId: 'qt-1',
      sortOrder: 1,
      courseId: 'crs-2',
      universityId: 'uni-2',
      applicationId: null,
      customTuitionFee: 34000,
      scholarshipAmount: 4000,
      scholarshipLabel: null,
      livingExpenses: 24000,
      applicationFee: 150,
      visaFee: 1600,
      insuranceFee: 1200,
      otherFees: 0,
      otherFeesLabel: null,
      notes: null,
      courseName: 'Master of IT',
      courseLevel: 'MASTER',
      durationMonths: 24,
      universityName: 'Monash University',
      countryName: 'Australia',
      countryCode: 'AU',
      liveCourseTuitionFee: 36000,
      effectiveTuitionFee: 34000,
      isLiveSynced: false,
      currency: 'AUD',
      currencySymbol: 'A$',
      netTuition: 30000,
      totalEstimatedCost: 56950,
      fxRateToNpr: 88,
      estNprEquivalent: 5011600,
    },
  ],
}

describe('Phase 5: Quotation Print/PDF Comparison HTML', () => {
  it('escapes HTML, renders multi-currency columns, and includes Est. NPR Equivalent when FX rates are provided', () => {
    const html = buildQuotationComparisonHtml(sampleQuotation)
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; Aarav Sharma')
    expect(html).toContain('A4 portrait')
    expect(html).toContain('£18,000')
    expect(html).toContain('£27,366')
    expect(html).toContain('A$34,000')
    expect(html).toContain('A$56,950')
    expect(html).toContain('Est. NPR Equivalent')
    expect(html).toContain('NPR 4,706,952')
    expect(html).toContain('NPR 5,011,600')
    expect(html).toContain('Live-Synced Quotation')
  })

  it('uses A4 landscape for 3+ courses, omits NPR row when fxRates are blank, and shows Locked disclaimer when locked', () => {
    const threeItems: ApiQuotation = {
      ...sampleQuotation,
      isLocked: true,
      lockedAt: '2026-12-22T09:00:00.000Z',
      fxRates: null,
      items: [
        { ...sampleQuotation.items[0], fxRateToNpr: null, estNprEquivalent: null },
        { ...sampleQuotation.items[1], fxRateToNpr: null, estNprEquivalent: null },
        { ...sampleQuotation.items[0], id: 'qi-3', fxRateToNpr: null, estNprEquivalent: null },
      ],
    }
    const html = buildQuotationComparisonHtml(threeItems)
    expect(html).toContain('A4 landscape')
    expect(html).not.toContain('Est. NPR Equivalent')
    expect(html).toContain('Locked Snapshot Quotation')
  })

  it('grants quotations permissions to Admin, Counselor, and Front Desk (view-only) and denies other roles', () => {
    expect(hasPermission('super_admin', 'quotations.manage')).toBe(true)
    expect(hasPermission('branch_admin', 'quotations.manage')).toBe(true)
    expect(hasPermission('counselor', 'quotations.manage')).toBe(true)
    expect(hasPermission('front_desk', 'quotations.view')).toBe(true)
    expect(hasPermission('front_desk', 'quotations.manage')).toBe(false)
    expect(hasPermission('teacher', 'quotations.view')).toBe(false)
    expect(hasPermission('student', 'quotations.view')).toBe(false)
  })
})
