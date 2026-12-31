import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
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
import { formatCountryTuition, getCountryCurrency } from '@/lib/country-currency'
import { useCountryOptions, useCourses, useUniversities } from '@/hooks/use-universities'
import { useUniversitiesStore } from '@/features/universities/store'
import { useCoursesStore } from '@/features/courses/store'

export interface PlacementUpdateValues {
  countryId: string
  countryName: string
  universityId: string
  universityName: string
  courseId: string
  courseName: string
  tuitionFee: number | null
}

export function parsePlacementTuitionInput(raw: string): { value: number | null; error: string | null } {
  const trimmed = raw.trim()
  if (trimmed === '') return { value: null, error: null }
  const num = Number(trimmed)
  if (!Number.isFinite(num) || num < 0) {
    return { value: null, error: 'Tuition fee must be a valid non-negative number' }
  }
  return { value: Math.round(num * 100) / 100, error: null }
}

export function resolveEffectiveTuitionFee(
  overrideFee?: number | string | null,
  courseFee?: number | string | null,
  fallback = 0
): number {
  if (overrideFee !== undefined && overrideFee !== null && String(overrideFee).trim() !== '') {
    const num = Number(overrideFee)
    if (Number.isFinite(num) && num >= 0) return num
  }
  if (courseFee !== undefined && courseFee !== null && String(courseFee).trim() !== '') {
    const num = Number(courseFee)
    if (Number.isFinite(num) && num >= 0) return num
  }
  return fallback
}

interface EditPlacementDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  description?: string
  initialCountryName?: string | null
  initialUniversityId?: string | null
  initialCourseId?: string | null
  initialTuitionFee?: number | null
  isPending?: boolean
  onSave: (values: PlacementUpdateValues) => void | Promise<void>
}

