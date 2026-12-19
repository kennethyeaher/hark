// course page: tinted header, filter chips, sort, the course's recordings, and delete course

import { createElement, createIcon } from '../lib/dom.js'
import { animateActivePill, rememberActivePill } from '../lib/sliding-pill.js'
import { assertCourse, formatDuration, formatRecordingCount } from '../lib/format.js'
import {
  filterRecordings,
  recordingFilters,
  recordingSorts,
  sortRecordings,
} from '../lib/filters.js'
import { renderRecordingCard } from '../components/recording-card.js'
import { renderRecordingTable } from '../components/recording-table.js'
import { renderNotFound } from './not-found.js'
import { deleteCourse } from '../data/courses.js'
import { announce } from '../lib/announce.js'

const folderIconPaths = [
  'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
]
const plusIconPaths = ['M12 5v14', 'M5 12h14']
const chevronDownPaths = ['M6 9l6 6 6-6']
const trashIconPaths = ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v6', 'M14 11v6']

// the real data function and navigation; tests pass fakes through the services option
const defaultServices = {
  deleteCourse,
  /**
   * go to another route.
   * @param {string} hash the route hash, such as `#/`
   * @returns {void}
   */
  navigate(hash) {
    window.location.hash = hash
  },
}

/**
 * word the question asked before a course is deleted, so the count of recordings that go
 * with it is never a surprise.
 * @param {{ code: string, recordingCount: number }} course the course
 * @returns {string} the question
 */
export function describeCourseDelete(course) {
  const trashNote = 'Anything from this course in Trash goes too. This cannot be undone.'
  if (course.recordingCount === 0) return `Delete ${course.code}? ${trashNote}`
  const recordings = formatRecordingCount(course.recordingCount)
  return `Delete ${course.code} and its ${recordings} forever, with all audio, transcripts, and notes? ${trashNote}`
}

// filter and sort per course id, so a grid or list switch redraws the page without resetting them
const choicesByCourseId = new Map()

/**
 * forget every remembered filter and sort, so each course opens on All and Newest again.
 * @returns {void}
 */
export function clearCourseChoices() {
  choicesByCourseId.clear()
}

/**
 * build the tinted course header with the folder tile, names, totals, and the New recording link.
 * @param {{ code: string, name: string, color: string, recordingCount: number, totalSeconds: number }} course course data
 * @param {HTMLButtonElement} deleteButton the Delete course button, placed beside New recording
 * @returns {HTMLElement} the header element
 * @throws {TypeError} when the course is missing a field the header reads
 */
function renderCourseHeader(course, deleteButton) {
  assertCourse(course, 'renderCourse')
  if (typeof course.name !== 'string' || !Number.isFinite(course.totalSeconds)) {
    throw new TypeError(`renderCourse needs course ${course.id} to have a name and totalSeconds`)
  }
  const tile = createElement('span', { className: 'course-header-tile', 'aria-hidden': 'true' }, [
    createIcon(folderIconPaths, { size: 26 }),
  ])
  tile.style.background = `var(--course-${course.color})`
  const header = createElement('div', { className: 'course-header' }, [
    tile,
    createElement('div', { className: 'course-header-text' }, [
      createElement('h1', { className: 'course-header-title', text: course.code }),
      createElement('p', { className: 'course-header-meta' }, [
        course.name,
        createElement('span', { 'aria-hidden': 'true', text: ' · ' }),
        createElement('span', { className: 'visually-hidden', text: ', ' }),
        formatRecordingCount(course.recordingCount),
        createElement('span', { 'aria-hidden': 'true', text: ' · ' }),
        createElement('span', { className: 'visually-hidden', text: ', ' }),
        formatDuration(course.totalSeconds),
      ]),
    ]),
    createElement('div', { className: 'course-header-actions' }, [
      deleteButton,
      createElement(
        'a',
        {
          className: 'button button-primary',
          href: `#/new?course=${encodeURIComponent(course.id)}`,
        },
        [createIcon(plusIconPaths), 'New recording']
      ),
    ]),
  ])
  header.style.setProperty('--course-header-color', `var(--course-${course.color})`)
  return header
}

/**
 * render the course page for one course id.
 * @param {{ id: string }} params route params with the course id
 * @param {{ courses: object[], recordings: object[], view: 'grid' | 'list', now?: Date,
 *   services?: typeof defaultServices }} context app data, the current view, the current time,
 *   and data functions for tests
 * @returns {HTMLElement} the page, or the not found page when the id is unknown
 * @throws {TypeError} when courses or recordings are not arrays, or the course is malformed
 */
