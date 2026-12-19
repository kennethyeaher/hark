// courses in the indexeddb store: read, list, save, and delete

import { abortTransaction, openDatabase } from './db.js'
import { announceChange } from './events.js'
import { courseColors } from '../lib/format.js'
import { assertObject, assertText } from './validate.js'

/**
 * check a course and copy only the fields the store keeps. counts and totals are left
 * out on purpose, since the library computes them from recordings.
 * @param {unknown} course course to check, with or without an id
 * @returns {{ id: string, code: string, name: string, color: string }} the course to store
 * @throws {TypeError} when a field is missing or the color is not a course color
 */
export function normalizeCourse(course) {
  assertObject(course, 'course')
  const id = course.id ?? crypto.randomUUID()
  assertText(id, 'course id')
  assertText(course.code, `course ${id} code`)
  assertText(course.name, `course ${id} name`)
  if (!courseColors.includes(course.color)) {
    throw new TypeError(
      `course ${id} color must be one of ${courseColors.join(', ')}, got ${String(course.color)}`
    )
  }
  return { id, code: course.code, name: course.name, color: course.color }
}

/**
 * list every course in the store.
 * @returns {Promise<object[]>} courses in id order
 */
export async function listCourses() {
  const database = await openDatabase()
  return database.getAll('courses')
}

/**
 * read one course by id.
 * @param {string} id course id
 * @returns {Promise<object | undefined>} the course, or undefined when there is none
 * @throws {TypeError} when id is not a non empty string
 */
export async function getCourse(id) {
  assertText(id, 'course id')
  const database = await openDatabase()
  return database.get('courses', id)
}

/**
 * add a course or replace the one with the same id. a course without an id gets a new one.
 * @param {object} course course with code, name, color, and an optional id
 * @returns {Promise<object>} the course as stored
 * @throws {TypeError} when the course fails validation
 */
export async function saveCourse(course) {
  const stored = normalizeCourse(course)
  const database = await openDatabase()
  await database.put('courses', stored)
  announceChange('courses', stored.id)
  return stored
}

// every store that holds something belonging to a recording, keyed or indexed by its id
const recordingStores = ['notes', 'moments', 'audio', 'segments', 'summaries', 'passages']

/**
 * remove a course and every recording filed under it for good, including recordings already
 * in Trash, with their notes, moments, audio, segments, summaries, and search passages. it
 * all happens in one transaction, so a failure part way leaves the course whole.
 * @param {string} id course id
 * @returns {Promise<{ recordingCount: number }>} how many recordings went with the course
 * @throws {TypeError} when id is not a non empty string
 * @throws {Error} when there is no course with that id, or one of its recordings is waiting
 *   for or in the middle of transcription
 */
export async function deleteCourse(id) {
  assertText(id, 'course id')
  const database = await openDatabase()
  const transaction = database.transaction(
    ['courses', 'recordings', ...recordingStores],
    'readwrite'
  )
  const course = await transaction.objectStore('courses').get(id)
  if (!course) {
    await abortTransaction(transaction)
    throw new Error(`no course with id ${id}`)
  }
  const recordings = await transaction.objectStore('recordings').index('courseId').getAll(id)
  // a running job would write to a recording that is gone, so it has to finish or be cancelled
  const busy = recordings.find(
    (recording) =>
      !recording.deletedAt && (recording.status === 'queued' || recording.status === 'transcribing')
  )
  if (busy) {
    await abortTransaction(transaction)
    throw new Error(
      `"${busy.title}" is still being transcribed. Wait for it to finish or cancel it first.`
    )
  }

  const deletions = [transaction.objectStore('courses').delete(id)]
  for (const recording of recordings) {
    deletions.push(transaction.objectStore('recordings').delete(recording.id))
    for (const storeName of ['notes', 'audio', 'summaries']) {
      deletions.push(transaction.objectStore(storeName).delete(recording.id))
    }
    for (const storeName of ['moments', 'segments', 'passages']) {
      const store = transaction.objectStore(storeName)
      const keys = await store.index('recordingId').getAllKeys(recording.id)
      deletions.push(...keys.map((key) => store.delete(key)))
    }
  }
  await Promise.all([...deletions, transaction.done])
  announceChange('courses', id)
  return { recordingCount: recordings.length }
}

/**
 * pick the color for a new course: the first course color no live course uses yet, or,
 * once every color is taken, the next one in order so the colors cycle from the start.
 * @param {Array<{ color: string, deletedAt?: Date | null }>} courses courses that exist now
 * @returns {string} a course color
 * @throws {TypeError} when courses is not an array
 */
export function nextCourseColor(courses) {
  if (!Array.isArray(courses)) {
    throw new TypeError(`nextCourseColor needs an array of courses, got ${String(courses)}`)
  }
  const liveCourses = courses.filter((course) => !course?.deletedAt)
  const usedColors = new Set(liveCourses.map((course) => course?.color))
  const unusedColor = courseColors.find((color) => !usedColors.has(color))
  if (unusedColor) return unusedColor
  // every color is in use, so count around the list again from the first color
  return courseColors[liveCourses.length % courseColors.length]
}
