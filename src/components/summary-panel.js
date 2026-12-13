// the Summary card at the top of the rail: paragraph, checkable key points, and refresh flow

import { createElement, createIcon } from '../lib/dom.js'
import { announce } from '../lib/announce.js'

const sparkleIconPaths = ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8 -5.2L5 10l5.2 -1.8z']
const refreshIconPaths = ['M20 11a8 8 0 1 0 2 5.3', 'M20 4v7h-7']

/** text shown when a recording has no summary on this device yet */
export const emptySummaryMessage = 'No summary on this device yet.'

/**
 * describe live progress while DistilBART is downloading or writing summary chunks.
 * @param {{ phase?: string, summaryDownloadFraction?: number, summaryCompleted?: number,
 *   summaryTotal?: number } | null} jobState live job state
 * @returns {string} status text
 */
function describeSummaryProgress(jobState) {
  if (!jobState) return 'Writing summary…'
  if (jobState.phase === 'waiting') return 'Waiting in queue to write summary…'
  if (jobState.summaryTotal > 0) {
    return `Writing summary · part ${jobState.summaryCompleted} of ${jobState.summaryTotal}`
  }
  if (jobState.summaryDownloadFraction > 0 && jobState.summaryDownloadFraction < 1) {
    return `Loading summary model · ${Math.round(jobState.summaryDownloadFraction * 100)}%`
  }
  return 'Writing summary…'
}

/**
 * render the Summary card for one recording. updates in place so writes never redraw the page.
 * @param {{ summary?: object | null, jobState?: object | null, summaryError?: string | null,
 *   canRefresh?: boolean,
 *   onToggleKeyPoint?: (index: number, isChecked: boolean) => Promise<unknown>,
 *   onRefresh?: () => void | Promise<unknown> }} [options] initial state and callbacks
 * @returns {{ element: HTMLElement, update: (next: object) => void }} the card and its updater
 */
