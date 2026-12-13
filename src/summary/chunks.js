// split a transcript into word limited chunks along segment boundaries for summarization

/** default word budget for one map chunk */
export const defaultChunkWords = 700

/**
 * count whitespace separated words in a string.
 * @param {unknown} text text to count
 * @returns {number} word count, or 0 for empty text
 * @throws {TypeError} when text is not a string
 */
export function countWords(text) {
  if (typeof text !== 'string') {
    throw new TypeError(`countWords needs a string, got ${String(text)}`)
  }
  const trimmed = text.trim()
  if (trimmed === '') return 0
  return trimmed.split(/\s+/).length
}

/**
 * group consecutive transcript segments into chunks of about maxWords words without cutting
 * inside a segment. each chunk keeps the start time of its first segment.
 * @param {Array<{ text: string, startSeconds: number }>} segments transcript segments in order
 * @param {number} [maxWords] soft word ceiling for each chunk
 * @returns {Array<{ text: string, startSeconds: number, wordCount: number }>} the chunks
 * @throws {TypeError} when segments is not an array
 * @throws {RangeError} when maxWords is not a positive integer
 */
export function splitIntoChunks(segments, maxWords = defaultChunkWords) {
  if (!Array.isArray(segments)) {
    throw new TypeError(`splitIntoChunks needs an array of segments, got ${String(segments)}`)
  }
  if (!Number.isInteger(maxWords) || maxWords < 1) {
    throw new RangeError(`maxWords must be a positive integer, got ${String(maxWords)}`)
  }

  const chunks = []
  let currentTexts = []
  let currentWords = 0
  let currentStart = 0

  for (const segment of segments) {
    const text = typeof segment?.text === 'string' ? segment.text.trim() : ''
    if (text === '') continue
    const words = countWords(text)
    const startSeconds =
      typeof segment.startSeconds === 'number' && Number.isFinite(segment.startSeconds)
        ? segment.startSeconds
        : 0

    // flush before adding this segment when it would push a non empty chunk over the budget
    if (currentTexts.length > 0 && currentWords + words > maxWords) {
      chunks.push({
        text: currentTexts.join(' '),
        startSeconds: currentStart,
        wordCount: currentWords,
      })
      currentTexts = []
      currentWords = 0
    }

    if (currentTexts.length === 0) currentStart = startSeconds
    currentTexts.push(text)
    currentWords += words
  }

  if (currentTexts.length > 0) {
    chunks.push({
      text: currentTexts.join(' '),
      startSeconds: currentStart,
      wordCount: currentWords,
    })
  }

  return chunks
}
