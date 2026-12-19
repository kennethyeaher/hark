import { describe, expect, it, vi } from 'vitest'
import {
  buildRecordingFileName,
  describeMicrophoneError,
  isMicrophoneSupported,
  pickRecordingType,
  readPeakLevel,
  recordingTypes,
  startMicrophoneRecording,
} from '../../src/audio/microphone.js'

/**
 * build a fake microphone stream whose tracks record that they were stopped.
 * @returns {{ stream: object, tracks: Array<{ stop: Function }> }} the stream and its tracks
 */
function createFakeStream() {
  const tracks = [{ stop: vi.fn() }]
  return { stream: { getTracks: () => tracks }, tracks }
}

/**
 * build a fake MediaRecorder that hands over the given chunks when it stops.
 * @param {{ chunks?: Blob[], mimeType?: string }} [options] what the recorder captured
 * @returns {EventTarget & { start: Function, stop: Function, state: string, mimeType: string }}
 *   the recorder
 */
function createFakeRecorder({
  chunks = [new Blob(['abc'])],
  mimeType = 'audio/webm;codecs=opus',
} = {}) {
  const recorder = new EventTarget()
  recorder.state = 'inactive'
  recorder.mimeType = mimeType
  recorder.start = vi.fn(() => {
    recorder.state = 'recording'
  })
  recorder.stop = vi.fn(() => {
    recorder.state = 'inactive'
    for (const data of chunks) {
      recorder.dispatchEvent(Object.assign(new Event('dataavailable'), { data }))
    }
    recorder.dispatchEvent(new Event('stop'))
  })
  return recorder
}

/**
 * start a recording against fakes.
 * @param {object} [recorderOptions] options for the fake recorder
 * @returns {Promise<{ running: object, recorder: object, tracks: object[], meter: object }>} the
 *   running recording and the fakes behind it
 */
async function startWithFakes(recorderOptions) {
  const { stream, tracks } = createFakeStream()
  const recorder = createFakeRecorder(recorderOptions)
  const meter = { read: vi.fn(() => 0.5), close: vi.fn() }
  const running = await startMicrophoneRecording({
    mediaDevices: { getUserMedia: vi.fn(async () => stream) },
    createRecorder: () => recorder,
    isTypeSupported: () => true,
    createMeter: () => meter,
    now: () => new Date(2026, 11, 18, 20, 51),
  })
  return { running, recorder, tracks, meter }
}

describe('isMicrophoneSupported', () => {
  it('needs both getUserMedia and MediaRecorder', () => {
    const navigator = { mediaDevices: { getUserMedia: () => {} } }
    expect(isMicrophoneSupported({ navigator, MediaRecorder: function () {} })).toBe(true)
    expect(isMicrophoneSupported({ navigator })).toBe(false)
    expect(isMicrophoneSupported({ navigator: {}, MediaRecorder: function () {} })).toBe(false)
    expect(isMicrophoneSupported({})).toBe(false)
  })
})

describe('pickRecordingType', () => {
  it('takes the first type the browser supports', () => {
    expect(pickRecordingType(() => true)).toBe(recordingTypes[0])
    expect(pickRecordingType((type) => type === 'audio/mp4')).toBe('audio/mp4')
  })

  it('leaves the choice to the browser when nothing on the list is supported', () => {
    expect(pickRecordingType(() => false)).toBe('')
  })

  it('rejects a missing check', () => {
    expect(() => pickRecordingType(null)).toThrow(TypeError)
  })
})

describe('buildRecordingFileName', () => {
  it('names the recording by its start time with the extension for its container', () => {
    const evening = new Date(2026, 11, 18, 20, 51)
    expect(buildRecordingFileName(evening, 'audio/webm;codecs=opus')).toBe(
      'Recording Dec 18 at 8.51 PM.webm'
    )
    expect(buildRecordingFileName(evening, 'audio/mp4')).toBe('Recording Dec 18 at 8.51 PM.m4a')
    expect(buildRecordingFileName(evening, 'audio/ogg; codecs=opus')).toBe(
      'Recording Dec 18 at 8.51 PM.ogg'
    )
  })

  it('writes midnight and noon as 12 and pads the minutes', () => {
    expect(buildRecordingFileName(new Date(2026, 0, 5, 0, 5), 'audio/webm')).toBe(
      'Recording Jan 5 at 12.05 AM.webm'
    )
    expect(buildRecordingFileName(new Date(2026, 0, 5, 12, 0), 'audio/webm')).toBe(
      'Recording Jan 5 at 12.00 PM.webm'
    )
  })

  it('falls back to webm for a container it does not know', () => {
    expect(buildRecordingFileName(new Date(2026, 0, 5, 9, 30), 'audio/x-unknown')).toMatch(
      /\.webm$/
    )
  })

  it('rejects a bad date or type', () => {
    expect(() => buildRecordingFileName(new Date('nope'), 'audio/webm')).toThrow(TypeError)
    expect(() => buildRecordingFileName(new Date(), null)).toThrow(TypeError)
  })
})

