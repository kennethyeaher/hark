import { createElement } from '../lib/dom.js'
import { describeFocus, restoreFocus } from '../lib/focus.js'
import { bindGlobalShortcuts } from '../lib/shortcuts.js'
import { startRouter } from './router.js'
import { renderPlaceholder } from '../pages/placeholder.js'
import { renderNotFound } from '../pages/not-found.js'
import { renderSidebar, setSidebarActive } from '../components/sidebar.js'
import {
  destroyTopbar,
  renderTopbar,
  setMenuExpanded,
  setSearchQuery,
  setViewToggleVisible,
} from '../components/topbar.js'
import { getView, subscribeToView } from './view.js'
import { getPageHooks, leavePage } from './page-hooks.js'
import { renderHome } from '../pages/home.js'
import { renderCourse } from '../pages/course.js'
import { renderNewRecordingSheet } from '../pages/new-recording.js'
import { renderTranscribing } from '../pages/transcribing.js'
import { renderRecording } from '../pages/recording.js'
import { renderSearch } from '../pages/search.js'
import { renderSettings } from '../pages/settings.js'
import { renderAbout } from '../pages/about.js'
import { renderTrash } from '../pages/trash.js'
import { renderNotes, renderRecordings, renderStarred } from '../pages/library-views.js'
import { renderCommandPalette } from '../components/command-palette.js'

// pages built so far, keyed by route name
const pageRenderers = {
  home: renderHome,
  course: renderCourse,
  transcribe: renderTranscribing,
  recording: renderRecording,
  search: renderSearch,
  about: renderAbout,
  settings: renderSettings,
  trash: renderTrash,
  recordings: renderRecordings,
  notes: renderNotes,
  starred: renderStarred,
}

// titles for routes whose pages arrive in later milestones
const placeholderTitles = {}

// routes whose layout changes with the grid or list view toggle
const viewRoutes = new Set(['home', 'course', 'recordings', 'starred'])

const homeRoute = { name: 'home', params: {}, query: {} }

/**
 * build the page element for a route.
 * @param {{ name: string, params: Record<string, string>, query: Record<string, string> }} route parsed route
 * @param {{ courses: object[], recordings: object[], onLoadSamples?: () => Promise<void>,
 *   navigate: (hash: string) => void, canGoBack?: boolean }} data app data and actions passed
 *   to built pages, and whether an earlier page is in this tab's history
 * @returns {HTMLElement} the page to show in the content area
 */
function renderPage(route, data) {
  if (Object.hasOwn(pageRenderers, route.name)) {
    return pageRenderers[route.name](route.params, { ...data, view: getView(), query: route.query })
  }
  if (Object.hasOwn(placeholderTitles, route.name)) {
    return renderPlaceholder({ title: placeholderTitles[route.name] })
  }
  return renderNotFound(route.params)
}

/**
 * build the layout that stays on screen across routes.
 * @returns {{ shell: HTMLElement, sidebarSlot: HTMLElement, topbarSlot: HTMLElement, content: HTMLElement }}
 *   the shell and the three regions inside it
 */
function buildLayout() {
  const sidebarSlot = createElement('div', { className: 'app-sidebar' })
  const topbarSlot = createElement('header', { className: 'app-topbar' })
  const content = createElement('main', { id: 'content', className: 'app-content', tabindex: -1 })

  // skip link: the hash belongs to the router, so the click moves focus itself instead of navigating
  const skipLink = createElement('a', {
    className: 'skip-link',
    href: '#content',
    text: 'Skip to content',
  })
  skipLink.addEventListener('click', (event) => {
    event.preventDefault()
    content.focus()
  })

  const sidebarBackdrop = createElement('div', {
    className: 'sidebar-backdrop',
    hidden: true,
    'aria-hidden': 'true',
  })

  const shell = createElement('div', { className: 'app-shell' }, [
    skipLink,
    sidebarBackdrop,
    sidebarSlot,
    createElement('div', { className: 'app-main' }, [topbarSlot, content]),
  ])
  return { shell, sidebarSlot, sidebarBackdrop, topbarSlot, content }
}

/**
 * point the document title at the page and move focus to its heading so
 * keyboard and screen reader users land on the new page.
 * @param {HTMLElement} page the page that was just shown
 * @param {boolean} shouldMoveFocus false on first load, so focus starts at the top of the document
 * @returns {void}
 */
function announcePage(page, shouldMoveFocus) {
  const heading = page.querySelector('h1')
  const title = heading?.textContent.trim() || 'Hark'
  document.title = title === 'Hark' ? 'Hark' : `${title} · Hark`
  if (heading && shouldMoveFocus) {
    heading.setAttribute('tabindex', '-1')
    heading.focus({ preventScroll: true })
  }
}

