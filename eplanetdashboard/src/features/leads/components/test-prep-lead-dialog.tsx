import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BookOpen, AlertTriangle } from 'lucide-react'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { isMockMode } from '@/lib/api-client'
import { matchesTestPrepCourse } from '@/lib/lead-category'
import { studentApi } from '@/api/student-api'
import { studentKeys } from '@/hooks/use-students'
import { SOURCE_TO_BACKEND, useUpdateLiveLead } from '@/hooks/use-leads-live'
import { useClasses, useEnrollStudent } from '@/hooks/use-classes'
import { useAuthStore } from '@/store/auth-store'
import { useLeadsStore } from '../store'
import { classes as mockClasses } from '@/mock/classes'
import type { Lead, LeadSource } from '@/types'
import { DuplicateLeadWarning } from './duplicate-lead-warning'

interface TestPrepLeadDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultCategory: 'IELTS' | 'PTE'
  leadToEdit?: Lead | null
}

const sourceOptions: Array<{ value: LeadSource; label: string }> = [
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'website', label: 'Website' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'google_ads', label: 'Google Ads' },
  { value: 'education_fair', label: 'Education Fair' },
  { value: 'referral_agent', label: 'Referral Agent' },
]

export function TestPrepLeadDialog({
  open,
  onOpenChange,
  defaultCategory,
  leadToEdit,
}: TestPrepLeadDialogProps) {
  const currentUser = useAuthStore((s) => s.currentUser)
  const queryClient = useQueryClient()
  const addMockLead = useLeadsStore((s) => s.addLead)
  const updateMockLead = useLeadsStore((s) => s.updateLead)
  const updateLiveLead = useUpdateLiveLead()
  const enrollMutation = useEnrollStudent()
  const { data: liveClassesData } = useClasses()

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [source, setSource] = useState<LeadSource>('walk_in')
  const [category, setCategory] = useState<'IELTS' | 'PTE'>(defaultCategory)
  const [preferredTiming, setPreferredTiming] = useState('')
  const [targetCountry, setTargetCountry] = useState('')
  const [notes, setNotes] = useState('')
  const [selectedClassId, setSelectedClassId] = useState('none')
  const [errorMsg, setErrorMsg] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setErrorMsg('')
    if (leadToEdit) {
      const rawEmail = leadToEdit.email || ''
      const isPlaceholderEmail =
        rawEmail.includes('@no-email') || rawEmail.includes('@walkin.dreamsky')
      setName(leadToEdit.name || '')
      setPhone(leadToEdit.phone || '')
      setEmail(isPlaceholderEmail ? '' : rawEmail)
      setSource(leadToEdit.source || 'walk_in')
      setCategory(leadToEdit.leadCategory === 'PTE' ? 'PTE' : leadToEdit.leadCategory === 'IELTS' ? 'IELTS' : defaultCategory)
      setPreferredTiming(leadToEdit.preferredTiming || '')
      setTargetCountry(leadToEdit.interestedCountry || '')
      setNotes(leadToEdit.notes || '')
      setSelectedClassId('none')
    } else {
      setName('')
      setPhone('')
      setEmail('')
      setSource('walk_in')
      setCategory(defaultCategory)
      setPreferredTiming('')
      setTargetCountry('')
      setNotes('')
      setSelectedClassId('none')
    }
  }, [open, leadToEdit, defaultCategory])

  const availableBatches = useMemo<Array<{
    id: string
    name: string
    enrolledCount: number
    capacity: number
    isFull: boolean
  }>>(() => {
    const raw = isMockMode()
      ? (mockClasses as any[])
      : (Array.isArray(liveClassesData) ? liveClassesData : (liveClassesData as any)?.classes || [])

    return raw
      .filter((c: any) => c.isActive !== false && matchesTestPrepCourse(c, category))
      .map((c: any) => {
        const enrolledCount = Array.isArray(c.enrollments)
          ? c.enrollments.length
          : (typeof c._count?.enrollments === 'number' ? c._count.enrollments : 0)
        const capacity = typeof c.capacity === 'number' && c.capacity > 0 ? c.capacity : 20
        return {
          id: c.id,
          name: c.name,
          enrolledCount,
          capacity,
          isFull: capacity > 0 && enrolledCount >= capacity,
        }
      })
  }, [liveClassesData, category])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      setErrorMsg('Full name is required.')
      return
    }
    if (!phone.trim()) {
      setErrorMsg('Phone number is required.')
      return
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.')
      return
    }

    setErrorMsg('')
    const nameParts = name.trim().split(/\s+/)
    const firstName = nameParts[0] || 'Student'
    const lastName = nameParts.slice(1).join(' ') || firstName

    const academicBackground: Record<string, unknown> = {
      leadCategory: category,
      testPrepCourse: category,
      course: category,
      isClassOnly: true,
      serviceType: 'CLASS_ONLY',
      ...(preferredTiming.trim() ? { preferredTiming: preferredTiming.trim() } : {}),
      ...(targetCountry.trim() ? { preferredCountries: [targetCountry.trim()] } : {}),
    }

    const formattedNotes =
      notes.trim() ||
      [
        `Class Enquiry: ${category}`,
        preferredTiming.trim() ? `Preferred Timing: ${preferredTiming.trim()}` : '',
        targetCountry.trim() ? `Interested Countries: ${targetCountry.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' | ')

    if (isMockMode()) {
      if (leadToEdit) {
        updateMockLead(leadToEdit.id, {
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          source,
          leadCategory: category,
          isClassOnly: true,
          preferredTiming: preferredTiming.trim() || undefined,
          interestedCountry: targetCountry.trim(),
          interestedCountries: targetCountry.trim() ? [targetCountry.trim()] : [],
          notes: formattedNotes,
        })
      } else {
        addMockLead({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          photoColor: category === 'IELTS' ? '#2563EB' : '#7C3AED',
          source,
          stage: 'new',
          counselorId: '',
          counselorName: 'Unassigned',
          interestedCountry: targetCountry.trim(),
          interestedCountries: targetCountry.trim() ? [targetCountry.trim()] : [],
          interestedLevel: 'bachelor',
          priority: 'medium',
          notes: formattedNotes,
          leadCategory: category,
          isClassOnly: true,
          preferredTiming: preferredTiming.trim() || undefined,
        })
      }
      onOpenChange(false)
      return
    }

    setIsSaving(true)
    try {
      if (leadToEdit) {
        await updateLiveLead.mutateAsync({
          id: leadToEdit.id,
          data: {
            firstName,
            lastName,
            ...(email.trim() ? { email: email.trim() } : {}),
            phone: phone.trim(),
            source,
            notes: formattedNotes,
            academicBackground,
          },
        })
      } else {
        const created = await studentApi.create({
          firstName,
          lastName,
          email: email.trim() || undefined,
          phone: phone.trim(),
          source: SOURCE_TO_BACKEND[source],
          currentStage: 'LEAD',
          branchId: currentUser?.branchId || undefined,
          notes: formattedNotes,
          academicBackground,
        })

        if (selectedClassId && selectedClassId !== 'none' && created?.id) {
          await enrollMutation.mutateAsync({ classId: selectedClassId, studentId: created.id })
        } else {
          toast.success(`${category} lead added successfully`)
        }

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: studentKeys.all }),
          queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        ])
      }
      onOpenChange(false)
    } catch (err: any) {
      setErrorMsg(err?.message || `Failed to save ${category} lead.`)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <BookOpen className="size-4 text-primary" />
            {leadToEdit ? `Edit ${category} Lead` : `Add ${category} Lead`}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Capture or update a {category} test-prep enquiry separately from consultancy leads.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Full Name *</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sita Rai"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Phone *</label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Email (optional)</label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@email.com"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Category</label>
              <Select value={category} onValueChange={(v) => { setCategory(v as 'IELTS' | 'PTE'); setSelectedClassId('none') }}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="IELTS">IELTS</SelectItem>
                  <SelectItem value="PTE">PTE</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DuplicateLeadWarning
            phone={phone}
            email={email}
            excludeId={leadToEdit?.id}
            onNavigateExisting={() => onOpenChange(false)}
          />

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Source</label>
              <Select value={source} onValueChange={(v) => setSource(v as LeadSource)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sourceOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Preferred Timing (optional)</label>
              <Input
                value={preferredTiming}
                onChange={(e) => setPreferredTiming(e.target.value)}
                placeholder="e.g. 07:00-08:00 AM"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold">Target Country (optional)</label>
            <Input
              value={targetCountry}
              onChange={(e) => setTargetCountry(e.target.value)}
              placeholder="e.g. Australia, UK, Canada"
              className="h-9 text-xs"
            />
          </div>

          {!leadToEdit && (
            <div className="space-y-1">
              <label className="text-xs font-semibold">Enroll in {category} Batch Now (optional)</label>
              <Select value={selectedClassId} onValueChange={setSelectedClassId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder={`Keep as enquiry (enroll later)`} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Keep as enquiry (enroll later)</SelectItem>
                  {availableBatches.map((batch) => (
                    <SelectItem key={batch.id} value={batch.id} disabled={batch.isFull}>
                      {batch.name} ({batch.enrolledCount}/{batch.capacity} seats{batch.isFull ? ' — Full' : ''})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-semibold">Notes (optional)</label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={`Notes about this ${category} enquiry`}
              className="h-9 text-xs"
            />
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isSaving}>
              {isSaving ? 'Saving...' : leadToEdit ? 'Save Changes' : `Add ${category} Lead`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
