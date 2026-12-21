import type { ApiTestBooking } from '@/api/test-booking-api'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function buildTestBookingReceiptHtml(booking: Pick<
  ApiTestBooking,
  | 'receiptNumber'
  | 'candidateName'
  | 'candidatePhone'
  | 'candidateEmail'
  | 'candidateType'
  | 'testType'
  | 'testFormat'
  | 'testProvider'
  | 'testDate'
  | 'examTime'
  | 'testCenter'
  | 'passportNumber'
  | 'feeAmount'
  | 'paidAmount'
  | 'paidToTestCenter'
  | 'testCenterPaymentRef'
  | 'currency'
  | 'paymentMethod'
  | 'notes'
>): string {
  const fee = Number(booking.feeAmount || 0)
  const paid = Number(booking.paidAmount || 0)
  const due = Math.max(0, fee - paid)
  const currency = escapeHtml(booking.currency || 'NPR')
  const receiptNo = escapeHtml(booking.receiptNumber || 'PENDING')
  const statusLabel = paid <= 0 ? 'UNPAID' : due <= 0 ? 'PAID IN FULL' : 'PARTIAL PAYMENT'
  const studentPaidLabel = paid <= 0 ? 'No (Unpaid)' : due <= 0 ? 'Yes (Paid in Full)' : `Partial (${currency} ${due.toLocaleString()} due)`
  const centerPaidLabel = booking.paidToTestCenter
    ? `Yes${booking.testCenterPaymentRef ? ` (Ref: ${escapeHtml(booking.testCenterPaymentRef)})` : ''}`
    : 'No (Pending Settlement)'
  const testDateText = booking.testDate ? new Date(booking.testDate).toLocaleDateString() : '—'
  const examTimeText = booking.examTime ? escapeHtml(booking.examTime) : '—'

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Test Booking Receipt ${receiptNo}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; padding: 32px; background: #fff; }
    .card { max-width: 680px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 20px; }
    .brand { font-size: 18px; font-weight: 800; letter-spacing: 0.03em; }
    .sub { font-size: 12px; color: #475569; margin-top: 4px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #eff6ff; color: #1d4ed8; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 24px; margin-bottom: 20px; font-size: 13px; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
    .val { font-weight: 600; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    th { background: #f8fafc; font-size: 11px; text-transform: uppercase; color: #475569; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .total { font-weight: 700; background: #f8fafc; }
    .footer { margin-top: 24px; font-size: 11px; color: #64748b; text-align: center; }
    @media print { body { padding: 0; } .card { border: none; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <div class="brand">DREAM SKY EDUCATION CONSULTANCY</div>
        <div class="sub">Official ${escapeHtml(booking.testType)} Test Booking Receipt (Self-Contained Test Fee Ledger)</div>
      </div>
      <div style="text-align:right">
        <div class="badge">${statusLabel}</div>
        <div class="sub" style="margin-top:6px">Receipt #${receiptNo}</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <div class="label">Candidate Name</div>
        <div class="val">${escapeHtml(booking.candidateName)} (${escapeHtml(booking.candidateType)})</div>
      </div>
      <div>
        <div class="label">Phone</div>
        <div class="val">${escapeHtml(booking.candidatePhone || '—')}</div>
      </div>
      <div>
        <div class="label">Test &amp; Format</div>
        <div class="val">${escapeHtml(booking.testType)}${booking.testFormat ? ` — ${escapeHtml(booking.testFormat)}` : ''}</div>
      </div>
      <div>
        <div class="label">Exam Date &amp; Time</div>
        <div class="val">${escapeHtml(testDateText)}${booking.examTime ? ` · ${examTimeText}` : ''}</div>
      </div>
      <div>
        <div class="label">Exam Venue</div>
        <div class="val">${escapeHtml(booking.testCenter || '—')}${booking.testProvider ? ` (${escapeHtml(booking.testProvider)})` : ''}</div>
      </div>
      <div>
        <div class="label">Paid by Student</div>
        <div class="val">${studentPaidLabel}</div>
      </div>
      <div>
        <div class="label">Paid to Test Center</div>
        <div class="val">${centerPaidLabel}</div>
      </div>
      <div>
        <div class="label">Passport No.</div>
        <div class="val">${escapeHtml(booking.passportNumber || '—')}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(booking.testType)} Exam Registration Fee</td>
          <td class="num">${currency} ${fee.toLocaleString()}</td>
        </tr>
        <tr>
          <td>Paid (${escapeHtml(booking.paymentMethod || 'CASH')})</td>
          <td class="num">${currency} ${paid.toLocaleString()}</td>
        </tr>
        <tr class="total">
          <td>Balance Due</td>
          <td class="num">${currency} ${due.toLocaleString()}</td>
        </tr>
      </tbody>
    </table>

    ${booking.notes ? `<p style="font-size:12px;color:#475569;margin-top:16px"><strong>Notes:</strong> ${escapeHtml(booking.notes)}</p>` : ''}

    <div class="footer">
      Generated by DreamSky CRM · Test booking fees are maintained separately from the main consultancy Fees Ledger.
    </div>
  </div>
</body>
</html>`
}

export function printTestBookingReceipt(booking: ApiTestBooking): void {
  const html = buildTestBookingReceiptHtml(booking)
  const popup = window.open('', '_blank', 'width=760,height=640')
  if (!popup) return
  popup.document.write(html)
  popup.document.close()
  popup.focus()
  popup.print()
}
