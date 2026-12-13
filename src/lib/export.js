// export recordings and the library to markdown, plain text, srt captions, or a zip archive

import { formatClock, formatDuration, formatFullDate } from './format.js'
import { buildZip } from './zip.js'
import { listSegmentsForRecording } from '../data/segments.js'
import { getSummary } from '../data/summaries.js'
import { getNote } from '../data/notes.js'
import { listMomentsForRecording } from '../data/moments.js'

const defaultExportServices = {
  listSegmentsForRecording,
  getSummary,
  getNote,
  listMomentsForRecording,
}

/**
 * turn a recording title and extension into a clean lowercase download filename.
 * @param {string} title recording title
 * @param {string} extension file extension without a leading dot, such as `md`
 * @returns {string} safe filename
 */
export function buildSafeFilename(title, extension) {
  const cleaned = String(title ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  const stem = cleaned || 'recording'
  const ext = String(extension ?? 'txt').replace(/^\.+/, '')
  return `${stem}.${ext}`
}

/**
 * format seconds as an srt timestamp (`HH:MM:SS,mmm`).
 * @param {number} seconds non negative time in seconds
 * @returns {string} srt timestamp
 */
export function formatSrtTime(seconds) {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  const totalMillis = Math.round(safe * 1000)
  const millis = totalMillis % 1000
  const totalSeconds = Math.floor(totalMillis / 1000)
  const secs = totalSeconds % 60
  const totalMinutes = Math.floor(totalSeconds / 60)
  const mins = totalMinutes % 60
  const hours = Math.floor(totalMinutes / 60)
  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(mins).padStart(2, '0')}:` +
    `${String(secs).padStart(2, '0')},` +
    `${String(millis).padStart(3, '0')}`
  )
}

/**
 * format one recording and its associated data as markdown.
 * @param {{ recording: object, course?: { code?: string, name?: string }, segments?: object[],
 *   summary?: object | null, note?: { body?: string } | null, moments?: object[] }} data
 *   recording bundle to format
 * @returns {string} markdown document
 */
export function formatAsMarkdown({
  recording,
  course,
  segments = [],
  summary = null,
  note = null,
  moments = [],
}) {
  const lines = [`# ${recording.title}`]
  const metaParts = []
  if (course?.code) metaParts.push(course.name ? `${course.code} ${course.name}` : course.code)
  if (recording.recordedAt instanceof Date) metaParts.push(formatFullDate(recording.recordedAt))
  if (Number.isFinite(recording.durationSeconds)) {
    metaParts.push(formatDuration(recording.durationSeconds))
  }
  if (metaParts.length > 0) lines.push('', metaParts.join(' · '))

  if (summary?.text) {
    lines.push('', '## Summary', '', summary.text.trim())
    if (Array.isArray(summary.keyPoints) && summary.keyPoints.length > 0) {
      lines.push('', '### Key points', '')
      for (const point of summary.keyPoints) {
        const mark = point.isChecked ? 'x' : ' '
        lines.push(`- [${mark}] ${point.text.trim()}`)
      }
    }
  }

  const noteText = note?.body?.trim()
  if (noteText) {
    lines.push('', '## My notes', '', noteText)
  }

  if (moments.length > 0) {
    lines.push('', '## Moments', '')
    for (const moment of moments) {
      lines.push(`- [${formatClock(moment.timeSeconds)}] ${moment.label}`)
    }
  }

  lines.push('', '## Transcript', '')
  if (segments.length === 0) {
    lines.push('No transcript segments yet.')
  } else {
    for (const segment of segments) {
      lines.push(`**[${formatClock(segment.startSeconds)}]** ${segment.text.trim()}`)
      lines.push('')
    }
  }

  return `${lines.join('\n').trimEnd()}\n`
}

/**
 * format one recording and its associated data as plain text.
 * @param {{ recording: object, course?: { code?: string, name?: string }, segments?: object[],
 *   summary?: object | null, note?: { body?: string } | null, moments?: object[] }} data
 *   recording bundle to format
 * @returns {string} plain text document
 */
