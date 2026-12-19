import { describe, expect, it } from 'vitest'
import {
  collectSourceWords,
  dropUnsupportedSentences,
  fillShortSummary,
  findUnsupportedTerms,
  minSummaryWords,
} from '../../src/summary/grounding.js'
import { countWords } from '../../src/summary/chunks.js'

const transcript =
  'Today we cover thematic analysis. Braun and Clarke describe six phases. In 2006 they wrote ' +
  "the paper most people cite. Don't skip the memo step."
const sourceWords = collectSourceWords(transcript)

/**
 * build a sentence of a given length that shares no words with other sentences.
 * @param {string} label a word unique to this sentence
 * @param {number} count how many words the sentence has
 * @returns {string} the sentence
 */
function makeSentence(label, count) {
  const words = Array.from({ length: count - 1 }, (_, index) => `${label}${index}`)
  return `Point ${words.join(' ')}.`
}

describe('collectSourceWords', () => {
  it('lowercases every word and keeps contractions whole', () => {
    expect(sourceWords.has('braun')).toBe(true)
    expect(sourceWords.has('2006')).toBe(true)
    expect(sourceWords.has("don't")).toBe(true)
    expect(sourceWords.has('Braun')).toBe(false)
  })

  it('rejects anything but a string', () => {
    expect(() => collectSourceWords(null)).toThrow(TypeError)
  })
})

describe('findUnsupportedTerms', () => {
  it('finds a name the transcript never mentions', () => {
    expect(findUnsupportedTerms('The method is clear, says John Sutter.', sourceWords)).toEqual([
      'John',
      'Sutter',
    ])
  })

  it('checks a name that opens the sentence when another capitalized word follows', () => {
    expect(findUnsupportedTerms('John Sutter says the method is clear.', sourceWords)).toEqual([
      'John',
      'Sutter',
    ])
  })

  it('leaves an ordinary capitalized first word alone', () => {
    expect(findUnsupportedTerms('Students skip the memo step.', sourceWords)).toEqual([])
  })

  it('accepts names and years the transcript does use', () => {
    expect(
      findUnsupportedTerms('The paper by Braun and Clarke is from 2006.', sourceWords)
    ).toEqual([])
  })

  it('finds a year the transcript never mentions and ignores other numbers', () => {
    expect(findUnsupportedTerms('It was published in 2015.', sourceWords)).toEqual(['2015'])
    expect(findUnsupportedTerms('There are 6 phases.', sourceWords)).toEqual([])
  })

  it('rejects words that are not a Set', () => {
    expect(() => findUnsupportedTerms('A sentence.', ['a'])).toThrow(TypeError)
  })
})

describe('dropUnsupportedSentences', () => {
  it('removes only the sentences with unsupported names and reports them', () => {
    const result = dropUnsupportedSentences(
      'John Sutter says analysis is hard. Braun and Clarke describe six phases. It was published in September 2015.',
      sourceWords
    )
    expect(result.text).toBe('Braun and Clarke describe six phases.')
    expect(result.dropped).toEqual([
      'John Sutter says analysis is hard.',
      'It was published in September 2015.',
    ])
  })

  it('returns empty text for an empty summary', () => {
    expect(dropUnsupportedSentences('', sourceWords)).toEqual({ text: '', dropped: [] })
  })
})

describe('fillShortSummary', () => {
  it('leaves a summary at or over the floor alone', () => {
    const text = makeSentence('alpha', minSummaryWords)
    expect(fillShortSummary(text, [makeSentence('beta', 20)])).toBe(text)
  })

  it('adds chunk sentences in lecture order until the floor is reached', () => {
    const text = makeSentence('alpha', 70)
    const chunks = [makeSentence('beta', 20), makeSentence('gamma', 20), makeSentence('delta', 20)]
    const filled = fillShortSummary(text, chunks)
    expect(filled).toBe(`${text} ${chunks[0]} ${chunks[1]}`)
    expect(countWords(filled)).toBe(110)
  })

  it('skips a sentence that repeats the summary or would pass the ceiling', () => {
    const text = makeSentence('alpha', 70)
    const repeat = makeSentence('alpha', 20)
    const tooLong = makeSentence('beta', 90)
    const fits = makeSentence('gamma', 40)
    const filled = fillShortSummary(text, [repeat, tooLong, fits])
    expect(filled).toBe(`${text} ${fits}`)
    expect(countWords(filled)).toBeLessThanOrEqual(150)
  })

  it('takes sentences that stand on their own before ones that open with a pronoun', () => {
    const text = makeSentence('alpha', 80)
    const dependent = 'He argues that the second reading matters most of all here.'
    const standalone = makeSentence('beta', 25)
    expect(fillShortSummary(text, [dependent, standalone])).toBe(`${text} ${standalone}`)
    expect(fillShortSummary(text, [dependent], { minWords: 85 })).toBe(`${text} ${dependent}`)
  })

  it('ignores fragments and very short sentences', () => {
    const text = makeSentence('alpha', 80)
    expect(fillShortSummary(text, ['Dr. Yes it is. An unfinished thought without an end'])).toBe(
      text
    )
  })

  it('stays short when the chunks have nothing more to add', () => {
    const text = makeSentence('alpha', 40)
    expect(fillShortSummary(text, [])).toBe(text)
  })

  it('rejects bad input', () => {
    expect(() => fillShortSummary('Text.', null)).toThrow(TypeError)
    expect(() => fillShortSummary('Text.', [], { minWords: 200, maxWords: 150 })).toThrow(
      RangeError
    )
  })
})
