/**
 * The live wire's model (VITE_PUBLIC_HUB_WIRE; Live wire 1, 1 Jan 2027): the channels picking up, the latest spikes
 * from the hub's answer and the day's list, one row per burst, and how a new one lands.
 */
import { describe, expect, it } from 'vitest'
import type { FeedUpRow } from '../src/ui/components/hub/v5/hubV5FeedModel'
import type { TopRowData } from '../src/ui/components/hub/v5/hubV5TopModel'
import {
  WIRE_FILL_TO,
  WIRE_LOUD,
  WIRE_SPIKE_MIN,
  WIRE_SPIKES,
  wireAgainst,
  wireAsOf,
  wireBigAria,
  wireClock,
  wireCountAt,
  wireLead,
  wireLeadEmotes,
  wireLevel,
  wireLoud,
  wireNew,
  wirePickAria,
  wirePicks,
  wireSaid,
  wireSpikeAria,
  wireSpikes,
  wireUnseen,
  wireX,
} from '../src/ui/components/hub/v5/hubV5WireModel'

const MIN = 60_000
const NOW = new Date(2026, 11, 10, 15, 0).getTime()

const mom = (login: string, x: number | null, at: number, over: Partial<TopRowData> = {}): TopRowData => ({
  id: `${login}-${at}`, login, name: login.toUpperCase(), streamId: `s-${login}`, offsetSeconds: 3600, avatar: null, kind: 'chat', x,
  plain: x == null ? 'early' : null, at, game: 'Just Chatting', art: null, emote: null, emotes: [], rate: 300, usual: 100,
  viewers: 1000, live: true, href: `/analytics/moments?m=${login}`, also: [], checked: null, ...over,
}) as TopRowData
const pick = (login: string, x: number, over: Partial<FeedUpRow> = {}): FeedUpRow => ({
  login, name: login.toUpperCase(), cat: 'Fortnite', streamId: `s-${login}`, avatar: null, x, add: 74, now: 110, usual: 36, ...over,
})
const KEKW = { name: 'KEKW', imageUrl: 'https://cdn.7tv.app/emote/kekw/1x.webp', count: 80 }
const logins = (rows: ReadonlyArray<{ login: string }>) => rows.map((r) => r.login)

describe('wirePicks', () => {
  it('lists the channels from 1.5×, in the order they came, each linking to its stream', () => {
    const rows = wirePicks([pick('papa', 3.1), pick('quebec', 1.5), pick('romeo', 1.4)], NOW)
    expect(logins(rows)).toEqual(['papa', 'quebec'])
    expect(rows[0]).toMatchObject({ id: 'p|papa|s-papa', x: 3.1, now: 110, usual: 36, game: 'Fortnite', at: NOW, href: expect.stringContaining('/analytics/papa') })
  })

  it('has none before Picking up has an answer', () => {
    expect(wirePicks([pick('papa', 5)], null)).toEqual([])
  })
})

describe('wireSpikes', () => {
  it('lists newest first, with or without a ×, and says why there is none', () => {
    const rows = wireSpikes([], [mom('a', 4.2, NOW - 30 * MIN), mom('b', 2, NOW - 5 * MIN), mom('c', null, NOW - 2 * MIN)])
    expect(logins(rows)).toEqual(['c', 'b', 'a'])
    expect(rows[0]).toMatchObject({ x: null, why: 'Early in the stream', rate: 300 })
    expect(rows[1]).toMatchObject({ x: 2, why: null })
  })

  it('lists a burst once, keeping the newer answer’s row over the day’s', () => {
    const rows = wireSpikes([mom('a', 3, NOW - MIN, { rate: 900 })], [mom('a', 3, NOW - 2 * MIN, { rate: 700 }), mom('a', 5, NOW - 90 * MIN)])
    expect(rows.map((r) => r.rate)).toEqual([900, 300])
  })

  it('fills a short list with channels’ busiest minutes, never past 8', () => {
    const busiest = Array.from({ length: 12 }, (_, i) => mom(`z${i}`, null, NOW - (100 + i) * MIN, { plain: 'busiest' }))
    const rows = wireSpikes([], [mom('a', 3, NOW - MIN), mom('b', 3, NOW - 2 * MIN), ...busiest])
    expect(rows).toHaveLength(WIRE_FILL_TO)
    expect(rows.filter((r) => r.fill)).toHaveLength(WIRE_FILL_TO - 2)
    const many = Array.from({ length: 30 }, (_, i) => mom(`m${i}`, 2, NOW - i * 20 * MIN))
    const full = wireSpikes([], [...many, ...busiest])
    expect(full).toHaveLength(WIRE_SPIKES)
    expect(full.some((r) => r.fill)).toBe(false)
  })

  it('leaves out a handful of messages, and a row with no count at all', () => {
    const rows = wireSpikes([], [
      mom('few', 9, NOW, { rate: WIRE_SPIKE_MIN - 1 }),
      mom('just', 9, NOW - MIN, { rate: WIRE_SPIKE_MIN }),
      mom('none', 9, NOW, { rate: null }),
      mom('emote', 3, NOW - 2 * MIN, { rate: null, kind: 'emotes', emotes: [KEKW] }),
    ])
    expect(logins(rows)).toEqual(['just', 'emote'])
  })

  it('takes a missing picture from the live channels', () => {
    expect(wireSpikes([mom('a', 3, NOW)], [], new Map([['a', 'https://example.test/a.png']]))[0]!.avatar).toBe('https://example.test/a.png')
  })

  it('orders a tie the same way on two polls', () => {
    const rows = [mom('b', 2, NOW), mom('a', 5, NOW)]
    expect(wireSpikes(rows, [])).toEqual(wireSpikes([...rows].reverse(), []))
  })
})

