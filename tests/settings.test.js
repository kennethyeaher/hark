// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderSettings } from '../src/pages/settings.js'
import { getPreference } from '../src/lib/preferences.js'

describe('Settings page', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.dataset.theme = 'system'
  })

  it('switches appearance theme and persists the choice', () => {
    const page = renderSettings({}, { courses: [], recordings: [] })
    const darkButton = [...page.querySelectorAll('[role="radio"]')].find((el) =>
      el.textContent.includes('Dark')
    )
    expect(darkButton).toBeTruthy()
    darkButton.click()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(getPreference('theme')).toBe('dark')
    expect(darkButton.getAttribute('aria-checked')).toBe('true')
  })

  it('updates default transcription model and switches', () => {
    const page = renderSettings({}, { courses: [], recordings: [] })
    const accurateButton = [...page.querySelectorAll('[role="radio"]')].find((el) =>
      el.textContent.includes('Accurate')
    )
    accurateButton.click()
    expect(getPreference('defaultModel')).toBe('accurate')

    const switches = [...page.querySelectorAll('[role="switch"]')]
    expect(switches).toHaveLength(3)
    switches[0].click()
    expect(getPreference('autoSummarize')).toBe(false)
    switches[1].click()
    expect(getPreference('autoIndex')).toBe(false)
    switches[2].click()
    expect(getPreference('keepAudio')).toBe(false)
  })

  it('confirms before clearing cached models and emptying trash', async () => {
    const clearModelCache = vi.fn(async () => 1)
    const deleteRecordingForever = vi.fn(async () => {})
    const listRecordings = vi.fn(async () => [
      { id: 'r1', deletedAt: new Date() },
      { id: 'r2', deletedAt: null },
    ])
    const page = renderSettings(
      {},
      {
        courses: [],
        recordings: [],
        services: {
          estimateStorage: async () => ({ usage: 2048, quota: 10000 }),
          listAudio: async () => [{ size: 1024 }],
          clearModelCache,
          listRecordings,
          deleteRecordingForever,
        },
      }
    )

    const clearButton = [...page.querySelectorAll('button')].find((btn) =>
      btn.textContent.includes('Clear cached models')
    )
    clearButton.click()
    expect(clearModelCache).not.toHaveBeenCalled()
    const confirmClear = page.querySelector('.settings-confirm .button-danger')
    confirmClear.click()
    await vi.waitFor(() => expect(clearModelCache).toHaveBeenCalledTimes(1))

    const emptyButton = [...page.querySelectorAll('button')].find((btn) =>
      btn.textContent.includes('Empty trash')
    )
    emptyButton.click()
    const confirmEmpty = page.querySelector('.settings-confirm .button-danger')
    confirmEmpty.click()
    await vi.waitFor(() => expect(deleteRecordingForever).toHaveBeenCalledWith('r1'))
    expect(deleteRecordingForever).toHaveBeenCalledTimes(1)
  })

  it('exports the library when an export button is clicked', async () => {
    const buildLibraryExport = vi.fn(async () => ({
      filename: 'hark-library.zip',
      mimeType: 'application/zip',
      content: new Uint8Array([1, 2]),
    }))
    const triggerDownload = vi.fn()
    const page = renderSettings(
      {},
      {
        courses: [{ id: 'c1', code: 'INST 630', color: 'teal' }],
        recordings: [{ id: 'r1', courseId: 'c1', title: 'Week 1' }],
        services: {
          estimateStorage: async () => ({}),
          listAudio: async () => [],
          buildLibraryExport,
          triggerDownload,
        },
      }
    )

    const zipButton = [...page.querySelectorAll('button')].find((btn) =>
      btn.textContent.includes('Everything (.zip)')
    )
    zipButton.click()
    await vi.waitFor(() => expect(triggerDownload).toHaveBeenCalledTimes(1))
    expect(buildLibraryExport).toHaveBeenCalledWith(
      [{ id: 'r1', courseId: 'c1', title: 'Week 1' }],
      [{ id: 'c1', code: 'INST 630', color: 'teal' }],
      'zip'
    )
  })

  it('shows the privacy banner and INST 630 about copy without fake telemetry toggle', () => {
    const page = renderSettings({}, { courses: [], recordings: [] })
    expect(page.textContent).toContain('Everything runs in your browser')
    expect(page.textContent).toContain('INST 630')
    expect(page.textContent).not.toContain('Anonymous usage stats')
  })
})
