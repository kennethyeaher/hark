// the Settings page: appearance, default transcription model, storage, privacy, export, and about

import { createElement, createIcon } from '../lib/dom.js'
import { announce } from '../lib/announce.js'
import { formatBytes } from '../lib/format.js'
import { getAllPreferences, setPreference } from '../lib/preferences.js'
import { buildLibraryExport, triggerDownload } from '../lib/export.js'
import { transcriptionModels } from '../transcription/models.js'
import { listAudio } from '../data/audio.js'
import { deleteRecordingForever, listRecordings } from '../data/recordings.js'

const sunIconPaths = [
  'M12 3v2',
  'M12 19v2',
  'M4.93 4.93l1.41 1.41',
  'M17.66 17.66l1.41 1.41',
  'M3 12h2',
  'M19 12h2',
  'M4.93 19.07l1.41 -1.41',
  'M17.66 6.34l1.41 -1.41',
  'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0 -8z',
]
const moonIconPaths = ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z']
const monitorIconPaths = ['M3 5h18v11H3z', 'M8 20h8', 'M12 16v4']
const checkIconPaths = ['M5 13l4 4L19 7']
const lockIconPaths = ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14v9H5z']
const refreshIconPaths = ['M20 12a8 8 0 1 1 -2.3 -5.6', 'M20 4v5h-5']
const trashIconPaths = ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1 -13']
const fileIconPaths = ['M6 3h8l4 4v14H6z', 'M14 3v4h4']
const downloadIconPaths = ['M12 4v11', 'M7.5 10.5L12 15l4.5 -4.5', 'M5 19h14']

const themeChoices = [
  { key: 'light', label: 'Light', icon: sunIconPaths },
  { key: 'dark', label: 'Dark', icon: moonIconPaths },
  { key: 'system', label: 'System', icon: monitorIconPaths },
]

const modelKeys = ['fast', 'balanced', 'accurate']

const exportChoices = [
  { format: 'md', label: 'Markdown', icon: fileIconPaths },
  { format: 'txt', label: 'Plain text', icon: fileIconPaths },
  { format: 'srt', label: 'SRT captions', icon: fileIconPaths },
  { format: 'zip', label: 'Everything (.zip)', icon: downloadIconPaths },
]

const defaultServices = {
  estimateStorage: () =>
    navigator.storage?.estimate ? navigator.storage.estimate() : Promise.resolve({}),
  listAudio,
  listRecordings,
  deleteRecordingForever,
  clearModelCache: async () => {
    if (typeof caches === 'undefined') return 0
    const names = await caches.keys()
    const targets = names.filter((name) => name.includes('transformers'))
    await Promise.all(targets.map((name) => caches.delete(name)))
    return targets.length
  },
  buildLibraryExport,
  triggerDownload,
}

/**
 * describe a model's rough transcription speed for 10 minutes of audio.
 * @param {number} secondsPerAudioSecond measured seconds of work per audio second
 * @returns {string} short phrase such as `about 1.5 min per 10 min`
 */
function describeModelSpeed(secondsPerAudioSecond) {
  const secondsForTenMin = Math.round(secondsPerAudioSecond * 600)
  if (secondsForTenMin < 60) return `about ${secondsForTenMin} s per 10 min`
  const minutes = Math.round((secondsForTenMin / 60) * 10) / 10
  return `about ${minutes} min per 10 min`
}

/**
 * build an accessible switch row with a label and toggle button.
 * @param {{ id: string, label: string, checked: boolean, onChange: (next: boolean) => void }} options
 *   switch label, initial state, and change handler
 * @returns {HTMLElement} the row element
 */
function renderSwitchRow({ id, label, checked, onChange }) {
  const labelElement = createElement('span', {
    id,
    className: 'settings-switch-label',
    text: label,
  })
  const toggle = createElement(
    'button',
    {
      type: 'button',
      role: 'switch',
      className: 'settings-switch',
      'aria-checked': String(checked),
      'aria-labelledby': id,
    },
    [createElement('span', { className: 'settings-switch-thumb', 'aria-hidden': 'true' })]
  )
  toggle.addEventListener('click', () => {
    const next = toggle.getAttribute('aria-checked') !== 'true'
    toggle.setAttribute('aria-checked', String(next))
    onChange(next)
  })
  return createElement('div', { className: 'settings-switch-row' }, [labelElement, toggle])
}

/**
 * render the Settings page with appearance, transcription, storage, privacy, export, and about cards.
 * @param {Record<string, string>} _params route params (unused)
 * @param {{ courses: object[], recordings: object[], services?: typeof defaultServices }} context
 *   library data and optional test overrides
 * @returns {HTMLElement} the page section
 */
