/**
 * The live wire's model (VITE_PUBLIC_HUB_WIRE): one list of the day's moments and the channels picking up, newest
 * first, on one ruler from 0 to 8× each channel's own usual; what lands as an arrival and how.
 */
import { describe, expect, it } from 'vitest'
import type { FeedUpRow } from '../src/ui/components/hub/v5/hubV5FeedModel'
import type { TopRowData } from '../src/ui/components/hub/v5/hubV5TopModel'
import {
  WIRE_ALL_PICKS,
  WIRE_RULE,
  wireArrivals,
  wireAria,
  wireAsOf,
  wireCount,
  wireCountAt,
  wireEmpty,
  wireFiltered,
  wireLead,
  wireLevel,
  WIRE_FILL_TO,
  wireNewCount,
  wireOlderAria,
  wireOlderRows,
  wirePicksLeft,
  wireRows,
  wireRuler,
  wireWhen,
  wireX,
  type WireRow,
} from '../src/ui/components/hub/v5/hubV5WireModel'

const MIN = 60_000
const NOW = new Date(2026, 11, 10, 15, 0).getTime()

export const mom = (id: string, login: string, x: number | null, at: number, over: Partial<TopRowData> = {}): TopRowData => ({
  id, login, name: login.toUpperCase(), streamId: `s-${login}`, offsetSeconds: 3600, avatar: null, kind: 'chat', x,
  plain: x == null ? 'early' : null, at, game: 'Just Chatting', art: null, emote: null, emotes: [], rate: 300, usual: 100,
  viewers: 1000, live: true, href: `/analytics/moments?m=${id}`, also: [], checked: null, ...over,
}) as TopRowData

export const pick = (login: string, x: number, add = 74): FeedUpRow => ({ login, name: login.toUpperCase(), cat: 'Fortnite', streamId: `s-${login}`, avatar: null, x, add })

const ids = (rows: readonly WireRow[]) => rows.map((r) => r.id)

describe('wireRows', () => {
  it('merges moments and picks newest first, from 1.5×, with no row for a moment that has no ×', () => {
    const rows = wireRows({
      shown: { rows: [
        mom('a', 'alpha', 4.2, NOW - 30 * MIN),
        mom('b', 'bravo', 2, NOW - 5 * MIN),
        mom('c', 'charlie', null, NOW - 2 * MIN),
        mom('d', 'delta', 1.2, NOW - 1 * MIN),
      ] },
      up: [pick('papa', 3.1), pick('quebec', 1.4)],
      upAsOf: NOW - MIN,
    })
    expect(ids(rows)).toEqual(['p|papa|s-papa', 'm|b', 'm|a'])
    expect(rows[0]).toMatchObject({ type: 'pick', at: NOW - MIN, kind: 'chat', add: 74, game: 'Fortnite', href: expect.stringContaining('papa') })
  })

  it('lists no picks before Picking up has an answer, and one moment once', () => {
    const rows = wireRows({ shown: { rows: [mom('a', 'alpha', 3, NOW), mom('a', 'alpha', 3, NOW)] }, up: [pick('papa', 5)], upAsOf: null })
    expect(ids(rows)).toEqual(['m|a'])
  })

  it('breaks a tie in time by the stronger ×, so two polls of the same data list the same order', () => {
    const rows = wireRows({ shown: { rows: [mom('a', 'alpha', 2, NOW), mom('b', 'bravo', 5, NOW)] }, up: [], upAsOf: null })
    expect(ids(rows)).toEqual(['m|b', 'm|a'])
  })

  it('carries an emote moment’s emote and fills a missing picture from the live channels', () => {
    const [row] = wireRows({
      shown: { rows: [mom('a', 'alpha', 3, NOW, { kind: 'emotes', emote: { name: 'KEKW', imageUrl: 'https://cdn.7tv.app/emote/x/1x.webp', count: 40 } })] },
      up: [], upAsOf: null, avatars: new Map([['alpha', 'https://example.test/a.png']]),
    })
    expect(row).toMatchObject({ kind: 'emotes', emote: { name: 'KEKW' }, avatar: 'https://example.test/a.png' })
  })
})

