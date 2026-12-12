// build text passages from transcripts, notes, moments, and summaries for semantic indexing

import { countWords } from '../summary/chunks.js'

/** soft word budget for one transcript passage */
export const defaultPassageWords = 60

/**
 * group consecutive transcript segments into passages of about maxWords words, keeping the
 * first segment's start time on each passage.
 * @param {string} recordingId recording id
 * @param {Array<{ text: string, startSeconds: number }>} segments segments in order
 * @param {number} [maxWords] soft word ceiling per passage
 * @returns {Array<{ id: string, recordingId: string, kind: 'transcript', text: string,
 *   startSeconds: number }>} passages ready to embed
 * @throws {TypeError} when recordingId is blank or segments is not an array
 * @throws {RangeError} when maxWords is not a positive integer
 */
export function buildTranscriptPassages(recordingId, segments, maxWords = defaultPassageWords) {
  if (typeof recordingId !== 'string' || recordingId.trim() === '') {
    throw new TypeError(`recordingId must be a non empty string, got ${String(recordingId)}`)
  }
  if (!Array.isArray(segments)) {
    throw new TypeError(`segments must be an array, got ${String(segments)}`)
  }
  if (!Number.isInteger(maxWords) || maxWords < 1) {
    throw new RangeError(`maxWords must be a positive integer, got ${String(maxWords)}`)
  }

  const passages = []
  let texts = []
  let words = 0
  let startSeconds = 0

  /**
   * push the current buffer as a passage and reset.
   * @returns {void}
   */
  function flush() {
    if (texts.length === 0) return
    passages.push({
      id: `${recordingId}:transcript:${passages.length}`,
      recordingId,
      kind: 'transcript',
      text: texts.join(' '),
      startSeconds,
    })
    texts = []
    words = 0
  }

  for (const segment of segments) {
    const text = typeof segment?.text === 'string' ? segment.text.trim() : ''
    if (text === '') continue
    const segmentWords = countWords(text)
    const start =
      typeof segment.startSeconds === 'number' && Number.isFinite(segment.startSeconds)
        ? segment.startSeconds
        : 0

    if (texts.length > 0 && words + segmentWords > maxWords) {
      flush()
    }
    if (texts.length === 0) startSeconds = start
    texts.push(text)
    words += segmentWords
  }
  flush()
  return passages
}

/**
 * split a recording's note body into passages on blank lines or bullet items.
 * @param {string} recordingId recording id
 * @param {string} body note body text
 * @returns {Array<{ id: string, recordingId: string, kind: 'note', text: string,
 *   startSeconds: null }>} note passages ready to embed
 * @throws {TypeError} when recordingId is blank or body is not a string
 */
export function buildNotePassages(recordingId, body) {
  if (typeof recordingId !== 'string' || recordingId.trim() === '') {
    throw new TypeError(`recordingId must be a non empty string, got ${String(recordingId)}`)
  }
  if (typeof body !== 'string') {
    throw new TypeError(`note body must be a string, got ${String(body)}`)
  }
  const trimmed = body.trim()
  if (trimmed === '') return []

  const blocks = []
  let currentLines = []

  /**
   * save the buffered lines as one passage when non empty.
   * @returns {void}
   */
  function flush() {
    if (currentLines.length === 0) return
    const text = currentLines.join(' ').replace(/\s+/g, ' ').trim()
    if (text !== '') blocks.push(text)
    currentLines = []
  }

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line === '') {
      flush()
      continue
    }
    // each bullet item becomes its own passage so separate ideas rank cleanly
    const bulletMatch = line.match(/^[-*•]\s+(.*)$/)
    if (bulletMatch) {
      flush()
      const item = bulletMatch[1].trim()
      if (item !== '') blocks.push(item)
      continue
    }
    currentLines.push(line)
  }
  flush()

  return blocks.map((text, index) => ({
    id: `${recordingId}:note:${index}`,
    recordingId,
    kind: 'note',
    text,
    startSeconds: null,
  }))
}

/**
 * turn a recording's moments into one passage per moment label.
 * @param {string} recordingId recording id
 * @param {Array<{ id?: string, label: string, atSeconds: number }>} moments moments list
 * @returns {Array<{ id: string, recordingId: string, kind: 'moment', text: string,
 *   startSeconds: number }>} moment passages ready to embed
 * @throws {TypeError} when recordingId is blank or moments is not an array
 */
export function buildMomentPassages(recordingId, moments) {
  if (typeof recordingId !== 'string' || recordingId.trim() === '') {
    throw new TypeError(`recordingId must be a non empty string, got ${String(recordingId)}`)
  }
  if (!Array.isArray(moments)) {
    throw new TypeError(`moments must be an array, got ${String(moments)}`)
  }
  const passages = []
  moments.forEach((moment, index) => {
    const text = typeof moment?.label === 'string' ? moment.label.trim() : ''
    if (text === '') return
    const startSeconds =
      typeof moment.atSeconds === 'number' && Number.isFinite(moment.atSeconds)
        ? Math.max(0, moment.atSeconds)
        : 0
    passages.push({
      id: `${recordingId}:moment:${moment.id ?? index}`,
      recordingId,
      kind: 'moment',
      text,
      startSeconds,
    })
  })
  return passages
}

/**
 * turn a recording's summary and key points into a single searchable passage.
 * @param {string} recordingId recording id
 * @param {{ text: string, keyPoints?: Array<{ text: string }> } | null | undefined} summary
 *   the stored summary record
 * @returns {Array<{ id: string, recordingId: string, kind: 'summary', text: string,
 *   startSeconds: null }>} zero or one summary passage
 * @throws {TypeError} when recordingId is blank
 */
export function buildSummaryPassages(recordingId, summary) {
  if (typeof recordingId !== 'string' || recordingId.trim() === '') {
    throw new TypeError(`recordingId must be a non empty string, got ${String(recordingId)}`)
  }
  if (!summary || typeof summary.text !== 'string') return []
  const parts = [summary.text.trim()]
  if (Array.isArray(summary.keyPoints)) {
    for (const point of summary.keyPoints) {
      if (typeof point?.text === 'string' && point.text.trim() !== '') {
        parts.push(point.text.trim())
      }
    }
  }
  const text = parts.filter((part) => part !== '').join(' ')
  if (text === '') return []
  return [
    {
      id: `${recordingId}:summary:0`,
      recordingId,
      kind: 'summary',
      text,
      startSeconds: null,
    },
  ]
}
