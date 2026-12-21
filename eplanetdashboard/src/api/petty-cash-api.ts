import { api } from '@/lib/api-client'

export type PettyCashType = 'CASH_IN' | 'CASH_OUT'

export interface ApiPettyCashEntry {
  id: string
  branchId: string | null
  type: PettyCashType
  amount: number
  runningBalance?: number
  category: string
  description: string
  referenceNo: string | null
  entryDate: string
  isVoided: boolean
  voidReason: string | null
  voidedAt: string | null
  createdAt: string
  updatedAt: string
  branch?: { id: string; name: string } | null
  recordedBy?: { id: string; firstName: string; lastName: string; role: string } | null
  voidedBy?: { id: string; firstName: string; lastName: string; role: string } | null
}

export interface PettyCashSummary {
  totalCashIn: number
  totalCashOut: number
  netBalance: number
  todayCashIn: number
  todayCashOut: number
  activeCount: number
  voidedCount: number
}

export interface PettyCashListResponse {
  entries: ApiPettyCashEntry[]
  summary: PettyCashSummary
}

export interface PettyCashListParams {
  type?: string
  category?: string
  from?: string
  to?: string
  includeVoided?: boolean
  search?: string
  branchId?: string
}

export interface CreatePettyCashBody {
  type: PettyCashType
  amount: number
  category: string
  description: string
  entryDate: string
  referenceNo?: string
  branchId?: string
}

export interface ParsedPettyCashFileRow {
  lineNumber: number
  valid: boolean
  error?: string
  entry?: CreatePettyCashBody
}

export interface ParsePettyCashFileResponse {
  sheetName: string
  totalRows: number
  validCount: number
  invalidCount: number
  rows: ParsedPettyCashFileRow[]
}

export const pettyCashApi = {
  list(params?: PettyCashListParams): Promise<PettyCashListResponse> {
    return api.get('/petty-cash', { params })
  },
  create(body: CreatePettyCashBody): Promise<ApiPettyCashEntry> {
    return api.post('/petty-cash', body)
  },
  parseFile(file: File): Promise<ParsePettyCashFileResponse> {
    const form = new FormData()
    form.append('file', file)
    return api.post('/petty-cash/parse-file', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  },
  async downloadTemplate(): Promise<void> {
    const blob = await api.get<Blob>('/petty-cash/import-template', {
      responseType: 'blob',
    })
    const url = URL.createObjectURL(blob as unknown as Blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'dreamsky-petty-cash-template.xlsx'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  },
  bulkImport(entries: CreatePettyCashBody[], branchId?: string): Promise<{ importedCount: number }> {
    return api.post('/petty-cash/bulk-import', { entries, branchId })
  },
  voidEntry(id: string, voidReason: string): Promise<ApiPettyCashEntry> {
    return api.patch(`/petty-cash/${id}/void`, { voidReason })
  },
}
