import { describe, expect, it } from 'vitest'
import { streamEdgesFor } from '@streampulse/pulse-core'
import type { AnalyticsMinuteRollup, PulseRecapMoment } from '../apiTypes.ts'
import type { VodLinkState } from './twitchVodUrl.ts'
import {
  barMomentLabel,
  bestMomentInSpan,
  buildSessionBarStrip,
  formatStripClock,
  momentPlayAt,
  momentsInBar,
  nearestGapLabel,
  nearestMomentToBar,
  resolveBarSpan,
  stripClockRange,
  stripRate,
} from './sessionBarStrip.ts'

// xqc 2026-10-14: stream went live 12:31:30 PM PDT; moment 0 at 0:50:54, VOD alignment -5 s
const STARTED = '2026-10-14T19:31:30.000Z'
const START_MS = Date.parse(STARTED)
const TZ = 'America/Los_Angeles'
const at = (off: number) => new Date(START_MS + off * 1000).toISOString()
const LINKED: VodLinkState = { status: 'linked', vodId: '2899924626', label: 'Jump to VOD', detail: '' }

function minute(off: number, extra: Partial<AnalyticsMinuteRollup> = {}): AnalyticsMinuteRollup {
  return {
    minuteTs: at(off),
    viewerAvg: 19455,
    viewerMax: 19600,
    chatCount: 299,
    totalEmoteCount: 250,
    seventvEmoteCount: 218,
    emotes: { 'seventv:01HUH:HUH': 56, 'seventv:01LOL:LOL': 44, 'seventv:01LO:LO': 29, 'twitch:25:Kappa': 2 },
    ...extra,
  }
}

const moment = (offsetSeconds: number, score: number, reasons = ['emote_spike']): PulseRecapMoment =>
  ({ offsetSeconds, score, reasons } as PulseRecapMoment)

describe('formatting', () => {
  it('uses the unpadded stream clock and the card rate rule', () => {
    expect(formatStripClock(3054)).toBe('0:50:54')
    expect(formatStripClock(5 * 3600 + 52 * 60 + 7)).toBe('5:52:07')
    expect(stripRate(56)).toBe('56')
    expect(stripRate(4.36)).toBe('4.4')
    expect(stripRate(0.04)).toBe('<0.1')
  })

  it('shares the day period across a clock range', () => {
    expect(stripClockRange(START_MS + 3054_000, START_MS + 3114_000, TZ)).toBe('1:22–1:23 PM')
  })
})

describe('resolveBarSpan', () => {
  it("takes the chart's bar when given, else the selected minute", () => {
    const rollup = minute(3054)
    expect(resolveBarSpan({ rollup, startedAt: STARTED })).toEqual({ startSec: 3054, endSec: 3114, levelMinutes: 1 })
    expect(resolveBarSpan({
      rollup, startedAt: STARTED,
      barSpan: { startMs: START_MS + 3000_000, endMs: START_MS + 3300_000, levelMinutes: 5 },
    })).toEqual({ startSec: 3000, endSec: 3300, levelMinutes: 5 })
  })
})

