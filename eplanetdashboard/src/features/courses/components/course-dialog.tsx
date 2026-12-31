import { useState, useEffect, useRef } from 'react'
import { Plus, AlertTriangle, Loader2 } from 'lucide-react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { useCreateCourse, useUpdateCourse } from '@/hooks/use-universities'
import { isMockMode } from '@/lib/api-client'
import { useCoursesStore } from '../store'
import type { StudyLevel } from '@/types'

const levelLabels: Record<StudyLevel, string> = {
  bachelor: 'Bachelor',
  master: 'Master',
  diploma: 'Diploma',
  foundation: 'Foundation',
  phd: 'PhD',
}

// Normalize API/DB level strings to lowercase StudyLevel keys.
// Handles both lowercase ('master') and uppercase DB enum values ('MASTER').
function normalizeLevel(raw: string | undefined): StudyLevel {
  const map: Record<string, StudyLevel> = {
    bachelor: 'bachelor', bachelors: 'bachelor', undergraduate: 'bachelor',
    master: 'master', masters: 'master', postgraduate: 'master', mba: 'master',
    diploma: 'diploma',
    foundation: 'foundation',
    phd: 'phd', doctorate: 'phd',
  }
  return map[(raw ?? '').toLowerCase().trim()] ?? 'bachelor'
}

export function validateCourseInput(input: { name: string }): { error: string | null } {
  if (!input.name.trim()) {
    return { error: 'Course name is required' }
  }
  return { error: null }
}

interface CourseDialogProps {
  course: {
    id: string
    name: string
    universityId: string
    level: StudyLevel
    duration: string
    intake: string[]
    tuitionUsd: number
    field: string
  } | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CourseDialog({ course, open, onOpenChange }: CourseDialogProps) {
  const mock = isMockMode()
  const addCourse = useCoursesStore((s) => s.addCourse)
  const updateCourse = useCoursesStore((s) => s.updateCourse)
  const createCourseMutation = useCreateCourse()
  const updateCourseMutation = useUpdateCourse()

  const [name, setName] = useState('')
  const [level, setLevel] = useState<StudyLevel>('bachelor')
  const [duration, setDuration] = useState('')
  const [field, setField] = useState('')
  const [error, setError] = useState('')

  const isEditing = course !== null
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      if (course) {
        setName(course.name)
        setLevel(normalizeLevel(course.level))
        setDuration(course.duration === '—' ? '' : course.duration)
        setField(course.field)
      } else {
        setName('')
        setLevel('bachelor')
        setDuration('')
        setField('')
      }
      setError('')
    }
    wasOpenRef.current = open
  }, [open, course])

  function handleSubmit() {
    const { error: validationError } = validateCourseInput({ name })
    if (validationError) {
      setError(validationError)
      return
    }

    const parsedDuration = duration.trim() ? parseInt(duration, 10) : null
    const durationMonths = parsedDuration !== null && Number.isFinite(parsedDuration) ? parsedDuration : null

    if (isEditing && course) {
      if (!mock) {
        updateCourseMutation.mutate(
          {
            id: course.id,
            body: {
              name: name.trim(),
              level: level.toUpperCase(),
              durationMonths,
              fieldOfStudy: field.trim(),
            } as any,
          },
          {
            onSuccess: () => {
              updateCourse(course.id, {
                name: name.trim(),
                level,
                duration: duration.trim(),
                field: field.trim(),
              })
              onOpenChange(false)
            },
          }
        )
        return
      }
      updateCourse(course.id, {
        name: name.trim(),
        level,
        duration: duration.trim(),
        field: field.trim(),
      })
      onOpenChange(false)
      return
    }

    if (!mock) {
      createCourseMutation.mutate(
        {
          name: name.trim(),
          universityId: null,
          level: level.toUpperCase(),
          durationMonths,
          fieldOfStudy: field.trim(),
        } as any,
        {
          onSuccess: () => {
            addCourse({
              name: name.trim(),
              universityId: '',
              level,
              duration: duration.trim(),
              intake: [],
              tuitionUsd: 0,
              field: field.trim(),
            })
            onOpenChange(false)
          },
        }
      )
      return
    }

    addCourse({
      name: name.trim(),
      universityId: '',
      level,
      duration: duration.trim(),
      intake: [],
      tuitionUsd: 0,
      field: field.trim(),
    })
    onOpenChange(false)
  }

  const isPending = createCourseMutation.isPending || updateCourseMutation.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Course' : 'Add Course'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Course Name</label>
            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setError('')
              }}
              placeholder="e.g. MBA, Computer Science"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Level</label>
              <Select value={level} onValueChange={(v) => setLevel(v as StudyLevel)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(levelLabels).map(([key, label]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Duration <span className="font-normal text-muted-foreground">(Optional)</span>
              </label>
              <Input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="e.g. 24 months" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Field of Study <span className="font-normal text-muted-foreground">(Optional)</span>
            </label>
            <Input value={field} onChange={(e) => setField(e.target.value)} placeholder="e.g. Business, Computer Science" />
          </div>

          <p className="text-[11px] text-muted-foreground">
            Courses are global and reusable across any university. University, tuition fee, and intake are set per student application or visa case.
          </p>

          {error && (
            <p className="flex items-center gap-1.5 text-xs text-danger-600">
              <AlertTriangle className="size-3" /> {error}
            </p>
          )}
        </div>

        <DialogFooter className="mt-4">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSubmit} disabled={isPending}>
            {isPending ? <Loader2 className="size-3.5 mr-1 animate-spin" /> : <Plus className="size-3.5 mr-1" />}
            {isEditing ? 'Save Changes' : 'Add Course'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
