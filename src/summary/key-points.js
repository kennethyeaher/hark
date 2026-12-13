// pick 3 to 5 concise, non duplicate key points spread across chunk summaries

import { countWords } from './chunks.js'

/** word overlap ceiling above which two candidate sentences count as near duplicates */
export const defaultDuplicateThreshold = 0.6

/**
 * split a block of text into clean individual sentences.
 * @param {string} text summary text
 * @returns {string[]} trimmed non empty sentences
 */
export function extractSentences(text) {
  if (typeof text !== 'string') return []
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (cleaned === '') return []
  return cleaned
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0)
}

/**
 * turn a sentence into a set of normalized lowercase words for duplicate checks.
 * @param {string} sentence sentence text
 * @returns {Set<string>} normalized word tokens
 */
function wordSet(sentence) {
  const tokens = sentence
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0)
  return new Set(tokens)
}

/**
 * measure how much of the shorter sentence's vocabulary also appears in the other sentence.
 * returns a number from 0 to 1.
 * @param {string} first first sentence
 * @param {string} second second sentence
 * @returns {number} overlap ratio
 */
export function wordOverlap(first, second) {
  const firstWords = wordSet(first)
  const secondWords = wordSet(second)
  const smallest = Math.min(firstWords.size, secondWords.size)
  if (smallest === 0) return 0
  let shared = 0
  for (const word of firstWords) {
    if (secondWords.has(word)) shared += 1
  }
  return shared / smallest
}

/**
 * check whether a candidate sentence is too close to any already chosen sentence.
 * @param {string} candidate sentence under consideration
 * @param {Array<{ text: string }>} chosen already chosen items
 * @param {number} threshold overlap ceiling
 * @returns {boolean} true when candidate overlaps above the threshold
 */
function isNearDuplicate(candidate, chosen, threshold) {
  return chosen.some((item) => wordOverlap(candidate, item.text) > threshold)
}

/**
 * rank a candidate sentence so concise sentences of 14 words or fewer win over long ones.
 * lower score is better.
 * @param {{ wordCount: number }} candidate sentence candidate
 * @param {number} maxPreferredWords preferred word ceiling
 * @returns {number} rank score
 */
function candidateScore(candidate, maxPreferredWords) {
  if (candidate.wordCount < 4) return 1000 + (4 - candidate.wordCount)
  if (candidate.wordCount <= maxPreferredWords) return Math.abs(candidate.wordCount - 10)
  return 100 + (candidate.wordCount - maxPreferredWords)
}

/**
 * choose 3 to 5 short key point sentences from chunk summaries, spread across the lecture
 * with near duplicates dropped.
 * @param {string[]} chunkSummaries summary text for each chunk, in lecture order
 * @param {{ minCount?: number, maxCount?: number, maxPreferredWords?: number,
 *   duplicateThreshold?: number }} [options] selection bounds
 * @returns {string[]} key point sentences in lecture order
 * @throws {TypeError} when chunkSummaries is not an array
 */
export function pickKeyPoints(
  chunkSummaries,
  {
    minCount = 3,
    maxCount = 5,
    maxPreferredWords = 14,
    duplicateThreshold = defaultDuplicateThreshold,
  } = {}
) {
  if (!Array.isArray(chunkSummaries)) {
    throw new TypeError(`pickKeyPoints needs an array of summaries, got ${String(chunkSummaries)}`)
  }

  // gather every complete sentence with its lecture position, falling back to fragments only if needed
  const candidates = []
  chunkSummaries.forEach((summary, chunkIndex) => {
    const sentences = extractSentences(summary)
    const complete = sentences.filter((sentence) => /[.!?]$/.test(sentence))
    const chosenSentences = complete.length > 0 ? complete : sentences
    chosenSentences.forEach((sentence, sentenceIndex) => {
      candidates.push({
        text: sentence,
        chunkIndex,
        sentenceIndex,
        wordCount: countWords(sentence),
      })
    })
  })
  if (candidates.length === 0) return []

  const chunkCount = chunkSummaries.length
  const targetBuckets = Math.min(maxCount, chunkCount)
  const chosen = []

  // first pass: take the best unique sentence from evenly spread buckets across the lecture
  for (let bucket = 0; bucket < targetBuckets; bucket += 1) {
    const startChunk = Math.floor((bucket * chunkCount) / targetBuckets)
    const endChunk = Math.max(
      startChunk + 1,
      Math.floor(((bucket + 1) * chunkCount) / targetBuckets)
    )
    const pool = candidates
      .filter((item) => item.chunkIndex >= startChunk && item.chunkIndex < endChunk)
      .sort(
        (first, second) =>
          candidateScore(first, maxPreferredWords) - candidateScore(second, maxPreferredWords)
      )
    const pick = pool.find((item) => !isNearDuplicate(item.text, chosen, duplicateThreshold))
    if (pick) chosen.push(pick)
  }

  // second pass: fill up to minCount (or up to maxCount for single chunk lectures) from remaining
  const desired = Math.min(maxCount, Math.max(minCount, chosen.length))
  if (chosen.length < desired) {
    const remaining = candidates
      .filter((item) => !chosen.includes(item))
      .sort(
        (first, second) =>
          candidateScore(first, maxPreferredWords) - candidateScore(second, maxPreferredWords)
      )
    for (const item of remaining) {
      if (chosen.length >= desired) break
      if (!isNearDuplicate(item.text, chosen, duplicateThreshold)) {
        chosen.push(item)
      }
    }
  }

  // keep lecture order so checkboxes follow the flow of the recording
  chosen.sort(
    (first, second) =>
      first.chunkIndex - second.chunkIndex || first.sentenceIndex - second.sentenceIndex
  )
  return chosen.map((item) => item.text)
}
