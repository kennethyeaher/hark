// the page side of summarization: starts the worker lazily, sends segments, and returns the summary

/**
 * check that an optional callback is a function when it is given.
 * @param {unknown} callback value to check
 * @param {string} label name used in the error message
 * @returns {void}
 * @throws {TypeError} when callback is given and is not a function
 */
function assertOptionalFunction(callback, label) {
  if (callback !== undefined && typeof callback !== 'function') {
    throw new TypeError(`${label} must be a function, got ${String(callback)}`)
  }
}

/**
 * create a client that runs one summary job at a time in a module worker.
 * the worker starts lazily on the first call.
 * @returns {{ summarize: Function, cancel: Function, close: Function }} the client
 */
export function createSummaryClient() {
  let worker = null
  let pending = null
  let nextJobId = 1

  /**
   * reject the active job, if there is one.
   * @param {Error} error error to reject with
   * @returns {void}
   */
  function rejectPending(error) {
    const job = pending
    pending = null
    job?.reject(error)
  }

  /**
   * route one message from the worker to the pending job.
   * @param {MessageEvent} event message from the worker
   * @returns {void}
   */
  function handleWorkerMessage(event) {
    const message = event.data
    if (!pending || (message.jobId != null && message.jobId !== pending.jobId)) return

    switch (message.type) {
      case 'download':
        pending.onDownload?.({
          fraction: message.fraction,
          loadedBytes: message.loadedBytes,
          totalBytes: message.totalBytes,
        })
        break
      case 'ready':
        pending.onReady?.()
        break
      case 'progress':
        pending.onProgress?.({
          completed: message.completed,
          total: message.total,
        })
        break
      case 'done': {
        const job = pending
        pending = null
        job.resolve(message.summary)
        break
      }
      case 'error':
        rejectPending(new Error(message.message))
        break
    }
  }

  /**
   * start the worker if it is not running.
   * @returns {Worker} the running worker
   */
  function ensureWorker() {
    if (worker) return worker
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = handleWorkerMessage
    /**
     * drop a crashed worker and reject the active job.
     * @param {ErrorEvent} event the error from the worker
     * @returns {void}
     */
    worker.onerror = (event) => {
      worker?.terminate()
      worker = null
      rejectPending(new Error(`the summary worker stopped: ${event.message ?? 'unknown error'}`))
    }
    return worker
  }

  /**
   * summarize a list of transcript segments.
   * @param {{ segments: object[],
   *   onDownload?: (progress: { fraction: number, loadedBytes: number, totalBytes: number }) => void,
   *   onReady?: () => void,
   *   onProgress?: (progress: { completed: number, total: number }) => void }} options
   *   segments and progress callbacks
   * @returns {Promise<{ text: string, keyPoints: string[], wordCount: number, model: string }>}
   *   the generated summary and key points
   * @throws {TypeError} when segments is not an array or a callback is not a function
   * @throws {Error} when a summary is already running
   * @throws {DOMException} an AbortError when cancel is called before completion
   */
  async function summarize({ segments, onDownload, onReady, onProgress }) {
    if (!Array.isArray(segments)) {
      throw new TypeError(`segments must be an array, got ${String(segments)}`)
    }
    assertOptionalFunction(onDownload, 'onDownload')
    assertOptionalFunction(onReady, 'onReady')
    assertOptionalFunction(onProgress, 'onProgress')
    if (pending) {
      throw new Error('a summary is already running, cancel it first')
    }

    const jobId = nextJobId
    nextJobId += 1
    return new Promise((resolve, reject) => {
      pending = { jobId, onDownload, onReady, onProgress, resolve, reject }
      try {
        ensureWorker().postMessage({ type: 'summarize', jobId, segments })
      } catch (error) {
        pending = null
        throw error
      }
    })
  }

  /**
   * stop any running job and terminate the worker.
   * @returns {void}
   */
  function cancel() {
    worker?.terminate()
    worker = null
    rejectPending(new DOMException('the summary was cancelled', 'AbortError'))
  }

  /**
   * release the worker when idle so another model worker can use the memory.
   * @returns {void}
   */
  function close() {
    if (pending) {
      cancel()
      return
    }
    worker?.terminate()
    worker = null
  }

  return { summarize, cancel, close }
}
