import { useState } from 'react'
import { Phone, Mail, Briefcase, Edit2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/store/auth-store'
import { hasPermission } from '@/lib/rbac'
import { EditParentsDialog } from '../section-edit-dialogs'
import type { Student } from '@/types'

export function ParentsTab({ student }: { student: Student }) {
  const currentUser = useAuthStore((s) => s.currentUser)
  const canManage = hasPermission(currentUser?.role ?? 'student', 'students.manage')
  const [editOpen, setEditOpen] = useState(false)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-foreground">Parents / Guardians</h4>
        {canManage && (
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setEditOpen(true)}>
            <Edit2 className="size-3.5" /> Edit Parents
          </Button>
        )}
      </div>

      {student.parents.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-muted-foreground">No parent/guardian records available.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {student.parents.map((parent) => (
            <Card key={parent.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-semibold">{parent.name}</p>
                <Badge variant="slate" className="capitalize">{parent.relation}</Badge>
              </div>
              <div className="space-y-1.5">
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Phone className="size-3" /> {parent.phone}
                </p>
                {parent.email && (
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Mail className="size-3" /> {parent.email}
                  </p>
                )}
                {parent.occupation && (
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Briefcase className="size-3" /> {parent.occupation}
                  </p>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <EditParentsDialog open={editOpen} onOpenChange={setEditOpen} student={student} />
    </div>
  )
}
