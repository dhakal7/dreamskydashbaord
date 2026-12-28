import { useState, useEffect, useRef } from 'react'
import { Plus, AlertTriangle } from 'lucide-react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { isMockMode } from '@/lib/api-client'
import { getCountryFlag } from '@/lib/country-flags'
import { getCountryCurrency } from '@/lib/country-currency'
import { useCountriesStore } from '@/features/countries/store'
import {
  useCountryOptions,
  useCreateCountry,
  useCreateUniversity,
  useUpdateUniversity,
} from '@/hooks/use-universities'
import { useUniversitiesStore } from '../store'
import type { University } from '@/types'

export interface UniversityFormRawInput {
  name: string
  countryId: string
  city: string
  website?: string
  ranking: string
  acceptanceRate: string
  tuitionFromUsd: string
}

export interface ParsedUniversityFormValues {
  name: string
  countryId: string
  city: string
  website: string | null
  ranking: number | null
  acceptanceRate: number | null
  tuitionFromUsd: number
}

export function normalizeUniversityWebsite(raw?: string | null): string | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

export function parseUniversityFormValues(
  input: UniversityFormRawInput
): { values: ParsedUniversityFormValues | null; error: string | null } {
  const trimmedName = input.name.trim()
  const trimmedCity = input.city.trim()
  const trimmedCountryId = input.countryId.trim()

  if (!trimmedName) {
    return { values: null, error: 'University name is required' }
  }
  if (!trimmedCountryId) {
    return { values: null, error: 'Country is required' }
  }

  let parsedRanking: number | null = null
  const trimmedRanking = input.ranking.trim()
  if (trimmedRanking !== '') {
    const rankNum = Number(trimmedRanking)
    if (!Number.isFinite(rankNum) || !Number.isInteger(rankNum) || rankNum < 1) {
      return { values: null, error: 'Ranking must be a valid positive whole number' }
    }
    parsedRanking = rankNum
  }

  let parsedAcceptance: number | null = null
  const trimmedAcceptance = input.acceptanceRate.trim()
  if (trimmedAcceptance !== '') {
    const accNum = Number(trimmedAcceptance)
    if (!Number.isFinite(accNum) || accNum < 0 || accNum > 100) {
      return { values: null, error: 'Acceptance rate must be between 0 and 100' }
    }
    parsedAcceptance = accNum
  }

  let parsedTuition = 0
  const trimmedTuition = input.tuitionFromUsd.trim()
  if (trimmedTuition !== '') {
    const tuitionNum = Number(trimmedTuition)
    if (!Number.isFinite(tuitionNum) || tuitionNum < 0) {
      return { values: null, error: 'Tuition must be a valid non-negative number' }
    }
    parsedTuition = Math.round(tuitionNum)
  }

  return {
    values: {
      name: trimmedName,
      countryId: trimmedCountryId,
      city: trimmedCity,
      website: normalizeUniversityWebsite(input.website),
      ranking: parsedRanking,
      acceptanceRate: parsedAcceptance,
      tuitionFromUsd: parsedTuition,
    },
    error: null,
  }
}

