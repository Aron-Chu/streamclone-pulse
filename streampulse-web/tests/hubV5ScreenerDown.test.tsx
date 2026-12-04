import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { normalizePublicHub, type HubLiveChannel } from '../src/lib/publicHub'
import { HubV5Busiest } from '../src/ui/components/hub/v5/HubV5Busiest'
import { HubV5Channels } from '../src/ui/components/hub/v5/HubV5Channels'
import { HubV5Rack } from '../src/ui/components/hub/v5/HubV5Rack'
import {
  channelChatWhy,
  channelVs,
  rankBusiest,
  screenerDown,
  screenerFailedCount,
  whereChatIs,
} from '../src/ui/components/hub/v5/hubV5Model'

afterEach(cleanup)

// The hub's 24h answer of 2026-10-30 07:19Z with every screener set to history_query_unavailable, trimmed to 8 channels.
const down = normalizePublicHub(JSON.parse(readFileSync(resolve(__dirname, 'fixtures/hub_screener_down_20261030.json'), 'utf8')))
const live = down.liveChannels
const row = (login: string) => live.find((c) => c.login === login)!

/** A row whose screener came back with this reason (the backend's unavailable shape). */
function withReason(c: HubLiveChannel, reason: string): HubLiveChannel {
  const s = c.screenerV1!
  return { ...c, screenerV1: { ...s, reason, chat: { ...s.chat!, reason }, emotes: { ...s.emotes!, reason } } }
}

/** A row whose 5-minute counts did load: a full window at this rate. */
function ready(c: HubLiveChannel, perMin: number): HubLiveChannel {
  const s = c.screenerV1!
  return { ...c, screenerV1: { ...s, state: 'ready', currentWindow: { ...s.currentWindow!, measuredMinutes: 5, coveragePct: 100 }, chat: { ...s.chat!, state: 'ready', currentPerMin: perMin } } }
}

describe('a screener outage is not "no full 5-minute window" (HUB-3 fix, 10-30)', () => {
  it('is told apart from channels that lack a window', () => {
    expect(live.every((c) => c.screenerV1?.state === 'unavailable')).toBe(true)
    expect(screenerDown(live)).toBe(true)
    expect(screenerDown(live.map((c) => withReason(c, 'history_store_unavailable')))).toBe(true)
    // half the rows is enough; fewer is not
    expect(screenerDown(live.map((c, i) => (i < 4 ? c : withReason(c, 'rollup_unavailable'))))).toBe(true)
    expect(screenerDown(live.map((c, i) => (i < 3 ? c : withReason(c, 'rollup_unavailable'))))).toBe(false)
    expect(screenerDown([])).toBe(false)
  })

  it('keeps the five-minute rule: no row ranks, none is counted', () => {
    expect(rankBusiest(live).rows).toEqual([])
    const games = whereChatIs(live)
    expect(games.all).toEqual([])
    expect(games.down).toBe(true)
  })

  it('names the row’s own reason in the Chat/min and vs own avg dashes', () => {
    expect(channelChatWhy(row('xqc'))).toBe('chat counts unavailable right now')
    expect(channelVs(row('xqc'))).toEqual({ why: 'chat counts unavailable right now' })
    expect(channelChatWhy(withReason(row('xqc'), 'history_store_unavailable'))).toBe('chat counts unavailable right now')
    expect(channelChatWhy(withReason(row('xqc'), 'missing_stream_identity'))).toBe('stream not matched yet')
    expect(channelVs(withReason(row('xqc'), 'stream_identity_unavailable'))).toEqual({ why: 'stream not matched yet' })
    // stats-only and viewer-only rows have no chat count at all
    expect(channelChatWhy(row('hazlanz'))).toBe('viewers only')
    expect(channelVs(row('hazlanz'))).toEqual({ why: 'viewers only' })
  })

  it('keeps "no full 5 minutes yet" for a synced row whose window is short', () => {
    const s = row('xqc').screenerV1!
    const short = { ...row('xqc'), screenerV1: { ...s, state: 'partial', reason: 'current_window_partial', chat: { ...s.chat!, state: 'partial', reason: 'current_window_partial' } } }
    expect(channelChatWhy(short)).toBe('no full 5 minutes yet')
  })

  it('says chat counts are unavailable in Busiest now and Where chat is', () => {
    render(<MemoryRouter>
      <HubV5Busiest live={live} nowMs={Date.parse(down.generatedAt)} />
      <HubV5Rack games={whereChatIs(live)} game={null} onGame={() => {}} art={new Map()} avatars={new Map()} />
    </MemoryRouter>)
    expect(screen.getAllByText('Chat counts are unavailable right now.')).toHaveLength(2)
    expect(screen.queryByText(/full 5-minute window/)).toBeNull()
  })

  it('keeps the outage line when no count loaded at all, on a fresh answer', () => {
    render(<MemoryRouter><HubV5Busiest live={live} nowMs={Date.parse(down.generatedAt)} countsDown /></MemoryRouter>)
    expect(screen.getByText('Chat counts are unavailable right now. Picking up now and Where chat is come back with them.')).toBeTruthy()
  })

  // Live audit, 4 Dec: at least half the rows lost their counts, so the page folded for an outage, but the rest still
  // ranked. The line said "unavailable" under 741/391/375 chat/min tiles, and that Where chat is would come back while it
  // showed its shares.
  it('over tiles, says how many channels lost their counts, never that the counts are unavailable', () => {
    const partial = live.map((c, i) => (i < 3 ? ready(c, 300 - i * 50) : c))
    expect(screenerDown(partial)).toBe(true)
    expect(screenerFailedCount(partial)).toBe(5)
    expect(whereChatIs(partial).counted).toBe(3)
    const { container } = render(<MemoryRouter>
      <HubV5Busiest live={partial} nowMs={Date.parse(down.generatedAt)} countsDown />
    </MemoryRouter>)
    expect(container.querySelectorAll('.hv5-bzc-it')).toHaveLength(3)
    expect(container.querySelector('[data-counts-down]')!.textContent).toBe(
      '5-minute chat counts didn’t load for 5 of 8 channels, so these and Where chat is count only the rest. Picking up now comes back with them.')
    expect(container.textContent).not.toContain('unavailable right now')
  })

  it('puts the reason on each Chat/min and vs own avg dash in Channels', () => {
    const { container } = render(<MemoryRouter>
      <HubV5Channels live={live} poolSize={1000} game={null} onClearGame={() => {}} />
    </MemoryRouter>)
    const cells = (login: string) => [...container.querySelectorAll(`tr[data-login="${login}"] td.r:not(.c-emotes):not(.c-trend)`)].slice(1).map((td) => td.textContent)
    expect(cells('xqc')).toEqual(['—chat counts unavailable right now', '—chat counts unavailable right now'])
    expect(cells('hazlanz')).toEqual(['—viewers only', '—viewers only'])
    // C1: Emotes/min shares Chat/min's 5-minute window, so it carries the same reason; Activity change comes from the
    // minutes the reply has, not the screener, so it still shows.
    const added = (login: string) => [...container.querySelectorAll(`tr[data-login="${login}"] :is(td.c-emotes, td.c-trend)`)].map((td) => td.textContent)
    expect(added('xqc')).toEqual(['—chat counts unavailable right now', '▲ 171%activity up 171%'])
    expect(added('hazlanz')).toEqual(['—viewers only', '—viewers only'])
    expect(container.textContent).not.toContain('no full 5 minutes yet')
  })
})
