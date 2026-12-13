import { describe, expect, it } from 'vitest'
import { rankSearchResults } from '../../src/search/rank.js'

const courses = [
  { id: 'hcim605', code: 'HCIM 605', color: 'indigo' },
  { id: 'inst630', code: 'INST 630', color: 'teal' },
]

const now = new Date(2026, 10, 15)

const recordings = [
  {
    id: 'r1',
    title: 'Week 9 · Thematic analysis',
    courseId: 'hcim605',
    recordedAt: new Date(2026, 9, 28),
    status: 'summarized',
    deletedAt: null,
  },
  {
    id: 'r2',
    title: 'Lecture 12 · Qualitative coding',
    courseId: 'inst630',
    recordedAt: new Date(2026, 10, 10),
    status: 'transcribed',
    deletedAt: null,
  },
  {
    id: 'r3',
    title: 'Spring archive lecture',
    courseId: 'hcim605',
    recordedAt: new Date(2026, 2, 10),
    status: 'summarized',
    deletedAt: null,
  },
]

describe('rankSearchResults', () => {
  it('ranks keyword hits ahead of a higher cosine semantic hit and caps visible timestamps at 3', () => {
    const keywordHits = new Map([
      [
        'r1',
        {
          hitCount: 1,
          snippet: { text: 'Exact match snippet.', ranges: [{ start: 0, end: 5 }] },
          timestamps: [600, 120, 300, 480, 120.4],
        },
      ],
    ])
    const passages = [
      {
        id: 'p1',
        recordingId: 'r2',
        kind: 'transcript',
        text: 'Very similar concept passage.',
        startSeconds: 45,
        vector: new Float32Array([1, 0, 0]),
      },
      {
        id: 'p2',
        recordingId: 'r3',
        kind: 'transcript',
        text: 'Below threshold passage.',
        startSeconds: 10,
        vector: new Float32Array([0.1, 0.99, 0]),
      },
    ]

    const { groups, totalHits } = rankSearchResults({
      recordings,
      courses,
      keywordHits,
      passages,
      queryVector: new Float32Array([1, 0, 0]),
      isSemantic: true,
      threshold: 0.4,
      now,
    })

    expect(groups.map((group) => group.recording.id)).toEqual(['r1', 'r2'])
    expect(groups[0].matchLabel).toBe('Exact match')
    expect(groups[0].timestamps).toEqual([120, 300, 480])
    expect(groups[0].extraTimestampCount).toBe(1)
    expect(groups[1].matchLabel).toBe('Related')
    expect(groups[1].bestScore).toBeCloseTo(1, 5)
    expect(totalHits).toBe(2)
  })

  it('omits meaning only hits when semantic mode is off', () => {
    const { groups } = rankSearchResults({
      recordings,
      courses,
      keywordHits: new Map(),
      passages: [
        {
          id: 'p1',
          recordingId: 'r2',
          kind: 'transcript',
          text: 'Similar passage.',
          startSeconds: 45,
          vector: new Float32Array([1, 0, 0]),
        },
      ],
      queryVector: new Float32Array([1, 0, 0]),
      isSemantic: false,
      now,
    })
    expect(groups).toEqual([])
  })

  it('applies course, semester, and summary filters and supports newest sort', () => {
    const keywordHits = new Map([
      ['r1', { hitCount: 3, snippet: { text: 'R1', ranges: [] }, timestamps: [] }],
      ['r2', { hitCount: 1, snippet: { text: 'R2', ranges: [] }, timestamps: [] }],
      ['r3', { hitCount: 2, snippet: { text: 'R3', ranges: [] }, timestamps: [] }],
    ])

    const byNewest = rankSearchResults({
      recordings,
      courses,
      keywordHits,
      sort: 'newest',
      now,
    })
    expect(byNewest.groups.map((group) => group.recording.id)).toEqual(['r2', 'r1', 'r3'])

    const filtered = rankSearchResults({
      recordings,
      courses,
      keywordHits,
      courseId: 'hcim605',
      range: 'semester',
      onlyWithSummary: true,
      now,
    })
    expect(filtered.groups.map((group) => group.recording.id)).toEqual(['r1'])

    const empty = rankSearchResults({
      recordings,
      courses,
      keywordHits,
      courseId: 'inst630',
      onlyWithSummary: true,
      now,
    })
    expect(empty.groups).toEqual([])
    expect(empty.totalHits).toBe(0)
  })
})
