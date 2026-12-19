import { describe, expect, it, vi } from 'vitest'
import {
  createSummarizer,
  maxSummaryWords,
  summaryModelId,
  trimToWordLimit,
} from '../../src/summary/summarize.js'
import { countWords } from '../../src/summary/chunks.js'

/**
 * build a segment with a given word count.
 * @param {number} count word count
 * @param {number} [startSeconds] segment start time
 * @returns {{ startSeconds: number, text: string }} segment
 */
function makeSegment(count, startSeconds = 0) {
  const words = Array.from({ length: count }, (_, index) => `term${index}`).join(' ')
  return { startSeconds, text: `${words}.` }
}

describe('trimToWordLimit', () => {
  it('keeps short summaries unchanged, drops trailing incomplete fragments, and trims long ones', () => {
    expect(trimToWordLimit('Short summary.', 150)).toBe('Short summary.')
    expect(trimToWordLimit('First complete sentence. But it can also', 150)).toBe(
      'First complete sentence.'
    )
    const sentence = 'This sentence has exactly six words.'
    const fiveSentences = Array.from({ length: 5 }, () => sentence).join(' ')
    // 14 words allows two 6 word sentences (12 words), not three (18 words)
    const trimmed = trimToWordLimit(fiveSentences, 14)
    expect(countWords(trimmed)).toBe(12)
    expect(trimmed).toBe(`${sentence} ${sentence}`)
  })

  it('falls back to a clean word trim when a single sentence exceeds the limit', () => {
    const runOn = Array.from({ length: 20 }, (_, index) => `word${index}`).join(' ')
    const trimmed = trimToWordLimit(runOn, 10)
    expect(countWords(trimmed)).toBe(10)
    expect(trimmed.endsWith('.')).toBe(true)
  })
})

