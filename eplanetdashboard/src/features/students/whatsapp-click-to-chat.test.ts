import { describe, it, expect } from 'vitest'
import {
  WHATSAPP_TEMPLATES,
  normalizeWhatsAppPhone,
  buildWhatsAppClickToChatUrl,
  renderWhatsAppTemplate,
  formatWhatsAppInitiatedLogContent,
} from '@/lib/whatsapp'
import { SOURCE_TO_BACKEND } from '@/hooks/use-leads-live'

describe('Phase 2A: Frontend WhatsApp Click-to-Chat Utilities', () => {
  it('normalizes Nepal (+977) local and international phone formats', () => {
    expect(normalizeWhatsAppPhone('9801234567')).toMatchObject({
      valid: true,
      e164: '+9779801234567',
      waDigits: '9779801234567',
      isNepal: true,
    })
    expect(normalizeWhatsAppPhone('0980-123-4567')).toMatchObject({
      valid: true,
      e164: '+9779801234567',
      waDigits: '9779801234567',
      isNepal: true,
    })
    expect(normalizeWhatsAppPhone('+977 974 123 4567')).toMatchObject({
      valid: true,
      e164: '+9779741234567',
      waDigits: '9779741234567',
      isNepal: true,
    })
    expect(normalizeWhatsAppPhone('01-4412345')).toMatchObject({
      valid: true,
      e164: '+97714412345',
      waDigits: '97714412345',
      isNepal: true,
    })
  })

  it('normalizes international E.164 numbers', () => {
    expect(normalizeWhatsAppPhone('+61 412 345 678')).toMatchObject({
      valid: true,
      e164: '+61412345678',
      waDigits: '61412345678',
      isNepal: false,
    })
    expect(normalizeWhatsAppPhone('0044 7700 900123')).toMatchObject({
      valid: true,
      e164: '+447700900123',
      waDigits: '447700900123',
      isNepal: false,
    })
  })

  it('rejects invalid phone numbers without generating a WhatsApp URL', () => {
    for (const invalid of ['', '   ', '12345', '+977 9801', 'abc12345678', '0000000000', null, undefined]) {
      const res = buildWhatsAppClickToChatUrl(invalid, 'Hello')
      expect(res.valid).toBe(false)
      expect(res.url).toBeNull()
      expect(res.error).toBeTruthy()
    }
  })

  it('generates https://wa.me/ URLs with proper special-character encoding', () => {
    const msg = 'Hello Priya & Team!\nDocuments: Passport + IELTS (100%)? #1'
    const res = buildWhatsAppClickToChatUrl('+977 980-123-4567', msg)
    expect(res.valid).toBe(true)
    expect(res.url).toBe(`https://wa.me/9779801234567?text=${encodeURIComponent(msg)}`)
  })

  it('substitutes dynamic student placeholders in templates cleanly', () => {
    const general = WHATSAPP_TEMPLATES.find((t) => t.id === 'general_followup')!
    const rendered = renderWhatsAppTemplate(general.body, { name: 'Aarav Sharma' })
    expect(rendered).toContain('Hello Aarav Sharma, this is E-Planet Consultancy.')
    expect(rendered).not.toContain('{{')

    const update = WHATSAPP_TEMPLATES.find((t) => t.id === 'application_update')!
    const renderedUpdate = renderWhatsAppTemplate(update.body, {
      name: 'Sita Rai',
      country: 'Australia',
      intake: 'July 2027',
    })
    expect(renderedUpdate).toContain('Australia')
    expect(renderedUpdate).toContain('July 2027')
    expect(renderedUpdate).not.toContain('{{')

    // Missing optional fields fall back gracefully without leaking {{...}}
    const fallback = renderWhatsAppTemplate(update.body, {})
    expect(fallback).toContain('Hello Student')
    expect(fallback).not.toContain('{{')
  })

  it('formats Click-to-Chat log content as initiated (not delivered/read)', () => {
    const content = formatWhatsAppInitiatedLogContent('  Hello Aarav, following up.  ')
    expect(content).toBe('[WhatsApp Click-to-Chat initiated]\nHello Aarav, following up.')
    expect(content.toLowerCase()).not.toContain('delivered')
  })

  it('supports whatsapp in LeadSource backend mapping without altering existing sources', () => {
    expect(SOURCE_TO_BACKEND.whatsapp).toBe('WHATSAPP')
    expect(SOURCE_TO_BACKEND.facebook).toBe('FACEBOOK')
    expect(SOURCE_TO_BACKEND.instagram).toBe('INSTAGRAM')
    expect(SOURCE_TO_BACKEND.website).toBe('WEBSITE')
  })

  it('renders Fee Reminder WhatsApp template with dynamic amount tokens and wa.me URL', () => {
    const feeTpl = WHATSAPP_TEMPLATES.find((t) => t.id === 'fee_reminder')
    expect(feeTpl).toBeDefined()

    const rendered = renderWhatsAppTemplate(feeTpl!.body, {
      name: 'Rohan Thapa',
      feeType: 'IELTS Class',
      currency: 'NPR',
      dueAmount: 15000,
      paidAmount: 10000,
      totalAmount: 25000,
    })
    expect(rendered).toContain('Rohan Thapa')
    expect(rendered).toContain('IELTS Class')
    expect(rendered).toContain('NPR 15,000')
    expect(rendered).toContain('NPR 25,000')
    expect(rendered).toContain('NPR 10,000')
    expect(rendered).not.toContain('{{')

    const wa = buildWhatsAppClickToChatUrl('9841234567', rendered)
    expect(wa.valid).toBe(true)
    expect(wa.url).toContain('https://wa.me/9779841234567?text=')
    expect(wa.url).toContain(encodeURIComponent('NPR 15,000'))
  })
})
