// the Search page: hybrid keyword and semantic search across transcripts, notes, moments, and summaries

import { createElement, createIcon } from '../lib/dom.js'
import { animateActivePill, rememberActivePill } from '../lib/sliding-pill.js'
import { announce } from '../lib/announce.js'
import { formatClock } from '../lib/format.js'
import { setPageHooks } from '../app/page-hooks.js'
import { listAllSegments } from '../data/segments.js'
import { listNotes } from '../data/notes.js'
import { listMoments } from '../data/moments.js'
import { listSummaries } from '../data/summaries.js'
import { getAllPassages } from '../data/passages.js'
import { createEmbeddingClient } from '../search/client.js'
import { searchKeywordInLibrary } from '../search/keyword.js'
import { defaultSemanticThreshold, rankSearchResults } from '../search/rank.js'

const sparkleIconPaths = ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8 -5.2L5 10l5.2 -1.8z']
const playTrianglePaths = ['M8 6.5v11l9 -5.5z']

/** message shown when the search page opens without a query */
export const emptyQueryMessage = 'Type a word or phrase to search your lectures.'

/**
 * send the browser to a hash route.
 * @param {string} hash target hash
 * @returns {void}
 */
function navigateToHash(hash) {
  window.location.hash = hash
}

/**
 * parse URL query parameters for the Search page into normalized state.
 * @param {Record<string, string>} [query] parsed route query object
 * @returns {{ q: string, course: string, range: 'all' | 'semester', onlyWithSummary: boolean,
 *   isSemantic: boolean, sort: 'relevance' | 'newest' }} normalized search parameters
 */
export function parseSearchParams(query = {}) {
  const q = typeof query.q === 'string' ? query.q.trim() : ''
  const course =
    typeof query.course === 'string' && query.course.trim() !== '' ? query.course : 'all'
  const range = query.range === 'semester' ? 'semester' : 'all'
  const onlyWithSummary = query.summary === '1'
  const isSemantic = query.mode !== 'keyword'
  const sort = query.sort === 'newest' ? 'newest' : 'relevance'
  return { q, course, range, onlyWithSummary, isSemantic, sort }
}

/**
 * build a `#/search?...` hash URL from search state, omitting default values so URLs stay clean.
 * @param {{ q: string, course: string, range: 'all' | 'semester', onlyWithSummary: boolean,
 *   isSemantic: boolean, sort: 'relevance' | 'newest' }} state search state
 * @returns {string} hash URL
 */
export function buildSearchHash(state) {
  const params = new URLSearchParams()
  if (state.q) params.set('q', state.q)
  if (state.course && state.course !== 'all') params.set('course', state.course)
  if (state.range === 'semester') params.set('range', 'semester')
  if (state.onlyWithSummary) params.set('summary', '1')
  if (!state.isSemantic) params.set('mode', 'keyword')
  if (state.sort === 'newest') params.set('sort', 'newest')
  const queryText = params.toString()
  return queryText ? `#/search?${queryText}` : '#/search'
}

/**
 * format the search results heading, such as "6 results in 3 recordings".
 * @param {number} totalHits total hit count across matched recordings
 * @param {number} recordingCount number of matched recordings
 * @returns {string} heading text
 */
export function formatResultHeading(totalHits, recordingCount) {
  if (recordingCount === 0) return '0 results'
  const resultNoun = totalHits === 1 ? 'result' : 'results'
  const recordingNoun = recordingCount === 1 ? 'recording' : 'recordings'
  return `${totalHits.toLocaleString('en-US')} ${resultNoun} in ${recordingCount.toLocaleString('en-US')} ${recordingNoun}`
}

/**
 * turn a snippet and its match ranges into DOM nodes with matched text in bold blue.
 * @param {{ text: string, ranges: Array<{ start: number, end: number }> }} snippet snippet data
 * @returns {Array<string | HTMLElement>} text and highlight nodes
 */
