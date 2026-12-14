/**
 * Trending on the Emotes page: the emote map's own aggregates, split into what is rising and what is
 * cooling this hour (hubV5EmoteTrendModel), and the panel that lists them beside the map.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HubActivityPoint, HubBucketEmote } from '../src/lib/publicHub'
import {
  HubV5EmoteTrending, TREND_FOOT, TREND_NO_COOLING, TREND_NO_COUNTS, TREND_NO_HOUR, TREND_NO_RISING, TREND_UNAVAILABLE,
  trendCaption, trendNoCoolingAsOf, trendNoRisingAsOf,
} from '../src/ui/components/hub/v5/HubV5EmoteTrending'
import { PACE_HEAT_MIN_USES, emoteMapData } from '../src/ui/components/hub/v5/hubV5EmoteMapModel'
import {
  TREND_COOLING, TREND_LEFT_KEEP, TREND_MIN_SPREAD, TREND_MIN_USES, TREND_NEW_LABEL, TREND_RISING, TREND_SPARK_POINTS, emoteInitials, emotePaceUses, emoteSpark, emoteTrendFresh, emoteTrends,
  trendFigure, trendRowFigure, trendRowWords, trendUses,
} from '../src/ui/components/hub/v5/hubV5EmoteTrendModel'
import { hubSavedClock } from '../src/ui/components/hub/v5/hubV5Model'

const SLOT = 6 * 60_000
const T0 = Date.UTC(2026, 11, 10, 0, 0)
const PIC = 'https://cdn.7tv.app/emote/01HXYZ/1x.webp'

/** `hourN`: in only the hour's last `hourN` intervals (a burst), none before them in the hour. */
type Plan = { name: string; provider?: string; img?: string; before: number; hour: number; hourN?: number }

/** `buckets` closed 6-minute intervals, the last 10 of them the last hour: each emote's count per interval before and in it. */
function points(plans: readonly Plan[], buckets = 40): HubActivityPoint[] {
  return Array.from({ length: buckets }, (_, i) => {
    const inHour = i >= buckets - 10
    const topEmotes: HubBucketEmote[] = plans
      .map((p) => ({ name: p.name, provider: p.provider ?? '7tv', imageUrl: p.img ?? PIC, count: !inHour ? p.before : i >= buckets - (p.hourN ?? 10) ? p.hour : 0 }))
      .filter((e) => e.count > 0)
    return { t: T0 + i * SLOT, chat: 100, seventv: 10, viewers: 1000, bucketComplete: true, topEmotes }
  })
}
const data = (plans: readonly Plan[], buckets?: number) => emoteMapData(points(plans, buckets), 6)
const names = (rows: readonly { a: { e: { name: string } } }[]) => rows.map((r) => r.a.e.name)
/** The end of the last closed interval of a 40-interval answer, and a clock a minute past it: the answer is about now. */
const T1 = T0 + 40 * SLOT
const NOW = T1 + 60_000

afterEach(cleanup)

