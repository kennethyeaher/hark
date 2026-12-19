// records a lecture from the microphone with MediaRecorder and hands back a File, so the New
// recording sheet can treat it like an upload

/** the container types hark asks for, best first. Chrome and Firefox take webm, Safari takes mp4 */
export const recordingTypes = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

/** the file extension for each container, all of them on the upload list too */
const extensionsByContainer = { 'audio/webm': '.webm', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg' }

const monthNames = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/** how often the recorder hands over audio, so a long recording is never held in one piece */
const sliceMilliseconds = 1000

/**
 * check whether this browser can record from the microphone.
 * @param {{ navigator?: object, MediaRecorder?: unknown }} [scope] where to look, the page's
 *   global object by default
 * @returns {boolean} true when getUserMedia and MediaRecorder both exist
 */
export function isMicrophoneSupported(scope = globalThis) {
  return (
    typeof scope?.navigator?.mediaDevices?.getUserMedia === 'function' &&
    typeof scope?.MediaRecorder === 'function'
  )
}

/**
 * pick the first recording type the browser supports.
 * @param {(type: string) => boolean} isTypeSupported the browser's check for one type
 * @returns {string} the type, or an empty string to let the browser choose
 * @throws {TypeError} when isTypeSupported is not a function
 */
export function pickRecordingType(isTypeSupported) {
  if (typeof isTypeSupported !== 'function') {
    throw new TypeError('pickRecordingType needs the isTypeSupported function')
  }
  return recordingTypes.find((type) => isTypeSupported(type)) ?? ''
}

/**
 * drop the codec list from a type, since a stored file only needs its container.
 * @param {string} mimeType a type such as `audio/webm;codecs=opus`
 * @returns {string} the container, such as `audio/webm`
 */
function readContainer(mimeType) {
  return mimeType.split(';')[0].trim().toLowerCase()
}

/**
 * name a finished recording by when it started, so the title in the library says which
 * lecture it was.
 * @param {Date} startedAt when the recording started
 * @param {string} mimeType the type the recorder wrote
 * @returns {string} a name such as `Recording Dec 18 at 8.51 PM.webm`
 * @throws {TypeError} when startedAt is not a valid date or mimeType is not a string
 */
export function buildRecordingFileName(startedAt, mimeType) {
  if (!(startedAt instanceof Date) || Number.isNaN(startedAt.getTime())) {
    throw new TypeError(`buildRecordingFileName needs a valid date, got ${String(startedAt)}`)
  }
  if (typeof mimeType !== 'string') {
    throw new TypeError(`buildRecordingFileName needs a type, got ${String(mimeType)}`)
  }
  const hours = startedAt.getHours()
  const hourOnClock = hours % 12 === 0 ? 12 : hours % 12
  const minutes = String(startedAt.getMinutes()).padStart(2, '0')
  const half = hours < 12 ? 'AM' : 'PM'
  const day = `${monthNames[startedAt.getMonth()]} ${startedAt.getDate()}`
  const extension = extensionsByContainer[readContainer(mimeType)] ?? '.webm'
  return `Recording ${day} at ${hourOnClock}.${minutes} ${half}${extension}`
}

/**
 * turn a microphone failure into a sentence a student can act on.
 * @param {{ name?: string, message?: string } | null | undefined} error what getUserMedia or
 *   the recorder threw
 * @returns {string} the message for the sheet
 */
export function describeMicrophoneError(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return "Hark is not allowed to use the microphone. Allow it in the browser's site settings, then try again."
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No microphone was found. Plug one in or check the system sound settings, then try again.'
    case 'NotReadableError':
    case 'AbortError':
      return 'The microphone could not be opened. Another app may be using it.'
    default:
      return `The recording could not start: ${error?.message || 'unknown error'}`
  }
}

/**
 * find the loudest sample in one frame of time domain audio.
 * @param {Uint8Array} bytes samples from an analyser, where 128 is silence
 * @returns {number} the peak from 0, silence, to 1, full scale
 * @throws {TypeError} when bytes is not a Uint8Array
 */
export function readPeakLevel(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    throw new TypeError('readPeakLevel needs a Uint8Array of samples')
  }
  let peak = 0
  for (const byte of bytes) peak = Math.max(peak, Math.abs(byte - 128))
  return Math.min(1, peak / 128)
}