describe('what is new', () => {
  const before = wireSpikes([], [mom('kept', 4, NOW - 30 * MIN)])
  const after = wireSpikes([
    mom('open', 3.4, NOW - MIN),
    mom('big', 6.4, NOW - 2 * MIN),
    mom('quiet', 2.9, NOW - 3 * MIN),
    mom('plain', null, NOW - 4 * MIN),
    mom('late', 9, NOW - 40 * MIN),
  ], [mom('kept', 4, NOW - 30 * MIN), mom('fill', null, NOW - MIN, { plain: 'busiest' })])

  it('is a spike the last list had none of, but lands only from the last 15 minutes', () => {
    expect(logins(wireUnseen(before, after))).toEqual(['open', 'big', 'quiet', 'plain', 'late'])
    expect(logins(wireNew(before, after, NOW))).toEqual(['open', 'big', 'quiet', 'plain'])
  })

  it('is not the same burst a minute on', () => {
    expect(wireNew(wireSpikes([mom('a', 3, NOW - 3 * MIN)], []), wireSpikes([mom('a', 4, NOW - 2 * MIN)], []), NOW)).toEqual([])
  })

  it('marks the graph from 3×, shows the line from 6×, and the big one leads', () => {
    expect([null, 2.99, 3, 5.99, 6].map((x) => wireLevel({ x }))).toEqual(['none', 'none', 'open', 'open', 'big'])
    const came = wireNew(before, after, NOW)
    expect(wireLead(came)!.login).toBe('big')
    expect(wireLead(came.filter((r) => r.login !== 'big'))!.login).toBe('open')
    expect(wireLead(came.filter((r) => r.login === 'quiet' || r.login === 'plain'))).toBeNull()
  })
})

describe('words', () => {
  const [chat] = wireSpikes([mom('a', 3.2, NOW - MIN, { rate: 1230 })], [])
  const [emotes] = wireSpikes([mom('b', 6.4, NOW - MIN, { kind: 'emotes', rate: 50, emotes: [KEKW] })], [])
  const [early] = wireSpikes([mom('c', null, NOW - MIN)], [])
  const [papa] = wirePicks([pick('papa', 3.1)], NOW)

  it('gives a spike its count: its top emote’s, or messages a minute', () => {
    expect(wireSaid(chat!)).toEqual({ n: '1,230', what: 'chat a minute' })
    expect(wireSaid(emotes!)).toEqual({ n: '80', what: 'KEKW' })
    expect(wireLoud(chat!)).toBe(true)
    expect(wireLoud({ rate: WIRE_LOUD - 1 })).toBe(false)
  })

  it('says × only as times the usual', () => {
    expect(wireX(6.4)).toBe('6.4×')
    expect(wireAgainst(papa!)).toBe('110 a minute, usually about 36')
  })

  it('reads each row out in words', () => {
    const at = wireClock(NOW - MIN)
    expect(wirePickAria(papa!)).toBe('PAPA, Fortnite, 3.1 times its usual chat, 110 a minute, usually about 36')
    expect(wireSpikeAria(chat!)).toBe(`A, Just Chatting, 1,230 chat a minute, 3.2 times its usual chat, at ${at}`)
    expect(wireSpikeAria(emotes!)).toBe(`B, Just Chatting, 80 KEKW, 6.4 times its usual emotes, at ${at}`)
    expect(wireSpikeAria(early!)).toBe(`C, Just Chatting, 300 chat a minute, early in the stream, at ${at}`)
    expect(wireBigAria(emotes!)).toBe(`Big moment: B, 6.4 times its usual emotes, at ${at}. Shows it on the graph.`)
  })

  it('takes the lead’s emotes from its own spike of the last half hour', () => {
    const spikes = wireSpikes([mom('papa', 3, NOW - 10 * MIN, { emotes: [KEKW] })], [])
    expect(wireLeadEmotes(papa!, spikes, NOW).map((e) => e.name)).toEqual(['KEKW'])
    expect(wireLeadEmotes(papa!, spikes, NOW + 40 * MIN)).toEqual([])
    expect(wireLeadEmotes({ login: 'other' }, spikes, NOW)).toEqual([])
  })

  it('stamps the older of the two answers it lists', () => {
    expect(wireAsOf(NOW - 2 * MIN, NOW)).toBe(NOW - 2 * MIN)
    expect(wireAsOf(null, NOW)).toBe(NOW)
    expect(wireAsOf(NOW, null)).toBe(NOW)
  })

  it('counts up from 1× to the row’s ×, easing out', () => {
    expect(wireCountAt(6.4, 0)).toBe(1)
    expect(wireCountAt(6.4, 1)).toBeCloseTo(6.4)
    expect(wireCountAt(6.4, 0.5)).toBeGreaterThan(1 + 5.4 / 2)
  })
})
