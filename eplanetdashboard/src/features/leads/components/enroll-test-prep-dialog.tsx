import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BookOpen, CheckCircle2, Clock, Users } from 'lucide-react'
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
import { Badge } from '@/components/ui/badge'
import { isMockMode } from '@/lib/api-client'
import { matchesTestPrepCourse } from '@/lib/lead-category'
import { useClasses, useEnrollStudent } from '@/hooks/use-classes'
import { studentKeys } from '@/hooks/use-students'
import { useAttendanceStore } from '@/features/classes/attendance-store'
import { classes as mockClasses } from '@/mock/classes'
import type { Lead } from '@/types'

interface EnrollTestPrepDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lead: Lead | null
  category: 'IELTS' | 'PTE'
}

interface BatchOption {
  id: string
  name: string
  subject: string
  schedule: string
  teacherName: string
  enrolledCount: number
  capacity: number
}

function formatScheduleText(schedule: unknown): string {
  if (typeof schedule === 'string' && schedule.trim()) return schedule.trim()
  if (schedule && typeof schedule === 'object' && !Array.isArray(schedule)) {
    const rec = schedule as Record<string, unknown>
    if (typeof rec.timing === 'string' && rec.timing.trim()) return rec.timing.trim()
    if (typeof rec.text === 'string' && rec.text.trim()) return rec.text.trim()
    const days = typeof rec.days === 'string' ? rec.days.trim() : ''
    const time = typeof rec.time === 'string' ? rec.time.trim() : ''
    if (days && time) return `${days} · ${time}`
    if (days || time) return days || time
  }
  return 'Schedule TBD'
}

export function EnrollTestPrepDialog({
  open,
  onOpenChange,
  lead,
  category,
}: EnrollTestPrepDialogProps) {
  const queryClient = useQueryClient()
  const [selectedClassId, setSelectedClassId] = useState('')
  const { data: liveClassesData, isLoading } = useClasses()
  const enrollMutation = useEnrollStudent()
  const mockEnrollments = useAttendanceStore((s) => s.enrollments)

  const enrolledClassIds = useMemo(() => {
    const ids = new Set<string>()
    for (const enr of lead?.enrollments ?? []) {
      if (enr.classId) ids.add(enr.classId)
    }
    if (isMockMode() && lead) {
      for (const enr of mockEnrollments) {
        if (enr.studentId === lead.id) ids.add(enr.classId)
      }
    }
    return ids
  }, [lead, mockEnrollments])

  const batches = useMemo<BatchOption[]>(() => {
    if (isMockMode()) {
      return (mockClasses as any[])
        .filter((c) => matchesTestPrepCourse({ subject: c.subject, name: c.name }, category))
        .map((c) => ({
          id: c.id,
          name: c.name,
          subject: c.subject || category,
          schedule: formatScheduleText(c.schedule),
          teacherName: c.teacherName || 'EPT Instructor',
          enrolledCount: mockEnrollments.filter((e) => e.classId === c.id).length,
          capacity: c.capacity || 20,
        }))
    }

    const raw = Array.isArray(liveClassesData)
      ? liveClassesData
      : (liveClassesData as any)?.classes || []

    return raw
      .filter((c: any) => c.isActive !== false && matchesTestPrepCourse(c, category))
      .map((c: any) => {
        const enrolledCount = Array.isArray(c.enrollments)
          ? c.enrollments.length
          : (typeof c._count?.enrollments === 'number' ? c._count.enrollments : 0)
        const teacherName = c.teacher
          ? `${c.teacher.firstName || ''} ${c.teacher.lastName || ''}`.trim() || 'EPT Instructor'
          : 'Unassigned'
        return {
          id: c.id,
          name: c.name,
          subject: c.subject || category,
          schedule: formatScheduleText(c.schedule),
          teacherName,
          enrolledCount,
          capacity: typeof c.capacity === 'number' && c.capacity > 0 ? c.capacity : 20,
        }
      })
  }, [liveClassesData, category, mockEnrollments])

  async function handleConfirm() {
    if (!lead || !selectedClassId) {
      toast.error(`Please select a ${category} batch first.`)
      return
    }
    if (isMockMode()) {
      toast.success(`${lead.name} enrolled into ${category} batch.`)
      setSelectedClassId('')
      onOpenChange(false)
      return
    }
    try {
      await enrollMutation.mutateAsync({ classId: selectedClassId, studentId: lead.id })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: studentKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      setSelectedClassId('')
      onOpenChange(false)
    } catch {
      // Handled by mutation onError toast
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setSelectedClassId('')
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <BookOpen className="size-4 text-primary" />
            Enroll in {category} Batch
          </DialogTitle>
          <DialogDescription className="text-xs">
            Select an available {category} class batch for{' '}
            <span className="font-semibold text-foreground">{lead?.name || 'this student'}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 max-h-72 overflow-y-auto py-1">
          {!isMockMode() && isLoading ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Loading {category} class batches...
            </p>
          ) : batches.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
              No active {category} class batches found. Create a {category} batch in Classes first.
            </div>
          ) : (
            batches.map((batch) => {
              const isAlreadyEnrolled = enrolledClassIds.has(batch.id)
              const isFull = batch.capacity > 0 && batch.enrolledCount >= batch.capacity
              const disabled = isAlreadyEnrolled || isFull
              const isSelected = selectedClassId === batch.id

              return (
                <button
                  key={batch.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSelectedClassId(batch.id)}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    disabled
                      ? 'cursor-not-allowed border-border/50 bg-muted/40 opacity-65'
                      : isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'border-border hover:border-primary/40 hover:bg-muted/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{batch.name}</span>
                    {isAlreadyEnrolled ? (
                      <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                        <CheckCircle2 className="mr-1 size-3" /> Enrolled
                      </Badge>
                    ) : isFull ? (
                      <Badge variant="outline" className="text-[10px] bg-rose-50 text-rose-700 border-rose-200">
                        Full
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px]">
                        {batch.enrolledCount}/{batch.capacity} seats
                      </Badge>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" /> {batch.schedule}
                    </span>
                    <span className="flex items-center gap-1">
                      <Users className="size-3" /> {batch.teacherName}
                    </span>
                  </div>
                </button>
              )
            })
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!selectedClassId || enrollMutation.isPending}
            onClick={handleConfirm}
          >
            {enrollMutation.isPending ? 'Enrolling...' : `Enroll in ${category}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
