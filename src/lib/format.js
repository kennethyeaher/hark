// formatting helpers for durations, dates, and course colors

/** course color names that exist in the design tokens */
export const courseColors = ['indigo', 'teal', 'orange', 'pink']

const monthNames = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/**
 * format a length in seconds as whole minutes, such as `52 min` or `1 hr 08 min`. a clip shorter
 * than a minute reads `under 1 min`, so it never looks empty, while 0 stays `0 min`.
 * @param {number} seconds duration in seconds, zero or more
 * @returns {string} the formatted duration
 * @throws {TypeError} when seconds is not a number or is NaN
 * @throws {RangeError} when seconds is negative or infinite
 */
export function formatDuration(seconds) {
  if (typeof seconds !== 'number' || Number.isNaN(seconds)) {
    throw new TypeError(`seconds must be a number, got ${String(seconds)}`)
  }
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(`seconds must be finite and not negative, got ${seconds}`)
  }

  if (seconds > 0 && seconds < 60) return 'under 1 min'

  // round to whole minutes first so 59 min 40 s becomes 1 hr 00 min
  const totalMinutes = Math.round(seconds / 60)
  if (totalMinutes < 60) return `${totalMinutes} min`

  const hours = Math.floor(totalMinutes / 60)
  const minutes = String(totalMinutes % 60).padStart(2, '0')
  return `${hours} hr ${minutes} min`
}

/**
 * format a length in seconds down to the second, such as `2 hr 00 min 20 s`, `48 min 05 s`, or
 * `35 s`. leading units that are zero are left out.
 * @param {number} seconds duration in seconds, zero or more
 * @returns {string} the formatted duration
 * @throws {TypeError} when seconds is not a number or is NaN
 * @throws {RangeError} when seconds is negative or infinite
 */
export function formatExactDuration(seconds) {
  assertSeconds(seconds)

  // round to whole seconds first so 59.6 s carries into 1 min 00 s
  const totalSeconds = Math.round(seconds)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const remainder = totalSeconds % 60
  /**
   * pad a count to two digits.
   * @param {number} value a whole number from 0 to 59
   * @returns {string} for example `05`
   */
  const pad = (value) => String(value).padStart(2, '0')

  if (hours > 0) return `${hours} hr ${pad(minutes)} min ${pad(remainder)} s`
  if (minutes > 0) return `${minutes} min ${pad(remainder)} s`
  return `${remainder} s`
}

/**
 * check that seconds is a finite number of zero or more.
 * @param {unknown} seconds value to check
 * @returns {void}
 * @throws {TypeError} when seconds is not a number or is NaN
 * @throws {RangeError} when seconds is negative or infinite
 */
function assertSeconds(seconds) {
  if (typeof seconds !== 'number' || Number.isNaN(seconds)) {
    throw new TypeError(`seconds must be a number, got ${String(seconds)}`)
  }
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(`seconds must be finite and not negative, got ${seconds}`)
  }
}

/**
 * format a playback position as a clock, such as `0:05`, `13:15`, or `1:14:02`. partial seconds
 * are dropped, so the clock only ticks once a second has fully passed.
 * @param {number} seconds position in seconds, zero or more
 * @returns {string} the clock text
 * @throws {TypeError} when seconds is not a number or is NaN
 * @throws {RangeError} when seconds is negative or infinite
 */
export function formatClock(seconds) {
  assertSeconds(seconds)
  const totalSeconds = Math.floor(seconds)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const remainder = String(totalSeconds % 60).padStart(2, '0')
  if (hours === 0) return `${minutes}:${remainder}`
  return `${hours}:${String(minutes).padStart(2, '0')}:${remainder}`
}

/**
 * describe a time in words for screen readers, such as `13 minutes 15 seconds` or
 * `1 hour 14 minutes`. units that are zero are left out, and 0 reads `0 seconds`.
 * @param {number} seconds time in seconds, zero or more
 * @returns {string} the spoken text
 * @throws {TypeError} when seconds is not a number or is NaN
 * @throws {RangeError} when seconds is negative or infinite
 */
