import { describe, expect, it } from 'vitest'
import {
  buildMomentPassages,
  buildNotePassages,
  buildSummaryPassages,
  buildTranscriptPassages,
} from '../../src/search/passages.js'

/**
 * build a string with a given number of words.
 * @param {number} count number of words
 * @param {string} [prefix] prefix
 * @returns {string} space joined words
 */
function makeWords(count, prefix = 'w') {
  return Array.from({ length: count }, (_, index) => `${prefix}${index}`).join(' ')
}

describe('passage builders', () => {
  it('groups transcript segments up to about 60 words and keeps the first start time', () => {
    const segments = [
      { startSeconds: 10, text: makeWords(35, 'a') },
      { startSeconds: 25, text: makeWords(20, 'b') },
      { startSeconds: 40, text: makeWords(30, 'c') },
    ]
    const passages = buildTranscriptPassages('r1', segments, 60)
    expect(passages).toHaveLength(2)
    expect(passages[0]).toMatchObject({
      recordingId: 'r1',
      kind: 'transcript',
      startSeconds: 10,
    })
    expect(passages[1]).toMatchObject({
      recordingId: 'r1',
      kind: 'transcript',
      startSeconds: 40,
    })
  })

  it('splits notes on blank lines and bullets with null startSeconds', () => {
    const body =
      'First paragraph line one\nline two\n\n- Bullet one\n* Bullet two\n\nClosing thought'
    const passages = buildNotePassages('r1', body)
    expect(passages.map((item) => item.text)).toEqual([
      'First paragraph line one line two',
      'Bullet one',
      'Bullet two',
      'Closing thought',
    ])
    expect(passages.every((item) => item.kind === 'note' && item.startSeconds === null)).toBe(true)
    expect(buildNotePassages('r1', '   ')).toEqual([])
  })

  it('creates one passage per moment label with its timestamp', () => {
    const passages = buildMomentPassages('r1', [
      { id: 'm1', label: 'Exam hint', atSeconds: 120 },
      { id: 'm2', label: '  ', atSeconds: 150 },
    ])
    expect(passages).toEqual([
      {
        id: 'r1:moment:m1',
        recordingId: 'r1',
        kind: 'moment',
        text: 'Exam hint',
        startSeconds: 120,
      },
    ])
  })

  it('creates one summary passage combining summary text and key points', () => {
    const passages = buildSummaryPassages('r1', {
      text: 'Main lecture summary.',
      keyPoints: [
        { text: 'First point.', isChecked: true },
        { text: 'Second point.', isChecked: false },
      ],
    })
    expect(passages).toEqual([
      {
        id: 'r1:summary:0',
        recordingId: 'r1',
        kind: 'summary',
        text: 'Main lecture summary. First point. Second point.',
        startSeconds: null,
      },
    ])
    expect(buildSummaryPassages('r1', null)).toEqual([])
  })
})
