// runs uploaded recordings through whisper, distilbart, and minilm one job at a time,
// keeping at most one model worker alive and reporting live progress to the ui

import { createTranscriptionClient } from './client.js'
import { AudioDecodeError, decodeAudioFile } from './decode.js'
import { estimateRemainingSeconds, estimateSeconds } from './estimate.js'
import { buildPeaks } from '../audio/peaks.js'
import { getAudio, saveAudioPeaks } from '../data/audio.js'
import { listMomentsForRecording } from '../data/moments.js'
import { getNote } from '../data/notes.js'
import { replacePassages } from '../data/passages.js'
import {
  deleteRecordingForever,
  getRecording,
  listRecordings,
  updateRecordingStatus,
} from '../data/recordings.js'
import { listSegmentsForRecording, saveSegments } from '../data/segments.js'
import { getSummary, saveSummary } from '../data/summaries.js'
import { assertText } from '../data/validate.js'
import { createSummaryClient } from '../summary/client.js'
import { createEmbeddingClient } from '../search/client.js'
import { indexAllPassages, rebuildPassagesForKind } from '../pipeline/post-process.js'

/** how many waveform bars are saved for each recording */
export const peakBarCount = 120

/** default debounce delay before rebuilding search passages after an edit */
export const defaultRebuildDelayMs = 5000

/** the message saved on a recording whose file the browser cannot decode */
export const unreadableAudioMessage = 'This file could not be read as audio'

/** the message saved on a queued recording whose audio is gone */
export const missingAudioMessage = 'The audio for this recording is missing'

// the store functions a transcription runner always needs
const storeFunctionNames = [
  'getRecording',
  'getAudio',
  'saveAudioPeaks',
  'listRecordings',
  'updateRecordingStatus',
  'saveSegments',
  'deleteRecordingForever',
]

// extra store functions needed when summary and search indexing are enabled
const postProcessStoreNames = [
  'listSegmentsForRecording',
  'getNote',
  'listMomentsForRecording',
  'getSummary',
  'saveSummary',
  'replacePassages',
]

/**
 * build the starting live state of a recording that is waiting to run.
 * @param {{ id: string, durationSeconds: number, model: string }} recording the stored recording
 * @returns {object} the live state
 */
function createJobState(recording) {
  return {
    recordingId: recording.id,
    phase: 'waiting',
    recordingsAhead: 0,
    downloadFraction: 0,
    downloadedBytes: 0,
    isModelCached: true,
    processedSeconds: 0,
    fraction: 0,
    remainingSeconds: estimateSeconds({
      durationSeconds: recording.durationSeconds,
      modelKey: recording.model,
    }),
    latestSegments: [],
    segmentCount: 0,
    errorMessage: null,
    summaryDownloadFraction: 0,
    summaryCompleted: 0,
    summaryTotal: 0,
    summaryError: null,
    indexDownloadFraction: 0,
    indexCompleted: 0,
    indexTotal: 0,
  }
}

/**
 * create a runner that processes recordings one at a time across transcription, summary,
 * search indexing, and low priority passage rebuilds.
 * @param {{ client: { transcribe: Function, cancel: Function, close?: Function },
 *   summaryClient?: { summarize: Function, cancel: Function, close?: Function } | null,
 *   embeddingClient?: { embed: Function, cancel: Function, close?: Function } | null,
 *   decode: (blob: Blob) => Promise<{ samples: Float32Array, durationSeconds: number }>,
 *   store: object, now?: () => number, rebuildDelayMs?: number,
 *   reportError?: (error: unknown) => void }} options worker clients, decoder, data store,
 *   clock, rebuild debounce delay, and error reporter
 * @returns {{ enqueueRecording: Function, enqueueSummary: Function, cancelRecording: Function,
 *   resumeQueuedRecordings: Function, backfillTranscribedRecordings: Function,
 *   schedulePassageRebuild: Function, subscribe: Function, getJobState: Function }} the runner
 * @throws {TypeError} when a required client, decode, store function, or clock is missing
 */