export function describeSpokenTime(seconds) {
  assertSeconds(seconds)
  const totalSeconds = Math.floor(seconds)
  const units = [
    [Math.floor(totalSeconds / 3600), 'hour'],
    [Math.floor((totalSeconds % 3600) / 60), 'minute'],
    [totalSeconds % 60, 'second'],
  ]
  const parts = units
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${count} ${unit}${count === 1 ? '' : 's'}`)
  return parts.length === 0 ? '0 seconds' : parts.join(' ')
}

/**
 * check that a value is a Date holding a real time.
 * @param {unknown} value value to check
 * @returns {boolean} true when value is a valid Date
 */
function isValidDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime())
}

/**
 * count local calendar days for a date, ignoring the time of day.
 * @param {Date} date a valid date
 * @returns {number} days since the epoch in local calendar terms
 */
function getLocalDayNumber(date) {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000)
}

/**
 * format a date as `Today`, `Yesterday`, `Oct 21`, or `Oct 21, 2025`.
 * @param {Date} date the date to describe
 * @param {Date} [now] the reference date, defaults to the current time
 * @returns {string} the relative label
 * @throws {TypeError} when date or now is not a valid Date
 */
export function formatRelativeDate(date, now = new Date()) {
  if (!isValidDate(date)) throw new TypeError(`date must be a valid Date, got ${String(date)}`)
  if (!isValidDate(now)) throw new TypeError(`now must be a valid Date, got ${String(now)}`)

  // compare calendar days so 23:59 yesterday is not "today"
  const dayDifference = getLocalDayNumber(now) - getLocalDayNumber(date)
  if (dayDifference === 0) return 'Today'
  if (dayDifference === 1) return 'Yesterday'

  const label = `${monthNames[date.getMonth()]} ${date.getDate()}`
  return date.getFullYear() === now.getFullYear() ? label : `${label}, ${date.getFullYear()}`
}

/**
 * format a date with its year, such as `Oct 28, 2026`, for the Recording page meta line.
 * @param {Date} date the date to show
 * @returns {string} the month, day, and year
 * @throws {TypeError} when date is not a valid Date
 */
export function formatFullDate(date) {
  if (!isValidDate(date)) throw new TypeError(`date must be a valid Date, got ${String(date)}`)
  return `${monthNames[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
}

const countFormatter = new Intl.NumberFormat('en-US')

/**
 * format a count of recordings with a thousands separator and the right plural.
 * @param {number} count whole number of recordings, zero or more
 * @returns {string} text such as `1 recording` or `12,000 recordings`
 * @throws {RangeError} when count is not a whole number of zero or more
 */
export function formatRecordingCount(count) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be a whole number of zero or more, got ${String(count)}`)
  }
  return `${countFormatter.format(count)} ${count === 1 ? 'recording' : 'recordings'}`
}

/**
 * check that a course has the fields every course view reads.
 * @param {unknown} course value to check
 * @param {string} caller name of the function asking, used in the error message
 * @returns {void}
 * @throws {TypeError} when the course or one of its fields is missing or invalid
 */
export function assertCourse(course, caller) {
  if (course === null || typeof course !== 'object') {
    throw new TypeError(`${caller} needs a course object, got ${String(course)}`)
  }
  if (typeof course.id !== 'string' || course.id === '') {
    throw new TypeError(`${caller} needs a course with a non empty string id`)
  }
  if (typeof course.code !== 'string' || course.code === '') {
    throw new TypeError(`${caller} needs course ${course.id} to have a non empty code`)
  }
  if (!courseColors.includes(course.color)) {
    throw new TypeError(
      `${caller} needs course ${course.id} to have a color of ${courseColors.join(', ')}`
    )
  }
  if (!Number.isInteger(course.recordingCount) || course.recordingCount < 0) {
    throw new TypeError(`${caller} needs course ${course.id} to have a recordingCount of 0 or more`)
  }
}

/**
 * format a byte count for storage labels, such as `0 B`, `420 KB`, `14.2 MB`, or `1.4 GB`.
 * @param {number} bytes byte count, zero or more
 * @returns {string} readable byte size
 * @throws {TypeError} when bytes is not a number or is NaN
 * @throws {RangeError} when bytes is negative or infinite
 */
export function formatBytes(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes)) {
    throw new TypeError(`bytes must be a number, got ${String(bytes)}`)
  }
  if (!Number.isFinite(bytes) || bytes < 0) {
    throw new RangeError(`bytes must be finite and not negative, got ${bytes}`)
  }
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10
  return `${rounded} ${units[unitIndex]}`
}
