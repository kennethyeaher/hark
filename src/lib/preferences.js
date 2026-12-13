// user preferences stored in localstorage, wrapped in try/catch so restricted browsers stay working

import { defaultModelKey, transcriptionModels } from '../transcription/models.js'

// valid appearance modes matching the data-theme attribute on the html element
export const themeOptions = ['light', 'dark', 'system']

const storageKey = 'hark.preferences'

// default values used before the user changes any setting or when storage is unavailable
export const defaultPreferences = Object.freeze({
  theme: 'system',
  defaultModel: defaultModelKey,
  autoSummarize: true,
  autoIndex: true,
  keepAudio: true,
})

const listeners = new Set()

/**
 * check whether a preference value is valid for its key.
 * @param {string} key preference name
 * @param {unknown} value candidate value
 * @returns {boolean} true when the value is allowed for that key
 */
function isValidPreference(key, value) {
  if (key === 'theme') return typeof value === 'string' && themeOptions.includes(value)
  if (key === 'defaultModel') {
    return typeof value === 'string' && Object.hasOwn(transcriptionModels, value)
  }
  if (key === 'autoSummarize' || key === 'autoIndex' || key === 'keepAudio') {
    return typeof value === 'boolean'
  }
  return false
}

/**
 * read the raw preferences object from localstorage, returning an empty object on any error.
 * @returns {Record<string, unknown>} stored key value pairs
 */
function readStored() {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * write the preferences object to localstorage, ignoring storage quota or privacy blocks.
 * @param {Record<string, unknown>} values complete preferences object
 * @returns {void}
 */
function writeStored(values) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(values))
  } catch {
    // private browsing or disabled storage keeps the preference in memory for this session
  }
}

/**
 * return all user preferences with defaults filled in for missing or invalid entries.
 * @returns {{ theme: string, defaultModel: string, autoSummarize: boolean,
 *   autoIndex: boolean, keepAudio: boolean }} current preferences
 */
export function getAllPreferences() {
  const stored = readStored()
  const result = { ...defaultPreferences }
  for (const key of Object.keys(defaultPreferences)) {
    if (isValidPreference(key, stored[key])) {
      result[key] = stored[key]
    }
  }
  return result
}

/**
 * read one user preference by key.
 * @param {keyof typeof defaultPreferences} key preference name
 * @returns {string | boolean} the saved value, or its default
 * @throws {Error} when key is not a known preference
 */
export function getPreference(key) {
  if (!Object.hasOwn(defaultPreferences, key)) {
    throw new Error(`getPreference does not know the setting ${String(key)}`)
  }
  return getAllPreferences()[key]
}

/**
 * apply the chosen theme mode to the root html element.
 * @param {string} theme one of light, dark, or system
 * @returns {void}
 * @throws {Error} when theme is not a known option
 */
export function applyTheme(theme) {
  if (!isValidPreference('theme', theme)) {
    throw new Error(`applyTheme needs light, dark, or system, and got ${String(theme)}`)
  }
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = theme
  }
}

/**
 * save one user preference, apply any immediate effect, and notify listeners.
 * @param {keyof typeof defaultPreferences} key preference name
 * @param {string | boolean} value new value
 * @returns {void}
 * @throws {Error} when key is unknown or value is invalid for that key
 */
export function setPreference(key, value) {
  if (!Object.hasOwn(defaultPreferences, key)) {
    throw new Error(`setPreference does not know the setting ${String(key)}`)
  }
  if (!isValidPreference(key, value)) {
    throw new Error(`setPreference got an invalid value for ${key}: ${String(value)}`)
  }
  const next = { ...getAllPreferences(), [key]: value }
  writeStored(next)
  if (key === 'theme') applyTheme(/** @type {string} */ (value))
  for (const listener of listeners) {
    listener(key, value, next)
  }
}

/**
 * read the saved theme preference and apply it to the document element.
 * @returns {string} the theme that was applied
 */
export function initTheme() {
  const theme = /** @type {string} */ (getPreference('theme'))
  applyTheme(theme)
  return theme
}

/**
 * subscribe to preference changes.
 * @param {(key: string, value: string | boolean, all: ReturnType<typeof getAllPreferences>) => void} listener
 *   callback invoked after each change
 * @returns {() => void} unsubscribe function
 * @throws {TypeError} when listener is not a function
 */
export function subscribeToPreferences(listener) {
  if (typeof listener !== 'function') {
    throw new TypeError(`subscribeToPreferences needs a function, and got ${String(listener)}`)
  }
  listeners.add(listener)
  return () => listeners.delete(listener)
}