/**
 * send the browser to a hash route.
 * @param {string} hash target such as `#/`
 * @returns {void}
 */
function navigateToHash(hash) {
  window.location.hash = hash
}

/**
 * render the app shell into the root element once, then swap only the page
 * content when the route changes. the new recording route opens a sheet over the page that
 * was showing instead of replacing it.
 * @param {HTMLElement} root element that receives the app
 * @param {{ courses?: object[], recordings?: object[], onLoadSamples?: () => Promise<void>,
 *   navigate?: (hash: string) => void }} [data] courses and recordings to show, the action
 *   behind the empty state's sample button, and how to change the route
 * @returns {{ content: HTMLElement, showRoute: (route: object) => HTMLElement,
 *   updateData: (next: { courses: object[], recordings: object[] }) => void, stopRouter: () => void }}
 *   the content region, a function that shows a parsed route, one that redraws with new data,
 *   and one that stops listening
 * @throws {Error} when root is missing or is not an html element
 */
export function mountApp(
  root,
  { courses = [], recordings = [], onLoadSamples, navigate = navigateToHash } = {}
) {
  if (!(root instanceof HTMLElement)) {
    throw new Error(`mountApp needs an HTMLElement root element, and got ${String(root)}`)
  }

  const layout = buildLayout()
  let sidebar = renderSidebar({ courses, activeRoute: homeRoute })
  layout.sidebarSlot.append(sidebar)
  let isMenuOpen = false
  const topbar = renderTopbar({ onToggleMenu: () => setMenuOpen(!isMenuOpen) })
  layout.topbarSlot.append(topbar)
  root.replaceChildren(layout.shell)

  /**
   * open or close the narrow viewport sidebar drawer.
   * @param {boolean} next true to open the drawer
   * @returns {void}
   */
  function setMenuOpen(next) {
    isMenuOpen = Boolean(next)
    layout.shell.classList.toggle('is-sidebar-open', isMenuOpen)
    layout.sidebarBackdrop.hidden = !isMenuOpen
    setMenuExpanded(topbar, isMenuOpen)
  }

  /**
   * close the navigation drawer on escape and return focus to the menu button.
   * @param {KeyboardEvent} event keydown event
   * @returns {void}
   */
  function handleDrawerEscape(event) {
    if (event.key !== 'Escape' || !isMenuOpen) return
    setMenuOpen(false)
    topbar.querySelector('.topbar-menu-button')?.focus()
  }

  layout.sidebarBackdrop.addEventListener('click', () => setMenuOpen(false))
  document.addEventListener('keydown', handleDrawerEscape)
  let currentRoute = null
  // the page on screen, so it can be told when it leaves or updated in place
  let currentPage = null
  let hasShownPage = false
  const data = { courses, recordings, onLoadSamples, navigate }
  // the open New recording sheet, the route that opened it, and the hash of the page under it
  let sheet = null
  let backgroundHash = '#/'
  let palette = null
  let paletteReturnFocus = null

  /**
   * close the quick jump command palette if open and restore previous focus.
   * @returns {void}
   */
  function closePalette() {
    if (!palette) return
    const dialog = palette
    const returnTarget = paletteReturnFocus
    palette = null
    paletteReturnFocus = null
    if (dialog.open) dialog.close()
    dialog.remove()
    if (returnTarget instanceof HTMLElement && document.contains(returnTarget)) {
      returnTarget.focus()
    }
  }

  /**
   * open the quick jump command palette over the current view.
   * @returns {void}
   */
  function openPalette() {
    if (palette || sheet) return
    paletteReturnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = renderCommandPalette({
      courses: data.courses,
      recordings: data.recordings,
      navigate: data.navigate,
      onClose: closePalette,
    })
    palette = dialog
    dialog.addEventListener('close', () => {
      if (palette === dialog) closePalette()
    })
    layout.shell.append(dialog)
    dialog.showModal?.()
    dialog.querySelector('.palette-input')?.focus()
  }

  /**
   * render the page for a route into the content region.
   * @param {{ name: string, params: Record<string, string>, query: Record<string, string> }} route parsed route
   * @returns {HTMLElement} the page that was rendered
   */
  function renderBackground(route) {
    leavePage(currentPage)
    currentRoute = route
    // Back on the Recording page uses history only when the app showed a page before it
    const page = renderPage(route, { ...data, canGoBack: hasShownPage })
    currentPage = page
    layout.content.replaceChildren(page)
    setSearchQuery(topbar, route.name === 'search' ? (route.query.q ?? '') : '')
    setViewToggleVisible(topbar, viewRoutes.has(route.name))
    return page
  }

  /**
   * close and remove the sheet when it is open.
   * @returns {boolean} true when the sheet was closed by its own Close, Cancel, Escape, or
   *   backdrop, so focus goes back to the New button
   */
  function closeSheet() {
    if (!sheet) return false
    const { dialog, wasDismissed } = sheet
    sheet = null
    if (dialog.open) dialog.close()
    dialog.remove()
    return wasDismissed
  }

  /**
   * open the New recording sheet over the current page, or over Home on a first load.
   * @param {{ name: string, params: Record<string, string>, query: Record<string, string> }} route
   *   the new recording route, with an optional course in its query
   * @returns {HTMLDialogElement} the open sheet
   */
  function showSheet(route) {
    if (!currentRoute) renderBackground(homeRoute)
    setSidebarActive(sidebar, route)
    document.title = 'New recording · Hark'
    hasShownPage = true
    if (sheet) return sheet.dialog

    const dialog = renderNewRecordingSheet({
      courses: data.courses,
      initialCourseId: route.query.course,
      onDismiss: () => {
        if (sheet) sheet.wasDismissed = true
        navigate(backgroundHash)
      },
      onStart: (recordingId) => navigate(`#/transcribe/${encodeURIComponent(recordingId)}`),
    })
    sheet = { dialog, route, wasDismissed: false }
    // the browser can close a modal on its own, for example on a second Escape, so a close
    // that did not come from closeSheet counts as a dismissal
    dialog.addEventListener('close', () => {
      if (sheet?.dialog !== dialog) return
      sheet.wasDismissed = true
      navigate(backgroundHash)
    })
    layout.shell.append(dialog)
    dialog.showModal()
    return dialog
  }

  /**
   * show a parsed route: a page in the content region, or the sheet over it.
   * @param {{ name: string, params: Record<string, string>, query: Record<string, string> }} route parsed route
   * @returns {HTMLElement} the page that was rendered, or the sheet
   */
  function showRoute(route) {
    if (isMenuOpen) setMenuOpen(false)
    if (route.name === 'new') return showSheet(route)
    const wasSheetDismissed = closeSheet()
    backgroundHash = window.location.hash || '#/'
    const page = renderBackground(route)
    setSidebarActive(sidebar, route)
    announcePage(page, hasShownPage && !wasSheetDismissed)
    // a dismissed sheet hands focus back to the button that opened it
    if (wasSheetDismissed) sidebar.querySelector('.sidebar-new-button')?.focus()
    hasShownPage = true
    return page
  }

  /**
   * redraw the current page after a grid or list switch, without moving focus off the toggle.
   * @returns {void}
   */
  function redrawForView() {
    if (!currentRoute || getPageHooks(currentPage).onData) return
    currentPage = renderPage(currentRoute, data)
    layout.content.replaceChildren(currentPage)
  }
  const stopViewUpdates = subscribeToView(redrawForView)

  /**
   * redraw the sidebar and the current page with new data, keeping focus where it was.
   * @param {{ courses: object[], recordings: object[] }} next the reloaded library
   * @returns {void}
   * @throws {TypeError} when courses or recordings is not an array
   */
  function updateData(next) {
    if (!Array.isArray(next?.courses) || !Array.isArray(next?.recordings)) {
      throw new TypeError('updateData needs courses and recordings arrays')
    }
    data.courses = next.courses
    data.recordings = next.recordings
    // the top bar is not redrawn, so only focus in the sidebar or the page needs to be found again
    const sidebarFocus = describeFocus(layout.sidebarSlot)
    const contentFocus = describeFocus(layout.content)

    const activeRoute = sheet?.route ?? currentRoute ?? homeRoute
    const nextSidebar = renderSidebar({ courses: data.courses, activeRoute })
    sidebar.replaceWith(nextSidebar)
    sidebar = nextSidebar
    // a page that updates itself in place keeps its state, such as audio that is playing
    const { onData } = getPageHooks(currentPage)
    if (onData) onData(data)
    else if (currentRoute) {
      leavePage(currentPage)
      currentPage = renderPage(currentRoute, data)
      layout.content.replaceChildren(currentPage)
    }

    // the old focused element may be gone, so find its rebuilt copy or fall back to the content
    restoreFocus(layout.sidebarSlot, sidebarFocus, layout.content)
    restoreFocus(layout.content, contentFocus, layout.content)
  }

  const stopListening = startRouter(showRoute)
  const stopShortcuts = bindGlobalShortcuts({
    getSearchInput: () => topbar.querySelector('input[type="search"]'),
    onOpenPalette: openPalette,
  })

  /**
   * stop following hash and view changes, and release the top bar's view subscription.
   * @returns {void}
   */
  function stopRouter() {
    stopListening()
    stopShortcuts()
    document.removeEventListener('keydown', handleDrawerEscape)
    closePalette()
    closeSheet()
    leavePage(currentPage)
    currentPage = null
    stopViewUpdates()
    destroyTopbar(topbar)
  }

  return { content: layout.content, showRoute, updateData, stopRouter }
}
