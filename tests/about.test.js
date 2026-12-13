// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderAbout } from '../src/pages/about.js'
import { parseRoute } from '../src/app/router.js'

describe('About page', () => {
  it('parses #/about to the about route', () => {
    expect(parseRoute('#/about')).toEqual({ name: 'about', params: {}, query: {} })
  })

  it('renders privacy pillars, all three ML models, and keyboard shortcuts', () => {
    const page = renderAbout()
    expect(page.querySelector('h1').textContent).toContain('Record a lecture')
    expect(page.querySelectorAll('.about-pillar-card')).toHaveLength(3)
    expect(page.querySelectorAll('.about-model-row')).toHaveLength(3)
    expect(page.querySelectorAll('.about-shortcut-item')).toHaveLength(5)
    expect(page.textContent).toContain('onnx-community/whisper-base')
    expect(page.textContent).toContain('Xenova/distilbart-cnn-6-6')
    expect(page.textContent).toContain('Xenova/all-MiniLM-L6-v2')
  })
})
