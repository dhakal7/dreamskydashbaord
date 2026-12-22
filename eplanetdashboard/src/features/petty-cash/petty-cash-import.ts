import type { CreatePettyCashBody, PettyCashType } from '@/api/petty-cash-api'

export interface ParsedPettyCashRow {
  lineNumber: number
  valid: boolean
  error?: string
  entry?: CreatePettyCashBody
}

function normalizeHeader(cell: string): string {
  return String(cell ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function normalizeType(raw: string): PettyCashType | null {
  const cleaned = raw.trim().toUpperCase().replace(/[\s-]+/g, '_')
  if (['CASH_IN', 'IN', 'RECEIVED', 'INCOME', 'RECEIPT', 'CR'].includes(cleaned)) return 'CASH_IN'
  if (['CASH_OUT', 'OUT', 'EXPENSE', 'SPENT', 'PAYMENT', 'PAID', 'DR'].includes(cleaned)) return 'CASH_OUT'
  return null
}

function parseAmount(raw: string | undefined): number | null {
  if (raw === undefined || raw === null) return null
  let str = String(raw)
    .replace(/npr|rs\.?|रू/gi, '')
    .replace(/[,\s]+/g, '')
    .trim()
  if (!str) return null
  const parenMatch = str.match(/^\(([^)]+)\)$/)
  if (parenMatch) str = `-${parenMatch[1]}`
  const num = Number(str)
  return Number.isFinite(num) ? num : null
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
}

function formatYmd(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function parseDateString(raw: string | undefined): string | null {
  const str = String(raw ?? '').trim()
  if (!str) return null

  const ymd = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s].*)?$/)
  if (ymd) return formatYmd(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]))

  const dMonY = str.match(/^(\d{1,2})[\s/-]+([A-Za-z]+)[\s/-]+(\d{4})$/)
  if (dMonY) {
    const month = MONTH_MAP[dMonY[2].toLowerCase()]
    if (month) return formatYmd(Number(dMonY[3]), month, Number(dMonY[1]))
  }

  const monDY = str.match(/^([A-Za-z]+)[\s/-]+(\d{1,2}),?[\s/-]+(\d{4})$/)
  if (monDY) {
    const month = MONTH_MAP[monDY[1].toLowerCase()]
    if (month) return formatYmd(Number(monDY[3]), month, Number(monDY[2]))
  }

  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (dmy) {
    const p1 = Number(dmy[1])
    const p2 = Number(dmy[2])
    const y = Number(dmy[3])
    const day = p2 > 12 ? p2 : p1
    const month = p2 > 12 ? p1 : p2
    return formatYmd(y, month, day)
  }

  const dt = new Date(str)
  if (!Number.isNaN(dt.getTime())) {
    return formatYmd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate())
  }
  return null
}

function splitCsvLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim())
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      inQuotes = !inQuotes
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

interface DetectedHeader {
  headerRowIndex: number
  mode: 'dual' | 'single'
  dateIdx: number
  typeIdx: number
  categoryIdx: number
  descIdx: number
  amountIdx: number
  cashInIdx: number
  cashOutIdx: number
  refIdx: number
}

