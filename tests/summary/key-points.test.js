import { describe, expect, it } from 'vitest'
import { extractSentences, pickKeyPoints, wordOverlap } from '../../src/summary/key-points.js'

describe('extractSentences and wordOverlap', () => {
  it('splits sentences cleanly and measures vocabulary overlap', () => {
    expect(extractSentences('First point. Second point! Third?')).toEqual([
      'First point.',
      'Second point!',
      'Third?',
    ])
    expect(wordOverlap('Open coding labels raw data.', 'Open coding labels raw data.')).toBe(1)
    expect(wordOverlap('Alpha beta gamma.', 'Delta epsilon zeta.')).toBe(0)
  })
})

describe('pickKeyPoints', () => {
  it('picks 3 to 5 concise sentences spread across the lecture in order', () => {
    const chunkSummaries = [
      'Open coding starts with line by line reading. This is a much longer explanatory sentence that goes on and on past fourteen words to describe every detail of the opening exercise.',
      'Researchers group related codes into candidate themes. Later meetings check those groups.',
      'Reflexive thematic analysis treats the researcher as active. Keep memos after each coding session.',
      'Review themes against the full dataset before naming them. Drop themes that lack evidence.',
      'Write the report with vivid quotes tied to each theme. End with clear study limits.',
    ]
    const points = pickKeyPoints(chunkSummaries)
    expect(points.length).toBeGreaterThanOrEqual(3)
    expect(points.length).toBeLessThanOrEqual(5)
    // first point comes from chunk 0 and prefers the concise sentence; last comes from the final chunk
    expect(points[0]).toBe('Open coding starts with line by line reading.')
    expect(chunkSummaries[4]).toContain(points[points.length - 1])
  })

  it('drops near duplicate candidates above the overlap threshold', () => {
    const chunkSummaries = [
      'Open coding labels raw interview transcripts.',
      'Open coding labels raw interview transcripts carefully.',
      'Themes combine related codes into patterns.',
      'Member checking validates themes with participants.',
    ]
    const points = pickKeyPoints(chunkSummaries)
    const codingPoints = points.filter((point) => point.includes('Open coding'))
    expect(codingPoints).toHaveLength(1)
    expect(points).toContain('Themes combine related codes into patterns.')
    expect(points).toContain('Member checking validates themes with participants.')
  })

  it('returns an empty list when given no usable sentences and validates input', () => {
    expect(pickKeyPoints([])).toEqual([])
    expect(pickKeyPoints(['   '])).toEqual([])
    expect(() => pickKeyPoints('nope')).toThrow(TypeError)
  })
})
