import { describe, expect, it } from 'vitest'
import type { AnalyticsMinuteRollup } from '../apiTypes.ts'
import {
  busiestChatMinute,
  emoteProviderField,
  emoteShareLabel,
  minuteTablePageFor,
  momentLinkHref,
  mostUsedEmote,
  newestMinuteMs,
  sessionHeadingDate,
  sessionHm,
  sessionLengthLabel,
  sessionTimeRange,
  streamListTitleTrims,
} from './sessionLayout.ts'
import { presetPressedAround, presetRange, presetRangeAround } from '../components/analytics/sessionSpChartModel.ts'

const SHARED_END = 'BIG DAY HUGE DRAMA NEW GAMES BIG NEWS !restedXP | @asmongold247'
const PHOENIX = 'America/Phoenix'

describe('streamListTitleTrims (session review, fact 5)', () => {
  it('drops the words every title starts with and the ending most titles share, as the board shows', () => {
    const titles = [
      `[DROPS ON] UNBANNED GAME AWARDS FOREVER WOW ${SHARED_END}`,
      `[DROPS ON] UNBANNED FOREVER WOW RAID DAY ${SHARED_END}`,
      `[DROPS ON] UNBANNED FOREVER WOW ${SHARED_END}`,
      `[DROPS ON] UNBANNED MYTHIC PROG ${SHARED_END}`,
      `[DROPS ON] UNBANNED REACTS THEN RAIDS ${SHARED_END}`,
    ]
    const trims = streamListTitleTrims(titles)
    expect(trims.map(t => t.shown)).toEqual(['GAME AWARDS FOREVER WOW', 'FOREVER WOW RAID DAY', 'FOREVER WOW', 'MYTHIC PROG', 'REACTS THEN RAIDS'])
    expect(trims[0]!.prefix).toBe('[DROPS ON] UNBANNED ')
    expect(trims[0]!.suffix).toBe(` ${SHARED_END}`)
    // the parts put back together are the full title (the row's name)
    trims.forEach((t, i) => expect(`${t.prefix}${t.shown}${t.suffix}`).toBe(titles[i]))
  })

  it('keeps a title with a lone ending whole, keeps two words at least, and leaves a missing title alone', () => {
    const trims = streamListTitleTrims(['Ranked grind day 3 !discord', 'Ranked grind day 4 !discord', 'Chill art stream', null])
    // no shared start (the third title differs); the "!discord" ending two of three share goes
    expect(trims[0]).toEqual({ prefix: '', shown: 'Ranked grind day 3', suffix: ' !discord' })
    expect(trims[1]!.shown).toBe('Ranked grind day 4')
    expect(trims[2]).toEqual({ prefix: '', shown: 'Chill art stream', suffix: '' })
    expect(trims[3]).toEqual({ prefix: '', shown: '', suffix: '' })
    expect(streamListTitleTrims(['One title only'])).toEqual([{ prefix: '', shown: 'One title only', suffix: '' }])
  })
})

describe('the header', () => {
  it('names the stream by its date and gives one time range', () => {
    expect(sessionHeadingDate('2026-12-09T18:42:00Z', PHOENIX)).toBe('Dec 9 stream')
    const endMs = Date.parse('2026-12-10T03:51:00Z')
    expect(sessionTimeRange({ startedAt: '2026-12-09T18:42:00Z', endMs, ended: true, timeZone: PHOENIX }))
      .toBe('Dec 9, 11:42 AM – 8:51 PM MST')
    expect(sessionTimeRange({ startedAt: '2026-12-10T06:42:00Z', endMs: Date.parse('2026-12-10T09:00:00Z'), ended: true, timeZone: PHOENIX }))
      .toBe('Dec 9, 11:42 PM – Dec 10, 2:00 AM MST')
    expect(sessionTimeRange({ startedAt: '2026-12-10T18:42:00Z', endMs: null, ended: false, timeZone: PHOENIX }))
      .toBe('Dec 10, from 11:42 AM MST')
    expect(sessionTimeRange({ startedAt: undefined, ended: true })).toBeNull()
  })

  it('reads the tiles’ second lines from measured minutes', () => {
    const start = '2026-12-09T18:42:00Z'
    const rollups = [
      { minuteTs: '2026-12-09T18:43:00Z', chatCount: 120 },
      { minuteTs: '2026-12-09T20:04:00Z', chatCount: 719 },
      { minuteTs: '2026-12-09T20:05:00Z', chatCount: 0, missing: true },
      { minuteTs: '2026-12-10T03:50:00Z', chatCount: 300 },
    ] as AnalyticsMinuteRollup[]
    expect(busiestChatMinute(rollups, start)).toEqual({ count: 719, offsetSeconds: 4920 })
    expect(sessionHm(4971)).toBe('1:22')
    expect(newestMinuteMs(rollups)).toBe(Date.parse('2026-12-10T03:50:00Z'))
    expect(sessionLengthLabel(9 * 3600_000 + 11 * 60_000)).toBe('9h 11m')
    expect(sessionLengthLabel(45 * 60_000)).toBe('45m')
    expect(mostUsedEmote([{ key: 'a', name: 'KEKW', count: 10 }, { key: 'b', name: 'LUL', count: 2800 }] as never)).toEqual({ name: 'LUL', count: 2800 })
    expect(mostUsedEmote([])).toBeNull()
  })
})

