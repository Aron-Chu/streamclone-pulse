import { describe, expect, it, vi } from 'vitest'
import { OPENING_STREAM_EDGE, recapMomentAnalyticalOffset, streamEdgesFor } from '@streampulse/pulse-core'
import type { PulseStreamRecap } from '../apiTypes.ts'
import {
  getStripPinHover,
  orderStripMomentsByChat,
  SESSION_PIN_COUNT,
  sessionStreamEdges,
  sessionStripMoments,
  setStripPinHover,
  stripHasReactionCoverage,
  stripMomentEmotes,
  subscribeStripPinHover,
} from './sessionStripMoments.ts'
import { buildSelectedMomentDisplay } from './selectedMomentDisplay.ts'
import {
  STRIP_HEATMAP,
  STRIP_RECAP,
  STRIP_ROLLUPS,
  STRIP_STARTED_AT,
  STRIP_TOP_EMOTES,
} from '../components/analytics/__fixtures__/sessionStripFixture.ts'

const list = () =>
  sessionStripMoments({
    recap: STRIP_RECAP,
    hasReactionCoverage: stripHasReactionCoverage(STRIP_RECAP),
    heatmapPoints: STRIP_HEATMAP,
    streamStartedAt: STRIP_STARTED_AT,
    topEmotesCatalog: STRIP_TOP_EMOTES,
  })

