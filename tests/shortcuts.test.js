// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  bindGlobalShortcuts,
  bindRecordingShortcuts,
  isEditableTarget,
} from '../src/lib/shortcuts.js'

describe('keyboard shortcuts', () => {
  afterEach(() => {
    document.body.replaceChildren()
  })

  it('detects editable targets and ignores plain elements', () => {
    const input = document.createElement('input')
    const textarea = document.createElement('textarea')
    const select = document.createElement('select')
    const div = document.createElement('div')
    expect(isEditableTarget(input)).toBe(true)
    expect(isEditableTarget(textarea)).toBe(true)
    expect(isEditableTarget(select)).toBe(true)
    expect(isEditableTarget(div)).toBe(false)
  })

  it('focuses top bar search on Cmd/Ctrl+K and / when not in an input', () => {
    const search = document.createElement('input')
    document.body.append(search)
    const stop = bindGlobalShortcuts({ getSearchInput: () => search })

    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }))
    expect(document.activeElement).toBe(search)

    search.blur()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))
    expect(document.activeElement).toBe(search)

    stop()
  })

  it('opens the command palette on Cmd/Ctrl+K when onOpenPalette is provided', () => {
    const search = document.createElement('input')
    document.body.append(search)
    const onOpenPalette = vi.fn()
    const stop = bindGlobalShortcuts({ getSearchInput: () => search, onOpenPalette })

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))
    expect(onOpenPalette).toHaveBeenCalledTimes(1)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }))
    expect(document.activeElement).toBe(search)

    stop()
  })

  it('routes J, K, L, Space, /, and M on the recording page and ignores inputs and buttons', () => {
    const handlers = {
      onTogglePlay: vi.fn(),
      onSkipBack: vi.fn(),
      onSkipForward: vi.fn(),
      onFocusFind: vi.fn(),
      onAddMoment: vi.fn(),
    }
    const stop = bindRecordingShortcuts(handlers)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))

    expect(handlers.onTogglePlay).toHaveBeenCalledTimes(2)
    expect(handlers.onSkipBack).toHaveBeenCalledTimes(1)
    expect(handlers.onSkipForward).toHaveBeenCalledTimes(1)
    expect(handlers.onFocusFind).toHaveBeenCalledTimes(1)
    expect(handlers.onAddMoment).toHaveBeenCalledTimes(1)

    // typing inside an input must not trigger shortcuts
    const input = document.createElement('input')
    document.body.append(input)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }))
    expect(handlers.onTogglePlay).toHaveBeenCalledTimes(2)

    // Space on a focused button must not toggle playback
    const button = document.createElement('button')
    document.body.append(button)
    button.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(handlers.onTogglePlay).toHaveBeenCalledTimes(2)

    stop()
  })
})
