// summaries in the indexeddb store: one summary and its key point checkboxes per recording

import { abortTransaction, openDatabase } from './db.js'
import { announceChange } from './events.js'
import { assertDate, assertObject, assertText } from './validate.js'

/**
 * check a summary record and copy only the fields the store keeps.
 * @param {unknown} record summary with recordingId, text, keyPoints, model, wordCount,
 *   and an optional createdAt
 * @param {Date} [now] time used for createdAt when it is missing
 * @returns {{ recordingId: string, text: string,
 *   keyPoints: Array<{ text: string, isChecked: boolean }>, model: string, wordCount: number,
 *   createdAt: Date }} the summary to store
 * @throws {TypeError} when a required field is missing or has the wrong type
 * @throws {RangeError} when wordCount is not a whole number of 0 or more
 */
export function normalizeSummary(record, now = new Date()) {
  assertObject(record, 'summary')
  assertText(record.recordingId, 'summary recordingId')
  const label = `summary for ${record.recordingId}`
  assertText(record.text, `${label} text`)
  if (!Array.isArray(record.keyPoints)) {
    throw new TypeError(`${label} keyPoints must be an array, got ${String(record.keyPoints)}`)
  }
  const keyPoints = record.keyPoints.map((point, index) => {
    assertObject(point, `${label} keyPoint ${index}`)
    assertText(point.text, `${label} keyPoint ${index} text`)
    const isChecked = point.isChecked ?? false
    if (typeof isChecked !== 'boolean') {
      throw new TypeError(
        `${label} keyPoint ${index} isChecked must be true or false, got ${String(isChecked)}`
      )
    }
    return { text: point.text, isChecked }
  })
  assertText(record.model, `${label} model`)
  if (!Number.isInteger(record.wordCount) || record.wordCount < 0) {
    throw new RangeError(
      `${label} wordCount must be a whole number of 0 or more, got ${String(record.wordCount)}`
    )
  }
  const createdAt = record.createdAt ?? now
  assertDate(createdAt, `${label} createdAt`)
  return {
    recordingId: record.recordingId,
    text: record.text,
    keyPoints,
    model: record.model,
    wordCount: record.wordCount,
    createdAt,
  }
}

/**
 * read the summary for one recording.
 * @param {string} recordingId recording id
 * @returns {Promise<object | undefined>} the summary, or undefined when the recording has none
 * @throws {TypeError} when recordingId is not a non empty string
 */
export async function getSummary(recordingId) {
  assertText(recordingId, 'recordingId')
  const database = await openDatabase()
  return database.get('summaries', recordingId)
}

/**
 * list every summary in the store, one per recording that has one.
 * @returns {Promise<object[]>} the summaries
 */
export async function listSummaries() {
  const database = await openDatabase()
  return database.getAll('summaries')
}

/**
 * add or replace the summary for a recording. the recording check and the write share one
 * transaction.
 * @param {object} record summary with recordingId, text, keyPoints, model, and wordCount
 * @returns {Promise<object>} the summary as stored
 * @throws {TypeError} when the summary fails validation or its recording does not exist
 * @throws {RangeError} when wordCount is negative or not an integer
 */
export async function saveSummary(record) {
  const stored = normalizeSummary(record)
  const database = await openDatabase()
  const transaction = database.transaction(['recordings', 'summaries'], 'readwrite')
  const recording = await transaction.objectStore('recordings').get(stored.recordingId)
  if (!recording) {
    await abortTransaction(transaction)
    throw new TypeError(`summary points to recording ${stored.recordingId}, which does not exist`)
  }
  await transaction.objectStore('summaries').put(stored)
  await transaction.done
  announceChange('summaries', stored.recordingId)
  return stored
}

/**
 * update the checked state of one key point on a stored summary.
 * @param {string} recordingId recording id
 * @param {number} index zero based index of the key point
 * @param {boolean} isChecked true when the checkbox is checked
 * @returns {Promise<object>} the updated summary
 * @throws {TypeError} when recordingId is blank or isChecked is not a boolean
 * @throws {RangeError} when index is not a valid position in keyPoints
 * @throws {Error} when the recording has no stored summary
 */
export async function setKeyPointChecked(recordingId, index, isChecked) {
  assertText(recordingId, 'recordingId')
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError(
      `key point index must be a whole number of 0 or more, got ${String(index)}`
    )
  }
  if (typeof isChecked !== 'boolean') {
    throw new TypeError(`isChecked must be true or false, got ${String(isChecked)}`)
  }
  const database = await openDatabase()
  const transaction = database.transaction('summaries', 'readwrite')
  const current = await transaction.store.get(recordingId)
  if (!current) {
    await abortTransaction(transaction)
    throw new Error(`no summary for recording ${recordingId}`)
  }
  if (index >= current.keyPoints.length) {
    await abortTransaction(transaction)
    throw new RangeError(
      `key point index ${index} is out of range for recording ${recordingId} with ${current.keyPoints.length} key points`
    )
  }
  const keyPoints = current.keyPoints.map((point, position) =>
    position === index ? { ...point, isChecked } : point
  )
  const stored = normalizeSummary({ ...current, keyPoints })
  await transaction.store.put(stored)
  await transaction.done
  announceChange('summaries', recordingId)
  return stored
}

/**
 * remove the summary for a recording. removing a summary that does not exist does nothing.
 * @param {string} recordingId recording id
 * @returns {Promise<void>} resolves once the summary is gone
 * @throws {TypeError} when recordingId is not a non empty string
 */
export async function deleteSummary(recordingId) {
  assertText(recordingId, 'recordingId')
  const database = await openDatabase()
  await database.delete('summaries', recordingId)
  announceChange('summaries', recordingId)
}
