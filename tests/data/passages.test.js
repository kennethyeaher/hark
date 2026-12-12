import { beforeEach, describe, expect, it } from 'vitest'
import { useFreshDatabase } from './fresh-database.js'
import { saveCourse } from '../../src/data/courses.js'
import { saveRecording } from '../../src/data/recordings.js'
import { dataEvents } from '../../src/data/events.js'
import {
  deletePassages,
  getAllPassages,
  getPassages,
  normalizePassage,
  replacePassages,
} from '../../src/data/passages.js'

const unitVector = new Float32Array([0.6, 0.8, 0])

beforeEach(async () => {
  await useFreshDatabase()
  await saveCourse({
    id: 'hcim605',
    code: 'HCIM 605',
    name: 'Qualitative Methods',
    color: 'indigo',
  })
  await saveRecording({ id: 'week9', title: 'Week 9 · Thematic analysis', courseId: 'hcim605' })
  await saveRecording({ id: 'week8', title: 'Week 8 · Interviews', courseId: 'hcim605' })
})

describe('passages store', () => {
  it('replaces one kind for a recording without touching other kinds or recordings', async () => {
    const events = []
    const listener = (event) => events.push(event.detail)
    dataEvents.addEventListener('change', listener)
    try {
      await replacePassages('week9', 'transcript', [
        { id: 't1', text: 'First transcript window.', startSeconds: 0, vector: unitVector },
      ])
      await replacePassages('week9', 'note', [
        { id: 'n1', text: 'Remember coding steps.', startSeconds: null, vector: unitVector },
      ])
      await replacePassages('week8', 'transcript', [
        { id: 'w8t1', text: 'Interview guide notes.', startSeconds: 12, vector: unitVector },
      ])

      // replace only transcript passages for week9
      await replacePassages('week9', 'transcript', [
        { id: 't2', text: 'Updated transcript window.', startSeconds: 30, vector: unitVector },
      ])

      const week9 = await getPassages('week9')
      expect(week9.map((item) => item.id).sort()).toEqual(['n1', 't2'])
      expect(week9.find((item) => item.id === 't2').vector).toBeInstanceOf(Float32Array)
      expect((await getAllPassages()).map((item) => item.id).sort()).toEqual(['n1', 't2', 'w8t1'])
      expect(events.map((detail) => detail.store)).toEqual([
        'passages',
        'passages',
        'passages',
        'passages',
      ])
    } finally {
      dataEvents.removeEventListener('change', listener)
    }
  })

  it('clears a kind when replaced with an empty array and deletes all passages for a recording', async () => {
    await replacePassages('week9', 'moment', [
      { id: 'm1', text: 'Exam hint', startSeconds: 120, vector: unitVector },
    ])
    await replacePassages('week9', 'summary', [
      { id: 's1', text: 'Lecture summary.', startSeconds: null, vector: unitVector },
    ])
    await replacePassages('week9', 'moment', [])
    expect((await getPassages('week9')).map((item) => item.id)).toEqual(['s1'])

    await deletePassages('week9')
    expect(await getPassages('week9')).toEqual([])
  })

  it('rejects a missing recording or mismatched recordingId or kind without writing', async () => {
    await expect(
      replacePassages('missing', 'note', [
        { text: 'Orphan', startSeconds: null, vector: unitVector },
      ])
    ).rejects.toThrow(/does not exist/)
    await expect(
      replacePassages('week9', 'note', [
        { recordingId: 'week8', text: 'Wrong recording', startSeconds: null, vector: unitVector },
      ])
    ).rejects.toThrow(/belongs to week8/)
    await expect(
      replacePassages('week9', 'note', [
        { kind: 'summary', text: 'Wrong kind', startSeconds: null, vector: unitVector },
      ])
    ).rejects.toThrow(/expected note/)
    expect(await getPassages('week9')).toEqual([])
  })

  it('validates passage fields, startSeconds by kind, and vector values', () => {
    expect(() => normalizePassage(null)).toThrow(TypeError)
    expect(() =>
      normalizePassage({
        recordingId: 'week9',
        kind: 'other',
        text: 'Hello',
        startSeconds: 0,
        vector: unitVector,
      })
    ).toThrow(TypeError)
    expect(() =>
      normalizePassage({
        recordingId: 'week9',
        kind: 'note',
        text: 'Hello',
        startSeconds: 5,
        vector: unitVector,
      })
    ).toThrow(TypeError)
    expect(() =>
      normalizePassage({
        recordingId: 'week9',
        kind: 'transcript',
        text: 'Hello',
        startSeconds: null,
        vector: unitVector,
      })
    ).toThrow(TypeError)
    expect(() =>
      normalizePassage({
        recordingId: 'week9',
        kind: 'transcript',
        text: 'Hello',
        startSeconds: -1,
        vector: unitVector,
      })
    ).toThrow(RangeError)
    expect(() =>
      normalizePassage({
        recordingId: 'week9',
        kind: 'summary',
        text: 'Hello',
        startSeconds: null,
        vector: [1, 0],
      })
    ).toThrow(TypeError)
    expect(() =>
      normalizePassage({
        recordingId: 'week9',
        kind: 'summary',
        text: 'Hello',
        startSeconds: null,
        vector: new Float32Array([]),
      })
    ).toThrow(RangeError)
    expect(() =>
      normalizePassage({
        recordingId: 'week9',
        kind: 'summary',
        text: 'Hello',
        startSeconds: null,
        vector: new Float32Array([Number.NaN]),
      })
    ).toThrow(RangeError)
  })
})
