import { useMemo, useState } from 'react'
import dayjs from 'dayjs'
import {
  ClipboardCheck,
  Plus,
  Search,
  Printer,
  Pencil,
  Trash2,
  Loader2,
  Wallet,
  CalendarClock,
  CheckCircle2,
  Clock,
  MapPin,
  Building2,
  AlertCircle,
} from 'lucide-react'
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
import { SearchableStudentPicker } from '@/components/shared/searchable-student-picker'
import { EmptyState } from '@/components/shared/empty-state'
import { useStudents } from '@/hooks/use-students'
import {
  useCreateTestBooking,
  useDeleteTestBooking,
  useTestBookings,
  useUpdateTestBooking,
} from '@/hooks/use-test-bookings'
import type {
  ApiTestBooking,
  TestBookingStatus,
  TestBookingType,
  TestCandidateType,
} from '@/api/test-booking-api'
import { cn, formatCurrency } from '@/lib/utils'
import { printTestBookingReceipt } from './test-booking-receipt'

const DEFAULT_FEE_BY_TYPE: Record<TestBookingType, string> = {
  IELTS: '31500',
  PTE: '28500',
}

const EXAM_VENUE_PRESETS = [
  'IDP Kathmandu — Hattisar',
  'British Council — Lainchaur',
  'Pearson PTE Center — Kamaladi',
  'Pearson PTE Center — Putalisadak',
  'IDP Pokhara',
  'British Council — Pokhara',
]

const EXAM_TIME_PRESETS = ['08:00 AM', '09:00 AM', '11:00 AM', '01:00 PM', '01:30 PM', '03:00 PM']

function formatCountdown(testDate: string, status: TestBookingStatus): string | null {
  if (status !== 'BOOKED') return null
  const today = dayjs().startOf('day')
  const exam = dayjs(testDate).startOf('day')
  const diff = exam.diff(today, 'day')
  if (diff < 0) return null
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff <= 7) return `In ${diff}d`
  return null
}

const STATUS_BADGE_VARIANT: Record<TestBookingStatus, 'info' | 'success' | 'danger' | 'warning'> = {
  BOOKED: 'info',
  COMPLETED: 'success',
  CANCELLED: 'danger',
  RESCHEDULED: 'warning',
}

type QuickCardFilter = 'all' | 'unpaid_student' | 'pending_center' | 'upcoming_7'

