// shared monoline geometric svg illustration whose primitives morph smoothly between empty scenes

import { createSvgElement } from '../lib/dom.js'

/**
 * render the monoline empty state illustration and return a controller to morph its scene.
 * @param {'drop' | 'summary' | 'search' | 'caughtUp' | 'notFound'} [initialScene] starting scene
 * @returns {{ element: SVGSVGElement, setScene: (scene: string) => void }} svg element and scene setter
 */
export function renderEmptyIllustration(initialScene = 'drop') {
  const svg = createSvgElement('svg', {
    class: 'empty-illo',
    viewBox: '0 0 180 132',
    width: 180,
    height: 132,
    fill: 'none',
    'aria-hidden': 'true',
    focusable: 'false',
    'data-scene': initialScene,
  })

  // outer rounded document card shared across every scene
  const card = createSvgElement('rect', {
    class: 'empty-illo-card',
    x: 28,
    y: 18,
    width: 112,
    height: 92,
    rx: 14,
  })

  // three inner muted horizontal pill rows that shift opacity and width by scene
  const row1 = createSvgElement('rect', {
    class: 'empty-illo-row empty-illo-row-1',
    x: 42,
    y: 35,
    width: 84,
    height: 14,
    rx: 7,
  })
  const row2 = createSvgElement('rect', {
    class: 'empty-illo-row empty-illo-row-2',
    x: 42,
    y: 57,
    width: 84,
    height: 14,
    rx: 7,
  })
  const row3 = createSvgElement('rect', {
    class: 'empty-illo-row empty-illo-row-3',
    x: 42,
    y: 79,
    width: 62,
    height: 14,
    rx: 7,
  })

  // floating monoline badge circle in the lower right that morphs its inner glyph per scene
  const badge = createSvgElement('g', { class: 'empty-illo-badge' })
  const badgeCircle = createSvgElement('circle', {
    class: 'empty-illo-badge-circle',
    cx: 122,
    cy: 84,
    r: 22,
  })

  // glyph 1: magnifying glass handle for search and no results
  const loupeHandle = createSvgElement('path', {
    class: 'empty-illo-glyph empty-illo-glyph-search',
    d: 'M138 100 L152 114',
  })

  // glyph 2: three waveform bars for audio upload and recordings
  const waveBars = createSvgElement('g', { class: 'empty-illo-glyph empty-illo-glyph-drop' })
  waveBars.append(
    createSvgElement('path', { d: 'M115 80 V88' }),
    createSvgElement('path', { d: 'M122 74 V94' }),
    createSvgElement('path', { d: 'M129 78 V90' })
  )

  // glyph 3: sparkle lines for summary and AI processing
  const spark = createSvgElement('path', {
    class: 'empty-illo-glyph empty-illo-glyph-summary',
    d: 'M122 74 L124.4 81.6 L132 84 L124.4 86.4 L122 94 L119.6 86.4 L112 84 L119.6 81.6 Z',
  })

  // glyph 4: checkmark for caught up / empty trash
  const check = createSvgElement('path', {
    class: 'empty-illo-glyph empty-illo-glyph-caughtUp',
    d: 'M113 84.5 L119.5 90.5 L131.5 77.5',
  })

  // glyph 5: slash / question mark for not found
  const missing = createSvgElement('path', {
    class: 'empty-illo-glyph empty-illo-glyph-notFound',
    d: 'M115 77 L129 91 M129 77 L115 91',
  })

  badge.append(badgeCircle, loupeHandle, waveBars, spark, check, missing)
  svg.append(card, row1, row2, row3, badge)

  return {
    element: svg,

    /**
     * morph the illustration to a new scene.
     * @param {'drop' | 'summary' | 'search' | 'caughtUp' | 'notFound'} scene target scene
     * @returns {void}
     */
    setScene(scene) {
      svg.setAttribute('data-scene', scene)
    },
  }
}
