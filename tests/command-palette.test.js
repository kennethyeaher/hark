// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildCommandItems, renderCommandPalette } from '../src/components/command-palette.js'

const sampleCourses = [
  { id: 'hcim605', code: 'HCIM 605', name: 'Qualitative Research Methods', color: 'indigo' },
  { id: 'inst630', code: 'INST 630', name: 'Programming Human-Centered Interfaces', color: 'teal' },
]

const sampleRecordings = [
  {
    id: 'week9',
    courseId: 'hcim605',
    title: 'Week 9 · Thematic analysis',
    durationSeconds: 4440,
    recordedAt: new Date('2026-12-12T14:00:00Z'),
    deletedAt: null,
  },
  {
    id: 'trashed1',
    courseId: 'inst630',
    title: 'Old lecture',
    durationSeconds: 1200,
    recordedAt: new Date('2026-12-01T14:00:00Z'),
    deletedAt: new Date('2026-12-10T14:00:00Z'),
  },
]

afterEach(() => {
  document.body.replaceChildren()
  window.localStorage.clear()
})

describe('buildCommandItems', () => {
  it('lists actions, courses, and non trashed recordings when query is empty', () => {
    const items = buildCommandItems({
      courses: sampleCourses,
      recordings: sampleRecordings,
      query: '',
      navigate: vi.fn(),
    })
    expect(items.some((item) => item.id === 'cmd-new')).toBe(true)
    expect(items.some((item) => item.id === 'cmd-course-hcim605')).toBe(true)
    expect(items.some((item) => item.id === 'cmd-rec-week9')).toBe(true)
    expect(items.some((item) => item.id === 'cmd-rec-trashed1')).toBe(false)
  })

  it('prepends full transcript search when query is non empty and filters matches', () => {
    const navigate = vi.fn()
    const items = buildCommandItems({
      courses: sampleCourses,
      recordings: sampleRecordings,
      query: 'thematic',
      navigate,
    })
    expect(items[0].id).toBe('cmd-search-all')
    items[0].run()
    expect(navigate).toHaveBeenCalledWith('#/search?q=thematic')
    expect(items.some((item) => item.id === 'cmd-rec-week9')).toBe(true)
    expect(items.some((item) => item.id === 'cmd-course-inst630')).toBe(false)
  })
})

describe('renderCommandPalette', () => {
  it('navigates options with arrow keys and runs the active item on Enter', () => {
    const navigate = vi.fn()
    const onClose = vi.fn()
    const dialog = renderCommandPalette({
      courses: sampleCourses,
      recordings: sampleRecordings,
      navigate,
      onClose,
    })
    document.body.append(dialog)

    const input = dialog.querySelector('.palette-input')
    input.value = 'inst 630'
    input.dispatchEvent(new Event('input'))

    // first item is Search transcripts, second item is INST 630 course
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith('#/course/inst630')
  })

  it('closes on Escape key', () => {
    const onClose = vi.fn()
    const dialog = renderCommandPalette({
      courses: sampleCourses,
      recordings: sampleRecordings,
      navigate: vi.fn(),
      onClose,
    })
    document.body.append(dialog)

    const input = dialog.querySelector('.palette-input')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
