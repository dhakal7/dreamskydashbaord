import { useEffect, useMemo, useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { UserPlus, AlertTriangle, Check } from 'lucide-react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { countries as seedCountries } from '@/mock'
import { useCountriesStore } from '@/features/countries/store'
import { useLeadsStore } from '../store'
import { isMockMode } from '@/lib/api-client'
import { useCreateLiveLead, useUpdateLiveLead } from '@/hooks/use-leads-live'
import { useReferralAgents } from '@/hooks/use-referral-agents'
import { useCounselors } from '@/hooks/use-counselors'
import type { Lead, LeadCategory, LeadSource, StudyLevel, Priority } from '@/types'
import { resolveLeadCategory } from '@/lib/lead-category'
import { DuplicateLeadWarning } from './duplicate-lead-warning'

// ── Zod Schema ───────────────────────────────────────────────────────────────

const formSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  email: z.string().email('Invalid email format').optional().or(z.literal('')),
  phone: z.string().optional().or(z.literal('')),
  leadCategory: z.enum(['CONSULTANCY', 'IELTS', 'PTE']).default('CONSULTANCY'),
  source: z.enum(['website', 'facebook', 'referral_agent', 'walk_in', 'education_fair', 'google_ads', 'instagram']),
  interestedCountries: z.array(z.string()).default([]),
  interestedLevel: z.enum(['foundation', 'diploma', 'bachelor', 'master', 'phd']),
  address: z.string().optional().or(z.literal('')),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
  counselorIds: z.array(z.string()).optional().default([]),
}).superRefine((val, ctx) => {
  if (val.leadCategory === 'CONSULTANCY' && (!val.interestedCountries || val.interestedCountries.length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['interestedCountries'],
      message: 'At least one country is required',
    })
  }
})

type FormData = z.infer<typeof formSchema>

const sourceLabels: Record<LeadSource, string> = {
  website: 'Website', facebook: 'Facebook', referral_agent: 'Referral Agent', walk_in: 'Walk-in',
  education_fair: 'Education Fair', google_ads: 'Google Ads', instagram: 'Instagram',
}

const levelLabels: Record<StudyLevel, string> = {
  foundation: 'Foundation', diploma: 'Diploma', bachelor: 'Bachelor', master: 'Master', phd: 'PhD',
}

const priorityLabels: Record<Priority, string> = {
  low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent',
}

const DEFAULT_TARGET_COUNTRIES = [
  { id: 'c-au', name: 'Australia', flag: '🇦🇺' },
  { id: 'c-uk', name: 'United Kingdom', flag: '🇬🇧' },
  { id: 'c-ca', name: 'Canada', flag: '🇨🇦' },
  { id: 'c-us', name: 'United States', flag: '🇺🇸' },
  { id: 'c-nz', name: 'New Zealand', flag: '🇳🇿' },
  { id: 'c-other', name: 'Other', flag: '🌐' },
]

// ── Props ─────────────────────────────────────────────────────────────────────

interface LeadFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  leadToEdit?: Lead | null
}

// ── Component ─────────────────────────────────────────────────────────────────

