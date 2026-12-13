import { beforeEach, describe, expect, it } from 'vitest'
import { useFreshDatabase } from './fresh-database.js'
import { saveCourse } from '../../src/data/courses.js'
import { saveRecording } from '../../src/data/recordings.js'
import { dataEvents } from '../../src/data/events.js'
import {
  deleteSummary,
  getSummary,
  listSummaries,
  normalizeSummary,
  saveSummary,
  setKeyPointChecked,
} from '../../src/data/summaries.js'

/**
 * build a valid summary record that a test can override.
 * @param {object} [overrides] fields to replace
 * @returns {object} the summary record
 */
function makeSummary(overrides = {}) {
  return {
    recordingId: 'week9',
    text: 'This lecture walks through thematic analysis from raw transcripts to final themes.',
    keyPoints: [
      { text: 'Start with open coding on the transcript.', isChecked: false },
      { text: 'Group related codes into candidate themes.', isChecked: true },
    ],
    model: 'Xenova/distilbart-cnn-6-6',
    wordCount: 12,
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
  await saveRecording({ id: 'week9', title: 'Week 9 · Thematic analysis', courseId: 'hcim605' })
})

describe('summaries store', () => {
  it('saves, reads, lists, and replaces a summary, announcing each write', async () => {
    const events = []
    const listener = (event) => events.push(event.detail)
    dataEvents.addEventListener('change', listener)
    try {
      const saved = await saveSummary(makeSummary())
      expect(saved.createdAt).toBeInstanceOf(Date)
      expect(await getSummary('week9')).toEqual(saved)
      expect(await listSummaries()).toEqual([saved])

      const replaced = await saveSummary(
        makeSummary({ text: 'Updated summary text.', wordCount: 3 })
      )
      expect((await getSummary('week9')).text).toBe('Updated summary text.')
      expect(replaced.wordCount).toBe(3)
      expect(events).toEqual([
        { store: 'summaries', id: 'week9' },
        { store: 'summaries', id: 'week9' },
      ])
    } finally {
      dataEvents.removeEventListener('change', listener)
    }
  })

  it('updates one key point checkbox without touching the others', async () => {
    await saveSummary(makeSummary())
    const updated = await setKeyPointChecked('week9', 0, true)
    expect(updated.keyPoints).toEqual([
      { text: 'Start with open coding on the transcript.', isChecked: true },
      { text: 'Group related codes into candidate themes.', isChecked: true },
    ])
    expect((await getSummary('week9')).keyPoints[0].isChecked).toBe(true)
  })

  it('deletes a summary and ignores deleting a missing one', async () => {
    await saveSummary(makeSummary())
    await deleteSummary('week9')
    expect(await getSummary('week9')).toBeUndefined()
    await expect(deleteSummary('missing')).resolves.toBeUndefined()
  })

  it('rejects a summary whose recording does not exist', async () => {
    await expect(saveSummary(makeSummary({ recordingId: 'missing' }))).rejects.toThrow(
      /does not exist/
    )
  })

  it('validates summary fields and key point updates', async () => {
    expect(() => normalizeSummary(null)).toThrow(TypeError)
    expect(() => normalizeSummary(makeSummary({ text: '   ' }))).toThrow(TypeError)
    expect(() => normalizeSummary(makeSummary({ keyPoints: 'none' }))).toThrow(TypeError)
    expect(() => normalizeSummary(makeSummary({ keyPoints: [{ text: '' }] }))).toThrow(TypeError)
    expect(() =>
      normalizeSummary(makeSummary({ keyPoints: [{ text: 'Ok', isChecked: 'yes' }] }))
    ).toThrow(TypeError)
    expect(() => normalizeSummary(makeSummary({ model: '' }))).toThrow(TypeError)
    expect(() => normalizeSummary(makeSummary({ wordCount: -1 }))).toThrow(RangeError)
    expect(() => normalizeSummary(makeSummary({ wordCount: 1.5 }))).toThrow(RangeError)
    expect(() => normalizeSummary(makeSummary({ createdAt: 'today' }))).toThrow(TypeError)

    await expect(setKeyPointChecked('week9', 0, true)).rejects.toThrow(/no summary/)
    await saveSummary(makeSummary())
    await expect(setKeyPointChecked('week9', -1, true)).rejects.toThrow(RangeError)
    await expect(setKeyPointChecked('week9', 5, true)).rejects.toThrow(RangeError)
    await expect(setKeyPointChecked('week9', 0, 'yes')).rejects.toThrow(TypeError)
  })
})
