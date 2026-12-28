import { useEffect, useState } from 'react'
import { Loader2, Plus, Trash2 } from 'lucide-react'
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
import { Checkbox } from '@/components/ui/checkbox'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCountryOptions } from '@/hooks/use-universities'
import { getCountryFlag } from '@/lib/country-flags'
import { getCountryCurrency } from '@/lib/country-currency'
import { isMockMode } from '@/lib/api-client'
import { useStudentsStore } from '../store'
import { useUpdateStudent } from '@/hooks/use-students'
import { INTENDED_INTAKE_OPTIONS } from '../lib/intake-options'
import type { UpdateStudentBody } from '@/api/student-api'
import type { AcademicRecord, EnglishTest, Parent, Student, StudyLevel } from '@/types'

// ── Pure partial-payload builders (exported for unit tests) ──────────────────
// Each builder strictly emits ONLY its own section's fields — NEVER `notes` or unrelated keys.

export function buildPersonalUpdatePayload(input: {
  name: string
  email?: string
  phone?: string
  dob?: string
  gender?: 'male' | 'female' | 'other'
  nationality?: string
  passportNumber?: string
  address?: string
}): UpdateStudentBody {
  const parts = input.name.trim().split(/\s+/).filter(Boolean)
  const firstName = parts[0] || 'Student'
  const lastName = parts.slice(1).join(' ') || firstName
  return {
    firstName,
    lastName,
    ...(input.email !== undefined ? { email: input.email.trim() || undefined } : {}),
    ...(input.phone !== undefined ? { phone: input.phone.trim() || undefined } : {}),
    ...(input.dob ? { dateOfBirth: input.dob } : {}),
    ...(input.nationality !== undefined ? { nationality: input.nationality.trim() || undefined } : {}),
    academicBackground: {
      gender: input.gender || 'other',
      passportNumber: (input.passportNumber || '').trim(),
      address: (input.address || '').trim(),
    },
  }
}

export function buildPreferencesUpdatePayload(input: {
  intendedIntake?: string
  preferredCountries: string[]
  preferredLevel: StudyLevel
  budgetUsd?: number
}): UpdateStudentBody {
  const normalizedIntake = (input.intendedIntake || '').trim() || null
  return {
    intendedIntake: normalizedIntake,
    academicBackground: {
      intendedIntake: normalizedIntake,
      preferredCountries: input.preferredCountries,
      preferredLevel: input.preferredLevel,
      budgetUsd: typeof input.budgetUsd === 'number' && !Number.isNaN(input.budgetUsd) ? input.budgetUsd : 0,
    },
  }
}

export function buildAcademicUpdatePayload(records: AcademicRecord[]): UpdateStudentBody {
  const cleaned = records
    .map((r) => ({
      level: r.level.trim(),
      institution: r.institution.trim(),
      board: r.board.trim(),
      gpaOrPercentage: r.gpaOrPercentage.trim(),
      passedYear: r.passedYear.trim(),
    }))
    .filter((r) => r.level || r.institution || r.board || r.gpaOrPercentage || r.passedYear)
  return {
    academicBackground: {
      records: cleaned,
    },
  }
}

export function buildEnglishTestUpdatePayload(test: EnglishTest): UpdateStudentBody {
  return {
    academicBackground: {
      englishTest: {
        type: test.type,
        overallScore: test.type === 'None' ? undefined : test.overallScore,
        listening: test.type === 'None' ? undefined : test.listening,
        reading: test.type === 'None' ? undefined : test.reading,
        writing: test.type === 'None' ? undefined : test.writing,
        speaking: test.type === 'None' ? undefined : test.speaking,
        testDate: test.type === 'None' ? '' : (test.testDate || ''),
      },
    },
  }
}

