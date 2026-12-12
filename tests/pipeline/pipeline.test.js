import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useFreshDatabase } from '../data/fresh-database.js'
import { saveCourse } from '../../src/data/courses.js'
import { getAudio, saveAudio } from '../../src/data/audio.js'
import { listMomentsForRecording, saveMoment } from '../../src/data/moments.js'
import { getNote, saveNote } from '../../src/data/notes.js'
import { getPassages, replacePassages } from '../../src/data/passages.js'
import {
  deleteRecordingForever,
  getRecording,
  listRecordings,
  saveRecording,
  updateRecordingStatus,
} from '../../src/data/recordings.js'
import { listSegmentsForRecording, saveSegments } from '../../src/data/segments.js'
import { getSummary, saveSummary } from '../../src/data/summaries.js'
import { createTranscriptionJobs } from '../../src/transcription/jobs.js'

const store = {
  getRecording,
  getAudio,
  saveAudioPeaks: vi.fn(async () => {}),
  listRecordings,
  updateRecordingStatus,
  saveSegments,
  listSegmentsForRecording,
  getNote,
  listMomentsForRecording,
  getSummary,
  saveSummary,
  replacePassages,
  deleteRecordingForever,
}

/**
 * build fake worker clients and a runner wired to the real fake-indexeddb store.
 * @param {object} [overrides] client or option overrides
 * @returns {object} runner and client spies
 */
function setupRunner(overrides = {}) {
  const order = []
  const client = {
    transcribe: vi.fn(async ({ onReady }) => {
      order.push('transcribe')
      onReady?.()
      return [
        { index: 0, startSeconds: 0, endSeconds: 5, text: 'Open coding starts with reading.' },
      ]
    }),
    cancel: vi.fn(),
    close: vi.fn(() => order.push('close:whisper')),
    ...overrides.client,
  }
  const summaryClient = {
    summarize: vi.fn(async ({ onProgress }) => {
      order.push('summarize')
      onProgress?.({ completed: 1, total: 1 })
      return {
        text: 'This lecture introduces open coding.',
        keyPoints: ['Open coding starts with reading.'],
        wordCount: 5,
        model: 'Xenova/distilbart-cnn-6-6',
      }
    }),
    cancel: vi.fn(),
    close: vi.fn(() => order.push('close:summary')),
    ...overrides.summaryClient,
  }
  const embeddingClient = {
    embed: vi.fn(async ({ texts, onProgress }) => {
      order.push('embed')
      onProgress?.({ completed: texts.length, total: texts.length })
      return texts.map(() => new Float32Array([0.6, 0.8, 0]))
    }),
    cancel: vi.fn(),
    close: vi.fn(() => order.push('close:embed')),
    ...overrides.embeddingClient,
  }
  const runner = createTranscriptionJobs({
    client,
    summaryClient,
    embeddingClient,
    decode: vi.fn(async () => ({ samples: new Float32Array([0.1, 0.2]), durationSeconds: 5 })),
    store,
    rebuildDelayMs: overrides.rebuildDelayMs ?? 50,
    reportError: vi.fn(),
  })
  return { runner, client, summaryClient, embeddingClient, order }
}

beforeEach(async () => {
  await useFreshDatabase()
  await saveCourse({
    id: 'hcim605',
    code: 'HCIM 605',
    name: 'Qualitative Methods',
    color: 'indigo',
  })
})