interface UniversityDialogProps {
  university: University | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function UniversityDialog({ university, open, onOpenChange }: UniversityDialogProps) {
  const { countries } = useCountryOptions()
  const addUniversity = useUniversitiesStore((s) => s.addUniversity)
  const updateUniversity = useUniversitiesStore((s) => s.updateUniversity)
  const addMockCountry = useCountriesStore((s) => s.addCountry)
  const createCountryMutation = useCreateCountry()
  const createUniversityMutation = useCreateUniversity()
  const updateUniversityMutation = useUpdateUniversity()

  const [name, setName] = useState('')
  const [countryId, setCountryId] = useState('')
  const [showAddCountry, setShowAddCountry] = useState(false)
  const [newCountryName, setNewCountryName] = useState('')
  const [newCountryCode, setNewCountryCode] = useState('')
  const [city, setCity] = useState('')
  const [website, setWebsite] = useState('')
  const [ranking, setRanking] = useState('')
  const [scholarshipAvailable, setScholarshipAvailable] = useState(false)
  const [scholarshipDetail, setScholarshipDetail] = useState('')
  const [applicationDeadline, setApplicationDeadline] = useState('')
  const [acceptanceRate, setAcceptanceRate] = useState('')
  const [tuitionFromUsd, setTuitionFromUsd] = useState('')
  const [intakes, setIntakes] = useState('')
  const [error, setError] = useState('')

  const isEditing = university !== null
  const selectedCountry = countries.find((c) => c.id === countryId)
  const selectedCurrency = getCountryCurrency(
    selectedCountry ? { code: selectedCountry.code, name: selectedCountry.name } : undefined
  )
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      if (university) {
        setName(university.name)
        setCountryId(university.countryId)
        setCity(university.city === '—' ? '' : university.city)
        setWebsite(university.website || '')
        setRanking(university.ranking != null && university.ranking > 0 ? String(university.ranking) : '')
        setScholarshipAvailable(Boolean(university.scholarshipAvailable))
        setScholarshipDetail(university.scholarshipDetail || '')
        setApplicationDeadline(university.applicationDeadline === '—' ? '' : (university.applicationDeadline || ''))
        setAcceptanceRate(university.acceptanceRate != null ? String(university.acceptanceRate) : '')
        setTuitionFromUsd(university.tuitionFromUsd > 0 ? String(university.tuitionFromUsd) : '')
        setIntakes(Array.isArray(university.intakes) ? university.intakes.join(', ') : '')
      } else {
        setName('')
        setCountryId(countries[0]?.id || '')
        setCity('')
        setWebsite('')
        setRanking('')
        setScholarshipAvailable(false)
        setScholarshipDetail('')
        setApplicationDeadline('')
        setAcceptanceRate('')
        setTuitionFromUsd('')
        setIntakes('')
      }
      setShowAddCountry(false)
      setNewCountryName('')
      setNewCountryCode('')
      setError('')
    } else if (open && !isEditing && !countryId && countries.length > 0) {
      setCountryId(countries[0].id)
    }
    wasOpenRef.current = open
  }, [open, university, countries, isEditing, countryId])

  async function handleQuickAddCountry() {
    const trimmedName = newCountryName.trim()
    const trimmedCode = newCountryCode.trim().toUpperCase()
    if (!trimmedName || !trimmedCode) {
      setError('Enter both country name and ISO code (e.g. Malta / MT)')
      return
    }
    setError('')

    if (!isMockMode()) {
      try {
        const created = await createCountryMutation.mutateAsync({
          name: trimmedName,
          code: trimmedCode,
        })
        if (created?.id) {
          setCountryId(String(created.id))
        }
        setShowAddCountry(false)
        setNewCountryName('')
        setNewCountryCode('')
      } catch {
        // Error toast is already handled by useCreateCountry
      }
      return
    }

    const newId = `c-${trimmedCode.toLowerCase()}`
    addMockCountry({
      name: trimmedName,
      code: trimmedCode,
      flag: getCountryFlag({ code: trimmedCode, name: trimmedName }),
      visaDifficulty: 'moderate',
      avgTuitionUsd: 10000,
      universityCount: 0,
      studentCount: 0,
      popularCourses: [],
    })
    setCountryId(newId)
    setShowAddCountry(false)
    setNewCountryName('')
    setNewCountryCode('')
  }

  function handleSubmit() {
    const { values, error: validationError } = parseUniversityFormValues({
      name,
      countryId,
      city,
      website,
      ranking,
      acceptanceRate,
      tuitionFromUsd,
    })

    if (validationError || !values) {
      setError(validationError || 'Please check the university form fields')
      return
    }

    const intakesArr = intakes.split(',').map((s) => s.trim()).filter(Boolean)

    if (isEditing && university) {
      if (!isMockMode()) {
        updateUniversityMutation.mutate(
          {
            id: university.id,
            body: {
              name: values.name,
              countryId: values.countryId,
              city: values.city || null,
              website: values.website,
              ranking: values.ranking,
              visaSuccessRate: values.acceptanceRate,
            },
          },
          {
            onSuccess: () => {
              onOpenChange(false)
            },
          }
        )
        return
      }

      updateUniversity(university.id, {
        name: values.name,
        countryId: values.countryId,
        city: values.city,
        website: values.website,
        ranking: values.ranking,
        scholarshipAvailable,
        scholarshipDetail: scholarshipAvailable ? scholarshipDetail.trim() || undefined : undefined,
        applicationDeadline,
        acceptanceRate: values.acceptanceRate,
        tuitionFromUsd: values.tuitionFromUsd,
        intakes: intakesArr,
      })
    } else {
      if (!isMockMode()) {
        createUniversityMutation.mutate(
          {
            name: values.name,
            countryId: values.countryId,
            city: values.city || null,
            website: values.website,
            ranking: values.ranking,
            visaSuccessRate: values.acceptanceRate,
          },
          {
            onSuccess: () => {
              onOpenChange(false)
            },
          }
        )
        return
      }

      addUniversity({
        name: values.name,
        countryId: values.countryId,
        city: values.city,
        website: values.website,
        ranking: values.ranking,
        scholarshipAvailable,
        scholarshipDetail: scholarshipAvailable ? scholarshipDetail.trim() || undefined : undefined,
        applicationDeadline,
        acceptanceRate: values.acceptanceRate,
        tuitionFromUsd: values.tuitionFromUsd,
        intakes: intakesArr,
        courseCount: 0,
      })
    }
    onOpenChange(false)
  }

  const isPending = createUniversityMutation.isPending || updateUniversityMutation.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit University' : 'Add University'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. University of Melbourne" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">Country</label>
                <button
                  type="button"
                  onClick={() => setShowAddCountry((prev) => !prev)}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  {showAddCountry ? 'Cancel' : '+ Add Country'}
                </button>
              </div>
              <Select value={countryId} onValueChange={setCountryId}>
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
              <label className="text-xs font-semibold text-foreground">
                City <span className="font-normal text-muted-foreground">(Optional)</span>
              </label>
              <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Melbourne" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Website URL <span className="font-normal text-muted-foreground">(Optional)</span>
            </label>
            <Input
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="e.g. https://www.unimelb.edu.au"
            />
          </div>

          {showAddCountry && (
            <div className="rounded-lg border border-border/80 bg-muted/30 p-3 space-y-2">
              <p className="text-xs font-semibold text-foreground">Quick Add Study Destination</p>
              <div className="grid grid-cols-3 gap-2">
                <Input
                  className="col-span-2 h-8 text-xs"
                  value={newCountryName}
                  onChange={(e) => setNewCountryName(e.target.value)}
                  placeholder="Country name (e.g. Malta)"
                />
                <Input
                  className="h-8 text-xs uppercase"
                  maxLength={3}
                  value={newCountryCode}
                  onChange={(e) => setNewCountryCode(e.target.value)}
                  placeholder="ISO (MT)"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">
                  Flag preview: {getCountryFlag({ code: newCountryCode, name: newCountryName })}
                </span>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={createCountryMutation.isPending}
                  onClick={handleQuickAddCountry}
                >
                  Save Country
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Ranking <span className="font-normal text-muted-foreground">(Optional)</span>
              </label>
              <Input type="number" min={1} value={ranking} onChange={(e) => setRanking(e.target.value)} placeholder="Optional (e.g. 14)" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Acceptance Rate (%) <span className="font-normal text-muted-foreground">(Optional)</span>
              </label>
              <Input type="number" min={0} max={100} value={acceptanceRate} onChange={(e) => setAcceptanceRate(e.target.value)} placeholder="Optional (e.g. 65)" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Tuition From ({selectedCurrency.code}/yr) <span className="font-normal text-muted-foreground">(Optional)</span>
            </label>
            <Input type="number" min={0} value={tuitionFromUsd} onChange={(e) => setTuitionFromUsd(e.target.value)} placeholder={`e.g. 24000 (${selectedCurrency.code})`} />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Application Deadline</label>
            <Input type="date" value={applicationDeadline} onChange={(e) => setApplicationDeadline(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Intakes (comma separated)</label>
            <Input value={intakes} onChange={(e) => setIntakes(e.target.value)} placeholder="e.g. Feb, Jul" />
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Switch checked={scholarshipAvailable} onCheckedChange={setScholarshipAvailable} />
              <span className="text-xs font-semibold text-foreground">Scholarship Available</span>
            </div>
          </div>

          {scholarshipAvailable && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Scholarship Detail</label>
              <Input value={scholarshipDetail} onChange={(e) => setScholarshipDetail(e.target.value)} placeholder="e.g. Up to 50% merit scholarship" />
            </div>
          )}

          {error && (
            <p className="flex items-center gap-1.5 text-xs text-danger-600">
              <AlertTriangle className="size-3" /> {error}
            </p>
          )}
        </div>

        <DialogFooter className="mt-4">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={isPending}>Cancel</Button>
          <Button size="sm" onClick={handleSubmit} disabled={isPending}>
            <Plus className="size-3.5 mr-1" />
            {isEditing ? 'Save Changes' : 'Add University'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
