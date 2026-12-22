import { useEffect, useMemo, useState } from 'react'
import { Loader2, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SearchableStudentPicker } from '@/components/shared/searchable-student-picker'
import { useStudents } from '@/hooks/use-students'
import { useApplications } from '@/hooks/use-applications'
import { useCourses } from '@/hooks/use-universities'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { useCreateQuotation, useUpdateQuotation } from '@/hooks/use-quotations'
import { formatCountryTuition, getCountryCurrency } from '@/lib/country-currency'
import { getCountryFlag } from '@/lib/country-flags'
import type { ApiQuotation, QuotationItemInput } from '@/api/quotation-api'

interface DraftItem {
  key: string
  courseId: string
  universityId: string
  applicationId: string | null
  customTuitionFee: string
  scholarshipAmount: string
  scholarshipLabel: string
  livingExpenses: string
  applicationFee: string
  visaFee: string
  insuranceFee: string
  otherFees: string
  otherFeesLabel: string
}

function createEmptyItem(): DraftItem {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    courseId: '',
    universityId: '',
    applicationId: null,
    customTuitionFee: '',
    scholarshipAmount: '0',
    scholarshipLabel: '',
    livingExpenses: '0',
    applicationFee: '0',
    visaFee: '0',
    insuranceFee: '0',
    otherFees: '0',
    otherFeesLabel: '',
  }
}

interface QuotationBuilderDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingQuotation?: ApiQuotation | null
  preselectedStudentId?: string
  preselectedStudentName?: string
  preselectedIntake?: string
  preselectedApplications?: Array<{
    id: string
    courseId: string
    universityId: string
  }>
}