export function createTranscriptionJobs({
  client,
  summaryClient = null,
  embeddingClient = null,
  decode,
  store,
  now = () => performance.now(),
  rebuildDelayMs = defaultRebuildDelayMs,
  reportError = (error) => console.error('Hark could not finish a pipeline job', error),
}) {
  if (typeof client?.transcribe !== 'function' || typeof client?.cancel !== 'function') {
    throw new TypeError('createTranscriptionJobs needs a client with transcribe and cancel')
  }
  if (typeof decode !== 'function') {
    throw new TypeError('createTranscriptionJobs needs a decode function')
  }
  for (const name of storeFunctionNames) {
    if (typeof store?.[name] !== 'function') {
      throw new TypeError(`createTranscriptionJobs needs store.${name} to be a function`)
    }
  }
  const hasPostProcess = Boolean(summaryClient && embeddingClient)
  if (hasPostProcess) {
    for (const name of postProcessStoreNames) {
      if (typeof store?.[name] !== 'function') {
        throw new TypeError(`createTranscriptionJobs needs store.${name} for post processing`)
      }
    }
  }
  if (typeof now !== 'function' || typeof reportError !== 'function') {
    throw new TypeError('createTranscriptionJobs needs now and reportError to be functions')
  }

  const listeners = new Set()
  const stateById = new Map()
  // priority queues: transcriptions first, then summaries and backfill, then edit rebuilds
  const queue = []
  const postProcessQueue = []
  const rebuildQueue = []
  const rebuildTimers = new Map()
  // the job that is running, if any: { id, kind, passageKind?, isCancelled, writeError }
  let running = null

  /**
   * send a copy of one recording's live state to every listener.
   * @param {string} id recording id
   * @returns {void}
   */
  function announceState(id) {
    const state = stateById.get(id)
    if (!state) return
    for (const listener of [...listeners]) listener({ ...state })
  }

  /**
   * change fields on one recording's live state and announce it.
   * @param {string} id recording id
   * @param {object} changes fields to change
   * @returns {void}
   */
  function updateState(id, changes) {
    const state = stateById.get(id)
    if (!state) return
    Object.assign(state, changes)
    announceState(id)
  }

  /**
   * tell every waiting recording how many recordings are ahead of it.
   * @returns {void}
   */
  function announceQueue() {
    const runningOffset = running ? 1 : 0
    queue.forEach((item, index) => {
      updateState(item.id, { phase: 'waiting', recordingsAhead: index + runningOffset })
    })
    postProcessQueue.forEach((item, index) => {
      updateState(item.id, {
        phase: 'waiting',
        recordingsAhead: queue.length + index + runningOffset,
      })
    })
  }

  /**
   * check whether a recording is already running or queued for transcription or post processing.
   * @param {string} id recording id
   * @returns {boolean} true when it is already in line
   */
  function isInLine(id) {
    return (
      (running?.id === id && running?.kind !== 'rebuild') ||
      queue.some((item) => item.id === id) ||
      postProcessQueue.some((item) => item.id === id)
    )
  }

  /**
   * mark a transcription job failed in the store and in the live state.
   * @param {{ id: string }} job the job
   * @param {string} message the plain message to show
   * @returns {Promise<void>} resolves once the failed status is stored
   */
  async function failJob(job, message) {
    await store.updateRecordingStatus(job.id, { status: 'failed', errorMessage: message })
    updateState(job.id, { phase: 'failed', errorMessage: message, remainingSeconds: 0 })
  }

  /**
   * run summary generation and search indexing for one transcribed recording.
   * a failure never marks the recording failed; it saves summaryError and still builds the index.
   * @param {{ id: string, isCancelled: boolean }} job the active job
   * @param {object[] | null} [knownSegments] segments when already in memory from transcription
   * @returns {Promise<void>} resolves when summary and indexing finish or are cancelled
   */
  async function runPostProcess(job, knownSegments = null) {
    const { id } = job
    const segments = knownSegments ?? (await store.listSegmentsForRecording(id))
    if (job.isCancelled) return

    let summaryFailed = false
    let hasSummary = false

    // step 3: write the summary and key points with DistilBART, then close its worker
    updateState(id, {
      phase: 'summarizing',
      summaryDownloadFraction: 0,
      summaryCompleted: 0,
      summaryTotal: 0,
      summaryError: null,
      remainingSeconds: 0,
    })
    try {
      const result = await summaryClient.summarize({
        segments,
        onDownload: ({ fraction }) => {
          updateState(id, { summaryDownloadFraction: fraction })
        },
        onReady: () => {
          updateState(id, { summaryDownloadFraction: 1 })
        },
        onProgress: ({ completed, total }) => {
          updateState(id, { summaryCompleted: completed, summaryTotal: total })
        },
      })
      if (job.isCancelled) return
      if (result.text !== '') {
        await store.saveSummary({
          recordingId: id,
          text: result.text,
          keyPoints: result.keyPoints.map((text) => ({ text, isChecked: false })),
          model: result.model,
          wordCount: result.wordCount,
        })
        hasSummary = true
      }
    } catch (error) {
      if (job.isCancelled) return
      summaryFailed = true
      const summaryErrorMessage = error instanceof Error ? error.message : String(error)
      await store.updateRecordingStatus(id, { summaryError: summaryErrorMessage })
      updateState(id, { summaryError: summaryErrorMessage })
    } finally {
      summaryClient.close?.()
    }
    if (job.isCancelled) return

    // step 4: build and embed search passages for all four kinds with MiniLM, then close its worker
    let indexFailed = false
    updateState(id, {
      phase: 'indexing',
      indexDownloadFraction: 0,
      indexCompleted: 0,
      indexTotal: 0,
    })
    try {
      await indexAllPassages({
        recordingId: id,
        store,
        embeddingClient,
        isCancelled: () => job.isCancelled,
        onDownload: ({ fraction }) => {
          updateState(id, { indexDownloadFraction: fraction })
        },
        onReady: () => {
          updateState(id, { indexDownloadFraction: 1 })
        },
        onProgress: ({ completed, total }) => {
          updateState(id, { indexCompleted: completed, indexTotal: total })
        },
      })
    } catch (error) {
      if (job.isCancelled) return
      indexFailed = true
      const message = error instanceof Error ? error.message : String(error)
      if (!summaryFailed) {
        await store.updateRecordingStatus(id, { summaryError: message })
        updateState(id, { summaryError: message })
      }
    } finally {
      embeddingClient.close?.()
    }
    if (job.isCancelled) return

    if (!summaryFailed && !indexFailed && hasSummary) {
      await store.updateRecordingStatus(id, { status: 'summarized', summaryError: null })
    }
    updateState(id, { phase: 'done', remainingSeconds: 0 })
  }

  /**
   * run one recording from stored audio to a saved transcript, then post process when enabled.
   * every await is followed by a cancel check, because cancelRecording deletes the recording.
   * @param {{ id: string, isCancelled: boolean, writeError: Error | null }} job the job
   * @returns {Promise<void>} resolves when the job is done, failed, or cancelled
   */
  async function runTranscribeJob(job) {
    const { id } = job
    const recording = await store.getRecording(id)
    if (job.isCancelled || !recording) return
    if (!stateById.has(id)) stateById.set(id, createJobState(recording))
    updateState(id, { phase: 'downloading', recordingsAhead: 0 })

    let segments
    try {
      const audio = await store.getAudio(id)
      if (job.isCancelled) return
      if (!audio) {
        await failJob(job, missingAudioMessage)
        return
      }
      const { samples, durationSeconds } = await decode(audio.blob)
      if (job.isCancelled) return
      // the waveform is a nicety, so a failure here goes to reportError and transcription goes on
      try {
        await store.saveAudioPeaks(id, buildPeaks(samples, peakBarCount))
      } catch (error) {
        reportError(error)
      }
      if (job.isCancelled) return
      await store.updateRecordingStatus(id, {
        status: 'transcribing',
        progress: 0,
        errorMessage: null,
      })
      if (job.isCancelled) return

      // the estimate timer starts at ready, so model download time does not count
      let readyAt = null
      // chunk writes run one after another, so a slow write never lands after a newer one
      let writes = Promise.resolve()
      segments = await client.transcribe({
        samples,
        durationSeconds,
        modelKey: recording.model,
        onDownload: ({ fraction, loadedBytes }) => {
          updateState(id, {
            isModelCached: false,
            downloadFraction: fraction,
            downloadedBytes: loadedBytes,
          })
        },
        onReady: () => {
          readyAt = now()
          updateState(id, { phase: 'transcribing', downloadFraction: 1 })
        },
        onChunk: ({ processedSeconds, fraction, segments: segmentsSoFar }) => {
          const elapsedSeconds = readyAt === null ? 0 : Math.max(0, (now() - readyAt) / 1000)
          updateState(id, {
            phase: 'transcribing',
            processedSeconds,
            fraction,
            remainingSeconds: estimateRemainingSeconds({
              durationSeconds,
              processedSeconds,
              elapsedSeconds,
              modelKey: recording.model,
            }),
            latestSegments: segmentsSoFar.slice(-2),
            segmentCount: segmentsSoFar.length,
          })
          writes = writes
            .then(() => {
              if (job.isCancelled || job.writeError) return undefined
              return store.saveSegments(id, segmentsSoFar, { progress: fraction })
            })
            .catch((error) => {
              // a transcript that cannot be saved is not worth finishing, so stop the worker
              // and let the job fail with this error
              job.writeError = error
              client.cancel()
            })
        },
      })
      await writes
      if (job.writeError) throw job.writeError
      if (job.isCancelled) return

      await store.saveSegments(id, segments, {
        status: 'transcribed',
        progress: 1,
        errorMessage: null,
      })
      updateState(id, {
        fraction: 1,
        processedSeconds: durationSeconds,
        latestSegments: segments.slice(-2),
        segmentCount: segments.length,
      })
    } catch (error) {
      if (job.isCancelled) return
      const cause = job.writeError ?? error
      const message =
        cause instanceof AudioDecodeError ? unreadableAudioMessage : String(cause?.message ?? cause)
      await failJob(job, message)
      return
    }

    if (!hasPostProcess) {
      updateState(id, { phase: 'done', remainingSeconds: 0 })
      return
    }
    // terminate Whisper before DistilBART loads so only one model worker holds memory
    client.close?.()
    await runPostProcess(job, segments)
  }

  /**
   * run a standalone summary and index job for a recording that is already transcribed.
   * @param {{ id: string, isCancelled: boolean }} job the job
   * @returns {Promise<void>} resolves when finished
   */
  async function runPostProcessJob(job) {
    const recording = await store.getRecording(job.id)
    if (job.isCancelled || !recording) return
    if (!stateById.has(job.id)) stateById.set(job.id, createJobState(recording))
    // ensure Whisper is closed before loading DistilBART
    client.close?.()
    await runPostProcess(job, null)
  }

  /**
   * rebuild passages for one kind of a recording after a user edit.
   * @param {{ id: string, passageKind: string, isCancelled: boolean }} job the rebuild job
   * @returns {Promise<void>} resolves when finished
   */
  async function runRebuildJob(job) {
    if (!hasPostProcess || job.isCancelled) return
    const recording = await store.getRecording(job.id)
    if (job.isCancelled || !recording || recording.deletedAt) return
    try {
      await rebuildPassagesForKind({
        recordingId: job.id,
        kind: job.passageKind,
        store,
        embeddingClient,
      })
    } catch (error) {
      if (!job.isCancelled) reportError(error)
    } finally {
      embeddingClient.close?.()
    }
  }

  /**
   * start the next waiting job in priority order when nothing is running.
   * @returns {void}
   */
  function startNextJob() {
    if (running) return
    let job = null
    if (queue.length > 0) {
      const { id } = queue.shift()
      job = { id, kind: 'transcribe', isCancelled: false, writeError: null }
    } else if (postProcessQueue.length > 0) {
      const { id } = postProcessQueue.shift()
      job = { id, kind: 'postprocess', isCancelled: false, writeError: null }
    } else if (rebuildQueue.length > 0) {
      const { id, passageKind } = rebuildQueue.shift()
      job = { id, kind: 'rebuild', passageKind, isCancelled: false, writeError: null }
    }
    if (!job) return

    running = job
    announceQueue()
    let work
    if (job.kind === 'transcribe') work = runTranscribeJob(job)
    else if (job.kind === 'postprocess') work = runPostProcessJob(job)
    else work = runRebuildJob(job)

    work.catch(reportError).finally(() => {
      if (running === job) running = null
      startNextJob()
    })
  }

  /**
   * put a recording in line to be transcribed. a recording already in line is left as it is.
   * @param {string} id recording id
   * @returns {Promise<void>} resolves once the recording is in line
   * @throws {TypeError} when id is not a non empty string
   * @throws {Error} when there is no recording with that id
   */
  async function enqueueRecording(id) {
    assertText(id, 'recording id')
    if (isInLine(id)) return
    const recording = await store.getRecording(id)
    if (!recording) throw new Error(`no recording with id ${id}`)
    // another call may have queued it while the read was running
    if (isInLine(id)) return

    const item = { id, createdAt: recording.createdAt }
    const laterIndex = queue.findIndex((other) => other.createdAt > item.createdAt)
    if (laterIndex === -1) queue.push(item)
    else queue.splice(laterIndex, 0, item)
    stateById.set(id, createJobState(recording))
    announceQueue()
    startNextJob()
  }

  /**
   * put a transcribed recording in line to generate or refresh its summary and search index.
   * @param {string} id recording id
   * @returns {Promise<void>} resolves once the recording is queued
   * @throws {TypeError} when id is not a non empty string
   * @throws {Error} when there is no recording with that id
   */
  async function enqueueSummary(id) {
    assertText(id, 'recording id')
    if (!hasPostProcess || isInLine(id)) return
    const recording = await store.getRecording(id)
    if (!recording) throw new Error(`no recording with id ${id}`)
    if (isInLine(id)) return

    postProcessQueue.push({ id, createdAt: recording.createdAt })
    stateById.set(id, createJobState(recording))
    announceQueue()
    startNextJob()
  }

  /**
   * schedule a low priority passage rebuild for one kind after an edit, debounced so rapid
   * edits fold into a single embed pass.
   * @param {string} recordingId recording id
   * @param {'transcript' | 'note' | 'moment' | 'summary'} kind passage kind to rebuild
   * @param {number} [delayMs] debounce wait in milliseconds
   * @returns {void}
   */
  function schedulePassageRebuild(recordingId, kind, delayMs = rebuildDelayMs) {
    if (!hasPostProcess) return
    assertText(recordingId, 'recordingId')
    const key = `${recordingId}:${kind}`
    const previous = rebuildTimers.get(key)
    if (previous) clearTimeout(previous)
    const timer = setTimeout(() => {
      rebuildTimers.delete(key)
      const alreadyQueued = rebuildQueue.some(
        (item) => item.id === recordingId && item.passageKind === kind
      )
      if (!alreadyQueued) {
        rebuildQueue.push({ id: recordingId, passageKind: kind })
      }
      startNextJob()
    }, delayMs)
    rebuildTimers.set(key, timer)
  }

  /**
   * stop a recording, running or waiting, and delete it with its audio, segments, summary,
   * and search passages.
   * @param {string} id recording id
   * @returns {Promise<void>} resolves once the recording is deleted
   * @throws {TypeError} when id is not a non empty string
   */
  async function cancelRecording(id) {
    assertText(id, 'recording id')
    const queueIndex = queue.findIndex((item) => item.id === id)
    if (queueIndex !== -1) queue.splice(queueIndex, 1)
    const postIndex = postProcessQueue.findIndex((item) => item.id === id)
    if (postIndex !== -1) postProcessQueue.splice(postIndex, 1)
    for (let index = rebuildQueue.length - 1; index >= 0; index -= 1) {
      if (rebuildQueue[index].id === id) rebuildQueue.splice(index, 1)
    }
    for (const [key, timer] of rebuildTimers.entries()) {
      if (key.startsWith(`${id}:`)) {
        clearTimeout(timer)
        rebuildTimers.delete(key)
      }
    }
    if (running?.id === id) {
      running.isCancelled = true
      client.cancel()
      summaryClient?.cancel()
      embeddingClient?.cancel()
    }
    stateById.delete(id)
    announceQueue()
    await store.deleteRecordingForever(id)
  }

  /**
   * queue every active recording at status transcribed for summary and search indexing,
   * oldest first, behind any transcription jobs.
   * @returns {Promise<void>} resolves once eligible recordings are queued
   */
  async function backfillTranscribedRecordings() {
    if (!hasPostProcess) return
    const recordings = await store.listRecordings()
    const pending = recordings
      .filter((recording) => recording.status === 'transcribed' && !recording.deletedAt)
      .sort((first, second) => first.createdAt - second.createdAt)
    for (const recording of pending) {
      if (isInLine(recording.id)) continue
      const segments = await store.listSegmentsForRecording(recording.id)
      // skip recordings with no transcript text, such as seeded placeholders without segments
      if (segments.length === 0) continue
      await enqueueSummary(recording.id)
    }
  }

  /**
   * pick up work left by a closed tab: recordings still marked transcribing go back to queued,
   * every queued recording with audio runs again from the start, and transcribed recordings
   * queue behind them for summary and search indexing.
   * @returns {Promise<void>} resolves once every recording is back in line or failed
   */
  async function resumeQueuedRecordings() {
    const recordings = await store.listRecordings()
    const unfinished = recordings
      .filter((recording) => recording.status === 'queued' || recording.status === 'transcribing')
      .sort((first, second) => first.createdAt - second.createdAt)
    for (const recording of unfinished) {
      if (isInLine(recording.id)) continue
      if (recording.status === 'transcribing') {
        await store.updateRecordingStatus(recording.id, { status: 'queued', progress: 0 })
      }
      const audio = await store.getAudio(recording.id)
      if (audio) {
        await enqueueRecording(recording.id)
      } else {
        await store.updateRecordingStatus(recording.id, {
          status: 'failed',
          errorMessage: missingAudioMessage,
        })
      }
    }
    await backfillTranscribedRecordings()
  }

  /**
   * listen for live state changes of any recording.
   * @param {(state: object) => void} listener called with a copy of one recording's state
   * @returns {() => void} a function that stops listening
   * @throws {TypeError} when listener is not a function
   */
  function subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('listener must be a function')
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  /**
   * read the live state of one recording, for a page that opens part way through a job.
   * @param {string} id recording id
   * @returns {object | null} a copy of the state, or null when this tab has not run it
   */
  function getJobState(id) {
    const state = stateById.get(id)
    return state ? { ...state } : null
  }

  return {
    enqueueRecording,
    enqueueSummary,
    cancelRecording,
    resumeQueuedRecordings,
    backfillTranscribedRecordings,
    schedulePassageRebuild,
    subscribe,
    getJobState,
  }
}

// the one runner the app uses, with the real worker clients, decoder, and store
const appJobs = createTranscriptionJobs({
  client: createTranscriptionClient(),
  summaryClient: createSummaryClient(),
  embeddingClient: createEmbeddingClient(),
  decode: decodeAudioFile,
  store: {
    getRecording,
    getAudio,
    saveAudioPeaks,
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
  },
})

export const {
  enqueueRecording,
  enqueueSummary,
  cancelRecording,
  resumeQueuedRecordings,
  backfillTranscribedRecordings,
  schedulePassageRebuild,
  subscribe,
  getJobState,
} = appJobs
