/**
 * Shared dynamic country-to-currency helper for tuition fees (Countries & Applications).
 * Note: Local Fees & Payments remain in NPR and do NOT use this helper.
 */

export interface CurrencyInfo {
  code: string
  symbol: string
  /** Whether to insert a space between the symbol/prefix and the number (e.g. "DKK 15,000" vs "£15,000"). */
  spaceAfterSymbol?: boolean
}

const CURRENCIES: Record<string, CurrencyInfo> = {
  GBP: { code: 'GBP', symbol: '£' },
  AUD: { code: 'AUD', symbol: 'A$' },
  CAD: { code: 'CAD', symbol: 'C$' },
  NZD: { code: 'NZD', symbol: 'NZ$' },
  USD: { code: 'USD', symbol: '$' },
  EUR: { code: 'EUR', symbol: '€' },
  JPY: { code: 'JPY', symbol: '¥' },
  KRW: { code: 'KRW', symbol: '₩' },
  DKK: { code: 'DKK', symbol: 'DKK', spaceAfterSymbol: true },
  SEK: { code: 'SEK', symbol: 'SEK', spaceAfterSymbol: true },
  NOK: { code: 'NOK', symbol: 'NOK', spaceAfterSymbol: true },
  CHF: { code: 'CHF', symbol: 'CHF', spaceAfterSymbol: true },
  PLN: { code: 'PLN', symbol: 'PLN', spaceAfterSymbol: true },
  CZK: { code: 'CZK', symbol: 'CZK', spaceAfterSymbol: true },
  HUF: { code: 'HUF', symbol: 'HUF', spaceAfterSymbol: true },
  SGD: { code: 'SGD', symbol: 'S$' },
  MYR: { code: 'MYR', symbol: 'RM', spaceAfterSymbol: true },
  AED: { code: 'AED', symbol: 'AED', spaceAfterSymbol: true },
  CNY: { code: 'CNY', symbol: '¥' },
  THB: { code: 'THB', symbol: '฿' },
  INR: { code: 'INR', symbol: '₹' },
  NPR: { code: 'NPR', symbol: 'NPR', spaceAfterSymbol: true },
}

const CODE_TO_CURRENCY: Record<string, string> = {
  GB: 'GBP',
  UK: 'GBP',
  GBR: 'GBP',
  AU: 'AUD',
  AUS: 'AUD',
  CA: 'CAD',
  CAN: 'CAD',
  NZ: 'NZD',
  NZL: 'NZD',
  US: 'USD',
  USA: 'USD',
  // Eurozone (ISO-2 & ISO-3)
  DE: 'EUR',
  DEU: 'EUR',
  FR: 'EUR',
  FRA: 'EUR',
  IE: 'EUR',
  IRL: 'EUR',
  NL: 'EUR',
  NLD: 'EUR',
  IT: 'EUR',
  ITA: 'EUR',
  ES: 'EUR',
  ESP: 'EUR',
  AT: 'EUR',
  AUT: 'EUR',
  BE: 'EUR',
  BEL: 'EUR',
  FI: 'EUR',
  FIN: 'EUR',
  PT: 'EUR',
  PRT: 'EUR',
  CY: 'EUR',
  CYP: 'EUR',
  MT: 'EUR',
  MLT: 'EUR',
  EE: 'EUR',
  EST: 'EUR',
  LV: 'EUR',
  LVA: 'EUR',
  LT: 'EUR',
  LTU: 'EUR',
  GR: 'EUR',
  GRC: 'EUR',
  LU: 'EUR',
  LUX: 'EUR',
  SK: 'EUR',
  SVK: 'EUR',
  SI: 'EUR',
  SVN: 'EUR',
  HR: 'EUR',
  HRV: 'EUR',
  EU: 'EUR',
  // Asia-Pacific & Europe non-Euro
  JP: 'JPY',
  JPN: 'JPY',
  KR: 'KRW',
  KOR: 'KRW',
  DK: 'DKK',
  DNK: 'DKK',
  SE: 'SEK',
  SWE: 'SEK',
  NO: 'NOK',
  NOR: 'NOK',
  CH: 'CHF',
  CHE: 'CHF',
  PL: 'PLN',
  POL: 'PLN',
  CZ: 'CZK',
  CZE: 'CZK',
  HU: 'HUF',
  HUN: 'HUF',
  SG: 'SGD',
  SGP: 'SGD',
  MY: 'MYR',
  MYS: 'MYR',
  AE: 'AED',
  ARE: 'AED',
  CN: 'CNY',
  CHN: 'CNY',
  TH: 'THB',
  THA: 'THB',
  IN: 'INR',
  IND: 'INR',
  NP: 'NPR',
  NPL: 'NPR',
}

