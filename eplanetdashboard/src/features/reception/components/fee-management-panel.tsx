import { useState, useMemo } from 'react'
import {
  Wallet, Mail, CheckCircle2, Clock, Search, DollarSign, RefreshCw, Plus, Trash2,
  FileText, Lock, History, AlertTriangle, Receipt, Printer, ChevronDown, UserPlus, MessageCircle
} from 'lucide-react'
import { WhatsAppMessageDialog } from '@/features/students/components/whatsapp-message-dialog'
import { normalizeWhatsAppPhone } from '@/lib/whatsapp'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import { printFeeReceipt } from './fee-receipt-print'
import { groupFeesByStudent } from '../lib/fee-grouping'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { PersonAvatar } from '@/components/ui/avatar'
import { SearchableStudentPicker } from '@/components/shared/searchable-student-picker'
import { useStudentsStore } from '@/features/students/store'
import { useStudents } from '@/hooks/use-students'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import type { FeePaymentStatus } from '@/types'
import { api, isMockMode } from '@/lib/api-client'
import { useAuthStore } from '@/store/auth-store'
import { usePayments, useMissingEnrolledPayments, paymentKeys } from '@/hooks/use-payments'
import { useQueryClient } from '@tanstack/react-query'
import type { ApiPaymentItem, ApiPaymentTransaction } from '@/api/payment-api'

const FEE_CATEGORY_OPTIONS = [
  { value: 'Class Fee', label: 'Class Fee (IELTS/PTE)' },
  { value: 'IELTS Test Booking', label: 'IELTS Test Booking' },
  { value: 'PTE Test Booking', label: 'PTE Test Booking' },
  { value: 'Registration Fee', label: 'Registration Fee' },
  { value: 'Application Fee', label: 'Application Fee' },
  { value: 'Tuition Fee', label: 'Tuition Fee' },
  { value: 'Visa Processing Fee', label: 'Visa Processing Fee' },
] as const

export interface DisplayTransactionRecord {
  id: string
  paymentId: string
  studentId: string
  studentName: string
  studentEmail: string
  studentPhone: string
  feeCategory: string
  amount: number
  currency: string
  method: string
  receiptNumber?: string | null
  paidAt: string
  notes?: string | null
  parentRecord: DisplayFeeRecord
}

export interface DisplayFeeRecord {
  id: string
  studentId: string
  studentName: string
  studentEmail: string
  studentPhone: string
  feeCategory: string
  totalAmount: number
  paidAmount: number
  dueAmount: number
  currency: string
  status: FeePaymentStatus
  dueDate?: string
  lastPaymentDate?: string
  createdAt?: string
  updatedAt?: string
  activityAt?: string
  lastReminderSentAt?: string
  notes?: string
  transactions?: ApiPaymentTransaction[]
  source: 'database'
}