function renderHighlightedSnippet(snippet) {
  if (!snippet || !snippet.text) return []
  const { text, ranges } = snippet
  if (!Array.isArray(ranges) || ranges.length === 0) return [text]
  const nodes = []
  let cursor = 0
  for (const range of ranges) {
    if (range.start > cursor) nodes.push(text.slice(cursor, range.start))
    nodes.push(
      createElement('strong', {
        className: 'search-highlight',
        text: text.slice(range.start, range.end),
      })
    )
    cursor = range.end
  }
  if (cursor < text.length) nodes.push(text.slice(cursor))
  return nodes
}

/**
 * build one result card for a grouped recording match.
 * @param {object} group ranked recording group
 * @param {string} query active search query for deep linking into Find
 * @returns {HTMLElement} the result article
 */
function renderResultCard(group, query) {
  const { recording, course, matchKind, matchLabel, snippet, timestamps, extraTimestampCount } =
    group
  const colorToken = course ? `var(--course-${course.color})` : 'var(--color-blue)'
  const recordingBase = `#/recording/${encodeURIComponent(recording.id)}`
  const queryParam = query ? `q=${encodeURIComponent(query)}` : ''
  const titleHref = queryParam ? `${recordingBase}?${queryParam}` : recordingBase

  const dot = createElement('span', { className: 'search-card-dot', 'aria-hidden': 'true' })
  dot.style.background = colorToken

  const titleLink = createElement('a', {
    className: 'search-card-title',
    href: titleHref,
    text: recording.title,
  })

  const metaItems = []
  if (course) {
    metaItems.push(
      dot,
      createElement('span', { className: 'search-card-course', text: course.code }),
      createElement('span', { className: 'search-card-sep', 'aria-hidden': 'true', text: '·' })
    )
  }
  metaItems.push(titleLink)

  const headerRow = createElement('div', { className: 'search-card-header' }, [
    createElement('div', { className: 'search-card-meta' }, metaItems),
    createElement('span', {
      className: `search-card-badge search-card-badge-${matchKind}`,
      text: matchLabel,
    }),
  ])

  const children = [headerRow]
  if (snippet?.text) {
    children.push(
      createElement('p', { className: 'search-card-snippet' }, renderHighlightedSnippet(snippet))
    )
  }

  if (timestamps.length > 0) {
    const chips = timestamps.map((seconds) => {
      const formatted = formatClock(seconds)
      const params = new URLSearchParams()
      params.set('t', String(seconds))
      if (query) params.set('q', query)
      return createElement(
        'a',
        {
          className: 'search-time-chip',
          href: `${recordingBase}?${params.toString()}`,
          'aria-label': `Play ${recording.title} from ${formatted}`,
        },
        [
          createIcon(playTrianglePaths, { size: 12, className: 'icon search-time-icon' }),
          createElement('span', { text: formatted }),
        ]
      )
    })
    if (extraTimestampCount > 0) {
      chips.push(
        createElement('span', {
          className: 'search-time-more',
          text: `+${extraTimestampCount} more`,
        })
      )
    }
    children.push(createElement('div', { className: 'search-card-times' }, chips))
  }

  const card = createElement('article', { className: 'search-card' }, children)
  card.style.setProperty('--search-stripe-color', colorToken)
  return card
}

const defaultServices = {
  listAllSegments,
  listNotes,
  listMoments,
  listSummaries,
  getAllPassages,
  createEmbeddingClient,
  threshold: defaultSemanticThreshold,
  now: () => new Date(),
}

/**
 * render the Search page with keyword and semantic results, scope chips, and URL state.
 * @param {object} _params unused route params
 * @param {{ courses: object[], recordings: object[], query?: Record<string, string>,
 *   navigate?: (hash: string) => void, services?: object }} context app data and search services
 * @returns {HTMLElement} the search page
 * @throws {TypeError} when courses or recordings is not an array
 */
