// shared flip animation helper for sliding active pill indicators across view and filter groups

const lastRectByGroup = new Map()
const easingCurve = 'cubic-bezier(0.22, 1, 0.36, 1)'
const slideDurationMs = 180

/**
 * check whether the user prefers reduced motion.
 * @returns {boolean} true when reduced motion is active
 */
function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

/**
 * measure an element's box relative to its container.
 * @param {HTMLElement} element the active button or chip
 * @param {HTMLElement} container the positioning group
 * @returns {{ left: number, top: number, width: number, height: number } | null} relative box, or null when unlaid out
 */
function measureRelativeBox(element, container) {
  const elRect = element.getBoundingClientRect()
  const parentRect = container.getBoundingClientRect()
  if (elRect.width <= 0 || elRect.height <= 0 || parentRect.width <= 0) return null
  return {
    left: elRect.left - parentRect.left,
    top: elRect.top - parentRect.top,
    width: elRect.width,
    height: elRect.height,
  }
}

/**
 * remember the active element's position before a redraw so the next render can slide from it.
 * @param {string} groupId stable group key such as `topbar-view` or `search-course`
 * @param {HTMLElement | null} container group element containing the active control
 * @param {string} [selector] selector for the active item
 * @returns {void}
 */
export function rememberActivePill(groupId, container, selector = '[aria-pressed="true"]') {
  if (!container) return
  const active = container.querySelector(selector)
  if (!(active instanceof HTMLElement)) return
  const box = measureRelativeBox(active, container)
  if (box) lastRectByGroup.set(groupId, box)
}

/**
 * animate a sliding indicator from the group's last remembered active box to the current one.
 * uses transform only via the Web Animations API and skips when reduced motion is enabled.
 * @param {string} groupId stable group key
 * @param {HTMLElement | null} container group element with `position: relative`
 * @param {string} [selector] selector for the active item
 * @returns {void}
 */
export function animateActivePill(groupId, container, selector = '[aria-pressed="true"]') {
  if (!container) return
  const active = container.querySelector(selector)
  if (!(active instanceof HTMLElement)) return

  const next = measureRelativeBox(active, container)
  if (!next) return

  const prev = lastRectByGroup.get(groupId)
  lastRectByGroup.set(groupId, next)

  if (!prev || prefersReducedMotion() || typeof active.animate !== 'function') return

  const dx = prev.left - next.left
  const dy = prev.top - next.top
  const sx = prev.width / next.width
  const sy = prev.height / next.height

  // skip tiny subpixel jitter
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.02) return

  // run a compositor only flip transition on a transient ghost pill behind the text
  const ghost = document.createElement('span')
  ghost.className = 'sliding-pill-ghost'
  ghost.setAttribute('aria-hidden', 'true')
  ghost.style.left = `${next.left}px`
  ghost.style.top = `${next.top}px`
  ghost.style.width = `${next.width}px`
  ghost.style.height = `${next.height}px`
  ghost.style.borderRadius = getComputedStyle(active).borderRadius
  ghost.style.background = getComputedStyle(active).backgroundColor
  container.append(ghost)

  const animation = ghost.animate(
    [
      {
        transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
        opacity: 0.9,
      },
      {
        transform: 'translate3d(0, 0, 0) scale(1, 1)',
        opacity: 0,
      },
    ],
    {
      duration: slideDurationMs,
      easing: easingCurve,
      fill: 'forwards',
    }
  )
  animation.onfinish = () => ghost.remove()
  animation.oncancel = () => ghost.remove()
}

/**
 * clear remembered pill coordinates, useful between tests.
 * @returns {void}
 */
export function resetSlidingPills() {
  lastRectByGroup.clear()
}