describe('moments in a bar', () => {
  const ranked = [moment(3054, 56), moment(9000, 50), moment(3120, 40), moment(3200, 30)]

  it("keeps the Moments list's rank for those whose minute overlaps the bar", () => {
    expect(momentsInBar(ranked, { startSec: 3000, endSec: 3300 }).map((m) => m.rank)).toEqual([1, 3, 4])
    expect(momentsInBar(ranked, { startSec: 3060, endSec: 3120 }).map((m) => m.rank)).toEqual([1])
  })

  it('locks the best-ranked one; without scores, the earliest', () => {
    expect(bestMomentInSpan(ranked, { startSec: 3115, endSec: 3300 })?.offsetSeconds).toBe(3120)
    const unscored = [
      { offsetSeconds: 3200, reasons: [] } as unknown as PulseRecapMoment,
      { offsetSeconds: 3120, reasons: [] } as unknown as PulseRecapMoment,
    ]
    expect(bestMomentInSpan(unscored, { startSec: 3100, endSec: 3300 })?.offsetSeconds).toBe(3120)
    expect(bestMomentInSpan(ranked, { startSec: 6000, endSec: 6060 })).toBeNull()
  })

  it('names the closest moment to a bar that holds none, keeping its rank (A1, 11-30)', () => {
    // a minute 574 s after #4 (3200): rounds to 10 min
    const near = nearestMomentToBar(ranked, { startSec: 3774, endSec: 3834 })!
    expect(near.rank).toBe(4)
    expect(near.side).toBe('before')
    expect(nearestGapLabel(near.gapSec, near.side)).toBe('10 min before')
    const after = nearestMomentToBar(ranked, { startSec: 2400, endSec: 2700 })!
    expect([after.rank, after.side, nearestGapLabel(after.gapSec, after.side)]).toEqual([1, 'after', '7 min after'])
    expect(nearestMomentToBar(ranked, { startSec: 3000, endSec: 3300 })).toBeNull()
    expect(nearestMomentToBar([], { startSec: 0, endSec: 60 })).toBeNull()
  })

  it('breaks a tie toward the earlier moment and writes hours', () => {
    const tie = [moment(4000, 50), moment(2000, 40)]
    expect(nearestMomentToBar(tie, { startSec: 3000, endSec: 3060 })?.moment.offsetSeconds).toBe(2000)
    expect(nearestGapLabel(6600, 'after')).toBe('1 h 50 min after')
    expect(nearestGapLabel(7200, 'before')).toBe('2 h before')
    expect(nearestGapLabel(10, 'before')).toBe('1 min before')
  })

  it("labels a moment with the backend's reason and score", () => {
    expect(barMomentLabel(moment(3054, 56))).toBe('Emote spike · score 56')
    expect(barMomentLabel({ ...moment(3054, 56, ['chat_spike']), reactionScore: 61.4 })).toBe('Chat spike · score 61')
  })
})

