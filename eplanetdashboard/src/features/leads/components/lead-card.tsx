import { memo, useRef, useState } from 'react'
import { useDraggable } from '@dnd-kit/core'
import { Phone, Mail, GripVertical, GraduationCap, MoreVertical, Pencil, AlertCircle, Trash2, UserCheck, Building2, MessageCircle } from 'lucide-react'
import dayjs from 'dayjs'
import { toast } from 'sonner'
import type { Lead, LeadStage } from '@/types'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PersonAvatar } from '@/components/ui/avatar'
import { PriorityBadge } from '@/components/shared/status-badges'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/auth-store'
import { useLeadsStore } from '../store'
import { LeadFormDialog } from './lead-form-dialog'
import { ConvertLeadDialog } from './convert-lead-dialog'
import { TrashLeadDialog } from './trash-lead-dialog'
import { AssignCounselorDialog } from './assign-counselor-dialog'
import { TransferBranchDialog } from './transfer-branch-dialog'
import { WhatsAppMessageDialog } from '@/features/students/components/whatsapp-message-dialog'
import { hasPermission } from '@/lib/rbac'
import { useDeleteLiveLead } from '@/hooks/use-leads-live'
import { isMockMode } from '@/lib/api-client'

const sourceLabel: Record<string, string> = {
  website: 'Website', facebook: 'Facebook', referral_agent: 'Referral Agent', walk_in: 'Walk-in',
  education_fair: 'Education Fair', google_ads: 'Google Ads', instagram: 'Instagram', whatsapp: 'WhatsApp',
}

function getAvailableStagesForRole(role: string): { stage: LeadStage; label: string }[] {
  if (role === 'front_desk') {
    return [
      { stage: 'new', label: 'New Lead' },
      { stage: 'follow_up', label: 'Follow Up' },
      { stage: 'assigned', label: 'Assigned' },
      { stage: 'interested', label: 'Interested' },
    ]
  }
  if (role === 'counselor') {
    return [
      { stage: 'follow_up', label: 'Follow Up' },
      { stage: 'interested', label: 'Interested' },
    ]
  }
  return [
    { stage: 'new', label: 'New Lead' },
    { stage: 'follow_up', label: 'Follow Up' },
    { stage: 'assigned', label: 'Assigned' },
    { stage: 'interested', label: 'Interested' },
  ]
}

// Stages where a counselor / admin can register the lead as a permanent student
const REGISTERABLE_STAGES: LeadStage[] = ['new', 'follow_up', 'assigned', 'counseling', 'interested']

interface LeadCardProps {
  lead: Lead
  overlay?: boolean
  canDrag?: boolean
  /** Called when the user moves the lead to a new stage via the detail dialog. Routed correctly to backend in live mode. */
  onMove?: (id: string, stage: LeadStage) => void
  /** Called when the user initiates a transition to the follow_up stage to collect appointment details */
  onScheduleFollowUp?: (lead: Lead) => void
  /** Called when the user initiates a transition to the assigned stage to select counselor & appointment */
  onAssignLead?: (lead: Lead) => void
}