export function formatAsPlainText({
  recording,
  course,
  segments = [],
  summary = null,
  note = null,
  moments = [],
}) {
  const lines = [recording.title]
  const metaParts = []
  if (course?.code) metaParts.push(course.code)
  if (recording.recordedAt instanceof Date) metaParts.push(formatFullDate(recording.recordedAt))
  if (Number.isFinite(recording.durationSeconds)) {
    metaParts.push(formatDuration(recording.durationSeconds))
  }
  if (metaParts.length > 0) lines.push(metaParts.join(' | '))

  if (summary?.text) {
    lines.push('', 'SUMMARY', summary.text.trim())
    if (Array.isArray(summary.keyPoints) && summary.keyPoints.length > 0) {
      lines.push('', 'KEY POINTS')
      for (const point of summary.keyPoints) {
        lines.push(`- ${point.text.trim()}`)
      }
    }
  }

  const noteText = note?.body?.trim()
  if (noteText) {
    lines.push('', 'MY NOTES', noteText)
  }

  if (moments.length > 0) {
    lines.push('', 'MOMENTS')
    for (const moment of moments) {
      lines.push(`[${formatClock(moment.timeSeconds)}] ${moment.label}`)
    }
  }

  lines.push('', 'TRANSCRIPT')
  if (segments.length === 0) {
    lines.push('No transcript segments yet.')
  } else {
    for (const segment of segments) {
      lines.push(`[${formatClock(segment.startSeconds)}] ${segment.text.trim()}`)
    }
  }

  return `${lines.join('\n').trimEnd()}\n`
}

/**
 * format transcript segments as standard subrip (.srt) captions.
 * @param {Array<{ startSeconds: number, endSeconds: number, text: string }>} segments
 *   ordered transcript segments
 * @returns {string} srt caption text
 */
export function formatAsSrt(segments) {
  if (!Array.isArray(segments) || segments.length === 0) return ''
  const blocks = []
  let cue = 1
  for (const segment of segments) {
    const text = String(segment.text ?? '').trim()
    if (!text) continue
    const start = Number.isFinite(segment.startSeconds) ? segment.startSeconds : 0
    const end =
      Number.isFinite(segment.endSeconds) && segment.endSeconds > start
        ? segment.endSeconds
        : start + 1
    blocks.push(`${cue}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${text}`)
    cue += 1
  }
  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : ''
}

/**
 * load a recording's segments, summary, note, and moments from the store.
 * @param {object} recording recording record
 * @param {object | undefined} course course record
 * @param {typeof defaultExportServices} [services] data functions for tests
 * @returns {Promise<{ recording: object, course: object | undefined, segments: object[],
 *   summary: object | null, note: object | null, moments: object[] }>} full bundle
 */
export async function loadRecordingBundle(recording, course, services = defaultExportServices) {
  const [segments, summary, note, moments] = await Promise.all([
    services.listSegmentsForRecording(recording.id),
    services.getSummary(recording.id),
    services.getNote(recording.id),
    services.listMomentsForRecording(recording.id),
  ])
  return {
    recording,
    course,
    segments,
    summary: summary ?? null,
    note: note ?? null,
    moments,
  }
}

/**
 * format a loaded recording bundle in the chosen format and return filename, mime type, and content.
 * @param {Awaited<ReturnType<typeof loadRecordingBundle>>} bundle recording bundle
 * @param {'md' | 'txt' | 'srt'} format export format
 * @returns {{ filename: string, mimeType: string, content: string }} formatted export payload
 * @throws {RangeError} when format is not md, txt, or srt
 */
export function formatRecordingExport(bundle, format) {
  if (format === 'md') {
    return {
      filename: buildSafeFilename(bundle.recording.title, 'md'),
      mimeType: 'text/markdown;charset=utf-8',
      content: formatAsMarkdown(bundle),
    }
  }
  if (format === 'txt') {
    return {
      filename: buildSafeFilename(bundle.recording.title, 'txt'),
      mimeType: 'text/plain;charset=utf-8',
      content: formatAsPlainText(bundle),
    }
  }
  if (format === 'srt') {
    return {
      filename: buildSafeFilename(bundle.recording.title, 'srt'),
      mimeType: 'application/x-subrip;charset=utf-8',
      content: formatAsSrt(bundle.segments),
    }
  }
  throw new RangeError(`export format must be md, txt, or srt, got ${String(format)}`)
}

