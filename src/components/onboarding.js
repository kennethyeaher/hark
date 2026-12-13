// interactive first run onboarding shown on an empty library

import { createElement } from '../lib/dom.js'
import { animateActivePill, rememberActivePill } from '../lib/sliding-pill.js'
import { renderEmptyIllustration } from './empty-illustration.js'

const demoWaveformHeights = [
  24, 48, 38, 72, 92, 60, 40, 82, 96, 52, 34, 68, 86, 46, 28, 76, 94, 58, 42, 84, 64, 36, 70, 88,
  50, 30, 62, 80, 44, 32,
]

const demoSearchExamples = [
  {
    query: 'inter-rater agreement',
    kind: 'Exact match',
    kindClass: 'is-exact',
    time: '14:30',
    snippet:
      'If your agreement is under about 80 percent, that is a signal the code definitions are ambiguous, not that one coder is wrong.',
  },
  {
    query: 'why jump to themes too early',
    kind: 'Related',
    kindClass: 'is-related',
    time: '12:38',
    snippet:
      'A lot of students jump to themes too early. Resist that. Your codebook should grow out of the data, not out of what you expected to find.',
  },
]

const demoKeyPoints = [
  { text: 'First pass is descriptive, not interpretive', checked: true },
  { text: 'Aim for about 80% inter-rater agreement', checked: true },
  { text: 'Codebook appendix: name, definition, quote', checked: false },
]

/**
 * build the interactive Step 1 stage with a hoverable mini waveform scrubber.
 * @returns {HTMLElement} stage element
 */
function renderDropStage() {
  const timeReadout = createElement('span', { className: 'onboarding-stage-time', text: '12:38' })
  const bars = demoWaveformHeights.map((height, index) => {
    const bar = createElement('span', {
      className: `onboarding-demo-bar${index < 12 ? ' is-played' : ''}`,
    })
    bar.style.height = `${height}%`
    return bar
  })

  const wave = createElement(
    'div',
    { className: 'onboarding-demo-wave', 'aria-hidden': 'true' },
    bars
  )
  wave.addEventListener('pointermove', (event) => {
    const rect = wave.getBoundingClientRect()
    if (rect.width <= 0) return
    const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    const activeIndex = Math.floor(fraction * bars.length)
    bars.forEach((bar, index) => {
      bar.classList.toggle('is-played', index <= activeIndex)
      bar.classList.toggle('is-peak', index === activeIndex)
    })
    const totalSeconds = Math.round(fraction * 4440)
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = String(totalSeconds % 60).padStart(2, '0')
    timeReadout.textContent = `${minutes}:${seconds}`
  })

  return createElement('div', { className: 'onboarding-stage-body' }, [
    createElement('div', { className: 'onboarding-stage-row' }, [
      createElement('span', {
        className: 'onboarding-stage-title',
        text: 'Week 9 · Thematic analysis (HCIM 605 · 1 hr 14 min)',
      }),
      timeReadout,
    ]),
    wave,
    createElement('p', {
      className: 'onboarding-stage-quote',
      text: '"A lot of students jump to themes too early. Resist that. Your codebook should grow out of the data, not out of what you expected to find."',
    }),
    createElement('div', { className: 'onboarding-format-pills' }, [
      createElement('span', { className: 'onboarding-format-pill', text: 'MP3' }),
      createElement('span', { className: 'onboarding-format-pill', text: 'WAV' }),
      createElement('span', { className: 'onboarding-format-pill', text: 'M4A' }),
      createElement('span', { className: 'onboarding-format-pill', text: 'WEBM · up to 2 hr' }),
    ]),
  ])
}

/**
 * build the interactive Step 2 stage with real checkable study key points.
 * @returns {HTMLElement} stage element
 */
function renderSummaryStage() {
  const list = createElement(
    'ul',
    { className: 'onboarding-checklist' },
    demoKeyPoints.map((point) => {
      const box = createElement('input', { type: 'checkbox', className: 'summary-point-checkbox' })
      box.checked = point.checked
      return createElement('li', {}, [
        createElement('label', { className: 'summary-point' }, [
          box,
          createElement('span', { className: 'summary-point-text', text: point.text }),
        ]),
      ])
    })
  )

  return createElement('div', { className: 'onboarding-stage-body' }, [
    createElement('div', { className: 'onboarding-stage-row' }, [
      createElement('span', { className: 'onboarding-stage-title', text: 'On device summary' }),
      createElement('span', {
        className: 'onboarding-stage-badge',
        text: 'Whisper base · DistilBART',
      }),
    ]),
    createElement('p', {
      className: 'onboarding-stage-quote',
      text: 'Descriptive codes first, themes later. Keep inter-rater agreement near 80%. Codebook appendix is due with the final report.',
    }),
    list,
  ])
}

