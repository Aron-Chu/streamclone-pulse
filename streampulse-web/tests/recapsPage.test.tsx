import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// Synthetic entries in recapIndex's shape (scripts/recap-pilot.mjs), newest first.
const strip = (length: number, extra = {}) => ({ lengthSeconds: length, recordedSeconds: length, measuredFromSeconds: 0, measuredToSeconds: length, gapsKept: true, ...extra })
const moments = [{ offsetSeconds: 600, score: 70, chatCount: 300, emoteCount: 120 }, { offsetSeconds: 1200, score: 40 }, { offsetSeconds: 1800, score: 30 }]
const base = { description: 'Synthetic fixture.', startedAt: '2026-12-10T10:00:00Z', reviewedAt: '2026-12-12T10:00:00Z', archived: false, coverage: 'partial', measuredMinutes: 60, moments, related: null }
const list = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('../src/generated/recap-page-list.json', () => ({ default: list }))
import Recaps from '../src/routes/public/Recaps'

function fixture(entries: Record<string, unknown>[]) {
  list.splice(0, list.length, ...entries)
  return render(<MemoryRouter initialEntries={['/recaps']}><Recaps /></MemoryRouter>)
}
const watched = { ...base, path: '/analytics/fixturechan', heading: 'Fixturechan stats', kind: 'channel', login: 'fixturechan', name: 'Fixture Chan',
  messages: 9000, peakPerMinute: 400, strip: strip(3600, { bins: [100, 400, 200, 50, 10, 20, 30, 40, 50, 60, 70, 80] }), related: '/analytics/fixturechan/123',
  replay: { url: 'https://www.twitch.tv/videos/1?t=595s', vodSeconds: 595, checkedAt: '2026-12-12T10:00:00Z', shiftSeconds: -5, topEmotes: [{ code: 'KEKW', count: 90 }] } }
const plain = { ...base, path: '/analytics/otherchan', heading: 'Otherchan stats', kind: 'channel', login: 'otherchan', name: 'Other', startedAt: '2026-12-08T10:00:00Z',
  messages: 5000, peakPerMinute: 900, strip: strip(7200, { recordedSeconds: null }) }
const archive = { ...base, path: '/analytics/fixturechan/123', heading: 'Fixture Chan Twitch chat recap, Oct 1, 2026', kind: 'stream', login: 'fixturechan', name: 'fixturechan',
  startedAt: '2026-10-01T10:00:00Z', archived: true, messages: 7000, peakPerMinute: 250, strip: strip(5400, { gapsKept: false }), related: '/analytics/fixturechan' }

afterEach(() => cleanup())

