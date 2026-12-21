import { describe, expect, it } from 'vitest'
import { isStudentIntakeMissing, mergeIntakeOptions } from './lib/intake-options'
import {
  buildAcademicUpdatePayload,
  buildEnglishTestUpdatePayload,
  buildParentsUpdatePayload,
  buildPersonalUpdatePayload,
  buildPreferencesUpdatePayload,
} from './components/section-edit-dialogs'

describe('Phase 2: Intended Intake & Per-Section Profile Partial Updates', () => {
  it('flags consultancy students missing intendedIntake while exempting class-only students', () => {
    expect(isStudentIntakeMissing({ intendedIntake: undefined, isClassOnly: false, leadCategory: 'CONSULTANCY' })).toBe(true)
    expect(isStudentIntakeMissing({ intendedIntake: '  ', isClassOnly: false, leadCategory: 'CONSULTANCY' })).toBe(true)
    expect(isStudentIntakeMissing({ intendedIntake: 'Sep/Oct 2026', isClassOnly: false, leadCategory: 'CONSULTANCY' })).toBe(false)
    expect(isStudentIntakeMissing({ intendedIntake: null, isClassOnly: true, leadCategory: 'CONSULTANCY' })).toBe(false)
    expect(isStudentIntakeMissing({ intendedIntake: null, isClassOnly: false, leadCategory: 'IELTS' })).toBe(false)
    expect(isStudentIntakeMissing({ intendedIntake: null, isClassOnly: false, leadCategory: 'PTE' })).toBe(false)
  })

  it('merges custom intakes deduplicated case-insensitively with default intake options', () => {
    const options = mergeIntakeOptions(['sep/oct 2026', 'Nov 2026', null, ''])
    expect(options).toContain('Sep/Oct 2026')
    expect(options).toContain('Nov 2026')
    expect(options.filter((v) => v.toLowerCase() === 'sep/oct 2026')).toHaveLength(1)
  })

  it('per-section payload builders emit ONLY their own fields and NEVER include notes', () => {
    const personal = buildPersonalUpdatePayload({
      name: 'Aarav Shrestha',
      email: 'aarav@example.com',
      phone: '9841000000',
      dob: '2002-05-10',
      gender: 'male',
      nationality: 'Nepali',
      passportNumber: 'PA12345',
      address: 'Kathmandu',
    })
    expect('notes' in personal).toBe(false)
    expect(Object.keys(personal.academicBackground || {})).toEqual(['gender', 'passportNumber', 'address'])

    const prefs = buildPreferencesUpdatePayload({
      intendedIntake: 'Jan/Feb 2027',
      preferredCountries: ['Australia'],
      preferredLevel: 'master',
      budgetUsd: 25000,
    })
    expect('notes' in prefs).toBe(false)
    expect(prefs.intendedIntake).toBe('Jan/Feb 2027')
    expect(Object.keys(prefs.academicBackground || {})).toEqual([
      'intendedIntake',
      'preferredCountries',
      'preferredLevel',
      'budgetUsd',
    ])

    const acad = buildAcademicUpdatePayload([
      { level: '+2', institution: 'KMC', board: 'NEB', gpaOrPercentage: '3.7', passedYear: '2024' },
    ])
    expect('notes' in acad).toBe(false)
    expect(Object.keys(acad.academicBackground || {})).toEqual(['records'])

    const eng = buildEnglishTestUpdatePayload({
      type: 'IELTS',
      overallScore: 7.0,
      listening: 7.5,
      reading: 7.0,
      writing: 6.5,
      speaking: 7.0,
      testDate: '2026-11-15',
    })
    expect('notes' in eng).toBe(false)
    expect(Object.keys(eng.academicBackground || {})).toEqual(['englishTest'])

    const parents = buildParentsUpdatePayload([
      { id: 'p-1', name: 'Ram', relation: 'father', phone: '9800000000' },
    ])
    expect('notes' in parents).toBe(false)
    expect('academicBackground' in parents).toBe(false)
    expect(Array.isArray(parents.familyBackground?.parents)).toBe(true)
  })
})
