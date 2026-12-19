import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { contrastRatio, parseHexColor, relativeLuminance } from '../src/lib/contrast.js'

// the two light surfaces every color has to sit on
const backgrounds = { background: '#FFFFFF', grouped: '#F5F5F7' }
const darkBackgrounds = { background: '#000000', grouped: '#1C1C1E' }

// approved light theme values: shapes need 3:1, text needs 4.5:1
const shapeColors = {
  indigo: '#5E5CE6',
  teal: '#1E9AAF',
  orange: '#CE7700',
  pink: '#E8325B',
  green: '#1E8E3E',
  red: '#D93025',
  'blue soft': '#5A8CE8',
}
const textColors = {
  indigo: '#5E5CE6',
  teal: '#177A8A',
  orange: '#A56000',
  pink: '#DB1944',
  green: '#1B8138',
  red: '#D52F24',
  label: '#1D1D1F',
  'secondary label': '#6E6E73',
  blue: '#0B63E5',
}

// approved dark theme values: shapes need 3:1, text needs 4.5:1 on both dark surfaces
const darkShapeColors = {
  indigo: '#7D7AFF',
  teal: '#40C8E0',
  orange: '#FF9F0A',
  pink: '#FF375F',
  green: '#30D158',
  red: '#FF453A',
  'blue soft': '#5A9BFF',
}
const darkTextColors = {
  indigo: '#9B98FF',
  teal: '#40C8E0',
  orange: '#FF9F0A',
  pink: '#FF6482',
  green: '#30D158',
  red: '#FF6961',
  label: '#F5F5F7',
  'secondary label': '#98989D',
  blue: '#0A84FF',
}

describe('contrast math', () => {
  it('gives 21 for black on white and 1 for a color on itself', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(contrastRatio('#0B63E5', '#0B63E5')).toBe(1)
  })

  it('does not care about argument order', () => {
    expect(contrastRatio('#FFFFFF', '#6E6E73')).toBe(contrastRatio('#6E6E73', '#FFFFFF'))
  })

  it('computes luminance at the ends of the range', () => {
    expect(relativeLuminance('#000000')).toBe(0)
    expect(relativeLuminance('#ffffff')).toBe(1)
  })

  it('rejects values that are not six digit hex colors', () => {
    expect(() => parseHexColor('#fff')).toThrow(/six digit hex/)
    expect(() => parseHexColor('blue')).toThrow(/got blue/)
    expect(() => parseHexColor(null)).toThrow(/got null/)
  })
})

describe('light theme colors', () => {
  for (const [surfaceName, surface] of Object.entries(backgrounds)) {
    for (const [name, value] of Object.entries(shapeColors)) {
      it(`${name} shape meets 3:1 on ${surfaceName}`, () => {
        expect(contrastRatio(value, surface)).toBeGreaterThanOrEqual(3)
      })
    }
    for (const [name, value] of Object.entries(textColors)) {
      it(`${name} text meets 4.5:1 on ${surfaceName}`, () => {
        expect(contrastRatio(value, surface)).toBeGreaterThanOrEqual(4.5)
      })
    }
  }

  it('green text meets 4.5:1 on light green tint', () => {
    expect(contrastRatio(textColors.green, '#EEF9F1')).toBeGreaterThanOrEqual(4.5)
  })
})

describe('dark theme colors', () => {
  for (const [surfaceName, surface] of Object.entries(darkBackgrounds)) {
    for (const [name, value] of Object.entries(darkShapeColors)) {
      it(`${name} shape meets 3:1 on dark ${surfaceName}`, () => {
        expect(contrastRatio(value, surface)).toBeGreaterThanOrEqual(3)
      })
    }
    for (const [name, value] of Object.entries(darkTextColors)) {
      it(`${name} text meets 4.5:1 on dark ${surfaceName}`, () => {
        expect(contrastRatio(value, surface)).toBeGreaterThanOrEqual(4.5)
      })
    }
  }

  it('dark blue meets 4.5:1 on dark blue tint and dark green meets 4.5:1 on dark green tint', () => {
    expect(contrastRatio(darkTextColors.blue, '#081E38')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(darkTextColors.green, '#102B1B')).toBeGreaterThanOrEqual(4.5)
  })
})

