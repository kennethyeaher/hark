import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useFreshDatabase } from './fresh-database.js'
import { deleteCourse, getCourse, listCourses, saveCourse } from '../../src/data/courses.js'
import { getRecording, listRecordings, saveRecording } from '../../src/data/recordings.js'
import { getNote, saveNote } from '../../src/data/notes.js'
import { listMomentsForRecording, saveMoment } from '../../src/data/moments.js'
import { dataEvents } from '../../src/data/events.js'

/**
 * build a valid recording with fields that a test can override.
 * @param {object} [overrides] fields to replace
 * @returns {object} the recording
 */
function makeRecording(overrides = {}) {
  return {
    id: 'week9',
    title: 'Week 9 · Thematic analysis',
    courseId: 'hcim605',
    durationSeconds: 74 * 60,
    recordedAt: new Date(2026, 9, 28, 11),
    status: 'summarized',
    progress: 1,
    model: 'balanced',
    ...overrides,
  }
}

beforeEach(async () => {
  await useFreshDatabase()
  await saveCourse({
    id: 'hcim605',
    code: 'HCIM 605',
    name: 'Qualitative Methods',
    color: 'indigo',
  })
  await saveCourse({ id: 'inst630', code: 'INST 630', name: 'Interfaces', color: 'teal' })
})

describe('deleteCourse', () => {
  it('removes an empty course and leaves the others', async () => {
    expect(await deleteCourse('hcim605')).toEqual({ recordingCount: 0 })
    expect(await getCourse('hcim605')).toBeUndefined()
    expect((await listCourses()).map((course) => course.id)).toEqual(['inst630'])
  })

  it('removes the course recordings with their notes and moments, in Trash or not', async () => {
    await saveRecording(makeRecording({ id: 'week9' }))
    await saveRecording(makeRecording({ id: 'week8', deletedAt: new Date(2026, 9, 29) }))
    await saveRecording(makeRecording({ id: 'other', courseId: 'inst630' }))
    await saveNote({ recordingId: 'week9', body: 'gone soon' })
    await saveNote({ recordingId: 'other', body: 'stays' })
    await saveMoment({ id: 'a', recordingId: 'week9', atSeconds: 10, label: 'A', color: 'teal' })
    await saveMoment({ id: 'b', recordingId: 'other', atSeconds: 20, label: 'B', color: 'teal' })

    expect(await deleteCourse('hcim605')).toEqual({ recordingCount: 2 })

    expect(await getRecording('week9')).toBeUndefined()
    expect(await getRecording('week8')).toBeUndefined()
    expect(await getNote('week9')).toBeUndefined()
    expect(await listMomentsForRecording('week9')).toEqual([])
    expect((await listRecordings({ includeDeleted: true })).map((stored) => stored.id)).toEqual([
      'other',
    ])
    expect((await getNote('other')).body).toBe('stays')
    expect((await listMomentsForRecording('other')).map((stored) => stored.id)).toEqual(['b'])
  })

  it('refuses while a recording in the course is waiting for or in transcription', async () => {
    await saveRecording(makeRecording({ id: 'week9' }))
    await saveRecording(makeRecording({ id: 'live', title: 'Lecture 18', status: 'transcribing' }))
    await expect(deleteCourse('hcim605')).rejects.toThrow(
      '"Lecture 18" is still being transcribed. Wait for it to finish or cancel it first.'
    )
    expect(await getCourse('hcim605')).toBeDefined()
    expect(await getRecording('week9')).toBeDefined()
  })

  it('does not let an unfinished recording in Trash block the delete', async () => {
    await saveRecording(
      makeRecording({ id: 'old', status: 'queued', progress: 0, deletedAt: new Date(2026, 9, 29) })
    )
    expect(await deleteCourse('hcim605')).toEqual({ recordingCount: 1 })
  })

  it('announces the change so open pages redraw', async () => {
    const listener = vi.fn()
    dataEvents.addEventListener('change', listener)
    await deleteCourse('hcim605')
    dataEvents.removeEventListener('change', listener)
    expect(listener).toHaveBeenCalled()
  })

  it('rejects an unknown or bad id', async () => {
    await expect(deleteCourse('nope')).rejects.toThrow('no course with id nope')
    await expect(deleteCourse('')).rejects.toThrow(TypeError)
  })
})
