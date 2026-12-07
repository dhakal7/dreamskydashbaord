import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BookOpen, Bookmark } from 'lucide-react'
import { cn } from '@/lib/utils'
import { isMockMode } from '@/lib/api-client'
import { resolveLeadCategory } from '@/lib/lead-category'
import { visibleLeads } from '@/lib/data-visibility'
import { useAuthStore } from '@/store/auth-store'
import { useStudents } from '@/hooks/use-students'
import { adaptStudentToLead, useLiveLeads } from '@/hooks/use-leads-live'
import { useLeadsStore } from './store'
import { TestPrepLeadsPage } from './test-prep-leads-page'
import type { Lead } from '@/types'

export default function IeltsPteLeadsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeCategory: 'IELTS' | 'PTE' =
    searchParams.get('tab')?.toLowerCase() === 'pte' ? 'PTE' : 'IELTS'

  const currentUser = useAuthStore((s) => s.currentUser)
  const mockLeads = useLeadsStore((s) => s.leads)
  const { leads: liveLeads } = useLiveLeads()
  const counselorId = currentUser.role === 'counselor' ? (currentUser.linkedId || undefined) : undefined
  const { data: classOnlyData } = useStudents(
    { isClassOnly: true, counselorId, limit: 500 },
    { enabled: !isMockMode() }
  )

  const { ieltsCount, pteCount } = useMemo(() => {
    let allRecords: Lead[]
    if (isMockMode()) {
      allRecords = mockLeads
    } else {
      const map = new Map<string, Lead>()
      for (const l of liveLeads) map.set(l.id, l)
      for (const s of classOnlyData?.students ?? []) {
        const adapted = adaptStudentToLead(s as any)
        map.set(adapted.id, adapted)
      }
      allRecords = Array.from(map.values())
    }

    const scoped = visibleLeads(currentUser, allRecords, { verifiedBranchScopedApi: !isMockMode() })
    let ielts = 0
    let pte = 0
    for (const l of scoped) {
      const cat = resolveLeadCategory(l)
      if (cat === 'IELTS') ielts += 1
      else if (cat === 'PTE') pte += 1
    }
    return { ieltsCount: ielts, pteCount: pte }
  }, [currentUser, mockLeads, liveLeads, classOnlyData])

  function selectTab(category: 'IELTS' | 'PTE') {
    setSearchParams({ tab: category.toLowerCase() }, { replace: true })
  }

  return (
    <div className="space-y-5">
      <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-secondary/50 p-1">
        <button
          type="button"
          onClick={() => selectTab('IELTS')}
          className={cn(
            'flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all',
            activeCategory === 'IELTS'
              ? 'bg-background text-blue-700 dark:text-blue-300 shadow-soft border border-blue-200/70 dark:border-blue-800/60'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <BookOpen className="size-3.5" />
          <span>IELTS Leads</span>
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[10px] font-bold font-tabular',
              activeCategory === 'IELTS'
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'bg-muted text-muted-foreground'
            )}
          >
            {ieltsCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => selectTab('PTE')}
          className={cn(
            'flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all',
            activeCategory === 'PTE'
              ? 'bg-background text-purple-700 dark:text-purple-300 shadow-soft border border-purple-200/70 dark:border-purple-800/60'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Bookmark className="size-3.5" />
          <span>PTE Leads</span>
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[10px] font-bold font-tabular',
              activeCategory === 'PTE'
                ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                : 'bg-muted text-muted-foreground'
            )}
          >
            {pteCount}
          </span>
        </button>
      </div>

      <TestPrepLeadsPage key={activeCategory} category={activeCategory} />
    </div>
  )
}