describe('the picked minute and the tables', () => {
  it('keeps two title words and preserves unrelated fragment parameters', () => {
    expect(streamListTitleTrims(['Ranked grind day 3', 'Ranked grind day 4']).map(t => t.shown)).toEqual(['day 3', 'day 4'])
    expect(momentLinkHref('https://streampulse.stream/analytics/x/1#view=list&t=5', 50))
      .toBe('https://streampulse.stream/analytics/x/1#view=list&t=50')
  })

  it('links the minute with #t= and keeps the rest of the address', () => {
    expect(momentLinkHref('https://streampulse.stream/analytics/zackrawrr/123?returnTo=%2Fanalytics#t=5', 4971.6))
      .toBe('https://streampulse.stream/analytics/zackrawrr/123?returnTo=%2Fanalytics#t=4971')
  })

  it('clears the owned timestamp, including legacy links, and keeps the return path and section', () => {
    const session = 'https://example.com/analytics/chan/123?returnTo=%2Fanalytics'
    expect(momentLinkHref(session + '&offset=90&t=80#t=50', null)).toBe(session)
    expect(momentLinkHref(session + '#section', null)).toBe(session + '#section')
    expect(momentLinkHref(session, 0)).toBe(session + '#t=0')
  })

  it('opens the minute table on the page that holds the pick (page 0 is the newest)', () => {
    const rows = Array.from({ length: 300 }, (_, i) => ({ minuteTs: `m${i}` }))
    expect(minuteTablePageFor(rows, 'm299')).toBe(0)
    expect(minuteTablePageFor(rows, 'm180')).toBe(0)
    expect(minuteTablePageFor(rows, 'm179')).toBe(1)
    expect(minuteTablePageFor(rows, 'm0')).toBe(2)
    expect(minuteTablePageFor(rows, 'nope')).toBeNull()
    expect(minuteTablePageFor(rows, null)).toBeNull()
  })

  it('gives each emote row its share and the map’s provider field', () => {
    expect(emoteShareLabel(120, 1000)).toBe('12%')
    expect(emoteShareLabel(3, 1000)).toBe('<1%')
    expect(emoteShareLabel(3, 0)).toBeNull()
    expect(['twitch', '7TV', 'seventv', 'BetterTTV', 'bttv', 'FrankerFaceZ', 'ffz', '', 'unknown'].map(emoteProviderField))
      .toEqual(['twitch', 'seventv', 'seventv', 'bttv', 'bttv', 'ffz', 'ffz', 'other', 'other'])
  })
})

describe('zoom presets around the pick (item 1)', () => {
  // 600 one-minute samples: a 1h preset spans 60
  const n = 600
  const step = 60_000
  it('centres the preset on the picked sample, clamped to the stream', () => {
    expect(presetRangeAround(n, step, 3600, 300)).toEqual({ startIndex: 270, endIndex: 330 })
    expect(presetRangeAround(n, step, 3600, 5)).toEqual({ startIndex: 0, endIndex: 60 })
    expect(presetRangeAround(n, step, 3600, 598)).toEqual({ startIndex: 539, endIndex: 599 })
  })
  it('without a pick, and for Full, it is the shipped end-anchored range', () => {
    expect(presetRangeAround(n, step, 3600, null)).toEqual(presetRange(n, step, 3600))
    expect(presetRangeAround(n, step, 0, 300)).toEqual({ startIndex: 0, endIndex: n - 1 })
  })
  it('shows the preset pressed where it put the view', () => {
    const preset = { label: '1h', seconds: 3600 }
    expect(presetPressedAround(preset, { startIndex: 270, endIndex: 330 }, n, step, 300)).toBe(true)
    expect(presetPressedAround(preset, { startIndex: 100, endIndex: 160 }, n, step, 300)).toBe(false)
    expect(presetPressedAround(preset, { startIndex: 0, endIndex: n - 1 }, n, step, 300)).toBe(false)
  })
})
