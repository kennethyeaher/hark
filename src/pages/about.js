// about page: privacy architecture, on device ML models, shortcuts, and project credits

import { createElement, createIcon } from '../lib/dom.js'

const shieldIconPaths = [
  'M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z',
  'M9.5 12l2 2 3.5-4',
]
const cpuIconPaths = [
  'M7 7h10v10H7z',
  'M9 3v4',
  'M15 3v4',
  'M9 17v4',
  'M15 17v4',
  'M3 9h4',
  'M3 15h4',
  'M17 9h4',
  'M17 15h4',
]
const downloadIconPaths = ['M12 4v11', 'M7.5 10.5L12 15l4.5-4.5', 'M5 19h14']

const privacyPillars = [
  {
    badge: '100% local',
    title: 'Zero server, zero upload',
    description:
      'GitHub Pages serves only static files and local ONNX WebAssembly binaries. Your professor and classmates never leave your browser tab.',
    icon: shieldIconPaths,
  },
  {
    badge: 'Transformers.js v3',
    title: 'Three on device models',
    description:
      'Whisper transcribes speech in 5 minute quiet cut windows, DistilBART writes summaries and key points, and MiniLM powers hybrid search.',
    icon: cpuIconPaths,
  },
  {
    badge: 'Zero lock in',
    title: 'Open export formats',
    description:
      'Export any lecture to Markdown, plain text, or SRT captions, or download your entire library as a single ZIP archive.',
    icon: downloadIconPaths,
  },
]

const modelRows = [
  {
    stage: 'Speech to text',
    model: 'onnx-community/whisper-base',
    detail: 'Fast: tiny (45 MB) · Balanced: base (80 MB) · Accurate: small (253 MB)',
    metric: '3.19% WER on 52 min audio',
  },
  {
    stage: 'Summary and key points',
    model: 'Xenova/distilbart-cnn-6-6',
    detail: 'About 300 MB (q8 wasm) · Map reduce chunking with complete sentence trimming',
    metric: '~56 s per hour of speech',
  },
  {
    stage: 'Semantic search',
    model: 'Xenova/all-MiniLM-L6-v2',
    detail: 'About 23 MB · 384 dimensional normalized vectors, cosine threshold 0.35',
    metric: '75% top 3 hit rate · 7.3 ms query',
  },
]

const shortcutItems = [
  { keys: '⌘K', label: 'Quick jump palette' },
  { keys: '/', label: 'Search or find in transcript' },
  { keys: 'Space / K', label: 'Play or pause audio' },
  { keys: 'J / L', label: 'Skip back or forward 15 s' },
  { keys: 'M', label: 'Add moment at playhead' },
]

/**
 * render the About page explaining Hark's privacy architecture, models, and keyboard shortcuts.
 * @returns {HTMLElement} the about page
 */
export function renderAbout() {
  const hero = createElement(
    'section',
    { className: 'about-hero', 'aria-labelledby': 'about-title' },
    [
      createElement('p', { className: 'about-eyebrow', text: 'About Hark' }),
      createElement('h1', {
        id: 'about-title',
        className: 'about-title',
        text: 'Record a lecture, search what was said, keep it on your laptop.',
      }),
      createElement('p', {
        className: 'about-lead',
        text: 'Every model runs inside this browser tab through Transformers.js in Web Workers. Audio, transcripts, notes, summaries, and embeddings stay in IndexedDB on this device.',
      }),
      createElement('div', { className: 'about-hero-actions' }, [
        createElement('a', {
          className: 'button button-primary',
          href: '#/new',
          text: 'Upload a lecture',
        }),
        createElement('a', {
          className: 'button button-outline',
          href: '#/settings',
          text: 'Storage and settings',
        }),
      ]),
    ]
  )

  const pillarsGrid = createElement(
    'section',
    { className: 'about-section', 'aria-labelledby': 'about-pillars-heading' },
    [
      createElement('h2', {
        id: 'about-pillars-heading',
        className: 'about-section-title',
        text: 'How privacy works',
      }),
      createElement(
        'div',
        { className: 'about-pillars' },
        privacyPillars.map((pillar) =>
          createElement('article', { className: 'about-pillar-card' }, [
            createElement('div', { className: 'about-pillar-top' }, [
              createElement('span', { className: 'about-pillar-icon', 'aria-hidden': 'true' }, [
                createIcon(pillar.icon, { size: 18 }),
              ]),
              createElement('span', { className: 'about-pillar-badge', text: pillar.badge }),
            ]),
            createElement('h3', { className: 'about-pillar-title', text: pillar.title }),
            createElement('p', { className: 'about-pillar-desc', text: pillar.description }),
          ])
        )
      ),
    ]
  )

  const modelsSection = createElement(
    'section',
    { className: 'about-section', 'aria-labelledby': 'about-models-heading' },
    [
      createElement('h2', {
        id: 'about-models-heading',
        className: 'about-section-title',
        text: 'On device machine learning',
      }),
      createElement(
        'div',
        { className: 'about-models' },
        modelRows.map((row) =>
          createElement('div', { className: 'about-model-row' }, [
            createElement('div', { className: 'about-model-main' }, [
              createElement('span', { className: 'about-model-stage', text: row.stage }),
              createElement('code', { className: 'about-model-id', text: row.model }),
              createElement('p', { className: 'about-model-detail', text: row.detail }),
            ]),
            createElement('span', { className: 'about-model-metric', text: row.metric }),
          ])
        )
      ),
    ]
  )

  const shortcutsSection = createElement(
    'section',
    { className: 'about-section', 'aria-labelledby': 'about-shortcuts-heading' },
    [
      createElement('h2', {
        id: 'about-shortcuts-heading',
        className: 'about-section-title',
        text: 'Keyboard shortcuts',
      }),
      createElement(
        'div',
        { className: 'about-shortcuts' },
        shortcutItems.map((item) =>
          createElement('div', { className: 'about-shortcut-item' }, [
            createElement('kbd', { className: 'about-kbd', text: item.keys }),
            createElement('span', { className: 'about-shortcut-label', text: item.label }),
          ])
        )
      ),
    ]
  )

  const creditSection = createElement('footer', { className: 'about-footer' }, [
    createElement('p', {
      className: 'about-footer-text',
      text: 'Built by Kenneth Yeaher for INST 630 at the University of Maryland, College Park. Verified to WCAG 2.1 AA in light and dark mode.',
    }),
    createElement('a', {
      className: 'about-footer-link',
      href: 'https://github.com/kennethyeaher/hark',
      target: '_blank',
      rel: 'noreferrer',
      text: 'View source on GitHub',
    }),
  ])

  return createElement('div', { className: 'page page-about' }, [
    hero,
    pillarsGrid,
    modelsSection,
    shortcutsSection,
    creditSection,
  ])
}