describe('createSummarizer', () => {
  it('summarizes a short transcript in one pass without a reduce step', async () => {
    const messages = []
    const runModel = vi.fn(async () => [
      {
        summary_text:
          'This lecture introduces qualitative coding. Students practice labeling transcripts. Themes emerge from grouped codes.',
      },
    ])
    const loadPipeline = vi.fn(async (modelId, options) => {
      options.progress_callback({
        status: 'progress',
        name: modelId,
        file: 'a.onnx',
        loaded: 50,
        total: 100,
      })
      options.progress_callback({ status: 'done', name: modelId, file: 'a.onnx' })
      return runModel
    })

    const summarizer = createSummarizer({
      loadPipeline,
      post: (message) => messages.push(message),
    })

    await summarizer.handleMessage({
      type: 'summarize',
      jobId: 1,
      segments: [makeSegment(120, 0)],
    })

    expect(loadPipeline).toHaveBeenCalledTimes(1)
    expect(loadPipeline).toHaveBeenCalledWith(
      summaryModelId,
      expect.objectContaining({ device: 'wasm' })
    )
    expect(runModel).toHaveBeenCalledTimes(1)
    expect(messages.some((message) => message.type === 'download')).toBe(true)
    expect(messages.some((message) => message.type === 'ready')).toBe(true)
    expect(messages.filter((message) => message.type === 'progress')).toEqual([
      { type: 'progress', jobId: 1, completed: 1, total: 1 },
    ])
    const done = messages.find((message) => message.type === 'done')
    expect(done.summary.model).toBe(summaryModelId)
    expect(done.summary.wordCount).toBe(countWords(done.summary.text))
    expect(done.summary.keyPoints).toHaveLength(3)
  })

  it('uses map and reduce for a long transcript and trims reduce output over 150 words', async () => {
    const messages = []
    const chunkOutputs = [
      'Open coding examines transcripts line by line. Avoid rushing into final themes.',
      'Axial coding links categories across interviews. Keep memos during analysis.',
      'Final themes need evidence from multiple participants. Share clear quotes in the report.',
    ]
    const overlongSentence = 'This analytical sentence has ten clear words in total.'
    const overlongReduce = Array.from({ length: 20 }, () => overlongSentence).join(' ')
    let callIndex = 0
    const runModel = vi.fn(async () => {
      const text = callIndex < chunkOutputs.length ? chunkOutputs[callIndex] : overlongReduce
      callIndex += 1
      return [{ summary_text: text }]
    })
    const summarizer = createSummarizer({
      loadPipeline: vi.fn(async () => runModel),
      post: (message) => messages.push(message),
    })

    await summarizer.handleMessage({
      type: 'summarize',
      jobId: 2,
      segments: [makeSegment(600, 0), makeSegment(600, 300), makeSegment(600, 600)],
    })

    // 3 map calls + 1 reduce call
    expect(runModel).toHaveBeenCalledTimes(4)
    expect(messages.filter((message) => message.type === 'progress')).toEqual([
      { type: 'progress', jobId: 2, completed: 1, total: 4 },
      { type: 'progress', jobId: 2, completed: 2, total: 4 },
      { type: 'progress', jobId: 2, completed: 3, total: 4 },
      { type: 'progress', jobId: 2, completed: 4, total: 4 },
    ])
    const done = messages.find((message) => message.type === 'done')
    expect(done.summary.wordCount).toBeLessThanOrEqual(maxSummaryWords)
    expect(done.summary.keyPoints.length).toBeGreaterThanOrEqual(3)
    expect(done.summary.keyPoints.length).toBeLessThanOrEqual(5)
  })

  it('fills a short reduce result from the chunk summaries and drops invented names', async () => {
    const messages = []
    const chunkSentence = (label) =>
      `Point ${Array.from({ length: 19 }, (_, index) => `${label}${index}`).join(' ')}.`
    const chunkOutputs = [
      `${chunkSentence('open')} This was published in September 2015.`,
      chunkSentence('axial'),
      chunkSentence('theme'),
    ]
    const shortReduce = `John Sutter says coding is hard. ${chunkSentence('reduce')} ${chunkSentence('final')} ${chunkSentence('close')}`
    let callIndex = 0
    const runModel = vi.fn(async () => {
      const text = callIndex < chunkOutputs.length ? chunkOutputs[callIndex] : shortReduce
      callIndex += 1
      return [{ summary_text: text }]
    })
    const summarizer = createSummarizer({
      loadPipeline: vi.fn(async () => runModel),
      post: (message) => messages.push(message),
    })

    await summarizer.handleMessage({
      type: 'summarize',
      jobId: 5,
      segments: [makeSegment(600, 0), makeSegment(600, 300), makeSegment(600, 600)],
    })

    const { summary } = messages.find((message) => message.type === 'done')
    // 60 words from the reduce pass, then two 20 word chunk sentences to reach the floor
    expect(summary.wordCount).toBe(100)
    expect(summary.text).not.toContain('John Sutter')
    expect(summary.text).toContain('open0')
    expect(summary.text).toContain('axial0')
    expect(summary.text).not.toContain('theme0')
    expect(summary.keyPoints.join(' ')).not.toContain('2015')
    // the reduce pass still sees the chunk summaries without the invented sentence
    expect(runModel.mock.calls[3][0]).not.toContain('2015')
  })

  it('returns an empty summary without loading the model when the transcript is empty', async () => {
    const messages = []
    const loadPipeline = vi.fn()
    const summarizer = createSummarizer({
      loadPipeline,
      post: (message) => messages.push(message),
    })

    await summarizer.handleMessage({ type: 'summarize', jobId: 3, segments: [] })
    expect(loadPipeline).not.toHaveBeenCalled()
    expect(messages).toEqual([
      {
        type: 'done',
        jobId: 3,
        summary: { text: '', keyPoints: [], wordCount: 0, model: summaryModelId },
      },
    ])
  })

  it('posts an error message when loading or running the model fails', async () => {
    const messages = []
    const summarizer = createSummarizer({
      loadPipeline: vi.fn(async () => {
        throw new Error('offline')
      }),
      post: (message) => messages.push(message),
    })

    await summarizer.handleMessage({
      type: 'summarize',
      jobId: 4,
      segments: [makeSegment(20, 0)],
    })
    expect(messages).toEqual([{ type: 'error', jobId: 4, message: 'offline' }])
  })
})