describe('sessionStripMoments', () => {
  it('reports reaction coverage from moment counts or total messages', () => {
    expect(stripHasReactionCoverage(STRIP_RECAP)).toBe(true)
    expect(stripHasReactionCoverage({ streamId: 's', topMoments: [{ offsetSeconds: 60, score: 10, chatCount: 0, emoteCount: 0 }] })).toBe(false)
    expect(stripHasReactionCoverage({ streamId: 's', totalMessages: 3 })).toBe(true)
  })

  it('ranks the strip list by score with the top moment first', () => {
    const moments = list()
    expect(moments.length).toBeGreaterThan(SESSION_PIN_COUNT)
    expect(recapMomentAnalyticalOffset(moments[0]!)).toBe(4_518)
    const scores = moments.map((moment) => moment.score)
    expect(scores.slice(0, 5)).toEqual([...scores.slice(0, 5)].sort((a, b) => b - a))
  })

  it('is a pure function of its inputs (pins and strip share one list)', () => {
    expect(list().map(recapMomentAnalyticalOffset)).toEqual(list().map(recapMomentAnalyticalOffset))
  })

  it('takes a moment\'s emotes from its measured minute, else from the recap snapshot', () => {
    const aligned = { offsetSeconds: 4_500, score: 90, reasons: ['emote_spike'], chatCount: 10, emoteCount: 10, topEmotes: [{ code: 'KEKW', count: 9 }] }
    const exact = stripMomentEmotes({ moment: aligned, rollups: STRIP_ROLLUPS, streamStartedAt: STRIP_STARTED_AT, topEmotesCatalog: STRIP_TOP_EMOTES })
    expect(exact.exact).toBe(true)
    expect(exact.emotes[0]?.name).toBe('OMEGALUL')
    const snapshot = stripMomentEmotes({ moment: aligned, rollups: [], streamStartedAt: STRIP_STARTED_AT, topEmotesCatalog: STRIP_TOP_EMOTES })
    expect(snapshot.exact).toBe(false)
    expect(snapshot.emotes[0]?.name).toBe('KEKW')
  })

  describe('an emote the minute left out (HasanAbi, 31 Dec: /minutes names only the stream\'s 15 most used)', () => {
    const minute = { minuteTs: new Date(Date.parse(STRIP_STARTED_AT) + 600_000).toISOString(), chatCount: 697, totalEmoteCount: 320, emotes: { LULE: 60, KEKW: 31 } }
    const spike = { offsetSeconds: 600, score: 99, reasons: ['emote_spike'], chatCount: 697, emoteCount: 320, topEmotes: [{ code: 'hasSpin', count: 210 }, { code: 'LULE', count: 60 }] }
    const names = (moment = spike, rollup = minute) => stripMomentEmotes({ moment, rollups: [rollup], streamStartedAt: STRIP_STARTED_AT }).emotes.map(({ name, count }) => [name, count])

    it('leads the row when the minute counted it without a name', () => {
      expect(names()).toEqual([['hasSpin', 210], ['LULE', 60], ['KEKW', 31]])
    })

    it('stays out when the unnamed uses have no room for it', () => {
      expect(names({ ...spike, topEmotes: [{ code: 'hasSpin', count: 300 }] })).toEqual([['LULE', 60], ['KEKW', 31]])
    })

    it('stays out when the snapshot counted the minute at another time', () => {
      expect(names({ ...spike, emoteCount: 300 })).toEqual([['LULE', 60], ['KEKW', 31]])
    })

    it('shows the same emotes on the picked-moment card', () => {
      const card = buildSelectedMomentDisplay({ rollup: minute, rollups: [minute], startedAt: STRIP_STARTED_AT, vodLinkState: { status: 'linked', vodId: '1', label: '', detail: '' }, recapMoment: spike })
      expect(card.momentEmotes.map(({ name, count }) => [name, count])).toEqual(names())
    })

    it('keeps the minute\'s own names beside it when the minute named under a quarter of its uses', () => {
      expect(names({ ...spike, emoteCount: 434 }, { ...minute, totalEmoteCount: 434 })).toEqual([['hasSpin', 210], ['LULE', 60], ['KEKW', 31]])
    })
  })

  it('uses the recap’s names when the measured minute names under a quarter of its emote uses', () => {
    const aligned = { offsetSeconds: 4_500, score: 90, reasons: ['emote_spike'], chatCount: 10, emoteCount: 10, topEmotes: [{ code: 'KEKW', count: 9 }] }
    const exactRollup = STRIP_ROLLUPS.find((row) => stripMomentEmotes({ moment: aligned, rollups: [row], streamStartedAt: STRIP_STARTED_AT }).exact)!
    const named = Object.values(exactRollup.emotes ?? {}).reduce((sum, n) => sum + n, 0)
    const thin = { ...exactRollup, totalEmoteCount: named * 5 }
    const out = stripMomentEmotes({ moment: aligned, rollups: [thin], streamStartedAt: STRIP_STARTED_AT, topEmotesCatalog: STRIP_TOP_EMOTES })
    expect(out).toMatchObject({ exact: true, fromRecap: true })
    expect(out.emotes[0]?.name).toBe('KEKW')
    // no recap names to stand in: the minute's own names stay
    const bare = stripMomentEmotes({ moment: { ...aligned, topEmotes: [] }, rollups: [thin], streamStartedAt: STRIP_STARTED_AT, topEmotesCatalog: STRIP_TOP_EMOTES })
    expect(bare).toMatchObject({ exact: true, fromRecap: false })
    expect(bare.emotes[0]?.name).toBe('OMEGALUL')
  })

  it('notifies pin hover listeners once per change', () => {
    const listener = vi.fn()
    const off = subscribeStripPinHover(listener)
    setStripPinHover(4_518)
    setStripPinHover(4_518)
    expect(getStripPinHover()).toBe(4_518)
    setStripPinHover(null)
    expect(listener).toHaveBeenCalledTimes(2)
    off()
  })
})

