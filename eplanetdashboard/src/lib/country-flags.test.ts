import { describe, expect, it } from 'vitest'
import { FALLBACK_FLAG, getCountryFlag } from './country-flags'

describe('getCountryFlag', () => {
  it('maps ISO codes including UK and GB to the correct flags', () => {
    expect(getCountryFlag({ code: 'AU' })).toBe('🇦🇺')
    expect(getCountryFlag({ code: 'CA' })).toBe('🇨🇦')
    expect(getCountryFlag({ code: 'NZ' })).toBe('🇳🇿')
    expect(getCountryFlag({ code: 'UK' })).toBe('🇬🇧')
    expect(getCountryFlag({ code: 'GB' })).toBe('🇬🇧')
    expect(getCountryFlag({ code: 'us' })).toBe('🇺🇸')
    expect(getCountryFlag({ code: 'JP' })).toBe('🇯🇵')
    expect(getCountryFlag({ code: 'DE' })).toBe('🇩🇪')
    expect(getCountryFlag({ code: 'KR' })).toBe('🇰🇷')
  })

  it('resolves by country name and preserves existing emoji flags', () => {
    expect(getCountryFlag('United Kingdom')).toBe('🇬🇧')
    expect(getCountryFlag('New Zealand')).toBe('🇳🇿')
    expect(getCountryFlag('United States')).toBe('🇺🇸')
    expect(getCountryFlag({ name: 'Australia', flag: null })).toBe('🇦🇺')
    expect(getCountryFlag({ flag: '🇨🇦', code: 'XX' })).toBe('🇨🇦')
  })

  it('falls back to a globe only when unknown', () => {
    expect(getCountryFlag(null)).toBe(FALLBACK_FLAG)
    expect(getCountryFlag('')).toBe(FALLBACK_FLAG)
    expect(getCountryFlag('Atlantis')).toBe(FALLBACK_FLAG)
    expect(getCountryFlag({ code: 'OTHER', name: 'Other' })).toBe(FALLBACK_FLAG)
    expect(getCountryFlag({ flag: 'https://cdn/flag.png', code: 'AU' })).toBe('🇦🇺')
  })
})
