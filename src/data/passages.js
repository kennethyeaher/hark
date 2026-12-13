// search passages in the indexeddb store: embedded text chunks used by semantic search

import { abortTransaction, openDatabase } from './db.js'
import { announceChange } from './events.js'
import { assertNonNegativeNumber, assertObject, assertText } from './validate.js'

/** every source kind a searchable passage can come from */
export const passageKinds = ['transcript', 'note', 'moment', 'summary']

// kinds that do not point to a playback timestamp
const untimedKinds = new Set(['note', 'summary'])

/**
 * check that a vector is a non empty Float32Array of finite numbers and return a copy.
 * @param {unknown} vector value to check
 * @param {string} label what the vector belongs to, used in the error message
 * @returns {Float32Array} a copy of the vector
 * @throws {TypeError} when vector is not a Float32Array
 * @throws {RangeError} when vector is empty or holds NaN or Infinity
 */
function assertVector(vector, label) {
  if (!(vector instanceof Float32Array)) {
    throw new TypeError(`${label} vector must be a Float32Array, got ${String(vector)}`)
  }
  if (vector.length === 0) {
    throw new RangeError(`${label} vector must not be empty`)
  }
  for (let index = 0; index < vector.length; index += 1) {
    if (!Number.isFinite(vector[index])) {
      throw new RangeError(
        `${label} vector value at ${index} must be finite, got ${String(vector[index])}`
      )
    }
  }
  return new Float32Array(vector)
}

/**
 * check a passage and copy only the fields the store keeps. a passage without an id gets one.
 * @param {unknown} passage passage with recordingId, kind, text, startSeconds, vector,
 *   and an optional id
 * @returns {{ id: string, recordingId: string, kind: string, text: string,
 *   startSeconds: number | null, vector: Float32Array }} the passage to store
 * @throws {TypeError} when a required field is missing, kind is unknown, startSeconds has the
 *   wrong type for the kind, or vector is not a Float32Array
 * @throws {RangeError} when startSeconds is negative or vector is empty or non finite
 */
export function normalizePassage(passage) {
  assertObject(passage, 'passage')
  const id = passage.id ?? crypto.randomUUID()
  assertText(id, 'passage id')
  const label = `passage ${id}`
  assertText(passage.recordingId, `${label} recordingId`)
  if (!passageKinds.includes(passage.kind)) {
    throw new TypeError(
      `${label} kind must be one of ${passageKinds.join(', ')}, got ${String(passage.kind)}`
    )
  }
  assertText(passage.text, `${label} text`)

  let startSeconds = passage.startSeconds ?? null
  if (untimedKinds.has(passage.kind)) {
    if (startSeconds !== null) {
      throw new TypeError(`${label} of kind ${passage.kind} must have null startSeconds`)
    }
  } else {
    if (startSeconds === null) {
      throw new TypeError(`${label} of kind ${passage.kind} must have a numeric startSeconds`)
    }
    startSeconds = assertNonNegativeNumber(startSeconds, `${label} startSeconds`)
  }

  const vector = assertVector(passage.vector, label)
  return {
    id,
    recordingId: passage.recordingId,
    kind: passage.kind,
    text: passage.text,
    startSeconds,
    vector,
  }
}

/**
 * replace every passage of one kind for a recording in a single transaction, leaving other kinds
 * for the same recording untouched.
 * @param {string} recordingId recording id
 * @param {string} kind one of transcript, note, moment, summary
 * @param {object[]} passages replacement passages for this recording and kind, possibly empty
 * @returns {Promise<object[]>} the passages as stored
 * @throws {TypeError} when recordingId is blank, kind is unknown, passages is not an array,
 *   a passage fails validation or belongs to another recording or kind, or the recording is missing
 * @throws {RangeError} when a passage has a bad time or vector
 */
export async function replacePassages(recordingId, kind, passages) {
  assertText(recordingId, 'recordingId')
  if (!passageKinds.includes(kind)) {
    throw new TypeError(
      `passage kind must be one of ${passageKinds.join(', ')}, got ${String(kind)}`
    )
  }
  if (!Array.isArray(passages)) {
    throw new TypeError(`passages for ${recordingId} must be an array, got ${String(passages)}`)
  }
  // validate everything before opening the transaction so a bad passage writes nothing
  const stored = passages.map((passage) => {
    assertObject(passage, 'passage')
    const normalized = normalizePassage({ recordingId, kind, ...passage })
    if (normalized.recordingId !== recordingId) {
      throw new TypeError(
        `passage ${normalized.id} belongs to ${normalized.recordingId}, not recording ${recordingId}`
      )
    }
    if (normalized.kind !== kind) {
      throw new TypeError(`passage ${normalized.id} has kind ${normalized.kind}, expected ${kind}`)
    }
    return normalized
  })

  const database = await openDatabase()
  const transaction = database.transaction(['recordings', 'passages'], 'readwrite')
  const recording = await transaction.objectStore('recordings').get(recordingId)
  if (!recording) {
    await abortTransaction(transaction)
    throw new TypeError(`passages point to recording ${recordingId}, which does not exist`)
  }
  const passageStore = transaction.objectStore('passages')
  const existing = await passageStore.index('recordingId').getAll(recordingId)
  const matchingIds = existing.filter((item) => item.kind === kind).map((item) => item.id)
  await Promise.all([
    ...matchingIds.map((id) => passageStore.delete(id)),
    ...stored.map((passage) => passageStore.put(passage)),
    transaction.done,
  ])
  announceChange('passages', recordingId)
  return stored
}

/**
 * list every passage stored for one recording.
 * @param {string} recordingId recording id
 * @returns {Promise<object[]>} the passages for that recording
 * @throws {TypeError} when recordingId is not a non empty string
 */
export async function getPassages(recordingId) {
  assertText(recordingId, 'recordingId')
  const database = await openDatabase()
  return database.getAllFromIndex('passages', 'recordingId', recordingId)
}

/**
 * list every passage across the whole library.
 * @returns {Promise<object[]>} all stored passages
 */
export async function getAllPassages() {
  const database = await openDatabase()
  return database.getAll('passages')
}

/**
 * remove every passage belonging to a recording.
 * @param {string} recordingId recording id
 * @returns {Promise<void>} resolves once the passages are gone
 * @throws {TypeError} when recordingId is not a non empty string
 */
export async function deletePassages(recordingId) {
  assertText(recordingId, 'recordingId')
  const database = await openDatabase()
  const transaction = database.transaction('passages', 'readwrite')
  const keys = await transaction.store.index('recordingId').getAllKeys(recordingId)
  await Promise.all([...keys.map((key) => transaction.store.delete(key)), transaction.done])
  announceChange('passages', recordingId)
}