describe('emoteTrends', () => {
  it('splits the map’s emotes into rising and cooling, most extra uses first, with the map’s own chip', () => {
    const t = emoteTrends(data([
      { name: 'Up2x', before: 10, hour: 30 },
      { name: 'Up', before: 10, hour: 14 },
      { name: 'Flat', before: 10, hour: 10 },
      { name: 'Down', before: 20, hour: 14 },
      { name: 'DownHard', before: 20, hour: 5 },
    ]))
    expect(t.available).toBe(true)
    expect(names(t.rising)).toEqual(['Up2x', 'Up'])
    expect(names(t.cooling)).toEqual(['DownHard', 'Down'])
    expect(t.rising[0]!.change).toEqual({ dir: 'up', text: '↗ +100%', words: '100% above its 4 h pace' })
    expect(t.cooling[0]!.change.dir).toBe('dn')
    expect(t.cooling[0]!.change.text).toBe('↘ −69%')
    // the figure: the hour's uses (30 × 10) minus what its pace predicts (600 uses over 40 intervals, for 10)
    expect(t.rising.map((r) => r.extra)).toEqual([150, 30])
    expect(t.cooling.map((r) => r.extra)).toEqual([-112, -45])
    // a share of all uses over the window, as the map's list words it
    expect(t.rising[0]!.share).toMatch(/^\d+(\.\d+)?%$/)
  })

  it('ranks a big emote that picked up above a small one that doubled', () => {
    const t = emoteTrends(data([
      // +100%: 150 uses where its pace predicts 75
      { name: 'SmallDoubled', before: 5, hour: 15 },
      // +24%: 2,700 uses where its pace predicts 2,175
      { name: 'BigPickedUp', before: 200, hour: 270 },
    ]))
    expect(names(t.rising)).toEqual(['BigPickedUp', 'SmallDoubled'])
    expect(t.rising.map((r) => [trendFigure(r.change), r.extra])).toEqual([['+24%', 525], ['+100%', 75]])
  })

  it('needs 30 uses across 3 of the hour’s intervals to rise, so one channel’s burst cannot top it', () => {
    expect([TREND_MIN_USES, TREND_MIN_SPREAD]).toEqual([30, 3])
    const t = emoteTrends(data([
      { name: 'Steady', before: 10, hour: 20 },
      // 400 uses this hour, all in two intervals
      { name: 'Burst', before: 1, hour: 200, hourN: 2 },
      // the same in three
      { name: 'Wider', before: 1, hour: 200, hourN: 3 },
    ]))
    expect(names(t.rising)).toEqual(['Wider', 'Steady'])
  })

  it('leaves out an emote under the map’s heat floor', () => {
    const t = emoteTrends(data([
      { name: 'Steady', before: 20, hour: 20 },
      // 10 + 10 uses: under PACE_HEAT_MIN_USES, though its hour runs far above its pace
      { name: 'Tiny', before: 1 / 3, hour: 1 },
      // its pace predicts 7.5 uses for the hour: too faint to call cooling
      { name: 'Faint', before: 1, hour: 0 },
    ]))
    expect(PACE_HEAT_MIN_USES).toBe(30)
    expect(names(t.rising)).toEqual([])
    expect(names(t.cooling)).toEqual([])
    expect(t.available).toBe(true)
  })

  it('cools an emote that made few of the hour’s top 10s: the spread floor is Rising’s alone', () => {
    // Steady keeps a top 10 in every interval: an interval with no list is no interval of the answer
    const t = emoteTrends(data([{ name: 'Steady', before: 10, hour: 10 }, { name: 'Fading', before: 20, hour: 10, hourN: 1 }]))
    expect(names(t.cooling)).toEqual(['Fading'])
    expect(t.cooling[0]!.extra).toBe(-142)
  })

  it('fills Cooling’s places with emotes in no top 10 this hour, after the measured ones, with no figure', () => {
    const t = emoteTrends(data([
      { name: 'DownHard', before: 20, hour: 5 },
      // its counted shortfall (150) is the larger, but under each interval's 10th place it is not counted at all
      { name: 'Gone', before: 20, hour: 0 },
      { name: 'GoneBig', before: 40, hour: 0 },
    ]))
    expect(names(t.cooling)).toEqual(['DownHard', 'GoneBig', 'Gone'])
    expect(t.cooling.map((r) => r.left)).toEqual([false, true, true])
    expect(trendRowFigure(t.cooling[1]!)).toEqual({ uses: '–', note: 'left the top 10' })
    expect(trendRowWords(t.cooling[1]!)).toBe('in top 10s earlier in the window and in none this hour, so how far it fell is not known')
  })

  it('keeps two of Cooling’s places for emotes that left every top 10, so the day’s big one is not crowded out (call 39)', () => {
    const measured = Array.from({ length: 7 }, (_, i) => ({ name: `Down${i}`, before: 40, hour: 10 + i }))
    const left: Plan[] = [{ name: 'GoneBig', before: 60, hour: 0 }, { name: 'Gone', before: 30, hour: 0 }, { name: 'GoneSmall', before: 20, hour: 0 }]
    expect(TREND_LEFT_KEEP).toBe(2)
    const t = emoteTrends(data([...measured, ...left]))
    expect(t.cooling).toHaveLength(TREND_COOLING)
    expect(t.cooling.map((r) => r.left)).toEqual([false, false, false, false, true, true])
    expect(names(t.cooling).slice(4)).toEqual(['GoneBig', 'Gone'])
    // one that left takes one place; the measured fill the rest
    expect(emoteTrends(data([...measured, left[0]!])).cooling.map((r) => r.left)).toEqual([false, false, false, false, false, true])
    // and with few measured, the ones that left fill what is free
    expect(names(emoteTrends(data([measured[0]!, ...left])).cooling)).toEqual(['Down0', 'GoneBig', 'Gone', 'GoneSmall'])
  })

  it('shows the percent only for an emote in most of the window’s top 10s; a niche one shows its extra uses alone (call 40)', () => {
    // Niche made no top 10 in the window's first 20 intervals: half of it, not most
    const pts = points([{ name: 'Up2x', before: 10, hour: 30 }, { name: 'Niche', before: 2, hour: 10 }])
      .map((p, i) => (i < 20 ? { ...p, topEmotes: p.topEmotes?.filter((e) => e.name !== 'Niche') } : p))
    const t = emoteTrends(emoteMapData(pts, 6))
    const up = t.rising.find((r) => r.a.e.name === 'Up2x')!
    const niche = t.rising.find((r) => r.a.e.name === 'Niche')!
    expect([up.pct, niche.pct]).toEqual([true, false])
    expect(trendRowFigure(up)).toEqual({ uses: '+150', note: 'uses · +100%' })
    expect(trendRowFigure(niche)).toEqual({ uses: trendUses(niche.extra), note: 'uses' })
    expect(trendRowWords(up, '4 h')).toBe('150 more uses this hour than its own 4 h pace predicts, 100% above its 4 h pace')
    expect(trendRowWords(niche, '4 h')).toBe(`${niche.extra} more uses this hour than its own 4 h pace predicts`)
    // the ranking was already by extra uses, so leaving the percent out moves no row
    expect(names(t.rising)).toEqual(['Up2x', 'Niche'])
  })

  it('lists measured rises first; an emote that is new this hour only fills what they leave, most used first', () => {
    const t = emoteTrends(data([
      { name: 'Up2x', before: 10, hour: 30 },
      { name: 'Fresh', before: 0, hour: 5 },
      { name: 'Fresher', before: 0, hour: 9 },
    ]))
    expect(names(t.rising)).toEqual(['Up2x', 'Fresher', 'Fresh'])
    expect(t.rising[1]!.change.text).toBe('new')
  })

  it('never lets new emotes push a measured rise out of the list', () => {
    const fresh = Array.from({ length: TREND_RISING + 2 }, (_, i) => ({ name: `Fresh${i}`, before: 0, hour: 20 + i }))
    const t = emoteTrends(data([{ name: 'Up2x', before: 10, hour: 30 }, ...fresh]))
    expect(t.rising).toHaveLength(TREND_RISING)
    expect(names(t.rising)[0]).toBe('Up2x')
  })

  it('breaks a tie by uses, then by name, so two polls of the same data list the same rows', () => {
    const plans: Plan[] = [
      { name: 'Bravo', before: 10, hour: 30 },
      { name: 'Alpha', before: 10, hour: 30 },
      { name: 'Big', before: 20, hour: 60 },
    ]
    expect(names(emoteTrends(data(plans)).rising)).toEqual(['Big', 'Alpha', 'Bravo'])
    expect(names(emoteTrends(data([...plans].reverse())).rising)).toEqual(['Big', 'Alpha', 'Bravo'])
  })

  it('keeps 6 rising and 6 cooling', () => {
    const t = emoteTrends(data([
      ...Array.from({ length: 9 }, (_, i) => ({ name: `Up${i}`, before: 10, hour: 20 + i })),
      ...Array.from({ length: 7 }, (_, i) => ({ name: `Down${i}`, before: 40, hour: 10 + i })),
    ]))
    expect([TREND_RISING, TREND_COOLING]).toEqual([6, 6])
    expect(t.rising).toHaveLength(TREND_RISING)
    expect(t.cooling).toHaveLength(TREND_COOLING)
    expect(names(t.rising)[0]).toBe('Up8')
    expect(names(t.cooling)[0]).toBe('Down0')
  })

  it('has no rows when the window cannot tell the last hour apart, or there is no data', () => {
    // the whole window is the last hour
    const hourOnly = data([{ name: 'Up2x', before: 10, hour: 30 }], 10)
    expect(hourOnly?.paceOk).toBe(false)
    expect(emoteTrends(hourOnly)).toEqual({ available: false, rising: [], cooling: [] })
    expect(emoteTrends(null)).toEqual({ available: false, rising: [], cooling: [] })
  })

  it('gives each row a 24-step spark of the emote’s own counts, oldest first', () => {
    // 40 intervals of 6 minutes is 4 hours: each of the 24 steps is 10 minutes
    const d = data([{ name: 'Up2x', before: 10, hour: 30 }])!
    const spark = emoteTrends(d).rising[0]!.spark
    expect(spark).toHaveLength(TREND_SPARK_POINTS)
    expect(spark.reduce((sum, v) => sum + v, 0)).toBe(d.emotes[0]!.c24)
    // the last hour (the last 6 steps) runs higher than the hours before it
    expect(Math.min(...spark.slice(-6))).toBeGreaterThan(Math.max(...spark.slice(0, 18)))
    // an interval the emote made no top 10 in counts nothing; no window, no line
    expect(emoteSpark({ series: [{ t: T0, c: 7 }] }, { t0: T0, t1: T0 + 24 * SLOT })).toEqual([7, ...Array.from({ length: 23 }, () => 0)])
    expect(emoteSpark({ series: [{ t: T0, c: 7 }] }, { t0: T0, t1: T0 })).toEqual(Array.from({ length: 24 }, () => 0))
    // only the last 24 hours of a longer answer
    const week = { t0: T0 - 6 * 24 * 60 * 60_000, t1: T0 + SLOT }
    expect(emoteSpark({ series: [{ t: week.t0, c: 99 }, { t: T0, c: 5 }] }, week).reduce((sum, v) => sum + v, 0)).toBe(5)
  })

  it('counts the hour as now only within two intervals and a minute of the last closed one (the map’s test)', () => {
    const d = { t1: T1, bucketMinutes: 6 }
    expect(emoteTrendFresh(d, T1)).toBe(true)
    expect(emoteTrendFresh(d, T1 + 13 * 60_000)).toBe(true)
    expect(emoteTrendFresh(d, T1 + 13 * 60_000 + 1)).toBe(false)
  })
})