function detectHeader(rows: string[][]): DetectedHeader | null {
  const maxScan = Math.min(rows.length, 15)
  for (let r = 0; r < maxScan; r++) {
    const headers = rows[r].map(normalizeHeader)
    const findIdx = (patterns: (string | RegExp)[], exclude: Set<number>) =>
      headers.findIndex((h, idx) => {
        if (!h || exclude.has(idx)) return false
        return patterns.some((p) => (p instanceof RegExp ? p.test(h) : h === p || h.includes(p)))
      })

    const used = new Set<number>()
    // Match actual Date header labels (avoid matching data cells like "bad-date" or "Invalid date")
    const dateIdx = findIdx([/^date$/, /^(txn|entry|trans|transaction)\s+date$/, /^date\s+(?:of|ad|bs)\b/], used)
    if (dateIdx !== -1) used.add(dateIdx)

    const refIdx = findIdx(
      ['receipt no', 'bill no', 'voucher no', 'invoice no', 'ref no', /^ref$/, /^bill$/, /^voucher$/, /^invoice$/, 'receipt number', 'reference'],
      used
    )
    if (refIdx !== -1) used.add(refIdx)

    const balanceIdx = findIdx(['running balance', 'closing balance', /^balance$/, 'bal'], used)
    if (balanceIdx !== -1) used.add(balanceIdx)

    const snIdx = findIdx([/^s n$/, /^sn$/, /^s no$/, 'serial'], used)
    if (snIdx !== -1) used.add(snIdx)

    const categoryIdx = findIdx(['category', 'expense head', 'account head', /^head$/, /^group$/], used)
    if (categoryIdx !== -1) used.add(categoryIdx)

    const descIdx = findIdx(['description', 'particular', 'remarks', 'narration', 'detail', 'item', 'memo'], used)
    if (descIdx !== -1) used.add(descIdx)

    const typeIdx = findIdx([/^type$/, 'txn type', 'entry type', 'dr cr', 'transaction type'], used)
    if (typeIdx !== -1) used.add(typeIdx)

    const nonAmountExcluded = new Set(used)
    headers.forEach((h, idx) => {
      if (/\b(method|mode|status|by|name|staff|phone|email|branch|no|num|number|id|code)\b/.test(h)) {
        nonAmountExcluded.add(idx)
      }
    })

    const cashInIdx = findIdx(
      [
        'cash in',
        'cash received',
        'money in',
        'credit in',
        'deposit',
        'inflow',
        'replenish',
        /\breceipts?\b/,
        /\breceived\b/,
        /\bincome\b/,
        /\bcredit\b/,
        /^in(?:\s+(?:npr|rs|amount))?$/,
      ],
      nonAmountExcluded
    )
    if (cashInIdx !== -1) nonAmountExcluded.add(cashInIdx)

    const cashOutIdx = findIdx(
      [
        'cash out',
        'cash paid',
        'money out',
        'debit out',
        'withdrawal',
        'outflow',
        /\bexpenses?\b/,
        /\bspent\b/,
        /\bpaid\b/,
        /\bpayments?\b/,
        /\bdebit\b/,
        /^out(?:\s+(?:npr|rs|amount))?$/,
      ],
      nonAmountExcluded
    )
    if (cashOutIdx !== -1) nonAmountExcluded.add(cashOutIdx)

    const amountIdx = findIdx([/^amount$/, 'amount npr', 'npr amount', 'total amount', /^amount\b/], nonAmountExcluded)

    const hasDualCols = cashInIdx !== -1 || cashOutIdx !== -1
    const hasSingleCols = typeIdx !== -1 && amountIdx !== -1

    if (dateIdx !== -1 && (hasDualCols || hasSingleCols)) {
      return {
        headerRowIndex: r,
        mode: hasDualCols && !hasSingleCols ? 'dual' : hasDualCols && amountIdx === -1 ? 'dual' : 'single',
        dateIdx,
        typeIdx,
        categoryIdx,
        descIdx,
        amountIdx,
        cashInIdx,
        cashOutIdx,
        refIdx,
      }
    }
  }
  return null
}

function isSummaryOrEmptyRow(cols: string[], mapping: DetectedHeader | null): boolean {
  const nonEmpty = cols.filter((c) => c.trim() !== '')
  if (nonEmpty.length === 0) return true
  const rawDate = mapping ? (cols[mapping.dateIdx] ?? '').trim() : (cols[0] ?? '').trim()
  const joined = nonEmpty.map((c) => c.trim().toLowerCase()).join(' ')
  if (
    !rawDate &&
    /\b(total|subtotal|closing balance|grand total|carried forward|brought forward)\b/.test(joined)
  ) {
    return true
  }
  return false
}

/**
 * Parses CSV or TSV text into petty cash entries for bulk historical import.
 * Supports both:
 *  - Accounting dual-column format: Date, Particulars, Category, Receipts/Cash In, Expenses/Cash Out, Ref
 *  - Single-amount format: Date, Type (CASH_IN/CASH_OUT), Category, Description, Amount, ReferenceNo
 */
