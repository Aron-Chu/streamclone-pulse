/** The dated ranking above the emote map: its answer line, table, side lists, and how it says it is old. */
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emoteSpread, HubV5EmoteRanking, HubV5EmoteRankingLead, type EmoteSnapshot } from '../src/ui/components/hub/v5/HubV5EmoteRanking'

const snapshot: EmoteSnapshot = {
  takenAt: '2026-12-25T05:00:00Z',
  windowDays: 7,
  channels: 800,
  emotes: [
    { code: 'LUL', provider: 'twitch', uses: 2000, channels: 640, previousRank: 2, meaning: { text: 'Laughing.', sourceUrl: 'https://example.com/lul' } },
    { code: 'mapleComfy', provider: 'twitch', uses: 1000, channels: 3, previousRank: null, topChannel: { name: 'MaplePixel', path: '/analytics/maplepixel', uses: 980 } },
    { code: 'KEKW', provider: 'seventv', uses: 900, channels: 400, previousRank: 1 },
    { code: 'Pog', provider: 'bttv', uses: 100, channels: 80, previousRank: 4 },
  ],
  moments: [{ code: 'KEKW', provider: 'seventv', name: 'JunoDrift', path: '/analytics/junodrift/1', at: '2026-12-24T21:00:00Z', offsetSeconds: 3725, uses: 400 }],
}
const show = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>)

afterEach(() => { cleanup(); vi.useRealTimers() })

describe('the emote ranking', () => {
  it('answers first, with the date and what was counted', () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-26T05:00:00Z') })
    const { container } = show(<HubV5EmoteRankingLead snapshot={snapshot} />)
    expect(container.textContent).toContain('LUL led in the last 7 days: 2,000 uses across 640 channels.')
    expect(container.textContent).toContain('Counted Dec 25, 2026, 05:00 UTC, from 800 channels we track')
    expect(container.textContent).not.toContain('Local draft')
  })

  it('says how old a copy is once it outlives its two days', () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-30T06:00:00Z') })
    const { container } = show(<HubV5EmoteRankingLead snapshot={{ ...snapshot, localOnly: true }} />)
    expect(container.textContent).toContain('05:00 UTC, 5 days ago, from')
    expect(container.textContent).toContain('Local draft, not published.')
  })

  it('ranks each emote with its uses, channels and move, and links a meaning to its source', () => {
    show(<HubV5EmoteRanking snapshot={snapshot} />)
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(4)
    expect(rows.map((row) => row.querySelector('.hv5-rk-change')!.textContent)).toEqual(['Up 1', 'New', 'Down 2', 'No change'])
    expect(within(rows[0]).getByRole('link', { name: 'Source for LUL' }).getAttribute('href')).toBe('https://example.com/lul')
    expect(screen.getByRole('link', { name: '1:02:05 into JunoDrift’s stream' }).getAttribute('href')).toBe('/analytics/junodrift/1')
  })

  it('keeps one chat’s own emote out of the ones used everywhere', () => {
    const { everywhere, oneChat } = emoteSpread(snapshot.emotes, snapshot.channels)
    expect(everywhere.map(({ emote, words }) => `${emote.code} ${words}`)).toEqual(['LUL in 80% of chats', 'KEKW in 50% of chats', 'Pog in 10% of chats'])
    expect(oneChat.map(({ emote, words }) => `${emote.code} ${words}`)).toEqual(['mapleComfy 98% of uses in '])
  })
})