export function buildParentsUpdatePayload(parents: Parent[]): UpdateStudentBody {
  const cleaned = parents
    .map((p) => ({
      id: p.id || `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: p.name.trim(),
      relation: p.relation,
      phone: p.phone.trim(),
      email: (p.email || '').trim() || undefined,
      occupation: (p.occupation || '').trim() || undefined,
    }))
    .filter((p) => p.name || p.phone)
  return {
    familyBackground: {
      parents: cleaned,
    },
  }
}

// ── 1. Edit Personal Info ────────────────────────────────────────────────────

export function EditPersonalDialog({
  open,
  onOpenChange,
  student,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  student: Student
}) {
  const updateStudentMock = useStudentsStore((s) => s.updateStudent)
  const updateStudentLive = useUpdateStudent()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('other')
  const [nationality, setNationality] = useState('')
  const [passportNumber, setPassportNumber] = useState('')
  const [address, setAddress] = useState('')

  useEffect(() => {
    if (open) {
      setName(student.name || '')
      setEmail(student.email || '')
      setPhone(student.phone || '')
      setDob(student.dob ? (student.dob.includes('T') ? student.dob.split('T')[0] : student.dob) : '')
      setGender(student.gender || 'other')
      setNationality(student.nationality || '')
      setPassportNumber(student.passportNumber || '')
      setAddress(student.address || '')
    }
  }, [open, student])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Full name is required.')
      return
    }
    if (isMockMode()) {
      updateStudentMock(student.id, {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        dob,
        gender,
        nationality: nationality.trim(),
        passportNumber: passportNumber.trim(),
        address: address.trim(),
      })
      toast.success('Personal information updated')
      onOpenChange(false)
      return
    }
    await updateStudentLive.mutateAsync({
      id: student.id,
      body: buildPersonalUpdatePayload({
        name,
        email,
        phone,
        dob,
        gender,
        nationality,
        passportNumber,
        address,
      }),
    })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <form onSubmit={handleSave}>
          <DialogHeader>
            <DialogTitle>Edit Personal Information</DialogTitle>
            <DialogDescription>
              Updates only personal details. Notes, academics, preferences, and parents remain untouched.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Full Name *</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Phone</label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Email</label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Date of Birth</label>
              <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Gender</label>
              <Select value={gender} onValueChange={(v) => setGender(v as 'male' | 'female' | 'other')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Nationality</label>
              <Input value={nationality} onChange={(e) => setNationality(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Passport Number</label>
              <Input value={passportNumber} onChange={(e) => setPassportNumber(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Address</label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={updateStudentLive.isPending}>
              {updateStudentLive.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Save Personal Info
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ── 2. Edit Study Preferences & Intended Intake ──────────────────────────────

export function EditStudyPreferencesDialog({
  open,
  onOpenChange,
  student,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  student: Student
}) {
  const updateStudentMock = useStudentsStore((s) => s.updateStudent)
  const updateStudentLive = useUpdateStudent()
  const { countries: configuredCountries } = useCountryOptions()

  const [intakeSelect, setIntakeSelect] = useState('')
  const [customIntake, setCustomIntake] = useState('')
  const [preferredCountries, setPreferredCountries] = useState<string[]>([])
  const [preferredLevel, setPreferredLevel] = useState<StudyLevel>('bachelor')
  const [budgetUsd, setBudgetUsd] = useState<string>('0')

  const countryChoices = (() => {
    const map = new Map<string, { id: string; name: string; flag: string }>()
    for (const c of configuredCountries) {
      map.set(c.name.toLowerCase(), { id: c.id, name: c.name, flag: c.flag })
    }
    for (const existingName of student.preferredCountries || []) {
      const cleaned = existingName.trim()
      if (cleaned && !map.has(cleaned.toLowerCase())) {
        map.set(cleaned.toLowerCase(), { id: `custom-${cleaned}`, name: cleaned, flag: getCountryFlag(cleaned) })
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  })()

  useEffect(() => {
    if (open) {
      const existing = (student.intendedIntake || '').trim()
      if (existing && !INTENDED_INTAKE_OPTIONS.includes(existing)) {
        setIntakeSelect('__custom__')
        setCustomIntake(existing)
      } else {
        setIntakeSelect(existing)
        setCustomIntake('')
      }
      setPreferredCountries(student.preferredCountries || [])
      setPreferredLevel(student.preferredLevel || 'bachelor')
      setBudgetUsd(String(student.budgetUsd ?? 0))
    }
  }, [open, student])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const finalIntake = intakeSelect === '__custom__' ? customIntake.trim() : intakeSelect.trim()
    const parsedBudget = Number(budgetUsd) || 0

    if (isMockMode()) {
      updateStudentMock(student.id, {
        intendedIntake: finalIntake || undefined,
        preferredCountries,
        preferredLevel,
        budgetUsd: parsedBudget,
      })
      toast.success('Study preferences updated')
      onOpenChange(false)
      return
    }
    await updateStudentLive.mutateAsync({
      id: student.id,
      body: buildPreferencesUpdatePayload({
        intendedIntake: finalIntake,
        preferredCountries,
        preferredLevel,
        budgetUsd: parsedBudget,
      }),
    })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSave}>
          <DialogHeader>
            <DialogTitle>Edit Study Preferences</DialogTitle>
            <DialogDescription>
              Updates only intended intake, preferred countries, level, and budget. Other profile sections are preserved.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Intended Intake</label>
              <Select value={intakeSelect} onValueChange={setIntakeSelect}>
                <SelectTrigger><SelectValue placeholder="Select intended intake..." /></SelectTrigger>
                <SelectContent>
                  {INTENDED_INTAKE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                  ))}
                  <SelectItem value="__custom__">Other (enter custom intake)</SelectItem>
                </SelectContent>
              </Select>
              {intakeSelect === '__custom__' && (
                <Input
                  placeholder="e.g. Nov 2026"
                  value={customIntake}
                  onChange={(e) => setCustomIntake(e.target.value)}
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Preferred Countries</label>
              <div className="grid grid-cols-2 gap-2">
                {countryChoices.map((c) => (
                  <label
                    key={c.id}
                    className="flex items-center gap-2 rounded-lg border border-border p-2 cursor-pointer hover:bg-accent/50 transition-colors"
                  >
                    <Checkbox
                      checked={preferredCountries.includes(c.name)}
                      onCheckedChange={(checked) => {
                        setPreferredCountries((prev) =>
                          checked
                            ? Array.from(new Set([...prev, c.name]))
                            : prev.filter((item) => item !== c.name)
                        )
                      }}
                    />
                    <span className="text-xs">{c.flag} {c.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Preferred Level</label>
                <Select value={preferredLevel} onValueChange={(v) => setPreferredLevel(v as StudyLevel)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="foundation">Foundation</SelectItem>
                    <SelectItem value="diploma">Diploma</SelectItem>
                    <SelectItem value="bachelor">Bachelor</SelectItem>
                    <SelectItem value="master">Master</SelectItem>
                    <SelectItem value="phd">PhD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Budget ({getCountryCurrency(preferredCountries[0]).code})
                </label>
                <Input type="number" value={budgetUsd} onChange={(e) => setBudgetUsd(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={updateStudentLive.isPending}>
              {updateStudentLive.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Save Preferences
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ── 3. Edit Academic Background ──────────────────────────────────────────────

export function EditAcademicDialog({
  open,
  onOpenChange,
  student,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  student: Student
}) {
  const updateStudentMock = useStudentsStore((s) => s.updateStudent)
  const updateStudentLive = useUpdateStudent()
  const [records, setRecords] = useState<AcademicRecord[]>([])

  useEffect(() => {
    if (open) {
      setRecords(
        student.academics.length > 0
          ? student.academics.map((a) => ({ ...a }))
          : [{ level: '', institution: '', board: '', gpaOrPercentage: '', passedYear: '' }]
      )
    }
  }, [open, student])

  const updateRow = (idx: number, field: keyof AcademicRecord, value: string) => {
    setRecords((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)))
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = buildAcademicUpdatePayload(records)
    const cleaned = (payload.academicBackground?.records as AcademicRecord[]) ?? []
    if (isMockMode()) {
      updateStudentMock(student.id, { academics: cleaned })
      toast.success('Academic records updated')
      onOpenChange(false)
      return
    }
    await updateStudentLive.mutateAsync({ id: student.id, body: payload })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSave}>
          <DialogHeader>
            <DialogTitle>Edit Academic Background</DialogTitle>
            <DialogDescription>
              Add, update, or remove academic qualifications without affecting other profile sections.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {records.map((rec, idx) => (
              <Card key={idx} className="p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Record {idx + 1}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 text-destructive"
                    onClick={() => setRecords((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Input placeholder="Level (e.g. +2 Science, Bachelor)" value={rec.level} onChange={(e) => updateRow(idx, 'level', e.target.value)} />
                  <Input placeholder="Institution" value={rec.institution} onChange={(e) => updateRow(idx, 'institution', e.target.value)} />
                  <Input placeholder="Board / University" value={rec.board} onChange={(e) => updateRow(idx, 'board', e.target.value)} />
                  <Input placeholder="GPA / Percentage" value={rec.gpaOrPercentage} onChange={(e) => updateRow(idx, 'gpaOrPercentage', e.target.value)} />
                  <Input placeholder="Passed Year (e.g. 2024)" value={rec.passedYear} onChange={(e) => updateRow(idx, 'passedYear', e.target.value)} />
                </div>
              </Card>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setRecords((prev) => [
                  ...prev,
                  { level: '', institution: '', board: '', gpaOrPercentage: '', passedYear: '' },
                ])
              }
            >
              <Plus className="mr-1 size-3.5" /> Add Academic Record
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={updateStudentLive.isPending}>
              {updateStudentLive.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Save Academics
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ── 4. Edit English Test ─────────────────────────────────────────────────────

export function EditEnglishTestDialog({
  open,
  onOpenChange,
  student,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  student: Student
}) {
  const updateStudentMock = useStudentsStore((s) => s.updateStudent)
  const updateStudentLive = useUpdateStudent()

  const [type, setType] = useState<EnglishTest['type']>('None')
  const [overallScore, setOverallScore] = useState('')
  const [listening, setListening] = useState('')
  const [reading, setReading] = useState('')
  const [writing, setWriting] = useState('')
  const [speaking, setSpeaking] = useState('')
  const [testDate, setTestDate] = useState('')

  useEffect(() => {
    if (open) {
      const t = student.englishTest
      setType(t?.type || 'None')
      setOverallScore(t?.overallScore !== undefined ? String(t.overallScore) : '')
      setListening(t?.listening !== undefined ? String(t.listening) : '')
      setReading(t?.reading !== undefined ? String(t.reading) : '')
      setWriting(t?.writing !== undefined ? String(t.writing) : '')
      setSpeaking(t?.speaking !== undefined ? String(t.speaking) : '')
      setTestDate(t?.testDate ? (t.testDate.includes('T') ? t.testDate.split('T')[0] : t.testDate) : '')
    }
  }, [open, student])

  const parseOptNum = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? undefined : Number(v))

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const testObj: EnglishTest = {
      type,
      overallScore: parseOptNum(overallScore),
      listening: parseOptNum(listening),
      reading: parseOptNum(reading),
      writing: parseOptNum(writing),
      speaking: parseOptNum(speaking),
      testDate,
    }
    if (isMockMode()) {
      updateStudentMock(student.id, { englishTest: testObj })
      toast.success('English test score updated')
      onOpenChange(false)
      return
    }
    await updateStudentLive.mutateAsync({
      id: student.id,
      body: buildEnglishTestUpdatePayload(testObj),
    })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <form onSubmit={handleSave}>
          <DialogHeader>
            <DialogTitle>Edit English Test Scores</DialogTitle>
            <DialogDescription>
              Updates only English proficiency test details.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Test Type</label>
              <Select value={type} onValueChange={(v) => setType(v as EnglishTest['type'])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="None">None</SelectItem>
                  <SelectItem value="IELTS">IELTS</SelectItem>
                  <SelectItem value="PTE">PTE</SelectItem>
                  <SelectItem value="TOEFL">TOEFL</SelectItem>
                  <SelectItem value="Duolingo">Duolingo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {type !== 'None' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Overall Score</label>
                  <Input type="number" step="0.5" value={overallScore} onChange={(e) => setOverallScore(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Test Date</label>
                  <Input type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Listening</label>
                  <Input type="number" step="0.5" value={listening} onChange={(e) => setListening(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Reading</label>
                  <Input type="number" step="0.5" value={reading} onChange={(e) => setReading(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Writing</label>
                  <Input type="number" step="0.5" value={writing} onChange={(e) => setWriting(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Speaking</label>
                  <Input type="number" step="0.5" value={speaking} onChange={(e) => setSpeaking(e.target.value)} />
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={updateStudentLive.isPending}>
              {updateStudentLive.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Save Test Scores
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ── 5. Edit Parents / Guardians ──────────────────────────────────────────────

export function EditParentsDialog({
  open,
  onOpenChange,
  student,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  student: Student
}) {
  const updateStudentMock = useStudentsStore((s) => s.updateStudent)
  const updateStudentLive = useUpdateStudent()
  const [parents, setParents] = useState<Parent[]>([])

  useEffect(() => {
    if (open) {
      setParents(
        student.parents.length > 0
          ? student.parents.map((p) => ({ ...p }))
          : [{ id: `p-new-${Date.now()}`, name: '', relation: 'father', phone: '', email: '', occupation: '' }]
      )
    }
  }, [open, student])

  const updateRow = (idx: number, field: keyof Parent, value: string) => {
    setParents((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)))
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = buildParentsUpdatePayload(parents)
    const cleaned = (payload.familyBackground?.parents as Parent[]) ?? []
    if (isMockMode()) {
      updateStudentMock(student.id, { parents: cleaned })
      toast.success('Parent/guardian details updated')
      onOpenChange(false)
      return
    }
    await updateStudentLive.mutateAsync({ id: student.id, body: payload })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSave}>
          <DialogHeader>
            <DialogTitle>Edit Parents / Guardians</DialogTitle>
            <DialogDescription>
              Updates only guardian contact information without touching other sections.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {parents.map((p, idx) => (
              <Card key={p.id || idx} className="p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Guardian {idx + 1}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 text-destructive"
                    onClick={() => setParents((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Input placeholder="Full Name" value={p.name} onChange={(e) => updateRow(idx, 'name', e.target.value)} />
                  <Select value={p.relation} onValueChange={(v) => updateRow(idx, 'relation', v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="father">Father</SelectItem>
                      <SelectItem value="mother">Mother</SelectItem>
                      <SelectItem value="guardian">Guardian</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input placeholder="Phone" value={p.phone} onChange={(e) => updateRow(idx, 'phone', e.target.value)} />
                  <Input placeholder="Email (optional)" type="email" value={p.email || ''} onChange={(e) => updateRow(idx, 'email', e.target.value)} />
                  <Input placeholder="Occupation (optional)" value={p.occupation || ''} onChange={(e) => updateRow(idx, 'occupation', e.target.value)} />
                </div>
              </Card>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setParents((prev) => [
                  ...prev,
                  { id: `p-new-${Date.now()}`, name: '', relation: 'father', phone: '', email: '', occupation: '' },
                ])
              }
            >
              <Plus className="mr-1 size-3.5" /> Add Guardian
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={updateStudentLive.isPending}>
              {updateStudentLive.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Save Guardians
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