export function renderCourse(
  { id },
  { courses, recordings, view, now = new Date(), services = defaultServices }
) {
  if (!Array.isArray(courses) || !Array.isArray(recordings)) {
    throw new TypeError('renderCourse needs courses and recordings arrays')
  }
  const course = courses.find((candidate) => candidate.id === id)
  if (!course) {
    return renderNotFound({ path: `/course/${id}` })
  }

  // delete course asks once inline, since the course and its recordings cannot come back
  const deleteButton = createElement(
    'button',
    { type: 'button', className: 'button button-outline button-danger course-delete' },
    [createIcon(trashIconPaths, { size: 18 }), 'Delete course']
  )
  const confirmBar = createElement('div', {
    className: 'trash-confirm course-confirm',
    hidden: true,
  })
  const confirmError = createElement('p', { className: 'sheet-error', 'aria-live': 'polite' })
  const confirmButton = createElement('button', {
    type: 'button',
    className: 'button button-danger button-small',
    text: 'Delete course',
  })
  const keepButton = createElement('button', {
    type: 'button',
    className: 'button button-outline button-small',
    text: 'Cancel',
  })
  confirmBar.append(
    createElement('div', { className: 'course-confirm-copy' }, [
      createElement('span', {
        className: 'trash-confirm-text',
        text: describeCourseDelete(course),
      }),
      confirmError,
    ]),
    createElement('div', { className: 'trash-confirm-actions' }, [confirmButton, keepButton])
  )
  deleteButton.addEventListener('click', () => {
    confirmError.textContent = ''
    confirmBar.hidden = false
    confirmButton.focus()
  })
  keepButton.addEventListener('click', () => {
    confirmBar.hidden = true
    deleteButton.focus()
  })
  confirmButton.addEventListener('click', async () => {
    confirmButton.disabled = true
    try {
      await services.deleteCourse(course.id)
    } catch (error) {
      confirmError.textContent = `${course.code} could not be deleted: ${error.message}`
      confirmButton.disabled = false
      return
    }
    choicesByCourseId.delete(course.id)
    announce(`Deleted ${course.code}`)
    services.navigate('#/')
  })
  const header = renderCourseHeader(course, deleteButton)
  const courseRecordings = recordings.filter((recording) => recording.courseId === course.id)
  const recordingsHeading = createElement('h2', {
    className: 'visually-hidden',
    text: 'Recordings',
  })

  // a course with nothing in it gets one line and no filter controls
  if (courseRecordings.length === 0) {
    return createElement('div', { className: 'page page-course' }, [
      header,
      confirmBar,
      recordingsHeading,
      createElement('p', {
        className: 'empty-note course-empty',
        text: 'No recordings in this course yet.',
      }),
    ])
  }

  const choices = choicesByCourseId.get(course.id) ?? { filter: 'all', sort: 'newest' }
  choicesByCourseId.set(course.id, choices)

  // chips are a button group, exactly one is pressed
  const chipButtons = recordingFilters.map((filter) => {
    const button = createElement('button', {
      type: 'button',
      className: 'chip',
      'aria-pressed': String(filter.id === choices.filter),
      text: filter.label,
    })
    button.addEventListener('click', () => {
      rememberActivePill(`course-filter-${course.id}`, chipGroup)
      choices.filter = filter.id
      for (const chip of chipButtons) {
        chip.setAttribute('aria-pressed', String(chip === button))
      }
      animateActivePill(`course-filter-${course.id}`, chipGroup)
      updateResults()
    })
    return button
  })
  const chipGroup = createElement(
    'div',
    { className: 'chip-group', role: 'group', 'aria-label': 'Filter recordings' },
    chipButtons
  )

  // a native select keeps sort keyboard and screen reader friendly
  const sortSelect = createElement(
    'select',
    { className: 'sort-select', id: 'course-sort' },
    recordingSorts.map((sort) => createElement('option', { value: sort.id, text: sort.label }))
  )
  sortSelect.value = choices.sort
  sortSelect.addEventListener('change', () => {
    choices.sort = sortSelect.value
    updateResults()
  })
  const sortControl = createElement('div', { className: 'sort-control' }, [
    createElement('label', { for: 'course-sort', text: 'Sort:' }),
    sortSelect,
    createIcon(chevronDownPaths, { size: 16, className: 'icon sort-chevron' }),
  ])

  const results = createElement('div', { className: 'course-results' })
  const status = createElement('p', { className: 'visually-hidden', role: 'status' })

  /**
   * redraw the recordings for the current filter, sort, and view, and announce the count.
   * @returns {void}
   */
  function updateResults() {
    const shown = sortRecordings(
      filterRecordings(courseRecordings, choices.filter, now),
      choices.sort
    )
    status.textContent = `${formatRecordingCount(shown.length)} shown`
    if (shown.length === 0) {
      results.replaceChildren(
        createElement('p', { className: 'empty-note', text: 'No recordings match this filter.' })
      )
    } else if (view === 'list') {
      results.replaceChildren(
        renderRecordingTable({
          recordings: shown,
          courses,
          caption: `${course.code} recordings`,
          now,
        })
      )
    } else {
      results.replaceChildren(
        createElement(
          'div',
          { className: 'card-grid' },
          shown.map((recording) => renderRecordingCard({ recording, course, meta: 'date', now }))
        )
      )
    }
  }
  updateResults()

  return createElement('div', { className: 'page page-course' }, [
    header,
    confirmBar,
    recordingsHeading,
    createElement('div', { className: 'course-toolbar' }, [chipGroup, sortControl]),
    results,
    status,
  ])
}