describe('describeMicrophoneError', () => {
  it('explains a refused permission, a missing microphone, and a busy one', () => {
    expect(describeMicrophoneError({ name: 'NotAllowedError' })).toMatch(/not allowed/)
    expect(describeMicrophoneError({ name: 'NotFoundError' })).toMatch(/No microphone was found/)
    expect(describeMicrophoneError({ name: 'NotReadableError' })).toMatch(/Another app/)
  })

  it('passes any other reason through', () => {
    expect(describeMicrophoneError(new Error('device lost'))).toBe(
      'The recording could not start: device lost'
    )
    expect(describeMicrophoneError(null)).toBe('The recording could not start: unknown error')
  })
})

describe('readPeakLevel', () => {
  it('reads silence as 0 and full scale as 1', () => {
    expect(readPeakLevel(new Uint8Array([128, 128, 128]))).toBe(0)
    expect(readPeakLevel(new Uint8Array([128, 0, 128]))).toBe(1)
    expect(readPeakLevel(new Uint8Array([128, 192, 100]))).toBe(0.5)
  })

  it('rejects anything but bytes', () => {
    expect(() => readPeakLevel([128])).toThrow(TypeError)
  })
})

describe('startMicrophoneRecording', () => {
  it('starts the recorder in slices and reads the level from the meter', async () => {
    const { running, recorder } = await startWithFakes()
    expect(recorder.start).toHaveBeenCalledWith(1000)
    expect(running.startedAt).toEqual(new Date(2026, 11, 18, 20, 51))
    expect(running.readLevel()).toBe(0.5)
  })

  it('hands back a named audio file on stop and releases the microphone', async () => {
    const { running, tracks, meter } = await startWithFakes({
      chunks: [new Blob(['abc']), new Blob(['de'])],
    })
    running.stop()
    const file = await running.finished
    expect(file).toBeInstanceOf(File)
    expect(file.name).toBe('Recording Dec 18 at 8.51 PM.webm')
    expect(file.type).toBe('audio/webm')
    expect(file.size).toBe(5)
    expect(file.lastModified).toBe(new Date(2026, 11, 18, 20, 51).getTime())
    expect(tracks[0].stop).toHaveBeenCalledTimes(1)
    expect(meter.close).toHaveBeenCalledTimes(1)
  })

  it('resolves with null on cancel and still releases the microphone', async () => {
    const { running, tracks } = await startWithFakes()
    running.cancel()
    expect(await running.finished).toBeNull()
    expect(tracks[0].stop).toHaveBeenCalledTimes(1)
  })

  it('stops the recorder only once', async () => {
    const { running, recorder } = await startWithFakes()
    running.stop()
    running.stop()
    running.cancel()
    await running.finished
    expect(recorder.stop).toHaveBeenCalledTimes(1)
  })

  it('rejects when nothing was captured', async () => {
    const { running } = await startWithFakes({ chunks: [] })
    running.stop()
    await expect(running.finished).rejects.toThrow('the microphone recorded no audio')
  })

  it('rejects and releases the microphone when the recorder fails', async () => {
    const { running, recorder, tracks } = await startWithFakes()
    recorder.dispatchEvent(Object.assign(new Event('error'), { error: new Error('disk full') }))
    await expect(running.finished).rejects.toThrow('disk full')
    expect(tracks[0].stop).toHaveBeenCalled()
  })

  it('works without a level meter', async () => {
    const { stream } = createFakeStream()
    const running = await startMicrophoneRecording({
      mediaDevices: { getUserMedia: async () => stream },
      createRecorder: () => createFakeRecorder(),
      isTypeSupported: () => false,
      createMeter: () => null,
    })
    expect(running.readLevel()).toBeNull()
    running.cancel()
    await running.finished
  })

  it('asks the recorder for the supported type, or none when the list has no match', async () => {
    const { stream } = createFakeStream()
    const createRecorder = vi.fn(() => createFakeRecorder())
    const options = {
      mediaDevices: { getUserMedia: async () => stream },
      createRecorder,
      createMeter: () => null,
    }
    await startMicrophoneRecording({ ...options, isTypeSupported: (type) => type === 'audio/mp4' })
    await startMicrophoneRecording({ ...options, isTypeSupported: () => false })
    expect(createRecorder.mock.calls[0][1]).toEqual({ mimeType: 'audio/mp4' })
    expect(createRecorder.mock.calls[1][1]).toEqual({})
  })

  it('releases the microphone when the recorder cannot be built', async () => {
    const { stream, tracks } = createFakeStream()
    await expect(
      startMicrophoneRecording({
        mediaDevices: { getUserMedia: async () => stream },
        createRecorder: () => {
          throw new Error('no recorder')
        },
        isTypeSupported: () => true,
        createMeter: () => null,
      })
    ).rejects.toThrow('no recorder')
    expect(tracks[0].stop).toHaveBeenCalledTimes(1)
  })

  it('passes a refused permission through and rejects a browser with no microphone api', async () => {
    const refusal = Object.assign(new Error('denied'), { name: 'NotAllowedError' })
    await expect(
      startMicrophoneRecording({
        mediaDevices: { getUserMedia: async () => Promise.reject(refusal) },
      })
    ).rejects.toBe(refusal)
    await expect(startMicrophoneRecording({ mediaDevices: {} })).rejects.toThrow(TypeError)
  })
})
