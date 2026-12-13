// the Trash page: list soft deleted recordings with restore, delete forever, and empty trash

import { createElement } from '../lib/dom.js'
import { announce } from '../lib/announce.js'
import { formatDuration, formatRelativeDate } from '../lib/format.js'
import { renderEmptyIllustration } from '../components/empty-illustration.js'
import { deleteRecordingForever, listRecordings, restoreRecording } from '../data/recordings.js'

const defaultServices = {
  listRecordings,
  restoreRecording,
  deleteRecordingForever,
}

/**
 * render the Trash page.
 * @param {Record<string, string>} _params route params (unused)
 * @param {{ courses: object[], services?: typeof defaultServices }} context courses and test overrides
 * @returns {HTMLElement} the page section
 */
export function renderTrash(_params, { courses = [], services = defaultServices } = {}) {
  const activeServices = { ...defaultServices, ...services }
  const courseById = new Map(courses.map((course) => [course.id, course]))

  const emptyAllButton = createElement('button', {
    type: 'button',
    className: 'button button-outline button-small',
    text: 'Empty trash',
    hidden: true,
  })
  const header = createElement('header', { className: 'page-header' }, [
    createElement('div', { className: 'page-header-copy' }, [
      createElement('h1', { className: 'page-title', text: 'Trash' }),
      createElement('p', {
        className: 'page-subtitle',
        text: 'Deleted recordings stay here until you restore them or delete them forever.',
      }),
    ]),
    emptyAllButton,
  ])

  const confirmBar = createElement('div', { className: 'trash-confirm', hidden: true })
  const listSlot = createElement('div', { className: 'trash-list-slot', 'aria-busy': 'true' })
  const page = createElement('section', { className: 'page page-trash' }, [
    header,
    confirmBar,
    listSlot,
  ])

  let trashedItems = []

  /**
   * show an inline confirmation bar for a permanent delete.
   * @param {string} message confirmation question
   * @param {string} actionLabel label on the danger button
   * @param {() => Promise<void>} onConfirm action to run
   * @returns {void}
   */
  function askConfirm(message, actionLabel, onConfirm) {
    const confirmButton = createElement('button', {
      type: 'button',
      className: 'button button-danger button-small',
      text: actionLabel,
    })
    const cancelButton = createElement('button', {
      type: 'button',
      className: 'button button-outline button-small',
      text: 'Cancel',
    })
    cancelButton.addEventListener('click', () => {
      confirmBar.hidden = true
      confirmBar.replaceChildren()
    })
    confirmButton.addEventListener('click', async () => {
      confirmButton.disabled = true
      try {
        await onConfirm()
      } finally {
        confirmBar.hidden = true
        confirmBar.replaceChildren()
      }
    })
    confirmBar.replaceChildren(
      createElement('span', { className: 'trash-confirm-text', text: message }),
      createElement('div', { className: 'trash-confirm-actions' }, [confirmButton, cancelButton])
    )
    confirmBar.hidden = false
    confirmButton.focus()
  }

  emptyAllButton.addEventListener('click', () => {
    askConfirm(
      `Delete all ${trashedItems.length} recordings in Trash forever? This cannot be undone.`,
      'Empty trash',
      async () => {
        try {
          for (const item of trashedItems) {
            await activeServices.deleteRecordingForever(item.id)
          }
          announce('Emptied trash')
          await loadTrash()
        } catch (error) {
          announce(`Could not empty trash: ${error.message}`)
        }
      }
    )
  })

  /**
   * render the list of trashed recordings or an empty message.
   * @param {object[]} items trashed recording records
   * @returns {void}
   */
  function draw(items) {
    trashedItems = items
    emptyAllButton.hidden = items.length === 0
    listSlot.removeAttribute('aria-busy')
    if (items.length === 0) {
      listSlot.replaceChildren(
        createElement('div', { className: 'empty-collection' }, [
          renderEmptyIllustration('caughtUp').element,
          createElement('h2', { className: 'empty-collection-title', text: 'Trash is empty' }),
          createElement('p', {
            className: 'empty-collection-text',
            text: 'Recordings you move to Trash appear here.',
          }),
        ])
      )
      return
    }

    const list = createElement('ul', { className: 'trash-list' })
    for (const recording of items) {
      const course = courseById.get(recording.courseId)
      const dot = createElement('span', { className: 'course-dot', 'aria-hidden': 'true' })
      if (course) dot.style.background = `var(--course-${course.color})`

      const metaParts = []
      if (course) metaParts.push(course.code)
      metaParts.push(formatDuration(recording.durationSeconds))
      if (recording.deletedAt instanceof Date) {
        metaParts.push(`Deleted ${formatRelativeDate(recording.deletedAt)}`)
      }

      const restoreButton = createElement('button', {
        type: 'button',
        className: 'button button-outline button-small',
        text: 'Restore',
      })
      restoreButton.addEventListener('click', async () => {
        restoreButton.disabled = true
        try {
          await activeServices.restoreRecording(recording.id)
          announce(`Restored ${recording.title}`)
          await loadTrash()
        } catch (error) {
          restoreButton.disabled = false
          announce(`Could not restore recording: ${error.message}`)
        }
      })

      const deleteButton = createElement('button', {
        type: 'button',
        className: 'button button-outline button-small is-danger-text',
        text: 'Delete forever',
      })
      deleteButton.addEventListener('click', () => {
        askConfirm(
          `Delete "${recording.title}" forever? Its audio, transcript, and notes will be removed.`,
          'Delete forever',
          async () => {
            try {
              await activeServices.deleteRecordingForever(recording.id)
              announce(`Deleted ${recording.title} forever`)
              await loadTrash()
            } catch (error) {
              announce(`Could not delete recording: ${error.message}`)
            }
          }
        )
      })

      list.append(
        createElement('li', { className: 'trash-row' }, [
          createElement('div', { className: 'trash-row-main' }, [
            dot,
            createElement('div', { className: 'trash-row-copy' }, [
              createElement('a', {
                className: 'trash-row-title',
                href: `#/recording/${encodeURIComponent(recording.id)}`,
                text: recording.title,
              }),
              createElement('p', { className: 'trash-row-meta', text: metaParts.join(' · ') }),
            ]),
          ]),
          createElement('div', { className: 'trash-row-actions' }, [restoreButton, deleteButton]),
        ])
      )
    }
    listSlot.replaceChildren(list)
  }

  /**
   * read all recordings from storage and display only the trashed ones.
   * @returns {Promise<void>} resolves once drawn
   */
  async function loadTrash() {
    try {
      const all = await activeServices.listRecordings({ includeDeleted: true })
      const trashed = all
        .filter((item) => Boolean(item.deletedAt))
        .sort((first, second) => second.deletedAt - first.deletedAt)
      draw(trashed)
    } catch (error) {
      listSlot.removeAttribute('aria-busy')
      listSlot.replaceChildren(
        createElement('p', {
          className: 'page-subtitle',
          text: `Could not load trash: ${error.message}`,
        })
      )
    }
  }
  loadTrash()

  return page
}