export function LeadFormDialog({ open, onOpenChange, leadToEdit }: LeadFormDialogProps) {
  const storeCountries = useCountriesStore((s) => s.countries)
  const baseCountries = (storeCountries && storeCountries.length > 0)
    ? storeCountries
    : (seedCountries && seedCountries.length > 0 ? seedCountries : DEFAULT_TARGET_COUNTRIES)

  const countries = useMemo(() => {
    if (baseCountries.some((c) => c.name.toLowerCase() === 'other')) return baseCountries
    return [...baseCountries, { id: 'c-other', name: 'Other', flag: '🌐' }]
  }, [baseCountries])

  const addLead = useLeadsStore((s) => s.addLead)
  const updateLead = useLeadsStore((s) => s.updateLead)
  const createLiveLead = useCreateLiveLead()
  const updateLiveLead = useUpdateLiveLead()
  const [agentQuery, setAgentQuery] = useState('')
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null)
  const [otherCountryText, setOtherCountryText] = useState('')

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(formSchema) as any,
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      leadCategory: 'CONSULTANCY',
      source: 'website',
      interestedCountries: [],
      interestedLevel: 'bachelor',
      address: '',
      priority: 'medium',
      counselorIds: [],
    },
  })

  useEffect(() => {
    if (open && leadToEdit) {
      const existingCountries = leadToEdit.interestedCountries && leadToEdit.interestedCountries.length > 0
        ? leadToEdit.interestedCountries
        : (leadToEdit.interestedCountry ? leadToEdit.interestedCountry.split(',').map((c) => c.trim()) : [])

      const otherEntry = existingCountries.find((c) => c.toLowerCase().startsWith('other'))
      if (otherEntry) {
        const match = otherEntry.match(/other\s*\(([^)]+)\)/i)
        setOtherCountryText(match ? match[1].trim() : '')
      } else {
        setOtherCountryText('')
      }

      const normalizedFormCountries = existingCountries.map((c) =>
        c.toLowerCase().startsWith('other') ? 'Other' : c
      )

      reset({
        name: leadToEdit.name,
        email: leadToEdit.email,
        phone: leadToEdit.phone,
        leadCategory: resolveLeadCategory(leadToEdit),
        source: leadToEdit.source || 'website',
        interestedCountries: normalizedFormCountries,
        interestedLevel: leadToEdit.interestedLevel || 'bachelor',
        address: leadToEdit.address || '',
        priority: leadToEdit.priority || 'medium',
        counselorIds: leadToEdit.counselorId ? [leadToEdit.counselorId] : [],
      })
      if (leadToEdit.referralAgentName) setAgentQuery(leadToEdit.referralAgentName)
      if (leadToEdit.referralAgentId) setSelectedAgentId(leadToEdit.referralAgentId)
    } else if (open) {
      reset({
        name: '',
        email: '',
        phone: '',
        leadCategory: 'CONSULTANCY',
        source: 'website',
        interestedCountries: [],
        interestedLevel: 'bachelor',
        address: '',
        priority: 'medium',
        counselorIds: [],
      })
      setAgentQuery('')
      setSelectedAgentId(null)
      setOtherCountryText('')
    }
  }, [open, leadToEdit, reset])

  const selectedSource = watch('source')
  const watchedPhone = watch('phone')
  const watchedEmail = watch('email')
  const rawWatchedCountries = watch('interestedCountries')
  const selectedCountries = useMemo(() => {
    if (Array.isArray(rawWatchedCountries)) return rawWatchedCountries
    if (typeof rawWatchedCountries === 'string' && rawWatchedCountries) {
      return (rawWatchedCountries as string).split(',').map((s) => s.trim())
    }
    return []
  }, [rawWatchedCountries])
  const showAgentField = selectedSource === 'referral_agent'

  const {
    data: availableCounselors = [],
    isLoading: isLoadingCounselors,
    isError: isCounselorError,
    refetch: refetchCounselors,
  } = useCounselors(open)

  const {
    data: availableAgents = [],
    isLoading: isLoadingAgents,
    isError: isAgentError,
    refetch: refetchAgents,
  } = useReferralAgents(agentQuery, showAgentField && open)

  const suggestedAgents = useMemo(() => {
    return availableAgents.slice(0, 8)
  }, [availableAgents])

  function onSubmit(data: FormData) {
    let targetCountries = Array.isArray(data.interestedCountries)
      ? [...data.interestedCountries]
      : (typeof data.interestedCountries === 'string' && data.interestedCountries
          ? (data.interestedCountries as string).split(',').map((s) => s.trim())
          : [])

    if (targetCountries.includes('Other') && otherCountryText.trim()) {
      targetCountries = targetCountries.map((c) => c === 'Other' ? `Other (${otherCountryText.trim()})` : c)
    }

    const selectedCounselors = availableCounselors.filter((c) => (data.counselorIds || []).includes(c.id))
    const primaryCounselor = selectedCounselors[0]
    const finalReferredByAgentId = showAgentField ? (selectedAgentId || undefined) : null

    const primaryCountry = targetCountries.join(', ')

    const assignments = selectedCounselors.map((counselor) => ({
      country: primaryCountry,
      counselorId: counselor.id,
      counselorName: counselor.name,
    }))

    const isTestPrep = data.leadCategory === 'IELTS' || data.leadCategory === 'PTE'
    const academicBackgroundPayload: Record<string, unknown> = {
      leadCategory: data.leadCategory as LeadCategory,
      ...(isTestPrep
        ? {
            isClassOnly: true,
            serviceType: 'CLASS_ONLY',
            testPrepCourse: data.leadCategory,
            course: data.leadCategory,
          }
        : {
            isClassOnly: false,
            serviceType: 'CONSULTANCY',
          }),
    }

    if (leadToEdit) {
      if (!isMockMode()) {
        const nameParts = data.name.trim().split(/\s+/)
        const firstName = nameParts[0] || 'Unknown'
        const lastName = nameParts.slice(1).join(' ') || firstName
        updateLiveLead.mutate(
          {
            id: leadToEdit.id,
            data: {
              firstName,
              lastName,
              email: data.email || '',
              phone: data.phone || '',
              source: data.source,
              assignedCounselorId: primaryCounselor?.id ?? null,
              referredByAgentId: finalReferredByAgentId,
              academicBackground: academicBackgroundPayload,
              notes: isTestPrep
                ? `Class Enquiry: ${data.leadCategory} | Interested Countries: ${data.interestedCountries.join(', ') || 'N/A'} | Address: ${data.address || 'N/A'}`
                : `Interested Countries: ${data.interestedCountries.join(', ')} | Level: ${data.interestedLevel} | Address: ${data.address || 'N/A'}`,
            },
          },
          {
            onSuccess: () => {
              setAgentQuery('')
              setSelectedAgentId(null)
              onOpenChange(false)
              reset()
            },
          }
        )
      } else {
        updateLead(leadToEdit.id, {
          name: data.name,
          email: data.email,
          phone: data.phone,
          source: data.source,
          leadCategory: data.leadCategory,
          isClassOnly: isTestPrep,
          interestedCountry: primaryCountry,
          interestedCountries: data.interestedCountries,
          interestedLevel: data.interestedLevel,
          address: data.address,
          priority: data.priority,
          counselorId: primaryCounselor?.id ?? leadToEdit.counselorId,
          counselorName: primaryCounselor?.name ?? leadToEdit.counselorName,
          referralAgentId: selectedAgentId ?? leadToEdit.referralAgentId,
          referralAgentName: agentQuery.trim() || leadToEdit.referralAgentName,
        })
        setAgentQuery('')
        setSelectedAgentId(null)
        onOpenChange(false)
        reset()
      }
    } else if (!isMockMode()) {
      // Live mode: create a student record with stage=LEAD in the backend
      const nameParts = data.name.trim().split(/\s+/)
      const firstName = nameParts[0] || 'Unknown'
      const lastName = nameParts.slice(1).join(' ') || firstName
      createLiveLead.mutate(
        {
          firstName,
          lastName,
          email: data.email || '',
          phone: data.phone || '',
          source: data.source,
          assignedCounselorId: primaryCounselor?.id,
          referredByAgentId: showAgentField ? (selectedAgentId || undefined) : undefined,
          academicBackground: academicBackgroundPayload,
          notes: isTestPrep
            ? `Class Enquiry: ${data.leadCategory} | Interested Countries: ${data.interestedCountries.join(', ') || 'N/A'} | Address: ${data.address || 'N/A'}`
            : `Interested Countries: ${data.interestedCountries.join(', ')} | Level: ${data.interestedLevel} | Address: ${data.address || 'N/A'}`,
        },
        {
          onSuccess: () => {
            setAgentQuery('')
            setSelectedAgentId(null)
            onOpenChange(false)
            reset()
          },
        }
      )
    } else {
      // Mock mode: add to local Zustand store only
      addLead({
        name: data.name,
        email: data.email || '',
        phone: data.phone || '',
        photoColor: '#2563EB',
        source: data.source,
        stage: 'new',
        leadCategory: data.leadCategory,
        isClassOnly: isTestPrep,
        counselorId: primaryCounselor?.id ?? '',
        counselorName: primaryCounselor?.name ?? 'Unassigned',
        selectedCountry: primaryCountry,
        selectedCounselorId: primaryCounselor?.id ?? '',
        selectedCounselorName: primaryCounselor?.name ?? 'Unassigned',
        countryCounselorAssignments: assignments,
        interestedCountry: primaryCountry,
        interestedCountries: data.interestedCountries,
        interestedLevel: data.interestedLevel,
        address: data.address,
        priority: data.priority,
        referralAgentId: selectedAgentId || undefined,
        referralAgentName: agentQuery.trim() || undefined,
        notes: '',
      })
      setAgentQuery('')
      setSelectedAgentId(null)
      onOpenChange(false)
      reset()
    }
  }

  function handleClose() {
    setAgentQuery('')
    setSelectedAgentId(null)
    reset()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/60 px-6 py-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <UserPlus className="size-3.5" />
            {leadToEdit ? 'Edit Lead' : 'New Lead'}
          </div>
          <DialogTitle className="mt-1 text-lg font-bold">
            {leadToEdit ? `Edit Lead Details: ${leadToEdit.name}` : 'Capture a New Lead'}
          </DialogTitle>
          <DialogDescription>
            {leadToEdit ? 'Update contact info, email, phone, and target countries.' : "Enter the prospect's details and select interested countries."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="overflow-y-auto max-h-[60vh]">
          <div className="space-y-4 px-6 py-5">
            {/* Lead Category */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Lead Category</label>
              <Controller
                name="leadCategory"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CONSULTANCY">Study Abroad (Consultancy)</SelectItem>
                      <SelectItem value="IELTS">IELTS Lead (Test Prep)</SelectItem>
                      <SelectItem value="PTE">PTE Lead (Test Prep)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            {/* Name + Email */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Full Name</label>
                <Input
                  placeholder="e.g. Anisha Khadka"
                  className={`h-9 text-sm ${errors.name ? 'border-danger-500' : ''}`}
                  {...register('name')}
                />
                {errors.name && (
                  <p className="text-[11px] text-danger-600 flex items-center gap-1">
                    <AlertTriangle className="size-3" />{errors.name.message}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Email</label>
                <Input
                  type="email"
                  placeholder="lead@email.com"
                  className={`h-9 text-sm ${errors.email ? 'border-danger-500' : ''}`}
                  {...register('email')}
                />
                {errors.email && (
                  <p className="text-[11px] text-danger-600 flex items-center gap-1">
                    <AlertTriangle className="size-3" />{errors.email.message}
                  </p>
                )}
              </div>
            </div>

            {/* Phone + Source */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Phone</label>
                <Input
                  placeholder="98XXXXXXXX"
                  className={`h-9 text-sm ${errors.phone ? 'border-danger-500' : ''}`}
                  {...register('phone')}
                />
                {errors.phone && (
                  <p className="text-[11px] text-danger-600 flex items-center gap-1">
                    <AlertTriangle className="size-3" />{errors.phone.message}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Source</label>
                <Controller
                  name="source"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={(value) => {
                      field.onChange(value)
                      if (value !== 'referral_agent') {
                        setAgentQuery('')
                      }
                    }}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(sourceLabels) as LeadSource[]).map((s) => (
                          <SelectItem key={s} value={s}>{sourceLabels[s]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>

            <DuplicateLeadWarning
              phone={watchedPhone}
              email={watchedEmail}
              excludeId={leadToEdit?.id}
              onNavigateExisting={() => onOpenChange(false)}
            />

            {showAgentField && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-foreground">Referral Agent</label>
                  {selectedAgentId && (
                    <span className="text-[11px] text-emerald-600 flex items-center gap-1 font-medium">
                      <Check className="size-3" /> Agent linked
                    </span>
                  )}
                </div>
                <Input
                  placeholder="Search referral agent by name, email, or code..."
                  value={agentQuery}
                  onChange={(event) => {
                    setAgentQuery(event.target.value)
                    setSelectedAgentId(null)
                  }}
                  className="h-9 text-sm"
                />
                {agentQuery.trim().length > 0 && suggestedAgents.length > 0 && !selectedAgentId && (
                  <div className="rounded-md border border-border/70 bg-muted/40 p-1.5 text-sm max-h-48 overflow-y-auto space-y-1 shadow-sm">
                    {suggestedAgents.map((agent) => (
                      <button
                        key={agent.id}
                        type="button"
                        className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-sm hover:bg-background transition-colors"
                        onClick={() => {
                          setAgentQuery(agent.name)
                          setSelectedAgentId(agent.id)
                        }}
                      >
                        <div>
                          <span className="font-medium text-foreground">{agent.name}</span>
                          {agent.email && (
                            <span className="text-xs text-muted-foreground ml-2">({agent.email})</span>
                          )}
                        </div>
                        {agent.referralCode && (
                          <span className="text-xs font-mono font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded">
                            {agent.referralCode}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
                {isLoadingAgents && (
                  <p className="text-[11px] text-muted-foreground animate-pulse py-1">
                    Loading referral agents...
                  </p>
                )}
                {isAgentError && (
                  <div className="flex items-center justify-between rounded-md border border-danger-500/20 bg-danger-500/5 p-2 text-xs text-danger-600">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="size-3.5" /> Failed to load referral agents.
                    </span>
                    <button
                      type="button"
                      onClick={() => refetchAgents()}
                      className="font-semibold underline hover:text-danger-700"
                    >
                      Retry
                    </button>
                  </div>
                )}
                {!isLoadingAgents && !isAgentError && availableAgents.length === 0 && (
                  <div className="rounded-md border border-dashed border-border/80 bg-muted/20 p-2 text-center text-xs text-muted-foreground">
                    No referral agents available.
                  </div>
                )}
                {!isLoadingAgents && !isAgentError && availableAgents.length > 0 && agentQuery.trim().length > 0 && suggestedAgents.length === 0 && !selectedAgentId && (
                  <p className="text-[11px] text-muted-foreground py-1">
                    No matching referral agents found.
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground">
                  Select a registered referral agent from the list.
                </p>
              </div>
            )}

            {/* Address */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Address</label>
              <Input
                placeholder="e.g. Baneshwor, Kathmandu"
                className={`h-9 text-sm ${errors.address ? 'border-danger-500' : ''}`}
                {...register('address')}
              />
              {errors.address && (
                <p className="text-[11px] text-danger-600 flex items-center gap-1">
                  <AlertTriangle className="size-3" />{errors.address.message}
                </p>
              )}
            </div>

            {/* Interested Countries (Multi-select) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">
                  Interested Countries <span className="text-muted-foreground font-normal">(Select multiple)</span>
                </label>
                {selectedCountries.length > 0 && (
                  <span className="text-[11px] text-primary font-medium">
                    {selectedCountries.length} selected
                  </span>
                )}
              </div>

              <Controller
                name="interestedCountries"
                control={control}
                render={({ field }) => {
                  const currentValues = Array.isArray(field.value)
                    ? field.value
                    : (typeof field.value === 'string' && field.value ? (field.value as string).split(',').map((s) => s.trim()) : [])

                  return (
                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/70 bg-muted/20 p-2.5 sm:grid-cols-3">
                      {countries.map((c) => {
                        const isChecked = currentValues.includes(c.name)
                        const toggleCountry = (e: React.MouseEvent) => {
                          e.preventDefault()
                          e.stopPropagation()
                          const next = isChecked
                            ? currentValues.filter((name: string) => name !== c.name)
                            : [...currentValues, c.name]
                          field.onChange(next)
                        }
                        return (
                          <div
                            key={c.id}
                            onClick={toggleCountry}
                            className={`flex items-center gap-2 rounded-md border p-2 text-xs font-medium cursor-pointer transition-colors select-none text-left ${
                              isChecked
                                ? 'border-primary bg-primary/10 text-primary font-semibold'
                                : 'border-border/60 bg-background hover:bg-muted/50'
                            }`}
                          >
                            <div className={`flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                              isChecked ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background'
                            }`}>
                              {isChecked && <Check className="size-3" />}
                            </div>
                            <span className="truncate">{c.flag || '🌐'} {c.name}</span>
                          </div>
                        )
                      })}

                      {/* Custom input when Other is selected */}
                      {currentValues.includes('Other') && (
                        <div className="col-span-2 sm:col-span-3 mt-1.5 space-y-1 rounded-md border border-border/70 bg-background p-2.5">
                          <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                            <span>🌐</span> Specify Other Country
                          </label>
                          <Input
                            placeholder="e.g. Japan, Germany, Ireland, UAE, France"
                            value={otherCountryText}
                            onChange={(e) => setOtherCountryText(e.target.value)}
                            className="h-8 text-xs bg-background"
                          />
                          <p className="text-[10px] text-muted-foreground">
                            Specify which country or destination the prospect is interested in.
                          </p>
                        </div>
                      )}
                    </div>
                  )
                }}
              />
              {errors.interestedCountries && (
                <p className="text-[11px] text-danger-600 flex items-center gap-1">
                  <AlertTriangle className="size-3" />{errors.interestedCountries.message}
                </p>
              )}
            </div>

            {/* Interested Level + Priority */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Interested Level</label>
                <Controller
                  name="interestedLevel"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(levelLabels) as StudyLevel[]).map((l) => (
                          <SelectItem key={l} value={l}>{levelLabels[l]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Priority</label>
                <Controller
                  name="priority"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(priorityLabels) as Priority[]).map((p) => (
                          <SelectItem key={p} value={p}>{priorityLabels[p]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>

            {/* Counselor Assignment */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground">Assign Counselors</label>
              <Controller
                name="counselorIds"
                control={control}
                render={({ field }) => {
                  const currentCounselors = Array.isArray(field.value) ? field.value : []
                  return (
                    <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                      <p className="mb-2 text-[11px] text-muted-foreground">
                        Select one or more counselors for {selectedCountries.length > 0 ? selectedCountries.join(', ') : 'the selected countries'}.
                      </p>

                      {/* Loading State */}
                      {isLoadingCounselors && (
                        <div className="py-3 text-center text-xs text-muted-foreground animate-pulse">
                          Loading counselors...
                        </div>
                      )}

                      {/* Error State with Retry */}
                      {isCounselorError && (
                        <div className="flex items-center justify-between rounded-md border border-danger-500/20 bg-danger-500/5 p-2.5 text-xs text-danger-600">
                          <span className="flex items-center gap-1.5">
                            <AlertTriangle className="size-3.5" /> Failed to load counselors.
                          </span>
                          <button
                            type="button"
                            onClick={() => refetchCounselors()}
                            className="font-semibold underline hover:text-danger-700"
                          >
                            Retry
                          </button>
                        </div>
                      )}

                      {/* Empty State */}
                      {!isLoadingCounselors && !isCounselorError && availableCounselors.length === 0 && (
                        <div className="rounded-md border border-dashed border-border/80 bg-muted/20 py-3 text-center text-xs text-muted-foreground">
                          No counselors available.
                        </div>
                      )}

                      {/* Counselors List */}
                      {!isLoadingCounselors && !isCounselorError && availableCounselors.length > 0 && (
                        <div className="space-y-2">
                          {availableCounselors.map((c) => {
                            const checked = currentCounselors.includes(c.id)
                            const toggleCounselor = (e: React.MouseEvent) => {
                              e.preventDefault()
                              e.stopPropagation()
                              const next = checked
                                ? currentCounselors.filter((id: string) => id !== c.id)
                                : [...currentCounselors, c.id]
                              field.onChange(next)
                            }
                            return (
                              <div
                                key={c.id}
                                onClick={toggleCounselor}
                                className="flex w-full items-center justify-between gap-3 rounded-md border border-transparent px-2 py-1.5 hover:border-border/70 hover:bg-background/80 text-left cursor-pointer select-none"
                              >
                                <div>
                                  <span className="text-sm font-medium">{c.name}</span>
                                  {c.email && (
                                    <span className="text-xs text-muted-foreground ml-2">({c.email})</span>
                                  )}
                                </div>
                                <div className={`flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                                  checked ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background'
                                }`}>
                                  {checked && <Check className="size-3" />}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                }}
              />
              {errors.counselorIds && (
                <p className="text-[11px] text-danger-600 flex items-center gap-1">
                  <AlertTriangle className="size-3" />{errors.counselorIds.message}
                </p>
              )}
            </div>
          </div>

          {/* Footer */}
          <DialogFooter className="border-t border-border/60 bg-muted/30 px-6 py-4">
            <Button type="button" variant="outline" size="sm" onClick={handleClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting}>
              {leadToEdit ? (
                <>
                  <Check className="size-3.5 mr-1" />
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </>
              ) : (
                <>
                  <UserPlus className="size-3.5 mr-1" />
                  {isSubmitting ? 'Adding...' : 'Add Lead'}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