const NAME_TO_CURRENCY: Record<string, string> = {
  'united kingdom': 'GBP',
  'uk': 'GBP',
  'great britain': 'GBP',
  'britain': 'GBP',
  'england': 'GBP',
  'australia': 'AUD',
  'canada': 'CAD',
  'new zealand': 'NZD',
  'united states': 'USD',
  'united states of america': 'USD',
  'usa': 'USD',
  'us': 'USD',
  'germany': 'EUR',
  'france': 'EUR',
  'ireland': 'EUR',
  'netherlands': 'EUR',
  'italy': 'EUR',
  'spain': 'EUR',
  'austria': 'EUR',
  'belgium': 'EUR',
  'finland': 'EUR',
  'portugal': 'EUR',
  'cyprus': 'EUR',
  'republic of cyprus': 'EUR',
  'malta': 'EUR',
  'republic of malta': 'EUR',
  'estonia': 'EUR',
  'latvia': 'EUR',
  'lithuania': 'EUR',
  'greece': 'EUR',
  'luxembourg': 'EUR',
  'slovakia': 'EUR',
  'slovenia': 'EUR',
  'croatia': 'EUR',
  'europe': 'EUR',
  'japan': 'JPY',
  'south korea': 'KRW',
  'korea': 'KRW',
  'denmark': 'DKK',
  'sweden': 'SEK',
  'norway': 'NOK',
  'switzerland': 'CHF',
  'poland': 'PLN',
  'czech republic': 'CZK',
  'czechia': 'CZK',
  'hungary': 'HUF',
  'singapore': 'SGD',
  'malaysia': 'MYR',
  'dubai': 'AED',
  'uae': 'AED',
  'united arab emirates': 'AED',
  'china': 'CNY',
  'thailand': 'THB',
  'india': 'INR',
  'nepal': 'NPR',
}

export const DEFAULT_TUITION_CURRENCY: CurrencyInfo = CURRENCIES.USD

export type CountryCurrencyInput =
  | { code?: string | null; name?: string | null; currency?: string | null }
  | string
  | null
  | undefined

export function getCountryCurrency(input?: CountryCurrencyInput): CurrencyInfo {
  if (!input) return DEFAULT_TUITION_CURRENCY

  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) return DEFAULT_TUITION_CURRENCY
    const byName = NAME_TO_CURRENCY[trimmed.toLowerCase()]
    if (byName && CURRENCIES[byName]) return CURRENCIES[byName]
    const byCode = CODE_TO_CURRENCY[trimmed.toUpperCase()]
    if (byCode && CURRENCIES[byCode]) return CURRENCIES[byCode]
    return DEFAULT_TUITION_CURRENCY
  }

  if (input.currency) {
    const explicit = input.currency.trim().toUpperCase()
    if (CURRENCIES[explicit]) return CURRENCIES[explicit]
    if (/^[A-Z]{3}$/.test(explicit)) {
      return { code: explicit, symbol: explicit, spaceAfterSymbol: true }
    }
  }

  if (input.code) {
    const byCode = CODE_TO_CURRENCY[input.code.trim().toUpperCase()]
    if (byCode && CURRENCIES[byCode]) return CURRENCIES[byCode]
  }

  if (input.name) {
    const byName = NAME_TO_CURRENCY[input.name.trim().toLowerCase()]
    if (byName && CURRENCIES[byName]) return CURRENCIES[byName]
  }

  return DEFAULT_TUITION_CURRENCY
}

export function formatCountryTuition(amount: number, input?: CountryCurrencyInput): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0
  const info = getCountryCurrency(input)
  const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(safeAmount)
  return info.spaceAfterSymbol ? `${info.symbol} ${formatted}` : `${info.symbol}${formatted}`
}
