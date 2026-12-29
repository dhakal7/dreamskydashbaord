import { describe, expect, it } from 'vitest'
import {
  parsePlacementTuitionInput,
  resolveEffectiveTuitionFee,
} from './edit-placement-dialog'

describe('EditPlacementDialog helpers', () => {
  it('parsePlacementTuitionInput handles empty, valid, and invalid values', () => {
    expect(parsePlacementTuitionInput('')).toEqual({ value: null, error: null })
    expect(parsePlacementTuitionInput('  ')).toEqual({ value: null, error: null })
    expect(parsePlacementTuitionInput('24500.5')).toEqual({ value: 24500.5, error: null })
    expect(parsePlacementTuitionInput('-50').error).toMatch(/non-negative/i)
    expect(parsePlacementTuitionInput('abc').error).toMatch(/non-negative/i)
  })

  it('resolveEffectiveTuitionFee prefers per-student override over master course fee', () => {
    expect(resolveEffectiveTuitionFee(21000, 32000, 0)).toBe(21000)
    expect(resolveEffectiveTuitionFee(0, 32000, 15000)).toBe(0)
    expect(resolveEffectiveTuitionFee(null, 32000, 0)).toBe(32000)
    expect(resolveEffectiveTuitionFee(undefined, null, 0)).toBe(0)
  })
})