describe('trendCaption', () => {
  it('says "Last hour" only while the hour ends about now; otherwise when it ends, and never "now"', () => {
    expect(trendCaption('24 h', null, false)).toBe('Last hour against each emote’s own 24 h pace')
    expect(trendCaption(null, null, false)).toBe('Last hour against each emote’s own pace')
    expect(trendCaption('24 h', '9:54 AM', false)).toBe('Hour ending 9:54 AM against each emote’s own 24 h pace')
    expect(trendCaption('24 h', 'yesterday, 11:30 PM', true)).toBe('Saved copy · hour ending yesterday, 11:30 PM against each emote’s own 24 h pace')
    expect(trendCaption('35 min', null, false, '24-hour history is behind right now')).toBe('24-hour history is behind right now · Last hour against each emote’s own 35 min pace')
    for (const line of [trendCaption('24 h', '9:54 AM', false), trendCaption('24 h', '9:54 AM', true), trendNoRisingAsOf('9:54 AM'), trendNoCoolingAsOf('9:54 AM')]) {
      expect(line).not.toMatch(/\bnow\b/i)
    }
  })
})

describe('HubV5EmoteTrending', () => {
  const panel = () => document.querySelector<HTMLElement>('.hv5-trend')!

  it('lists Rising and Cooling as buttons named for screen readers, and a row picks its emote', () => {
    const onPick = vi.fn()
    const onHint = vi.fn()
    render(<HubV5EmoteTrending nowMs={NOW} onPick={onPick} onHint={onHint} data={data([
      { name: 'Up2x', provider: 'twitch', before: 10, hour: 30 },
      { name: 'DownHard', before: 20, hour: 5 },
    ])} />)
    expect(within(panel()).getByRole('heading', { level: 2, name: 'Trending' })).toBeTruthy()
    expect(panel().querySelector('.hv5-meta')!.textContent).toBe('Last hour against each emote’s own 4 h pace')
    const rising = within(panel()).getByRole('list', { name: 'Rising' })
    const cooling = within(panel()).getByRole('list', { name: 'Cooling' })
    // The accessible name is the hidden sentence: the visible parts are aria-hidden (WCAG 2.5.3).
    const up = within(rising).getByRole('button', { name: /^Up2x, Twitch, \d+(\.\d+)?% of counted uses, 150 more uses this hour than its own 4 h pace predicts, 100% above its 4 h pace\. Shows it on the map\.$/ })
    // the extra uses as a large figure, its colour from its direction, and under it the unit with the chip's change
    expect(up.querySelector('.hv5-tr-pc')!.getAttribute('data-dir')).toBe('up')
    expect(up.querySelector('.hv5-tr-pc')!.textContent).toBe('+150')
    expect(up.querySelector('.hv5-tr-fig small')!.textContent).toBe('uses · +100%')
    expect(up.querySelector('.hv5-chg')).toBeNull()
    // the name, and under it the provider's dot, the provider and the share
    expect(up.querySelector('.hv5-tr-nm')!.textContent).toBe('Up2x')
    expect(up.querySelector('.hv5-tr-n small')!.textContent).toMatch(/^Twitch · \d+(\.\d+)?% of counted uses$/)
    expect(up.querySelector('.hv5-tr-dot')!.getAttribute('data-prov')).toBe('twitch')
    const img = up.querySelector('img')!
    expect([img.getAttribute('width'), img.getAttribute('height'), img.getAttribute('alt'), img.getAttribute('loading')]).toEqual(['28', '28', '', 'lazy'])
    // sharp on a dense screen: the next 7TV file for 2x
    expect(img.getAttribute('srcset')).toBe('https://cdn.7tv.app/emote/01HXYZ/2x.webp 2x')
    expect(within(cooling).getAllByRole('button')).toHaveLength(1)
    const down = within(cooling).getByRole('button')
    expect(down.querySelector('.hv5-tr-pc')!.getAttribute('data-dir')).toBe('dn')
    expect(down.querySelector('.hv5-tr-pc')!.textContent).toBe('−112')
    expect(down.querySelector('.hv5-tr-fig small')!.textContent).toBe('uses · −69%')
    expect(down.querySelector('.hv5-tr-dot')!.getAttribute('data-prov')).toBe('seventv')
    // a thin line of its own day before the figure, ending in a dot in its direction, unseen by screen readers
    const spark = up.querySelector('.hv5-tr-sp')!
    expect([spark.getAttribute('data-dir'), spark.getAttribute('aria-hidden')]).toEqual(['up', 'true'])
    expect(spark.querySelector('svg path')!.getAttribute('d')).toMatch(/^M0\.0,[\d.]+(L[\d.]+,[\d.]+){23}$/)
    expect(spark.querySelector('svg circle')!.getAttribute('cx')).toBe('64')
    expect(spark.nextElementSibling).toBe(up.querySelector('.hv5-tr-fig'))
    // what the figures are, under the lists
    expect(panel().querySelector('.hv5-tr-foot')!.textContent).toBe(TREND_FOOT)
    expect(TREND_FOOT).toMatch(/lower bounds/)
    // a pick names the emote exactly: its id as the map has it, with its name for the map's box
    const id = up.getAttribute('data-trend-id')!
    expect(id).toBe(`twitch|${PIC}|Up2x`)
    fireEvent.click(up)
    expect(onPick).toHaveBeenCalledWith({ name: 'Up2x', id })
    // pointing at a row, or focusing it, hints its tile; leaving takes the hint away
    fireEvent.pointerEnter(up)
    expect(onHint).toHaveBeenLastCalledWith(id)
    fireEvent.pointerLeave(up)
    expect(onHint).toHaveBeenLastCalledWith(null)
    fireEvent.focus(up)
    expect(onHint).toHaveBeenLastCalledWith(id)
    fireEvent.blur(up)
    expect(onHint).toHaveBeenLastCalledWith(null)
  })

  it('puts Rising’s emotes new to the top 10 under their own thin label, after the measured rises (call 38)', () => {
    const view = render(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data([
      { name: 'Up2x', before: 10, hour: 30 },
      // a whole count larger than Up2x's rise: under its label it reads as a second group, not a mis-sort
      { name: 'Fresh', before: 0, hour: 40 },
    ])} />)
    const measured = within(panel()).getByRole('list', { name: 'Rising' })
    expect(within(measured).getAllByRole('button').map((b) => b.getAttribute('data-trend-id')?.split('|')[2])).toEqual(['Up2x'])
    const label = within(panel()).getByRole('heading', { level: 4, name: TREND_NEW_LABEL })
    const fresh = within(panel()).getByRole('list', { name: `Rising ${TREND_NEW_LABEL}` })
    expect(label.nextElementSibling).toBe(fresh)
    expect(within(fresh).getByRole('button').querySelector('.hv5-tr-fig small')!.textContent).toBe('uses · new')
    // with no measured rise, the label and the new rows alone
    view.rerender(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data([{ name: 'Steady', before: 10, hour: 10 }, { name: 'Fresh', before: 0, hour: 40 }])} />)
    expect(within(panel()).queryByRole('list', { name: 'Rising' })).toBeNull()
    expect(within(panel()).getByRole('list', { name: `Rising ${TREND_NEW_LABEL}` })).toBeTruthy()
    // and with none new, no label
    view.rerender(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data([{ name: 'Up2x', before: 10, hour: 30 }])} />)
    expect(within(panel()).queryByRole('heading', { level: 4 })).toBeNull()
  })

  it('names the time its hour ends once the answer is no longer about now, and on a saved copy', () => {
    const d = data([{ name: 'Flat', before: 10, hour: 10 }])
    const later = NOW + 3 * 60 * 60_000
    const clock = hubSavedClock(T1, later)
    const view = render(<HubV5EmoteTrending nowMs={later} onPick={() => {}} data={d} />)
    const caption = () => panel().querySelector('[data-trend-caption]')!.textContent
    expect(caption()).toBe(`Hour ending ${clock} against each emote’s own 4 h pace`)
    expect(screen.getByText(trendNoRisingAsOf(clock))).toBeTruthy()
    expect(screen.getByText(trendNoCoolingAsOf(clock))).toBeTruthy()
    expect(panel().textContent).not.toMatch(/\bnow\b/i)
    // a saved copy says so even when it was saved a minute ago
    view.rerender(<HubV5EmoteTrending nowMs={NOW} saved onPick={() => {}} data={d} />)
    expect(caption()).toBe(`Saved copy · hour ending ${hubSavedClock(T1, NOW)} against each emote’s own 4 h pace`)
    expect(panel().textContent).not.toMatch(/\bnow\b/i)
    // the hub's own words while its longer history is behind
    view.rerender(<HubV5EmoteTrending nowMs={NOW} historyBehind="24-hour history is behind right now" onPick={() => {}} data={d} />)
    expect(caption()).toBe('24-hour history is behind right now · Last hour against each emote’s own 4 h pace')
  })

  it('says so when nothing is rising or cooling', () => {
    render(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data([{ name: 'Flat', before: 10, hour: 10 }])} />)
    expect(screen.getByText(TREND_NO_RISING)).toBeTruthy()
    expect(screen.getByText(TREND_NO_COOLING)).toBeTruthy()
    expect(within(panel()).queryByRole('button')).toBeNull()
    expect(panel().querySelector('.hv5-tr-foot')).toBeNull()
  })

  it('says the hour cannot be compared instead of showing rows', () => {
    render(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data([{ name: 'Up2x', before: 10, hour: 30 }], 10)} />)
    expect(screen.getByText(TREND_NO_HOUR)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Rising' })).toBeNull()
  })

  it('keeps its place while the hub read runs, then says unavailable or empty in the hub’s words', () => {
    const view = render(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={null} loading />)
    expect(panel().getAttribute('aria-busy')).toBe('true')
    expect(panel().querySelector('.hv5-tr-skel')).toBeTruthy()
    expect(panel().querySelector('.hv5-meta')!.textContent).toBe('Last hour against each emote’s own pace')
    view.rerender(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={null} unavailable />)
    expect(screen.getByText(TREND_UNAVAILABLE)).toBeTruthy()
    expect(panel().querySelector('.hv5-tr-skel')).toBeNull()
    view.rerender(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={null} />)
    expect(screen.getByText(TREND_NO_COUNTS)).toBeTruthy()
  })
})