/**
 * listen to a stream with an analyser, so the sheet can show that the microphone hears sound.
 * @param {MediaStream} stream the microphone stream
 * @returns {{ read: () => number, close: () => void } | null} the meter, or null in a browser
 *   with no AudioContext
 */
export function createLevelMeter(stream) {
  if (typeof globalThis.AudioContext !== 'function') return null
  const context = new AudioContext()
  const source = context.createMediaStreamSource(stream)
  const analyser = context.createAnalyser()
  analyser.fftSize = 512
  source.connect(analyser)
  const bytes = new Uint8Array(analyser.fftSize)
  return {
    read() {
      analyser.getByteTimeDomainData(bytes)
      return readPeakLevel(bytes)
    },
    close() {
      source.disconnect()
      if (context.state !== 'closed') context.close()
    },
  }
}

/**
 * ask for the microphone and start recording. the audio stays in memory until the recording
 * stops, and the microphone is released on stop, cancel, and every failure.
 * @param {{ mediaDevices?: { getUserMedia: Function },
 *   createRecorder?: (stream: MediaStream, options: object) => MediaRecorder,
 *   isTypeSupported?: (type: string) => boolean,
 *   createMeter?: (stream: MediaStream) => ({ read: () => number, close: () => void } | null),
 *   now?: () => Date }} [options] the browser pieces, replaced by fakes in tests
 * @returns {Promise<{ startedAt: Date, finished: Promise<File | null>, stop: () => void,
 *   cancel: () => void, readLevel: () => number | null }>} the running recording. `finished`
 *   resolves with the File after stop, or with null after cancel, and rejects when the
 *   recorder fails or no audio was captured
 * @throws {DOMException} when the browser refuses the microphone or has none
 */
export async function startMicrophoneRecording({
  mediaDevices = globalThis.navigator?.mediaDevices,
  createRecorder = (stream, options) => new MediaRecorder(stream, options),
  isTypeSupported = (type) => MediaRecorder.isTypeSupported(type),
  createMeter = createLevelMeter,
  now = () => new Date(),
} = {}) {
  if (typeof mediaDevices?.getUserMedia !== 'function') {
    throw new TypeError('this browser cannot record from the microphone')
  }
  const stream = await mediaDevices.getUserMedia({ audio: true })

  /**
   * stop every track, which turns the browser's recording indicator off.
   * @returns {void}
   */
  const releaseStream = () => stream.getTracks().forEach((track) => track.stop())

  // a recorder that cannot be built must not leave the microphone open
  let recorder
  let meter
  try {
    const mimeType = pickRecordingType(isTypeSupported)
    recorder = createRecorder(stream, mimeType ? { mimeType } : {})
    meter = createMeter(stream)
  } catch (error) {
    releaseStream()
    throw error
  }

  const startedAt = now()
  const chunks = []
  let isCancelled = false

  const finished = new Promise((resolve, reject) => {
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data?.size > 0) chunks.push(event.data)
    })
    recorder.addEventListener('error', (event) => {
      releaseStream()
      meter?.close()
      reject(event.error ?? new Error('the recorder stopped with an error'))
    })
    // stop also fires when the microphone is unplugged, so whatever was captured is kept
    recorder.addEventListener('stop', () => {
      releaseStream()
      meter?.close()
      if (isCancelled) {
        resolve(null)
        return
      }
      if (chunks.length === 0) {
        reject(new Error('the microphone recorded no audio'))
        return
      }
      const mimeType = recorder.mimeType || chunks[0].type || 'audio/webm'
      resolve(
        new File(chunks, buildRecordingFileName(startedAt, mimeType), {
          type: readContainer(mimeType),
          lastModified: startedAt.getTime(),
        })
      )
    })
  })
  recorder.start(sliceMilliseconds)

  /**
   * end the recording. `finished` settles once the recorder has handed over its last audio.
   * @returns {void}
   */
  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop()
  }

  return {
    startedAt,
    finished,
    stop,
    cancel() {
      isCancelled = true
      stop()
    },
    readLevel: () => (meter ? meter.read() : null),
  }
}
