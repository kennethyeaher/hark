import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEmbedder, embeddingModelId } from '../../src/search/embed.js'
import { createEmbeddingClient } from '../../src/search/client.js'

describe('createEmbedder', () => {
  it('embeds texts in batches with mean pooling and normalization and reports progress', async () => {
    const messages = []
    const runModel = vi.fn(async (batch) => ({
      dims: [batch.length, 3],
      data: new Float32Array(batch.flatMap((_, index) => [1, index, 0])),
    }))
    const loadPipeline = vi.fn(async (modelId, options) => {
      options.progress_callback({
        status: 'progress',
        name: modelId,
        file: 'model.onnx',
        loaded: 20,
        total: 100,
      })
      return runModel
    })

    const embedder = createEmbedder({
      loadPipeline,
      post: (message) => messages.push(message),
      batchSize: 2,
    })

    await embedder.handleMessage({
      type: 'embed',
      jobId: 1,
      texts: ['first', 'second', 'third'],
    })

    expect(loadPipeline).toHaveBeenCalledWith(
      embeddingModelId,
      expect.objectContaining({ device: 'wasm' })
    )
    expect(runModel).toHaveBeenCalledTimes(2)
    expect(runModel).toHaveBeenNthCalledWith(1, ['first', 'second'], {
      pooling: 'mean',
      normalize: true,
    })
    expect(messages.filter((message) => message.type === 'progress')).toEqual([
      { type: 'progress', jobId: 1, completed: 2, total: 3 },
      { type: 'progress', jobId: 1, completed: 3, total: 3 },
    ])
    const done = messages.find((message) => message.type === 'done')
    expect(done.vectors).toHaveLength(3)
    expect(done.vectors[0]).toBeInstanceOf(Float32Array)
    expect([...done.vectors[1]]).toEqual([1, 1, 0])
  })

  it('returns an empty list without loading the model for empty input', async () => {
    const messages = []
    const loadPipeline = vi.fn()
    const embedder = createEmbedder({ loadPipeline, post: (message) => messages.push(message) })
    await embedder.handleMessage({ type: 'embed', jobId: 2, texts: [] })
    expect(loadPipeline).not.toHaveBeenCalled()
    expect(messages).toEqual([{ type: 'done', jobId: 2, vectors: [] }])
  })
})

class FakeWorker {
  constructor() {
    this.posted = []
    this.terminated = false
    FakeWorker.instances.push(this)
  }
  postMessage(message) {
    this.posted.push(message)
  }
  terminate() {
    this.terminated = true
  }
  emit(data) {
    this.onmessage?.({ data })
  }
}
FakeWorker.instances = []

describe('createEmbeddingClient', () => {
  const originalWorker = globalThis.Worker

  beforeEach(() => {
    FakeWorker.instances = []
    globalThis.Worker = FakeWorker
  })

  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  it('starts lazily, returns vectors, and terminates on close', async () => {
    const client = createEmbeddingClient()
    const onProgress = vi.fn()
    const promise = client.embed({ texts: ['query'], onProgress })
    const worker = FakeWorker.instances[0]
    const { jobId } = worker.posted[0]
    worker.emit({ type: 'progress', jobId, completed: 1, total: 1 })
    worker.emit({ type: 'done', jobId, vectors: [new Float32Array([0.6, 0.8])] })

    const vectors = await promise
    expect(onProgress).toHaveBeenCalledWith({ completed: 1, total: 1 })
    expect(vectors).toHaveLength(1)

    client.close()
    expect(worker.terminated).toBe(true)
  })
})
