// the Recording page header: back, course crumb, meta line, title, star, and later actions

import { createElement, createIcon } from '../lib/dom.js'
import { formatDuration, formatFullDate } from '../lib/format.js'

const backIconPaths = ['M15 5l-7 7l7 7']
const chevronIconPaths = ['M9 6l6 6l-6 6']
const starIconPaths = [
  'M12 3.5l2.6 5.3l5.9 .9l-4.25 4.1l1 5.85L12 16.9l-5.25 2.75l1 -5.85L3.5 9.7l5.9 -.9z',
]
const downloadIconPaths = ['M12 4v11', 'M7.5 10.5L12 15l4.5 -4.5', 'M5 19h14']
const checkIconPaths = ['M5 13l4 4L19 7']
const moreIconPaths = ['M5 12h.01', 'M12 12h.01', 'M19 12h.01']

/**
 * describe the meta line under the crumb.
 * @param {{ recordedAt: Date, durationSeconds: number }} recording the recording
 * @returns {string} for example `Oct 28, 2026 · 1 hr 14 min`
 */
export function describeRecordingMeta(recording) {
  return `${formatFullDate(recording.recordedAt)} · ${formatDuration(recording.durationSeconds)}`
}

const exportChoices = [
  { format: 'md', label: 'Markdown (.md)' },
  { format: 'txt', label: 'Plain text (.txt)' },
  { format: 'srt', label: 'SRT captions (.srt)' },
]

/**
 * render the header.
 * @param {{ recording: object, course: { id: string, code: string, color: string },
 *   onBack: () => void, onStar: (isStarred: boolean) => void,
 *   onExport?: (format: 'md' | 'txt' | 'srt') => void,
 *   onTrash?: () => void, onRestore?: () => void }} options the recording and
 *   its course, and header action callbacks
 * @returns {{ element: HTMLElement, setRecording: (recording: object) => void,
 *   setStarBusy: (isBusy: boolean) => void, destroy: () => void }} the header, a way to show a
 *   changed recording, a way to hold the star while a save runs, and cleanup for open menus
 */
