// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { renderNotes, renderRecordings, renderStarred } from '../src/pages/library-views.js'
import { renderTrash } from '../src/pages/trash.js'

const courses = [{ id: 'hcim605', code: 'HCIM 605', name: 'Qualitative Methods', color: 'indigo' }]
const recordings = [
  {
    id: 'r1',
    courseId: 'hcim605',
    title: 'Week 9 · Thematic analysis',
    recordedAt: new Date(2026, 9, 28),
    durationSeconds: 3600,
    status: 'summarized',
    isStarred: true,
  },
  {
    id: 'r2',
    courseId: 'hcim605',
    title: 'Week 8 · Coding interviews',
    recordedAt: new Date(2026, 9, 21),
    durationSeconds: 2400,
    status: 'transcribed',
    isStarred: false,
  },
]

describe('library collection views', () => {
  it('renders all recordings in grid and list views', () => {
    const gridPage = renderRecordings({}, { courses, recordings, view: 'grid' })
    expect(gridPage.querySelector('h1').textContent).toBe('Recordings')
    expect(gridPage.querySelectorAll('.recording-card')).toHaveLength(2)

    const listPage = renderRecordings({}, { courses, recordings, view: 'list' })
    expect(listPage.querySelector('table')).toBeTruthy()
  })

  it('renders only starred recordings and an empty state when none are starred', () => {
    const starredPage = renderStarred({}, { courses, recordings, view: 'grid' })
    expect(starredPage.querySelectorAll('.recording-card')).toHaveLength(1)
    expect(starredPage.textContent).toContain('Week 9')

    const emptyPage = renderStarred({}, { courses, recordings: [recordings[1]], view: 'grid' })
    expect(emptyPage.textContent).toContain('No starred recordings')
  })

  it('loads and renders personal notes linked to their recordings', async () => {
    const page = renderNotes(
      {},
      {
        courses,
        recordings,
        services: {
          listNotes: async () => [
            { recordingId: 'r1', body: 'Check intercoder reliability.', updatedAt: new Date() },
            { recordingId: 'r2', body: '   ', updatedAt: new Date() },
          ],
        },
      }
    )
    await vi.waitFor(() => expect(page.querySelectorAll('.note-summary-card')).toHaveLength(1))
    const card = page.querySelector('.note-summary-card')
    expect(card.getAttribute('href')).toBe('#/recording/r1')
    expect(card.textContent).toContain('Check intercoder reliability.')
  })

  it('lists trashed recordings, restores them, and confirms permanent deletion', async () => {
    const trashed = [{ ...recordings[1], deletedAt: new Date(2026, 10, 1) }]
    const restoreRecording = vi.fn(async () => {})
    const deleteRecordingForever = vi.fn(async () => {})
    const listRecordings = vi.fn(async () => [...trashed])

    const page = renderTrash(
      {},
      {
        courses,
        services: { listRecordings, restoreRecording, deleteRecordingForever },
      }
    )
    await vi.waitFor(() => expect(page.querySelectorAll('.trash-row')).toHaveLength(1))

    const restoreButton = [...page.querySelectorAll('button')].find(
      (btn) => btn.textContent === 'Restore'
    )
    restoreButton.click()
    await vi.waitFor(() => expect(restoreRecording).toHaveBeenCalledWith('r2'))

    const deleteButton = [...page.querySelectorAll('button')].find(
      (btn) => btn.textContent === 'Delete forever'
    )
    deleteButton.click()
    expect(deleteRecordingForever).not.toHaveBeenCalled()
    page.querySelector('.trash-confirm .button-danger').click()
    await vi.waitFor(() => expect(deleteRecordingForever).toHaveBeenCalledWith('r2'))
  })
})