/**
 * build a unique filename inside a folder when two recordings share a title.
 * @param {Set<string>} used paths already taken
 * @param {string} folder folder prefix such as `markdown`
 * @param {string} filename base filename such as `week-1.md`
 * @returns {string} unique path inside the archive
 */
function uniqueArchivePath(used, folder, filename) {
  let candidate = `${folder}/${filename}`
  if (!used.has(candidate)) {
    used.add(candidate)
    return candidate
  }
  const dotIndex = filename.lastIndexOf('.')
  const stem = dotIndex === -1 ? filename : filename.slice(0, dotIndex)
  const ext = dotIndex === -1 ? '' : filename.slice(dotIndex)
  let suffix = 2
  while (used.has(`${folder}/${stem}-${suffix}${ext}`)) suffix += 1
  candidate = `${folder}/${stem}-${suffix}${ext}`
  used.add(candidate)
  return candidate
}

/**
 * export all non trashed recordings in one format (single combined file) or as a full zip archive.
 * @param {object[]} recordings non trashed recordings to export
 * @param {object[]} courses course list
 * @param {'md' | 'txt' | 'srt' | 'zip'} format export format
 * @param {typeof defaultExportServices} [services] data functions for tests
 * @returns {Promise<{ filename: string, mimeType: string, content: string | Uint8Array }>}
 *   export payload ready to download
 */
export async function buildLibraryExport(
  recordings,
  courses,
  format,
  services = defaultExportServices
) {
  const courseById = new Map(courses.map((course) => [course.id, course]))
  const bundles = await Promise.all(
    recordings.map((recording) =>
      loadRecordingBundle(recording, courseById.get(recording.courseId), services)
    )
  )

  if (format === 'zip') {
    const usedPaths = new Set()
    const entries = [
      {
        name: 'library.json',
        content: `${JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            courses,
            recordings: bundles.map((bundle) => ({
              recording: bundle.recording,
              summary: bundle.summary,
              note: bundle.note,
              moments: bundle.moments,
              segmentCount: bundle.segments.length,
            })),
          },
          null,
          2
        )}\n`,
      },
    ]
    for (const bundle of bundles) {
      const md = formatRecordingExport(bundle, 'md')
      const txt = formatRecordingExport(bundle, 'txt')
      const srt = formatRecordingExport(bundle, 'srt')
      entries.push({
        name: uniqueArchivePath(usedPaths, 'markdown', md.filename),
        content: md.content,
      })
      entries.push({
        name: uniqueArchivePath(usedPaths, 'text', txt.filename),
        content: txt.content,
      })
      if (srt.content) {
        entries.push({
          name: uniqueArchivePath(usedPaths, 'srt', srt.filename),
          content: srt.content,
        })
      }
    }
    return {
      filename: 'hark-library.zip',
      mimeType: 'application/zip',
      content: buildZip(entries),
    }
  }

  if (format === 'md' || format === 'txt') {
    const separator =
      format === 'md' ? '\n---\n\n' : '\n========================================\n\n'
    const parts = bundles.map((bundle) => formatRecordingExport(bundle, format).content.trimEnd())
    return {
      filename: format === 'md' ? 'hark-library.md' : 'hark-library.txt',
      mimeType: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
      content: parts.length > 0 ? `${parts.join(separator)}\n` : '',
    }
  }

  if (format === 'srt') {
    const usedPaths = new Set()
    const entries = bundles
      .map((bundle) => {
        const srt = formatRecordingExport(bundle, 'srt')
        if (!srt.content) return null
        return {
          name: uniqueArchivePath(usedPaths, 'srt', srt.filename),
          content: srt.content,
        }
      })
      .filter(Boolean)
    return {
      filename: 'hark-captions.zip',
      mimeType: 'application/zip',
      content: buildZip(entries),
    }
  }

  throw new RangeError(`library export format must be md, txt, srt, or zip, got ${String(format)}`)
}

/**
 * download a string or byte payload in the browser as a file.
 * @param {string} filename download filename
 * @param {string | Uint8Array} content file content
 * @param {string} mimeType mime type for the blob
 * @returns {void}
 */
export function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