export function renderRecordingHeader({
  recording,
  course,
  onBack,
  onStar,
  onExport,
  onTrash,
  onRestore,
}) {
  const backButton = createElement(
    'button',
    { type: 'button', className: 'recording-back', 'aria-label': 'Back' },
    [createIcon(backIconPaths, { size: 18 })]
  )
  backButton.addEventListener('click', () => onBack())

  const dot = createElement('span', { className: 'recording-crumb-dot', 'aria-hidden': 'true' })
  dot.style.background = `var(--course-${course.color})`
  const meta = createElement('span', { className: 'recording-meta' })
  const title = createElement('h1', { className: 'recording-title' })

  const starButton = createElement('button', {
    type: 'button',
    className: 'recording-star',
    'aria-label': 'Star',
  })
  starButton.append(createIcon(starIconPaths, { size: 18 }))
  // a flag, not disabled, so the button keeps keyboard focus while its save runs
  let isStarBusy = false
  starButton.addEventListener('click', () => {
    if (isStarBusy) return
    onStar(starButton.getAttribute('aria-pressed') !== 'true')
  })

  // export menu with brief inline confirmation morph after download
  let exportResetTimer = null
  const exportMenu = createElement('div', { className: 'action-menu', role: 'menu', hidden: true })
  const exportButton = createElement(
    'button',
    {
      type: 'button',
      className: 'button button-outline button-small recording-export',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
    },
    [createIcon(downloadIconPaths, { size: 16 }), 'Export']
  )

  /**
   * show a brief inline checkmark confirmation on the export button.
   * @returns {void}
   */
  function showExportedState() {
    clearTimeout(exportResetTimer)
    exportButton.classList.add('is-exported')
    exportButton.replaceChildren(createIcon(checkIconPaths, { size: 16 }), 'Exported')
    exportResetTimer = setTimeout(() => {
      exportButton.classList.remove('is-exported')
      exportButton.replaceChildren(createIcon(downloadIconPaths, { size: 16 }), 'Export')
      exportResetTimer = null
    }, 1500)
  }

  for (const choice of exportChoices) {
    const item = createElement('button', {
      type: 'button',
      className: 'action-menu-item',
      role: 'menuitem',
      text: choice.label,
    })
    item.addEventListener('click', () => {
      closeMenus()
      onExport?.(choice.format)
      showExportedState()
    })
    exportMenu.append(item)
  }
  const exportWrap = createElement('div', { className: 'action-menu-wrap' }, [
    exportButton,
    exportMenu,
  ])

  // overflow menu for trash or restore actions
  const moreMenu = createElement('div', { className: 'action-menu', role: 'menu', hidden: true })
  const moreButton = createElement(
    'button',
    {
      type: 'button',
      className: 'recording-more',
      'aria-label': 'More options',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
    },
    [createIcon(moreIconPaths, { size: 18 })]
  )
  const trashMenuItem = createElement('button', {
    type: 'button',
    className: 'action-menu-item is-danger',
    role: 'menuitem',
    text: 'Move to trash',
  })
  trashMenuItem.addEventListener('click', () => {
    closeMenus()
    onTrash?.()
  })
  const restoreMenuItem = createElement('button', {
    type: 'button',
    className: 'action-menu-item',
    role: 'menuitem',
    text: 'Restore from trash',
    hidden: true,
  })
  restoreMenuItem.addEventListener('click', () => {
    closeMenus()
    onRestore?.()
  })
  moreMenu.append(restoreMenuItem, trashMenuItem)
  const moreWrap = createElement('div', { className: 'action-menu-wrap' }, [moreButton, moreMenu])

  /**
   * close both header dropdown menus and update aria expanded attributes.
   * @returns {void}
   */
  function closeMenus() {
    exportMenu.hidden = true
    exportButton.setAttribute('aria-expanded', 'false')
    moreMenu.hidden = true
    moreButton.setAttribute('aria-expanded', 'false')
  }

  /**
   * toggle one header menu and close the other.
   * @param {HTMLElement} button trigger button
   * @param {HTMLElement} menu dropdown element
   * @returns {void}
   */
  function toggleMenu(button, menu) {
    const willOpen = menu.hidden
    closeMenus()
    if (!willOpen) return
    menu.hidden = false
    button.setAttribute('aria-expanded', 'true')
    const firstItem = menu.querySelector('.action-menu-item:not([hidden])')
    if (firstItem instanceof HTMLElement) firstItem.focus()
  }

  exportButton.addEventListener('click', () => toggleMenu(exportButton, exportMenu))
  moreButton.addEventListener('click', () => toggleMenu(moreButton, moreMenu))

  /**
   * close open menus on outside click.
   * @param {MouseEvent} event document click
   * @returns {void}
   */
  function handleDocumentClick(event) {
    const target = event.target
    if (!(target instanceof Node)) return
    if (!exportWrap.contains(target) && !moreWrap.contains(target)) {
      closeMenus()
    }
  }

  /**
   * close open menus on escape and return focus to the trigger button.
   * @param {KeyboardEvent} event keydown event
   * @returns {void}
   */
  function handleDocumentKeydown(event) {
    if (event.key !== 'Escape') return
    if (!exportMenu.hidden) {
      closeMenus()
      exportButton.focus()
    } else if (!moreMenu.hidden) {
      closeMenus()
      moreButton.focus()
    }
  }

  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleDocumentKeydown)

  const element = createElement('header', { className: 'recording-header' }, [
    backButton,
    createElement('div', { className: 'recording-heading' }, [
      createElement('p', { className: 'recording-crumb' }, [
        createElement(
          'a',
          { className: 'recording-crumb-link', href: `#/course/${encodeURIComponent(course.id)}` },
          [dot, course.code]
        ),
        createIcon(chevronIconPaths, { size: 12, className: 'icon recording-crumb-chevron' }),
        meta,
      ]),
      title,
    ]),
    createElement('div', { className: 'recording-actions' }, [starButton, exportWrap, moreWrap]),
  ])

  let wasStarred = Boolean(recording.isStarred)
  let starPopTimer = null

  /**
   * show the recording's title, meta line, star state, and trash menu item.
   * @param {{ title: string, recordedAt: Date, durationSeconds: number, isStarred: boolean,
   *   deletedAt?: Date | null }} next the recording
   * @returns {void}
   */
  function setRecording(next) {
    title.textContent = next.title
    meta.textContent = describeRecordingMeta(next)
    const isNowStarred = Boolean(next.isStarred)
    starButton.setAttribute('aria-pressed', String(isNowStarred))
    starButton.classList.toggle('is-starred', isNowStarred)
    if (isNowStarred && !wasStarred) {
      clearTimeout(starPopTimer)
      starButton.classList.remove('is-popping')
      void starButton.offsetWidth
      starButton.classList.add('is-popping')
      starPopTimer = setTimeout(() => starButton.classList.remove('is-popping'), 240)
    }
    wasStarred = isNowStarred
    const isTrashed = Boolean(next.deletedAt)
    trashMenuItem.hidden = isTrashed
    restoreMenuItem.hidden = !isTrashed
  }
  setRecording(recording)

  return {
    element,
    setRecording,

    /**
     * hold the star still while its save runs, so a double click does not race.
     * @param {boolean} isBusy true while saving
     * @returns {void}
     */
    setStarBusy(isBusy) {
      isStarBusy = isBusy
    },

    /**
     * remove document listeners when the page leaves.
     * @returns {void}
     */
    destroy() {
      clearTimeout(exportResetTimer)
      clearTimeout(starPopTimer)
      document.removeEventListener('click', handleDocumentClick)
      document.removeEventListener('keydown', handleDocumentKeydown)
    },
  }
}