export function renderSearch(
  _params,
  { courses, recordings, query = {}, navigate = navigateToHash, services = defaultServices }
) {
  if (!Array.isArray(courses) || !Array.isArray(recordings)) {
    throw new TypeError('renderSearch needs courses and recordings arrays')
  }

  const state = parseSearchParams(query)
  const page = createElement('section', { className: 'page page-search' })
  let hasLeft = false
  let embeddingClient = null

  /**
   * navigate to a new search URL with partial state updates.
   * @param {Partial<typeof state>} changes fields to update
   * @returns {void}
   */
  function updateRoute(changes) {
    navigate(buildSearchHash({ ...state, ...changes }))
  }

  setPageHooks(page, {
    onLeave() {
      hasLeft = true
      embeddingClient?.close()
      embeddingClient = null
    },
  })

  // empty query state: tell the student how to start searching
  if (state.q === '') {
    page.replaceChildren(
      createElement('h1', { className: 'search-heading', text: 'Search' }),
      createElement('p', { className: 'search-empty-message', text: emptyQueryMessage })
    )
    return page
  }

  const heading = createElement('h1', { className: 'search-heading', text: 'Searching…' })

  // Semantic switch using the shared accessible switch pattern
  const semanticSwitch = createElement(
    'button',
    {
      type: 'button',
      className: 'switch',
      role: 'switch',
      'aria-checked': String(state.isSemantic),
      'aria-labelledby': 'search-semantic-label',
    },
    [createElement('span', { className: 'switch-thumb', 'aria-hidden': 'true' })]
  )
  semanticSwitch.addEventListener('click', () => {
    updateRoute({ isSemantic: !state.isSemantic })
  })
  const semanticControl = createElement('div', { className: 'search-semantic' }, [
    createIcon(sparkleIconPaths, { size: 15, className: 'icon rail-card-icon-blue' }),
    createElement('span', { id: 'search-semantic-label', text: 'Semantic' }),
    semanticSwitch,
  ])

  // Sort select: Relevance or Newest
  const sortSelect = createElement(
    'select',
    { id: 'search-sort-select', className: 'search-sort-select' },
    [
      createElement('option', { value: 'relevance', text: 'Relevance' }),
      createElement('option', { value: 'newest', text: 'Newest' }),
    ]
  )
  sortSelect.value = state.sort
  sortSelect.addEventListener('change', () => {
    updateRoute({ sort: sortSelect.value === 'newest' ? 'newest' : 'relevance' })
  })
  const sortControl = createElement('div', { className: 'search-sort' }, [
    createElement('label', { for: 'search-sort-select', text: 'Sort:' }),
    sortSelect,
  ])

  const headerRow = createElement('div', { className: 'search-header' }, [
    heading,
    createElement('div', { className: 'search-controls' }, [semanticControl, sortControl]),
  ])

  // filter chips row: All, courses, divider, This semester, Has summary
  const allChip = createElement('button', {
    type: 'button',
    className: `chip search-chip search-chip-course${state.course === 'all' ? ' is-active' : ''}`,
    'aria-pressed': String(state.course === 'all'),
    text: 'All',
  })
  allChip.addEventListener('click', () => {
    rememberActivePill('search-course', filterRow, '.search-chip-course[aria-pressed="true"]')
    updateRoute({ course: 'all' })
  })

  const courseChips = courses.map((course) => {
    const isActive = state.course === course.id
    const dot = createElement('span', { className: 'search-chip-dot', 'aria-hidden': 'true' })
    dot.style.background = `var(--course-${course.color})`
    const chip = createElement(
      'button',
      {
        type: 'button',
        className: `chip search-chip search-chip-course${isActive ? ' is-active' : ''}`,
        'aria-pressed': String(isActive),
      },
      [dot, createElement('span', { text: course.code })]
    )
    chip.addEventListener('click', () => {
      rememberActivePill('search-course', filterRow, '.search-chip-course[aria-pressed="true"]')
      updateRoute({ course: isActive ? 'all' : course.id })
    })
    return chip
  })

  const semesterChip = createElement('button', {
    type: 'button',
    className: `chip search-chip${state.range === 'semester' ? ' is-active' : ''}`,
    'aria-pressed': String(state.range === 'semester'),
    text: 'This semester',
  })
  semesterChip.addEventListener('click', () =>
    updateRoute({ range: state.range === 'semester' ? 'all' : 'semester' })
  )

  const summaryChip = createElement('button', {
    type: 'button',
    className: `chip search-chip${state.onlyWithSummary ? ' is-active' : ''}`,
    'aria-pressed': String(state.onlyWithSummary),
    text: 'Has summary',
  })
  summaryChip.addEventListener('click', () =>
    updateRoute({ onlyWithSummary: !state.onlyWithSummary })
  )

  const filterRow = createElement(
    'div',
    { className: 'search-filters', role: 'group', 'aria-label': 'Filter results' },
    [
      allChip,
      ...courseChips,
      createElement('span', { className: 'search-filter-divider', 'aria-hidden': 'true' }),
      semesterChip,
      summaryChip,
    ]
  )

  const statusLine = createElement('p', { className: 'search-status', hidden: true })
  const resultsList = createElement('div', { className: 'search-results' })

  page.replaceChildren(headerRow, filterRow, statusLine, resultsList)

  /**
   * update the status banner for model loading or semantic errors.
   * @param {{ text?: string, isSpinner?: boolean, isError?: boolean } | null} info status details
   * @returns {void}
   */
  function setStatus(info) {
    if (!info) {
      statusLine.hidden = true
      statusLine.replaceChildren()
      return
    }
    statusLine.hidden = false
    statusLine.className = `search-status${info.isError ? ' search-status-error' : ''}`
    const items = []
    if (info.isSpinner) {
      items.push(createElement('span', { className: 'summary-spinner', 'aria-hidden': 'true' }))
    }
    items.push(createElement('span', { text: info.text }))
    statusLine.replaceChildren(...items)
  }

  /**
   * render ranked result cards or a helpful empty state with the best next action.
   * @param {{ groups: object[], totalHits: number }} ranked ranked groups and hit total
   * @param {{ shouldAnnounce?: boolean }} [options] whether to announce the count
   * @returns {void}
   */
  function drawResults(ranked, { shouldAnnounce = true } = {}) {
    const headingText = formatResultHeading(ranked.totalHits, ranked.groups.length)
    heading.textContent = headingText
    if (shouldAnnounce) announce(headingText)

    if (ranked.groups.length === 0) {
      const hasFilters =
        state.course !== 'all' || state.range === 'semester' || state.onlyWithSummary
      const actions = []
      if (hasFilters) {
        const clearButton = createElement('button', {
          type: 'button',
          className: 'button button-outline button-small',
          text: 'Clear filters',
        })
        clearButton.addEventListener('click', () =>
          updateRoute({ course: 'all', range: 'all', onlyWithSummary: false })
        )
        actions.push(clearButton)
      }
      if (!state.isSemantic) {
        const semanticButton = createElement('button', {
          type: 'button',
          className: 'button button-primary button-small',
          text: 'Turn on Semantic',
        })
        semanticButton.addEventListener('click', () => updateRoute({ isSemantic: true }))
        actions.push(semanticButton)
      }

      const emptyChildren = [
        createElement('p', {
          className: 'search-empty-title',
          text: `Nothing matched "${state.q}".`,
        }),
        createElement('p', {
          className: 'search-empty-hint',
          text: hasFilters
            ? 'Try clearing a filter, or check spelling.'
            : !state.isSemantic
              ? 'Turn on Semantic search to find related ideas, or check spelling.'
              : 'Check spelling or try a broader phrase.',
        }),
      ]
      if (actions.length > 0) {
        emptyChildren.push(createElement('div', { className: 'search-empty-actions' }, actions))
      }
      resultsList.replaceChildren(
        createElement('div', { className: 'search-empty' }, emptyChildren)
      )
      return
    }

    resultsList.replaceChildren(...ranked.groups.map((group) => renderResultCard(group, state.q)))
  }

  /**
   * run keyword search right away, then run semantic ranking when Semantic is enabled.
   * @returns {Promise<void>} resolves once keyword and optional semantic passes complete
   */
  async function runSearch() {
    let allSegments
    let allNotes
    let allMoments
    let allSummaries
    try {
      ;[allSegments, allNotes, allMoments, allSummaries] = await Promise.all([
        services.listAllSegments(),
        services.listNotes(),
        services.listMoments(),
        services.listSummaries(),
      ])
    } catch (error) {
      if (!hasLeft) {
        heading.textContent = 'Search'
        setStatus({ text: `Could not read your library: ${error.message}`, isError: true })
      }
      return
    }
    if (hasLeft) return

    // group live store records by recordingId
    const segmentsByRecording = new Map()
    for (const segment of allSegments) {
      const list = segmentsByRecording.get(segment.recordingId) ?? []
      list.push(segment)
      segmentsByRecording.set(segment.recordingId, list)
    }
    for (const list of segmentsByRecording.values()) {
      list.sort((first, second) => first.index - second.index)
    }
    const notesByRecording = new Map(allNotes.map((note) => [note.recordingId, note]))
    const momentsByRecording = new Map()
    for (const moment of allMoments) {
      const list = momentsByRecording.get(moment.recordingId) ?? []
      list.push(moment)
      momentsByRecording.set(moment.recordingId, list)
    }
    const summariesByRecording = new Map(
      allSummaries.map((summary) => [summary.recordingId, summary])
    )
    const summaryIds = new Set(summariesByRecording.keys())
    const now = services.now ? services.now() : new Date()

    const keywordHits = searchKeywordInLibrary({
      query: state.q,
      recordings,
      segmentsByRecording,
      notesByRecording,
      momentsByRecording,
      summariesByRecording,
    })

    const keywordRanked = rankSearchResults({
      recordings,
      courses,
      keywordHits,
      isSemantic: false,
      courseId: state.course,
      range: state.range,
      onlyWithSummary: state.onlyWithSummary,
      summaryIds,
      sort: state.sort,
      now,
    })
    drawResults(keywordRanked, { shouldAnnounce: !state.isSemantic })

    if (!state.isSemantic) return

    // run semantic half without blocking keyword results
    setStatus({ text: 'Searching by meaning…', isSpinner: true })
    try {
      const passages = await services.getAllPassages()
      if (hasLeft) return
      if (passages.length === 0) {
        setStatus(null)
        announce(formatResultHeading(keywordRanked.totalHits, keywordRanked.groups.length))
        return
      }
      embeddingClient = services.createEmbeddingClient()
      const [queryVector] = await embeddingClient.embed({
        texts: [state.q],
        onDownload: ({ fraction }) => {
          if (hasLeft) return
          const percent = Math.round(fraction * 100)
          setStatus({ text: `Loading search model · ${percent}%`, isSpinner: true })
        },
        onReady: () => {
          if (!hasLeft) setStatus({ text: 'Searching by meaning…', isSpinner: true })
        },
      })
      if (hasLeft) return
      setStatus(null)
      const hybridRanked = rankSearchResults({
        recordings,
        courses,
        keywordHits,
        passages,
        queryVector,
        isSemantic: true,
        threshold: services.threshold ?? defaultSemanticThreshold,
        courseId: state.course,
        range: state.range,
        onlyWithSummary: state.onlyWithSummary,
        summaryIds,
        sort: state.sort,
        now,
      })
      drawResults(hybridRanked, { shouldAnnounce: true })
    } catch (error) {
      if (hasLeft || error?.name === 'AbortError') return
      setStatus({
        text: `Semantic search is unavailable (${error.message}). Showing exact matches.`,
        isError: true,
      })
      announce(formatResultHeading(keywordRanked.totalHits, keywordRanked.groups.length))
    }
  }

  runSearch()
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() =>
      animateActivePill('search-course', filterRow, '.search-chip-course[aria-pressed="true"]')
    )
  }
  return page
}
