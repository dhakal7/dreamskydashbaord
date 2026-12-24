/**
 * whatsapp.ts — WhatsApp Click-to-Chat URL Builder, Phone Normalizer & Message Templates
 *
 * Uses official https://wa.me/ Click-to-Chat links only (no Cloud API / no automatic delivery).
 * Mirrors backend Consultancy backend/dream-sky/src/utils/phone.util.js validation rules.
 */

const ALLOWED_PHONE_CHARS_RE = /^[+\d\s().-]+$/
const NEPAL_MOBILE_RE = /^(98|97|96)\d{8}$/
const NEPAL_LANDLINE_RE = /^[1-9]\d{6,8}$/
const ALL_ZEROS_RE = /^0+$/

export interface NormalizedPhoneResult {
  valid: boolean
  e164: string | null
  waDigits: string | null
  isNepal: boolean
  error: string | null
}

export interface WhatsAppUrlResult {
  valid: boolean
  url: string | null
  e164: string | null
  waDigits: string | null
  error: string | null
}

export interface WhatsAppTemplateContext {
  name?: string | null
  country?: string | null
  intake?: string | null
  counselor?: string | null
  feeType?: string | null
  currency?: string | null
  amount?: number | string | null
  dueAmount?: number | string | null
  paidAmount?: number | string | null
  totalAmount?: number | string | null
  dueDate?: string | null
}

export interface WhatsAppTemplate {
  id: string
  label: string
  description: string
  body: string
}

export const WHATSAPP_TEMPLATES: readonly WhatsAppTemplate[] = [
  {
    id: 'general_followup',
    label: 'General Follow-up',
    description: 'Check in on a study abroad inquiry',
    body: 'Hello {{name}}, this is E-Planet Consultancy. We are following up regarding your study abroad inquiry. Please let us know when you are available to discuss your plans.',
  },
  {
    id: 'document_reminder',
    label: 'Document Reminder',
    description: 'Remind student about required application documents',
    body: 'Hello {{name}}, this is E-Planet Consultancy. We would like to remind you about the documents required for your application. Please contact us if you need any assistance.',
  },
  {
    id: 'counseling_followup',
    label: 'Counseling Follow-up',
    description: 'Offer guidance on available study options',
    body: 'Hello {{name}}, thank you for your interest in studying abroad. We would be happy to guide you through the available options.',
  },
  {
    id: 'application_update',
    label: 'Application & Intake Update',
    description: 'Follow up with destination country & intake details',
    body: 'Hello {{name}}, this is E-Planet Consultancy. We wanted to check in regarding your {{country}} study plans for the {{intake}} intake. Please let us know a good time to connect.',
  },
  {
    id: 'fee_reminder',
    label: 'Fee Reminder',
    description: 'Send a payment reminder with live due, paid, and total amounts',
    body: 'Hello {{name}}, this is a friendly reminder from E-Planet Consultancy regarding your pending {{feeType}} fee of {{dueAmount}} (Total: {{totalAmount}}, Paid: {{paidAmount}}). Please let us know if you have any questions or once the payment is arranged. Thank you!',
  },
  {
    id: 'custom',
    label: 'Custom Message',
    description: 'Write a personalized message from scratch',
    body: 'Hello {{name}}, ',
  },
] as const

/**
 * Normalizes Nepal (+977) and international E.164 phone numbers.
 * Rejects invalid, incomplete, or non-phone strings.
 */
