// hybrid keyword and semantic ranking with scope filters, sorting, and result grouping

import { cosineSimilarity } from './cosine.js'
import { buildSnippet } from './keyword.js'

/** tuned cosine threshold for semantic matches from the 12 query lecture evaluation */
export const defaultSemanticThreshold = 0.35

/** maximum timestamp chips shown directly on a search result card */
export const maxVisibleTimestamps = 3

/**
 * check whether a date falls in the same academic semester as now (spring: jan to may,
 * summer: jun to jul, fall: aug to dec).
 * @param {Date} date recording date
 * @param {Date} now reference date
 * @returns {boolean} true when date is in the same year and semester as now
 */
export function isInCurrentSemester(date, now = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return false
  if (date.getFullYear() !== now.getFullYear()) return false
  const termOf = (month) => {
    if (month <= 4) return 'spring'
    if (month <= 6) return 'summer'
    return 'fall'
  }
  return termOf(date.getMonth()) === termOf(now.getMonth())
}

/**
 * sort timestamps ascending, deduplicate by whole second, and split into visible chips plus
 * the count of remaining hits.
 * @param {number[]} rawTimes matched times in seconds
 * @returns {{ timestamps: number[], extraTimestampCount: number }} visible chips and overflow count
 */
function groupTimestamps(rawTimes) {
  const seen = new Set()
  const unique = []
  for (const seconds of rawTimes) {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds)) continue
    const rounded = Math.max(0, Math.floor(seconds))
    if (seen.has(rounded)) continue
    seen.add(rounded)
    unique.push(rounded)
  }
  unique.sort((first, second) => first - second)
  const timestamps = unique.slice(0, maxVisibleTimestamps)
  const extraTimestampCount = Math.max(0, unique.length - maxVisibleTimestamps)
  return { timestamps, extraTimestampCount }
}

/**
 * combine keyword matches and semantic passage matches, apply filters and sorting, and group
 * hits by recording. exact keyword matches always outrank meaning only matches in relevance sort.
 * @param {{ recordings: object[], courses: object[],
 *   keywordHits: Map<string, { hitCount: number, snippet: { text: string, ranges: object[] }, timestamps: number[] }>,
 *   passages?: object[], queryVector?: Float32Array | null, isSemantic?: boolean,
 *   threshold?: number, courseId?: string, range?: 'all' | 'semester',
 *   onlyWithSummary?: boolean, summaryIds?: Set<string>, sort?: 'relevance' | 'newest',
 *   now?: Date }} input ranking inputs and active filters
 * @returns {{ groups: object[], totalHits: number }} grouped recording results and total hit count
 */
export function rankSearchResults({
  recordings,
  courses,
  keywordHits,
  passages = [],
  queryVector = null,
  isSemantic = true,
  threshold = defaultSemanticThreshold,
  courseId = 'all',
  range = 'all',
  onlyWithSummary = false,
  summaryIds = null,
  sort = 'relevance',
  now = new Date(),
}) {
  const coursesById = new Map(courses.map((course) => [course.id, course]))

  // apply scope filters to active recordings first
  const eligible = new Map()
  for (const recording of recordings) {
    if (recording.deletedAt) continue
    if (courseId !== 'all' && recording.courseId !== courseId) continue
    if (range === 'semester' && !isInCurrentSemester(recording.recordedAt, now)) continue
    if (onlyWithSummary) {
      const hasSummary = summaryIds
        ? summaryIds.has(recording.id)
        : recording.status === 'summarized'
      if (!hasSummary) continue
    }
    eligible.set(recording.id, recording)
  }

  // build exact keyword groups
  const exactGroups = []
  for (const [recordingId, hit] of keywordHits.entries()) {
    const recording = eligible.get(recordingId)
    if (!recording) continue
    const { timestamps, extraTimestampCount } = groupTimestamps(hit.timestamps)
    exactGroups.push({
      recording,
      course: coursesById.get(recording.courseId) ?? null,
      matchKind: 'exact',
      matchLabel: 'Exact match',
      hitCount: hit.hitCount,
      bestScore: null,
      snippet: hit.snippet,
      timestamps,
      extraTimestampCount,
    })
  }

  // build meaning only groups when semantic mode is on and a query vector is available
  const relatedGroups = []
  if (isSemantic && queryVector) {
    const semanticByRecording = new Map()
    for (const passage of passages) {
      if (!eligible.has(passage.recordingId)) continue
      if (keywordHits.has(passage.recordingId)) continue
      const score = cosineSimilarity(queryVector, passage.vector)
      if (score < threshold) continue
      const entry = semanticByRecording.get(passage.recordingId) ?? {
        bestScore: -Infinity,
        bestPassage: null,
        hitCount: 0,
        timestamps: [],
      }
      entry.hitCount += 1
      if (passage.startSeconds !== null) entry.timestamps.push(passage.startSeconds)
      if (score > entry.bestScore) {
        entry.bestScore = score
        entry.bestPassage = passage
      }
      semanticByRecording.set(passage.recordingId, entry)
    }

    for (const [recordingId, entry] of semanticByRecording.entries()) {
      const recording = eligible.get(recordingId)
      const { timestamps, extraTimestampCount } = groupTimestamps(entry.timestamps)
      relatedGroups.push({
        recording,
        course: coursesById.get(recording.courseId) ?? null,
        matchKind: 'related',
        matchLabel: 'Related',
        hitCount: entry.hitCount,
        bestScore: entry.bestScore,
        snippet: buildSnippet(entry.bestPassage.text, []),
        timestamps,
        extraTimestampCount,
      })
    }
  }

  // sort each tier for relevance, or sort the combined list by newest recording date
  let groups
  if (sort === 'newest') {
    groups = [...exactGroups, ...relatedGroups].sort(
      (first, second) => second.recording.recordedAt - first.recording.recordedAt
    )
  } else {
    exactGroups.sort(
      (first, second) =>
        second.hitCount - first.hitCount || second.recording.recordedAt - first.recording.recordedAt
    )
    relatedGroups.sort(
      (first, second) =>
        second.bestScore - first.bestScore ||
        second.recording.recordedAt - first.recording.recordedAt
    )
    groups = [...exactGroups, ...relatedGroups]
  }

  const totalHits = groups.reduce((sum, group) => sum + group.hitCount, 0)
  return { groups, totalHits }
}
