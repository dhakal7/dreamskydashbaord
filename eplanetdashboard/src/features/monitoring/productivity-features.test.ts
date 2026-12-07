import { describe, it, expect } from 'vitest'
import { buildFeeReceiptHtml } from '@/features/reception/components/fee-receipt-print'
import { evaluateDocumentChecklist, buildMissingDocsMessage } from '@/features/students/lib/document-checklist'
import { buildManagementReportHtml } from '@/features/reports/report-print'
import type { StudentDocument } from '@/types'

describe('Consultancy Productivity Features', () => {
  it('builds branded DreamSky printable fee receipt HTML with balances and HTML-escaped fields', () => {
    const html = buildFeeReceiptHtml({
      receiptNumber: 'RCP-1042',
      studentName: 'Sita & Ram',
      studentPhone: '9841000001',
      feeCategory: 'IELTS Class Fee',
      currency: 'NPR',
      amountPaidNow: 5000,
      totalFee: 12000,
      totalPaidToDate: 8000,
      dueAmount: 4000,
      paymentMethod: 'BANK_TRANSFER',
      notes: 'Installment 2',
      issuedBy: 'Front Desk Officer',
    })

    expect(html).toContain('DREAM SKY EDUCATION CONSULTANCY')
    expect(html).toContain('#RCP-1042')
    expect(html).toContain('Sita &amp; Ram')
    expect(html).toContain('NPR 5,000')
    expect(html).toContain('NPR 12,000')
    expect(html).toContain('NPR 4,000')
    expect(html).toContain('PARTIAL PAYMENT')
  })

  it('accurately evaluates granular backend document types on student checklist and builds request message', () => {
    const docs: StudentDocument[] = [
      {
        id: 'd1',
        studentId: 's1',
        studentName: 'Test Student',
        category: 'academic',
        type: 'transcript' as any,
        fileName: 'transcript.pdf',
        fileSizeKb: 250,
        version: 1,
        uploadedAt: '2026-12-01T00:00:00.000Z',
        uploadedBy: 'Counselor',
        status: 'verified',
      },
      {
        id: 'd2',
        studentId: 's1',
        studentName: 'Test Student',
        category: 'english_test',
        type: 'ielts' as any,
        fileName: 'ielts.pdf',
        fileSizeKb: 180,
        version: 1,
        uploadedAt: '2026-12-01T00:00:00.000Z',
        uploadedBy: 'Counselor',
        status: 'pending',
      },
      {
        id: 'd3',
        studentId: 's1',
        studentName: 'Test Student',
        category: 'finance',
        type: 'bank_statement' as any,
        fileName: 'bank.pdf',
        fileSizeKb: 310,
        version: 1,
        uploadedAt: '2026-12-01T00:00:00.000Z',
        uploadedBy: 'Counselor',
        status: 'rejected',
      },
    ]

    const result = evaluateDocumentChecklist(docs)
    expect(result.uploadedCount).toBe(2)
    expect(result.verifiedCount).toBe(1)
    expect(result.missingCount).toBe(result.totalCount - 2)
    // Rejected financial doc must still be flagged as needing action
    expect(result.missingItems.some((r) => r.item.key === 'financial')).toBe(true)

    const msg = buildMissingDocsMessage('Aarav Shrestha', ['Passport', 'Financial & Bank Documents'])
    expect(msg).toContain('Dear Aarav,')
    expect(msg).toContain('1. Passport')
    expect(msg).toContain('2. Financial & Bank Documents')
  })

  it('builds printable management report HTML containing KPI stats, countries, and lead sources', () => {
    const html = buildManagementReportHtml({
      generatedBy: 'Ashish Sir',
      stats: [
        { label: 'Students', value: 90 },
        { label: 'Leads', value: 240 },
        { label: 'Applications', value: 45 },
        { label: 'Visa Processing', value: 18 },
      ],
      filterSummary: ['Range: Last 30 Days'],
      apiData: {
        summary: [],
        applicationsByMonth: [{ month: 'Nov', applications: 12 }],
        leadsByMonth: [{ month: 'Nov', leads: 34 }],
        conversionTrend: [{ month: 'Nov', rate: 25 }],
        countryDistribution: [{ name: 'Australia', students: 40, applications: 22 }],
        sourceDistribution: [{ source: 'Direct Inquiry', count: 150 }],
        cumulativeStudents: [],
      },
    })

    expect(html).toContain('DREAM SKY EDUCATION CONSULTANCY')
    expect(html).toContain('Australia')
    expect(html).toContain('Direct Inquiry')
    expect(html).toContain('25%')
  })
})
