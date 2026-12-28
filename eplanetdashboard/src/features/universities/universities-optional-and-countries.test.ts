import { describe, expect, it } from 'vitest'
import { normalizeUniversityWebsite, parseUniversityFormValues } from './components/university-dialog'
import { formatUniversityAcceptanceRate, formatUniversityRanking } from './components/university-columns'
import { adaptApiUniversity } from './universities-page'

describe('Issue 2 — University Ranking & Acceptance Rate Optional on Frontend', () => {
  it('parseUniversityFormValues allows empty ranking, acceptanceRate, city, and normalizes website URL', () => {
    const parsed = parseUniversityFormValues({
      name: 'University of Malta',
      countryId: 'c-mt',
      city: '',
      website: 'www.um.edu.mt',
      ranking: '',
      acceptanceRate: '   ',
      tuitionFromUsd: '12000',
    })

    expect(parsed.error).toBeNull()
    expect(parsed.values?.city).toBe('')
    expect(parsed.values?.website).toBe('https://www.um.edu.mt')
    expect(parsed.values?.ranking).toBeNull()
    expect(parsed.values?.acceptanceRate).toBeNull()
    expect(parsed.values?.tuitionFromUsd).toBe(12000)

    expect(normalizeUniversityWebsite('')).toBeNull()
    expect(normalizeUniversityWebsite('  https://harvard.edu ')).toBe('https://harvard.edu')
  })

  it('parseUniversityFormValues validates ranking (>= 1) and acceptanceRate (0..100) only when provided', () => {
    const badRank = parseUniversityFormValues({
      name: 'Test Uni',
      countryId: 'c-mt',
      city: 'Msida',
      ranking: '0',
      acceptanceRate: '',
      tuitionFromUsd: '10000',
    })
    expect(badRank.error).toMatch(/ranking/i)

    const badRate = parseUniversityFormValues({
      name: 'Test Uni',
      countryId: 'c-mt',
      city: 'Msida',
      ranking: '',
      acceptanceRate: '105',
      tuitionFromUsd: '10000',
    })
    expect(badRate.error).toMatch(/acceptance rate/i)

    const validProvided = parseUniversityFormValues({
      name: 'Test Uni',
      countryId: 'c-mt',
      city: 'Msida',
      ranking: '42',
      acceptanceRate: '68',
      tuitionFromUsd: '10000',
    })
    expect(validProvided.error).toBeNull()
    expect(validProvided.values?.ranking).toBe(42)
    expect(validProvided.values?.acceptanceRate).toBe(68)
  })

  it('adaptApiUniversity preserves null ranking and acceptanceRate instead of substituting fake 500 or 0', () => {
    const adapted = adaptApiUniversity({
      id: 'uni-malta-1',
      name: 'University of Malta',
      countryId: 'c-mt',
      city: 'Msida',
      ranking: null,
      visaSuccessRate: null,
      isActive: true,
      country: { id: 'c-mt', name: 'Malta', code: 'MT' },
    })

    expect(adapted.ranking).toBeNull()
    expect(adapted.acceptanceRate).toBeNull()
    expect(adapted.flag).toBe('🇲🇹')
  })

  it('formatUniversityRanking and formatUniversityAcceptanceRate display "—" for null/missing values', () => {
    expect(formatUniversityRanking(null)).toBe('—')
    expect(formatUniversityRanking(undefined)).toBe('—')
    expect(formatUniversityRanking(0)).toBe('—')
    expect(formatUniversityRanking(14)).toBe('#14')

    expect(formatUniversityAcceptanceRate(null)).toBe('—')
    expect(formatUniversityAcceptanceRate(undefined)).toBe('—')
    expect(formatUniversityAcceptanceRate(65)).toBe('65%')
    expect(formatUniversityAcceptanceRate(0)).toBe('0%')
  })
})

describe('Issue 3 — University Country Dropdown Destinations & EUR Currency Support', () => {
  it('includes Malta, Cyprus, France, and Spain in default countries catalog with proper flags', async () => {
    const { countries } = await import('@/mock/reference')
    const { getCountryFlag } = await import('@/lib/country-flags')

    const byCode = new Map(countries.map((c) => [c.code, c]))
    expect(byCode.get('MT')?.name).toBe('Malta')
    expect(byCode.get('CY')?.name).toBe('Cyprus')
    expect(byCode.get('FR')?.name).toBe('France')
    expect(byCode.get('ES')?.name).toBe('Spain')

    expect(getCountryFlag({ code: 'MT', name: 'Malta' })).toBe('🇲🇹')
    expect(getCountryFlag({ code: 'MLT', name: 'Malta' })).toBe('🇲🇹')
    expect(getCountryFlag({ code: 'CY', name: 'Cyprus' })).toBe('🇨🇾')
    expect(getCountryFlag({ code: 'CYP', name: 'Cyprus' })).toBe('🇨🇾')
    expect(getCountryFlag({ code: 'FR', name: 'France' })).toBe('🇫🇷')
    expect(getCountryFlag({ code: 'FRA', name: 'France' })).toBe('🇫🇷')
    expect(getCountryFlag({ code: 'ES', name: 'Spain' })).toBe('🇪🇸')
    expect(getCountryFlag({ code: 'ESP', name: 'Spain' })).toBe('🇪🇸')
  })

  it('resolves EUR native currency for Malta, Cyprus, France, and Spain across names, ISO-2, and ISO-3 codes', async () => {
    const { getCountryCurrency, formatCountryTuition } = await import('@/lib/country-currency')

    for (const target of [
      'Malta',
      'Republic of Malta',
      { code: 'MT' },
      { code: 'MLT' },
      'Cyprus',
      'Republic of Cyprus',
      { code: 'CY' },
      { code: 'CYP' },
      'France',
      { code: 'FR' },
      { code: 'FRA' },
      'Spain',
      { code: 'ES' },
      { code: 'ESP' },
    ]) {
      expect(getCountryCurrency(target)).toEqual({ code: 'EUR', symbol: '€' })
    }

    expect(formatCountryTuition(8500, 'Malta')).toBe('€8,500')
    expect(formatCountryTuition(7200, 'Cyprus')).toBe('€7,200')
    expect(formatCountryTuition(11000, 'France')).toBe('€11,000')
    expect(formatCountryTuition(9500, 'Spain')).toBe('€9,500')
  })

  it('UniversityDialog supports inline quick-add country backed by Country table API', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const dialogSrc = fs.readFileSync(
      path.resolve(__dirname, './components/university-dialog.tsx'),
      'utf8'
    )
    expect(dialogSrc).toContain('useCountryOptions')
    expect(dialogSrc).toContain('useCreateCountry')
    expect(dialogSrc).toContain('+ Add Country')
    expect(dialogSrc).toContain('Website URL')
    expect(dialogSrc).toContain('getCountryCurrency')
  })

  it('formats tuition currency dynamically for United States (USD) and Australia (AUD)', async () => {
    const { getCountryCurrency, formatCountryTuition } = await import('@/lib/country-currency')

    expect(getCountryCurrency('United States')).toEqual({ code: 'USD', symbol: '$' })
    expect(formatCountryTuition(25000, 'United States')).toBe('$25,000')
    expect(getCountryCurrency('Australia')).toEqual({ code: 'AUD', symbol: 'A$' })
    expect(formatCountryTuition(25000, 'Australia')).toBe('A$25,000')
  })
})

