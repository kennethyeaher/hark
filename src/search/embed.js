// batch text embedding logic that runs inside the embedding worker

import { createDownloadTracker } from '../transcription/progress.js'

/** hugging face model id used for on device semantic embeddings */
export const embeddingModelId = 'Xenova/all-MiniLM-L6-v2'

/** number of texts embedded in one model call */
export const defaultBatchSize = 16

/**
 * slice a transformers.js feature extraction tensor into one Float32Array per input text.
 * @param {{ data: Float32Array | number[], dims: number[] }} tensor model output tensor
 * @param {number} batchLength number of texts in the batch
 * @returns {Float32Array[]} one normalized vector per text
 */
function unpackVectors(tensor, batchLength) {
  const data = tensor.data
  const dims = tensor.dims
  const width = dims[dims.length - 1]
  const vectors = []
  for (let row = 0; row < batchLength; row += 1) {
    const start = row * width
    const slice = data.slice(start, start + width)
    vectors.push(slice instanceof Float32Array ? slice : new Float32Array(slice))
  }
  return vectors
}

/**
 * create the worker side embedder. takes injected loadPipeline and post so tests can run
 * with a fake model and no browser worker.
 * @param {{ loadPipeline: (modelId: string, options: object) => Promise<Function>,
 *   post: (message: object) => void, batchSize?: number }} services model loader and poster
 * @returns {{ handleMessage: (message: object) => Promise<void> }} message handler
 */
export function createEmbedder({ loadPipeline, post, batchSize = defaultBatchSize }) {
  let cachedPipeline = null

  /**
   * load MiniLM once on wasm, forwarding download progress for the active job.
   * @param {number} jobId active job id
   * @returns {Promise<Function>} the feature extraction pipeline
   */
  async function getPipeline(jobId) {
    if (cachedPipeline) {
      post({ type: 'ready', jobId })
      return cachedPipeline
    }
    const tracker = createDownloadTracker()
    cachedPipeline = await loadPipeline(embeddingModelId, {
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
   * embed a list of texts in batches and post the resulting Float32Arrays.
   * @param {{ type: string, jobId: number, texts: string[] }} message work request
   * @returns {Promise<void>} resolves once done or error has been posted
   */
  async function handleMessage(message) {
    if (!message || message.type !== 'embed') return
    const { jobId, texts } = message
    try {
      if (!Array.isArray(texts)) {
        throw new TypeError(`texts must be an array, got ${String(texts)}`)
      }
      if (texts.length === 0) {
        post({ type: 'done', jobId, vectors: [] })
        return
      }
      const runModel = await getPipeline(jobId)
      const vectors = []
      for (let offset = 0; offset < texts.length; offset += batchSize) {
        const batch = texts.slice(offset, offset + batchSize)
        const tensor = await runModel(batch, { pooling: 'mean', normalize: true })
        vectors.push(...unpackVectors(tensor, batch.length))
        post({
          type: 'progress',
          jobId,
          completed: Math.min(offset + batch.length, texts.length),
          total: texts.length,
        })
      }
      post({ type: 'done', jobId, vectors })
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
