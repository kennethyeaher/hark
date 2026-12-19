// map and reduce summarization logic that runs inside the summary worker

import { createDownloadTracker } from '../transcription/progress.js'
import { countWords, splitIntoChunks } from './chunks.js'
import { extractSentences, pickKeyPoints } from './key-points.js'
import { collectSourceWords, dropUnsupportedSentences, fillShortSummary } from './grounding.js'

/** hugging face model id used for on device summarization */
export const summaryModelId = 'Xenova/distilbart-cnn-6-6'

/** maximum words kept in the final summary paragraph */
export const maxSummaryWords = 150

/**
 * trim a summary to the last complete sentence at or under maxWords, and drop any trailing
 * incomplete fragment left when the model hits its token ceiling. if even the first sentence
 * is longer than maxWords, trim cleanly at the word limit and end with a period.
 * @param {string} text raw summary text
 * @param {number} [maxWords] word ceiling
 * @returns {string} trimmed summary
 */
export function trimToWordLimit(text, maxWords = maxSummaryWords) {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (cleaned === '') return ''

  const sentences = extractSentences(cleaned)
  const complete = sentences.filter((sentence) => /[.!?]$/.test(sentence))
  const pool = complete.length > 0 ? complete : sentences

  const kept = []
  let words = 0
  for (const sentence of pool) {
    const sentenceWords = countWords(sentence)
    if (words + sentenceWords > maxWords) break
    kept.push(sentence)
    words += sentenceWords
  }
  if (kept.length > 0) return kept.join(' ')

  const wordsList = cleaned.split(/\s+/).slice(0, maxWords)
  const joined = wordsList.join(' ').replace(/[,;:\s]+$/, '')
  return /[.!?]$/.test(joined) ? joined : `${joined}.`
}

/**
 * extract the summary string from a transformers.js summarization output.
 * @param {unknown} output pipeline return value
 * @returns {string} trimmed summary text
 */
function readSummaryText(output) {
  const first = Array.isArray(output) ? output[0] : output
  const text = first?.summary_text ?? first?.generated_text ?? ''
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : ''
}

/**
 * create the worker side summarizer. takes injected loadPipeline and post so tests can run
 * with a fake model and no browser worker.
 * @param {{ loadPipeline: (modelId: string, options: object) => Promise<Function>,
 *   post: (message: object) => void }} services model loader and message poster
 * @returns {{ handleMessage: (message: object) => Promise<void> }} message handler
 */
export function createSummarizer({ loadPipeline, post }) {
  let cachedPipeline = null

  /**
   * load DistilBART once on wasm, forwarding download progress for the current job.
   * @param {number} jobId active job id
   * @returns {Promise<Function>} the summarization pipeline
   */
  async function getPipeline(jobId) {
    if (cachedPipeline) {
      post({ type: 'ready', jobId })
      return cachedPipeline
    }
    const tracker = createDownloadTracker()
    cachedPipeline = await loadPipeline(summaryModelId, {
      device: 'wasm',
      /**
       * forward hugging face download progress to the page.
       * @param {object} event transformers.js progress event
       * @returns {void}
       */
      progress_callback(event) {
        const snapshot = tracker.update(event)
        post({
          type: 'download',
          jobId,
          fraction: snapshot.fraction,
          loadedBytes: snapshot.loadedBytes,
          totalBytes: snapshot.totalBytes,
        })
      },
    })
    post({ type: 'ready', jobId })
    return cachedPipeline
  }

  /**
   * summarize one transcript through map and reduce and post the finished record.
   * @param {{ type: string, jobId: number, segments: object[] }} message work request
   * @returns {Promise<void>} resolves once done or error has been posted
   */
  async function handleMessage(message) {
    if (!message || message.type !== 'summarize') return
    const { jobId, segments } = message
    try {
      const chunks = splitIntoChunks(segments)
      if (chunks.length === 0) {
        post({
          type: 'done',
          jobId,
          summary: {
            text: '',
            keyPoints: [],
            wordCount: 0,
            model: summaryModelId,
          },
        })
        return
      }

      const runModel = await getPipeline(jobId)
      // every name and year in the summary must come from these words
      const sourceWords = collectSourceWords(chunks.map((chunk) => chunk.text).join(' '))

      // a single chunk summarizes directly with no reduce pass
      if (chunks.length === 1) {
        post({ type: 'progress', jobId, completed: 1, total: 1 })
        const chunkWords = chunks[0].wordCount
        const maxTokens = Math.min(195, Math.max(40, Math.round(chunkWords * 1.1)))
        const minTokens = Math.min(
          115,
          Math.max(15, Math.min(maxTokens - 10, Math.round(chunkWords * 0.45)))
        )
        const raw = readSummaryText(
          await runModel(chunks[0].text, {
            min_length: minTokens,
            max_length: maxTokens,
            do_sample: false,
            truncation: true,
            no_repeat_ngram_size: 3,
            repetition_penalty: 1.2,
          })
        )
        const text = trimToWordLimit(
          dropUnsupportedSentences(raw, sourceWords).text,
          maxSummaryWords
        )
        const keyPoints = pickKeyPoints([text])
        post({
          type: 'done',
          jobId,
          summary: {
            text,
            keyPoints,
            wordCount: countWords(text),
            model: summaryModelId,
          },
        })
        return
      }

      // map pass: summarize each chunk to about 50 to 60 words
      const totalParts = chunks.length + 1
      const chunkSummaries = []
      for (let index = 0; index < chunks.length; index += 1) {
        post({ type: 'progress', jobId, completed: index + 1, total: totalParts })
        const rawChunk = readSummaryText(
          await runModel(chunks[index].text, {
            min_length: 30,
            max_length: 70,
            do_sample: false,
            truncation: true,
            no_repeat_ngram_size: 3,
            repetition_penalty: 1.2,
          })
        )
        const chunkSummary = dropUnsupportedSentences(rawChunk, sourceWords).text
        if (chunkSummary !== '') chunkSummaries.push(chunkSummary)
      }

      // reduce pass: combine the chunk summaries into one summary. the model stops near 75
      // words whatever it is asked for, so a short result is filled from the chunk summaries
      post({ type: 'progress', jobId, completed: totalParts, total: totalParts })
      const joined = chunkSummaries.join(' ')
      const rawFinal =
        joined === ''
          ? ''
          : readSummaryText(
              await runModel(joined, {
                min_length: 90,
                max_length: 165,
                do_sample: false,
                truncation: true,
                no_repeat_ngram_size: 3,
                repetition_penalty: 1.2,
              })
            )
      const reduced = trimToWordLimit(
        dropUnsupportedSentences(rawFinal, sourceWords).text,
        maxSummaryWords
      )
      const text = fillShortSummary(reduced, chunkSummaries, { maxWords: maxSummaryWords })
      const keyPoints = pickKeyPoints(chunkSummaries.length > 0 ? chunkSummaries : [text])
      post({
        type: 'done',
        jobId,
        summary: {
          text,
          keyPoints,
          wordCount: countWords(text),
          model: summaryModelId,
        },
      })
    } catch (error) {
      post({
        type: 'error',
        jobId,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return { handleMessage }
}
