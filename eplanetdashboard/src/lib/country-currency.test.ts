import { describe, expect, it } from 'vitest'
import { formatCountryTuition, getCountryCurrency } from './country-currency'

describe('country-currency helper', () => {
  it('resolves native tuition currencies for primary study destinations', () => {
    expect(getCountryCurrency({ code: 'UK' })).toEqual({ code: 'GBP', symbol: '£' })
    expect(getCountryCurrency({ code: 'GB' })).toEqual({ code: 'GBP', symbol: '£' })
    expect(getCountryCurrency('United Kingdom')).toEqual({ code: 'GBP', symbol: '£' })
    expect(getCountryCurrency({ code: 'AU' })).toEqual({ code: 'AUD', symbol: 'A$' })
    expect(getCountryCurrency('Australia')).toEqual({ code: 'AUD', symbol: 'A$' })
    expect(getCountryCurrency({ code: 'CA' })).toEqual({ code: 'CAD', symbol: 'C$' })
    expect(getCountryCurrency({ code: 'NZ' })).toEqual({ code: 'NZD', symbol: 'NZ$' })
    expect(getCountryCurrency({ code: 'US' })).toEqual({ code: 'USD', symbol: '$' })
  })

  it('dynamically detects native currencies for newly added countries', () => {
    expect(getCountryCurrency({ code: 'DE', name: 'Germany' }).code).toBe('EUR')
    expect(getCountryCurrency({ code: 'FR', name: 'France' }).code).toBe('EUR')
    expect(getCountryCurrency({ code: 'IE', name: 'Ireland' }).code).toBe('EUR')
    expect(getCountryCurrency({ code: 'JP', name: 'Japan' }).code).toBe('JPY')
    expect(getCountryCurrency({ code: 'KR', name: 'South Korea' }).code).toBe('KRW')
    expect(getCountryCurrency({ code: 'DK', name: 'Denmark' }).code).toBe('DKK')
    expect(getCountryCurrency('Unknown Country').code).toBe('USD')
  })

  it('formats tuition amounts cleanly in each destination native currency', () => {
    expect(formatCountryTuition(15000, 'United Kingdom')).toBe('£15,000')
    expect(formatCountryTuition(24000, 'Australia')).toBe('A$24,000')
    expect(formatCountryTuition(22000, 'Canada')).toBe('C$22,000')
    expect(formatCountryTuition(18500, 'New Zealand')).toBe('NZ$18,500')
    expect(formatCountryTuition(30000, 'United States')).toBe('$30,000')
    expect(formatCountryTuition(12000, { code: 'DE' })).toBe('€12,000')
    expect(formatCountryTuition(900000, { code: 'JP' })).toBe('¥900,000')
    expect(formatCountryTuition(85000, { code: 'DK' })).toBe('DKK 85,000')
  })
})
