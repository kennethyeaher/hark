// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  applyTheme,
  defaultPreferences,
  getAllPreferences,
  getPreference,
  initTheme,
  setPreference,
  subscribeToPreferences,
  themeOptions,
} from '../src/lib/preferences.js'

describe('preferences', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.dataset.theme = 'system'
  })

  it('returns default values before anything is saved', () => {
    expect(getAllPreferences()).toEqual(defaultPreferences)
    expect(getPreference('theme')).toBe('system')
    expect(getPreference('defaultModel')).toBe('balanced')
    expect(getPreference('autoSummarize')).toBe(true)
    expect(getPreference('autoIndex')).toBe(true)
    expect(getPreference('keepAudio')).toBe(true)
  })

  it('saves and restores valid preferences', () => {
    setPreference('theme', 'dark')
    setPreference('defaultModel', 'accurate')
    setPreference('autoSummarize', false)
    setPreference('autoIndex', false)
    setPreference('keepAudio', false)

    expect(getAllPreferences()).toEqual({
      theme: 'dark',
      defaultModel: 'accurate',
      autoSummarize: false,
      autoIndex: false,
      keepAudio: false,
    })
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('applies saved theme on initTheme', () => {
    setPreference('theme', 'light')
    document.documentElement.dataset.theme = 'dark'
    expect(initTheme()).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('rejects unknown keys and invalid values', () => {
    expect(() => getPreference('nope')).toThrow(/does not know/)
    expect(() => setPreference('nope', true)).toThrow(/does not know/)
    expect(() => setPreference('theme', 'sepia')).toThrow(/invalid value/)
    expect(() => setPreference('defaultModel', 'huge')).toThrow(/invalid value/)
    expect(() => setPreference('autoSummarize', 'yes')).toThrow(/invalid value/)
    expect(() => applyTheme('neon')).toThrow(/light, dark, or system/)
  })

  it('falls back to defaults when stored json is broken or has invalid values', () => {
    window.localStorage.setItem('hark.preferences', '{broken')
    expect(getAllPreferences()).toEqual(defaultPreferences)

    window.localStorage.setItem(
      'hark.preferences',
      JSON.stringify({ theme: 'invalid', autoIndex: 'nope', keepAudio: false })
    )
    expect(getAllPreferences()).toEqual({ ...defaultPreferences, keepAudio: false })
  })

  it('survives when localstorage throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => setPreference('theme', 'dark')).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe('dark')
    spy.mockRestore()
  })

  it('notifies subscribers and stops after unsubscribe', () => {
    const received = []
    const stop = subscribeToPreferences((key, value) => received.push([key, value]))
    setPreference('theme', 'dark')
    stop()
    setPreference('theme', 'light')
    expect(received).toEqual([['theme', 'dark']])
    expect(themeOptions).toEqual(['light', 'dark', 'system'])
  })

  it('throws when subscribeToPreferences gets a non function', () => {
    expect(() => subscribeToPreferences(null)).toThrow(/needs a function/)
  })
})
