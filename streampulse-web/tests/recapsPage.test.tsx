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
  it('splits creator profiles from broadcast recaps, each row a full page load of its own document', () => {
    fixture([watched, plain, archive])
    expect(screen.getAllByRole('heading', { level: 1 }).map(heading => heading.textContent)).toEqual(['Twitch chat recaps'])
    expect(screen.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent)).toEqual([
      'Reactions you can still watch', 'Creator profiles', 'Archived broadcast recaps', 'Busiest measured minute in each reviewed broadcast', 'How recaps are made',
    ])
    const profiles = within(screen.getByRole('region', { name: 'Creator profiles' }))
    expect(profiles.getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Fixture Chan', '/analytics/fixturechan'],
      ['Oct 1, 2026', '/analytics/fixturechan/123'],
      ['Other', '/analytics/otherchan'],
    ])
    const recaps = within(screen.getByRole('region', { name: 'Archived broadcast recaps' }))
    expect(recaps.getByRole('heading', { level: 3 }).textContent).toBe('October 2026')
    expect(recaps.getByRole('link', { name: 'Fixture Chan Twitch chat recap, Oct 1, 2026' }).getAttribute('href')).toBe('/analytics/fixturechan/123')
    expect(recaps.getByText('Archived · Reviewed Dec 12, 2026')).toBeTruthy()
    // An archived broadcast recap kept no gap positions, and says so under its strip.
    expect(recaps.getByText('Gap positions were not kept in this snapshot.')).toBeTruthy()
    // Plain anchors, not router links: the reviewed summary ships only in the recap's own document.
    for (const link of [...profiles.getAllByRole('link'), ...recaps.getAllByRole('link')]) expect(link.hasAttribute('data-discover')).toBe(false)
  })

  it('offers a replay only where its check still stands, at the shifted VOD time', () => {
    fixture([watched, plain, archive])
    const watch = within(screen.getByRole('region', { name: 'Reactions you can still watch' }))
    expect(watch.getAllByRole('listitem')).toHaveLength(1)
    const go = watch.getByRole('link', { name: 'Watch 0:09:55 on Twitch' })
    expect(go.getAttribute('href')).toBe('https://www.twitch.tv/videos/1?t=595s')
    expect(go.getAttribute('rel')).toBe('noopener noreferrer')
    expect(watch.getByText('Replay checked Dec 12, 2026 · time shifted −5 s to match the VOD')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Creator profiles' })).getAllByText('No replay link')).toHaveLength(1)
  })

  it('leaves out the replay cards when no replay check stands', () => {
    fixture([plain, archive])
    expect(screen.queryByRole('region', { name: 'Reactions you can still watch' })).toBeNull()
  })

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
      'fixturechan · Oct 1, 2026 · archived recap250 messages, partial window',
    ])
  })

  it('says so when nothing is reviewed yet', () => {
    fixture([])
    expect(screen.getByText('No reviewed recaps yet.')).toBeTruthy()
  })
})