describe('buildSessionBarStrip', () => {
  const base = {
    startedAt: STARTED,
    timeZone: TZ,
    vodLinkState: LINKED,
    vodAlignSeconds: -5,
    vodDurationSeconds: 20000,
    games: [{ gameName: 'Grand Theft Auto V', categoryId: '32982', boxArtUrl: 'https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-144x192.jpg', offsetSeconds: 0, durationSeconds: 20000 }],
  }

  it("builds the mockup's 1-min strip for the bar that holds moment 1", () => {
    const rows = [minute(2994), minute(3054), minute(3114)]
    const m = buildSessionBarStrip({
      ...base,
      span: { startSec: 3054, endSec: 3114, levelMinutes: 1 },
      rollups: rows,
      moments: [{ rank: 1, moment: moment(3054, 56) }],
      lockedMomentOffsetSeconds: 3054,
    })
    expect(m.title).toBe('0:50:54')
    expect(m.clockLabel).toBe('1:22–1:23 PM')
    expect(m.zone).toBe('PDT')
    expect(m.figures.map((f) => [f.label, f.value, f.third])).toEqual([
      ['viewers', 19455, null],
      ['chat/min', 299, null],
      ['emotes/min', 250, null],
    ])
    expect(m.topEmotes.slice(0, 3).map((e) => [e.code, e.perMin])).toEqual([['HUH', 56], ['LOL', 44], ['LO', 29]])
    expect(m.topEmotesExact).toBe(true)
    expect(m.providers).toEqual({ sevenTv: 218, other: 32 })
    // a stream with no 7TV count anywhere hides the split ("7TV 0" would read as a fact)
    const no7tv = rows.map((row) => ({ ...row, seventvEmoteCount: 0 }))
    expect(buildSessionBarStrip({ ...base, span: { startSec: 3054, endSec: 3114, levelMinutes: 1 }, rollups: no7tv, moments: [] }).providers).toBeNull()
    expect(m.category).toEqual({ name: 'Grand Theft Auto V', artUrl: 'https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-144x192.jpg' })
    expect(m.moments.map((x) => [x.rank, x.offsetLabel, x.label, x.locked])).toEqual([[1, '0:50:00', 'Emote spike · score 56', true]])
    expect(m.moments[0]!.topEmote).toMatchObject({ code: 'HUH', count: 56 })
    // 0:50:54 on the stream = 0:50:49 on the VOD, minus the 10 s lead-in
    expect(m.vod).toMatchObject({
      vodId: '2899924626',
      playAt: 3039,
      playVerb: 'Play VOD from',
      open: { href: 'https://www.twitch.tv/videos/2899924626?t=50m39s', label: 'Open on Twitch at 0:50:39' },
      leadCaption: { leadSeconds: 10, alignSeconds: -5 },
      message: null,
      subject: 'moment',
      subjectVodStart: 3049,
      frameVodOffset: 3079,
    })
    expect(JSON.stringify(m)).not.toMatch(/usual/)
  })

  it('tags a closing-edge moment the backend did not flag from the page stream edges (E1, round 2)', () => {
    const span = { startSec: 3054, endSec: 3114, levelMinutes: 1 }
    const one = { ...base, span, rollups: [minute(2994), minute(3054), minute(3114)], moments: [{ rank: 1, moment: moment(3054, 56) }] }
    // without the page's edges only the opening edge is known
    expect(buildSessionBarStrip(one).moments[0]!.edgeLabel).toBeNull()
    // the stream ended with data to 0:55:00: the last 10 minutes are the closing edge
    expect(buildSessionBarStrip({ ...one, streamEdges: streamEdgesFor(3300, true) }).moments[0]!.edgeLabel).toBe('Stream end')
    // a stream still live has no closing edge yet
    expect(buildSessionBarStrip({ ...one, streamEdges: streamEdgesFor(3300, false) }).moments[0]!.edgeLabel).toBeNull()
  })

  it('the session layout v2 drops the fake seconds from a minute-only moment (session review ★A)', () => {
    const span = { startSec: 3054, endSec: 3200, levelMinutes: 1 }
    const exact = { ...moment(3120, 40), precisionSeconds: 1, reactionOnsetOffsetSeconds: 3127 } as PulseRecapMoment
    const one = { ...base, span, rollups: [minute(2994), minute(3054), minute(3114)], moments: [{ rank: 1, moment: moment(3054, 56) }, { rank: 2, moment: exact }] }
    const clocks = (m: ReturnType<typeof buildSessionBarStrip>) => m.moments.map((x) => [x.offsetLabel, x.approximate])
    // shipped: the minute's start with "about"
    expect(clocks(buildSessionBarStrip(one))).toEqual([['0:50:00', true], ['0:52:07', false]])
    // v2: h:mm, no "about"; a second-precise moment keeps its seconds
    expect(clocks(buildSessionBarStrip({ ...one, minuteTimes: true }))).toEqual([['0:50', false], ['0:52:07', false]])
    // the nearest moment to an empty bar reads the same
    const empty = { ...base, span: { startSec: 4000, endSec: 4060, levelMinutes: 1 }, rollups: [minute(4000)], moments: [] }
    expect(buildSessionBarStrip({ ...empty, nearestMoment: { rank: 1, moment: moment(3054, 56), gapSec: 946, side: 'before' as const }, minuteTimes: true }).nearest?.offsetLabel).toBe('0:50')
  })

  it('a bar without a moment plays from its own start, without lead-in', () => {
    const m = buildSessionBarStrip({ ...base, span: { startSec: 2994, endSec: 3054, levelMinutes: 1 }, rollups: [minute(2994)] })
    expect(m.lockedMoment).toBeNull()
    expect(m.vod).toMatchObject({ playAt: 2989, playVerb: 'Play from', leadCaption: null, subject: 'minute', open: { label: 'Open on Twitch at 0:49:49' } })
  })

  it('a wider bar: range title, viewer peak, summed emotes are minimums, partial coverage', () => {
    const rows = [
      minute(3000, { viewerAvg: 19000, viewerMax: 19100, emotes: { 'seventv:01HUH:HUH': 10 } }),
      minute(3060, { viewerAvg: 19500, viewerMax: 19800, emotes: { 'seventv:01HUH:HUH': 30, 'seventv:01LOL:LOL': 5 } }),
      minute(3120, { missing: true }),
    ]
    const m = buildSessionBarStrip({ ...base, span: { startSec: 3000, endSec: 3300, levelMinutes: 5 }, rollups: rows })
    expect(m.title).toBe('0:50:00–0:55:00')
    expect(m.figures[0]).toMatchObject({ value: 19250, third: 'peak 19,800', tip: 'Peak 19,800 at 0:51:00' })
    expect(m.topEmotesExact).toBe(false)
    expect(m.topEmotes[0]).toMatchObject({ code: 'HUH', count: 40, perMin: 20 })
    expect(m.coverage).toEqual({ measured: 2, total: 5, partial: true, label: '2 of 5 min measured' })
    expect(m.vod.subject).toBe('bar')
  })

  it('the session layout v2 labels a range\'s figures as averages; one minute keeps the plain labels (exact-minute call)', () => {
    const rows = [minute(3000, { viewerAvg: 19000, chatCount: 100 }), minute(3060, { viewerAvg: 19500, chatCount: 300 })]
    const labels = (m: ReturnType<typeof buildSessionBarStrip>) => m.figures.map((fig) => fig.label)
    const range = { ...base, span: { startSec: 3000, endSec: 3120, levelMinutes: 2 }, rollups: rows }
    // shipped: the same words for one minute and a range
    expect(labels(buildSessionBarStrip(range))).toEqual(['viewers', 'chat/min', 'emotes/min'])
    // v2: the range says its figures are its minutes' means, and the values are those means
    const v2 = buildSessionBarStrip({ ...range, averageLabels: true })
    expect(labels(v2)).toEqual(['avg viewers', 'avg chat/min', 'avg emotes/min'])
    expect(v2.figures.map((fig) => fig.value).slice(0, 2)).toEqual([19250, 200])
    // v2, one minute: a single minute's own figures, so no "avg"
    const one = buildSessionBarStrip({ ...base, span: { startSec: 3000, endSec: 3060, levelMinutes: 1 }, rollups: rows, averageLabels: true })
    expect(labels(one)).toEqual(['viewers', 'chat/min', 'emotes/min'])
    expect(one.figures.map((fig) => fig.value).slice(0, 2)).toEqual([19000, 100])
  })

  it('says how much of the emote total the names cover when that is under 25%', () => {
    const m = buildSessionBarStrip({
      ...base, span: { startSec: 3054, endSec: 3114, levelMinutes: 1 },
      rollups: [minute(3054, { totalEmoteCount: 448, emotes: { 'seventv:01HUH:HUH': 4 } })],
    })
    expect(m.namedNote).toBe('Names for <1% of emote uses')
  })

  it('an empty top emotes list says none were named only when the bar counted no emote uses (pick 12S, 10-30)', () => {
    const one = { ...base, span: { startSec: 3054, endSec: 3114, levelMinutes: 1 } }
    expect(buildSessionBarStrip({ ...one, rollups: [minute(3054)] }).topEmotesNote).toBeNull()
    expect(buildSessionBarStrip({ ...one, rollups: [minute(3054, { emotes: {} })] }).topEmotesNote).toBe('names not in this update')
    expect(buildSessionBarStrip({ ...one, rollups: [minute(3054, { totalEmoteCount: 0, seventvEmoteCount: 0, emotes: {} })] }).topEmotesNote)
      .toBe('none named in this minute')
    const five = { ...base, span: { startSec: 3000, endSec: 3300, levelMinutes: 5 } }
    expect(buildSessionBarStrip({ ...five, rollups: [minute(3000, { emotes: undefined }), minute(3060, { emotes: {} })] }).topEmotesNote)
      .toBe('names not in this update')
    expect(buildSessionBarStrip({ ...five, rollups: [minute(3000, { totalEmoteCount: 0, emotes: undefined })] }).topEmotesNote)
      .toBe('none named in this bar')
  })

  it('reads a category switch in time order', () => {
    const m = buildSessionBarStrip({
      ...base,
      games: [
        { gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 2911 },
        { gameName: 'Minecraft', offsetSeconds: 2911, durationSeconds: 9000 },
      ],
      span: { startSec: 2700, endSec: 3000, levelMinutes: 5 },
      rollups: [minute(2700), minute(2760)],
    })
    expect(m.category?.name).toBe('Just Chatting')
    expect(m.categorySwitch).toBe('Just Chatting → Minecraft at 0:48:31')
  })

  it('names the game from the selected minute when no segments are passed', () => {
    const m = buildSessionBarStrip({
      ...base, games: undefined, gameName: 'Grand Theft Auto V',
      span: { startSec: 3054, endSec: 3114, levelMinutes: 1 }, rollups: [minute(3054)],
    })
    expect(m.category?.name).toBe('Grand Theft Auto V')
    expect(m.category?.artUrl).toMatch(/^https:\/\/static-cdn\.jtvnw\.net\/ttv-boxart\//)
  })

  it('no timed Play without verified alignment: prod\'s "Open full VOD"', () => {
    const m = buildSessionBarStrip({
      ...base, vodAlignSeconds: null,
      span: { startSec: 3054, endSec: 3114, levelMinutes: 1 }, rollups: [minute(3054)],
      moments: [{ rank: 1, moment: moment(3054, 56) }], lockedMomentOffsetSeconds: 3054,
    })
    expect(m.vod).toMatchObject({
      playAt: null, leadCaption: null, message: "We can't open Twitch at this exact minute yet.",
      open: { href: 'https://www.twitch.tv/videos/2899924626', label: 'Open full VOD' },
    })
    expect(momentPlayAt(moment(3054, 56), null, null)).toBeNull()
  })

  it('no VOD: no Play, no link, the reason', () => {
    const live = buildSessionBarStrip({
      ...base, vodLinkState: { status: 'live', label: 'Live — no VOD yet', detail: '' },
      span: { startSec: 3054, endSec: 3114, levelMinutes: 1 }, rollups: [minute(3054)],
    })
    expect(live.vod).toMatchObject({ vodId: null, playAt: null, open: null, message: 'No VOD linked yet.' })
    const gone = buildSessionBarStrip({
      ...base, vodLinkState: { status: 'unavailable', label: 'VOD unavailable', detail: '' },
      span: { startSec: 3054, endSec: 3114, levelMinutes: 1 }, rollups: [minute(3054)],
    })
    expect(gone.vod.message).toBe('VOD unavailable.')
  })

  it("a minute past the VOD's end isn't in the VOD", () => {
    const m = buildSessionBarStrip({
      ...base, vodDurationSeconds: 3000,
      span: { startSec: 3054, endSec: 3114, levelMinutes: 1 }, rollups: [minute(3054)],
    })
    expect(m.vod).toMatchObject({ playAt: null, message: "This minute isn't in the VOD yet.", open: { label: 'Open full VOD' } })
  })

  it('a bar with no measured minute is a gap', () => {
    const m = buildSessionBarStrip({ ...base, span: { startSec: 60, endSec: 120, levelMinutes: 1 }, rollups: [minute(60, { missing: true })] })
    expect(m.gap).toBe(true)
    expect(m.figures.every((f) => f.value == null)).toBe(true)
  })
})
