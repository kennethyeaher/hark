// library collection views for the sidebar links: Recordings, Starred, and Notes

import { createElement } from '../lib/dom.js'
import { formatRecordingCount, formatRelativeDate } from '../lib/format.js'
import { renderRecordingCard } from '../components/recording-card.js'
import { renderRecordingTable } from '../components/recording-table.js'
import { renderEmptyIllustration } from '../components/empty-illustration.js'
import { listNotes } from '../data/notes.js'

/**
 * render a collection of recordings in either grid or list view, or an empty state.
 * @param {{ title: string, recordings: object[], courses: object[], view: string,
 *   emptyTitle: string, emptyText: string }} options collection data and copy
 * @returns {HTMLElement} the page section
 */
function renderRecordingCollection({ title, recordings, courses, view, emptyTitle, emptyText }) {
  const courseById = new Map(courses.map((course) => [course.id, course]))
  const sorted = [...recordings].sort((first, second) => second.recordedAt - first.recordedAt)

  const header = createElement('header', { className: 'page-header' }, [
    createElement('div', { className: 'page-header-copy' }, [
      createElement('h1', { className: 'page-title', text: title }),
      createElement('p', {
        className: 'page-subtitle',
        text: formatRecordingCount(sorted.length),
      }),
    ]),
  ])

  let body
  if (sorted.length === 0) {
    body = createElement('div', { className: 'empty-collection' }, [
      renderEmptyIllustration('drop').element,
      createElement('h2', { className: 'empty-collection-title', text: emptyTitle }),
      createElement('p', { className: 'empty-collection-text', text: emptyText }),
    ])
  } else if (view === 'list') {
    body = renderRecordingTable({ recordings: sorted, courses, caption: title })
  } else {
    const grid = createElement('div', { className: 'card-grid' })
    for (const recording of sorted) {
      const course = courseById.get(recording.courseId)
      if (course) grid.append(renderRecordingCard({ recording, course }))
    }
    body = grid
  }

  return createElement('section', { className: 'page page-collection' }, [header, body])
}

/**
 * render the All Recordings page.
 * @param {Record<string, string>} _params route params (unused)
 * @param {{ courses: object[], recordings: object[], view?: string }} context library and view
 * @returns {HTMLElement} the page section
 */
export function renderRecordings(_params, { courses = [], recordings = [], view = 'grid' } = {}) {
  return renderRecordingCollection({
    title: 'Recordings',
    recordings,
    courses,
    view,
    emptyTitle: 'No recordings yet',
    emptyText: 'Upload a lecture with the New button to transcribe and summarize it.',
  })
}

/**
 * render the Starred recordings page.
 * @param {Record<string, string>} _params route params (unused)
 * @param {{ courses: object[], recordings: object[], view?: string }} context library and view
 * @returns {HTMLElement} the page section
 */
export function renderStarred(_params, { courses = [], recordings = [], view = 'grid' } = {}) {
  const starred = recordings.filter((recording) => recording.isStarred)
  return renderRecordingCollection({
    title: 'Starred',
    recordings: starred,
    courses,
    view,
    emptyTitle: 'No starred recordings',
    emptyText: 'Star a recording from its header to keep it close for exams and review.',
  })
}

/**
 * render the Notes page listing every recording that has non empty personal notes.
 * @param {Record<string, string>} _params route params (unused)
 * @param {{ courses: object[], recordings: object[], services?: { listNotes: typeof listNotes } }} context
 *   library data and optional test overrides
 * @returns {HTMLElement} the page section
 */
export function renderNotes(
  _params,
  { courses = [], recordings = [], services = { listNotes } } = {}
) {
  const courseById = new Map(courses.map((course) => [course.id, course]))
  const recordingById = new Map(recordings.map((recording) => [recording.id, recording]))

  const header = createElement('header', { className: 'page-header' }, [
    createElement('div', { className: 'page-header-copy' }, [
      createElement('h1', { className: 'page-title', text: 'Notes' }),
      createElement('p', {
        className: 'page-subtitle',
        text: 'Personal notes saved on your recordings.',
      }),
    ]),
  ])

  const slot = createElement('div', { className: 'notes-grid-slot', 'aria-busy': 'true' })
  const page = createElement('section', { className: 'page page-notes' }, [header, slot])

  /**
   * load notes from storage and render a card for each active recording with text.
   * @returns {Promise<void>} resolves once drawn
   */
  async function loadNotes() {
    try {
      const notes = await services.listNotes()
      const entries = notes
        .filter((note) => typeof note.body === 'string' && note.body.trim() !== '')
        .map((note) => ({ note, recording: recordingById.get(note.recordingId) }))
        .filter((entry) => Boolean(entry.recording))
        .sort((first, second) => second.note.updatedAt - first.note.updatedAt)

      slot.removeAttribute('aria-busy')
      if (entries.length === 0) {
        slot.replaceChildren(
          createElement('div', { className: 'empty-collection' }, [
            renderEmptyIllustration('summary').element,
            createElement('h2', { className: 'empty-collection-title', text: 'No notes yet' }),
            createElement('p', {
              className: 'empty-collection-text',
              text: 'Open any recording and write in the My notes card to see it here.',
            }),
          ])
        )
        return
      }

      const grid = createElement('div', { className: 'notes-card-grid' })
      for (const { note, recording } of entries) {
        const course = courseById.get(recording.courseId)
        const dot = createElement('span', { className: 'course-dot', 'aria-hidden': 'true' })
        if (course) dot.style.background = `var(--course-${course.color})`

        const excerpt =
          note.body.trim().length > 220 ? `${note.body.trim().slice(0, 220)}…` : note.body.trim()

        grid.append(
          createElement(
            'a',
            {
              className: 'note-summary-card',
              href: `#/recording/${encodeURIComponent(recording.id)}`,
            },
            [
              createElement('div', { className: 'note-summary-head' }, [
                dot,
                createElement('span', {
                  className: 'note-summary-course',
                  text: course ? course.code : '',
                }),
                createElement('span', {
                  className: 'note-summary-date',
                  text: note.updatedAt instanceof Date ? formatRelativeDate(note.updatedAt) : '',
                }),
              ]),
              createElement('h2', { className: 'note-summary-title', text: recording.title }),
              createElement('p', { className: 'note-summary-body', text: excerpt }),
            ]
          )
        )
      }
      slot.replaceChildren(grid)
    } catch (error) {
      slot.removeAttribute('aria-busy')
      slot.replaceChildren(
        createElement('p', {
          className: 'page-subtitle',
          text: `Could not load notes: ${error.message}`,
        })
      )
    }
  }
  loadNotes()

  return page
}
