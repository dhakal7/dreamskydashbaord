import type { CreatePettyCashBody, PettyCashType } from '@/api/petty-cash-api'

export interface ParsedPettyCashRow {
  lineNumber: number
  valid: boolean
  error?: string
  entry?: CreatePettyCashBody
}

function normalizeType(raw: string): PettyCashType | null {
  const cleaned = raw.trim().toUpperCase().replace(/[\s-]+/g, '_')
  if (cleaned === 'CASH_IN' || cleaned === 'IN' || cleaned === 'RECEIVED' || cleaned === 'INCOME') return 'CASH_IN'
  if (cleaned === 'CASH_OUT' || cleaned === 'OUT' || cleaned === 'EXPENSE' || cleaned === 'SPENT') return 'CASH_OUT'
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

/**
 * Parses CSV or TSV text into petty cash entries for bulk historical import.
 * Expected columns: date, type (CASH_IN/CASH_OUT), category, description, amount, referenceNo (optional)
 */
export function parsePettyCashCsv(text: string): ParsedPettyCashRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  if (lines.length === 0) return []

  const firstLower = lines[0].toLowerCase()
  const hasHeader = firstLower.includes('date') && (firstLower.includes('type') || firstLower.includes('amount'))
  const dataLines = hasHeader ? lines.slice(1) : lines

  return dataLines.map((line, idx) => {
    const lineNumber = idx + (hasHeader ? 2 : 1)
    const cols = splitCsvLine(line)
    if (cols.length < 5) {
      return {
        lineNumber,
        valid: false,
        error: 'Expected at least 5 columns: date, type, category, description, amount',
      }
    }

    const [rawDate, rawType, rawCategory, rawDesc, rawAmount, rawRef] = cols
    const parsedDate = new Date(rawDate)
    if (!rawDate || Number.isNaN(parsedDate.getTime())) {
      return { lineNumber, valid: false, error: `Invalid date "${rawDate}"` }
    }

    const type = normalizeType(rawType)
    if (!type) {
      return { lineNumber, valid: false, error: `Invalid type "${rawType}" (use CASH_IN or CASH_OUT)` }
    }

    const amount = Number(String(rawAmount).replace(/[, ]+/g, ''))
    if (!Number.isFinite(amount) || amount <= 0) {
      return { lineNumber, valid: false, error: `Invalid amount "${rawAmount}"` }
    }

    const description = (rawDesc || '').trim()
    if (!description) {
      return { lineNumber, valid: false, error: 'Description is required' }
    }

    return {
      lineNumber,
      valid: true,
      entry: {
        entryDate: parsedDate.toISOString().slice(0, 10),
        type,
        category: (rawCategory || 'Misc').trim() || 'Misc',
        description,
        amount,
        referenceNo: rawRef?.trim() || undefined,
      },
    }
  })
}
