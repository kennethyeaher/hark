// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderOnboarding } from '../src/components/onboarding.js'

describe('interactive onboarding', () => {
  it('switches between the three interactive preview stages', () => {
    const sampleButton = document.createElement('button')
    sampleButton.type = 'button'
    sampleButton.textContent = 'Try with sample lectures'
    const status = document.createElement('p')
    const section = renderOnboarding({ sampleButton, status })

    const stepButtons = section.querySelectorAll('.onboarding-step-chip')
    const illo = section.querySelector('.empty-illo')
    expect(stepButtons).toHaveLength(3)
    expect(illo.getAttribute('data-scene')).toBe('drop')
    expect(section.querySelector('.onboarding-demo-wave')).not.toBeNull()

    // step 2 shows interactive summary checklist and morphs illustration
    stepButtons[1].click()
    expect(illo.getAttribute('data-scene')).toBe('summary')
    expect(section.querySelectorAll('.onboarding-checklist input[type="checkbox"]')).toHaveLength(3)

    // step 3 shows interactive search preview chips and morphs illustration
    stepButtons[2].click()
    expect(illo.getAttribute('data-scene')).toBe('search')
    const queryChips = section.querySelectorAll('.onboarding-query-chip')
    expect(queryChips).toHaveLength(2)
    expect(section.querySelector('.onboarding-match-badge').textContent).toBe('Exact match')
    queryChips[1].click()
    expect(section.querySelector('.onboarding-match-badge').textContent).toBe('Related')
  })
})
