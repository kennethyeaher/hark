import { describe, expect, it } from 'vitest'
import { countWords, defaultChunkWords, splitIntoChunks } from '../../src/summary/chunks.js'

/**
 * build a string with a given number of words.
 * @param {number} count word count
 * @param {string} [prefix] word prefix
 * @returns {string} space joined words
 */
function makeWords(count, prefix = 'word') {
  return Array.from({ length: count }, (_, index) => `${prefix}${index}`).join(' ')
}

describe('countWords', () => {
  it('counts whitespace separated words and returns 0 for blank text', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('   \n\t  ')).toBe(0)
    expect(countWords('one two   three')).toBe(3)
  })

  it('rejects non string input', () => {
    expect(() => countWords(null)).toThrow(TypeError)
  })
})

describe('splitIntoChunks', () => {
  it('groups consecutive segments up to the word limit and keeps the first start time', () => {
    const segments = [
      { startSeconds: 12, text: makeWords(4, 'a') },
      { startSeconds: 20, text: makeWords(5, 'b') },
      { startSeconds: 35, text: makeWords(4, 'c') },
      { startSeconds: 50, text: makeWords(3, 'd') },
    ]
    const chunks = splitIntoChunks(segments, 10)
    expect(chunks).toHaveLength(2)
    expect(chunks[0].startSeconds).toBe(12)
    expect(chunks[0].wordCount).toBe(9)
    expect(chunks[1].startSeconds).toBe(35)
    expect(chunks[1].wordCount).toBe(7)
  })

  it('keeps a single oversized segment whole instead of splitting inside it', () => {
    const segments = [
      { startSeconds: 0, text: makeWords(15, 'big') },
      { startSeconds: 40, text: makeWords(3, 'small') },
    ]
    const chunks = splitIntoChunks(segments, 10)
    expect(chunks).toHaveLength(2)
    expect(chunks[0].wordCount).toBe(15)
    expect(chunks[1].startSeconds).toBe(40)
  })

  it('skips blank segments and returns an empty list for an empty transcript', () => {
    expect(splitIntoChunks([])).toEqual([])
    expect(splitIntoChunks([{ startSeconds: 0, text: '   ' }])).toEqual([])
    expect(defaultChunkWords).toBe(700)
  })

  it('validates arguments', () => {
    expect(() => splitIntoChunks('not an array')).toThrow(TypeError)
    expect(() => splitIntoChunks([], 0)).toThrow(RangeError)
  })
})
