import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSummaryClient } from '../../src/summary/client.js'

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
  crash(message) {
    this.onerror?.({ message })
  }
}
FakeWorker.instances = []

const originalWorker = globalThis.Worker

beforeEach(() => {
  FakeWorker.instances = []
  globalThis.Worker = FakeWorker
})

afterEach(() => {
  globalThis.Worker = originalWorker
})

describe('createSummaryClient', () => {
  it('starts the worker lazily, forwards progress, and resolves with the summary', async () => {
    const client = createSummaryClient()
    expect(FakeWorker.instances).toHaveLength(0)

    const onDownload = vi.fn()
    const onReady = vi.fn()
    const onProgress = vi.fn()
    const promise = client.summarize({
      segments: [{ startSeconds: 0, text: 'Hello world.' }],
      onDownload,
      onReady,
      onProgress,
    })

    expect(FakeWorker.instances).toHaveLength(1)
    const worker = FakeWorker.instances[0]
    const { jobId } = worker.posted[0]
    worker.emit({ type: 'download', jobId, fraction: 0.5, loadedBytes: 50, totalBytes: 100 })
    worker.emit({ type: 'ready', jobId })
    worker.emit({ type: 'progress', jobId, completed: 1, total: 2 })
    worker.emit({
      type: 'done',
      jobId,
      summary: { text: 'Hello.', keyPoints: ['Hello.'], wordCount: 1, model: 'test' },
    })

    const result = await promise
    expect(onDownload).toHaveBeenCalledWith({ fraction: 0.5, loadedBytes: 50, totalBytes: 100 })
    expect(onReady).toHaveBeenCalledTimes(1)
    expect(onProgress).toHaveBeenCalledWith({ completed: 1, total: 2 })
    expect(result.text).toBe('Hello.')

    client.close()
    expect(worker.terminated).toBe(true)
  })

  it('rejects a second concurrent job and rejects with AbortError on cancel', async () => {
    const client = createSummaryClient()
    const first = client.summarize({ segments: [{ startSeconds: 0, text: 'Line.' }] })
    await expect(client.summarize({ segments: [] })).rejects.toThrow(/already running/)
    client.cancel()
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    expect(FakeWorker.instances[0].terminated).toBe(true)
  })

  it('drops a crashed worker and rejects the active job', async () => {
    const client = createSummaryClient()
    const promise = client.summarize({ segments: [{ startSeconds: 0, text: 'Line.' }] })
    FakeWorker.instances[0].crash('out of memory')
    await expect(promise).rejects.toThrow(/out of memory/)
    expect(FakeWorker.instances[0].terminated).toBe(true)
  })
})