export function QuotationBuilderDialog({
  open,
  onOpenChange,
  editingQuotation,
  preselectedStudentId,
  preselectedStudentName,
  preselectedIntake,
  preselectedApplications,
}: QuotationBuilderDialogProps) {
  const [studentSearch, setStudentSearch] = useState('')
  const debouncedSearch = useDebouncedValue(studentSearch.trim(), 250)
  const { data: studentsData, isLoading: studentsLoading } = useStudents(
    { limit: 50, search: debouncedSearch || undefined },
    { enabled: open && !preselectedStudentId && !editingQuotation }
  )
  const { data: coursesData, isLoading: coursesLoading } = useCourses({ limit: 300 })

  const [studentId, setStudentId] = useState(preselectedStudentId || editingQuotation?.studentId || '')
  const [title, setTitle] = useState('')
  const [intake, setIntake] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [notes, setNotes] = useState('')
  const [items, setItems] = useState<DraftItem[]>([createEmptyItem()])
  const [fxRates, setFxRates] = useState<Record<string, string>>({})

  const activeStudentId = preselectedStudentId || editingQuotation?.studentId || studentId
  const { data: studentAppsData } = useApplications(
    activeStudentId ? { studentId: activeStudentId } : undefined
  )

  const createMutation = useCreateQuotation()
  const updateMutation = useUpdateQuotation()

  const courses = useMemo(() => {
    const raw = Array.isArray(coursesData) ? coursesData : (coursesData?.courses ?? [])
    return raw as Array<{
      id: string
      name: string
      level?: string | null
      durationMonths?: number | null
      tuitionFee?: number | null
      currency?: string | null
      universityId: string
      university?: {
        id: string
        name: string
        country?: { id: string; name: string; code: string } | null
      } | null
    }>
  }, [coursesData])

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses])

  const students = useMemo(() => {
    const raw = studentsData?.students || (Array.isArray(studentsData) ? studentsData : [])
    return raw.map((s: any) => ({
      id: s.id,
      name: `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.email || 'Student',
      studentId: s.email || s.phone || s.id,
      email: s.email || '',
      phone: s.phone || '',
    }))
  }, [studentsData])

  useEffect(() => {
    if (!open) return
    if (editingQuotation) {
      setStudentId(editingQuotation.studentId)
      setTitle(editingQuotation.title)
      setIntake(editingQuotation.intake || '')
      setValidUntil(editingQuotation.validUntil ? editingQuotation.validUntil.slice(0, 10) : '')
      setNotes(editingQuotation.notes || '')
      setItems(
        editingQuotation.items.length > 0
          ? editingQuotation.items.map((item) => ({
              key: item.id,
              courseId: item.courseId,
              universityId: item.universityId,
              applicationId: item.applicationId,
              customTuitionFee: item.customTuitionFee !== null && item.customTuitionFee !== undefined ? String(item.customTuitionFee) : '',
              scholarshipAmount: String(item.scholarshipAmount ?? 0),
              scholarshipLabel: item.scholarshipLabel || '',
              livingExpenses: String(item.livingExpenses ?? 0),
              applicationFee: String(item.applicationFee ?? 0),
              visaFee: String(item.visaFee ?? 0),
              insuranceFee: String(item.insuranceFee ?? 0),
              otherFees: String(item.otherFees ?? 0),
              otherFeesLabel: item.otherFeesLabel || '',
            }))
          : [createEmptyItem()]
      )
      const nextFx: Record<string, string> = {}
      if (editingQuotation.fxRates) {
        for (const [k, v] of Object.entries(editingQuotation.fxRates)) {
          nextFx[k] = String(v)
        }
      }
      setFxRates(nextFx)
    } else {
      setStudentId(preselectedStudentId || '')
      setTitle(preselectedStudentName ? `${preselectedStudentName} — Study Abroad Cost Estimate` : '')
      setIntake(preselectedIntake || '')
      setValidUntil('')
      setNotes('')
      setFxRates({})
      if (preselectedApplications && preselectedApplications.length > 0) {
        setItems(
          preselectedApplications.slice(0, 4).map((a) => ({
            ...createEmptyItem(),
            courseId: a.courseId,
            universityId: a.universityId,
            applicationId: a.id,
          }))
        )
      } else {
        setItems([createEmptyItem()])
      }
    }
  }, [open, editingQuotation, preselectedStudentId, preselectedStudentName, preselectedIntake, preselectedApplications])

  const handleAutoFillFromApplications = () => {
    const apps = (studentAppsData?.applications ?? []).filter((a: any) => a.courseId && a.universityId)
    if (apps.length === 0) {
      toast.info('This student has no applications with linked courses yet.')
      return
    }
    const nextItems = apps.slice(0, 4).map((a: any) => ({
      ...createEmptyItem(),
      courseId: a.courseId,
      universityId: a.universityId,
      applicationId: a.id,
    }))
    setItems(nextItems)
    if (!intake && apps[0]?.intake) setIntake(apps[0].intake)
    toast.success(`Loaded ${nextItems.length} course${nextItems.length === 1 ? '' : 's'} from student applications`)
  }

  const updateItem = (key: string, patch: Partial<DraftItem>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)))
  }

  const computedPreview = useMemo(() => {
    return items.map((it) => {
      const course = courseMap.get(it.courseId)
      const country = course?.university?.country
      const currencyInfo = country
        ? getCountryCurrency({ code: country.code, name: country.name })
        : getCountryCurrency({ currency: course?.currency || undefined })
      const liveTuition = Number(course?.tuitionFee ?? 0)
      const hasOverride = it.customTuitionFee.trim() !== '' && Number.isFinite(Number(it.customTuitionFee))
      const tuition = hasOverride ? Number(it.customTuitionFee) : liveTuition
      const scholarship = Math.max(0, Number(it.scholarshipAmount) || 0)
      const living = Math.max(0, Number(it.livingExpenses) || 0)
      const appFee = Math.max(0, Number(it.applicationFee) || 0)
      const visaFee = Math.max(0, Number(it.visaFee) || 0)
      const insurance = Math.max(0, Number(it.insuranceFee) || 0)
      const other = Math.max(0, Number(it.otherFees) || 0)
      const netTuition = Math.max(0, tuition - scholarship)
      const total = netTuition + living + appFee + visaFee + insurance + other
      const fx = Number(fxRates[currencyInfo.code])
      const estNpr = currencyInfo.code === 'NPR'
        ? Math.round(total)
        : Number.isFinite(fx) && fx > 0
          ? Math.round(total * fx)
          : null
      return {
        key: it.key,
        course,
        country,
        currencyInfo,
        liveTuition,
        hasOverride,
        tuition,
        netTuition,
        total,
        estNpr,
      }
    })
  }, [items, courseMap, fxRates])

  const activeCurrencies = useMemo(() => {
    const codes = new Set<string>()
    for (const p of computedPreview) {
      if (p.course && p.currencyInfo.code !== 'NPR') {
        codes.add(p.currencyInfo.code)
      }
    }
    return Array.from(codes)
  }, [computedPreview])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeStudentId) {
      toast.error('Please select a student')
      return
    }
    if (!title.trim()) {
      toast.error('Quotation title is required')
      return
    }
    const validItems: QuotationItemInput[] = items
      .filter((it) => it.courseId)
      .map((it) => {
        const course = courseMap.get(it.courseId)
        return {
          courseId: it.courseId,
          universityId: it.universityId || course?.universityId || undefined,
          applicationId: it.applicationId || null,
          customTuitionFee: it.customTuitionFee.trim() !== '' ? Number(it.customTuitionFee) : null,
          scholarshipAmount: Number(it.scholarshipAmount) || 0,
          scholarshipLabel: it.scholarshipLabel.trim() || undefined,
          livingExpenses: Number(it.livingExpenses) || 0,
          applicationFee: Number(it.applicationFee) || 0,
          visaFee: Number(it.visaFee) || 0,
          insuranceFee: Number(it.insuranceFee) || 0,
          otherFees: Number(it.otherFees) || 0,
          otherFeesLabel: it.otherFeesLabel.trim() || undefined,
        }
      })

    if (validItems.length === 0) {
      toast.error('Please select at least 1 course to quote')
      return
    }

    const parsedFx: Record<string, number> = {}
    for (const code of activeCurrencies) {
      const rate = Number(fxRates[code])
      if (Number.isFinite(rate) && rate > 0) parsedFx[code] = rate
    }

    const payload = {
      title: title.trim(),
      intake: intake.trim() || undefined,
      validUntil: validUntil || null,
      notes: notes.trim() || undefined,
      fxRates: Object.keys(parsedFx).length > 0 ? parsedFx : null,
      items: validItems,
    }

    if (editingQuotation) {
      await updateMutation.mutateAsync({ id: editingQuotation.id, body: payload })
    } else {
      await createMutation.mutateAsync({ studentId: activeStudentId, ...payload })
    }
    onOpenChange(false)
  }

  const isPending = createMutation.isPending || updateMutation.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {editingQuotation ? `Edit Quotation (${editingQuotation.quoteNumber})` : 'Create Dynamic Course Quotation'}
            </DialogTitle>
            <DialogDescription>
              Compare up to 4 courses side-by-side. Tuition fees stay live-synced to your Courses catalog unless overridden or locked.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* Student + Auto-fill from Applications */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!preselectedStudentId && !editingQuotation ? (
                <SearchableStudentPicker
                  label="Select Student *"
                  students={students}
                  value={studentId}
                  onChange={setStudentId}
                  onSearchChange={setStudentSearch}
                  searching={studentsLoading}
                  placeholder="Search student..."
                  showDropdown
                />
              ) : (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Student</label>
                  <Input value={editingQuotation?.studentName || preselectedStudentName || activeStudentId} readOnly className="bg-muted/50" />
                </div>
              )}

              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Intended Intake</label>
                  <Input
                    value={intake}
                    onChange={(e) => setIntake(e.target.value)}
                    placeholder="e.g. Feb 2027 / Sep 2026"
                  />
                </div>
                {activeStudentId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 shrink-0 gap-1.5 text-xs"
                    onClick={handleAutoFillFromApplications}
                    title="Auto-populate courses from this student's existing Applications"
                  >
                    <Sparkles className="size-3.5 text-primary" /> From Applications
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Quotation Title *</label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. UK & Australia Masters Comparison — Feb 2027"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Valid Until (Optional)</label>
                <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
              </div>
            </div>

            {/* Side-by-side Course Items (1-4) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Course Options ({items.length}/4)
                </h4>
                {items.length < 4 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1"
                    onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
                  >
                    <Plus className="size-3.5" /> Add Course Option
                  </Button>
                )}
              </div>

              <div className="space-y-3">
                {items.map((item, idx) => {
                  const preview = computedPreview[idx]
                  return (
                    <div key={item.key} className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="slate" className="text-[10px]">Option {idx + 1}</Badge>
                          {preview.course && (
                            <Badge variant={preview.hasOverride ? 'warning' : 'success'} className="text-[10px]">
                              {preview.hasOverride
                                ? 'Custom override'
                                : `Live Synced (${preview.currencyInfo.code})`}
                            </Badge>
                          )}
                        </div>
                        {items.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50"
                            onClick={() => setItems((prev) => prev.filter((x) => x.key !== item.key))}
                          >
                            <Trash2 className="size-3.5 mr-1" /> Remove
                          </Button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div className="sm:col-span-2 space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">University &amp; Course *</label>
                          <Select
                            value={item.courseId}
                            onValueChange={(val) => {
                              const c = courseMap.get(val)
                              updateItem(item.key, {
                                courseId: val,
                                universityId: c?.universityId || '',
                                customTuitionFee: '',
                              })
                            }}
                          >
                            <SelectTrigger className="h-9 text-xs">
                              <SelectValue placeholder={coursesLoading ? 'Loading courses...' : 'Select a course...'} />
                            </SelectTrigger>
                            <SelectContent>
                              {courses.map((c) => {
                                const country = c.university?.country
                                const flag = getCountryFlag({ code: country?.code, name: country?.name })
                                const feeStr = formatCountryTuition(Number(c.tuitionFee ?? 0), country || { currency: c.currency || undefined })
                                return (
                                  <SelectItem key={c.id} value={c.id}>
                                    {flag} {c.university?.name || 'University'} — {c.name} ({feeStr})
                                  </SelectItem>
                                )
                              })}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <label className="text-[11px] font-medium text-muted-foreground">
                              Tuition ({preview.currencyInfo.code})
                            </label>
                            {preview.hasOverride && (
                              <button
                                type="button"
                                onClick={() => updateItem(item.key, { customTuitionFee: '' })}
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-primary hover:underline"
                              >
                                <RefreshCw className="size-2.5" /> Reset to live fee
                              </button>
                            )}
                          </div>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            value={item.customTuitionFee}
                            onChange={(e) => updateItem(item.key, { customTuitionFee: e.target.value })}
                            placeholder={preview.course ? `Live: ${preview.liveTuition}` : 'Auto-fills from course'}
                            className="h-9 text-xs"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Scholarship</label>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            value={item.scholarshipAmount}
                            onChange={(e) => updateItem(item.key, { scholarshipAmount: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Living Exp.</label>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            value={item.livingExpenses}
                            onChange={(e) => updateItem(item.key, { livingExpenses: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">App Fee</label>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            value={item.applicationFee}
                            onChange={(e) => updateItem(item.key, { applicationFee: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Visa Fee</label>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            value={item.visaFee}
                            onChange={(e) => updateItem(item.key, { visaFee: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Insurance</label>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            value={item.insuranceFee}
                            onChange={(e) => updateItem(item.key, { insuranceFee: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Other Fees</label>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            value={item.otherFees}
                            onChange={(e) => updateItem(item.key, { otherFees: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>

                      {preview.course && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-background/80 px-3 py-1.5 text-xs border border-border/60">
                          <span className="text-muted-foreground">
                            Net Tuition: <strong className="text-foreground font-tabular">{formatCountryTuition(preview.netTuition, preview.currencyInfo)}</strong>
                          </span>
                          <div className="flex items-center gap-3">
                            <span>
                              Total Est.:{' '}
                              <strong className="text-primary font-tabular">
                                {formatCountryTuition(preview.total, preview.currencyInfo)}
                              </strong>
                            </span>
                            {preview.estNpr !== null && (
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold font-tabular">
                                ≈ NPR {new Intl.NumberFormat('en-US').format(preview.estNpr)}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Optional Manual FX Rates for Nepali Parents */}
            {activeCurrencies.length > 0 && (
              <div className="rounded-xl border border-border/80 bg-emerald-50/30 dark:bg-emerald-950/15 p-3 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Optional NPR Conversion Rates (for Parents)
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Leave blank to display only each country&apos;s native currency. Enter a rate to add an &ldquo;Est. NPR Equivalent&rdquo; row to the comparison PDF.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {activeCurrencies.map((code) => (
                    <div key={code} className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        1 {code} = NPR
                      </label>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        value={fxRates[code] ?? ''}
                        onChange={(e) => setFxRates((prev) => ({ ...prev, [code]: e.target.value }))}
                        placeholder={code === 'GBP' ? 'e.g. 172' : code === 'AUD' ? 'e.g. 88' : 'e.g. 135'}
                        className="h-8 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Counselor Notes (Optional — printed on PDF)</label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Scholarship eligibility based on academic GPA; living costs per embassy guidelines."
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              {editingQuotation ? 'Save Changes' : 'Create Quotation'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