describe('trend row helpers', () => {
  it('shows the change as its figure without the arrow', () => {
    expect(trendFigure({ text: '↗ +176%' })).toBe('+176%')
    expect(trendFigure({ text: '↘ −41%' })).toBe('−41%')
    expect(trendFigure({ text: '→ +2%' })).toBe('+2%')
    expect(trendFigure({ text: 'new' })).toBe('new')
  })

  it('writes the extra uses signed, with the map’s numbers', () => {
    expect(trendUses(1240)).toBe('+1,240')
    expect(trendUses(-310)).toBe('−310')
    expect(trendUses(0)).toBe('+0')
    expect(emotePaceUses({ c24: 600 }, { intervals: 40, lastHourIntervals: 10 })).toBe(150)
    expect(emotePaceUses({ c24: 600 }, { intervals: 0, lastHourIntervals: 0 })).toBe(0)
  })

  it('says a new emote’s figure is all of its uses', () => {
    const t = emoteTrends(data([{ name: 'Steady', before: 10, hour: 10 }, { name: 'Fresh', before: 0, hour: 5 }]))
    expect(t.rising[0]!.extra).toBe(50)
    expect(trendRowFigure(t.rising[0]!)).toEqual({ uses: '+50', note: 'uses · new' })
    expect(trendRowWords(t.rising[0]!)).toBe('50 uses this hour and none before it')
  })

  it('stands two letters of the name in for a missing picture', () => {
    expect(emoteInitials('KEKW')).toBe('KE')
    expect(emoteInitials(':)')).toBe(':)')
    expect(emoteInitials('<3 love')).toBe('3l')
  })
})

