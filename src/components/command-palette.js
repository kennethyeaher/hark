// quick jump command palette opened with Cmd/Ctrl+K for instant navigation and actions

import { createElement, createIcon } from '../lib/dom.js'
import { getPreference, setPreference } from '../lib/preferences.js'
import { formatDuration } from '../lib/format.js'

const searchIconPaths = ['M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z', 'M20 20l-4-4']
const plusIconPaths = ['M12 5v14', 'M5 12h14']
const sunIconPaths = [
  'M12 3v2',
  'M12 19v2',
  'M4.9 4.9l1.4 1.4',
  'M17.7 17.7l1.4 1.4',
  'M3 12h2',
  'M19 12h2',
  'M4.9 19.1l1.4-1.4',
  'M17.7 6.3l1.4-1.4',
  'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z',
]
const settingsIconPaths = [
  'M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7z',
  'M12 2v2.5',
  'M12 19.5V22',
  'M4.9 4.9l1.8 1.8',
  'M17.3 17.3l1.8 1.8',
  'M2 12h2.5',
  'M19.5 12H22',
  'M4.9 19.1l1.8-1.8',
  'M17.3 6.7l1.8-1.8',
]
const folderIconPaths = [
  'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
]
const micIconPaths = [
  'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z',
  'M6 11a6 6 0 0 0 12 0',
]

/**
 * resolve the opposite theme mode for one click toggling from the palette.
 * @returns {'light' | 'dark'} target theme mode
 */
function resolveNextTheme() {
  const saved = getPreference('theme')
  if (saved === 'dark') return 'light'
  if (saved === 'light') return 'dark'
  const isSystemDark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  return isSystemDark ? 'light' : 'dark'
}

/**
 * build the list of searchable commands for the current library and query.
 * @param {{ courses: object[], recordings: object[], query: string,
 *   navigate: (hash: string) => void }} options library data and query text
 * @returns {{ id: string, group: string, label: string, meta?: string, dotColor?: string,
 *   iconPaths?: string[], run: () => void }[]} filtered command entries
 */
export function buildCommandItems({ courses, recordings, query, navigate }) {
  const trimmed = query.trim()
  const needle = trimmed.toLowerCase()
  const items = []

  if (trimmed !== '') {
    items.push({
      id: 'cmd-search-all',
      group: 'Search',
      label: `Search transcripts for "${trimmed}"`,
      meta: 'Hybrid search',
      iconPaths: searchIconPaths,
      run: () => navigate(`#/search?q=${encodeURIComponent(trimmed)}`),
    })
  }

  const nextTheme = resolveNextTheme()
  const actions = [
    {
      id: 'cmd-new',
      group: 'Actions',
      label: 'New recording',
      meta: 'Upload audio',
      keywords: 'upload transcribe audio file',
      iconPaths: plusIconPaths,
      run: () => navigate('#/new'),
    },
    {
      id: 'cmd-theme',
      group: 'Actions',
      label: nextTheme === 'dark' ? 'Switch to dark mode' : 'Switch to light mode',
      meta: 'Appearance',
      keywords: 'theme dark light appearance',
      iconPaths: sunIconPaths,
      run: () => setPreference('theme', nextTheme),
    },
    {
      id: 'cmd-settings',
      group: 'Actions',
      label: 'Open settings and export',
      meta: 'Models, storage, zip',
      keywords: 'settings preferences export zip backup storage',
      iconPaths: settingsIconPaths,
      run: () => navigate('#/settings'),
    },
    {
      id: 'cmd-about',
      group: 'Actions',
      label: 'About Hark',
      meta: 'Privacy, models, shortcuts',
      keywords: 'about privacy whisper distilbart minilm shortcuts',
      iconPaths: searchIconPaths,
      run: () => navigate('#/about'),
    },
  ]

  for (const action of actions) {
    const haystack = `${action.label} ${action.meta} ${action.keywords}`.toLowerCase()
    if (needle === '' || haystack.includes(needle)) items.push(action)
  }

  const courseById = new Map(courses.map((course) => [course.id, course]))
  for (const course of courses) {
    const haystack = `${course.code} ${course.name ?? ''}`.toLowerCase()
    if (needle === '' || haystack.includes(needle)) {
      items.push({
        id: `cmd-course-${course.id}`,
        group: 'Courses',
        label: course.code,
        meta: course.name ?? '',
        dotColor: `var(--course-${course.color})`,
        iconPaths: folderIconPaths,
        run: () => navigate(`#/course/${encodeURIComponent(course.id)}`),
      })
    }
  }

  const activeRecordings = recordings
    .filter((recording) => !recording.deletedAt)
    .sort((first, second) => new Date(second.recordedAt) - new Date(first.recordedAt))

  let matchedRecordings = 0
  for (const recording of activeRecordings) {
    const course = courseById.get(recording.courseId)
    const haystack = `${recording.title} ${course?.code ?? ''}`.toLowerCase()
    if (needle === '' || haystack.includes(needle)) {
      items.push({
        id: `cmd-rec-${recording.id}`,
        group: 'Recordings',
        label: recording.title,
        meta: `${course?.code ? `${course.code} · ` : ''}${formatDuration(recording.durationSeconds)}`,
        dotColor: course ? `var(--course-${course.color})` : undefined,
        iconPaths: micIconPaths,
        run: () => navigate(`#/recording/${encodeURIComponent(recording.id)}`),
      })
      matchedRecordings += 1
      if (matchedRecordings >= 6) break
    }
  }

  return items
}