describe('tokens.css', () => {
  const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
  const darkIndex = css.indexOf(':root[data-theme')
  const mediaIndex = css.indexOf('@media (prefers-color-scheme: dark)')
  const lightBlock = css.slice(css.indexOf(':root {'), darkIndex)
  const darkBlock = css.slice(darkIndex, mediaIndex)
  const systemDarkBlock = css.slice(mediaIndex)

  /**
   * read one custom property value from a css block.
   * @param {string} block css source slice
   * @param {string} name property name without the leading dashes
   * @returns {string | undefined} the value, or undefined when it is missing
   */
  function readToken(block, name) {
    return block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1]
  }

  it('uses the approved course shape and text values in light mode', () => {
    for (const name of ['indigo', 'teal', 'orange', 'pink']) {
      expect(readToken(lightBlock, `course-${name}`)?.toLowerCase()).toBe(
        shapeColors[name].toLowerCase()
      )
      expect(readToken(lightBlock, `course-${name}-text`)?.toLowerCase()).toBe(
        textColors[name].toLowerCase()
      )
    }
  })

  it('uses the checked soft blue for unplayed waveform bars', () => {
    expect(readToken(lightBlock, 'color-blue-soft')?.toLowerCase()).toBe(
      shapeColors['blue soft'].toLowerCase()
    )
    expect(readToken(darkBlock, 'color-blue-soft')?.toLowerCase()).toBe(
      darkShapeColors['blue soft'].toLowerCase()
    )
  })

  it('uses the approved status text values in light and dark mode', () => {
    expect(readToken(lightBlock, 'color-green-text')?.toLowerCase()).toBe(
      textColors.green.toLowerCase()
    )
    expect(readToken(lightBlock, 'color-red-text')?.toLowerCase()).toBe(
      textColors.red.toLowerCase()
    )
    expect(readToken(darkBlock, 'color-green-text')?.toLowerCase()).toBe(
      darkTextColors.green.toLowerCase()
    )
    expect(readToken(darkBlock, 'color-red-text')?.toLowerCase()).toBe(
      darkTextColors.red.toLowerCase()
    )
  })

  it('keeps the label on a filled red button at 4.5:1 in every theme', () => {
    for (const block of [lightBlock, darkBlock, systemDarkBlock]) {
      const label = readToken(block, 'color-on-red')
      const fill = readToken(block, 'color-red')
      expect(label).toBeDefined()
      expect(contrastRatio(label, fill)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('uses matching approved dark tokens in explicit dark and system dark blocks', () => {
    const tokens = [
      ['course-indigo', darkShapeColors.indigo],
      ['course-indigo-text', darkTextColors.indigo],
      ['course-teal', darkShapeColors.teal],
      ['course-teal-text', darkTextColors.teal],
      ['course-orange', darkShapeColors.orange],
      ['course-orange-text', darkTextColors.orange],
      ['course-pink', darkShapeColors.pink],
      ['course-pink-text', darkTextColors.pink],
      ['color-blue-tint', '#081e38'],
      ['color-green-tint', '#102b1b'],
    ]
    for (const [token, expected] of tokens) {
      expect(readToken(darkBlock, token)?.toLowerCase()).toBe(expected.toLowerCase())
      expect(readToken(systemDarkBlock, token)?.toLowerCase()).toBe(expected.toLowerCase())
    }
  })
})

describe('danger button styles', () => {
  const styles = ['pages', 'settings', 'sheet', 'recording', 'components']
    .map((name) => readFileSync(new URL(`../src/styles/${name}.css`, import.meta.url), 'utf8'))
    .join('\n')

  /**
   * read the declarations of one rule by its exact selector.
   * @param {string} selector the selector as written in the stylesheet
   * @returns {string | undefined} the text between the braces, or undefined when missing
   */
  function readRule(selector) {
    const start = styles.indexOf(`\n${selector} {`)
    if (start === -1) return undefined
    return styles.slice(styles.indexOf('{', start) + 1, styles.indexOf('}', start))
  }

  it('gives the filled button a red surface and the on red label, never red on red', () => {
    const filled = readRule('.button.button-danger')
    expect(filled).toContain('background: var(--color-red)')
    expect(filled).toContain('color: var(--color-on-red)')
    expect(filled).not.toContain('--color-red-text')
  })

  it('gives outline and plain danger buttons red text on their own surface', () => {
    for (const selector of [
      '.button.button-outline.button-danger',
      '.button.button-plain.button-danger',
    ]) {
      const rule = readRule(selector)
      expect(rule).toContain('color: var(--color-red-text)')
      expect(rule).not.toContain('background: var(--color-red)')
    }
  })

  it('has no second danger rule that could bring the red surface back', () => {
    expect(readRule('.button-danger')).toBeUndefined()
  })
})
