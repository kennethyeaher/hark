// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildSearchHash,
  emptyQueryMessage,
  parseSearchParams,
  renderSearch,
} from '../src/pages/search.js'
import { leavePage } from '../src/app/page-hooks.js'

const courses = [
  { id: 'hcim605', code: 'HCIM 605', color: 'indigo' },
  { id: 'inst630', code: 'INST 630', color: 'teal' },
]

const now = new Date(2026, 10, 15)

const recordings = [
  {
    id: 'week9',
    title: 'Week 9 · Thematic analysis',
    courseId: 'hcim605',
    recordedAt: new Date(2026, 9, 28),
    status: 'summarized',
    deletedAt: null,
  },
  {
    id: 'lecture17',
    title: 'Lecture 17 · Client-side ML',
    courseId: 'inst630',
    recordedAt: new Date(2026, 10, 12),
    status: 'transcribed',
    deletedAt: null,
  },
]

/**
 * build fake search services.
 * @param {object} [overrides] overrides
 * @returns {object} services and embedding client spy
 */
function createServices(overrides = {}) {
  const embeddingClient = {
    embed: vi.fn(async () => [new Float32Array([1, 0, 0])]),
    close: vi.fn(),
    ...overrides.embeddingClient,
  }
  return {
    embeddingClient,
    services: {
      listAllSegments: vi.fn(async () => [
        {
          id: 's0',
          recordingId: 'week9',
          index: 0,
          startSeconds: 724,
          text: 'So when we talk about thematic coding, the first pass is descriptive.',
        },
      ]),
      listNotes: vi.fn(async () => []),
      listMoments: vi.fn(async () => []),
      listSummaries: vi.fn(async () => [{ recordingId: 'week9', text: 'Summary.', keyPoints: [] }]),
      getAllPassages: vi.fn(async () => [
        {
          id: 'p1',
          recordingId: 'lecture17',
          kind: 'transcript',
          text: 'Running models directly in the browser.',
          startSeconds: 95,
          vector: new Float32Array([0.9, 0.43, 0]),
        },
      ]),
      createEmbeddingClient: vi.fn(() => embeddingClient),
      threshold: 0.4,
      now: () => now,
      ...overrides,
    },
  }
}

afterEach(() => {
  for (const page of document.querySelectorAll('.page-search')) leavePage(page)
  document.body.replaceChildren()
})

describe('search URL state', () => {
  it('round trips every query parameter cleanly', () => {
    const state = {
      q: 'thematic coding',
      course: 'hcim605',
      range: 'semester',
      onlyWithSummary: true,
      isSemantic: false,
      sort: 'newest',
    }
    const hash = buildSearchHash(state)
    const params = Object.fromEntries(new URLSearchParams(hash.split('?')[1]))
    expect(parseSearchParams(params)).toEqual(state)
    expect(buildSearchHash(parseSearchParams({ q: 'bias' }))).toBe('#/search?q=bias')
  })
})

describe('renderSearch', () => {
  it('shows guidance text when the query is empty', () => {
    const page = renderSearch({}, { courses, recordings, query: {} })
    expect(page.textContent).toContain(emptyQueryMessage)
  })

  it('shows keyword results immediately, reports model download progress, then adds semantic matches', async () => {
    let finishEmbed
    let reportDownload
    const { services, embeddingClient } = createServices({
      embeddingClient: {
        embed: vi.fn(
          ({ onDownload }) =>
            new Promise((resolve) => {
              reportDownload = onDownload
              finishEmbed = () => resolve([new Float32Array([1, 0, 0])])
            })
        ),
        close: vi.fn(),
      },
    })

    const page = renderSearch(
      {},
      { courses, recordings, query: { q: 'thematic coding' }, services, navigate: vi.fn() }
    )
    document.body.replaceChildren(page)

    // keyword result renders before MiniLM finishes
    await vi.waitFor(() => expect(page.querySelectorAll('.search-card')).toHaveLength(1))
    expect(page.querySelector('.search-highlight').textContent).toBe('thematic coding')
    expect(page.querySelector('.search-card-badge').textContent).toBe('Exact match')
    const timeChip = page.querySelector('.search-time-chip')
    expect(timeChip.getAttribute('href')).toBe('#/recording/week9?t=724&q=thematic+coding')
    expect(timeChip.getAttribute('aria-label')).toBe('Play Week 9 · Thematic analysis from 12:04')

    // model download progress shows while waiting
    await vi.waitFor(() => expect(reportDownload).toBeDefined())
    reportDownload({ fraction: 0.4, loadedBytes: 40, totalBytes: 100 })
    expect(page.querySelector('.search-status').textContent).toContain('Loading search model · 40%')

    // semantic result appends after embed resolves
    finishEmbed()
    await vi.waitFor(() => expect(page.querySelectorAll('.search-card')).toHaveLength(2))
    const badges = [...page.querySelectorAll('.search-card-badge')].map((el) => el.textContent)
    expect(badges).toEqual(['Exact match', 'Related'])

    // leaving closes the MiniLM worker
    leavePage(page)
    expect(embeddingClient.close).toHaveBeenCalledTimes(1)
  })

  it('keeps keyword results visible when semantic model loading fails', async () => {
    const { services } = createServices({
      embeddingClient: {
        embed: vi.fn(async () => {
          throw new Error('offline')
        }),
        close: vi.fn(),
      },
    })
    const page = renderSearch(
      {},
      { courses, recordings, query: { q: 'thematic coding' }, services, navigate: vi.fn() }
    )
    document.body.replaceChildren(page)

    await vi.waitFor(() =>
      expect(page.querySelector('.search-status').textContent).toContain(
        'Semantic search is unavailable'
      )
    )
    expect(page.querySelectorAll('.search-card')).toHaveLength(1)
  })

  it('updates URL parameters from chips, Semantic switch, and Sort select, and offers next steps on empty results', async () => {
    const navigate = vi.fn()
    const { services } = createServices()
    const page = renderSearch(
      {},
      {
        courses,
        recordings,
        query: { q: 'unmatched phrase', mode: 'keyword', course: 'hcim605' },
        services,
        navigate,
      }
    )
    document.body.replaceChildren(page)

    await vi.waitFor(() => expect(page.querySelector('.search-empty')).not.toBeNull())
    expect(page.textContent).toContain('Nothing matched "unmatched phrase".')

    // toggle Semantic switch
    const switchButton = page.querySelector('[role="switch"]')
    expect(switchButton.getAttribute('aria-checked')).toBe('false')
    switchButton.click()
    expect(navigate).toHaveBeenLastCalledWith('#/search?q=unmatched+phrase&course=hcim605')

    // change Sort select
    const sortSelect = page.querySelector('.search-sort-select')
    sortSelect.value = 'newest'
    sortSelect.dispatchEvent(new Event('change'))
    expect(navigate).toHaveBeenLastCalledWith(
      '#/search?q=unmatched+phrase&course=hcim605&mode=keyword&sort=newest'
    )

    // Clear filters button inside empty state
    const clearButton = [...page.querySelectorAll('.search-empty button')].find(
      (button) => button.textContent === 'Clear filters'
    )
    clearButton.click()
    expect(navigate).toHaveBeenLastCalledWith('#/search?q=unmatched+phrase&mode=keyword')
  })
})
