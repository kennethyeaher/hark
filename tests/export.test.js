import { describe, it, expect } from 'vitest'
import {
  buildLibraryExport,
  buildSafeFilename,
  formatAsMarkdown,
  formatAsPlainText,
  formatAsSrt,
  formatRecordingExport,
  formatSrtTime,
} from '../src/lib/export.js'

const sampleRecording = {
  id: 'rec-1',
  courseId: 'hcim605',
  title: 'Week 9 · Thematic analysis',
  recordedAt: new Date(2026, 9, 28, 10, 0),
  durationSeconds: 3675,
  status: 'summarized',
  isStarred: false,
}

const sampleCourse = {
  id: 'hcim605',
  code: 'HCIM 605',
  name: 'Qualitative Research Methods',
  color: 'indigo',
}

const sampleSegments = [
  { id: 's1', index: 0, startSeconds: 0, endSeconds: 4.5, text: 'Good morning everyone.' },
  {
    id: 's2',
    index: 1,
    startSeconds: 65.25,
    endSeconds: 70.1,
    text: 'Today we cover thematic coding.',
  },
]

const sampleSummary = {
  recordingId: 'rec-1',
  text: 'This lecture introduces thematic coding for interview transcripts.',
  keyPoints: [
    { text: 'Start with open coding on raw transcripts.', isChecked: true },
    { text: 'Group related codes into candidate themes.', isChecked: false },
  ],
  model: 'Xenova/distilbart-cnn-6-6',
  wordCount: 9,
}

const sampleNote = { recordingId: 'rec-1', body: 'Ask about intercoder reliability next week.' }
const sampleMoments = [{ id: 'm1', timeSeconds: 65, label: 'Coding definition', color: 'orange' }]

describe('export formatters', () => {
  it('builds safe lowercase filenames with fallback', () => {
    expect(buildSafeFilename('Week 9 · Thematic analysis', 'md')).toBe(
      'week-9-thematic-analysis.md'
    )
    expect(buildSafeFilename('Café & Résumé!', '.txt')).toBe('cafe-resume.txt')
    expect(buildSafeFilename('   ', 'srt')).toBe('recording.srt')
  })

  it('formats srt timestamps with hours, minutes, seconds, and millis', () => {
    expect(formatSrtTime(0)).toBe('00:00:00,000')
    expect(formatSrtTime(65.25)).toBe('00:01:05,250')
    expect(formatSrtTime(3661.5)).toBe('01:01:01,500')
    expect(formatSrtTime(-5)).toBe('00:00:00,000')
  })

  it('formats a full recording bundle as markdown', () => {
    const md = formatAsMarkdown({
      recording: sampleRecording,
      course: sampleCourse,
      segments: sampleSegments,
      summary: sampleSummary,
      note: sampleNote,
      moments: sampleMoments,
    })
    expect(md).toContain('# Week 9 · Thematic analysis')
    expect(md).toContain('HCIM 605 Qualitative Research Methods')
    expect(md).toContain('## Summary')
    expect(md).toContain('- [x] Start with open coding on raw transcripts.')
    expect(md).toContain('- [ ] Group related codes into candidate themes.')
    expect(md).toContain('## My notes')
    expect(md).toContain('Ask about intercoder reliability next week.')
    expect(md).toContain('## Moments')
    expect(md).toContain('- [1:05] Coding definition')
    expect(md).toContain('**[0:00]** Good morning everyone.')
  })

  it('formats a full recording bundle as plain text', () => {
    const txt = formatAsPlainText({
      recording: sampleRecording,
      course: sampleCourse,
      segments: sampleSegments,
      summary: sampleSummary,
      note: sampleNote,
      moments: sampleMoments,
    })
    expect(txt).toContain('Week 9 · Thematic analysis')
    expect(txt).toContain('SUMMARY')
    expect(txt).toContain('MY NOTES')
    expect(txt).toContain('[1:05] Today we cover thematic coding.')
  })

  it('formats segments as valid srt captions', () => {
    const srt = formatAsSrt(sampleSegments)
    expect(srt).toBe(
      '1\n00:00:00,000 --> 00:00:04,500\nGood morning everyone.\n\n' +
        '2\n00:01:05,250 --> 00:01:10,100\nToday we cover thematic coding.\n'
    )
    expect(formatAsSrt([])).toBe('')
  })

  it('rejects unknown single recording export formats', () => {
    const bundle = {
      recording: sampleRecording,
      course: sampleCourse,
      segments: sampleSegments,
      summary: null,
      note: null,
      moments: [],
    }
    expect(() => formatRecordingExport(bundle, 'pdf')).toThrow(/md, txt, or srt/)
  })

  it('builds library exports for markdown, text, srt, and zip with unique paths', async () => {
    const duplicate = { ...sampleRecording, id: 'rec-2' }
    const services = {
      listSegmentsForRecording: async () => sampleSegments,
      getSummary: async () => sampleSummary,
      getNote: async () => sampleNote,
      listMomentsForRecording: async () => sampleMoments,
    }

    const mdExport = await buildLibraryExport(
      [sampleRecording, duplicate],
      [sampleCourse],
      'md',
      services
    )
    expect(mdExport.filename).toBe('hark-library.md')
    expect(mdExport.content).toContain('\n---\n')

    const zipExport = await buildLibraryExport(
      [sampleRecording, duplicate],
      [sampleCourse],
      'zip',
      services
    )
    expect(zipExport.filename).toBe('hark-library.zip')
    expect(zipExport.content).toBeInstanceOf(Uint8Array)
    const decoded = new TextDecoder().decode(zipExport.content)
    expect(decoded).toContain('library.json')
    expect(decoded).toContain('markdown/week-9-thematic-analysis.md')
    expect(decoded).toContain('markdown/week-9-thematic-analysis-2.md')
    expect(decoded).toContain('srt/week-9-thematic-analysis.srt')

    const srtExport = await buildLibraryExport([sampleRecording], [sampleCourse], 'srt', services)
    expect(srtExport.filename).toBe('hark-captions.zip')
  })
})
