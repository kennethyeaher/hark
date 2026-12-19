// keeps a summary tied to its lecture: drops sentences that name people, places, or years the
// transcript never mentions, and fills a short summary from the chunk summaries

import { countWords } from './chunks.js'
import { extractSentences, wordOverlap } from './key-points.js'

/** the shortest summary a full lecture should get, in words */
export const minSummaryWords = 100

/** a year from 1500 to 2099, the kind a news trained model likes to invent */
const yearPattern = /^(1[5-9]|20)\d\d$/

/** words that open a sentence which leans on the one before it, so it reads badly on its own */
const dependentOpeners = new Set(['he', 'she', 'it', 'they', 'this', 'that', 'these', 'those'])

/**
 * split text into plain word tokens, keeping their case.
 * @param {string} text any text
 * @returns {string[]} runs of letters and digits, with apostrophes inside a word kept
 */
function readTokens(text) {
  return text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) ?? []
}

/**
 * collect every word of a transcript in lowercase, for checking a summary against it.
 * @param {string} text the transcript text
 * @returns {Set<string>} the lowercase words
 * @throws {TypeError} when text is not a string
 */
export function collectSourceWords(text) {
  if (typeof text !== 'string') {
    throw new TypeError(`collectSourceWords needs a string, got ${String(text)}`)
  }
  return new Set(readTokens(text).map((token) => token.toLowerCase()))
}

/**
 * list the names and years in a sentence that the transcript never uses. a name is a
 * capitalized word that does not open the sentence, or one that opens it right before another
 * capitalized word, as in `John Sutter says`.
 * @param {string} sentence one summary sentence
 * @param {Set<string>} sourceWords lowercase words of the transcript
 * @returns {string[]} the unsupported names and years, as written
 * @throws {TypeError} when sourceWords is not a Set
 */
export function findUnsupportedTerms(sentence, sourceWords) {
  if (!(sourceWords instanceof Set)) {
    throw new TypeError('findUnsupportedTerms needs the transcript words as a Set')
  }
  const tokens = readTokens(typeof sentence === 'string' ? sentence : '')
  const isCapitalized = (token) => /^\p{Lu}\p{Ll}/u.test(token)
  return tokens.filter((token, index) => {
    const isName = isCapitalized(token) && (index > 0 || isCapitalized(tokens[1] ?? ''))
    if (!isName && !yearPattern.test(token)) return false
    return !sourceWords.has(token.toLowerCase())
  })
}

/**
 * remove the sentences of a summary that name something the transcript does not.
 * @param {string} text summary text
 * @param {Set<string>} sourceWords lowercase words of the transcript
 * @returns {{ text: string, dropped: string[] }} the kept sentences joined, and the removed ones
 */
export function dropUnsupportedSentences(text, sourceWords) {
  const kept = []
  const dropped = []
  for (const sentence of extractSentences(text)) {
    if (findUnsupportedTerms(sentence, sourceWords).length > 0) dropped.push(sentence)
    else kept.push(sentence)
  }
  return { text: kept.join(' '), dropped }
}

/**
 * bring a short summary up to the minimum with sentences the model already wrote for single
 * chunks. sentences are taken in lecture order, ones that stand on their own first, and a
 * sentence is skipped when it repeats the summary or would pass the ceiling. nothing is
 * invented, so a lecture with too little to say stays short.
 * @param {string} text the summary so far
 * @param {string[]} chunkSummaries summary text for each chunk, in lecture order
 * @param {{ minWords?: number, maxWords?: number, duplicateThreshold?: number }} [options]
 *   the word floor and ceiling, and the overlap above which a sentence counts as a repeat
 * @returns {string} the summary, extended when it was short
 * @throws {TypeError} when chunkSummaries is not an array
 * @throws {RangeError} when minWords is above maxWords
 */
export function fillShortSummary(
  text,
  chunkSummaries,
  { minWords = minSummaryWords, maxWords = 150, duplicateThreshold = 0.6 } = {}
) {
  if (!Array.isArray(chunkSummaries)) {
    throw new TypeError(`fillShortSummary needs an array of summaries, got ${chunkSummaries}`)
  }
  if (minWords > maxWords) {
    throw new RangeError(`minWords ${minWords} cannot be above maxWords ${maxWords}`)
  }
  const sentences = extractSentences(text)
  let words = countWords(sentences.join(' '))
  if (words >= minWords) return sentences.join(' ')

  const candidates = chunkSummaries
    .flatMap((summary) => extractSentences(summary))
    .filter((sentence) => /[.!?]$/.test(sentence) && countWords(sentence) >= 4)
  const opensAlone = (sentence) =>
    !dependentOpeners.has((readTokens(sentence)[0] ?? '').toLowerCase())

  // two passes: sentences that stand on their own, then the rest only if still short
  for (const pool of [candidates.filter(opensAlone), candidates]) {
    for (const sentence of pool) {
      if (words >= minWords) break
      const sentenceWords = countWords(sentence)
      if (words + sentenceWords > maxWords) continue
      if (sentences.some((kept) => wordOverlap(sentence, kept) > duplicateThreshold)) continue
      sentences.push(sentence)
      words += sentenceWords
    }
  }
  return sentences.join(' ')
}
