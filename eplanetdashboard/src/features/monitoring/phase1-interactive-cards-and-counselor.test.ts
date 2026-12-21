import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import { mapFollowUpChannelToApi } from '@/features/followups/components/followup-create-dialog'
import { filterActionQueueItems } from '@/features/dashboard/components/todays-action-queue-panel'
import { isLeadWonThisMonth } from '@/features/leads/leads-page'
import type { ActionQueueItem } from '@/api/dashboard-api'

describe('Phase 1: Counselor Pending Tasks & Interactive Card Helpers', () => {
  it('maps follow-up channels to valid DreamSky backend enum values (never CALL or SMS)', () => {
    expect(mapFollowUpChannelToApi('call')).toBe('PHONE')
    expect(mapFollowUpChannelToApi('phone')).toBe('PHONE')
    expect(mapFollowUpChannelToApi('email')).toBe('EMAIL')
    expect(mapFollowUpChannelToApi('whatsapp')).toBe('WHATSAPP')
    expect(mapFollowUpChannelToApi('in_person')).toBe('IN_PERSON')
    expect(mapFollowUpChannelToApi('meeting')).toBe('MEETING')
    expect(mapFollowUpChannelToApi('sms')).toBe('MEETING')
  })

  it('filters action queue tabs without double-counting missed appointments', () => {
    const items: ActionQueueItem[] = [
      { id: '1', itemType: 'OVERDUE_FOLLOW_UP', studentId: 's1', studentName: 'A', phone: null, email: null, currentStage: 'LEAD', dueAt: '', reason: '', urgency: 'high' },
      { id: '2', itemType: 'MISSED_APPOINTMENT', studentId: 's2', studentName: 'B', phone: null, email: null, currentStage: 'LEAD', dueAt: '', reason: '', urgency: 'high' },
      { id: '3', itemType: 'TODAY_APPOINTMENT', studentId: 's3', studentName: 'C', phone: null, email: null, currentStage: 'LEAD', dueAt: '', reason: '', urgency: 'medium' },
      { id: '4', itemType: 'TODAY_FOLLOW_UP', studentId: 's4', studentName: 'D', phone: null, email: null, currentStage: 'LEAD', dueAt: '', reason: '', urgency: 'medium' },
      { id: '5', itemType: 'INACTIVE_ASSIGNED_LEAD', studentId: 's5', studentName: 'E', phone: null, email: null, currentStage: 'PROSPECT', dueAt: '', reason: '', urgency: 'medium' },
      { id: '6', itemType: 'UNCONTACTED_LEAD', studentId: 's6', studentName: 'F', phone: null, email: null, currentStage: 'LEAD', dueAt: '', reason: '', urgency: 'normal' },
    ]

    expect(filterActionQueueItems(items, 'ALL').map((i) => i.id)).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(filterActionQueueItems(items, 'OVERDUE').map((i) => i.id)).toEqual(['1', '2'])
    expect(filterActionQueueItems(items, 'APPOINTMENT').map((i) => i.id)).toEqual(['3'])
    expect(filterActionQueueItems(items, 'TODAY_FOLLOW_UP').map((i) => i.id)).toEqual(['4'])
    expect(filterActionQueueItems(items, 'INACTIVE').map((i) => i.id)).toEqual(['5'])
    expect(filterActionQueueItems(items, 'UNCONTACTED').map((i) => i.id)).toEqual(['6'])
  })

  it('filters Won This Month strictly to completed leads in the current calendar month', () => {
    const ref = dayjs('2026-12-21T10:00:00Z')
    expect(
      isLeadWonThisMonth({ stage: 'completed', lastContact: '2026-12-05T10:00:00Z', createdAt: '2026-10-01T10:00:00Z' }, ref)
    ).toBe(true)
    expect(
      isLeadWonThisMonth({ stage: 'completed', lastContact: '2026-11-28T10:00:00Z', createdAt: '2026-10-01T10:00:00Z' }, ref)
    ).toBe(false)
    expect(
      isLeadWonThisMonth({ stage: 'interested', lastContact: '2026-12-20T10:00:00Z', createdAt: '2026-12-01T10:00:00Z' }, ref)
    ).toBe(false)
  })
})
