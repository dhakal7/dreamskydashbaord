import { useMemo, useState } from 'react'
import dayjs from 'dayjs'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Banknote,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  Upload,
  Wallet,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/page-header'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { EmptyState } from '@/components/shared/empty-state'
import {
  useBulkImportPettyCash,
  useCreatePettyCash,
  usePettyCash,
  useVoidPettyCash,
} from '@/hooks/use-petty-cash'
import {
  pettyCashApi,
  type ApiPettyCashEntry,
  type ParsedPettyCashFileRow,
  type PettyCashType,
} from '@/api/petty-cash-api'
import { cn, formatCurrency } from '@/lib/utils'
import { parsePettyCashCsv } from './petty-cash-import'

const CATEGORIES = [
  'Opening Balance',
  'Cash Replenishment',
  'Office Supplies',
  'Refreshments',
  'Transport',
  'Utilities',
  'Printing & Stationery',
  'Maintenance',
  'Misc',
]

function formatSignedNpr(value: number): string {
  const absFormatted = formatCurrency(Math.abs(value), 'NPR')
  if (value > 0) return `+${absFormatted}`
  if (value < 0) return `-${absFormatted}`
  return absFormatted
}

export default function PettyCashPage() {
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | PettyCashType>('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [periodPreset, setPeriodPreset] = useState<'all' | 'this_month' | 'last_month' | 'custom'>('all')
  const [includeVoided, setIncludeVoided] = useState(true)

  const [createOpen, setCreateOpen] = useState(false)
  const [entryType, setEntryType] = useState<PettyCashType>('CASH_OUT')
  const [entryDate, setEntryDate] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('Office Supplies')
  const [description, setDescription] = useState('')
  const [referenceNo, setReferenceNo] = useState('')

  const [importOpen, setImportOpen] = useState(false)
  const [csvText, setCsvText] = useState('')
  const [excelRows, setExcelRows] = useState<ParsedPettyCashFileRow[] | null>(null)
  const [excelFileName, setExcelFileName] = useState('')
  const [excelSheetName, setExcelSheetName] = useState('')
  const [isParsingFile, setIsParsingFile] = useState(false)

  const [voidTarget, setVoidTarget] = useState<ApiPettyCashEntry | null>(null)
  const [voidReason, setVoidReason] = useState('')

  const { data, isLoading, isError } = usePettyCash({
    search: search.trim() || undefined,
    type: typeFilter !== 'all' ? typeFilter : undefined,
    category: categoryFilter !== 'all' ? categoryFilter : undefined,
    from: fromDate || undefined,
    to: toDate ? `${toDate}T23:59:59.999Z` : undefined,
    includeVoided,
  })

  const createMutation = useCreatePettyCash()
  const bulkMutation = useBulkImportPettyCash()
  const voidMutation = useVoidPettyCash()

  const entries = data?.entries ?? []
  const summary = data?.summary ?? {
    totalCashIn: 0,
    totalCashOut: 0,
    netBalance: 0,
    todayCashIn: 0,
    todayCashOut: 0,
    activeCount: 0,
    voidedCount: 0,
  }

  const parsedPreview = useMemo(
    () => (excelRows !== null ? excelRows : parsePettyCashCsv(csvText)),
    [excelRows, csvText]
  )
  const validImportRows = useMemo(
    () => parsedPreview.filter((r) => r.valid && r.entry).map((r) => r.entry!),
    [parsedPreview]
  )
  const invalidImportRows = parsedPreview.filter((r) => !r.valid)
  const previewTotals = useMemo(() => {
    const cashIn = validImportRows.filter((r) => r.type === 'CASH_IN').reduce((s, r) => s + r.amount, 0)
    const cashOut = validImportRows.filter((r) => r.type === 'CASH_OUT').reduce((s, r) => s + r.amount, 0)
    const cashInCount = validImportRows.filter((r) => r.type === 'CASH_IN').length
    const cashOutCount = validImportRows.filter((r) => r.type === 'CASH_OUT').length
    return { cashIn, cashOut, net: cashIn - cashOut, cashInCount, cashOutCount }
  }, [validImportRows])

  const handlePeriodPresetChange = (preset: 'all' | 'this_month' | 'last_month' | 'custom') => {
    setPeriodPreset(preset)
    if (preset === 'all') {
      setFromDate('')
      setToDate('')
    } else if (preset === 'this_month') {
      setFromDate(dayjs().startOf('month').format('YYYY-MM-DD'))
      setToDate(dayjs().endOf('month').format('YYYY-MM-DD'))
    } else if (preset === 'last_month') {
      const last = dayjs().subtract(1, 'month')
      setFromDate(last.startOf('month').format('YYYY-MM-DD'))
      setToDate(last.endOf('month').format('YYYY-MM-DD'))
    }
  }

  const isPeriodFiltered = Boolean(fromDate || toDate)

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault()
    await createMutation.mutateAsync({
      type: entryType,
      amount: Number(amount),
      category: category.trim() || 'Misc',
      description: description.trim(),
      entryDate,
      referenceNo: referenceNo.trim() || undefined,
    })
    setCreateOpen(false)
    setAmount('')
    setDescription('')
    setReferenceNo('')
  }

  const handleBulkImport = async () => {
    if (validImportRows.length === 0) return
    await bulkMutation.mutateAsync({ entries: validImportRows })
    setImportOpen(false)
    setCsvText('')
    setExcelRows(null)
    setExcelFileName('')
    setExcelSheetName('')
  }

  const handleVoid = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!voidTarget || !voidReason.trim()) return
    await voidMutation.mutateAsync({ id: voidTarget.id, voidReason: voidReason.trim() })
    setVoidTarget(null)
    setVoidReason('')
  }

  const handleSpreadsheetFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const lower = file.name.toLowerCase()
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      setIsParsingFile(true)
      setExcelFileName(file.name)
      try {
        const res = await pettyCashApi.parseFile(file)
        setExcelRows(res.rows)
        setExcelSheetName(res.sheetName)
        setCsvText('')
        toast.success(`Parsed ${res.validCount} valid row${res.validCount === 1 ? '' : 's'} from "${file.name}"`)
      } catch (err: any) {
        setExcelRows(null)
        setExcelFileName('')
        setExcelSheetName('')
        toast.error(err?.message || 'Unable to parse Excel file')
      } finally {
        setIsParsingFile(false)
      }
      return
    }
    // Plain CSV / TSV file
    setExcelRows(null)
    setExcelFileName(file.name)
    setExcelSheetName('')
    const reader = new FileReader()
    reader.onload = () => setCsvText(String(reader.result || ''))
    reader.readAsText(file)
  }

  const handleDownloadTemplate = async () => {
    try {
      await pettyCashApi.downloadTemplate()
    } catch (err: any) {
      toast.error(err?.message || 'Unable to download Excel template')
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Petty Cash"
        description="Daily Cash In / Cash Out ledger (Admin & Front Desk only). Supports backdated historical records and void-with-reason auditing."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
              <Upload className="mr-1.5 size-3.5" /> Bulk Import History
            </Button>
            <Button size="sm" onClick={() => { setEntryType('CASH_OUT'); setCreateOpen(true) }}>
              <Plus className="mr-1 size-4" /> Record Cash Entry
            </Button>
          </div>
        }
      />

      {/* Clickable Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setTypeFilter('all')}
          className={cn(
            'rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            typeFilter === 'all' && 'ring-2 ring-primary border-primary bg-primary/[0.03]',
            summary.netBalance < 0 && 'border-rose-300/70 dark:border-rose-900/60'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground font-medium">
              {isPeriodFiltered ? 'Period Net Balance' : 'Current Balance'}
            </p>
            {summary.netBalance < 0 ? (
              <Badge variant="danger" className="text-[10px]">Deficit</Badge>
            ) : summary.netBalance > 0 ? (
              <Badge variant="success" className="text-[10px]">Surplus</Badge>
            ) : (
              <Wallet className="size-4 text-primary" />
            )}
          </div>
          <p
            className={cn(
              'mt-1 text-2xl font-bold font-tabular',
              summary.netBalance > 0 && 'text-emerald-600 dark:text-emerald-400',
              summary.netBalance < 0 && 'text-rose-600 dark:text-rose-400'
            )}
          >
            {formatSignedNpr(summary.netBalance)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {summary.activeCount} active · {summary.voidedCount} voided
          </p>
        </button>

        <button
          type="button"
          onClick={() => setTypeFilter((p) => (p === 'CASH_IN' ? 'all' : 'CASH_IN'))}
          className={cn(
            'rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-emerald-400 hover:shadow-md cursor-pointer',
            typeFilter === 'CASH_IN' && 'ring-2 ring-emerald-500 border-emerald-500 bg-emerald-500/[0.03]'
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground font-medium">
              {isPeriodFiltered ? 'Period Cash In' : 'Total Cash In'}
            </p>
            <ArrowDownLeft className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold font-tabular text-emerald-600 dark:text-emerald-400">
            {formatCurrency(summary.totalCashIn, 'NPR')}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Today: {formatCurrency(summary.todayCashIn, 'NPR')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setTypeFilter((p) => (p === 'CASH_OUT' ? 'all' : 'CASH_OUT'))}
          className={cn(
            'rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-rose-400 hover:shadow-md cursor-pointer',
            typeFilter === 'CASH_OUT' && 'ring-2 ring-rose-500 border-rose-500 bg-rose-500/[0.03]'
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground font-medium">
              {isPeriodFiltered ? 'Period Cash Out' : 'Total Cash Out'}
            </p>
            <ArrowUpRight className="size-4 text-rose-600" />
          </div>
          <p className="mt-1 text-2xl font-bold font-tabular text-rose-600 dark:text-rose-400">
            {formatCurrency(summary.totalCashOut, 'NPR')}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Today: {formatCurrency(summary.todayCashOut, 'NPR')}
          </p>
        </button>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground font-medium">Audit Trail</p>
            <Banknote className="size-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold font-tabular">{summary.activeCount}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Void-only policy ({summary.voidedCount} voided)
          </p>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-56">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            placeholder="Search description, ref..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as any)}>
          <SelectTrigger className="w-[130px]"><SelectValue placeholder="Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="CASH_IN">Cash In</SelectItem>
            <SelectItem value="CASH_OUT">Cash Out</SelectItem>
          </SelectContent>
        </Select>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-[170px]"><SelectValue placeholder="Category" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={periodPreset} onValueChange={(v) => handlePeriodPresetChange(v as any)}>
          <SelectTrigger className="w-[140px]"><SelectValue placeholder="Period" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Time</SelectItem>
            <SelectItem value="this_month">This Month</SelectItem>
            <SelectItem value="last_month">Last Month</SelectItem>
            <SelectItem value="custom">Custom Range</SelectItem>
          </SelectContent>
        </Select>
        <Input
          type="date"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value)
            setPeriodPreset(e.target.value || toDate ? 'custom' : 'all')
          }}
          className="w-[150px]"
        />
        <Input
          type="date"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value)
            setPeriodPreset(fromDate || e.target.value ? 'custom' : 'all')
          }}
          className="w-[150px]"
        />
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeVoided}
            onChange={(e) => setIncludeVoided(e.target.checked)}
            className="accent-primary"
          />
          Show voided
        </label>
      </div>

      {/* Ledger Table */}
      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-14 text-sm text-muted-foreground gap-2">
            <Loader2 className="size-4 animate-spin" /> Loading petty cash ledger...
          </div>
        ) : isError ? (
          <div className="py-12 text-center text-sm text-destructive">Failed to load petty cash records.</div>
        ) : entries.length === 0 ? (
          <EmptyState
            icon={Banknote}
            title="No petty cash entries yet"
            description="Record a daily Cash In / Cash Out transaction or bulk import your existing historical ledger."
            className="py-12"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Date</th>
                  <th className="px-4 py-3 text-left font-semibold">Type</th>
                  <th className="px-4 py-3 text-left font-semibold">Category &amp; Description</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  <th className="px-4 py-3 text-right font-semibold">Running Balance</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {entries.map((e) => (
                  <tr key={e.id} className={cn('hover:bg-muted/20', e.isVoided && 'opacity-60 bg-muted/20')}>
                    <td className="px-4 py-3 font-tabular text-xs whitespace-nowrap">
                      {dayjs(e.entryDate).format('MMM D, YYYY')}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={e.type === 'CASH_IN' ? 'success' : 'danger'} className="text-[10px]">
                        {e.type === 'CASH_IN' ? 'Cash In' : 'Cash Out'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <p className={cn('text-xs font-semibold text-foreground', e.isVoided && 'line-through')}>
                        {e.description}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {e.category}
                        {e.referenceNo ? ` · Ref: ${e.referenceNo}` : ''}
                      </p>
                      {e.isVoided && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                          VOIDED: {e.voidReason}
                        </p>
                      )}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-3 text-right font-tabular text-xs font-semibold',
                        e.isVoided && 'line-through',
                        e.type === 'CASH_IN' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {e.type === 'CASH_IN' ? '+' : '-'}{formatCurrency(e.amount, 'NPR')}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-3 text-right font-tabular text-xs font-medium',
                        (e.runningBalance ?? 0) < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : (e.runningBalance ?? 0) > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-muted-foreground'
                      )}
                    >
                      {formatSignedNpr(e.runningBalance ?? 0)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {e.isVoided ? (
                        <Badge variant="slate" className="text-[10px]">Voided</Badge>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700 gap-1"
                          onClick={() => {
                            setVoidTarget(e)
                            setVoidReason('')
                          }}
                        >
                          <Ban className="size-3" /> Void
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Record Cash Entry Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleRecord}>
            <DialogHeader>
              <DialogTitle>Record Petty Cash Entry</DialogTitle>
              <DialogDescription>
                Choose any date (including past dates for historical records). Entries cannot be deleted—only voided with a reason.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-4">
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="flex-1"
                  aria-pressed={entryType === 'CASH_IN'}
                  variant={entryType === 'CASH_IN' ? 'default' : 'outline'}
                  onClick={() => setEntryType('CASH_IN')}
                >
                  Cash In (Received)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="flex-1"
                  aria-pressed={entryType === 'CASH_OUT'}
                  variant={entryType === 'CASH_OUT' ? 'destructive' : 'outline'}
                  onClick={() => setEntryType('CASH_OUT')}
                >
                  Cash Out (Expense)
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Date *</label>
                  <Input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Amount (NPR) *</label>
                  <Input autoFocus type="number" min="0.01" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Category *</label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Description *</label>
                <Input
                  placeholder="e.g. Tea & snacks for counseling session"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Reference / Bill No. (optional)</label>
                <Input placeholder="e.g. BILL-204" value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                Save Entry
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Historical Import Dialog */}
      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          setImportOpen(open)
          if (!open) {
            setExcelRows(null)
            setExcelFileName('')
            setExcelSheetName('')
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="size-4 text-emerald-600" />
              Bulk Import Historical Petty Cash (Excel / CSV)
            </DialogTitle>
            <DialogDescription>
              Upload an <strong>Excel (.xlsx / .xls)</strong> or <strong>CSV</strong> file — or paste rows directly from Excel.
              Supports both accounting format (<code>Date, Particulars, Category, Cash In, Cash Out, Ref</code>) and single-amount format (<code>Date, Type, Category, Description, Amount, Ref</code>).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <Input
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.txt"
                onChange={handleSpreadsheetFileUpload}
                disabled={isParsingFile}
                className="flex-1"
              />
              <Button type="button" variant="outline" size="sm" onClick={handleDownloadTemplate} className="shrink-0 gap-1.5">
                <Download className="size-3.5" />
                Sample Excel (.xlsx)
              </Button>
            </div>

            {isParsingFile && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                <Loader2 className="size-3.5 animate-spin" />
                Parsing Excel workbook "{excelFileName}"...
              </div>
            )}

            {excelRows !== null ? (
              <div className="rounded-md border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 dark:border-emerald-900/50 px-3 py-2 flex items-center justify-between text-xs">
                <span>
                  Loaded Excel file <strong>{excelFileName}</strong>
                  {excelSheetName ? ` (Sheet: ${excelSheetName})` : ''}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => {
                    setExcelRows(null)
                    setExcelFileName('')
                    setExcelSheetName('')
                  }}
                >
                  Clear file
                </Button>
              </div>
            ) : (
              <textarea
                className="w-full min-h-[140px] rounded-md border border-border bg-background p-2.5 text-xs font-mono"
                placeholder={`date,type,category,description,amount,referenceNo\n2026-11-01,CASH_IN,Opening Balance,Brought forward cash,15000,OB-01\n2026-11-02,CASH_OUT,Refreshments,Office tea,450,BILL-12`}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
              />
            )}

            {parsedPreview.length > 0 && (
              <div className="text-xs space-y-2">
                <p className="font-semibold">
                  Parsed {parsedPreview.length} rows —{' '}
                  <span className="text-emerald-600">{validImportRows.length} valid</span>
                  {invalidImportRows.length > 0 && (
                    <span className="text-rose-600"> · {invalidImportRows.length} invalid</span>
                  )}
                </p>
                {invalidImportRows.slice(0, 5).map((r) => (
                  <p key={r.lineNumber} className="text-rose-600">
                    Row {r.lineNumber}: {r.error}
                  </p>
                ))}
                {validImportRows.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-muted/30 p-2 text-[11px]">
                    <div>
                      <p className="text-muted-foreground">Cash In ({previewTotals.cashInCount})</p>
                      <p className="font-semibold font-tabular text-emerald-600 dark:text-emerald-400">
                        +{formatCurrency(previewTotals.cashIn, 'NPR')}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Cash Out ({previewTotals.cashOutCount})</p>
                      <p className="font-semibold font-tabular text-rose-600 dark:text-rose-400">
                        -{formatCurrency(previewTotals.cashOut, 'NPR')}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Net Balance</p>
                      <p
                        className={cn(
                          'font-semibold font-tabular',
                          previewTotals.net > 0 && 'text-emerald-600 dark:text-emerald-400',
                          previewTotals.net < 0 && 'text-rose-600 dark:text-rose-400'
                        )}
                      >
                        {formatSignedNpr(previewTotals.net)}
                      </p>
                    </div>
                  </div>
                )}
                {validImportRows.length > 0 && (
                  <div className="max-h-44 overflow-y-auto rounded-md border border-border">
                    <table className="w-full text-[11px]">
                      <thead className="bg-muted/60 text-muted-foreground sticky top-0">
                        <tr>
                          <th className="px-2 py-1.5 text-left">Date</th>
                          <th className="px-2 py-1.5 text-left">Type</th>
                          <th className="px-2 py-1.5 text-left">Category</th>
                          <th className="px-2 py-1.5 text-left">Description</th>
                          <th className="px-2 py-1.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {validImportRows.slice(0, 10).map((row, idx) => (
                          <tr key={idx}>
                            <td className="px-2 py-1 font-tabular whitespace-nowrap">{row.entryDate}</td>
                            <td className="px-2 py-1">
                              <span className={row.type === 'CASH_IN' ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                                {row.type === 'CASH_IN' ? 'Cash In' : 'Cash Out'}
                              </span>
                            </td>
                            <td className="px-2 py-1">{row.category}</td>
                            <td className="px-2 py-1 truncate max-w-[200px]">{row.description}</td>
                            <td className="px-2 py-1 text-right font-tabular">{formatCurrency(row.amount, 'NPR')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {validImportRows.length > 10 && (
                      <p className="px-2 py-1 text-[10px] text-muted-foreground bg-muted/30">
                        Showing first 10 of {validImportRows.length} valid entries.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button
              disabled={validImportRows.length === 0 || bulkMutation.isPending || isParsingFile}
              onClick={handleBulkImport}
            >
              {bulkMutation.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Import {validImportRows.length} Valid {validImportRows.length === 1 ? 'Entry' : 'Entries'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Void With Reason Dialog */}
      <Dialog open={Boolean(voidTarget)} onOpenChange={(o) => !o && setVoidTarget(null)}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleVoid}>
            <DialogHeader>
              <DialogTitle>Void Petty Cash Entry</DialogTitle>
              <DialogDescription>
                This keeps the entry visible for audit history while excluding{' '}
                <strong>{voidTarget ? formatCurrency(voidTarget.amount, 'NPR') : ''}</strong> from balances.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-4">
              <label className="text-xs font-medium text-muted-foreground">Void Reason *</label>
              <Input
                placeholder="e.g. Duplicate entry or wrong amount entered"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setVoidTarget(null)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={!voidReason.trim() || voidMutation.isPending}>
                {voidMutation.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                Confirm Void
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