describe('HubV5EmoteTrending pictures and motion', () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>('#trending [data-trend-id]')]

  it('shows initials when a row has no picture, and when its picture fails', () => {
    render(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data([
      { name: 'Bare', provider: 'twitch', img: '', before: 10, hour: 30 },
      { name: 'Broken', provider: 'twitch', before: 10, hour: 25 },
    ])} />)
    const [bare, broken] = rows()
    expect(bare!.querySelector('img')).toBeNull()
    expect(bare!.querySelector('.hv5-tr-ph')!.textContent).toBe('Ba')
    fireEvent.error(broken!.querySelector('img')!)
    expect(broken!.querySelector('img')).toBeNull()
    expect(broken!.querySelector('.hv5-tr-ph')!.textContent).toBe('Br')
  })

  describe('when a poll changes the order', () => {
    const top = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop')
    const parent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent')
    const animate = vi.fn()
    const first = [{ name: 'Aa', provider: 'twitch', before: 10, hour: 30 }, { name: 'Bb', provider: 'twitch', before: 10, hour: 20 }]
    const second = [{ name: 'Aa', provider: 'twitch', before: 10, hour: 20 }, { name: 'Bb', provider: 'twitch', before: 10, hour: 30 }, { name: 'Cc', provider: 'twitch', before: 10, hour: 15 }]
    const byName = (name: string) => animate.mock.contexts.findIndex((el) => (el as HTMLElement).dataset.trendId!.endsWith(`|${name}`))

    afterEach(() => {
      Object.defineProperty(HTMLElement.prototype, 'offsetTop', top!)
      Object.defineProperty(HTMLElement.prototype, 'offsetParent', parent!)
      delete (Element.prototype as Partial<Element>).animate
      animate.mockReset()
    })

    function laidOut() {
      // jsdom lays nothing out: each row sits 40 px below the one before, and the card is on screen
      Object.defineProperty(HTMLElement.prototype, 'offsetTop', { configurable: true, get(this: HTMLElement) { return rows().indexOf(this) * 40 } })
      Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return document.body } })
      Element.prototype.animate = animate as unknown as Element['animate']
    }

    it('glides the moved rows from where they were and fades a new one in, once', () => {
      laidOut()
      const view = render(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data(first)} />)
      expect(animate).not.toHaveBeenCalled()
      view.rerender(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data(second)} />)
      expect(animate).toHaveBeenCalledTimes(3)
      expect(animate.mock.calls[byName('Bb')]![0]).toEqual([{ transform: 'translateY(40px)' }, { transform: 'none' }])
      expect(animate.mock.calls[byName('Aa')]![0]).toEqual([{ transform: 'translateY(-40px)' }, { transform: 'none' }])
      expect(animate.mock.calls[byName('Cc')]![0]).toEqual([{ opacity: 0 }, { opacity: 1 }])
      expect(animate.mock.calls[byName('Bb')]![1]).toMatchObject({ duration: 240 })
      // the same order on the next poll moves nothing
      animate.mockClear()
      view.rerender(<HubV5EmoteTrending nowMs={NOW + 1} onPick={() => {}} data={data(second)} />)
      expect(animate).not.toHaveBeenCalled()
    })

    it('with reduced motion, only fades the new row in', () => {
      laidOut()
      vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches: query.includes('reduce'), media: query, onchange: null,
        addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
      }))
      const view = render(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data(first)} />)
      view.rerender(<HubV5EmoteTrending nowMs={NOW} onPick={() => {}} data={data(second)} />)
      expect(animate).toHaveBeenCalledTimes(1)
      expect(animate.mock.calls[0]![0]).toEqual([{ opacity: 0 }, { opacity: 1 }])
    })
  })
})
