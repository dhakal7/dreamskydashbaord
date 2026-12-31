import { describe, expect, it } from 'vitest'
import { validateCourseInput } from './course-dialog'

describe('CourseDialog global course validation', () => {
  it('requires only course name (no university, fee, or intake required)', () => {
    expect(validateCourseInput({ name: '' }).error).toMatch(/course name/i)
    expect(validateCourseInput({ name: '   ' }).error).toMatch(/course name/i)
    expect(validateCourseInput({ name: 'MBA' }).error).toBeNull()
  })
})
