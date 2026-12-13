// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptySummaryMessage, renderSummaryPanel } from '../src/components/summary-panel.js'

const sampleSummary = {
  recordingId: 'week9',
  text: 'Descriptive codes first, themes later.',
  keyPoints: [
    { text: 'First pass is descriptive', isChecked: true },
    { text: 'Codebook appendix is required', isChecked: false },
  ],
  model: 'Xenova/distilbart-cnn-6-6',
  wordCount: 5,
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('renderSummaryPanel', () => {
  it('renders paragraph, labeled checkboxes, and device footnote in the done state', async () => {
    const onToggleKeyPoint = vi.fn(async () => {})
    const panel = renderSummaryPanel({
      summary: structuredClone(sampleSummary),
      onToggleKeyPoint,
    })
    document.body.replaceChildren(panel.element)

    expect(panel.element.querySelector('.summary-text').textContent).toBe(sampleSummary.text)
    expect(panel.element.querySelector('.summary-footnote').textContent).toBe(
      'Generated on this device'
    )
    const boxes = [...panel.element.querySelectorAll('input[type="checkbox"]')]
    expect(boxes).toHaveLength(2)
    expect(boxes[0].checked).toBe(true)
    expect(boxes[1].checked).toBe(false)

    boxes[1].checked = true
    boxes[1].dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(onToggleKeyPoint).toHaveBeenCalledWith(1, true))
  })

  it('reverts a key point checkbox when saving fails', async () => {
    const onToggleKeyPoint = vi.fn(async () => {
      throw new Error('disk full')
    })
    const panel = renderSummaryPanel({
      summary: structuredClone(sampleSummary),
      onToggleKeyPoint,
    })
    document.body.replaceChildren(panel.element)
    const box = panel.element.querySelectorAll('input[type="checkbox"]')[1]
    box.checked = true
    box.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(box.checked).toBe(false))
  })

  it('asks once inline before refreshing when any key point is checked, and refreshes right away otherwise', () => {
    const onRefresh = vi.fn()
    const panel = renderSummaryPanel({
      summary: structuredClone(sampleSummary),
      onRefresh,
    })
    document.body.replaceChildren(panel.element)
    panel.element.querySelector('.summary-refresh').click()
    expect(onRefresh).not.toHaveBeenCalled()
    expect(panel.element.querySelector('.summary-confirm')).not.toBeNull()
    expect(document.activeElement).toBe(panel.element.querySelector('.summary-confirm-keep'))

    panel.element.querySelector('.summary-confirm-go').click()
    expect(onRefresh).toHaveBeenCalledTimes(1)

    // when no key points are checked, refresh runs without confirmation
    const uncheckedSummary = {
      ...sampleSummary,
      keyPoints: [{ text: 'One point', isChecked: false }],
    }
    const immediateRefresh = vi.fn()
    const panel2 = renderSummaryPanel({ summary: uncheckedSummary, onRefresh: immediateRefresh })
    panel2.element.querySelector('.summary-refresh').click()
    expect(immediateRefresh).toHaveBeenCalledTimes(1)
  })

  it('shows waiting, writing progress, failed with Try again, and empty states', () => {
    const onRefresh = vi.fn()
    const panel = renderSummaryPanel({ onRefresh })
    expect(panel.element.textContent).toContain(emptySummaryMessage)

    panel.update({ jobState: { phase: 'waiting' } })
    expect(panel.element.textContent).toContain('Waiting in queue')
    expect(panel.element.querySelector('.summary-refresh').disabled).toBe(true)

    panel.update({
      jobState: { phase: 'summarizing', summaryCompleted: 3, summaryTotal: 9 },
    })
    expect(panel.element.textContent).toContain('Writing summary · part 3 of 9')

    panel.update({ jobState: { phase: 'done' }, summaryError: 'Could not download model' })
    expect(panel.element.querySelector('.summary-error').textContent).toBe(
      'Could not download model'
    )
    panel.element.querySelector('.summary-retry').click()
    expect(onRefresh).toHaveBeenCalledTimes(1)

    // a failed refresh on an existing summary shows the error while keeping the summary text
    panel.update({
      summary: structuredClone(sampleSummary),
      jobState: { phase: 'done' },
      summaryError: 'Offline during refresh',
    })
    expect(panel.element.querySelector('.summary-error').textContent).toBe('Offline during refresh')
    expect(panel.element.querySelector('.summary-text').textContent).toBe(sampleSummary.text)
  })
})