describe('arrivals', () => {
  const rows = wireRows({
    shown: { rows: [
      mom('new3', 'n3', 3.4, NOW - MIN),
      mom('new6', 'n6', 6.4, NOW - 2 * MIN),
      mom('new2', 'n2', 2.9, NOW - MIN),
      mom('old5', 'o5', 5, NOW - 40 * MIN),
      mom('kept', 'k', 4, NOW - 3 * MIN),
    ] },
    up: [pick('p7', 7)],
    upAsOf: NOW,
  })

  it('has none on the first poll', () => {
    expect(wireArrivals(null, rows, NOW)).toEqual([])
  })

  it('are the rows the last poll did not list, from 3× and the last 15 minutes', () => {
    const got = wireArrivals(new Set(['m|kept']), rows, NOW)
    expect(got.map((a) => [a.row.id, a.level])).toEqual([['p|p7|s-p7', 'open'], ['m|new3', 'open'], ['m|new6', 'big']])
  })

  it('lands a big moment first, else the newest', () => {
    expect(wireLead(wireArrivals(new Set(['m|kept']), rows, NOW))!.row.id).toBe('m|new6')
    expect(wireLead(wireArrivals(new Set(['m|kept', 'm|new6']), rows, NOW))!.row.id).toBe('p|p7|s-p7')
    expect(wireLead([])).toBeNull()
  })

  it('makes only a moment big: a pick at 7× opens', () => {
    expect(wireLevel({ type: 'mom', x: 6 })).toBe('big')
    expect(wireLevel({ type: 'pick', x: 7 })).toBe('open')
    expect(wireLevel({ type: 'mom', x: 2.99 })).toBe('none')
  })

  it('counts what came in while paused', () => {
    expect(wireNewCount(rows.slice(2), rows)).toBe(2)
  })
})

describe('words and the ruler', () => {
  it('fills the ruler from 0 to 8×, held at its ends', () => {
    expect(wireRuler(4)).toBe(50)
    expect(wireRuler(12)).toBe(100)
    expect(wireRuler(-1)).toBe(0)
  })

  it('gives each row its own time: never “just now” for an older row', () => {
    expect(wireWhen(NOW - 20_000, NOW)).toBe('just now')
    expect(wireWhen(NOW - 5 * MIN, NOW)).toBe('5 min ago')
    expect(wireWhen(NOW - 90 * MIN, NOW)).not.toMatch(/just now|min ago/)
  })

  it('stamps the older of the two answers it merges', () => {
    expect(wireAsOf(NOW - 2 * MIN, NOW)).toBe(NOW - 2 * MIN)
    expect(wireAsOf(null, NOW)).toBe(NOW)
    expect(wireAsOf(NOW, null)).toBe(NOW)
  })

  it('says what the list shows of the filter’s rows', () => {
    expect(wireCount(0, 0, 'all')).toBe('Nothing yet')
    expect(wireCount(9, 6, 'all')).toBe('3 earlier today')
    expect(wireCount(9, 6, 'pick')).toBe('3 more picking up')
    expect(wireCount(4, 4, 'mom')).toBe('All 4 shown')
    expect(wireCount(9, 6, 'all', 14)).toBe('3 earlier today · 14 more picking up')
    expect(wireCount(5, 5, 'all', 2)).toBe('2 more picking up')
    // the moments with no × that fill the column beside the graph (call 27) are counted apart
    expect(wireCount(1, 1, 'all', 0, 2)).toBe('All 1 shown · 2 with no ×')
    expect(wireCount(9, 6, 'all', 0, 2)).toBe('3 earlier today · 2 with no ×')
    expect(wireCount(0, 0, 'mom', 0, 3)).toBe('3 with no ×')
    expect(wireCount(4, 4, 'mom', 0, 0)).toBe('All 4 shown')
    expect(wireEmpty('pick')).toBe('Nothing is picking up right now.')
  })

  it('counts up from 1× to the row’s ×, easing out', () => {
    expect(wireCountAt(6.4, 0)).toBe(1)
    expect(wireCountAt(6.4, 1)).toBeCloseTo(6.4)
    expect(wireCountAt(6.4, 0.5)).toBeGreaterThan(1 + 5.4 / 2)
    expect(wireX(6.4)).toBe('6.4×')
  })

  it('reads a row out in words, with its rule in the wire’s own thresholds', () => {
    const [row] = wireRows({ shown: null, up: [pick('papa', 3.1)], upAsOf: NOW - 2 * MIN })
    expect(wireAria(row!, NOW)).toBe('PAPA, Fortnite, picking up, 3.1 times its usual chat, 74 more messages a minute, 2 min ago. Shows it on the graph.')
    expect(WIRE_RULE).toContain('1.5×')
    expect(WIRE_RULE).toContain('3×')
    expect(wireFiltered([row!], 'mom')).toEqual([])
  })
})