export function renderSettings(
  _params,
  { courses = [], recordings = [], services = defaultServices } = {}
) {
  const activeServices = { ...defaultServices, ...services }
  const prefs = getAllPreferences()
  const statusLine = createElement('p', {
    className: 'settings-status',
    role: 'status',
    'aria-live': 'polite',
  })

  // appearance card
  const themeButtons = new Map()
  const themeGroup = createElement('div', {
    className: 'settings-theme-grid',
    role: 'radiogroup',
    'aria-label': 'Appearance',
  })

  /**
   * update the selected state on all appearance cards.
   * @param {string} activeKey selected theme key
   * @returns {void}
   */
  function syncThemeSelection(activeKey) {
    for (const [key, button] of themeButtons) {
      const isSelected = key === activeKey
      button.setAttribute('aria-checked', String(isSelected))
      button.classList.toggle('is-selected', isSelected)
    }
  }

  for (const choice of themeChoices) {
    const preview = createElement('div', {
      className: `settings-theme-preview is-${choice.key}`,
      'aria-hidden': 'true',
    })
    const check = createElement(
      'span',
      { className: 'settings-theme-check', 'aria-hidden': 'true' },
      [createIcon(checkIconPaths, { size: 14 })]
    )
    const footer = createElement('span', { className: 'settings-theme-footer' }, [
      createElement('span', { className: 'settings-theme-label' }, [
        createIcon(choice.icon, { size: 14 }),
        choice.label,
      ]),
      check,
    ])
    const button = createElement(
      'button',
      {
        type: 'button',
        role: 'radio',
        className: 'settings-theme-card',
        'aria-checked': String(prefs.theme === choice.key),
      },
      [preview, footer]
    )
    button.addEventListener('click', () => {
      setPreference('theme', choice.key)
      syncThemeSelection(choice.key)
      announce(`Appearance set to ${choice.label}`)
    })
    themeButtons.set(choice.key, button)
    themeGroup.append(button)
  }
  syncThemeSelection(prefs.theme)

  const appearanceCard = createElement('section', { className: 'settings-card' }, [
    createElement('h2', { className: 'settings-card-title', text: 'Appearance' }),
    themeGroup,
  ])

  // transcription card
  const modelButtons = new Map()
  const modelGroup = createElement('div', {
    className: 'settings-model-list',
    role: 'radiogroup',
    'aria-label': 'Default transcription model',
  })

  /**
   * update the selected state on all model radio cards.
   * @param {string} activeKey selected model key
   * @returns {void}
   */
  function syncModelSelection(activeKey) {
    for (const [key, button] of modelButtons) {
      const isSelected = key === activeKey
      button.setAttribute('aria-checked', String(isSelected))
      button.classList.toggle('is-selected', isSelected)
    }
  }

  for (const key of modelKeys) {
    const model = transcriptionModels[key]
    const dot = createElement('span', { className: 'settings-radio-dot', 'aria-hidden': 'true' })
    const detail = `${model.name} · ${model.downloadMegabytes} MB · ${describeModelSpeed(model.secondsPerAudioSecond)}`
    const copy = createElement('span', { className: 'settings-model-copy' }, [
      createElement('span', { className: 'settings-model-name', text: model.label }),
      createElement('span', { className: 'settings-model-meta', text: detail }),
    ])
    const children = [dot, copy]
    if (key === 'balanced') {
      children.push(createElement('span', { className: 'settings-badge', text: 'Recommended' }))
    }
    const button = createElement(
      'button',
      {
        type: 'button',
        role: 'radio',
        className: 'settings-model-card',
        'aria-checked': String(prefs.defaultModel === key),
      },
      children
    )
    button.addEventListener('click', () => {
      setPreference('defaultModel', key)
      syncModelSelection(key)
      announce(`Default transcription model set to ${model.label}`)
    })
    modelButtons.set(key, button)
    modelGroup.append(button)
  }
  syncModelSelection(prefs.defaultModel)

  const transcriptionCard = createElement('section', { className: 'settings-card' }, [
    createElement('h2', { className: 'settings-card-title', text: 'Transcription' }),
    createElement('p', {
      className: 'settings-card-note',
      text: 'Models download once and stay on this device.',
    }),
    modelGroup,
    renderSwitchRow({
      id: 'settings-auto-summarize',
      label: 'Write a summary after transcribing',
      checked: prefs.autoSummarize,
      onChange: (next) => setPreference('autoSummarize', next),
    }),
    renderSwitchRow({
      id: 'settings-auto-index',
      label: 'Build the semantic search index',
      checked: prefs.autoIndex,
      onChange: (next) => setPreference('autoIndex', next),
    }),
  ])

  // storage card
  const barAudio = createElement('span', { className: 'settings-storage-audio' })
  const barModels = createElement('span', { className: 'settings-storage-models' })
  const storageBar = createElement(
    'div',
    { className: 'settings-storage-bar', 'aria-hidden': 'true' },
    [barAudio, barModels]
  )
  const storageLegend = createElement('p', {
    className: 'settings-storage-legend',
    text: 'Checking device storage…',
  })

  const clearModelsButton = createElement(
    'button',
    { type: 'button', className: 'button button-outline button-small' },
    [createIcon(refreshIconPaths, { size: 15 }), 'Clear cached models']
  )
  const emptyTrashButton = createElement(
    'button',
    { type: 'button', className: 'button button-outline button-small' },
    [createIcon(trashIconPaths, { size: 15 }), 'Empty trash']
  )
  const confirmRow = createElement('div', { className: 'settings-confirm', hidden: true })

  /**
   * show an inline confirmation step for a destructive storage action.
   * @param {string} message question to show
   * @param {string} confirmLabel label on the confirm button
   * @param {() => Promise<void>} onConfirm action to run when confirmed
   * @returns {void}
   */
  function askInlineConfirm(message, confirmLabel, onConfirm) {
    const confirmButton = createElement('button', {
      type: 'button',
      className: 'button button-danger button-small',
      text: confirmLabel,
    })
    const cancelButton = createElement('button', {
      type: 'button',
      className: 'button button-outline button-small',
      text: 'Cancel',
    })
    cancelButton.addEventListener('click', () => {
      confirmRow.hidden = true
      confirmRow.replaceChildren()
    })
    confirmButton.addEventListener('click', async () => {
      confirmButton.disabled = true
      try {
        await onConfirm()
      } finally {
        confirmRow.hidden = true
        confirmRow.replaceChildren()
      }
    })
    confirmRow.replaceChildren(
      createElement('span', { className: 'settings-confirm-text', text: message }),
      createElement('div', { className: 'settings-confirm-actions' }, [confirmButton, cancelButton])
    )
    confirmRow.hidden = false
    confirmButton.focus()
  }

  clearModelsButton.addEventListener('click', () => {
    askInlineConfirm(
      'Remove cached AI models? They will download again next time you transcribe or summarize.',
      'Clear cache',
      async () => {
        try {
          const removed = await activeServices.clearModelCache()
          const msg =
            removed > 0
              ? 'Cleared cached models from this browser.'
              : 'No cached models were stored yet.'
          statusLine.textContent = msg
          announce(msg)
          await refreshStorageSummary()
        } catch (error) {
          const msg = `Could not clear cached models: ${error.message}`
          statusLine.textContent = msg
          announce(msg)
        }
      }
    )
  })

  emptyTrashButton.addEventListener('click', () => {
    askInlineConfirm(
      'Delete every recording in Trash forever? This cannot be undone.',
      'Empty trash',
      async () => {
        try {
          const all = await activeServices.listRecordings({ includeDeleted: true })
          const trashed = all.filter((item) => Boolean(item.deletedAt))
          if (trashed.length === 0) {
            statusLine.textContent = 'Trash is already empty.'
            announce('Trash is already empty.')
            return
          }
          for (const item of trashed) {
            await activeServices.deleteRecordingForever(item.id)
          }
          const msg = `Deleted ${trashed.length} ${trashed.length === 1 ? 'recording' : 'recordings'} from trash.`
          statusLine.textContent = msg
          announce(msg)
          await refreshStorageSummary()
        } catch (error) {
          const msg = `Could not empty trash: ${error.message}`
          statusLine.textContent = msg
          announce(msg)
        }
      }
    )
  })

  /**
   * compute audio and total browser storage usage and update the bar and legend.
   * @returns {Promise<void>} resolves once the legend is updated
   */
  async function refreshStorageSummary() {
    try {
      const [estimate, audioRecords] = await Promise.all([
        activeServices.estimateStorage(),
        activeServices.listAudio(),
      ])
      const audioBytes = audioRecords.reduce(
        (sum, record) => sum + (record?.file?.size ?? record?.size ?? 0),
        0
      )
      const totalUsage = Number.isFinite(estimate?.usage) ? estimate.usage : audioBytes
      const modelBytes = Math.max(0, totalUsage - audioBytes)
      const quota = Number.isFinite(estimate?.quota) && estimate.quota > 0 ? estimate.quota : 0
      const audioPct = quota > 0 ? Math.min(100, (audioBytes / quota) * 100) : 0
      const modelPct = quota > 0 ? Math.min(100 - audioPct, (modelBytes / quota) * 100) : 0
      barAudio.style.width = `${audioPct.toFixed(1)}%`
      barModels.style.width = `${modelPct.toFixed(1)}%`
      storageLegend.textContent = `Audio ${formatBytes(audioBytes)} · Models & data ${formatBytes(modelBytes)}`
    } catch {
      storageLegend.textContent = 'Storage estimate is unavailable in this browser.'
    }
  }
  refreshStorageSummary()

  const storageCard = createElement('section', { className: 'settings-card' }, [
    createElement('h2', { className: 'settings-card-title', text: 'Storage' }),
    storageBar,
    storageLegend,
    renderSwitchRow({
      id: 'settings-keep-audio',
      label: 'Keep original audio after transcribing',
      checked: prefs.keepAudio,
      onChange: (next) => setPreference('keepAudio', next),
    }),
    createElement('div', { className: 'settings-actions-row' }, [
      clearModelsButton,
      emptyTrashButton,
    ]),
    confirmRow,
  ])

  // privacy card
  const privacyCard = createElement('section', { className: 'settings-card' }, [
    createElement('h2', { className: 'settings-card-title', text: 'Privacy' }),
    createElement('div', { className: 'settings-privacy-banner' }, [
      createIcon(lockIconPaths, { size: 16 }),
      createElement('p', {
        className: 'settings-privacy-text',
        text: 'Everything runs in your browser. Audio, transcripts, and notes never leave this device.',
      }),
    ]),
  ])

  // export card
  const exportButtons = exportChoices.map((choice) => {
    const button = createElement(
      'button',
      { type: 'button', className: 'button button-outline button-small' },
      [createIcon(choice.icon, { size: 15 }), choice.label]
    )
    button.addEventListener('click', async () => {
      if (recordings.length === 0) {
        statusLine.textContent = 'No recordings to export yet.'
        announce('No recordings to export yet.')
        return
      }
      button.disabled = true
      try {
        const payload = await activeServices.buildLibraryExport(recordings, courses, choice.format)
        activeServices.triggerDownload(payload.filename, payload.content, payload.mimeType)
        const msg = `Exported ${payload.filename}`
        statusLine.textContent = msg
        announce(msg)
      } catch (error) {
        const msg = `Export failed: ${error.message}`
        statusLine.textContent = msg
        announce(msg)
      } finally {
        button.disabled = false
      }
    })
    return button
  })

  const exportCard = createElement('section', { className: 'settings-card' }, [
    createElement('h2', { className: 'settings-card-title', text: 'Export' }),
    createElement('div', { className: 'settings-export-row' }, exportButtons),
  ])

  // about card
  const aboutMark = createElement(
    'span',
    { className: 'settings-about-mark', 'aria-hidden': 'true' },
    [
      createElement('span', { className: 'settings-about-bar is-short' }),
      createElement('span', { className: 'settings-about-bar is-tall' }),
      createElement('span', { className: 'settings-about-bar is-mid' }),
    ]
  )
  const aboutCard = createElement('section', { className: 'settings-card' }, [
    createElement('h2', { className: 'settings-card-title', text: 'About' }),
    createElement('div', { className: 'settings-about-row' }, [
      aboutMark,
      createElement('div', { className: 'settings-about-copy' }, [
        createElement('p', { className: 'settings-about-name', text: 'Hark 0.1' }),
        createElement('p', {
          className: 'settings-about-desc',
          text: 'Built for INST 630 at the University of Maryland. Whisper, Transformers.js, and DistilBART under open licenses.',
        }),
      ]),
      createElement('a', {
        className: 'settings-about-link',
        href: 'https://github.com/kennethyeaher/hark',
        target: '_blank',
        rel: 'noopener noreferrer',
        text: 'View on GitHub',
      }),
    ]),
  ])

  const leftCol = createElement('div', { className: 'settings-col' }, [
    appearanceCard,
    transcriptionCard,
  ])
  const rightCol = createElement('div', { className: 'settings-col' }, [
    storageCard,
    privacyCard,
    exportCard,
    aboutCard,
  ])

  return createElement('section', { className: 'page page-settings' }, [
    createElement('h1', { className: 'page-title', text: 'Settings' }),
    statusLine,
    createElement('div', { className: 'settings-grid' }, [leftCol, rightCol]),
  ])
}
