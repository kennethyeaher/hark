// top bar: a search field that grows and a grid or list view toggle

import { createElement, createIcon } from '../lib/dom.js'
import { animateActivePill, rememberActivePill } from '../lib/sliding-pill.js'
import { getView, setView, subscribeToView } from '../app/view.js'

const cleanupByElement = new WeakMap()

const searchIconPaths = ['M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z', 'M20 20l-4-4']
const menuIconPaths = ['M4 7h16', 'M4 12h16', 'M4 17h16']
const gridIconPaths = ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z']
const listIconPaths = ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01']

const viewOptions = [
  { view: 'grid', label: 'Grid view', iconPaths: gridIconPaths },
  { view: 'list', label: 'List view', iconPaths: listIconPaths },
]

/**
 * send the browser to a hash route.
 * @param {string} hash target such as `#/search?q=bias`
 * @returns {void}
 */
function navigateToHash(hash) {
  window.location.hash = hash
}

/**
 * build the top bar with the search form and the view toggle.
 * the bar lives for the whole app, but `destroyTopbar` removes its view subscription.
 * @param {{ navigate?: (hash: string) => void, initialQuery?: string, viewStore?: { getView: () => string, setView: (view: string) => void, subscribeToView: (listener: (view: string) => void) => () => void } }} [options]
 *   `navigate` receives the target hash, `initialQuery` fills the field, `viewStore` defaults to the shared store
 * @returns {HTMLElement} the top bar element
 * @throws {TypeError} when navigate is not a function or initialQuery is not a string
 */
export function renderTopbar({
  navigate = navigateToHash,
  initialQuery = '',
  viewStore = { getView, setView, subscribeToView },
  onToggleMenu,
} = {}) {
  if (typeof navigate !== 'function') throw new TypeError('navigate must be a function')
  if (typeof initialQuery !== 'string') throw new TypeError('initialQuery must be a string')

  // menu button shown only on narrow viewports to open the slide over navigation drawer
  const menuButton = createElement(
    'button',
    {
      className: 'topbar-menu-button',
      type: 'button',
      'aria-label': 'Open navigation',
      'aria-expanded': 'false',
    },
    [createIcon(menuIconPaths)]
  )
  menuButton.addEventListener('click', () => onToggleMenu?.())

  // search form with a hidden label, the field, and a decorative magnifier
  const input = createElement('input', {
    id: 'topbar-search',
    className: 'topbar-input',
    type: 'search',
    name: 'q',
    placeholder: 'Search recordings and notes',
    autocomplete: 'off',
  })
  input.value = initialQuery
  const form = createElement('form', { className: 'topbar-search', role: 'search' }, [
    createElement('label', {
      className: 'visually-hidden',
      for: 'topbar-search',
      text: 'Search recordings and notes',
    }),
    createIcon(searchIconPaths, { className: 'icon topbar-search-icon' }),
    input,
    createElement('kbd', { className: 'topbar-kbd', 'aria-hidden': 'true', text: '⌘K' }),
  ])
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const trimmedQuery = input.value.trim()
    if (trimmedQuery === '') return
    navigate(`#/search?q=${encodeURIComponent(trimmedQuery)}`)
  })

  // view toggle, one icon button per view
  const buttonByView = new Map()
  const group = createElement('div', {
    className: 'topbar-toggle',
    role: 'group',
    'aria-label': 'View',
  })
  for (const { view, label, iconPaths } of viewOptions) {
    const button = createElement(
      'button',
      { className: 'topbar-toggle-button', type: 'button', 'aria-label': label },
      [createIcon(iconPaths)]
    )
    button.addEventListener('click', () => {
      rememberActivePill('topbar-view', group)
      viewStore.setView(view)
    })
    buttonByView.set(view, button)
    group.append(button)
  }

  /**
   * mark the button for the current view as pressed.
   * @param {string} currentView `grid` or `list`
   * @returns {void}
   */
  const updatePressedState = (currentView) => {
    for (const [view, button] of buttonByView) {
      const isPressed = view === currentView
      button.setAttribute('aria-pressed', String(isPressed))
    }
    animateActivePill('topbar-view', group)
  }
  updatePressedState(viewStore.getView())
  const unsubscribe = viewStore.subscribeToView(updatePressedState)

  const topbar = createElement('div', { className: 'topbar' }, [menuButton, form, group])
  cleanupByElement.set(topbar, unsubscribe)
  return topbar
}

/**
 * show or hide the grid and list view toggle when the current page does not use it.
 * @param {HTMLElement} topbarElement an element returned by `renderTopbar`
 * @param {boolean} isVisible true on pages that support grid and list views
 * @returns {void}
 */
export function setViewToggleVisible(topbarElement, isVisible) {
  const toggle = topbarElement?.querySelector?.('.topbar-toggle')
  if (toggle instanceof HTMLElement) toggle.hidden = !isVisible
}

/**
 * update the aria expanded state on the narrow viewport navigation button.
 * @param {HTMLElement} topbarElement an element returned by `renderTopbar`
 * @param {boolean} isOpen true when the navigation drawer is open
 * @returns {void}
 */
export function setMenuExpanded(topbarElement, isOpen) {
  const button = topbarElement?.querySelector?.('.topbar-menu-button')
  if (button instanceof HTMLElement) button.setAttribute('aria-expanded', String(Boolean(isOpen)))
}

/**
 * set the search field text, for example when the route is a search page.
 * @param {HTMLElement} topbarElement an element returned by `renderTopbar`
 * @param {string} query the text to show
 * @returns {void}
 * @throws {Error} when the element has no search field or the query is not a string
 */
export function setSearchQuery(topbarElement, query) {
  if (typeof query !== 'string') throw new TypeError('query must be a string')
  const input = topbarElement?.querySelector?.('input[name="q"]')
  if (!input) throw new Error('topbar element has no search field')
  input.value = query
}

/**
 * remove the view subscription of a top bar.
 * @param {HTMLElement} topbarElement an element returned by `renderTopbar`
 * @returns {void}
 */
export function destroyTopbar(topbarElement) {
  const unsubscribe = cleanupByElement.get(topbarElement)
  if (!unsubscribe) return
  unsubscribe()
  cleanupByElement.delete(topbarElement)
}