/**
 * build the interactive Step 3 stage with switchable keyword and semantic preview queries.
 * @returns {HTMLElement} stage element
 */
function renderSearchStage() {
  let selectedIndex = 0
  const resultBox = createElement('div', { className: 'onboarding-search-preview' })

  const queryButtons = demoSearchExamples.map((example, index) => {
    const btn = createElement('button', {
      type: 'button',
      className: 'chip onboarding-query-chip',
      'aria-pressed': String(index === 0),
      text: `"${example.query}"`,
    })
    btn.addEventListener('click', () => {
      selectedIndex = index
      queryButtons.forEach((item, idx) => item.setAttribute('aria-pressed', String(idx === index)))
      drawResult()
    })
    return btn
  })

  /**
   * render the active demo search result card.
   * @returns {void}
   */
  function drawResult() {
    const active = demoSearchExamples[selectedIndex]
    resultBox.replaceChildren(
      createElement('div', { className: 'onboarding-stage-row' }, [
        createElement('span', {
          className: 'onboarding-stage-title',
          text: `HCIM 605 · Week 9 · ${active.time}`,
        }),
        createElement('span', {
          className: `onboarding-match-badge ${active.kindClass}`,
          text: active.kind,
        }),
      ]),
      createElement('p', { className: 'onboarding-stage-quote', text: active.snippet })
    )
  }
  drawResult()

  return createElement('div', { className: 'onboarding-stage-body' }, [
    createElement('div', { className: 'onboarding-query-row' }, queryButtons),
    resultBox,
  ])
}

/**
 * render the interactive first run onboarding showcase on the empty Home page.
 * keeps the sample lectures button as the first button on the page to preserve existing tests.
 * @param {{ sampleButton: HTMLButtonElement, status: HTMLElement }} options sample trigger and status line
 * @returns {HTMLElement} onboarding section
 */
export function renderOnboarding({ sampleButton, status }) {
  const steps = [
    { id: 'drop', scene: 'drop', label: '1. Drop audio', render: renderDropStage },
    {
      id: 'summary',
      scene: 'summary',
      label: '2. Local Whisper + Summary',
      render: renderSummaryStage,
    },
    { id: 'search', scene: 'search', label: '3. Search by meaning', render: renderSearchStage },
  ]

  let activeStepId = steps[0].id
  const illustration = renderEmptyIllustration(steps[0].scene)
  const stageContainer = createElement('div', { className: 'onboarding-stage' })
  const stepBar = createElement('div', {
    className: 'onboarding-steps',
    role: 'group',
    'aria-label': 'How Hark works',
  })

  const stepButtons = steps.map((step) => {
    const button = createElement('button', {
      type: 'button',
      className: 'chip onboarding-step-chip',
      'aria-pressed': String(step.id === activeStepId),
      text: step.label,
    })
    button.addEventListener('click', () => {
      if (activeStepId === step.id) return
      rememberActivePill('onboarding-steps', stepBar)
      activeStepId = step.id
      stepButtons.forEach((btn, idx) =>
        btn.setAttribute('aria-pressed', String(steps[idx].id === activeStepId))
      )
      animateActivePill('onboarding-steps', stepBar)
      illustration.setScene(step.scene)
      stageContainer.replaceChildren(step.render())
    })
    return button
  })
  stepBar.append(...stepButtons)
  stageContainer.replaceChildren(steps[0].render())

  const uploadLink = createElement('a', {
    className: 'button button-primary',
    href: '#/new',
    text: 'Upload your first lecture',
  })

  return createElement(
    'section',
    { className: 'empty-state onboarding-hero', 'aria-labelledby': 'home-empty-title' },
    [
      createElement('div', { className: 'onboarding-trust-pill' }, [
        createElement('span', { className: 'onboarding-trust-dot', 'aria-hidden': 'true' }),
        createElement('span', {
          text: 'On device Whisper · Zero uploads · Works offline after first load',
        }),
      ]),
      createElement('h2', {
        className: 'onboarding-title',
        id: 'home-empty-title',
        text: 'No lectures yet',
      }),
      createElement('p', {
        className: 'onboarding-subtitle',
        text: 'Recordings stay in this browser, on this device. Nothing is uploaded. Drop a class recording or explore the sample library below.',
      }),
      createElement('div', { className: 'onboarding-actions' }, [uploadLink, sampleButton]),
      status,
      createElement('div', { className: 'onboarding-showcase' }, [
        createElement('div', { className: 'onboarding-showcase-inner' }, [
          stepBar,
          illustration.element,
          stageContainer,
        ]),
      ]),
      createElement('p', { className: 'onboarding-footer-note' }, [
        'Curious how Whisper, DistilBART, and MiniLM run locally? ',
        createElement('a', {
          className: 'onboarding-about-link',
          href: '#/about',
          text: 'Read how Hark works',
        }),
      ]),
    ]
  )
}
