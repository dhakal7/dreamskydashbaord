import type { StudentDocument } from '@/types'

export interface DocumentChecklistItem {
  key: string
  label: string
  matchTypes: string[]
  matchCategories?: string[]
}

export const DOCUMENT_CHECKLIST_ITEMS: DocumentChecklistItem[] = [
  { key: 'passport', label: 'Passport', matchTypes: ['passport'] },
  { key: 'citizenship', label: 'Citizenship / National ID', matchTypes: ['citizenship', 'national_id', 'birth_certificate'] },
  {
    key: 'academic',
    label: 'Academic Transcripts & Certificates',
    matchTypes: ['academic', 'see_certificate', 'plus_two_certificate', 'bachelors_certificate', 'transcript', 'character_certificate'],
    matchCategories: ['academic'],
  },
  {
    key: 'english_test',
    label: 'English Test Score (IELTS / PTE)',
    matchTypes: ['english_test', 'ielts', 'pte', 'toefl', 'duolingo'],
    matchCategories: ['english_test'],
  },
  {
    key: 'financial',
    label: 'Financial & Bank Documents',
    matchTypes: ['financial', 'bank_statement', 'bank_certificate', 'income_certificate', 'tax_clearance', 'sponsorship_letter', 'affidavit', 'loan_letter', 'property_valuation'],
    matchCategories: ['finance'],
  },
  { key: 'cv', label: 'CV / Resume', matchTypes: ['cv'] },
  { key: 'sop', label: 'Statement of Purpose (SOP)', matchTypes: ['sop'] },
  { key: 'recommendation', label: 'Recommendation Letter', matchTypes: ['recommendation'] },
  { key: 'offer_letter', label: 'Offer Letter / COE', matchTypes: ['offer_letter', 'coe'] },
  { key: 'noc', label: 'NOC (No Objection Certificate)', matchTypes: ['noc'] },
  { key: 'visa_letter', label: 'Visa Documents', matchTypes: ['visa_letter', 'visa', 'visa_application', 'visa_documents'] },
]

export interface EvaluatedChecklistRow {
  item: DocumentChecklistItem
  matchedDoc?: StudentDocument
  isUploaded: boolean
  isVerified: boolean
  needsAction: boolean
}

export interface DocumentChecklistSummary {
  rows: EvaluatedChecklistRow[]
  uploadedCount: number
  verifiedCount: number
  missingCount: number
  totalCount: number
  missingItems: EvaluatedChecklistRow[]
}

export function evaluateDocumentChecklist(studentDocs: StudentDocument[]): DocumentChecklistSummary {
  const rows: EvaluatedChecklistRow[] = DOCUMENT_CHECKLIST_ITEMS.map((item) => {
    const typeSet = new Set(item.matchTypes)
    const catSet = new Set(item.matchCategories || [])

    // Prefer verified/non-rejected match if multiple versions exist
    const matches = studentDocs.filter(
      (d) =>
        typeSet.has(String(d.type || '').toLowerCase()) ||
        (catSet.size > 0 && catSet.has(String(d.category || '').toLowerCase()))
    )
    const activeMatch = matches.find((d) => d.status === 'verified') || matches.find((d) => d.status !== 'rejected') || matches[0]

    const status = String(activeMatch?.status || '').toLowerCase()
    const isRejected = status === 'rejected' || status === 'expired'
    const isVerified = status === 'verified'
    const isUploaded = Boolean(activeMatch && !isRejected)
    const needsAction = !activeMatch || isRejected || status === 'changes_requested'

    return {
      item,
      matchedDoc: activeMatch,
      isUploaded,
      isVerified,
      needsAction,
    }
  })

  const uploadedCount = rows.filter((r) => r.isUploaded).length
  const verifiedCount = rows.filter((r) => r.isVerified).length
  const totalCount = rows.length
  const missingItems = rows.filter((r) => r.needsAction)

  return {
    rows,
    uploadedCount,
    verifiedCount,
    missingCount: totalCount - uploadedCount,
    totalCount,
    missingItems,
  }
}

export function buildMissingDocsMessage(studentName: string, docLabels: string[]): string {
  const firstName = studentName.trim().split(/\s+/)[0] || 'Student'
  const bullets = docLabels.map((l, i) => `${i + 1}. ${l}`).join('\n')
  return [
    `Dear ${firstName},`,
    '',
    'To move forward with your DreamSky Education Consultancy application, please share the following pending document(s):',
    bullets || '- Pending required documents',
    '',
    'You can reply here or upload them via your DreamSky Student Portal.',
    '',
    'Regards,',
    'DreamSky Education Consultancy',
  ].join('\n')
}
