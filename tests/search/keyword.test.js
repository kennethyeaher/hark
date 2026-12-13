import { describe, expect, it } from 'vitest'
import { buildSnippet, findPhraseRanges, searchKeywordInLibrary } from '../../src/search/keyword.js'

describe('findPhraseRanges', () => {
  it('matches phrases ignoring case and accents and returns exact original indices', () => {
    const text = 'We met at the Café to review the résumé and another cafe note.'
    const cafeRanges = findPhraseRanges(text, 'cafe')
    expect(cafeRanges.map((range) => text.slice(range.start, range.end))).toEqual(['Café', 'cafe'])

    const resumeRanges = findPhraseRanges(text, 'RESUME')
    expect(resumeRanges.map((range) => text.slice(range.start, range.end))).toEqual(['résumé'])
  })

  it('returns empty for blank queries', () => {
    expect(findPhraseRanges('Hello world', '   ')).toEqual([])
  })
})

describe('buildSnippet', () => {
  it('centers around the first match with ellipses and remaps highlight ranges', () => {
    const words = Array.from({ length: 50 }, (_, index) =>
      index === 25 ? 'thematic' : `word${index}`
    )
    const text = words.join(' ')
    const ranges = findPhraseRanges(text, 'thematic')
    const snippet = buildSnippet(text, ranges, 11)
    expect(snippet.text.startsWith('… ')).toBe(true)
    expect(snippet.text.endsWith(' …')).toBe(true)
    expect(snippet.ranges).toHaveLength(1)
    expect(snippet.text.slice(snippet.ranges[0].start, snippet.ranges[0].end)).toBe('thematic')
  })
})

describe('searchKeywordInLibrary', () => {
  it('searches transcripts, notes, moment labels, and summaries across active recordings', () => {
    const recordings = [
      { id: 'r1', deletedAt: null },
      { id: 'r2', deletedAt: null },
      { id: 'r3', deletedAt: new Date() },
    ]
    const hits = searchKeywordInLibrary({
      query: 'coding',
      recordings,
      segmentsByRecording: new Map([
        ['r1', [{ startSeconds: 120, text: 'Open coding starts with reading.' }]],
        ['r3', [{ startSeconds: 0, text: 'Trashed coding lecture.' }]],
      ]),
      momentsByRecording: new Map([['r1', [{ atSeconds: 200, label: 'Coding example' }]]]),
      notesByRecording: new Map([['r2', { body: 'Review coding rubric before Friday.' }]]),
      summariesByRecording: new Map([
        [
          'r2',
          { text: 'Overview of qualitative work.', keyPoints: [{ text: 'Check coding memos.' }] },
        ],
      ]),
    })

    expect([...hits.keys()].sort()).toEqual(['r1', 'r2'])
    expect(hits.get('r1').hitCount).toBe(2)
    expect(hits.get('r1').timestamps).toEqual([120, 200])
    expect(hits.get('r2').hitCount).toBe(2)
    expect(hits.get('r2').timestamps).toEqual([])
  })
})