export default function TestBookingsPage() {
  const [search, setSearch] = useState('')
  const [testTypeFilter, setTestTypeFilter] = useState<'all' | TestBookingType>('all')
  const [candidateTypeFilter, setCandidateTypeFilter] = useState<'all' | TestCandidateType>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | TestBookingStatus>('all')
  const [quickFilter, setQuickFilter] = useState<QuickCardFilter>('all')

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<ApiTestBooking | null>(null)

  const [candidateType, setCandidateType] = useState<TestCandidateType>('INTERNAL')
  const [studentId, setStudentId] = useState('')
  const [studentSearch, setStudentSearch] = useState('')
  const [candidateName, setCandidateName] = useState('')
  const [candidatePhone, setCandidatePhone] = useState('')
  const [candidateEmail, setCandidateEmail] = useState('')
  const [passportNumber, setPassportNumber] = useState('')
  const [testType, setTestType] = useState<TestBookingType>('IELTS')
  const [testFormat, setTestFormat] = useState('Academic')
  const [testProvider, setTestProvider] = useState('IDP')
  const [testDate, setTestDate] = useState(() => dayjs().add(7, 'day').format('YYYY-MM-DD'))
  const [examTime, setExamTime] = useState('09:00 AM')
  const [testCenter, setTestCenter] = useState('')
  const [feeAmount, setFeeAmount] = useState(DEFAULT_FEE_BY_TYPE.IELTS)
  const [paidAmount, setPaidAmount] = useState('0')
  const [paymentMethod, setPaymentMethod] = useState('CASH')
  const [paidToTestCenter, setPaidToTestCenter] = useState(false)
  const [testCenterPaymentRef, setTestCenterPaymentRef] = useState('')
  const [status, setStatus] = useState<TestBookingStatus>('BOOKED')
  const [notes, setNotes] = useState('')

  const { data, isLoading, isError } = useTestBookings({
    search: search.trim() || undefined,
    testType: testTypeFilter !== 'all' ? testTypeFilter : undefined,
    candidateType: candidateTypeFilter !== 'all' ? candidateTypeFilter : undefined,
    status: statusFilter !== 'all' ? statusFilter : undefined,
    paidByStudent: quickFilter === 'unpaid_student' ? 'false' : undefined,
    paidToTestCenter: quickFilter === 'pending_center' ? 'false' : undefined,
    upcomingDays: quickFilter === 'upcoming_7' ? 7 : undefined,
  })
  const { data: studentData, isLoading: isLoadingStudents } = useStudents({
    limit: 50,
    search: studentSearch.trim() || undefined,
    stageIn: 'ALL',
  })

  const createMutation = useCreateTestBooking()
  const updateMutation = useUpdateTestBooking()
  const deleteMutation = useDeleteTestBooking()

  const pickerStudents = useMemo(
    () =>
      (studentData?.students ?? []).map((s) => ({
        id: s.id,
        name: `${s.firstName} ${s.lastName}`.trim(),
        studentId: s.id.length > 12 ? `STU-${s.id.slice(-6).toUpperCase()}` : s.id,
        email: s.email,
        phone: s.phone ?? undefined,
      })),
    [studentData]
  )

  const bookings = data?.bookings ?? []
  const summary = data?.summary ?? {
    totalBookings: 0,
    ieltsCount: 0,
    pteCount: 0,
    internalCount: 0,
    externalCount: 0,
    unpaidByStudentCount: 0,
    pendingCenterPaymentCount: 0,
    upcoming7DaysCount: 0,
    totalFeeAmount: 0,
    totalPaidAmount: 0,
    totalDueAmount: 0,
  }

  const openCreate = () => {
    setEditing(null)
    setCandidateType('INTERNAL')
    setStudentId('')
    setCandidateName('')
    setCandidatePhone('')
    setCandidateEmail('')
    setPassportNumber('')
    setTestType('IELTS')
    setTestFormat('Academic')
    setTestProvider('IDP')
    setTestDate(dayjs().add(7, 'day').format('YYYY-MM-DD'))
    setExamTime('09:00 AM')
    setTestCenter('')
    setFeeAmount(DEFAULT_FEE_BY_TYPE.IELTS)
    setPaidAmount('0')
    setPaymentMethod('CASH')
    setPaidToTestCenter(false)
    setTestCenterPaymentRef('')
    setStatus('BOOKED')
    setNotes('')
    setDialogOpen(true)
  }

  const openEdit = (b: ApiTestBooking) => {
    setEditing(b)
    setCandidateType(b.candidateType)
    setStudentId(b.studentId || '')
    setCandidateName(b.candidateName)
    setCandidatePhone(b.candidatePhone)
    setCandidateEmail(b.candidateEmail || '')
    setPassportNumber(b.passportNumber || '')
    setTestType(b.testType)
    setTestFormat(b.testFormat || '')
    setTestProvider(b.testProvider || '')
    setTestDate(dayjs(b.testDate).format('YYYY-MM-DD'))
    setExamTime(b.examTime || '')
    setTestCenter(b.testCenter || '')
    setFeeAmount(String(b.feeAmount))
    setPaidAmount(String(b.paidAmount))
    setPaymentMethod(b.paymentMethod || 'CASH')
    setPaidToTestCenter(Boolean(b.paidToTestCenter))
    setTestCenterPaymentRef(b.testCenterPaymentRef || '')
    setStatus(b.status)
    setNotes(b.notes || '')
    setDialogOpen(true)
  }

  const handleToggleStudentPaid = (b: ApiTestBooking) => {
    const nextPaid = b.paidByStudent ? 0 : b.feeAmount
    updateMutation.mutate({ id: b.id, body: { paidAmount: nextPaid } })
  }

  const handleToggleCenterPaid = (b: ApiTestBooking) => {
    updateMutation.mutate({ id: b.id, body: { paidToTestCenter: !b.paidToTestCenter } })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const parsedFee = Number(feeAmount)
    const parsedPaid = Number(paidAmount) || 0

    if (editing) {
      await updateMutation.mutateAsync({
        id: editing.id,
        body: {
          candidateName: candidateName.trim() || undefined,
          candidatePhone: candidatePhone.trim() || undefined,
          candidateEmail: candidateEmail.trim() || undefined,
          passportNumber: passportNumber.trim() || undefined,
          testType,
          testFormat: testFormat.trim() || undefined,
          testProvider: testProvider.trim() || undefined,
          testDate,
          examTime: examTime.trim() || undefined,
          testCenter: testCenter.trim() || undefined,
          feeAmount: parsedFee,
          paidAmount: parsedPaid,
          paymentMethod,
          paidToTestCenter,
          testCenterPaymentRef: testCenterPaymentRef.trim() || undefined,
          status,
          notes: notes.trim() || undefined,
        },
      })
      setDialogOpen(false)
      return
    }

    await createMutation.mutateAsync({
      candidateType,
      studentId: candidateType === 'INTERNAL' ? studentId : null,
      candidateName: candidateName.trim() || undefined,
      candidatePhone: candidatePhone.trim() || undefined,
      candidateEmail: candidateEmail.trim() || undefined,
      passportNumber: passportNumber.trim() || undefined,
      testType,
      testFormat: testFormat.trim() || undefined,
      testProvider: testProvider.trim() || undefined,
      testDate,
      examTime: examTime.trim() || undefined,
      testCenter: testCenter.trim() || undefined,
      feeAmount: parsedFee,
      paidAmount: parsedPaid,
      paymentMethod,
      paidToTestCenter,
      testCenterPaymentRef: testCenterPaymentRef.trim() || undefined,
      status,
      notes: notes.trim() || undefined,
    })
    setDialogOpen(false)
  }

  const isSaving = createMutation.isPending || updateMutation.isPending

  return (
    <div className="space-y-5">
      <PageHeader
        title="IELTS / PTE Test Booking"
        description="Manage official exam bookings for internal students and external walk-in candidates. Fees are self-contained with editable pricing and dedicated receipts."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="mr-1 size-4" /> New Test Booking
          </Button>
        }
      />

      {/* Clickable KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => {
            setTestTypeFilter('all')
            setCandidateTypeFilter('all')
            setStatusFilter('all')
            setQuickFilter('all')
          }}
          className={cn(
            'rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-primary/50 hover:shadow-md cursor-pointer',
            quickFilter === 'all' && testTypeFilter === 'all' && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground font-medium">Total Bookings</p>
            <ClipboardCheck className="size-4 text-primary" />
          </div>
          <p className="mt-1 text-2xl font-bold font-tabular">{summary.totalBookings}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {summary.ieltsCount} IELTS · {summary.pteCount} PTE
          </p>
        </button>

        <button
          type="button"
          onClick={() => setQuickFilter((p) => (p === 'unpaid_student' ? 'all' : 'unpaid_student'))}
          className={cn(
            'rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-amber-400 hover:shadow-md cursor-pointer',
            quickFilter === 'unpaid_student' && 'ring-2 ring-amber-500 border-amber-500 bg-amber-500/[0.04]'
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground font-medium">Unpaid by Student</p>
            <AlertCircle className="size-4 text-amber-600" />
          </div>
          <p className="mt-1 text-2xl font-bold font-tabular text-amber-600 dark:text-amber-400">
            {summary.unpaidByStudentCount}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Click to view unpaid</p>
        </button>

        <button
          type="button"
          onClick={() => setQuickFilter((p) => (p === 'pending_center' ? 'all' : 'pending_center'))}
          className={cn(
            'rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-rose-400 hover:shadow-md cursor-pointer',
            quickFilter === 'pending_center' && 'ring-2 ring-rose-500 border-rose-500 bg-rose-500/[0.04]'
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground font-medium">Pending Center Pay</p>
            <Building2 className="size-4 text-rose-600" />
          </div>
          <p className="mt-1 text-2xl font-bold font-tabular text-rose-600 dark:text-rose-400">
            {summary.pendingCenterPaymentCount}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Not yet paid to center</p>
        </button>

        <button
          type="button"
          onClick={() => setQuickFilter((p) => (p === 'upcoming_7' ? 'all' : 'upcoming_7'))}
          className={cn(
            'rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-sky-400 hover:shadow-md cursor-pointer',
            quickFilter === 'upcoming_7' && 'ring-2 ring-sky-500 border-sky-500 bg-sky-500/[0.04]'
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground font-medium">Upcoming (7 Days)</p>
            <CalendarClock className="size-4 text-sky-600" />
          </div>
          <p className="mt-1 text-2xl font-bold font-tabular text-sky-600 dark:text-sky-400">
            {summary.upcoming7DaysCount}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Exams this week</p>
        </button>

        <Card className="p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground font-medium">Fees Collected</p>
            <Wallet className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold font-tabular text-emerald-600 dark:text-emerald-400">
            {formatCurrency(summary.totalPaidAmount, 'NPR')}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Due: {formatCurrency(summary.totalDueAmount, 'NPR')}
          </p>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            placeholder="Search candidate, phone, passport, receipt..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={testTypeFilter} onValueChange={(v) => setTestTypeFilter(v as any)}>
          <SelectTrigger className="w-[140px]"><SelectValue placeholder="Test Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Tests</SelectItem>
            <SelectItem value="IELTS">IELTS</SelectItem>
            <SelectItem value="PTE">PTE</SelectItem>
          </SelectContent>
        </Select>
        <Select value={candidateTypeFilter} onValueChange={(v) => setCandidateTypeFilter(v as any)}>
          <SelectTrigger className="w-[160px]"><SelectValue placeholder="Candidate" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Candidates</SelectItem>
            <SelectItem value="INTERNAL">Internal Students</SelectItem>
            <SelectItem value="EXTERNAL">External Walk-ins</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
          <SelectTrigger className="w-[150px]"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="BOOKED">Booked</SelectItem>
            <SelectItem value="RESCHEDULED">Rescheduled</SelectItem>
            <SelectItem value="COMPLETED">Completed</SelectItem>
            <SelectItem value="CANCELLED">Cancelled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Bookings Table */}
      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-14 text-sm text-muted-foreground gap-2">
            <Loader2 className="size-4 animate-spin" /> Loading test bookings...
          </div>
        ) : isError ? (
          <div className="py-12 text-center text-sm text-destructive">
            Failed to load test bookings.
          </div>
        ) : bookings.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No test bookings yet"
            description="Create an IELTS or PTE exam booking for a registered student or walk-in candidate."
            className="py-12"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Candidate</th>
                  <th className="px-4 py-3 text-left font-semibold">Test</th>
                  <th className="px-4 py-3 text-left font-semibold">Exam Date, Time &amp; Venue</th>
                  <th className="px-4 py-3 text-left font-semibold">Paid by Student</th>
                  <th className="px-4 py-3 text-left font-semibold">Paid to Test Center</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {bookings.map((b) => {
                  const countdown = formatCountdown(b.testDate, b.status)
                  return (
                  <tr key={b.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground">{b.candidateName}</span>
                        <Badge variant={b.candidateType === 'INTERNAL' ? 'info' : 'secondary'} className="text-[10px]">
                          {b.candidateType === 'INTERNAL' ? 'Internal' : 'Walk-in'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {b.candidatePhone}
                        {b.passportNumber ? ` · Passport: ${b.passportNumber}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={b.testType === 'IELTS' ? 'default' : 'secondary'} className="text-[11px]">
                        {b.testType}
                      </Badge>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {[b.testFormat, b.testProvider].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-tabular text-xs">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-medium text-foreground">{dayjs(b.testDate).format('MMM D, YYYY')}</span>
                        {b.examTime && (
                          <span className="inline-flex items-center gap-0.5 text-muted-foreground">
                            <Clock className="size-3" /> {b.examTime}
                          </span>
                        )}
                        {countdown && (
                          <Badge variant="info" className="text-[10px] py-0 px-1.5">
                            {countdown}
                          </Badge>
                        )}
                      </div>
                      <p className="text-muted-foreground mt-0.5 flex items-center gap-1">
                        <MapPin className="size-3 shrink-0" />
                        <span className="truncate max-w-[200px]">{b.testCenter || 'Venue TBD'}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3 font-tabular text-xs">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleStudentPaid(b)}
                          disabled={updateMutation.isPending}
                          title={b.paidByStudent ? 'Click to mark unpaid' : 'Click to mark paid in full'}
                          className="cursor-pointer"
                        >
                          <Badge
                            variant={b.paidByStudent ? 'success' : b.paymentStatus === 'PARTIAL' ? 'warning' : 'danger'}
                            className="text-[10px] gap-1"
                          >
                            {b.paidByStudent ? <CheckCircle2 className="size-2.5" /> : null}
                            {b.paidByStudent ? 'Yes · Paid' : b.paymentStatus === 'PARTIAL' ? 'Partial' : 'No · Unpaid'}
                          </Badge>
                        </button>
                      </div>
                      <p className="text-muted-foreground mt-0.5">
                        {formatCurrency(b.paidAmount, b.currency || 'NPR')} / {formatCurrency(b.feeAmount, b.currency || 'NPR')}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <button
                        type="button"
                        onClick={() => handleToggleCenterPaid(b)}
                        disabled={updateMutation.isPending}
                        title={b.paidToTestCenter ? 'Click to mark pending center payment' : 'Click to mark paid to test center'}
                        className="cursor-pointer"
                      >
                        <Badge
                          variant={b.paidToTestCenter ? 'success' : 'warning'}
                          className="text-[10px] gap-1"
                        >
                          {b.paidToTestCenter ? <CheckCircle2 className="size-2.5" /> : null}
                          {b.paidToTestCenter ? 'Yes · Settled' : 'No · Pending'}
                        </Badge>
                      </button>
                      {b.testCenterPaymentRef && (
                        <p className="text-[10px] font-mono text-muted-foreground mt-0.5 truncate max-w-[140px]">
                          Ref: {b.testCenterPaymentRef}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_BADGE_VARIANT[b.status] || 'slate'} className="text-[10px]">
                        {b.status}
                      </Badge>
                      {b.receiptNumber && (
                        <p className="text-[10px] font-mono text-muted-foreground mt-0.5">{b.receiptNumber}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          title="Print Test Booking Receipt"
                          onClick={() => printTestBookingReceipt(b)}
                        >
                          <Printer className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          title="Edit booking / fee"
                          onClick={() => openEdit(b)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 text-destructive hover:text-destructive"
                          title="Delete booking"
                          onClick={() => {
                            if (window.confirm(`Delete test booking for ${b.candidateName}?`)) {
                              deleteMutation.mutate(b.id)
                            }
                          }}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>{editing ? 'Edit Test Booking' : 'New IELTS / PTE Test Booking'}</DialogTitle>
              <DialogDescription>
                Fees are editable to handle fluctuating exam rates and remain self-contained inside this module.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              {!editing && (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={candidateType === 'INTERNAL' ? 'default' : 'outline'}
                    onClick={() => setCandidateType('INTERNAL')}
                  >
                    Internal Student
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={candidateType === 'EXTERNAL' ? 'default' : 'outline'}
                    onClick={() => setCandidateType('EXTERNAL')}
                  >
                    External / Walk-in
                  </Button>
                </div>
              )}

              {!editing && candidateType === 'INTERNAL' ? (
                <SearchableStudentPicker
                  label="Select Registered Student *"
                  students={pickerStudents}
                  value={studentId}
                  onChange={(val) => {
                    setStudentId(val)
                    const picked = pickerStudents.find((s) => s.id === val)
                    if (picked) {
                      setCandidateName(picked.name)
                      setCandidatePhone(picked.phone || '')
                      setCandidateEmail(picked.email || '')
                    }
                  }}
                  onSearchChange={setStudentSearch}
                  searching={isLoadingStudents}
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">Candidate Name *</label>
                    <Input value={candidateName} onChange={(e) => setCandidateName(e.target.value)} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">Phone *</label>
                    <Input value={candidatePhone} onChange={(e) => setCandidatePhone(e.target.value)} required />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-medium text-muted-foreground">Email (optional)</label>
                    <Input type="email" value={candidateEmail} onChange={(e) => setCandidateEmail(e.target.value)} />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Test Type *</label>
                  <Select
                    value={testType}
                    onValueChange={(v) => {
                      const next = v as TestBookingType
                      setTestType(next)
                      if (!editing) {
                        setFeeAmount(DEFAULT_FEE_BY_TYPE[next])
                        setTestProvider(next === 'PTE' ? 'Pearson' : 'IDP')
                      }
                    }}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="IELTS">IELTS</SelectItem>
                      <SelectItem value="PTE">PTE</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Exam Date *</label>
                  <Input type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Exam Time</label>
                  <Input
                    list="exam-time-presets"
                    placeholder="e.g. 09:00 AM"
                    value={examTime}
                    onChange={(e) => setExamTime(e.target.value)}
                  />
                  <datalist id="exam-time-presets">
                    {EXAM_TIME_PRESETS.map((t) => <option key={t} value={t} />)}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Exam Venue</label>
                  <Input
                    list="exam-venue-presets"
                    placeholder="e.g. IDP Kathmandu — Hattisar"
                    value={testCenter}
                    onChange={(e) => setTestCenter(e.target.value)}
                  />
                  <datalist id="exam-venue-presets">
                    {EXAM_VENUE_PRESETS.map((v) => <option key={v} value={v} />)}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Format</label>
                  <Input placeholder="Academic / UKVI / Core" value={testFormat} onChange={(e) => setTestFormat(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Provider</label>
                  <Input placeholder="IDP / British Council / Pearson" value={testProvider} onChange={(e) => setTestProvider(e.target.value)} />
                </div>
                <div className="space-y-1 col-span-2">
                  <label className="text-xs font-medium text-muted-foreground">Passport Number</label>
                  <Input placeholder="PA1234567" value={passportNumber} onChange={(e) => setPassportNumber(e.target.value)} />
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-border/80 bg-muted/30 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">Student Payment &amp; Test Center Settlement</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => setPaidAmount(feeAmount || '0')}
                  >
                    Mark Paid by Student
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">Exam Fee (NPR) *</label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={feeAmount}
                      onChange={(e) => setFeeAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">Paid by Student (NPR)</label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">Payment Method</label>
                    <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="CASH">Cash</SelectItem>
                        <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                        <SelectItem value="CARD">Card</SelectItem>
                        <SelectItem value="ONLINE">Online</SelectItem>
                        <SelectItem value="CHEQUE">Cheque</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-border/60 pt-2.5">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={paidToTestCenter}
                      onChange={(e) => setPaidToTestCenter(e.target.checked)}
                      className="size-4 accent-primary rounded"
                    />
                    <span>Paid to Test Center (IDP / BC / Pearson)</span>
                  </label>
                  <Input
                    placeholder="Center payment ref / voucher no. (optional)"
                    value={testCenterPaymentRef}
                    onChange={(e) => setTestCenterPaymentRef(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Booking Status</label>
                  <Select value={status} onValueChange={(v) => setStatus(v as TestBookingStatus)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BOOKED">Booked</SelectItem>
                      <SelectItem value="RESCHEDULED">Rescheduled</SelectItem>
                      <SelectItem value="COMPLETED">Completed</SelectItem>
                      <SelectItem value="CANCELLED">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Notes</label>
                  <Input placeholder="Optional remarks" value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isSaving || (!editing && candidateType === 'INTERNAL' && !studentId)}>
                {isSaving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                {editing ? 'Update Booking' : 'Save Booking'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
