// keyboard shortcuts for global search and the recording page player, find, and moments

/**
 * check whether a key event started inside an editable field where typing should win.
 * @param {EventTarget | null} target event target
 * @returns {boolean} true when shortcuts should not intercept the key
 */
export function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  return Boolean(target.closest('[contenteditable="true"]'))
}

/**
 * check whether a modal dialog is currently open on the page.
 * @returns {boolean} true when an open dialog should own keyboard input
 */
function hasOpenDialog() {
  return Boolean(document.querySelector('dialog[open]'))
}

/**
 * attach global search shortcuts: Cmd/Ctrl+K anywhere (opens palette when given, otherwise focuses search),
 * and / when not typing or on a recording page.
 * @param {{ getSearchInput: () => HTMLInputElement | null, onOpenPalette?: () => void }} options
 *   finder for the top bar search field and optional quick jump palette opener
 * @returns {() => void} cleanup function
 */
export function bindGlobalShortcuts({ getSearchInput, onOpenPalette }) {
  /**
   * handle global keydown events for command palette and search focus.
   * @param {KeyboardEvent} event keyboard event
   * @returns {void}
   */
  function handleKeydown(event) {
    if (hasOpenDialog()) return
    const key = event.key.toLowerCase()
    const isMetaK = (event.metaKey || event.ctrlKey) && !event.altKey && key === 'k'
    const isSlash =
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      event.key === '/' &&
      !isEditableTarget(event.target) &&
      !document.querySelector('.transcript-find-input')

    if (isMetaK && typeof onOpenPalette === 'function') {
      event.preventDefault()
      onOpenPalette()
      return
    }
    if (!isMetaK && !isSlash) return
    const input = getSearchInput()
    if (!input) return
    event.preventDefault()
    input.focus()
    input.select()
  }

  document.addEventListener('keydown', handleKeydown)
  return () => document.removeEventListener('keydown', handleKeydown)
}

/**
 * attach recording page shortcuts for playback, transcript find, and adding a moment.
 * @param {{ onTogglePlay: () => void, onSkipBack: () => void, onSkipForward: () => void,
 *   onFocusFind: () => void, onAddMoment: () => void }} handlers recording page actions
 * @returns {() => void} cleanup function
 */
export function bindRecordingShortcuts({
  onTogglePlay,
  onSkipBack,
  onSkipForward,
  onFocusFind,
  onAddMoment,
}) {
  /**
   * handle keydown events while a recording page is open.
   * @param {KeyboardEvent} event keyboard event
   * @returns {void}
   */
  function handleKeydown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (hasOpenDialog() || isEditableTarget(event.target)) return

    const key = event.key
    if (key === ' ') {
      // let Space activate focused buttons, links, checkboxes, or sliders normally
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('button, a, [role="slider"], [role="switch"], [role="menuitem"]')
      ) {
        return
      }
      event.preventDefault()
      onTogglePlay()
      return
    }

    const lower = key.toLowerCase()
    if (lower === 'k') {
      event.preventDefault()
      onTogglePlay()
    } else if (lower === 'j') {
      event.preventDefault()
      onSkipBack()
    } else if (lower === 'l') {
      event.preventDefault()
      onSkipForward()
    } else if (key === '/') {
      event.preventDefault()
      onFocusFind()
    } else if (lower === 'm') {
      event.preventDefault()
      onAddMoment()
    }
  }

  document.addEventListener('keydown', handleKeydown)
  return () => document.removeEventListener('keydown', handleKeydown)
}