describe('full transcription, summary, and indexing pipeline', () => {
  it('closes whisper before distilbart, saves summary and passages, and marks summarized', async () => {
    await saveRecording({ id: 'r1', title: 'Lecture 1', courseId: 'hcim605', status: 'queued' })
    await saveAudio({
      recordingId: 'r1',
      blob: new File(['audio'], 'r1.wav', { type: 'audio/wav' }),
    })
    await saveNote({ recordingId: 'r1', body: 'Check rubric.' })
    await saveMoment({
      id: 'm1',
      recordingId: 'r1',
      atSeconds: 2,
      label: 'Exam hint',
      color: 'teal',
    })

    const { runner, order } = setupRunner()
    const phases = []
    runner.subscribe((state) => {
      if (state.recordingId === 'r1') phases.push(state.phase)
    })

    await runner.enqueueRecording('r1')
    await vi.waitFor(() => expect(runner.getJobState('r1')?.phase).toBe('done'))

    expect(order).toEqual([
      'transcribe',
      'close:whisper',
      'summarize',
      'close:summary',
      'embed',
      'close:embed',
    ])
    expect(phases).toContain('summarizing')
    expect(phases).toContain('indexing')
    expect((await getRecording('r1')).status).toBe('summarized')
    expect((await getSummary('r1')).text).toBe('This lecture introduces open coding.')
    const passages = await getPassages('r1')
    expect(passages.map((item) => item.kind).sort()).toEqual([
      'moment',
      'note',
      'summary',
      'transcript',
    ])
  })

  it('stores summaryError, keeps status transcribed, and still builds passages when summary fails', async () => {
    await saveRecording({ id: 'r1', title: 'Lecture 1', courseId: 'hcim605', status: 'queued' })
    await saveAudio({
      recordingId: 'r1',
      blob: new File(['audio'], 'r1.wav', { type: 'audio/wav' }),
    })

    const { runner } = setupRunner({
      summaryClient: {
        summarize: vi.fn(async () => {
          throw new Error('model download failed')
        }),
      },
    })

    await runner.enqueueRecording('r1')
    await vi.waitFor(() => expect(runner.getJobState('r1')?.phase).toBe('done'))

    const recording = await getRecording('r1')
    expect(recording.status).toBe('transcribed')
    expect(recording.summaryError).toBe('model download failed')
    expect(await getSummary('r1')).toBeUndefined()
    // transcript passage still indexed
    expect((await getPassages('r1')).map((item) => item.kind)).toEqual(['transcript'])
  })

  it('runs queued transcriptions ahead of backfilled transcribed recordings on resume', async () => {
    await saveRecording({
      id: 'older-transcribed',
      title: 'Older transcribed',
      courseId: 'hcim605',
      status: 'transcribed',
      createdAt: new Date(2026, 9, 1),
    })
    await saveSegments('older-transcribed', [
      { index: 0, startSeconds: 0, endSeconds: 5, text: 'Already transcribed.' },
    ])

    await saveRecording({
      id: 'newer-queued',
      title: 'Newer queued',
      courseId: 'hcim605',
      status: 'queued',
      createdAt: new Date(2026, 9, 2),
    })
    await saveAudio({
      recordingId: 'newer-queued',
      blob: new File(['audio'], 'newer.wav', { type: 'audio/wav' }),
    })

    const started = []
    const { runner } = setupRunner({
      client: {
        transcribe: vi.fn(async () => {
          started.push('transcribe:newer-queued')
          return [{ index: 0, startSeconds: 0, endSeconds: 5, text: 'Fresh speech.' }]
        }),
      },
      summaryClient: {
        summarize: vi.fn(async ({ segments }) => {
          started.push(`summarize:${segments[0].text}`)
          return {
            text: 'Summary text.',
            keyPoints: ['One point.'],
            wordCount: 2,
            model: 'Xenova/distilbart-cnn-6-6',
          }
        }),
      },
    })

    await runner.resumeQueuedRecordings()
    await vi.waitFor(async () => {
      expect((await getRecording('newer-queued')).status).toBe('summarized')
      expect((await getRecording('older-transcribed')).status).toBe('summarized')
    })

    // transcription finished before backfill ran
    expect(started).toEqual([
      'transcribe:newer-queued',
      'summarize:Fresh speech.',
      'summarize:Already transcribed.',
    ])
  })

  it('debounces passage rebuilds after edits and replaces only the edited kind', async () => {
    await saveRecording({ id: 'r1', title: 'Lecture 1', courseId: 'hcim605', status: 'summarized' })
    await replacePassages('r1', 'transcript', [
      {
        id: 't0',
        text: 'Existing transcript.',
        startSeconds: 0,
        vector: new Float32Array([1, 0, 0]),
      },
    ])
    await saveNote({ recordingId: 'r1', body: 'Updated note text.' })

    const { runner, embeddingClient } = setupRunner({ rebuildDelayMs: 25 })
    runner.schedulePassageRebuild('r1', 'note')
    runner.schedulePassageRebuild('r1', 'note')

    await vi.waitFor(async () => {
      const notes = (await getPassages('r1')).filter((item) => item.kind === 'note')
      expect(notes).toHaveLength(1)
      expect(notes[0].text).toBe('Updated note text.')
    })

    expect(embeddingClient.embed).toHaveBeenCalledTimes(1)
    expect((await getPassages('r1')).some((item) => item.id === 't0')).toBe(true)
  })
})
