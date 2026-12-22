import dayjs from 'dayjs'
import { formatCountryTuition } from '@/lib/country-currency'
import { getCountryFlag } from '@/lib/country-flags'
import type { ApiQuotation } from '@/api/quotation-api'

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatNpr(amount: number): string {
  return `NPR ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(amount))}`
}

/**
 * Generates a parent-ready, branded A4 side-by-side HTML quotation comparison sheet
 * designed for crisp browser Print / Save as PDF (@media print).
 * Automatically selects A4 Landscape for 3–4 courses and A4 Portrait for 1–2 courses.
 */
export function buildQuotationComparisonHtml(quotation: ApiQuotation): string {
  const items = quotation.items || []
  const isLandscape = items.length >= 3
  const hasAnyNpr = items.some((i) => typeof i.estNprEquivalent === 'number' && i.estNprEquivalent > 0)
  const counselorName = quotation.createdBy
    ? `${quotation.createdBy.firstName || ''} ${quotation.createdBy.lastName || ''}`.trim()
    : 'Counseling Team'
  const counselorEmail = quotation.createdBy?.email || ''
  const createdStr = dayjs(quotation.createdAt).format('MMM D, YYYY')
  const validStr = quotation.validUntil ? dayjs(quotation.validUntil).format('MMM D, YYYY') : 'Subject to university revision'

  const colHeaders = items
    .map((item, idx) => {
      const flag = getCountryFlag({ code: item.countryCode, name: item.countryName })
      const durationLabel = item.durationMonths ? `${item.durationMonths} mos` : ''
      const levelLabel = item.courseLevel ? item.courseLevel.replace(/_/g, ' ') : ''
      const meta = [levelLabel, durationLabel].filter(Boolean).join(' · ')
      return `
        <th>
          <div class="opt-tag">Option ${idx + 1}</div>
          <div class="uni-name">${escapeHtml(flag)} ${escapeHtml(item.universityName)}</div>
          <div class="course-name">${escapeHtml(item.courseName)}</div>
          <div class="course-meta">${escapeHtml(item.countryName)}${meta ? ` · ${escapeHtml(meta)}` : ''}</div>
          <div class="curr-pill">Currency: ${escapeHtml(item.currency)}</div>
        </th>
      `
    })
    .join('')

  const fmtItem = (amount: number, currency: string) => formatCountryTuition(amount, { currency })

  const row = (label: string, renderCell: (item: ApiQuotation['items'][number]) => string, rowClass = '') => `
    <tr class="${rowClass}">
      <td class="row-label">${escapeHtml(label)}</td>
      ${items.map((item) => `<td class="num">${renderCell(item)}</td>`).join('')}
    </tr>
  `

  const fxNoteEntries = quotation.fxRates
    ? Object.entries(quotation.fxRates).map(([code, rate]) => `1 ${escapeHtml(code)} = NPR ${escapeHtml(rate)}`)
    : []

  const disclaimer = quotation.isLocked
    ? `Locked Snapshot Quotation (locked on ${dayjs(quotation.lockedAt || quotation.updatedAt).format('MMM D, YYYY')}). Figures represent the fee structure frozen at issuance.`
    : `Live-Synced Quotation. Tuition fees are linked directly to current Dream Sky course records and remain subject to official university offer letters.`

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Quotation ${escapeHtml(quotation.quoteNumber)} — ${escapeHtml(quotation.studentName)}</title>
  <style>
    @page { size: A4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 0; padding: 20px; background: #f8fafc; }
    .sheet { max-width: ${isLandscape ? '1040px' : '760px'}; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px 28px; box-shadow: 0 4px 20px rgba(15,23,42,0.06); }
    .toolbar { max-width: ${isLandscape ? '1040px' : '760px'}; margin: 0 auto 12px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { background: #1d4ed8; color: #fff; border: none; border-radius: 8px; padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .btn-secondary { background: #fff; color: #334155; border: 1px solid #cbd5e1; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 16px; gap: 16px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; border: 1px solid #e2e8f0; }
    .brand h1 { margin: 0; font-size: 18px; letter-spacing: -0.01em; color: #0f172a; }
    .brand p { margin: 2px 0 0; font-size: 11px; color: #475569; }
    .quote-meta { text-align: right; font-size: 11px; color: #475569; line-height: 1.5; }
    .quote-meta .qnum { font-size: 14px; font-weight: 700; color: #1d4ed8; font-family: monospace; }
    .student-box { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 16px; font-size: 11px; }
    .student-box span { display: block; color: #64748b; text-transform: uppercase; font-size: 9px; font-weight: 700; letter-spacing: 0.04em; }
    .student-box strong { font-size: 12px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; vertical-align: top; }
    thead th { background: #0f172a; color: #fff; text-align: left; }
    thead th:first-child { width: 190px; background: #1e293b; }
    .opt-tag { font-size: 9px; text-transform: uppercase; letter-spacing: 0.06em; color: #93c5fd; font-weight: 700; margin-bottom: 2px; }
    .uni-name { font-size: 13px; font-weight: 700; }
    .course-name { font-size: 11px; color: #e2e8f0; margin-top: 2px; }
    .course-meta { font-size: 10px; color: #cbd5e1; margin-top: 3px; }
    .curr-pill { display: inline-block; margin-top: 5px; background: rgba(255,255,255,0.14); padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; }
    .row-label { font-weight: 600; color: #334155; background: #f8fafc; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .sub-note { display: block; font-size: 10px; color: #64748b; font-weight: 400; margin-top: 1px; }
    .discount { color: #059669; font-weight: 600; }
    .subtotal td { background: #f1f5f9; font-weight: 700; }
    .grand-total td { background: #eff6ff; font-size: 13px; font-weight: 800; color: #1e3a8a; border-top: 2px solid #1d4ed8; }
    .npr-row td { background: #ecfdf5; font-size: 12px; font-weight: 700; color: #065f46; }
    .notes-box { margin-top: 14px; padding: 10px 12px; border-radius: 8px; background: #fffbeb; border: 1px solid #fde68a; font-size: 11px; color: #78350f; }
    .footer { margin-top: 18px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; font-size: 10px; color: #64748b; gap: 16px; }
    .sig { text-align: right; }
    .sig strong { display: block; color: #0f172a; font-size: 11px; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { border: none; box-shadow: none; padding: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn btn-secondary" onclick="window.close()">Close</button>
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <div class="sheet">
    <div class="header">
      <div class="brand">
        <img src="/dreamsky-logo.jpeg" alt="DreamSky Logo" onerror="this.style.display='none'" />
        <div>
          <h1>Dream Sky Education Consultancy</h1>
          <p>Study Abroad Cost Estimate &amp; Side-by-Side Course Comparison</p>
        </div>
      </div>
      <div class="quote-meta">
        <div class="qnum">${escapeHtml(quotation.quoteNumber)}</div>
        <div>Issued: ${escapeHtml(createdStr)}</div>
        <div>Valid Until: ${escapeHtml(validStr)}</div>
        <div>Mode: ${quotation.isLocked ? 'Locked Snapshot' : 'Live Fee Sync'}</div>
      </div>
    </div>

    <div class="student-box">
      <div><span>Prepared For</span><strong>${escapeHtml(quotation.studentName)}</strong></div>
      <div><span>Quotation Title</span><strong>${escapeHtml(quotation.title)}</strong></div>
      <div><span>Intended Intake</span><strong>${escapeHtml(quotation.intake || quotation.student?.intendedIntake || 'Upcoming')}</strong></div>
      <div><span>Options Compared</span><strong>${items.length} Course${items.length === 1 ? '' : 's'}</strong></div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Cost Component</th>
          ${colHeaders}
        </tr>
      </thead>
      <tbody>
        ${row('Gross Tuition Fee', (item) => `${escapeHtml(fmtItem(item.effectiveTuitionFee, item.currency))}<span class="sub-note">${item.isLiveSynced ? 'Live course fee' : quotation.isLocked ? 'Locked snapshot' : 'Custom override'}</span>`)}
        ${row('Scholarship / Discount', (item) =>
          item.scholarshipAmount > 0
            ? `<span class="discount">-${escapeHtml(fmtItem(item.scholarshipAmount, item.currency))}</span>${item.scholarshipLabel ? `<span class="sub-note">${escapeHtml(item.scholarshipLabel)}</span>` : ''}`
            : '—'
        )}
        ${row('Net Tuition Fee', (item) => escapeHtml(fmtItem(item.netTuition, item.currency)), 'subtotal')}
        ${row('Estimated Living Expenses', (item) => item.livingExpenses > 0 ? escapeHtml(fmtItem(item.livingExpenses, item.currency)) : '—')}
        ${row('Application Fee', (item) => item.applicationFee > 0 ? escapeHtml(fmtItem(item.applicationFee, item.currency)) : '—')}
        ${row('Visa Application Fee', (item) => item.visaFee > 0 ? escapeHtml(fmtItem(item.visaFee, item.currency)) : '—')}
        ${row('Health Insurance (OSHC / IHS)', (item) => item.insuranceFee > 0 ? escapeHtml(fmtItem(item.insuranceFee, item.currency)) : '—')}
        ${row('Other Fees', (item) =>
          item.otherFees > 0
            ? `${escapeHtml(fmtItem(item.otherFees, item.currency))}${item.otherFeesLabel ? `<span class="sub-note">${escapeHtml(item.otherFeesLabel)}</span>` : ''}`
            : '—'
        )}
        ${row('Total Estimated Cost', (item) => escapeHtml(fmtItem(item.totalEstimatedCost, item.currency)), 'grand-total')}
        ${hasAnyNpr
          ? row(
              'Est. NPR Equivalent',
              (item) =>
                typeof item.estNprEquivalent === 'number'
                  ? `${escapeHtml(formatNpr(item.estNprEquivalent))}${item.fxRateToNpr && item.currency !== 'NPR' ? `<span class="sub-note">@ 1 ${escapeHtml(item.currency)} = NPR ${escapeHtml(item.fxRateToNpr)}</span>` : ''}`
                  : '—',
              'npr-row'
            )
          : ''}
      </tbody>
    </table>

    ${quotation.notes ? `<div class="notes-box"><strong>Counselor Notes:</strong> ${escapeHtml(quotation.notes)}</div>` : ''}

    <div class="footer">
      <div>
        <div>${escapeHtml(disclaimer)}</div>
        ${fxNoteEntries.length > 0 ? `<div style="margin-top:3px;">Reference FX Rates used: ${fxNoteEntries.join(' · ')}</div>` : ''}
      </div>
      <div class="sig">
        <strong>Prepared by ${escapeHtml(counselorName)}</strong>
        ${counselorEmail ? `<div>${escapeHtml(counselorEmail)}</div>` : ''}
        <div>Dream Sky Education Consultancy</div>
      </div>
    </div>
  </div>
</body>
</html>`
}

export function openQuotationPrintWindow(quotation: ApiQuotation): boolean {
  const html = buildQuotationComparisonHtml(quotation)
  const win = window.open('', '_blank', 'width=1120,height=820')
  if (!win) return false
  win.document.open()
  win.document.write(html)
  win.document.close()
  return true
}