export function EditPlacementDialog({
  open,
  onOpenChange,
  title = 'Edit Country, University, Course & Fee',
  description = 'Changes apply only to this student’s application and linked visa case. Master course fees remain unchanged.',
  initialCountryName,
  initialUniversityId,
  initialCourseId,
  initialTuitionFee,
  isPending = false,
  onSave,
}: EditPlacementDialogProps) {
  const mock = isMockMode()
  const { countries } = useCountryOptions()
  const { data: apiUniData } = useUniversities()
  const { data: apiCourseData } = useCourses()
  const storeUnis = useUniversitiesStore((s) => s.universities)
  const storeCourses = useCoursesStore((s) => s.courses)

  const universities = useMemo(() => {
    if (mock) {
      return storeUnis.map((u) => ({
        id: u.id,
        name: u.name,
        countryId: u.countryId,
        countryName: u.countryName,
      }))
    }
    const raw = Array.isArray(apiUniData) ? apiUniData : (apiUniData?.universities ?? [])
    return (raw as any[]).map((u) => ({
      id: String(u.id),
      name: String(u.name),
      countryId: String(u.countryId || u.country?.id || ''),
      countryName: String(u.country?.name || ''),
    }))
  }, [mock, apiUniData, storeUnis])

  const courses = useMemo(() => {
    if (mock) {
      return storeCourses.map((c) => ({
        id: c.id,
        name: c.name,
        universityId: c.universityId,
        tuitionFee: typeof c.tuitionUsd === 'number' ? c.tuitionUsd : null,
      }))
    }
    const raw = Array.isArray(apiCourseData) ? apiCourseData : (apiCourseData?.courses ?? [])
    return (raw as any[]).map((c) => ({
      id: String(c.id),
      name: String(c.name),
      universityId: String(c.universityId || c.university?.id || ''),
      tuitionFee: typeof c.tuitionFee === 'number' ? c.tuitionFee : null,
    }))
  }, [mock, apiCourseData, storeCourses])

  const [countryId, setCountryId] = useState('')
  const [universityId, setUniversityId] = useState('')
  const [courseId, setCourseId] = useState('')
  const [tuitionFee, setTuitionFee] = useState('')
  const [error, setError] = useState('')

  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const matchedUni = universities.find((u) => u.id === initialUniversityId)
      const matchedCountryByUni = matchedUni ? countries.find((c) => c.id === matchedUni.countryId) : undefined
      const matchedCountryByName = initialCountryName
        ? countries.find((c) => c.name.toLowerCase() === initialCountryName.trim().toLowerCase())
        : undefined
      const startCountryId = matchedCountryByUni?.id || matchedCountryByName?.id || ''

      setCountryId(startCountryId)
      setUniversityId(initialUniversityId || '')
      setCourseId(initialCourseId || '')
      setTuitionFee(
        initialTuitionFee !== undefined && initialTuitionFee !== null && Number.isFinite(initialTuitionFee)
          ? String(initialTuitionFee)
          : ''
      )
      setError('')
    }
    wasOpenRef.current = open
  }, [open, initialCountryName, initialUniversityId, initialCourseId, initialTuitionFee, universities, countries])

  const filteredUniversities = useMemo(() => {
    if (!countryId) return universities
    return universities.filter((u) => u.countryId === countryId)
  }, [universities, countryId])

  const filteredCourses = useMemo(() => {
    if (!universityId) return courses
    const matchingOrGlobal = courses.filter((c) => !c.universityId || c.universityId === universityId)
    return matchingOrGlobal.length > 0 ? matchingOrGlobal : courses
  }, [courses, universityId])

  const selectedCountry = countries.find((c) => c.id === countryId)
  const selectedUniversity = universities.find((u) => u.id === universityId)
  const selectedCourse = courses.find((c) => c.id === courseId)
  const currencyCountryName = selectedCountry?.name || selectedUniversity?.countryName || initialCountryName || undefined
  const currencyInfo = getCountryCurrency(
    selectedCountry ? { code: selectedCountry.code, name: selectedCountry.name } : currencyCountryName
  )

  function handleCountryChange(nextCountryId: string) {
    setCountryId(nextCountryId)
    const unisInCountry = universities.filter((u) => u.countryId === nextCountryId)
    if (!unisInCountry.some((u) => u.id === universityId)) {
      const nextUniId = unisInCountry[0]?.id || ''
      setUniversityId(nextUniId)
      const nextCourses = courses.filter((c) => !c.universityId || c.universityId === nextUniId)
      if (!nextCourses.some((c) => c.id === courseId)) {
        setCourseId(nextCourses[0]?.id || '')
      }
    }
  }

  function handleUniversityChange(nextUniId: string) {
    setUniversityId(nextUniId)
    const nextUni = universities.find((u) => u.id === nextUniId)
    if (nextUni?.countryId && nextUni.countryId !== countryId) {
      setCountryId(nextUni.countryId)
    }
    const nextCourses = courses.filter((c) => !c.universityId || c.universityId === nextUniId)
    if (!nextCourses.some((c) => c.id === courseId)) {
      setCourseId(nextCourses[0]?.id || '')
    }
  }

  async function handleSubmit() {
    if (!universityId) {
      setError('Please select a university')
      return
    }
    const { value: parsedFee, error: feeError } = parsePlacementTuitionInput(tuitionFee)
    if (feeError) {
      setError(feeError)
      return
    }
    setError('')

    const uni = universities.find((u) => u.id === universityId)
    const country = countries.find((c) => c.id === (countryId || uni?.countryId))
    const course = courses.find((c) => c.id === courseId)

    await onSave({
      countryId: country?.id || uni?.countryId || '',
      countryName: country?.name || uni?.countryName || '',
      universityId,
      universityName: uni?.name || '',
      courseId,
      courseName: course?.name || '',
      tuitionFee: parsedFee,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Country</label>
            <Select value={countryId} onValueChange={handleCountryChange}>
              <SelectTrigger>
                <SelectValue placeholder="Select country" />
              </SelectTrigger>
              <SelectContent>
                {countries.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.flag} {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">University</label>
            <Select value={universityId} onValueChange={handleUniversityChange}>
              <SelectTrigger>
                <SelectValue placeholder="Select university" />
              </SelectTrigger>
              <SelectContent>
                {filteredUniversities.length === 0 ? (
                  <div className="px-2 py-3 text-xs text-muted-foreground text-center">
                    No universities found for this country
                  </div>
                ) : (
                  filteredUniversities.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Course</label>
            <Select
              value={courseId}
              onValueChange={setCourseId}
              disabled={filteredCourses.length === 0}
            >
              <SelectTrigger>
                <SelectValue placeholder={filteredCourses.length === 0 ? 'No courses listed for this university' : 'Select course'} />
              </SelectTrigger>
              <SelectContent>
                {filteredCourses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                    {c.tuitionFee != null && c.tuitionFee > 0
                      ? ` (${formatCountryTuition(c.tuitionFee, currencyCountryName)})`
                      : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-foreground">
                Tuition Fee ({currencyInfo.code}/yr)
              </label>
              {selectedCourse?.tuitionFee != null && selectedCourse.tuitionFee > 0 && (
                <button
                  type="button"
                  onClick={() => setTuitionFee(String(selectedCourse.tuitionFee))}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Use course default ({formatCountryTuition(selectedCourse.tuitionFee, currencyCountryName)})
                </button>
              )}
            </div>
            <Input
              type="number"
              min={0}
              step="any"
              value={tuitionFee}
              onChange={(e) => setTuitionFee(e.target.value)}
              placeholder={`Leave blank to use course default (${currencyInfo.code})`}
            />
            <p className="text-[11px] text-muted-foreground">
              This fee override applies only to this student&apos;s application/visa case.
            </p>
          </div>

          {error && (
            <p className="flex items-center gap-1.5 text-xs text-danger-600">
              <AlertTriangle className="size-3.5" /> {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
