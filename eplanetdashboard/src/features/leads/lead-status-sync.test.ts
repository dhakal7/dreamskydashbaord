import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { adaptStudentToLead, resolveFrontendLeadStage } from '@/hooks/use-leads-live'

const srcDir = path.resolve(__dirname, '../..')

describe('Issue 1 — Frontend Lead Status Sync & Cache Invalidation', () => {
  it('resolves legacy "NEW" leads with scheduled nextFollowUpAt to "follow_up" and preserves real follow-up timestamp', () => {
    const scheduledIso = '2026-12-28T10:30:00.000Z'
    const rawStudent = {
      id: 'stu-legacy-fu',
      firstName: 'Anisha',
      lastName: 'Khadka',
      email: 'anisha@example.com',
      phone: '9800000001',
      currentStage: 'LEAD',
      leadStage: 'NEW',
      academicBackground: { leadStage: 'NEW' },
      assignedCounselorId: 'counselor-1',
      assignedCounselor: { id: 'counselor-1', firstName: 'Dipshikha', lastName: 'Dawadi', branchId: 'br-1' },
      nextFollowUpAt: scheduledIso,
      source: 'WALK_IN',
      createdAt: '2026-12-20T09:00:00.000Z',
      notes: 'Interested Countries: Australia | Level: bachelor',
    }

    expect(resolveFrontendLeadStage(rawStudent)).toBe('follow_up')
    const adapted = adaptStudentToLead(rawStudent as any)
    expect(adapted.stage).toBe('follow_up')
    expect(adapted.nextFollowUp).toBe(scheduledIso)
  })

  it('resolves legacy "NEW" leads with an assigned counselor (and no scheduled follow-up) to "assigned"', () => {
    const rawStudent = {
      id: 'stu-legacy-assigned',
      firstName: 'Pratik',
      lastName: 'Shrestha',
      email: 'pratik@example.com',
      phone: '9800000002',
      currentStage: 'LEAD',
      leadStage: 'NEW',
      academicBackground: { leadStage: 'NEW' },
      assignedCounselorId: 'counselor-1',
      assignedCounselor: { id: 'counselor-1', firstName: 'Dipshikha', lastName: 'Dawadi', branchId: 'br-1' },
      source: 'WEBSITE',
      createdAt: '2026-12-21T09:00:00.000Z',
      notes: 'Interested Countries: Canada | Level: master',
    }

    expect(resolveFrontendLeadStage(rawStudent)).toBe('assigned')
    const adapted = adaptStudentToLead(rawStudent as any)
    expect(adapted.stage).toBe('assigned')
    expect(adapted.nextFollowUp).toBe('')
  })

  it('keeps unassigned brand-new leads with no scheduled follow-up as "new" without fabricating a fake 7-day follow-up date', () => {
    const rawStudent = {
      id: 'stu-genuine-new',
      firstName: 'Nisha',
      lastName: 'Lama',
      email: 'nisha@example.com',
      phone: '9800000003',
      currentStage: 'LEAD',
      leadStage: 'NEW',
      academicBackground: { leadStage: 'NEW' },
      assignedCounselorId: null,
      assignedCounselor: null,
      source: 'FACEBOOK',
      createdAt: '2026-12-22T09:00:00.000Z',
      notes: 'Interested Countries: UK | Level: bachelor',
    }

    expect(resolveFrontendLeadStage(rawStudent)).toBe('new')
    const adapted = adaptStudentToLead(rawStudent as any)
    expect(adapted.stage).toBe('new')
    expect(adapted.nextFollowUp).toBe('')
  })

  it('invalidates students cache on follow-up mutations and follow-ups cache on pipeline stage moves', () => {
    const useFollowUpsFile = fs.readFileSync(path.join(srcDir, 'hooks/use-followups.ts'), 'utf8')
    const useLeadsLiveFile = fs.readFileSync(path.join(srcDir, 'hooks/use-leads-live.ts'), 'utf8')

    // useCreateFollowUp, useUpdateFollowUp, useCancelFollowUp must invalidate studentKeys.all
    const studentInvalidationMatches = useFollowUpsFile.match(/invalidateQueries\(\{\s*queryKey:\s*studentKeys\.all\s*\}\)/g) ?? []
    expect(studentInvalidationMatches.length).toBeGreaterThanOrEqual(3)

    // useMoveLiveLead must also invalidate followUpKeys.all
    expect(useLeadsLiveFile).toContain('followUpKeys.all')
  })
})
