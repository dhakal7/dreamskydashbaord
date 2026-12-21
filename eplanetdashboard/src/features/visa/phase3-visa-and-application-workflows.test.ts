import { describe, expect, it } from 'vitest'
import { evaluateVisaChecklist, resolveVisaCountryLabel } from './lib/visa-checklist'
import { resolveAppStage, resolveRejectionReason } from '@/features/applications/lib/application-stage'

describe('Phase 3: Visa Checklist Gate & Application Workflows', () => {
  it('resolves intended country without ever falling back to General', () => {
    expect(
      resolveVisaCountryLabel({ country: 'General', universityCountry: 'Australia' })
    ).toBe('Australia')
    expect(
      resolveVisaCountryLabel({ country: null, studentPreferredCountries: ['Canada'] })
    ).toBe('Canada')
    expect(
      resolveVisaCountryLabel({ country: 'general', studentNotes: 'Interested Countries: UK, USA | Level: Master' })
    ).toBe('UK')
    expect(
      resolveVisaCountryLabel({ country: 'General', embassy: '' })
    ).toBe('Country Unspecified')
  })

  it('keeps checklist unchecked at 0% before processing and requires 100% completion/NA to submit', () => {
    const start = evaluateVisaChecklist(null, 'not_started')
    expect(start.progressPct).toBe(0)
    expect(start.isComplete).toBe(false)
    expect(start.items.every((i) => !i.completed && !i.na)).toBe(true)

    const partial = evaluateVisaChecklist(
      [
        { step: 'medical', label: 'Medical Exam', completed: true, na: false },
        { step: 'biometric', label: 'Biometric', completed: false, na: true },
        { step: 'financial', label: 'Financial', completed: false, na: false },
        { step: 'interview', label: 'Interview', completed: false, na: false },
      ],
      'in_progress'
    )
    expect(partial.progressPct).toBe(50)
    expect(partial.remainingCount).toBe(2)
    expect(partial.isComplete).toBe(false)

    const full = evaluateVisaChecklist(
      [
        { step: 'medical', label: 'Medical Exam', completed: true, na: false },
        { step: 'biometric', label: 'Biometric', completed: false, na: true },
        { step: 'financial', label: 'Financial', completed: true, na: false },
      ],
      'in_progress'
    )
    expect(full.progressPct).toBe(100)
    expect(full.isComplete).toBe(true)
  })

  it('maps DEFERRED, WITHDRAWN, and REJECTED stages distinctly and reads legacy [REJECTION] notes', () => {
    expect(resolveAppStage('DEFERRED')).toBe('deferred')
    expect(resolveAppStage('WITHDRAWN')).toBe('withdrawn')
    expect(resolveAppStage('REJECTED')).toBe('rejected')
    expect(
      resolveRejectionReason({
        rejectionReason: null,
        notes: 'Initial review\n[REJECTION] Insufficient bank balance',
      })
    ).toBe('Insufficient bank balance')
    expect(
      resolveRejectionReason({
        rejectionReason: 'Document mismatch',
        notes: '[REJECTION] Old note',
      })
    ).toBe('Document mismatch')
  })
})