describe('/recaps', () => {
  it('splits streamer profiles from broadcast recaps, each row a full page load of its own document', () => {
    fixture([watched, plain, archive])
    expect(screen.getAllByRole('heading', { level: 1 }).map(heading => heading.textContent)).toEqual(['Twitch chat recaps'])
    expect(screen.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent)).toEqual([
      'Reactions you can still watch', 'Streamer profiles', 'Archived broadcast recaps', 'Busiest measured minute in each reviewed broadcast', 'How recaps are made',
    ])
    const profiles = within(screen.getByRole('region', { name: 'Streamer profiles' }))
    expect(profiles.getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Fixture Chan', '/analytics/fixturechan'],
      ['Oct 1, 2026', '/analytics/fixturechan/123'],
      ['Other', '/analytics/otherchan'],
    ])
    const recaps = within(screen.getByRole('region', { name: 'Archived broadcast recaps' }))
    expect(recaps.getByRole('heading', { level: 3 }).textContent).toBe('October 2026')
    expect(recaps.getByRole('link', { name: 'Fixture Chan Twitch chat recap, Oct 1, 2026' }).getAttribute('href')).toBe('/analytics/fixturechan/123')
    expect(recaps.getByText('Archived · Reviewed Dec 12, 2026')).toBeTruthy()
    // An archived broadcast recap kept no gap positions, so it says how much was measured under its strip.
    expect(recaps.getByText('60 of 90 minutes measured.')).toBeTruthy()
    // Plain anchors, not router links: the reviewed summary ships only in the recap's own document.
    for (const link of [...profiles.getAllByRole('link'), ...recaps.getAllByRole('link')]) expect(link.hasAttribute('data-discover')).toBe(false)
  })

  it('names both groups at the top, each count linked to its own list', () => {
    const { container } = fixture([watched, plain, archive])
    const counts = [...container.querySelectorAll<HTMLAnchorElement>('.recaps-facts a')]
    expect(counts.map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      ['2 streamer profiles', '#recaps-profiles'], ['1 archived broadcast recap', '#recaps-broadcasts'],
    ])
    for (const link of counts) expect(document.getElementById(link.hash.slice(1))?.tagName).toBe('H2')
  })

  it('reads right with profiles alone, and says what a four-week profile covers', () => {
    const { container, unmount } = fixture([plain])
    expect(container.querySelectorAll('.recaps-facts a')).toHaveLength(1)
    expect(screen.queryByRole('region', { name: /broadcast recaps$/i })).toBeNull()
    expect(screen.getByText(/Each page covers one broadcast\./)).toBeTruthy()
    unmount()
    fixture([{ ...plain, usual: true }, archive])
    expect(screen.queryByText(/Each page covers one broadcast\./)).toBeNull()
    expect(screen.getByText(/A streamer profile can cover several broadcasts/)).toBeTruthy()
  })

  it('offers a replay only where its check still stands, at the shifted VOD time', () => {
    fixture([watched, plain, archive])
    const watch = within(screen.getByRole('region', { name: 'Reactions you can still watch' }))
    expect(watch.getAllByRole('listitem')).toHaveLength(1)
    const go = watch.getByRole('link', { name: 'Watch 0:09:55 on Twitch' })
    expect(go.getAttribute('href')).toBe('https://www.twitch.tv/videos/1?t=595s')
    expect(go.getAttribute('rel')).toBe('noopener noreferrer')
    expect(watch.getByText('Replay checked Dec 12, 2026 · time shifted −5 s to match the VOD')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Streamer profiles' })).getAllByText('No replay link')).toHaveLength(1)
  })

  it('leaves out the replay cards when no replay check stands', () => {
    fixture([plain, archive])
    expect(screen.queryByRole('region', { name: 'Reactions you can still watch' })).toBeNull()
  })

  it('keeps the reaction pins without inventing a continuous measured window', () => {
    const { container } = fixture([archive])
    const track = container.querySelector('.recap-strip__track')!
    expect(track.getAttribute('aria-label')).toContain('60 of 90 minutes measured.')
    expect(track.getAttribute('aria-label')).not.toContain('Measured 0:00:00 to')
    expect(track.querySelector('.recap-strip__measured')).toBeNull()
    expect(track.querySelectorAll('.recap-strip__tick')).toHaveLength(3)
  })

  it('uses the scale end when the recording length is unknown', () => {
    const { container } = fixture([{ ...plain, strip: strip(4000, { recordedSeconds: null, measuredToSeconds: 3600 }) }])
    const row = container.querySelector('.recaps-row')!
    expect(row.querySelector('.recap-strip__axis')!.lastChild!.textContent).toBe('1:06:40')
    expect(row.querySelector<HTMLElement>('.recap-strip__gap')!.style.width).toBe('10%')
  })

  it('gives the row, the axis and the label one end: the recorded end, not the last chat bucket', () => {
    const { container } = fixture([{ ...plain, strip: strip(14921, { recordedSeconds: 14751 }) }])
    const row = container.querySelector('.recaps-row')!
    expect(row.textContent).toContain('4h 6m broadcast')
    expect(row.querySelector('.recap-strip__axis')!.lastChild!.textContent).toBe('4:05:51')
    expect(row.querySelector('[role="img"]')!.getAttribute('aria-label')).toContain('of 4:05:51.')
  })

  it.each([ [3629, '1h 0m'], [3630, '1h 1m'], [3659, '1h 1m'], [31964, '8h 53m'], [27757, '7h 43m'] ] as const)(
    'rounds %i seconds while preserving the true clock', (seconds, expected) => {
      const { container } = fixture([{ ...plain, strip: strip(seconds, { measuredToSeconds: seconds - 30 }) }])
      expect(container.querySelector('.recaps-row')!.textContent).toContain(expected + ' broadcast')
      expect(container.querySelectorAll('.recaps-row .recap-strip__gap')).toHaveLength(1)
    },
  )

  it('keeps the strip key closed until asked for', () => {
    const { container } = fixture([watched, plain, archive])
    const key = container.querySelector('details.recaps-legend')!
    expect(key.hasAttribute('open')).toBe(false)
    expect(key.querySelector('summary')!.textContent).toBe('How to read a strip')
  })

  it('ranks every reviewed broadcast by its busiest measured minute', () => {
    fixture([watched, plain, archive])
    const bars = within(screen.getByRole('region', { name: 'Busiest measured minute in each reviewed broadcast' })).getAllByRole('listitem')
    expect(bars.map(bar => bar.textContent)).toEqual([
      'Other · Dec 8, 2026 · profile900 messages, partial window',
      'Fixture Chan · Dec 10, 2026 · profile400 messages, partial window',
      'Fixture Chan · Oct 1, 2026 · archived recap250 messages, partial window',
    ])
  })

  it('draws each strip to one end, with lengths to the nearest minute', () => {
    // A last chat minute that runs past the recorded end (as on caseoh_), and a profile with no recorded length.
    const overrun = { ...plain, path: '/analytics/overrun', heading: 'Overrun stats', login: 'overrun', name: 'Overrun',
      strip: strip(14921, { recordedSeconds: 14751, measuredFromSeconds: 101 }) }
    const unrecorded = { ...plain, strip: strip(7200, { recordedSeconds: null, measuredToSeconds: 6000 }) }
    const { container } = fixture([overrun, unrecorded, archive])
    const overrunStrip = container.querySelector('[aria-label^="Measured 0:01:41 to 4:05:51 of 4:05:51."]')!.closest('.recap-strip')!
    expect(overrunStrip.querySelector('.recap-strip__axis')!.textContent).toBe('0:00:004:05:51')
    // Only the opening gap: the measured stretch stops at the recorded end.
    expect(overrunStrip.querySelectorAll('.recap-strip__gap')).toHaveLength(1)
    expect(screen.getByText('4h 6m broadcast · 60 min measured')).toBeTruthy()
    const unrecordedStrip = container.querySelector('[aria-label^="Measured 0:00:00 to 1:40:00 of 2:00:00."]')!
    const tail = unrecordedStrip.querySelectorAll<HTMLElement>('.recap-strip__gap')
    expect(tail).toHaveLength(1)
    expect(parseFloat(tail[0].style.left)).toBeCloseTo(83.33, 1)
    // Where gap positions were not kept, the track stays neutral and says how many minutes were measured,
    // rather than drawing one unbroken window.
    const neutral = container.querySelector('[aria-label^="Broadcast length 1:30:00. 60 of 90 minutes measured."]')!
    expect(neutral.classList.contains('recap-strip__track')).toBe(true)
    expect(neutral.querySelectorAll('.recap-strip__measured, .recap-strip__gap')).toHaveLength(0)
    expect(neutral.parentElement!.querySelector('.recap-strip__note')!.textContent).toBe('60 of 90 minutes measured.')
  })

  it('says so when nothing is reviewed yet', () => {
    fixture([])
    expect(screen.getByText('No reviewed recaps yet.')).toBeTruthy()
  })
})