export function renderSummaryPanel({
  summary = null,
  jobState = null,
  summaryError = null,
  canRefresh = true,
  onToggleKeyPoint = async () => {},
  onRefresh = () => {},
} = {}) {
  let state = { summary, jobState, summaryError, canRefresh }
  let isConfirmingRefresh = false

  const refreshButton = createElement(
    'button',
    {
      type: 'button',
      className: 'summary-refresh',
      'aria-label': 'Refresh summary',
      title: 'Refresh summary',
    },
    [createIcon(refreshIconPaths, { size: 15 })]
  )

  const body = createElement('div', { className: 'summary-body' })
  const element = createElement(
    'section',
    { className: 'rail-card rail-card-grouped summary-panel', 'aria-labelledby': 'summary-title' },
    [
      createElement('h2', { className: 'rail-card-title' }, [
        createIcon(sparkleIconPaths, { size: 16, className: 'icon rail-card-icon-blue' }),
        createElement('span', { id: 'summary-title', text: 'Summary' }),
        refreshButton,
      ]),
      body,
    ]
  )

  /**
   * trigger a summary refresh immediately or ask once inline when any key point is checked.
   * @returns {void}
   */
  function requestRefresh() {
    const hasChecked = state.summary?.keyPoints?.some((point) => point.isChecked) ?? false
    if (hasChecked && !isConfirmingRefresh) {
      isConfirmingRefresh = true
      draw()
      body.querySelector('.summary-confirm-keep')?.focus()
      return
    }
    isConfirmingRefresh = false
    onRefresh()
  }

  refreshButton.addEventListener('click', requestRefresh)

  /**
   * draw the inline confirmation shown before overwriting checked key points.
   * @returns {HTMLElement} confirmation group
   */
  function renderRefreshConfirm() {
    const keepButton = createElement('button', {
      type: 'button',
      className: 'button button-outline button-small summary-confirm-keep',
      text: 'Keep current',
    })
    const confirmButton = createElement('button', {
      type: 'button',
      className: 'button button-primary button-small summary-confirm-go',
      text: 'Write new',
    })
    keepButton.addEventListener('click', () => {
      isConfirmingRefresh = false
      draw()
      refreshButton.focus()
    })
    confirmButton.addEventListener('click', () => {
      isConfirmingRefresh = false
      draw()
      onRefresh()
    })
    return createElement(
      'div',
      { className: 'summary-confirm', role: 'group', 'aria-label': 'Confirm summary refresh' },
      [
        createElement('p', {
          className: 'summary-confirm-text',
          text: 'Writing a new summary will clear your checked key points.',
        }),
        createElement('div', { className: 'summary-confirm-actions' }, [keepButton, confirmButton]),
      ]
    )
  }

  /**
   * draw the card body for the current state.
   * @returns {void}
   */
  function draw() {
    const phase = state.jobState?.phase
    const isWorking = phase === 'summarizing' || phase === 'waiting'
    refreshButton.hidden = !state.canRefresh
    refreshButton.disabled = isWorking

    if (isWorking) {
      body.replaceChildren(
        createElement('p', { className: 'summary-status', role: 'status' }, [
          createElement('span', { className: 'summary-spinner', 'aria-hidden': 'true' }),
          createElement('span', { text: describeSummaryProgress(state.jobState) }),
        ])
      )
      return
    }

    if (state.summary) {
      const children = []
      if (isConfirmingRefresh) children.push(renderRefreshConfirm())
      if (state.summaryError) {
        children.push(
          createElement('p', {
            className: 'summary-error',
            role: 'alert',
            text: state.summaryError,
          })
        )
      }
      children.push(createElement('p', { className: 'summary-text', text: state.summary.text }))

      if (Array.isArray(state.summary.keyPoints) && state.summary.keyPoints.length > 0) {
        const list = createElement(
          'ul',
          { className: 'summary-points' },
          state.summary.keyPoints.map((point, index) => {
            const checkbox = createElement('input', {
              type: 'checkbox',
              className: 'summary-point-checkbox',
            })
            checkbox.checked = Boolean(point.isChecked)
            checkbox.addEventListener('change', async () => {
              const nextChecked = checkbox.checked
              checkbox.disabled = true
              try {
                await onToggleKeyPoint(index, nextChecked)
                if (state.summary?.keyPoints?.[index]) {
                  state.summary.keyPoints[index].isChecked = nextChecked
                }
              } catch (error) {
                checkbox.checked = !nextChecked
                announce(`Could not save key point: ${error.message}`)
              } finally {
                checkbox.disabled = false
              }
            })
            return createElement('li', { className: 'summary-point-item' }, [
              createElement('label', { className: 'summary-point' }, [
                checkbox,
                createElement('span', { className: 'summary-point-text', text: point.text }),
              ]),
            ])
          })
        )
        children.push(list)
      }

      children.push(
        createElement('p', { className: 'summary-footnote', text: 'Generated on this device' })
      )
      body.replaceChildren(...children)
      return
    }

    if (state.summaryError) {
      const retryButton = createElement('button', {
        type: 'button',
        className: 'button button-outline button-small summary-retry',
        text: 'Try again',
      })
      retryButton.addEventListener('click', () => onRefresh())
      body.replaceChildren(
        createElement('p', { className: 'summary-error', text: state.summaryError }),
        retryButton
      )
      return
    }

    body.replaceChildren(
      createElement('p', { className: 'rail-card-note', text: emptySummaryMessage })
    )
  }

  draw()

  return {
    element,

    /**
     * update one or more fields and redraw the card body in place.
     * @param {{ summary?: object | null, jobState?: object | null,
     *   summaryError?: string | null, canRefresh?: boolean }} next fields to update
     * @returns {void}
     */
    update(next) {
      state = { ...state, ...next }
      if (state.jobState?.phase === 'summarizing' || state.jobState?.phase === 'waiting') {
        isConfirmingRefresh = false
      }
      draw()
    },
  }
}