describe('All and a busy hour of picks', () => {
  it('lists the strongest picks only, so the day’s moments stay in view; Picking up lists every one', () => {
    const shown = { rows: [mom('a', 'a', 4, NOW - 20 * MIN), mom('b', 'b', 2, NOW - 40 * MIN)] }
    const up = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((login, i) => pick(login, 1.6 + i * 0.5))
    const rows = wireRows({ shown, up, upAsOf: NOW })
    const all = wireFiltered(rows, 'all')
    expect(WIRE_ALL_PICKS).toBe(3)
    // still newest first: the three strongest picks (judged now), then the moments
    expect(ids(all)).toEqual(['p|p6|s-p6', 'p|p5|s-p5', 'p|p4|s-p4', 'm|a', 'm|b'])
    expect(wirePicksLeft(rows, 'all')).toBe(3)
    expect(wireFiltered(rows, 'pick')).toHaveLength(6)
    expect(wirePicksLeft(rows, 'pick')).toBe(0)
    // three picks or fewer: nothing left out
    const few = wireRows({ shown, up: up.slice(0, 3), upAsOf: NOW })
    expect(wireFiltered(few, 'all')).toHaveLength(5)
    expect(wirePicksLeft(few, 'all')).toBe(0)
  })
})

describe('the column beside the graph (call 27)', () => {
  const shown = { rows: [
    mom('a', 'alpha', 4.2, NOW - 30 * MIN),
    mom('c', 'charlie', null, NOW - 2 * MIN),
    mom('d', 'delta', null, NOW - 60 * MIN, { plain: 'busiest', rate: 1204 }),
    mom('e', 'echo', null, NOW - 10 * MIN, { rate: null }),
    mom('f', 'foxtrot', 1.2, NOW - 1 * MIN),
  ] }

  it('fills with the real moments that have no ×, newest first, each with its own time, reason and rate', () => {
    const older = wireOlderRows(shown, WIRE_FILL_TO)
    expect(older.map((r) => r.id)).toEqual(['o|c', 'o|e', 'o|d'])
    expect(older[0]).toMatchObject({ type: 'older', login: 'charlie', at: NOW - 2 * MIN, why: 'Early in the stream', rate: 300, kind: 'chat' })
    expect(older[2]).toMatchObject({ why: 'Busiest minute', rate: 1204, figure: 'Busiest minute, 1,204 chat a minute' })
    // no rate is left out, never made up
    expect(older[1]!.rate).toBeNull()
    // a row with a × (even under the wire's 1.5×) is never a fill row
    expect(older.some((r) => r.login === 'alpha' || r.login === 'foxtrot')).toBe(false)
  })

  it('takes only the room left, and nothing with none', () => {
    expect(wireOlderRows(shown, 1).map((r) => r.id)).toEqual(['o|c'])
    expect(wireOlderRows(shown, 0)).toEqual([])
    expect(wireOlderRows(shown, -2)).toEqual([])
    expect(wireOlderRows(null, 8)).toEqual([])
  })

  it('takes a missing picture from the live channels', () => {
    const older = wireOlderRows(shown, 8, new Map([['charlie', 'https://example.test/c.png']]))
    expect(older[0]!.avatar).toBe('https://example.test/c.png')
  })

  it('reads its row aloud without a ×', () => {
    const [row] = wireOlderRows(shown, 1)
    expect(wireOlderAria(row!, NOW)).toBe('CHARLIE, Just Chatting, Early in the stream, 300 chat a minute, 2 min ago. Shows it on the graph.')
  })
})