describe('stream edges on the strip', () => {
  // An hour-long stream: hello spam at 00:01, goodbye spam at 00:59, and a
  // smaller real moment at 00:30.
  const startedAt = '2026-06-11T12:00:00.000Z'
  const minute = (m: number, chatCount = 30) => ({
    minuteTs: new Date(Date.parse(startedAt) + m * 60_000).toISOString(),
    chatCount,
  })
  const rollups = Array.from({ length: 61 }, (_, m) => minute(m))
  const recap: PulseStreamRecap = {
    streamId: 's',
    topMoments: [
      { offsetSeconds: 60, score: 99, reasons: ['emote_spike'], chatCount: 300, emoteCount: 200 },
      { offsetSeconds: 3_540, score: 98, reasons: ['emote_spike'], chatCount: 300, emoteCount: 200 },
      { offsetSeconds: 1_800, score: 60, reasons: ['chat_spike'], chatCount: 120, emoteCount: 10 },
    ],
  }

  it('ends at the last minute with chat or emotes, and only once the stream ended', () => {
    const viewersOnly = { ...minute(75, 0), viewerAvg: 500 }
    expect(sessionStreamEdges({ rollups: [...rollups, viewersOnly], streamStartedAt: startedAt, streamEnded: true }))
      .toEqual(streamEdgesFor(3_600, true))
    expect(sessionStreamEdges({ rollups, streamStartedAt: startedAt, streamEnded: false })).toEqual(OPENING_STREAM_EDGE)
    expect(sessionStreamEdges({ rollups, streamEnded: true })).toEqual(OPENING_STREAM_EDGE)
  })

  it('ranks hello and goodbye spikes after the real moment', () => {
    const offsets = (streamEnded: boolean) =>
      sessionStripMoments({
        recap,
        hasReactionCoverage: true,
        streamStartedAt: startedAt,
        streamEdges: sessionStreamEdges({ rollups, streamStartedAt: startedAt, streamEnded }),
      }).map((moment) => moment.offsetSeconds)
    expect(offsets(true)).toEqual([1_800, 60, 3_540])
    // Live, only the opening edge applies.
    expect(offsets(false)).toEqual([3_540, 1_800, 60])
  })
})

describe("the session layout v2's chat order (top 3 by chat a minute)", () => {
  const m = (offsetSeconds: number, score: number, chatCount?: number, streamEdge?: 'opening' | 'closing') =>
    ({ offsetSeconds, score, chatCount, streamEdge }) as never
  it('ranks by measured chat a minute, puts uncounted moments after counted ones and stream edges last', () => {
    const ordered = orderStripMomentsByChat([m(10, 99, 300), m(20, 90), m(30, 80, 719), m(40, 70, 900, 'opening'), m(50, 60, 500)])
    expect(ordered.map((x: { offsetSeconds: number }) => x.offsetSeconds)).toEqual([30, 50, 10, 20, 40])
  })
  it('ranks a missing recap count by the same measured minute as its card', () => {
    const streamStartedAt = '2026-10-10T10:00:00Z'
    const rollups = [{ minuteTs: '2026-10-10T10:05:00Z', chatCount: 90 }]
    const ranked = orderStripMomentsByChat([m(180, 99, 30), m(300, 70)], { rollups, streamStartedAt })
    expect(ranked.map(moment => moment.offsetSeconds)).toEqual([300, 180])
  })
  it('keeps the strip order for ties', () => {
    const ordered = orderStripMomentsByChat([m(10, 99, 300), m(20, 90, 300), m(30, 80)])
    expect(ordered.map((x: { offsetSeconds: number }) => x.offsetSeconds)).toEqual([10, 20, 30])
  })
  it("leaves the shipped order alone unless asked, so pin N stays card N in both", () => {
    const args = { recap: STRIP_RECAP, hasReactionCoverage: stripHasReactionCoverage(STRIP_RECAP), heatmapPoints: STRIP_HEATMAP, streamStartedAt: STRIP_STARTED_AT, topEmotesCatalog: STRIP_TOP_EMOTES }
    const shipped = sessionStripMoments(args)
    expect(sessionStripMoments({ ...args, order: 'rank' })).toEqual(shipped)
    expect(sessionStripMoments({ ...args, order: 'chat' })).toEqual(orderStripMomentsByChat(shipped))
  })
})
