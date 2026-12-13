// post transcription pipeline helpers: generate summaries and build embedded search passages

import {
  buildMomentPassages,
  buildNotePassages,
  buildSummaryPassages,
  buildTranscriptPassages,
} from '../search/passages.js'

/**
 * embed a list of text passages and attach each Float32Array vector to its passage.
 * @param {Array<{ id: string, recordingId: string, kind: string, text: string,
 *   startSeconds: number | null }>} rawPassages passages without vectors
 * @param {{ embed: Function }} embeddingClient minilm worker client
 * @param {{ onDownload?: Function, onReady?: Function, onProgress?: Function }} [callbacks]
 *   progress callbacks
 * @returns {Promise<object[]>} passages with vectors attached
 */
export async function embedPassages(rawPassages, embeddingClient, callbacks = {}) {
  if (rawPassages.length === 0) return []
  const vectors = await embeddingClient.embed({
    texts: rawPassages.map((passage) => passage.text),
    onDownload: callbacks.onDownload,
    onReady: callbacks.onReady,
    onProgress: callbacks.onProgress,
  })
  return rawPassages.map((passage, index) => ({
    ...passage,
    vector: vectors[index],
  }))
}

/**
 * build and save embedded passages for one kind of a recording's content.
 * @param {{ recordingId: string, kind: 'transcript' | 'note' | 'moment' | 'summary',
 *   store: object, embeddingClient: { embed: Function },
 *   onDownload?: Function, onReady?: Function, onProgress?: Function }} options
 *   target recording, kind, data store, and embedding client
 * @returns {Promise<number>} number of passages stored
 */
export async function rebuildPassagesForKind({
  recordingId,
  kind,
  store,
  embeddingClient,
  onDownload,
  onReady,
  onProgress,
}) {
  let raw = []
  if (kind === 'transcript') {
    const segments = await store.listSegmentsForRecording(recordingId)
    raw = buildTranscriptPassages(recordingId, segments)
  } else if (kind === 'note') {
    const note = await store.getNote(recordingId)
    raw = note ? buildNotePassages(recordingId, note.body) : []
  } else if (kind === 'moment') {
    const moments = await store.listMomentsForRecording(recordingId)
    raw = buildMomentPassages(recordingId, moments)
  } else if (kind === 'summary') {
    const summary = await store.getSummary(recordingId)
    raw = buildSummaryPassages(recordingId, summary)
  }

  const embedded = await embedPassages(raw, embeddingClient, { onDownload, onReady, onProgress })
  await store.replacePassages(recordingId, kind, embedded)
  return embedded.length
}

/**
 * build and save embedded passages for all four kinds of a recording in one batched embed pass,
 * so progress reports cleanly across every passage of the recording.
 * @param {{ recordingId: string, store: object, embeddingClient: { embed: Function },
 *   isCancelled: () => boolean, onDownload?: Function, onReady?: Function,
 *   onProgress?: Function }} options recording, store, client, cancel check, and callbacks
 * @returns {Promise<number>} total passages stored
 */
export async function indexAllPassages({
  recordingId,
  store,
  embeddingClient,
  isCancelled,
  onDownload,
  onReady,
  onProgress,
}) {
  const [segments, note, moments, summary] = await Promise.all([
    store.listSegmentsForRecording(recordingId),
    store.getNote(recordingId),
    store.listMomentsForRecording(recordingId),
    store.getSummary(recordingId),
  ])
  if (isCancelled()) return 0

  const byKind = {
    transcript: buildTranscriptPassages(recordingId, segments),
    note: note ? buildNotePassages(recordingId, note.body) : [],
    moment: buildMomentPassages(recordingId, moments),
    summary: buildSummaryPassages(recordingId, summary),
  }
  const combined = [...byKind.transcript, ...byKind.note, ...byKind.moment, ...byKind.summary]
  const embedded = await embedPassages(combined, embeddingClient, {
    onDownload,
    onReady,
    onProgress,
  })
  if (isCancelled()) return 0

  // split embedded passages back by kind and replace each kind in storage
  let offset = 0
  for (const kind of ['transcript', 'note', 'moment', 'summary']) {
    const count = byKind[kind].length
    const slice = embedded.slice(offset, offset + count)
    offset += count
    await store.replacePassages(recordingId, kind, slice)
    if (isCancelled()) return offset
  }
  return embedded.length
}