export function normalizeWhatsAppPhone(
  rawPhone: string | null | undefined,
  options: { defaultCountryCode?: string } = {}
): NormalizedPhoneResult {
  const defaultCountryCode = String(options.defaultCountryCode || '977').replace(/\D/g, '') || '977'

  if (typeof rawPhone !== 'string' || !rawPhone.trim()) {
    return { valid: false, e164: null, waDigits: null, isNepal: false, error: 'Phone number is required.' }
  }

  const trimmed = rawPhone.trim()

  if (!ALLOWED_PHONE_CHARS_RE.test(trimmed) || trimmed.indexOf('+', 1) !== -1) {
    return {
      valid: false,
      e164: null,
      waDigits: null,
      isNepal: false,
      error: 'Phone number contains invalid characters.',
    }
  }

  const hasPlus = trimmed.startsWith('+')
  const hasDoubleZero = !hasPlus && trimmed.startsWith('00')
  const digitsOnly = trimmed.replace(/\D/g, '')

  if (!digitsOnly || ALL_ZEROS_RE.test(digitsOnly)) {
    return { valid: false, e164: null, waDigits: null, isNepal: false, error: 'Phone number is invalid.' }
  }

  const internationalDigits = hasDoubleZero ? digitsOnly.slice(2) : digitsOnly
  const isExplicitInternational = hasPlus || hasDoubleZero

  // Case 1: Explicit or implicit Nepal (+977)
  if (
    (isExplicitInternational && internationalDigits.startsWith('977')) ||
    (!isExplicitInternational && digitsOnly.startsWith('977') && digitsOnly.length >= 11)
  ) {
    let national = internationalDigits.slice(3)
    if (national.startsWith('0')) {
      national = national.slice(1)
    }
    if (NEPAL_MOBILE_RE.test(national) || NEPAL_LANDLINE_RE.test(national)) {
      const waDigits = `977${national}`
      return { valid: true, e164: `+${waDigits}`, waDigits, isNepal: true, error: null }
    }
    return {
      valid: false,
      e164: null,
      waDigits: null,
      isNepal: true,
      error: 'Incomplete or invalid Nepal (+977) phone number.',
    }
  }

  // Case 2: Explicit international E.164 (+CC... or 00CC...)
  if (isExplicitInternational) {
    if (internationalDigits.startsWith('0')) {
      return {
        valid: false,
        e164: null,
        waDigits: null,
        isNepal: false,
        error: 'International phone number cannot start with 0 after the country code prefix.',
      }
    }
    if (internationalDigits.length < 8 || internationalDigits.length > 15) {
      return {
        valid: false,
        e164: null,
        waDigits: null,
        isNepal: false,
        error: 'International phone number must be between 8 and 15 digits (E.164).',
      }
    }
    return {
      valid: true,
      e164: `+${internationalDigits}`,
      waDigits: internationalDigits,
      isNepal: false,
      error: null,
    }
  }

  // Case 3: Local Nepal number without country code
  if (defaultCountryCode === '977') {
    if (NEPAL_MOBILE_RE.test(digitsOnly)) {
      const waDigits = `977${digitsOnly}`
      return { valid: true, e164: `+${waDigits}`, waDigits, isNepal: true, error: null }
    }
    if (digitsOnly.length === 11 && digitsOnly.startsWith('0') && NEPAL_MOBILE_RE.test(digitsOnly.slice(1))) {
      const waDigits = `977${digitsOnly.slice(1)}`
      return { valid: true, e164: `+${waDigits}`, waDigits, isNepal: true, error: null }
    }
    if (digitsOnly.startsWith('0') && digitsOnly.length >= 8 && digitsOnly.length <= 10) {
      const national = digitsOnly.slice(1)
      if (NEPAL_LANDLINE_RE.test(national)) {
        const waDigits = `977${national}`
        return { valid: true, e164: `+${waDigits}`, waDigits, isNepal: true, error: null }
      }
    }
  }

  // Case 4: Bare international E.164 digits without '+' (11–15 digits)
  if (!digitsOnly.startsWith('0') && digitsOnly.length >= 11 && digitsOnly.length <= 15) {
    return {
      valid: true,
      e164: `+${digitsOnly}`,
      waDigits: digitsOnly,
      isNepal: false,
      error: null,
    }
  }

  return {
    valid: false,
    e164: null,
    waDigits: null,
    isNepal: false,
    error: 'Invalid or incomplete phone number. Use a valid Nepal number (e.g. 98XXXXXXXX) or include a country code (e.g. +61...).',
  }
}

