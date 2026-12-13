// case and accent insensitive keyword search with highlight ranges and centered snippets

/** target number of words shown in one result snippet */
export const defaultSnippetWords = 25

/**
 * normalize text to lowercase with combining accent marks stripped, while tracking the
 * character index in the original string for each normalized character.
 * @param {string} text input string
 * @returns {{ normalized: string, indexMap: number[] }} normalized string and original offsets
 */
function normalizeWithMap(text) {
  let normalized = ''
  const indexMap = []
  for (let index = 0; index < text.length; index += 1) {
    const piece = text[index]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
    for (let offset = 0; offset < piece.length; offset += 1) {
      normalized += piece[offset]
      indexMap.push(index)
    }
  }
  return { normalized, indexMap }
}

/**
 * normalize a search query by trimming, lowercasing, and removing accent marks.
 * @param {string} query raw search query
 * @returns {string} normalized query
 */
export function normalizeSearchText(query) {
  if (typeof query !== 'string') return ''
  return query
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/**
 * find every non overlapping occurrence of query in text, ignoring case and accents.
 * @param {string} text text to search
 * @param {string} query phrase to look for
 * @returns {Array<{ start: number, end: number }>} character ranges in the original text
 */
export function findPhraseRanges(text, query) {
  if (typeof text !== 'string' || typeof query !== 'string') return []
  const needle = normalizeSearchText(query)
  if (needle === '') return []
  const { normalized, indexMap } = normalizeWithMap(text)
  const ranges = []
  let from = 0
  while (from <= normalized.length - needle.length) {
    const hit = normalized.indexOf(needle, from)
    if (hit === -1) break
    const start = indexMap[hit]
    const lastCharIndex = indexMap[hit + needle.length - 1]
    // include any trailing combining marks on the final matched character
    let end = lastCharIndex + 1
    while (end < text.length && /[\u0300-\u036f]/.test(text[end])) {
      end += 1
    }
    ranges.push({ start, end })
    from = hit + needle.length
  }
  return ranges
}

/**
 * build a snippet of about maxWords words centered on the first match range, adding ellipses
 * when text is trimmed from either side, and remap the highlight ranges to the snippet.
 * @param {string} text source text
 * @param {Array<{ start: number, end: number }>} [ranges] match ranges in text
 * @param {number} [maxWords] target word count
 * @returns {{ text: string, ranges: Array<{ start: number, end: number }> }} snippet and ranges
 */
export function buildSnippet(text, ranges = [], maxWords = defaultSnippetWords) {
  if (typeof text !== 'string') return { text: '', ranges: [] }
  const cleaned = text.trim()
  if (cleaned === '') return { text: '', ranges: [] }

  // tokenize words with their character spans in text
  const tokens = []
  const regex = /\S+/g
  let match = regex.exec(text)
  while (match !== null) {
    tokens.push({ start: match.index, end: match.index + match[0].length })
    match = regex.exec(text)
  }

  if (tokens.length <= maxWords) {
    return { text, ranges }
  }

  // center the window around the first match, or start from the beginning when there are no ranges
  let anchorToken = 0
  if (ranges.length > 0) {
    const firstStart = ranges[0].start
    const foundIndex = tokens.findIndex((token) => token.end > firstStart)
    if (foundIndex >= 0) anchorToken = foundIndex
  }

  const half = Math.floor(maxWords / 2)
  let firstToken = Math.max(0, anchorToken - half)
  let lastToken = Math.min(tokens.length - 1, firstToken + maxWords - 1)
  if (lastToken - firstToken + 1 < maxWords) {
    firstToken = Math.max(0, lastToken - maxWords + 1)
  }

  const sliceStart = tokens[firstToken].start
  const sliceEnd = tokens[lastToken].end
  const prefix = firstToken > 0 ? '… ' : ''
  const suffix = lastToken < tokens.length - 1 ? ' …' : ''
  const snippetText = `${prefix}${text.slice(sliceStart, sliceEnd)}${suffix}`

  const adjusted = []
  for (const range of ranges) {
    const start = Math.max(range.start, sliceStart)
    const end = Math.min(range.end, sliceEnd)
    if (end <= start) continue
    adjusted.push({
      start: prefix.length + (start - sliceStart),
      end: prefix.length + (end - sliceStart),
    })
  }
  return { text: snippetText, ranges: adjusted }
}

/**
 * run keyword search across live library stores for one query.
 * @param {{ query: string, recordings: object[],
 *   segmentsByRecording?: Map<string, object[]>,
 *   notesByRecording?: Map<string, { body: string }>,
 *   momentsByRecording?: Map<string, object[]>,
 *   summariesByRecording?: Map<string, { text: string, keyPoints?: Array<{ text: string }> }> }} input
 *   query and live store maps
 * @returns {Map<string, { hitCount: number, snippet: { text: string, ranges: object[] },
 *   timestamps: number[] }>} keyword matches keyed by recordingId
 */
export function searchKeywordInLibrary({
  query,
  recordings,
  segmentsByRecording = new Map(),
  notesByRecording = new Map(),
  momentsByRecording = new Map(),
  summariesByRecording = new Map(),
}) {
  const results = new Map()
  if (normalizeSearchText(query) === '') return results

  for (const recording of recordings) {
    if (recording.deletedAt) continue
    const id = recording.id
    let hitCount = 0
    let bestSnippet = null
    const timestamps = []

    // search transcript segments first so timestamped lecture quotes lead the snippet
    const segments = segmentsByRecording.get(id) ?? []
    for (const segment of segments) {
      const ranges = findPhraseRanges(segment.text, query)
      if (ranges.length === 0) continue
      hitCount += ranges.length
      timestamps.push(segment.startSeconds)
      if (!bestSnippet) bestSnippet = buildSnippet(segment.text, ranges)
    }

    // search moment labels
    const moments = momentsByRecording.get(id) ?? []
    for (const moment of moments) {
      const ranges = findPhraseRanges(moment.label, query)
      if (ranges.length === 0) continue
      hitCount += ranges.length
      timestamps.push(moment.atSeconds)
      if (!bestSnippet) bestSnippet = buildSnippet(moment.label, ranges)
    }

    // search summary text and key points
    const summary = summariesByRecording.get(id)
    if (summary) {
      const summaryParts = [
        summary.text,
        ...(Array.isArray(summary.keyPoints) ? summary.keyPoints.map((point) => point.text) : []),
      ]
      const combined = summaryParts.join(' ')
      const ranges = findPhraseRanges(combined, query)
      if (ranges.length > 0) {
        hitCount += ranges.length
        if (!bestSnippet) bestSnippet = buildSnippet(combined, ranges)
      }
    }

    // search notes
    const note = notesByRecording.get(id)
    if (note && typeof note.body === 'string') {
      const ranges = findPhraseRanges(note.body, query)
      if (ranges.length > 0) {
        hitCount += ranges.length
        if (!bestSnippet) bestSnippet = buildSnippet(note.body, ranges)
      }
    }

    if (hitCount > 0) {
      results.set(id, {
        hitCount,
        snippet: bestSnippet,
        timestamps,
      })
    }
  }

  return results
}