/**
 * render the Cmd/Ctrl+K quick jump dialog over the app shell.
 * @param {{ courses: object[], recordings: object[], navigate: (hash: string) => void,
 *   onClose: () => void }} options current library, router callback, and close hook
 * @returns {HTMLDialogElement} the dialog element ready for showModal
 */
export function renderCommandPalette({ courses, recordings, navigate, onClose }) {
  const input = createElement('input', {
    type: 'search',
    className: 'palette-input',
    placeholder: 'Jump to a lecture, course, or action…',
    role: 'combobox',
    'aria-label': 'Quick jump command palette',
    'aria-expanded': 'true',
    'aria-controls': 'palette-listbox',
    'aria-autocomplete': 'list',
    autocomplete: 'off',
  })

  const list = createElement('div', {
    id: 'palette-listbox',
    className: 'palette-list',
    role: 'listbox',
    'aria-label': 'Commands',
  })

  const footer = createElement('div', { className: 'palette-footer', 'aria-hidden': 'true' }, [
    createElement('span', { text: 'Up/Down to move' }),
    createElement('span', { text: 'Enter to select' }),
    createElement('span', { text: 'Esc to close' }),
  ])

  const card = createElement('div', { className: 'palette-card' }, [
    createElement('div', { className: 'palette-header' }, [
      createIcon(searchIconPaths, { size: 17, className: 'icon palette-search-icon' }),
      input,
      createElement('kbd', { className: 'palette-kbd', text: 'ESC' }),
    ]),
    list,
    footer,
  ])

  const dialog = createElement(
    'dialog',
    { className: 'palette-dialog', 'aria-label': 'Quick jump' },
    [card]
  )

  let items = []
  let activeIndex = 0

  /**
   * update the highlighted option without redrawing the whole list.
   * @param {number} nextIndex target index
   * @returns {void}
   */
  function setActiveIndex(nextIndex) {
    if (items.length === 0) {
      activeIndex = -1
      input.removeAttribute('aria-activedescendant')
      return
    }
    activeIndex = ((nextIndex % items.length) + items.length) % items.length
    const options = list.querySelectorAll('.palette-option')
    options.forEach((option, index) => {
      const isSelected = index === activeIndex
      option.setAttribute('aria-selected', String(isSelected))
      option.classList.toggle('is-active', isSelected)
      if (isSelected) {
        input.setAttribute('aria-activedescendant', option.id)
        option.scrollIntoView?.({ block: 'nearest' })
      }
    })
  }

  /**
   * execute the chosen command and close the dialog.
   * @param {number} index option index
   * @returns {void}
   */
  function runAt(index) {
    const item = items[index]
    if (!item) return
    onClose()
    item.run()
  }

  /**
   * rebuild the grouped options list for the current query.
   * @returns {void}
   */
  function drawList() {
    items = buildCommandItems({ courses, recordings, query: input.value, navigate })
    if (items.length === 0) {
      list.replaceChildren(
        createElement('p', {
          className: 'palette-empty',
          text: 'No matching lectures, courses, or actions.',
        })
      )
      setActiveIndex(-1)
      return
    }

    const fragment = document.createDocumentFragment()
    let lastGroup = ''
    items.forEach((item, index) => {
      if (item.group !== lastGroup) {
        lastGroup = item.group
        fragment.append(
          createElement('p', {
            className: 'palette-group-label',
            'aria-hidden': 'true',
            text: item.group,
          })
        )
      }

      const leading = item.dotColor
        ? (() => {
            const dot = createElement('span', {
              className: 'palette-option-dot',
              'aria-hidden': 'true',
            })
            dot.style.background = item.dotColor
            return dot
          })()
        : createIcon(item.iconPaths ?? searchIconPaths, {
            size: 16,
            className: 'icon palette-option-icon',
          })

      const option = createElement(
        'button',
        {
          id: item.id,
          type: 'button',
          role: 'option',
          className: 'palette-option',
          'aria-selected': 'false',
          tabindex: -1,
        },
        [
          leading,
          createElement('span', { className: 'palette-option-label', text: item.label }),
          item.meta
            ? createElement('span', { className: 'palette-option-meta', text: item.meta })
            : null,
        ].filter(Boolean)
      )
      option.addEventListener('pointerenter', () => setActiveIndex(index))
      option.addEventListener('click', () => runAt(index))
      fragment.append(option)
    })

    list.replaceChildren(fragment)
    setActiveIndex(0)
  }

  input.addEventListener('input', drawList)
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex(activeIndex + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex(activeIndex - 1)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      runAt(activeIndex)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    }
  })

  // clicking the backdrop closes the dialog
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) onClose()
  })

  drawList()
  return dialog
}
