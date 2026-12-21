import { useState } from 'react'
import dayjs from 'dayjs'
import { Edit2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/store/auth-store'
import { hasPermission } from '@/lib/rbac'
import { EditEnglishTestDialog } from '../section-edit-dialogs'
import type { Student } from '@/types'

export function EnglishTestTab({ student }: { student: Student }) {
  const currentUser = useAuthStore((s) => s.currentUser)
  const canManage = hasPermission(currentUser?.role ?? 'student', 'students.manage')
  const [editOpen, setEditOpen] = useState(false)
  const test = student.englishTest

  const bands = [
    { label: 'Overall', value: test.overallScore, highlight: true },
    { label: 'Listening', value: test.listening },
    { label: 'Reading', value: test.reading },
    { label: 'Writing', value: test.writing },
    { label: 'Speaking', value: test.speaking },
  ]

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-foreground">English Proficiency Test</h4>
        {canManage && (
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setEditOpen(true)}>
            <Edit2 className="size-3.5" /> Edit English Test
          </Button>
        )}
      </div>

      {test.type === 'None' ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-muted-foreground">No English test taken yet.</p>
        </Card>
      ) : (
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-3">
            <Badge variant="default" className="text-sm px-3 py-1">{test.type}</Badge>
            {test.testDate && (
              <span className="text-xs text-muted-foreground font-tabular">
                Taken on {dayjs(test.testDate).format('MMM D, YYYY')}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {bands.map((b) => (
              <div
                key={b.label}
                className={`rounded-lg border border-border p-3 text-center ${b.highlight ? 'bg-primary/5 border-primary/20' : ''}`}
              >
                <p className="text-xs text-muted-foreground">{b.label}</p>
                <p className={`mt-1 font-tabular text-lg font-semibold ${b.highlight ? 'text-primary' : ''}`}>
                  {b.value ?? '—'}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <EditEnglishTestDialog open={editOpen} onOpenChange={setEditOpen} student={student} />
    </div>
  )
}
