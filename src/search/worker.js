// the module worker that runs minilm off the main thread. all logic lives in embed.js.

import { env, pipeline } from '@huggingface/transformers'
import { createEmbedder } from './embed.js'
import onnxRuntimeWasmUrl from '/onnx-runtime/wasm?url'
import onnxRuntimeLoaderUrl from '/onnx-runtime/loader?url'

// models come only from the hugging face hub and stay in the browser cache after the first visit
env.allowLocalModels = false
env.useBrowserCache = true

// serve the onnx runtime from the site so the model download is the only external request
env.backends.onnx.wasm.wasmPaths = { wasm: onnxRuntimeWasmUrl, mjs: onnxRuntimeLoaderUrl }

const embedder = createEmbedder({
  /**
   * build a feature extraction pipeline for one model.
   * @param {string} modelId hugging face model id
   * @param {object} options pipeline options, including device and progress_callback
   * @returns {Promise<Function>} the pipeline
   */
  loadPipeline: (modelId, options) => pipeline('feature-extraction', modelId, options),
  /**
   * send a message to the page.
   * @param {object} message message to send
   * @returns {void}
   */
  post: (message) => self.postMessage(message),
})

/**
 * hand each message from the page to the embedder.
 * @param {MessageEvent} event message from the page
 * @returns {Promise<void>} resolves once the message is handled
 */
self.onmessage = (event) => embedder.handleMessage(event.data)
