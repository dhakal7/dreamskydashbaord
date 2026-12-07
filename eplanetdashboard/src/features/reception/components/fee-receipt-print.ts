import dayjs from 'dayjs'
import { toast } from 'sonner'

export interface PrintableFeeReceiptInput {
  receiptNumber?: string | null
  studentName: string
  studentEmail?: string | null
  studentPhone?: string | null
  feeCategory: string
  currency?: string
  amountPaidNow: number
  totalFee: number
  totalPaidToDate: number
  dueAmount: number
  paymentMethod?: string | null
  paidAt?: string | null
  notes?: string | null
  status?: string | null
  issuedBy?: string | null
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function buildFeeReceiptHtml(input: PrintableFeeReceiptInput): string {
  const currency = input.currency || 'NPR'
  const receiptNo = input.receiptNumber ? `#${input.receiptNumber}` : `#DS-${dayjs(input.paidAt || undefined).format('YYYYMMDD')}`
  const paidDate = input.paidAt ? dayjs(input.paidAt).format('MMM D, YYYY h:mm A') : dayjs().format('MMM D, YYYY h:mm A')
  const methodLabel = (input.paymentMethod || 'CASH').replace(/_/g, ' ')
  const statusLabel =
    input.dueAmount <= 0
      ? 'PAID IN FULL'
      : input.totalPaidToDate > 0
        ? 'PARTIAL PAYMENT'
        : 'PENDING'

  const logoSrc = typeof window !== 'undefined' ? `${window.location.origin}/dreamsky-logo.jpeg` : '/dreamsky-logo.jpeg'

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Fee Receipt ${escapeHtml(receiptNo)} — DreamSky Education Consultancy</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      background: #f8fafc;
      margin: 0;
      padding: 24px;
    }
    .sheet {
      max-width: 720px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 28px 32px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 16px;
      margin-bottom: 20px;
      gap: 16px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { width: 52px; height: 52px; border-radius: 10px; object-fit: cover; border: 1px solid #e2e8f0; }
    .brand h1 { margin: 0; font-size: 18px; letter-spacing: 0.02em; color: #0f172a; }
    .brand p { margin: 3px 0 0; font-size: 12px; color: #475569; }
    .meta { text-align: right; }
    .meta .title { font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #1d4ed8; }
    .meta .ref { font-size: 15px; font-weight: 700; margin-top: 4px; font-family: ui-monospace, monospace; }
    .meta .date { font-size: 12px; color: #475569; margin-top: 2px; }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 20px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 14px 16px;
    }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; margin-bottom: 2px; }
    .value { font-size: 13px; font-weight: 600; color: #0f172a; }
    .sub { font-size: 12px; color: #475569; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: left; font-size: 13px; }
    th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    .totals {
      margin-left: auto;
      width: 300px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      padding: 8px 14px;
      font-size: 13px;
      border-bottom: 1px solid #e2e8f0;
    }
    .totals-row:last-child { border-bottom: 0; font-weight: 700; background: #f8fafc; }
    .badge {
      display: inline-block;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: ${input.dueAmount <= 0 ? '#dcfce7' : '#fef3c7'};
      color: ${input.dueAmount <= 0 ? '#166534' : '#92400e'};
    }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-top: 34px;
      padding-top: 16px;
      border-top: 1px dashed #cbd5e1;
      font-size: 12px;
      color: #475569;
    }
    .sig-line { width: 180px; border-top: 1px solid #0f172a; padding-top: 6px; text-align: center; font-weight: 600; color: #0f172a; }
    .actions { max-width: 720px; margin: 0 auto 14px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { padding: 8px 14px; border-radius: 6px; border: 1px solid #cbd5e1; background: #0f172a; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer; }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { border: 0; padding: 12px; }
      .actions { display: none; }
    }
  </style>
</head>
<body>
  <div class="actions">
    <button class="btn" onclick="window.print()">Print / Save PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <img src="${escapeHtml(logoSrc)}" alt="DreamSky Logo" onerror="this.style.display='none'" />
        <div>
          <h1>DREAM SKY EDUCATION CONSULTANCY</h1>
          <p>Official Fee Payment Receipt (Student Copy)</p>
        </div>
      </div>
      <div class="meta">
        <div class="title">Payment Receipt</div>
        <div class="ref">${escapeHtml(receiptNo)}</div>
        <div class="date">${escapeHtml(paidDate)}</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <div class="label">Received From</div>
        <div class="value">${escapeHtml(input.studentName)}</div>
        ${input.studentPhone && input.studentPhone !== 'N/A' ? `<div class="sub">Phone: ${escapeHtml(input.studentPhone)}</div>` : ''}
        ${input.studentEmail && input.studentEmail !== 'N/A' && !input.studentEmail.endsWith('@no-email.internal') ? `<div class="sub">Email: ${escapeHtml(input.studentEmail)}</div>` : ''}
      </div>
      <div>
        <div class="label">Payment Details</div>
        <div class="value">Method: ${escapeHtml(methodLabel)}</div>
        <div class="sub">Status: <span class="badge">${escapeHtml(statusLabel)}</span></div>
        ${input.issuedBy ? `<div class="sub">Recorded By: ${escapeHtml(input.issuedBy)}</div>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Description / Fee Category</th>
          <th>Remarks</th>
          <th class="num">Amount Paid (${escapeHtml(currency)})</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>${escapeHtml(input.feeCategory)}</strong></td>
          <td>${escapeHtml(input.notes || 'Fee payment')}</td>
          <td class="num"><strong>${escapeHtml(currency)} ${Number(input.amountPaidNow || 0).toLocaleString()}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row">
        <span>Total Fee Amount</span>
        <span>${escapeHtml(currency)} ${Number(input.totalFee || 0).toLocaleString()}</span>
      </div>
      <div class="totals-row">
        <span>Total Paid to Date</span>
        <span>${escapeHtml(currency)} ${Number(input.totalPaidToDate || 0).toLocaleString()}</span>
      </div>
      <div class="totals-row">
        <span>Remaining Balance Due</span>
        <span>${escapeHtml(currency)} ${Math.max(0, Number(input.dueAmount || 0)).toLocaleString()}</span>
      </div>
    </div>

    <div class="footer">
      <div>
        <p style="margin:0;">Thank you for choosing DreamSky Education Consultancy.</p>
        <p style="margin:4px 0 0; font-size:11px;">System-generated receipt · ${escapeHtml(receiptNo)}</p>
      </div>
      <div class="sig-line">Authorized Signature</div>
    </div>
  </div>
</body>
</html>`
}

export function printFeeReceipt(input: PrintableFeeReceiptInput): boolean {
  if (typeof window === 'undefined') return false
  const win = window.open('', '_blank', 'width=840,height=720')
  if (!win) {
    toast.error('Please allow pop-ups in your browser to print or save the receipt.')
    return false
  }
  win.document.open()
  win.document.write(buildFeeReceiptHtml(input))
  win.document.close()
  win.focus()
  setTimeout(() => {
    try {
      win.print()
    } catch {
      // User can click the built-in Print button on the sheet
    }
  }, 250)
  return true
}
