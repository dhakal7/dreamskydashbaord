/**
 * Shared country flag helper.
 * Resolves a flag emoji from an ISO-2 code, a country name, or an existing emoji.
 * `UK` and `GB` both map to 🇬🇧. Falls back to 🌐 only when unknown.
 */

export const FALLBACK_FLAG = '🌐'

const CODE_ALIASES: Record<string, string> = {
  UK: 'GB',
  GBR: 'GB',
  AUS: 'AU',
  CAN: 'CA',
  NZL: 'NZ',
  USA: 'US',
  MLT: 'MT',
  CYP: 'CY',
  FRA: 'FR',
  ESP: 'ES',
  DEU: 'DE',
  IRL: 'IE',
  ITA: 'IT',
  NLD: 'NL',
  PRT: 'PT',
  FIN: 'FI',
  DNK: 'DK',
  SWE: 'SE',
  NOR: 'NO',
  JPN: 'JP',
  KOR: 'KR',
  ARE: 'AE',
}

const NAME_TO_CODE: Record<string, string> = {
  'australia': 'AU',
  'canada': 'CA',
  'new zealand': 'NZ',
  'united kingdom': 'GB',
  'uk': 'GB',
  'great britain': 'GB',
  'britain': 'GB',
  'england': 'GB',
  'united states': 'US',
  'united states of america': 'US',
  'usa': 'US',
  'us': 'US',
  'ireland': 'IE',
  'germany': 'DE',
  'france': 'FR',
  'netherlands': 'NL',
  'japan': 'JP',
  'south korea': 'KR',
  'korea': 'KR',
  'denmark': 'DK',
  'sweden': 'SE',
  'finland': 'FI',
  'norway': 'NO',
  'cyprus': 'CY',
  'republic of cyprus': 'CY',
  'malta': 'MT',
  'republic of malta': 'MT',
  'dubai': 'AE',
  'uae': 'AE',
  'united arab emirates': 'AE',
  'india': 'IN',
  'nepal': 'NP',
  'italy': 'IT',
  'spain': 'ES',
  'switzerland': 'CH',
  'austria': 'AT',
  'belgium': 'BE',
  'poland': 'PL',
  'portugal': 'PT',
  'hungary': 'HU',
  'singapore': 'SG',
  'malaysia': 'MY',
  'china': 'CN',
  'thailand': 'TH',
  'czech republic': 'CZ',
  'czechia': 'CZ',
  'estonia': 'EE',
  'latvia': 'LV',
  'lithuania': 'LT',
  'europe': 'EU',
}

function codeToEmoji(code: string): string | null {
  const upper = code.trim().toUpperCase()
  const resolved = CODE_ALIASES[upper] ?? upper
  if (!/^[A-Z]{2}$/.test(resolved)) return null
  return String.fromCodePoint(...[...resolved].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))
}

/** Returns true when the string already contains a regional-indicator flag emoji. */
function isFlagEmoji(value: string): boolean {
  return /\p{Regional_Indicator}{2}/u.test(value)
}

export function getCountryFlag(input?: { code?: string | null; name?: string | null; flag?: string | null } | string | null): string {
  if (!input) return FALLBACK_FLAG

  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) return FALLBACK_FLAG
    if (isFlagEmoji(trimmed)) return trimmed
    const byName = NAME_TO_CODE[trimmed.toLowerCase()]
    if (byName) return codeToEmoji(byName) ?? FALLBACK_FLAG
    return codeToEmoji(trimmed) ?? FALLBACK_FLAG
  }

  if (input.flag && isFlagEmoji(input.flag)) return input.flag.trim()
  if (input.code) {
    const byCode = codeToEmoji(input.code)
    if (byCode) return byCode
  }
  if (input.name) {
    const byName = NAME_TO_CODE[input.name.trim().toLowerCase()]
    if (byName) return codeToEmoji(byName) ?? FALLBACK_FLAG
  }
  return FALLBACK_FLAG
}