/**
 * Generates a validated https://wa.me/<digits>?text=<encoded> Click-to-Chat URL.
 * Never silently generates a URL for an invalid phone number.
 */
export function buildWhatsAppClickToChatUrl(
  rawPhone: string | null | undefined,
  message = '',
  options: { defaultCountryCode?: string } = {}
): WhatsAppUrlResult {
  const normalized = normalizeWhatsAppPhone(rawPhone, options)
  if (!normalized.valid || !normalized.waDigits) {
    return {
      valid: false,
      url: null,
      e164: null,
      waDigits: null,
      error: normalized.error || 'Invalid phone number for WhatsApp.',
    }
  }

  const baseUrl = `https://wa.me/${normalized.waDigits}`
  const trimmed = typeof message === 'string' ? message.trim() : ''
  const url = trimmed ? `${baseUrl}?text=${encodeURIComponent(trimmed)}` : baseUrl

  return {
    valid: true,
    url,
    e164: normalized.e164,
    waDigits: normalized.waDigits,
    error: null,
  }
}

function formatMoneyToken(value: number | string | null | undefined, currency: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `${currency} ${value.toLocaleString('en-US')}`
  }
  if (typeof value === 'string' && value.trim()) {
    const num = Number(value.replace(/,/g, '').trim())
    if (Number.isFinite(num)) {
      return `${currency} ${num.toLocaleString('en-US')}`
    }
    return value.trim()
  }
  return `${currency} 0`
}

/**
 * Substitutes dynamic student & fee placeholders ({{name}}, {{firstName}}, {{country}},
 * {{intake}}, {{counselor}}, {{feeType}}, {{amount}}, {{dueAmount}}, {{paidAmount}},
 * {{totalAmount}}, {{dueDate}}).
 */
export function renderWhatsAppTemplate(templateBody: string, context: WhatsAppTemplateContext = {}): string {
  const fullName = context.name?.trim() || 'Student'
  const firstName = fullName.split(/\s+/)[0] || fullName
  const country = context.country?.trim() || 'study abroad'
  const intake = context.intake?.trim() || 'upcoming'
  const counselor = context.counselor?.trim() || 'our counseling team'
  const currency = context.currency?.trim() || 'NPR'
  const feeType = context.feeType?.trim() || 'consultancy'
  const dueAmount = formatMoneyToken(context.dueAmount ?? context.amount, currency)
  const amount = formatMoneyToken(context.amount ?? context.dueAmount, currency)
  const paidAmount = formatMoneyToken(context.paidAmount, currency)
  const totalAmount = formatMoneyToken(context.totalAmount, currency)
  const dueDate = context.dueDate?.trim() || 'soon'

  return templateBody
    .replace(/\{\{\s*name\s*\}\}/gi, fullName)
    .replace(/\{\{\s*firstName\s*\}\}/gi, firstName)
    .replace(/\{\{\s*country\s*\}\}/gi, country)
    .replace(/\{\{\s*intake\s*\}\}/gi, intake)
    .replace(/\{\{\s*counselor\s*\}\}/gi, counselor)
    .replace(/\{\{\s*feeType\s*\}\}/gi, feeType)
    .replace(/\{\{\s*dueAmount\s*\}\}/gi, dueAmount)
    .replace(/\{\{\s*paidAmount\s*\}\}/gi, paidAmount)
    .replace(/\{\{\s*totalAmount\s*\}\}/gi, totalAmount)
    .replace(/\{\{\s*amount\s*\}\}/gi, amount)
    .replace(/\{\{\s*dueDate\s*\}\}/gi, dueDate)
}

/**
 * Formats CommunicationLog content so CRM records clearly reflect an initiated Click-to-Chat
 * action rather than confirmed WhatsApp Cloud API delivery/read status.
 */
export function formatWhatsAppInitiatedLogContent(message: string): string {
  const trimmed = message.trim()
  return `[WhatsApp Click-to-Chat initiated]\n${trimmed}`
}