export function FeeManagementPanel() {
  const storeStudents = useStudentsStore((s) => s.students)
  const currentUser = useAuthStore((s) => s.currentUser)
  const queryClient = useQueryClient()
  const isMock = isMockMode()
  const canCreateFee = ['super_admin', 'front_desk'].includes(currentUser.role)
  const canManageFees = canCreateFee
  const canSendReminder = ['super_admin', 'front_desk'].includes(currentUser.role)
  const canDeleteFee = currentUser.role === 'super_admin'

  // ── 1. TanStack Query for Live Database Payments ───────────────────────────
  const {
    data: dbPayments,
    isLoading: isPaymentsLoading,
    isError: isPaymentsError,
    error: paymentsError,
    refetch: refetchPayments,
    isFetching: isPaymentsFetching,
  } = usePayments({ limit: 500 })

  const {
    data: missingEnrolledData,
    isLoading: isMissingEnrolledLoading,
    refetch: refetchMissingEnrolled,
  } = useMissingEnrolledPayments()

  const missingEnrolled = missingEnrolledData || []

  // ── 2. Database Fee List ────────────────────────────────────────────────────
  const combinedFees = useMemo<DisplayFeeRecord[]>(() => {
    if (isMock) {
      return []
    }

    const liveList: DisplayFeeRecord[] = (dbPayments || []).map((p: ApiPaymentItem) => ({
      id: p.id,
      studentId: p.studentId,
      studentName: p.studentName || 'Unknown Student',
      studentEmail: p.studentEmail || 'N/A',
      studentPhone: p.studentPhone || 'N/A',
      feeCategory: p.feeCategory || 'Fee',
      totalAmount: p.totalAmount,
      paidAmount: p.paidAmount,
      dueAmount: p.dueAmount,
      currency: p.currency || 'NPR',
      status: p.status,
      dueDate: p.dueDate || (p.createdAt ? dayjs(p.createdAt).format('YYYY-MM-DD') : 'N/A'),
      lastPaymentDate: p.lastPaymentDate ? dayjs(p.lastPaymentDate).format('YYYY-MM-DD') : undefined,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      activityAt: p.activityAt,
      lastReminderSentAt: p.lastReminderSentAt,
      notes: p.notes,
      transactions: p.transactions || [],
      source: 'database' as const,
    }))

    return liveList
  }, [isMock, dbPayments])

  const [activeView, setActiveView] = useState<'fees' | 'transactions' | 'missing'>('fees')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | FeePaymentStatus>('ALL')
  const [missingSearchQuery, setMissingSearchQuery] = useState('')
  const [expandedStudents, setExpandedStudents] = useState<Record<string, boolean>>({})
  const [whatsappFeeRecord, setWhatsappFeeRecord] = useState<DisplayFeeRecord | null>(null)
  const [txSearchQuery, setTxSearchQuery] = useState('')
  const [txMethodFilter, setTxMethodFilter] = useState<string>('ALL')
  const [studentSearch, setStudentSearch] = useState('')
  const debouncedStudentSearch = useDebouncedValue(studentSearch.trim(), 300)

  function toggleStudentExpanded(studentId: string) {
    setExpandedStudents((prev) => ({
      ...prev,
      [studentId]: !prev[studentId],
    }))
  }

  // ── 3. Flattened Transactions Across All Fee Records ────────────────────────
  const allTransactions = useMemo<DisplayTransactionRecord[]>(() => {
    const list: DisplayTransactionRecord[] = []
    combinedFees.forEach((fee) => {
      (fee.transactions || []).forEach((tx) => {
        list.push({
          id: tx.id,
          paymentId: tx.paymentId || fee.id,
          studentId: fee.studentId,
          studentName: fee.studentName,
          studentEmail: fee.studentEmail,
          studentPhone: fee.studentPhone,
          feeCategory: fee.feeCategory,
          amount: Number(tx.amount) || 0,
          currency: fee.currency || 'NPR',
          method: (tx.method || 'CASH').toUpperCase(),
          receiptNumber: tx.receiptNumber,
          paidAt: tx.paidAt || (fee.lastPaymentDate ? new Date(fee.lastPaymentDate).toISOString() : new Date().toISOString()),
          notes: tx.notes,
          parentRecord: fee,
        })
      })
    })
    return list.sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime())
  }, [combinedFees])

  const filteredTransactions = useMemo(() => {
    return allTransactions.filter((tx) => {
      const q = txSearchQuery.toLowerCase().trim()
      const matchesSearch =
        !q ||
        tx.studentName.toLowerCase().includes(q) ||
        tx.studentEmail.toLowerCase().includes(q) ||
        tx.feeCategory.toLowerCase().includes(q) ||
        (tx.receiptNumber && tx.receiptNumber.toLowerCase().includes(q)) ||
        (tx.notes && tx.notes.toLowerCase().includes(q)) ||
        tx.method.toLowerCase().includes(q)
      const matchesMethod =
        txMethodFilter === 'ALL' ||
        tx.method === txMethodFilter ||
        (txMethodFilter === 'BANK_TRANSFER' && (tx.method.includes('BANK') || tx.method.includes('ONLINE') || tx.method.includes('FONEPAY')))
      return matchesSearch && matchesMethod
    })
  }, [allTransactions, txSearchQuery, txMethodFilter])

  const totalTransactionAmount = useMemo(() => {
    return allTransactions.reduce((acc, tx) => acc + tx.amount, 0)
  }, [allTransactions])

  // Modals & Inspection States
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [preselectedStudent, setPreselectedStudent] = useState<{
    id: string
    name: string
    email: string
    phone: string
    studentId: string
  } | null>(null)
  const [feeCategory, setFeeCategory] = useState('Class Fee')
  const [totalAmountInput, setTotalAmountInput] = useState('2500')
  const [paidAmountInput, setPaidAmountInput] = useState('0')
  const [paymentMethod, setPaymentMethod] = useState('Cash')
  const [notesInput, setNotesInput] = useState('')
  const [isCreatingFee, setIsCreatingFee] = useState(false)

  // Edit Modal State
  const [editRecord, setEditRecord] = useState<DisplayFeeRecord | null>(null)
  const [newFeeCategory, setNewFeeCategory] = useState<string>('Class Fee')
  const [newTotalAmount, setNewTotalAmount] = useState<number>(0)
  const [newPaidAmount, setNewPaidAmount] = useState<number>(0)
  const [newStatus, setNewStatus] = useState<FeePaymentStatus>('FULL_PAID')
  const [updateNotes, setUpdateNotes] = useState('')
  const [isUpdatingFee, setIsUpdatingFee] = useState(false)

  // Installment Modal State
  const [installmentRecord, setInstallmentRecord] = useState<DisplayFeeRecord | null>(null)
  const [installmentAmountInput, setInstallmentAmountInput] = useState('')
  const [installmentMethod, setInstallmentMethod] = useState('Cash')
  const [installmentNotes, setInstallmentNotes] = useState('')
  const [isRecordingInstallment, setIsRecordingInstallment] = useState(false)

  // Mail Modal State
  const [mailRecord, setMailRecord] = useState<DisplayFeeRecord | null>(null)
  const [emailSubject, setEmailSubject] = useState('')
  const [emailBody, setEmailBody] = useState('')
  const [isSendingReminder, setIsSendingReminder] = useState(false)

  // Delete Confirmation State
  const [deleteRecord, setDeleteRecord] = useState<DisplayFeeRecord | null>(null)

  // Transaction History Modal State (Read-Only)
  const [historyRecord, setHistoryRecord] = useState<DisplayFeeRecord | null>(null)

  // Server-side searchable student options for Fee Creation picker
  const {
    data: liveStudentsData,
    isLoading: isStudentsLoading,
    isError: isStudentsError,
    refetch: refetchStudents,
  } = useStudents(
    isMock
      ? { limit: 500 }
      : {
          limit: 50,
          search: debouncedStudentSearch || undefined,
          stageIn: 'LEAD,PROSPECT,ENROLLED,APPLIED,OFFER_RECEIVED,VISA_APPLIED,VISA_APPROVED,DEPARTED,LOST',
        },
    { enabled: isCreateOpen && !isMock && canCreateFee }
  )

  const allStudents = useMemo(() => {
    const baseList = isMock
      ? storeStudents.map((s) => ({
          id: s.id,
          name: s.name,
          email: s.email,
          phone: s.phone,
          studentId: s.studentId,
        }))
      : (liveStudentsData?.students || []).map((s) => ({
          id: s.id,
          name: `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'Unknown Student',
          email: s.email || '',
          phone: s.phone || '',
          studentId: s.id,
        }))

    if (preselectedStudent && !baseList.some((s) => s.id === preselectedStudent.id)) {
      return [preselectedStudent, ...baseList]
    }
    return baseList
  }, [isMock, liveStudentsData, storeStudents, preselectedStudent])

  // Computed Statistics
  const stats = useMemo(() => {
    const list = combinedFees
    const totalCollected = list.reduce((acc, f) => acc + (f.paidAmount || 0), 0)
    const totalDue = list.reduce((acc, f) => acc + (f.dueAmount || 0), 0)
    const fullyPaidCount = list.filter((f) => f.status === 'FULL_PAID').length
    const dueCount = list.filter((f) => f.status === 'DUE').length
    const unpaidCount = list.filter((f) => f.status === 'UNPAID').length

    return { totalCollected, totalDue, fullyPaidCount, dueCount, unpaidCount }
  }, [combinedFees])

  // Filtered Fee Roster
  const filteredFees = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    return combinedFees.filter((fee) => {
      const matchesSearch =
        !q ||
        fee.studentName.toLowerCase().includes(q) ||
        fee.studentEmail.toLowerCase().includes(q) ||
        fee.studentPhone.toLowerCase().includes(q) ||
        fee.feeCategory.toLowerCase().includes(q) ||
        (fee.notes && fee.notes.toLowerCase().includes(q))
      const matchesStatus = statusFilter === 'ALL' || fee.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [combinedFees, searchQuery, statusFilter])

  // Unified Student Fee Cards (groups multiple fees per student, newest activity first)
  const groupedFeeCards = useMemo(() => groupFeesByStudent(filteredFees), [filteredFees])

  // Filtered Missing Enrolled Students
  const filteredMissingEnrolled = useMemo(() => {
    const q = missingSearchQuery.toLowerCase().trim()
    if (!q) return missingEnrolled
    return missingEnrolled.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.studentPhone.toLowerCase().includes(q) ||
        s.studentEmail.toLowerCase().includes(q) ||
        (s.className && s.className.toLowerCase().includes(q)) ||
        (s.courseType && s.courseType.toLowerCase().includes(q))
    )
  }, [missingEnrolled, missingSearchQuery])

  function handleOpenCreateForStudent(
    student: { id: string; name: string; email?: string; phone?: string },
    suggestedCategory = 'Class Fee'
  ) {
    setPreselectedStudent({
      id: student.id,
      name: student.name,
      email: student.email && student.email !== 'N/A' ? student.email : '',
      phone: student.phone && student.phone !== 'N/A' ? student.phone : '',
      studentId: student.id,
    })
    setSelectedStudentId(student.id)
    setFeeCategory(suggestedCategory)
    setIsCreateOpen(true)
  }

  // Open Edit Modal
  function handleOpenUpdateModal(record: DisplayFeeRecord) {
    setEditRecord(record)
    setNewFeeCategory(record.feeCategory || 'Class Fee')
    setNewTotalAmount(record.totalAmount)
    setNewPaidAmount(record.paidAmount)
    setNewStatus(record.status)
    setUpdateNotes(record.notes || '')
  }

  // ── Handle Fee Status Update ───────────────────────────────
  async function handleSaveFeeStatus() {
    if (!editRecord || !canManageFees || isUpdatingFee) return
    const total = Number(newTotalAmount)
    const collected = editRecord.paidAmount

    if (!Number.isFinite(total) || total <= 0) {
      toast.error('Total fee amount must be greater than 0')
      return
    }
    if (total < collected) {
      toast.error(`Total amount cannot be lower than already collected amount (${editRecord.currency} ${collected.toLocaleString()})`)
      return
    }

    let finalStatus: FeePaymentStatus = newStatus
    if (newStatus !== 'CANCELLED') {
      if (collected >= total && total > 0) finalStatus = 'FULL_PAID'
      else if (collected > 0 && collected < total) finalStatus = 'DUE'
      else finalStatus = 'UNPAID'
    }

    if (isMock) {
      toast.success('Fee record updated (demo mode)')
      setEditRecord(null)
      return
    }

    setIsUpdatingFee(true)
    try {
      await api.patch(`/payments/${editRecord.id}`, {
        feeCategory: newFeeCategory.trim() || editRecord.feeCategory,
        totalAmount: total,
        status: finalStatus,
        notes: updateNotes.trim() || undefined,
      })
      toast.success('Payment record updated successfully')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: paymentKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['payments'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      setEditRecord(null)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update payment record')
    } finally {
      setIsUpdatingFee(false)
    }
  }

  function handleOpenInstallmentModal(record: DisplayFeeRecord) {
    setInstallmentRecord(record)
    setInstallmentAmountInput(record.dueAmount > 0 ? String(record.dueAmount) : '')
    setInstallmentMethod('Cash')
    setInstallmentNotes('')
  }

  // ── Handle Record Subsequent Installment ───────────────────
  async function handleRecordInstallment() {
    if (!installmentRecord || !canManageFees || isRecordingInstallment) return
    const amount = Number(installmentAmountInput)
    const remainingDue = Math.max(0, installmentRecord.dueAmount)

    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Installment amount must be greater than 0')
      return
    }
    if (amount > remainingDue) {
      toast.error(`Installment amount cannot exceed remaining due (${installmentRecord.currency} ${remainingDue.toLocaleString()})`)
      return
    }
    if (!installmentMethod.trim()) {
      toast.error('Please select a payment method')
      return
    }

    if (isMock) {
      toast.success('Installment recorded (demo mode)')
      setInstallmentRecord(null)
      return
    }

    setIsRecordingInstallment(true)
    try {
      await api.post(`/payments/${installmentRecord.id}/transactions`, {
        amount,
        paymentMethod: installmentMethod,
        notes: installmentNotes.trim() || undefined,
      })
      toast.success('Installment recorded successfully')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: paymentKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['payments'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      setInstallmentRecord(null)
      setInstallmentAmountInput('')
      setInstallmentNotes('')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to record installment')
    } finally {
      setIsRecordingInstallment(false)
    }
  }

  // ── Handle Create New Fee Record ───────────────────────────
  async function handleCreateFeeRecord() {
    if (!canCreateFee) {
      toast.error('You do not have permission to create fee records')
      return
    }
    if (!selectedStudentId) {
      toast.error('Please select a student')
      return
    }
    if (!feeCategory.trim()) {
      toast.error('Please select a fee category')
      return
    }

    const total = Number(totalAmountInput)
    const paid = Number(paidAmountInput || 0)

    if (!Number.isFinite(total) || total <= 0) {
      toast.error('Total amount must be greater than 0')
      return
    }
    if (!Number.isFinite(paid) || paid < 0) {
      toast.error('Paid amount cannot be negative')
      return
    }
    if (paid > total) {
      toast.error('Paid amount cannot exceed total amount')
      return
    }
    if (paid > 0 && !paymentMethod.trim()) {
      toast.error('Please select a payment method')
      return
    }

    if (isMock) {
      toast.success('Fee record created (demo mode)')
      setIsCreateOpen(false)
      return
    }

    setIsCreatingFee(true)
    try {
      await api.post('/payments', {
        studentId: selectedStudentId,
        feeCategory: feeCategory.trim(),
        totalAmount: total,
        paidAmount: paid,
        paymentMethod,
        notes: notesInput.trim() || undefined,
      })
      toast.success('Student fee record created successfully')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: paymentKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['payments'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      setIsCreateOpen(false)
      setSelectedStudentId('')
      setPreselectedStudent(null)
      setPaidAmountInput('0')
      setNotesInput('')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create fee record')
    } finally {
      setIsCreatingFee(false)
    }
  }

  // Open Mail Modal
  function handleOpenMailModal(record: DisplayFeeRecord) {
    setMailRecord(record)
    setEmailSubject(`Fee Payment Reminder — ${record.feeCategory} Due (${record.currency} ${record.dueAmount.toLocaleString()})`)
    setEmailBody(
      `Dear ${record.studentName},\n\nThis is a friendly notice from DreamSky Education Consultancy regarding your outstanding ${record.feeCategory}.\n\n` +
      `Details:\n- Fee Description: ${record.feeCategory}\n- Outstanding Due: ${record.currency} ${record.dueAmount.toLocaleString()}\n- Due Date: ${record.dueDate || 'N/A'}\n\n` +
      `Please clear your due fee at the Front Desk or transfer via online banking at your earliest convenience.\n\nThank you,\nFront Desk Team\nDreamSky Education Consultancy`
    )
  }

  // ── Handle Send Fee Due Mail ───────────────────────────────
  async function handleSendFeeEmail() {
    if (!mailRecord || !canSendReminder || isSendingReminder) return
    if (mailRecord.dueAmount <= 0) {
      toast.error('Cannot send reminder when there is no outstanding balance')
      return
    }
    if (!mailRecord.studentEmail || !mailRecord.studentEmail.includes('@')) {
      toast.error('Student does not have a valid email address on record')
      return
    }
    if (isMock) {
      toast.success('Fee reminder email simulated (demo mode)')
      setMailRecord(null)
      return
    }

    setIsSendingReminder(true)
    try {
      await api.post(`/payments/${mailRecord.id}/remind`)
      toast.success(`Fee reminder sent to ${mailRecord.studentName}`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: paymentKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['payments'] }),
      ])
      setMailRecord(null)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to dispatch payment reminder email')
    } finally {
      setIsSendingReminder(false)
    }
  }

  // ── Handle Delete Fee Record (Preserve Financial Audit History) ────────────
  async function handleDeleteFee() {
    toast.error('Financial transactions cannot be deleted directly to preserve ledger and audit history. Please update status or record adjustments.')
    setDeleteRecord(null)
  }

  const hasUnverifiedPaymentState = !isMock && (isPaymentsLoading || isPaymentsError)
  const unverifiedDisplayValue = isPaymentsError ? '—' : '…'

  return (
    <Card className="shadow-sm border-border/80">
      <CardHeader className="border-b border-border/60 pb-5">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 border border-primary/20 text-primary shrink-0">
                <Wallet className="size-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                    Fee & Payment Management
                  </CardTitle>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-semibold gap-1.5 py-0 px-2 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25"
                  >
                    <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live Ledger
                  </Badge>
                  {!canManageFees && (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-semibold gap-1 py-0 px-2 bg-muted text-muted-foreground border-border"
                    >
                      <Lock className="size-2.5" />
                      View Only
                    </Badge>
                  )}
                </div>
                <CardDescription className="text-xs text-muted-foreground mt-0.5">
                  Track student fee schedules, installment records, and financial transaction histories.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isMock && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1.5 border-border hover:bg-muted"
                  onClick={() => {
                    refetchPayments()
                    refetchMissingEnrolled()
                  }}
                  disabled={isPaymentsFetching}
                >
                  <RefreshCw className={`size-3.5 ${isPaymentsFetching ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>
              )}
              {canCreateFee && (
                <Button
                  size="sm"
                  className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 text-xs h-8 shadow-sm font-medium"
                  onClick={() => {
                    setPreselectedStudent(null)
                    setSelectedStudentId('')
                    setIsCreateOpen(true)
                  }}
                >
                  <Plus className="size-3.5" />
                  Add Student Fee
                </Button>
              )}
            </div>
          </div>

          {/* Metric Summary Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-border/70 bg-gradient-to-br from-emerald-500/5 via-card to-card p-3.5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted-foreground">Total Fee Collected</span>
                <span className="flex size-6 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="size-3.5" />
                </span>
              </div>
              <p className="mt-2 text-xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
                {hasUnverifiedPaymentState ? unverifiedDisplayValue : `NPR ${stats.totalCollected.toLocaleString()}`}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {hasUnverifiedPaymentState ? (
                  isPaymentsError ? 'Unable to load payment records' : 'Loading verified ledger…'
                ) : (
                  <>
                    <span className="font-semibold text-foreground">{stats.fullyPaidCount}</span> fully paid accounts
                  </>
                )}
              </p>
            </div>

            <div className="rounded-xl border border-border/70 bg-gradient-to-br from-amber-500/5 via-card to-card p-3.5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted-foreground">Outstanding Fee Records</span>
                <span className="flex size-6 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  <Clock className="size-3.5" />
                </span>
              </div>
              <p className="mt-2 text-xl font-bold tracking-tight text-amber-600 dark:text-amber-400">
                {hasUnverifiedPaymentState ? unverifiedDisplayValue : `NPR ${stats.totalDue.toLocaleString()}`}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {hasUnverifiedPaymentState ? (
                  isPaymentsError ? 'Unable to load pending balances' : 'Loading pending balances…'
                ) : (
                  <>
                    <span className="font-semibold text-foreground">{stats.dueCount + stats.unpaidCount}</span> pending balances
                  </>
                )}
              </p>
            </div>

            <div className="rounded-xl border border-border/70 bg-gradient-to-br from-primary/5 via-card to-card p-3.5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted-foreground">Total Fee Records</span>
                <span className="flex size-6 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <FileText className="size-3.5" />
                </span>
              </div>
              <p className="mt-2 text-xl font-bold tracking-tight text-foreground">
                {hasUnverifiedPaymentState ? (
                  unverifiedDisplayValue
                ) : (
                  <>
                    {combinedFees.length} <span className="text-xs font-normal text-muted-foreground">records</span>
                  </>
                )}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {hasUnverifiedPaymentState
                  ? (isPaymentsError ? 'Connection error' : 'Syncing fee schedules…')
                  : 'Active student fee schedules'}
              </p>
            </div>

            <div className="rounded-xl border border-border/70 bg-gradient-to-br from-sky-500/5 via-card to-card p-3.5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted-foreground">Transactions Recorded</span>
                <span className="flex size-6 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
                  <Receipt className="size-3.5" />
                </span>
              </div>
              <p className="mt-2 text-xl font-bold tracking-tight text-sky-600 dark:text-sky-400">
                {hasUnverifiedPaymentState ? (
                  unverifiedDisplayValue
                ) : (
                  <>
                    {allTransactions.length} <span className="text-xs font-normal text-muted-foreground">receipts</span>
                  </>
                )}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground truncate">
                {hasUnverifiedPaymentState
                  ? (isPaymentsError ? 'Connection error' : 'Syncing receipts…')
                  : `NPR ${totalTransactionAmount.toLocaleString()} total receipts`}
              </p>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-5">
        {/* Error State Banner */}
        {isPaymentsError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50/90 p-4 text-xs text-rose-900 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="size-4 text-rose-600" />
                Error Loading Database Payments
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs border-rose-300 bg-white hover:bg-rose-100 text-rose-800"
                onClick={() => {
                  refetchPayments()
                  refetchMissingEnrolled()
                }}
              >
                <RefreshCw className="size-3 mr-1" /> Retry Connection
              </Button>
            </div>
            <p className="text-rose-700">
              {paymentsError?.message || 'Failed to fetch live payments from GET /api/payments. Please verify network or session.'}
            </p>
          </div>
        )}

        {/* View Switcher Tabs (Fee Ledgers vs All Transactions vs Missing Fee Records) */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-muted/60 border border-border/50">
            <button
              type="button"
              onClick={() => setActiveView('fees')}
              className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                activeView === 'fees'
                  ? 'bg-background text-foreground shadow-sm font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Wallet className="size-3.5" />
              <span>Fee Ledgers</span>
              <Badge variant="secondary" className="text-[10px] py-0 px-1.5 h-4 ml-0.5">
                {groupedFeeCards.length}
              </Badge>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('transactions')}
              className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                activeView === 'transactions'
                  ? 'bg-background text-foreground shadow-sm font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Receipt className="size-3.5" />
              <span>All Transactions</span>
              <Badge variant="secondary" className="text-[10px] py-0 px-1.5 h-4 ml-0.5">
                {allTransactions.length}
              </Badge>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('missing')}
              className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                activeView === 'missing'
                  ? 'bg-background text-foreground shadow-sm font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <UserPlus className="size-3.5" />
              <span>Missing Fee Records</span>
              <Badge variant="secondary" className="text-[10px] py-0 px-1.5 h-4 ml-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-300">
                {missingEnrolled.length}
              </Badge>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Operating Currency:</span>
            <Badge variant="outline" className="font-mono text-[11px] font-semibold text-foreground bg-muted/30">
              NPR (Nepalese Rupee)
            </Badge>
          </div>
        </div>

        {/* VIEW 1: FEE LEDGERS (Grouped One Card per Student, Newest Activity First) */}
        {activeView === 'fees' && (
          <div className="space-y-4">
            {/* Search & Filter Toolbar */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  placeholder="Search student, email, phone, or category…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant={statusFilter === 'ALL' ? 'default' : 'outline'}
                  className="h-8 text-xs px-2.5"
                  onClick={() => setStatusFilter('ALL')}
                >
                  All Status ({combinedFees.length})
                </Button>
                <Button
                  size="sm"
                  variant={statusFilter === 'FULL_PAID' ? 'default' : 'outline'}
                  className="h-8 text-xs px-2.5"
                  onClick={() => setStatusFilter('FULL_PAID')}
                >
                  Fully Paid ({stats.fullyPaidCount})
                </Button>
                <Button
                  size="sm"
                  variant={statusFilter === 'DUE' ? 'default' : 'outline'}
                  className="h-8 text-xs px-2.5"
                  onClick={() => setStatusFilter('DUE')}
                >
                  Due ({stats.dueCount})
                </Button>
                <Button
                  size="sm"
                  variant={statusFilter === 'UNPAID' ? 'default' : 'outline'}
                  className="h-8 text-xs px-2.5"
                  onClick={() => setStatusFilter('UNPAID')}
                >
                  Unpaid ({stats.unpaidCount})
                </Button>
              </div>
            </div>

            {/* Unified Student Fee Cards (Uniform 5-Column Accordion) */}
            {isPaymentsLoading && !isMock ? (
              <div className="rounded-xl border border-border/70 bg-background py-10 text-center text-xs text-muted-foreground">
                <div className="flex flex-col items-center justify-center gap-2">
                  <RefreshCw className="size-5 animate-spin text-primary" />
                  <span>Loading verified payment records from database…</span>
                </div>
              </div>
            ) : isPaymentsError && !isMock ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 py-10 text-center text-xs text-rose-900">
                <div className="flex flex-col items-center justify-center gap-2 px-4">
                  <AlertTriangle className="size-5 text-rose-600" />
                  <span className="font-semibold">Failed to load verified payment records</span>
                  <span className="text-rose-700 max-w-md">
                    {paymentsError?.message || 'Unable to reach the payment server. Please retry or sign in again.'}
                  </span>
                </div>
              </div>
            ) : groupedFeeCards.length === 0 ? (
              <div className="rounded-xl border border-border/70 bg-background py-8 text-center text-xs text-muted-foreground">
                No fee records found matching your query.
              </div>
            ) : (
              <div className="space-y-2">
                {/* Aligned Column Header Bar */}
                <div className="hidden lg:grid lg:grid-cols-[minmax(240px,1.5fr)_165px_240px_110px_170px] items-center gap-3 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground bg-muted/40 rounded-lg border border-border/60">
                  <span>Student</span>
                  <span>Fee Type</span>
                  <div className="grid grid-cols-3 gap-2">
                    <span>Total</span>
                    <span>Paid</span>
                    <span>Due</span>
                  </div>
                  <span>Status</span>
                  <span className="text-right">Actions</span>
                </div>

                {groupedFeeCards.map((group) => {
                  const isMultiFee = group.records.length > 1
                  const isExpanded = Boolean(expandedStudents[group.studentId])
                  const primaryFee = group.records[0]

                  const renderStatusBadge = (status: FeePaymentStatus) => {
                    if (status === 'FULL_PAID') {
                      return (
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 border-emerald-300 dark:border-emerald-800 whitespace-nowrap">
                          Fully Paid
                        </Badge>
                      )
                    }
                    if (status === 'DUE') {
                      return (
                        <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 border-amber-300 dark:border-amber-800 whitespace-nowrap">
                          Fee Due
                        </Badge>
                      )
                    }
                    if (status === 'UNPAID') {
                      return (
                        <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 border-rose-300 dark:border-rose-800 whitespace-nowrap">
                          Unpaid
                        </Badge>
                      )
                    }
                    return (
                      <Badge variant="secondary" className="text-muted-foreground whitespace-nowrap">
                        Cancelled
                      </Badge>
                    )
                  }

                  const renderFeeActions = (fee: DisplayFeeRecord) => {
                    const isPaid = fee.status === 'FULL_PAID'
                    const isCancelled = fee.status === 'CANCELLED'
                    const txCount = fee.transactions ? fee.transactions.length : 0

                    return (
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {fee.paidAmount > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] gap-1 px-2 text-foreground hover:bg-muted"
                            onClick={() => {
                              const latestTx = fee.transactions && fee.transactions.length > 0 ? fee.transactions[0] : undefined
                              printFeeReceipt({
                                receiptNumber: latestTx?.receiptNumber || fee.id.slice(-8).toUpperCase(),
                                studentName: fee.studentName,
                                studentEmail: fee.studentEmail,
                                studentPhone: fee.studentPhone,
                                feeCategory: fee.feeCategory,
                                currency: fee.currency,
                                amountPaidNow: fee.paidAmount,
                                totalFee: fee.totalAmount,
                                totalPaidToDate: fee.paidAmount,
                                dueAmount: fee.dueAmount,
                                paymentMethod: latestTx?.method || 'CASH',
                                paidAt: latestTx?.paidAt || fee.lastPaymentDate,
                                notes: latestTx?.notes || fee.notes,
                                status: fee.status,
                                issuedBy: currentUser.name,
                              })
                            }}
                          >
                            <Printer className="size-3" />
                            Receipt
                          </Button>
                        )}

                        {txCount > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] gap-1 px-2 text-primary hover:bg-primary/5"
                            onClick={() => setHistoryRecord(fee)}
                          >
                            <History className="size-3" />
                            History ({txCount})
                          </Button>
                        )}

                        {canManageFees && !isPaid && !isCancelled && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] gap-1 px-2 border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400"
                            onClick={() => handleOpenInstallmentModal(fee)}
                          >
                            <Plus className="size-3" />
                            Installment
                          </Button>
                        )}

                        {canManageFees && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] gap-1 px-2 text-muted-foreground hover:text-foreground"
                            onClick={() => handleOpenUpdateModal(fee)}
                          >
                            <RefreshCw className="size-3 text-muted-foreground" />
                            Update Fee
                          </Button>
                        )}

                        {!isPaid && !isCancelled && canSendReminder && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] gap-1 px-2 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                            onClick={() => setWhatsappFeeRecord(fee)}
                            title={
                              normalizeWhatsAppPhone(fee.studentPhone === 'N/A' ? '' : fee.studentPhone).valid
                                ? `Send WhatsApp fee reminder to ${fee.studentName}`
                                : 'No valid WhatsApp number on record'
                            }
                          >
                            <MessageCircle className="size-3" />
                            WhatsApp
                          </Button>
                        )}

                        {!isPaid && !isCancelled && canSendReminder && (
                          <Button
                            size="sm"
                            variant="default"
                            className="h-7 text-[11px] gap-1 px-2 bg-amber-600 hover:bg-amber-700 text-white"
                            onClick={() => handleOpenMailModal(fee)}
                          >
                            <Mail className="size-3" />
                            Send Mail
                          </Button>
                        )}

                        {canDeleteFee && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] gap-1 px-2 border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900 dark:text-rose-400"
                            onClick={() => setDeleteRecord(fee)}
                          >
                            <Trash2 className="size-3" />
                            Delete
                          </Button>
                        )}

                        {isCancelled && (
                          <span className="sr-only">Cancelled fee row</span>
                        )}
                      </div>
                    )
                  }

                  return (
                    <div
                      key={group.studentId}
                      className={`rounded-xl border transition-all duration-200 overflow-hidden bg-background ${
                        isExpanded
                          ? 'border-primary/40 shadow-sm'
                          : 'border-border/70 hover:border-border'
                      }`}
                    >
                      {/* Uniform 5-Column Card Header Row (Click anywhere to expand/collapse) */}
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => toggleStudentExpanded(group.studentId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            toggleStudentExpanded(group.studentId)
                          }
                        }}
                        className={`grid grid-cols-1 lg:grid-cols-[minmax(240px,1.5fr)_165px_240px_110px_170px] items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${
                          isExpanded ? 'bg-muted/35' : 'hover:bg-muted/25'
                        }`}
                      >
                        {/* Col 1: Student */}
                        <div className="flex items-center gap-3 min-w-0">
                          <PersonAvatar name={group.studentName} className="size-8 shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="text-xs font-semibold text-foreground truncate">
                                {group.studentName}
                              </p>
                              {isMultiFee && (
                                <Badge className="bg-primary/10 text-primary border-primary/25 text-[10px] py-0 px-1.5 shrink-0">
                                  {group.records.length} Fees
                                </Badge>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2.5 text-[11px] text-muted-foreground mt-0.5 truncate">
                              {group.studentPhone && group.studentPhone !== 'N/A' && (
                                <span>{group.studentPhone}</span>
                              )}
                              {group.studentEmail && group.studentEmail !== 'N/A' && (
                                <span className="truncate">{group.studentEmail}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Col 2: Fee Type */}
                        <div className="min-w-0">
                          {isMultiFee ? (
                            <div className="space-y-0.5">
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-background font-medium">
                                {group.feeCategories.length} Fee Types
                              </Badge>
                              <p className="text-[10px] text-muted-foreground">
                                {isExpanded ? 'Click to collapse' : 'Click card to view'}
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-medium truncate max-w-full">
                                {primaryFee.feeCategory}
                              </Badge>
                              <p className="text-[10px] text-muted-foreground">
                                {primaryFee.lastPaymentDate || primaryFee.dueDate || 'N/A'}
                              </p>
                            </div>
                          )}
                        </div>

                        {/* Col 3: Total / Paid / Due (Strict Tabular Columns) */}
                        <div className="grid grid-cols-3 gap-2 w-full lg:w-[240px] text-xs tabular-nums">
                          <div>
                            <p className="text-[10px] text-muted-foreground lg:hidden">Total</p>
                            <p className="font-semibold text-foreground whitespace-nowrap">
                              {group.currency} {group.totalAmount.toLocaleString()}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-muted-foreground lg:hidden">Paid</p>
                            <p className="font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                              {group.currency} {group.paidAmount.toLocaleString()}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-muted-foreground lg:hidden">Due</p>
                            <p className="font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                              {group.currency} {group.dueAmount.toLocaleString()}
                            </p>
                          </div>
                        </div>

                        {/* Col 4: Status */}
                        <div className="flex items-center">
                          {renderStatusBadge(group.overallStatus)}
                        </div>

                        {/* Col 5: Compact Row Controls */}
                        <div
                          className="flex items-center justify-end gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {!isMultiFee && primaryFee.paidAmount > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] gap-1 px-2 text-foreground hover:bg-muted"
                              onClick={() => {
                                const latestTx =
                                  primaryFee.transactions && primaryFee.transactions.length > 0
                                    ? primaryFee.transactions[0]
                                    : undefined
                                printFeeReceipt({
                                  receiptNumber:
                                    latestTx?.receiptNumber || primaryFee.id.slice(-8).toUpperCase(),
                                  studentName: primaryFee.studentName,
                                  studentEmail: primaryFee.studentEmail,
                                  studentPhone: primaryFee.studentPhone,
                                  feeCategory: primaryFee.feeCategory,
                                  currency: primaryFee.currency,
                                  amountPaidNow: primaryFee.paidAmount,
                                  totalFee: primaryFee.totalAmount,
                                  totalPaidToDate: primaryFee.paidAmount,
                                  dueAmount: primaryFee.dueAmount,
                                  paymentMethod: latestTx?.method || 'CASH',
                                  paidAt: latestTx?.paidAt || primaryFee.lastPaymentDate,
                                  notes: latestTx?.notes || primaryFee.notes,
                                  status: primaryFee.status,
                                  issuedBy: currentUser.name,
                                })
                              }}
                            >
                              <Printer className="size-3" />
                              Receipt
                            </Button>
                          )}

                          {!isMultiFee &&
                            primaryFee.paidAmount === 0 &&
                            primaryFee.status !== 'CANCELLED' &&
                            canManageFees && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] gap-1 px-2 border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400"
                                onClick={() => handleOpenInstallmentModal(primaryFee)}
                              >
                                <Plus className="size-3" />
                                Installment
                              </Button>
                            )}

                          {isMultiFee && (
                            <Button
                              size="sm"
                              variant={isExpanded ? 'secondary' : 'outline'}
                              className="h-7 text-[11px] gap-1 px-2"
                              onClick={() => toggleStudentExpanded(group.studentId)}
                            >
                              {isExpanded ? 'Hide' : `View ${group.records.length} Fees`}
                              <ChevronDown
                                className={`size-3.5 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                              />
                            </Button>
                          )}

                          {!isMultiFee && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={isExpanded ? 'Collapse fee details' : 'Expand fee details'}
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                              onClick={() => toggleStudentExpanded(group.studentId)}
                            >
                              <ChevronDown
                                className={`size-4 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                              />
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Smooth Slide-Down Accordion Drawer Below Student Name */}
                      <div
                        className={`grid transition-all duration-300 ease-out ${
                          isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="border-t border-border/60 bg-muted/20 px-4 py-3 space-y-2.5">
                            {isMultiFee ? (
                              <div className="space-y-2">
                                {group.records.map((fee) => (
                                  <div
                                    key={fee.id}
                                    className="border-l-2 border-primary/50 pl-3 py-1.5 rounded-r-lg bg-background/70 border border-border/50 pr-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                                  >
                                    <div className="min-w-0 space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-xs font-semibold text-foreground">
                                          {fee.feeCategory}
                                        </span>
                                        {renderStatusBadge(fee.status)}
                                        <span className="text-[11px] text-muted-foreground">
                                          Date: {fee.lastPaymentDate || fee.dueDate || 'N/A'}
                                        </span>
                                      </div>
                                      {fee.notes && (
                                        <p className="text-[11px] text-muted-foreground truncate max-w-md">
                                          Note: {fee.notes}
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                                      <div className="flex items-center gap-4 text-xs tabular-nums whitespace-nowrap">
                                        <span>
                                          Total: <strong>{fee.currency} {fee.totalAmount.toLocaleString()}</strong>
                                        </span>
                                        <span className="text-emerald-600 dark:text-emerald-400">
                                          Paid: <strong>{fee.currency} {fee.paidAmount.toLocaleString()}</strong>
                                        </span>
                                        <span className="text-amber-600 dark:text-amber-400">
                                          Due: <strong>{fee.currency} {fee.dueAmount.toLocaleString()}</strong>
                                        </span>
                                      </div>
                                      {renderFeeActions(fee)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                                <div className="text-[11px] text-muted-foreground space-y-0.5 min-w-0">
                                  <p>
                                    <span className="font-medium text-foreground">{primaryFee.feeCategory}</span>
                                    {' • '}Date: {primaryFee.lastPaymentDate || primaryFee.dueDate || 'N/A'}
                                    {' • '}Transactions: {primaryFee.transactions?.length || 0}
                                  </p>
                                  {primaryFee.notes ? (
                                    <p className="truncate max-w-lg">Note: {primaryFee.notes}</p>
                                  ) : (
                                    <p className="italic">No remarks recorded</p>
                                  )}
                                </div>
                                {renderFeeActions(primaryFee)}
                              </div>
                            )}

                            {canCreateFee && (
                              <div className="flex justify-end pt-1 border-t border-border/40">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-[11px] gap-1 px-2 text-primary hover:bg-primary/10"
                                  onClick={() =>
                                    handleOpenCreateForStudent(
                                      {
                                        id: group.studentId,
                                        name: group.studentName,
                                        email: group.studentEmail,
                                        phone: group.studentPhone,
                                      },
                                      group.feeCategories.includes('Class Fee')
                                        ? 'IELTS Test Booking'
                                        : 'Class Fee'
                                    )
                                  }
                                >
                                  <Plus className="size-3" />
                                  Add Another Fee
                                </Button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* VIEW 3: MISSING FEE RECORDS (Enrolled IELTS/PTE Students With No Fee Yet) */}
        {activeView === 'missing' && (
          <div className="space-y-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  placeholder="Search missing enrolled students by name, phone, or class…"
                  value={missingSearchQuery}
                  onChange={(e) => setMissingSearchQuery(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Showing enrolled IELTS/PTE students with no fee record yet (newest enrolled first).
              </p>
            </div>

            <div className="rounded-lg border border-border/70 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 text-muted-foreground border-b border-border/60">
                    <tr>
                      <th className="p-3 font-semibold">Student</th>
                      <th className="p-3 font-semibold">Contact</th>
                      <th className="p-3 font-semibold">Class / Program</th>
                      <th className="p-3 font-semibold">Enrolled Date</th>
                      <th className="p-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 bg-background">
                    {isMissingEnrolledLoading && !isMock ? (
                      <tr>
                        <td colSpan={5} className="text-center py-8 text-muted-foreground">
                          Loading enrolled students missing fee records…
                        </td>
                      </tr>
                    ) : filteredMissingEnrolled.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-8 text-muted-foreground">
                          All enrolled students already have fee records!
                        </td>
                      </tr>
                    ) : (
                      filteredMissingEnrolled.map((student) => (
                        <tr key={student.studentId} className="hover:bg-muted/30 transition-colors">
                          <td className="p-3">
                            <div className="flex items-center gap-2.5">
                              <PersonAvatar name={student.studentName} className="size-7" />
                              <div>
                                <p className="font-semibold text-foreground">{student.studentName}</p>
                                <p className="text-[10px] text-muted-foreground">{student.currentStage}</p>
                              </div>
                            </div>
                          </td>
                          <td className="p-3">
                            <p className="text-foreground">{student.studentPhone}</p>
                            {student.studentEmail && student.studentEmail !== 'N/A' && (
                              <p className="text-[10px] text-muted-foreground">{student.studentEmail}</p>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {student.courseType && (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                  {student.courseType}
                                </Badge>
                              )}
                              <span className="text-muted-foreground">{student.className || 'Enrolled'}</span>
                            </div>
                          </td>
                          <td className="p-3 whitespace-nowrap text-muted-foreground">
                            {student.enrolledAt ? dayjs(student.enrolledAt).format('YYYY-MM-DD') : 'N/A'}
                          </td>
                          <td className="p-3 text-right">
                            {canCreateFee && (
                              <Button
                                size="sm"
                                className="h-7 text-[11px] gap-1 px-2.5 bg-primary text-primary-foreground hover:bg-primary/90"
                                onClick={() =>
                                  handleOpenCreateForStudent(
                                    {
                                      id: student.studentId,
                                      name: student.studentName,
                                      email: student.studentEmail,
                                      phone: student.studentPhone,
                                    },
                                    'Class Fee'
                                  )
                                }
                              >
                                <Plus className="size-3" />
                                Record Fee
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: ALL TRANSACTIONS */}
        {activeView === 'transactions' && (
          <div className="space-y-4">
            {/* Search & Method Filter Toolbar */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  placeholder="Search receipt #, student name, notes…"
                  value={txSearchQuery}
                  onChange={(e) => setTxSearchQuery(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant={txMethodFilter === 'ALL' ? 'default' : 'outline'}
                  className="h-8 text-xs px-2.5"
                  onClick={() => setTxMethodFilter('ALL')}
                >
                  All Methods ({allTransactions.length})
                </Button>
                <Button
                  size="sm"
                  variant={txMethodFilter === 'CASH' ? 'default' : 'outline'}
                  className="h-8 text-xs px-2.5"
                  onClick={() => setTxMethodFilter('CASH')}
                >
                  Cash
                </Button>
                <Button
                  size="sm"
                  variant={txMethodFilter === 'BANK_TRANSFER' ? 'default' : 'outline'}
                  className="h-8 text-xs px-2.5"
                  onClick={() => setTxMethodFilter('BANK_TRANSFER')}
                >
                  Bank / Online
                </Button>
                <Button
                  size="sm"
                  variant={txMethodFilter === 'CARD' ? 'default' : 'outline'}
                  className="h-8 text-xs px-2.5"
                  onClick={() => setTxMethodFilter('CARD')}
                >
                  Card
                </Button>
                <Button
                  size="sm"
                  variant={txMethodFilter === 'CHEQUE' ? 'default' : 'outline'}
                  className="h-8 text-xs px-2.5"
                  onClick={() => setTxMethodFilter('CHEQUE')}
                >
                  Cheque
                </Button>
              </div>
            </div>

            {/* Transactions Table */}
            <div className="rounded-lg border border-border/70 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 text-muted-foreground border-b border-border/60">
                    <tr>
                      <th className="p-3 font-semibold">Date & Time</th>
                      <th className="p-3 font-semibold">Receipt / Ref</th>
                      <th className="p-3 font-semibold">Student</th>
                      <th className="p-3 font-semibold">Fee Category</th>
                      <th className="p-3 font-semibold">Method</th>
                      <th className="p-3 font-semibold">Amount Paid</th>
                      <th className="p-3 font-semibold">Notes / Remarks</th>
                      <th className="p-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 bg-background">
                    {filteredTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="text-center py-8 text-muted-foreground">
                          No transactions found matching your filter criteria.
                        </td>
                      </tr>
                    ) : (
                      filteredTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-muted/30 transition-colors">
                          <td className="p-3 whitespace-nowrap text-muted-foreground">
                            {tx.paidAt ? dayjs(tx.paidAt).format('YYYY-MM-DD HH:mm') : 'N/A'}
                          </td>
                          <td className="p-3">
                            {tx.receiptNumber ? (
                              <Badge variant="outline" className="font-mono text-[11px] font-semibold bg-muted/40">
                                #{tx.receiptNumber}
                              </Badge>
                            ) : (
                              <span className="font-mono text-[11px] text-muted-foreground">
                                #{tx.id.slice(-6).toUpperCase()}
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <PersonAvatar name={tx.studentName} className="size-6" />
                              <div>
                                <p className="font-semibold text-foreground">{tx.studentName}</p>
                                <p className="text-[10px] text-muted-foreground">{tx.studentEmail}</p>
                              </div>
                            </div>
                          </td>
                          <td className="p-3 font-medium text-foreground">
                            {tx.feeCategory}
                          </td>
                          <td className="p-3">
                            <Badge variant="secondary" className="text-[10px] font-medium uppercase py-0.5 px-2">
                              {tx.method}
                            </Badge>
                          </td>
                          <td className="p-3 font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {tx.currency} {tx.amount.toLocaleString()}
                          </td>
                          <td className="p-3 text-muted-foreground max-w-xs truncate">
                            {tx.notes || '—'}
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-[11px] gap-1 px-2 text-foreground hover:bg-muted"
                                onClick={() =>
                                  printFeeReceipt({
                                    receiptNumber: tx.receiptNumber || tx.id.slice(-8).toUpperCase(),
                                    studentName: tx.studentName,
                                    studentEmail: tx.studentEmail,
                                    studentPhone: tx.studentPhone,
                                    feeCategory: tx.feeCategory,
                                    currency: tx.currency,
                                    amountPaidNow: tx.amount,
                                    totalFee: tx.parentRecord.totalAmount,
                                    totalPaidToDate: tx.parentRecord.paidAmount,
                                    dueAmount: tx.parentRecord.dueAmount,
                                    paymentMethod: tx.method,
                                    paidAt: tx.paidAt,
                                    notes: tx.notes,
                                    status: tx.parentRecord.status,
                                    issuedBy: currentUser.name,
                                  })
                                }
                              >
                                <Printer className="size-3" />
                                Receipt
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-[11px] gap-1 px-2 text-primary hover:bg-primary/10"
                                onClick={() => setHistoryRecord(tx.parentRecord)}
                              >
                                <History className="size-3" />
                                Inspect
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </CardContent>

      {/* CREATE STUDENT FEE MODAL */}
      <Dialog
        open={isCreateOpen && canCreateFee}
        onOpenChange={(open) => {
          setIsCreateOpen(open)
          if (!open) {
            setPreselectedStudent(null)
            setSelectedStudentId('')
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Plus className="size-4 text-primary" />
              Add Student Fee Record
            </DialogTitle>
            <DialogDescription className="text-xs">
              Assign a new tuition, class, or application fee to an enrolled student.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <SearchableStudentPicker
                label="Select Student"
                students={allStudents}
                value={selectedStudentId}
                onChange={setSelectedStudentId}
                onSearchChange={isMock ? undefined : setStudentSearch}
                searching={isMock ? false : isStudentsLoading}
                placeholder={isStudentsLoading ? 'Searching students...' : 'Search student by name, email, or phone...'}
                emptyMessage={debouncedStudentSearch ? 'No matching students found.' : 'Type to search students...'}
              />
              {!isMock && isStudentsError && (
                <div className="flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                  <span>Unable to load students from server.</span>
                  <button
                    type="button"
                    onClick={() => refetchStudents()}
                    className="font-semibold underline hover:no-underline"
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Fee Category</label>
              <Select value={feeCategory} onValueChange={setFeeCategory}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select fee category" />
                </SelectTrigger>
                <SelectContent>
                  {FEE_CATEGORY_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Total Amount (NPR)</label>
                <Input
                  type="number"
                  value={totalAmountInput}
                  onChange={(e) => setTotalAmountInput(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Paid Amount (NPR)</label>
                <Input
                  type="number"
                  value={paidAmountInput}
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Payment Method</label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select payment method" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cash">Cash at Front Desk</SelectItem>
                  <SelectItem value="Fonepay">Fonepay / QR Code</SelectItem>
                  <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                  <SelectItem value="Card">Credit / Debit Card</SelectItem>
                  <SelectItem value="Cheque">Cheque</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Notes / Receipt Remarks</label>
              <Input
                placeholder="e.g. NPR 500 due, Receipt #9041"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsCreateOpen(false)
                setPreselectedStudent(null)
                setSelectedStudentId('')
              }}
              disabled={isCreatingFee}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreateFeeRecord} disabled={isCreatingFee || !canCreateFee}>
              {isCreatingFee ? 'Saving...' : 'Save Fee Record'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* UPDATE FEE MODAL */}
      {editRecord && canManageFees && (
        <Dialog open={!!editRecord} onOpenChange={() => setEditRecord(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <DollarSign className="size-4 text-emerald-600" />
                Update Fee — {editRecord.studentName}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Update total fee amount or notes. Use Record Installment to log new payments.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="rounded-lg border border-border/70 bg-muted/20 p-3 text-xs space-y-1">
                <p>
                  <strong>Record Source:</strong> {editRecord.source === 'database' ? 'Live Database' : 'Local Draft'}
                </p>
                <p>
                  <strong>Student Email:</strong> {editRecord.studentEmail}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Fee Category</label>
                <Select value={newFeeCategory} onValueChange={setNewFeeCategory} disabled={isUpdatingFee}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select fee category" />
                  </SelectTrigger>
                  <SelectContent>
                    {FEE_CATEGORY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                    {!FEE_CATEGORY_OPTIONS.some((opt) => opt.value === newFeeCategory) && newFeeCategory && (
                      <SelectItem value={newFeeCategory}>{newFeeCategory}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Total Fee Amount ({editRecord.currency})</label>
                  <Input
                    type="number"
                    min={editRecord.paidAmount}
                    value={newTotalAmount}
                    onChange={(e) => setNewTotalAmount(Number(e.target.value))}
                    className="h-9 text-xs font-semibold"
                    disabled={isUpdatingFee}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Collected Paid ({editRecord.currency})</label>
                  <Input
                    type="number"
                    value={newPaidAmount}
                    className="h-9 text-xs font-semibold text-emerald-600 bg-muted/40"
                    disabled
                  />
                </div>
              </div>
              <p className="text-[11px] font-medium text-amber-600">
                Remaining Due: {editRecord.currency}{' '}
                {Math.max(0, Number(newTotalAmount) - editRecord.paidAmount).toLocaleString()}
              </p>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Payment Status</label>
                <Select value={newStatus} onValueChange={(val) => setNewStatus(val as FeePaymentStatus)} disabled={isUpdatingFee}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FULL_PAID" disabled={editRecord.paidAmount < Number(newTotalAmount)}>
                      Fully Paid
                    </SelectItem>
                    <SelectItem value="DUE" disabled={editRecord.paidAmount <= 0 || editRecord.paidAmount >= Number(newTotalAmount)}>
                      Partial / Fee Due
                    </SelectItem>
                    <SelectItem value="UNPAID" disabled={editRecord.paidAmount > 0}>
                      Unpaid
                    </SelectItem>
                    <SelectItem value="CANCELLED">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Notes / Receipt Number</label>
                <Input
                  placeholder="e.g. Receipt #4092, Bank Transfer to Nabil Bank"
                  value={updateNotes}
                  onChange={(e) => setUpdateNotes(e.target.value)}
                  className="h-9 text-xs"
                  disabled={isUpdatingFee}
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setEditRecord(null)} disabled={isUpdatingFee}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleSaveFeeStatus} disabled={isUpdatingFee}>
                {isUpdatingFee ? 'Saving...' : 'Save Fee Update'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* RECORD INSTALLMENT MODAL */}
      {installmentRecord && canManageFees && (
        <Dialog open={!!installmentRecord} onOpenChange={() => setInstallmentRecord(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <Plus className="size-4 text-emerald-600" />
                Record Installment — {installmentRecord.studentName}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Log a subsequent payment transaction against {installmentRecord.feeCategory}. Existing transactions remain preserved.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="rounded-lg border border-border/70 bg-muted/20 p-3 text-xs grid grid-cols-3 gap-2">
                <div>
                  <p className="text-muted-foreground">Total</p>
                  <p className="font-semibold">{installmentRecord.currency} {installmentRecord.totalAmount.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Collected</p>
                  <p className="font-semibold text-emerald-600">{installmentRecord.currency} {installmentRecord.paidAmount.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Remaining Due</p>
                  <p className="font-semibold text-amber-600">{installmentRecord.currency} {installmentRecord.dueAmount.toLocaleString()}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Installment Amount ({installmentRecord.currency})</label>
                <Input
                  type="number"
                  min={1}
                  max={installmentRecord.dueAmount}
                  value={installmentAmountInput}
                  onChange={(e) => setInstallmentAmountInput(e.target.value)}
                  placeholder="Enter amount collected"
                  className="h-9 text-xs"
                  disabled={isRecordingInstallment}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Payment Method</label>
                <Select value={installmentMethod} onValueChange={setInstallmentMethod} disabled={isRecordingInstallment}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select payment method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash at Front Desk</SelectItem>
                    <SelectItem value="Fonepay">Fonepay / QR Code</SelectItem>
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="Card">Credit / Debit Card</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Notes / Receipt Reference (Optional)</label>
                <Input
                  value={installmentNotes}
                  onChange={(e) => setInstallmentNotes(e.target.value)}
                  placeholder="e.g. Installment #2, Receipt #1055"
                  className="h-9 text-xs"
                  disabled={isRecordingInstallment}
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setInstallmentRecord(null)} disabled={isRecordingInstallment}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleRecordInstallment} disabled={isRecordingInstallment}>
                {isRecordingInstallment ? 'Recording...' : 'Record Installment'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* SEND FEE DUE EMAIL MODAL */}
      {mailRecord && canSendReminder && (
        <Dialog open={!!mailRecord} onOpenChange={() => setMailRecord(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <Mail className="size-4 text-amber-600" />
                Send Fee Due Email Notice
              </DialogTitle>
              <DialogDescription className="text-xs">
                Dispatch official server-generated fee reminder for {mailRecord.studentName}.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2">
              <div className="grid grid-cols-2 gap-3 text-xs rounded-lg border border-border/70 bg-muted/20 p-3">
                <div>
                  <p className="text-muted-foreground">Recipient Student:</p>
                  <p className="font-semibold text-foreground">{mailRecord.studentName}</p>
                  <p className="text-[11px] text-muted-foreground">{mailRecord.studentEmail}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Outstanding Amount:</p>
                  <p className="font-semibold text-rose-600">
                    {mailRecord.currency} {mailRecord.dueAmount.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-muted-foreground">Due: {mailRecord.dueDate || 'N/A'}</p>
                </div>
              </div>

              {(mailRecord.dueAmount <= 0 || !mailRecord.studentEmail || !mailRecord.studentEmail.includes('@')) && (
                <div className="rounded-md border border-rose-200 bg-rose-50/80 p-2.5 text-xs text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="size-4 text-rose-600 shrink-0" />
                  <span>
                    {mailRecord.dueAmount <= 0
                      ? 'Reminder disabled: there is no outstanding balance on this fee record.'
                      : 'Reminder disabled: student does not have a valid email address on record.'}
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Email Subject (Server Preview)</label>
                <Input
                  value={emailSubject}
                  readOnly
                  className="h-9 text-xs bg-muted/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Email Body Preview (Generated by Server)</label>
                <textarea
                  rows={6}
                  value={emailBody}
                  readOnly
                  className="w-full rounded-md border border-border p-2.5 text-xs font-sans focus:outline-none bg-muted/20"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setMailRecord(null)} disabled={isSendingReminder}>
                Cancel
              </Button>
              <Button
                size="sm"
                className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
                onClick={handleSendFeeEmail}
                disabled={
                  isSendingReminder ||
                  mailRecord.dueAmount <= 0 ||
                  !mailRecord.studentEmail ||
                  !mailRecord.studentEmail.includes('@')
                }
              >
                <Mail className="size-3.5" />
                {isSendingReminder ? 'Sending...' : 'Send Reminder Email'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DELETE CONFIRMATION DIALOG (Phase 3A Guarded) */}
      <Dialog open={!!deleteRecord} onOpenChange={(open) => { if (!open) setDeleteRecord(null) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600">
              <Trash2 className="size-4" />
              Delete Fee Record?
            </DialogTitle>
            <DialogDescription className="text-sm space-y-1">
              <span>
                Record for <strong>{deleteRecord?.studentName}</strong> — <strong>{deleteRecord?.feeCategory}</strong> (NPR {deleteRecord?.totalAmount.toLocaleString()}).
              </span>
            </DialogDescription>
          </DialogHeader>

          {/* Phase 3A Mutation Warning */}
          <div className="rounded-md border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 flex items-center gap-2">
            <Lock className="size-4 text-rose-600 shrink-0" />
            <span>
              <strong>Phase 3A Notice:</strong> Record deletion is strictly locked to prevent loss of financial data.
            </span>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDeleteRecord(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-rose-600 text-white gap-1.5"
              onClick={handleDeleteFee}
              disabled={true}
            >
              <Lock className="size-3.5" />
              Locked (Phase 3A Read-Only)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* TRANSACTION INSTALLMENTS HISTORY MODAL (Read-Only) */}
      {historyRecord && (
        <Dialog open={!!historyRecord} onOpenChange={() => setHistoryRecord(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <History className="size-4 text-primary" />
                Payment Installment History — {historyRecord.studentName}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Verified database transactions for {historyRecord.feeCategory} ({historyRecord.currency} {historyRecord.totalAmount.toLocaleString()}).
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2">
              <div className="flex items-center justify-between text-xs rounded-lg border border-border/70 bg-muted/20 p-3">
                <div>
                  <p className="text-muted-foreground">Total Paid:</p>
                  <p className="font-semibold text-emerald-600">
                    {historyRecord.currency} {historyRecord.paidAmount.toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Outstanding Due:</p>
                  <p className="font-semibold text-amber-600">
                    {historyRecord.currency} {historyRecord.dueAmount.toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Installments:</p>
                  <p className="font-semibold text-foreground">
                    {historyRecord.transactions?.length || 0}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-border/70 overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 text-muted-foreground border-b border-border/60">
                    <tr>
                      <th className="p-2.5 font-semibold">Date</th>
                      <th className="p-2.5 font-semibold">Amount</th>
                      <th className="p-2.5 font-semibold">Method</th>
                      <th className="p-2.5 font-semibold">Receipt / Notes</th>
                      <th className="p-2.5 font-semibold text-right">Print</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(!historyRecord.transactions || historyRecord.transactions.length === 0) ? (
                      <tr>
                        <td colSpan={5} className="text-center py-6 text-muted-foreground">
                          No transactions recorded.
                        </td>
                      </tr>
                    ) : (
                      historyRecord.transactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-muted/20">
                          <td className="p-2.5">
                            {tx.paidAt ? dayjs(tx.paidAt).format('YYYY-MM-DD HH:mm') : 'N/A'}
                          </td>
                          <td className="p-2.5 font-semibold text-emerald-600">
                            {historyRecord.currency} {tx.amount.toLocaleString()}
                          </td>
                          <td className="p-2.5 font-medium">
                            <Badge variant="outline" className="text-[10px] py-0">
                              {tx.method}
                            </Badge>
                          </td>
                          <td className="p-2.5 text-muted-foreground">
                            {tx.receiptNumber ? (
                              <span className="font-mono text-[11px] text-foreground block">
                                #{tx.receiptNumber}
                              </span>
                            ) : null}
                            <span>{tx.notes || '—'}</span>
                          </td>
                          <td className="p-2.5 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-[11px] gap-1 px-2"
                              onClick={() =>
                                printFeeReceipt({
                                  receiptNumber: tx.receiptNumber || tx.id.slice(-8).toUpperCase(),
                                  studentName: historyRecord.studentName,
                                  studentEmail: historyRecord.studentEmail,
                                  studentPhone: historyRecord.studentPhone,
                                  feeCategory: historyRecord.feeCategory,
                                  currency: historyRecord.currency,
                                  amountPaidNow: tx.amount,
                                  totalFee: historyRecord.totalAmount,
                                  totalPaidToDate: historyRecord.paidAmount,
                                  dueAmount: historyRecord.dueAmount,
                                  paymentMethod: tx.method,
                                  paidAt: tx.paidAt,
                                  notes: tx.notes,
                                  status: historyRecord.status,
                                  issuedBy: currentUser.name,
                                })
                              }
                            >
                              <Printer className="size-3" />
                              Receipt
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <DialogFooter>
              <Button size="sm" onClick={() => setHistoryRecord(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <WhatsAppMessageDialog
        open={Boolean(whatsappFeeRecord)}
        onOpenChange={(open) => { if (!open) setWhatsappFeeRecord(null) }}
        initialTemplateId="fee_reminder"
        recipient={
          whatsappFeeRecord
            ? {
                id: whatsappFeeRecord.studentId,
                name: whatsappFeeRecord.studentName,
                phone: whatsappFeeRecord.studentPhone === 'N/A' ? '' : whatsappFeeRecord.studentPhone,
                feeType: whatsappFeeRecord.feeCategory,
                currency: whatsappFeeRecord.currency,
                dueAmount: whatsappFeeRecord.dueAmount,
                paidAmount: whatsappFeeRecord.paidAmount,
                totalAmount: whatsappFeeRecord.totalAmount,
                dueDate: whatsappFeeRecord.dueDate !== 'N/A' ? whatsappFeeRecord.dueDate : undefined,
              }
            : null
        }
      />
    </Card>
  )
}