export function parsePettyCashCsv(text: string): ParsedPettyCashRow[] {
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  if (rawLines.length === 0) return []

  const splitRows = rawLines.map(splitCsvLine)
  const mapping = detectHeader(splitRows)
  const startIndex = mapping ? mapping.headerRowIndex + 1 : 0
  const results: ParsedPettyCashRow[] = []

  for (let i = startIndex; i < splitRows.length; i++) {
    const cols = splitRows[i]
    if (isSummaryOrEmptyRow(cols, mapping)) continue
    const lineNumber = i + 1

    if (mapping && mapping.mode === 'dual') {
      const entryDate = parseDateString(cols[mapping.dateIdx])
      const cashIn = mapping.cashInIdx !== -1 ? parseAmount(cols[mapping.cashInIdx]) : null
      const cashOut = mapping.cashOutIdx !== -1 ? parseAmount(cols[mapping.cashOutIdx]) : null
      const hasIn = cashIn !== null && cashIn > 0
      const hasOut = cashOut !== null && cashOut > 0

      if (!entryDate) {
        if (!hasIn && !hasOut) continue
        results.push({
          lineNumber,
          valid: false,
          error: `Invalid or missing date "${(cols[mapping.dateIdx] ?? '').trim()}"`,
        })
        continue
      }

      if (!hasIn && !hasOut) continue

      const rawDesc = mapping.descIdx !== -1 ? (cols[mapping.descIdx] ?? '').trim() : ''
      const category =
        mapping.categoryIdx !== -1 && (cols[mapping.categoryIdx] ?? '').trim()
          ? cols[mapping.categoryIdx].trim()
          : 'Misc'
      const description = rawDesc || category
      const referenceNo =
        mapping.refIdx !== -1 && (cols[mapping.refIdx] ?? '').trim()
          ? cols[mapping.refIdx].trim()
          : undefined

      if (hasIn) {
        results.push({
          lineNumber,
          valid: true,
          entry: {
            entryDate,
            type: 'CASH_IN',
            category,
            description,
            amount: cashIn!,
            ...(referenceNo ? { referenceNo } : {}),
          },
        })
      }
      if (hasOut) {
        results.push({
          lineNumber,
          valid: true,
          entry: {
            entryDate,
            type: 'CASH_OUT',
            category,
            description,
            amount: cashOut!,
            ...(referenceNo ? { referenceNo } : {}),
          },
        })
      }
    } else {
      const dateIdx = mapping ? mapping.dateIdx : 0
      const typeIdx = mapping ? mapping.typeIdx : 1
      const categoryIdx = mapping ? mapping.categoryIdx : 2
      const descIdx = mapping ? mapping.descIdx : 3
      const amountIdx = mapping ? mapping.amountIdx : 4
      const refIdx = mapping ? mapping.refIdx : 5

      if (!mapping && cols.length < 5) {
        results.push({
          lineNumber,
          valid: false,
          error: 'Expected at least 5 columns: date, type, category, description, amount',
        })
        continue
      }

      const entryDate = parseDateString(cols[dateIdx])
      if (!entryDate) {
        results.push({ lineNumber, valid: false, error: `Invalid date "${(cols[dateIdx] ?? '').trim()}"` })
        continue
      }

      const type = normalizeType(cols[typeIdx] ?? '')
      if (!type) {
        results.push({
          lineNumber,
          valid: false,
          error: `Invalid type "${(cols[typeIdx] ?? '').trim()}" (use CASH_IN or CASH_OUT)`,
        })
        continue
      }

      const amount = parseAmount(cols[amountIdx])
      if (amount === null || amount <= 0) {
        results.push({ lineNumber, valid: false, error: `Invalid amount "${(cols[amountIdx] ?? '').trim()}"` })
        continue
      }

      const description = descIdx !== -1 ? (cols[descIdx] ?? '').trim() : ''
      if (!description) {
        results.push({ lineNumber, valid: false, error: 'Description is required' })
        continue
      }

      const category =
        categoryIdx !== -1 && (cols[categoryIdx] ?? '').trim() ? cols[categoryIdx].trim() : 'Misc'
      const referenceNo =
        refIdx !== -1 && (cols[refIdx] ?? '').trim() ? cols[refIdx].trim() : undefined

      results.push({
        lineNumber,
        valid: true,
        entry: {
          entryDate,
          type,
          category,
          description,
          amount,
          ...(referenceNo ? { referenceNo } : {}),
        },
      })
    }
  }

  return results
}