export const LeadCard = memo(function LeadCard({ lead, overlay, canDrag = true, onMove, onScheduleFollowUp, onAssignLead }: LeadCardProps) {
  const currentUser = useAuthStore((s) => s.currentUser)
  const moveLead = useLeadsStore((s) => s.moveLead)
  const removeLead = useLeadsStore((s) => s.removeLead)
  const deleteLiveLead = useDeleteLiveLead()
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isConvertOpen, setIsConvertOpen] = useState(false)
  const [registeredStudent, setRegisteredStudent] = useState<{ studentId: string; email: string; portalPassword: string | null } | null>(null)

  const [isTrashDialogOpen, setIsTrashDialogOpen] = useState(false)
  const [isAssignOpen, setIsAssignOpen] = useState(false)
  const [isTransferOpen, setIsTransferOpen] = useState(false)
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false)

  // Track the card DOM node separately — used only to apply isDragging opacity
  const cardRef = useRef<HTMLDivElement>(null)

  const canChangeStage = hasPermission(currentUser.role, 'leads.change-stage')
  const canManageLeads = hasPermission(currentUser.role, 'leads.manage')
  const canUseWhatsApp = ['super_admin', 'branch_admin', 'front_desk', 'counselor'].includes(currentUser.role)
  const canAssign = ['super_admin', 'branch_admin', 'front_desk'].includes(currentUser.role)
  const canTransfer = currentUser.role === 'super_admin'
  const isMissingEmail = !lead.email || lead.email.includes('@no-email') || lead.email.includes('eplanet') || !lead.email.includes('@')
  const availableStages = getAvailableStagesForRole(currentUser.role)

  // Only the grip handle is the drag source — `setNodeRef` goes on the handle button
  const { attributes, listeners, setNodeRef: setHandleRef, isDragging } = useDraggable({
    id: lead.id,
    disabled: !canDrag || !canChangeStage,
  })

  // Use the prop-based onMove if provided (live mode), otherwise fall back to mock store
  function handleStageChange(stage: LeadStage) {
    if (stage === 'follow_up' && onScheduleFollowUp) {
      setIsDetailOpen(false)
      onScheduleFollowUp(lead)
      return
    }
    if (stage === 'assigned') {
      if (!canAssign) {
        toast.error('Only Front Desk officers and Admins can move leads into Assigned.')
        return
      }
      setIsDetailOpen(false)
      if (onAssignLead) {
        onAssignLead(lead)
      } else {
        setIsAssignOpen(true)
      }
      return
    }
    if (onMove) {
      onMove(lead.id, stage)
    } else {
      moveLead(lead.id, stage)
    }
  }

  function handleDeleteLead(e?: React.MouseEvent) {
    if (e) e.stopPropagation()
    setIsDetailOpen(false)
    setIsTrashDialogOpen(true)
  }

  async function handleConfirmTrash(reason: string) {
    if (isMockMode()) {
      removeLead(lead.id)
      toast.success(`Lead "${lead.name}" moved to Trash.`)
    } else {
      useLeadsStore.getState().clearStageOverride(lead.id)
      await deleteLiveLead.mutateAsync({ id: lead.id, reason })
      toast.success(`Lead "${lead.name}" moved to Trash.`)
    }
  }

  const canRegisterAsStudent = REGISTERABLE_STAGES.includes(lead.stage) && !registeredStudent && canChangeStage

  return (
    <>
      <Card
        ref={cardRef}
        onClick={() => {
          if (!isDragging) setIsDetailOpen(true)
        }}
        className={cn(
          'group relative cursor-pointer select-none p-3 transition-shadow duration-150 hover:shadow-elevated',
          isDragging && !overlay && 'opacity-30',
          overlay && 'rotate-2 shadow-elevated z-50 bg-background border-primary pointer-events-none'
        )}
      >
        <div className="flex items-start gap-2.5">
          <PersonAvatar name={lead.name} color={lead.photoColor} className="size-8" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold">{lead.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {lead.interestedCountries && lead.interestedCountries.length > 0
                ? lead.interestedCountries.join(', ')
                : lead.interestedCountry} · {lead.interestedLevel}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            {!overlay && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="size-6 rounded p-0 text-muted-foreground hover:bg-secondary hover:text-foreground">
                    <MoreVertical className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {canManageLeads && (
                    <>
                      <DropdownMenuItem onClick={() => setIsEditOpen(true)} className="text-xs">
                        <Pencil className="mr-1.5 size-3.5" /> Edit Details
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  {canAssign && (
                    <>
                      <DropdownMenuItem
                        onClick={() => setIsAssignOpen(true)}
                        className="text-xs text-brand-600 focus:text-brand-700"
                      >
                        <UserCheck className="mr-1.5 size-3.5" /> Assign to Counselor
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  {canTransfer && (
                    <>
                      <DropdownMenuItem
                        onClick={() => setIsTransferOpen(true)}
                        className="text-xs text-purple-600 focus:text-purple-700"
                      >
                        <Building2 className="mr-1.5 size-3.5" /> Transfer Branch
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  {canChangeStage && (
                    <>
                      <DropdownMenuLabel>Move Stage</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {availableStages.map((ps) => (
                        <DropdownMenuItem
                          key={ps.stage}
                          disabled={lead.stage === ps.stage}
                          onClick={() => handleStageChange(ps.stage)}
                          className="text-xs flex items-center justify-between"
                        >
                          <span>{ps.label}</span>
                          {lead.stage === ps.stage && <span className="text-[10px] text-muted-foreground font-medium">(Current)</span>}
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuSeparator />
                    </>
                  )}
                  {canRegisterAsStudent && (
                    <>
                      <DropdownMenuItem
                        onClick={() => setIsConvertOpen(true)}
                        className="text-xs text-brand-600 focus:text-brand-700 focus:bg-brand-50 dark:focus:bg-brand-950/50"
                      >
                        <GraduationCap className="mr-1.5 size-3.5" /> Register as Student
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  {canManageLeads && (
                    <DropdownMenuItem
                      onClick={handleDeleteLead}
                      className="text-xs text-red-600 focus:text-red-600 focus:bg-red-50 dark:focus:bg-red-950/50"
                    >
                      <Trash2 className="mr-1.5 size-3.5" /> Delete Lead
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Grip handle — this is the ONLY drag source, not the whole card */}
            {canDrag && canChangeStage && !overlay && (
              <button
                ref={setHandleRef}
                {...attributes}
                {...listeners}
                type="button"
                className="flex size-6 touch-none items-center justify-center rounded text-muted-foreground/70 transition-colors hover:bg-secondary hover:text-foreground cursor-grab active:cursor-grabbing"
                title="Drag to move to another stage"
              >
                <GripVertical className="size-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1"><Phone className="size-3" /> {lead.phone || 'No Phone'}</span>
          {canUseWhatsApp && !overlay && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setIsWhatsAppOpen(true)
              }}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-400 transition-colors cursor-pointer"
              title="Open WhatsApp Click-to-Chat"
            >
              <MessageCircle className="size-3" /> WhatsApp
            </button>
          )}
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
          {isMissingEmail ? (
            <span className="flex items-center gap-1 text-amber-600 font-medium dark:text-amber-400">
              <AlertCircle className="size-3 shrink-0" /> Missing Email
            </span>
          ) : (
            <span className="flex items-center gap-1 truncate"><Mail className="size-3 shrink-0" /> <span className="truncate">{lead.email}</span></span>
          )}
        </div>

        <div className="mt-2.5 flex items-center justify-between">
          <PriorityBadge priority={lead.priority} className="text-[10px] py-0" />
          {canRegisterAsStudent && (
            <span className="text-[10px] font-medium text-brand-600 dark:text-brand-400 flex items-center gap-0.5">
              <GraduationCap className="size-3" /> Ready to register
            </span>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between border-t border-border/70 pt-2 text-[10px] text-muted-foreground">
          <span className="rounded bg-secondary px-1.5 py-0.5">{sourceLabel[lead.source] || lead.source}</span>
          <span className="font-medium text-foreground/80">Created: {dayjs(lead.createdAt || lead.lastContact).format('MMM D, YYYY')}</span>
        </div>
      </Card>

      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <div className="flex items-center justify-between pr-6">
              <DialogTitle>{lead.name}</DialogTitle>
              {canManageLeads && (
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setIsDetailOpen(false); setIsEditOpen(true); }}>
                  <Pencil className="mr-1 size-3" /> Edit Lead
                </Button>
              )}
            </div>
            <DialogDescription>Lead profile, contact information, and student upgrade.</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            {/* Stage Switcher inside Dialog — uses the correct onMove (backend-aware) */}
            {canChangeStage && (
              <div className="rounded-lg border border-border bg-secondary/30 p-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Current Pipeline Stage</p>
                <div className="flex flex-wrap gap-1.5">
                  {availableStages.map((ps) => {
                    const isActive = lead.stage === ps.stage
                    return (
                      <Button
                        key={ps.stage}
                        size="sm"
                        variant={isActive ? 'default' : 'outline'}
                        disabled={isActive}
                        onClick={() => handleStageChange(ps.stage)}
                        className="h-7 text-xs px-2.5"
                      >
                        {ps.label}
                      </Button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border/70 bg-secondary/40 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Contact</p>
                <p className="mt-1 font-medium">{lead.name}</p>
                <p className="mt-1 text-muted-foreground">{lead.phone || 'No phone'}</p>
                {isMissingEmail ? (
                  <p className="mt-1 text-xs text-amber-600 font-semibold flex items-center gap-1">
                    <AlertCircle className="size-3" /> Email Missing
                  </p>
                ) : (
                  <p className="mt-1 text-muted-foreground">{lead.email}</p>
                )}
              </div>
              <div className="rounded-lg border border-border/70 bg-secondary/40 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Interest</p>
                <p className="mt-1 font-medium">
                  {lead.interestedCountries && lead.interestedCountries.length > 0
                    ? lead.interestedCountries.join(', ')
                    : lead.interestedCountry}
                </p>
                <p className="mt-1 text-muted-foreground">{lead.interestedLevel}</p>
              </div>
            </div>

            <div className="rounded-lg border border-border/70 bg-background p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Address</p>
              <p className="mt-1 text-muted-foreground">{lead.address ?? 'No address captured yet.'}</p>
            </div>

            {/* Register as Permanent Student — available from Counseling OR Interested stage */}
            {canRegisterAsStudent && (
              <Button onClick={() => setIsConvertOpen(true)} className="w-full bg-brand-600 hover:bg-brand-700 text-white">
                <GraduationCap className="mr-2 size-4" />
                Register as Permanent Student
              </Button>
            )}

            {registeredStudent && (
              <div className="rounded-lg border border-success-200 bg-success-50 p-3 text-sm text-success-700 dark:border-success-900/40 dark:bg-success-950/30">
                <p className="font-semibold flex items-center gap-1.5"><GraduationCap className="size-4" /> Student account created successfully.</p>
                <p className="mt-1">Student ID: <span className="font-mono font-semibold">{registeredStudent.studentId}</span></p>
                <p className="mt-1">Email: {registeredStudent.email}</p>
                {registeredStudent.portalPassword ? (
                  <p className="mt-1">Temporary password: <span className="font-mono font-semibold">{registeredStudent.portalPassword}</span></p>
                ) : (
                  <p className="mt-1">Portal login details sent to <span className="font-semibold">{registeredStudent.email}</span>.</p>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="flex items-center justify-between sm:justify-between">
            {(currentUser?.role === 'super_admin' || currentUser?.role === 'branch_admin') ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => handleDeleteLead()}
              >
                <Trash2 className="mr-1.5 size-3.5" /> Delete Lead
              </Button>
            ) : <div />}
            <Button variant="outline" size="sm" onClick={() => setIsDetailOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Lead Form Dialog for Editing */}
      <LeadFormDialog
        open={isEditOpen}
        onOpenChange={setIsEditOpen}
        leadToEdit={lead}
      />

      {/* Lead Conversion Dialog with mandatory email verification */}
      <ConvertLeadDialog
        open={isConvertOpen}
        onOpenChange={setIsConvertOpen}
        lead={lead}
        onSuccess={(result) => {
          setRegisteredStudent({
            studentId: result.studentId,
            email: result.email,
            portalPassword: result.portalPassword,
          })
          setIsDetailOpen(false)
        }}
      />

      <TrashLeadDialog
        open={isTrashDialogOpen}
        onOpenChange={setIsTrashDialogOpen}
        lead={lead}
        onConfirm={handleConfirmTrash}
        isSubmitting={deleteLiveLead.isPending}
      />

      <AssignCounselorDialog
        open={isAssignOpen}
        onOpenChange={setIsAssignOpen}
        lead={lead}
      />

      <TransferBranchDialog
        open={isTransferOpen}
        onOpenChange={setIsTransferOpen}
        lead={lead}
      />

      <WhatsAppMessageDialog
        open={isWhatsAppOpen}
        onOpenChange={setIsWhatsAppOpen}
        recipient={{
          id: lead.id,
          name: lead.name,
          phone: lead.phone,
          country: lead.interestedCountries?.[0] || lead.interestedCountry,
          counselorName: lead.counselorName,
        }}
      />
    </>
  )
})

export function LeadCardOverlay({ lead }: { lead: Lead }) {
  const isMissingEmail = !lead.email || lead.email.includes('@no-email') || lead.email.includes('eplanet') || !lead.email.includes('@')
  return (
    <Card className="group relative select-none p-3 shadow-elevated z-50 bg-background border-primary rotate-1 pointer-events-none w-72">
      <div className="flex items-start gap-2.5">
        <PersonAvatar name={lead.name} color={lead.photoColor} className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">{lead.name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{lead.interestedCountry} · {lead.interestedLevel}</p>
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><Phone className="size-3" /> {lead.phone || 'No Phone'}</span>
      </div>
      <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
        {isMissingEmail ? (
          <span className="flex items-center gap-1 text-amber-600 font-medium dark:text-amber-400">
            <AlertCircle className="size-3 shrink-0" /> Missing Email
          </span>
        ) : (
          <span className="flex items-center gap-1 truncate"><Mail className="size-3 shrink-0" /> <span className="truncate">{lead.email}</span></span>
        )}
      </div>
      <div className="mt-2.5 flex items-center justify-between">
        <PriorityBadge priority={lead.priority} className="text-[10px] py-0" />
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-border/70 pt-2 text-[10px] text-muted-foreground">
        <span className="rounded bg-secondary px-1.5 py-0.5">{sourceLabel[lead.source] || lead.source}</span>
        <span className="font-medium text-foreground/80">Created: {dayjs(lead.createdAt || lead.lastContact).format('MMM D, YYYY')}</span>
      </div>
    </Card>
  )
}
