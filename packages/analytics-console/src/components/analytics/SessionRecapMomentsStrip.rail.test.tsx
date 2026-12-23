/**
 * The session rail's round 3 (Aron 2026-11-27, board session-rail-round3 `#ab` 1): the
 * count-led cards, the burst tag and moment 1's spark, and every moment in order under the cards. Every number on it is one the
 * page already has (F8): no client scoring, no "× usual". The heat ribbon over the cards went 2026-12-05 (Aron: "top heat
 * bar is unnecessary").
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsMinuteRollup, PulseStreamRecap } from '../../apiTypes.ts'
import { configureAnalyticsApi, type AnalyticsApi } from '../../configureApi.ts'
import { setStripPinHover } from '../../utils/sessionStripMoments.ts'
import { resetVodFrameCache } from '../../utils/vodFrames.ts'
import { SessionRecapMomentsStrip } from './SessionRecapMomentsStrip.tsx'

const START = '2026-09-08T18:00:00Z'
const STREAM = 'stream-rail'

/** Six moments; rank order is not stream order (#1 is the fourth in time). */
const MOMENTS = [
  { offsetSeconds: 3000, score: 90, chatCount: 300 },
  { offsetSeconds: 1200, score: 80, chatCount: 210 },
  { offsetSeconds: 4200, score: 70, chatCount: 150 },
  { offsetSeconds: 600, score: 60, chatCount: 120 },
  { offsetSeconds: 1800, score: 50 },
  { offsetSeconds: 2400, score: 40, chatCount: 75 },
]

function recap(extra: Partial<PulseStreamRecap> = {}): PulseStreamRecap {
  return {
    streamId: STREAM,
    totalMessages: 10_000,
    durationSeconds: 5400,
    topMoments: MOMENTS.map((moment) => ({ ...moment, reasons: ['chat_spike'], emoteCount: 20 })),
    ...extra,
  }
}

/** A minute rollup for every minute of a 90-minute stream; chat rises to 300 at minute 50. */
const ROLLUPS: AnalyticsMinuteRollup[] = Array.from({ length: 90 }, (_, minute) => ({
  minuteTs: new Date(Date.parse(START) + minute * 60_000).toISOString(),
  chatCount: minute === 50 ? 300 : 20 + minute,
}))

const GAMES = [
  { gameName: 'Just Chatting', categoryId: '509658', boxArtUrl: 'https://static-cdn.jtvnw.net/ttv-boxart/509658-285x380.jpg', offsetSeconds: 0, durationSeconds: 1500 },
  { gameName: 'Grand Theft Auto V', categoryId: '32982', boxArtUrl: 'https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-210x280.jpg', offsetSeconds: 1500, durationSeconds: 3900 },
]

function strip(props: Partial<Parameters<typeof SessionRecapMomentsStrip>[0]> = {}) {
  return (
    <SessionRecapMomentsStrip
      recap={recap()}
      streamStartedAt={START}
      rollups={ROLLUPS}
      games={GAMES}
      layout="rightRail"
      onSelectOffset={vi.fn()}
      onReleaseOffset={vi.fn()}
      reel
      {...props}
    />
  )
}

const card = (rank: number) => document.querySelector<HTMLElement>(`[data-moment-card][data-moment-rank="${rank}"]`)!
const orderRow = (rank: number) => document.querySelector<HTMLElement>(`[data-moment-order-row][data-moment-rank="${rank}"]`)!

beforeEach(() => {
  resetVodFrameCache()
  configureAnalyticsApi({ getVodStoryboardThumb: async () => null } as unknown as AnalyticsApi)
})
afterEach(() => {
  cleanup()
  act(() => setStripPinHover(null))
})

describe('above the cards', () => {
  it('draws no heat ribbon (Aron 2026-12-05: "top heat bar is unnecessary")', () => {
    render(strip({ recap: recap({ biggestChatSpike: { offsetSeconds: 3000, chatPerMin: 300 } }) }))
    expect(document.querySelector('[data-moment-ribbon], .ssr-rib')).toBeNull()
    expect(document.querySelector('[data-moment-reel]')).not.toBeNull()
  })

  it('a chart pin over a moment lights its card', () => {
    render(strip())
    act(() => setStripPinHover(3000))
    expect(card(1).classList.contains('ghost')).toBe(true)
  })

  it('in row mode there is no reel order list', () => {
    render(strip({ lockMode: 'row' }))
    expect(document.querySelector('[data-moment-order]')).toBeNull()
  })
})

describe('the cards', () => {
  it('lead with chat a minute; a moment with no count shows its score, greyed', () => {
    // no recap count, and its minute measured zero (a zero is no count, as the recap's is)
    render(strip({
      recap: recap({ topMoments: [{ offsetSeconds: 3000, score: 90, reasons: ['chat_spike'] }] }),
      rollups: ROLLUPS.map((row, minute) => (minute === 50 ? { ...row, chatCount: 0 } : row)),
    }))
    const count = card(1).querySelector('[data-moment-count]')!
    expect(count.getAttribute('data-moment-count')).toBe('score')
    expect(count.textContent).toBe('90 score, no count')
    expect(card(1).getAttribute('aria-label')).toContain('no chat count for that minute, reaction score 90')
  })

  it('without a recap count, read the measured minute their line marks', () => {
    render(strip({ recap: recap({ topMoments: [{ offsetSeconds: 3000, score: 90, reasons: ['chat_spike'] }] }) }))
    const count = card(1).querySelector('[data-moment-count]')!
    expect(count.getAttribute('data-moment-count')).toBe('chat')
    expect(count.textContent).toBe('300 chat a minute')
    expect(card(1).getAttribute('aria-label')).toContain('300 chat a minute, reaction score 90')
  })

  it('carry the burst on the card it falls in, and every card its minutes as the line (★ C1, 5 Dec)', () => {
    render(strip({
      recap: recap({ funniestEmoteBurst: { offsetSeconds: 1230, code: 'KEKW', count: 42 } }),
      topEmotesCatalog: [{ key: 'KEKW', name: 'KEKW', count: 900, imageUrl: 'https://cdn.7tv.app/emote/01KEKW/1x.webp' }],
    }))
    expect(card(1).querySelector('[data-moment-burst]')).toBeNull()
    const tag = card(2).querySelector('[data-moment-burst]')!
    expect(tag.textContent).toBe('KEKW burst of 42 at 0:20:30')
    expect(card(2).getAttribute('aria-label')).toContain('biggest emote burst KEKW 42 at 0:20:30')
    for (const rank of [1, 2, 3]) {
      expect(card(rank).querySelector('.msc-picture')!.getAttribute('data-picture')).toBe('line')
      expect(card(rank).querySelector('[data-moment-card-line] circle.msc-dot')).not.toBeNull()
    }
    // chat alone (no emote counts in these minutes): no bars, and the title names the line only
    expect(card(1).querySelectorAll('.msc-bars rect')).toHaveLength(0)
    expect(card(1).getAttribute('title')).toBe('Reaction score 90 in this stream. Line: chat per minute.')
    // no names in these minutes: nothing sits on the dot
    expect(document.querySelector('[data-moment-card-emote]')).toBeNull()
  })

  it("put each moment's top emote on its own dot, #2 and #3 too, with the minute's emote uses as bars", () => {
    // #1, #2 and #3 sit in minutes 50, 20 and 70; each names its own emote
    const named: Record<number, string> = { 50: 'E1', 20: 'E2', 70: 'E3' }
    const rollups = ROLLUPS.map((rollup, minute) => ({
      ...rollup,
      totalEmoteCount: 40,
      ...(named[minute] ? { emotes: { [named[minute]!]: 40 } } : {}),
    }))
    const topEmotesCatalog = Object.values(named).map((code) => ({ key: code, name: code, count: 400, imageUrl: `https://cdn.7tv.app/emote/01${code}/1x.webp` }))
    render(strip({ rollups, topEmotesCatalog }))
    for (const rank of [1, 2, 3]) {
      expect(card(rank).querySelector(`[data-moment-card-emote="E${rank}"] img`)!.getAttribute('src')).toBe(`https://cdn.7tv.app/emote/01E${rank}/1x.webp`)
      expect(card(rank).querySelectorAll('.msc-bars rect').length).toBeGreaterThan(0)
    }
    expect(card(1).getAttribute('title')).toBe('Reaction score 90 in this stream. Line: chat per minute. Bars: emotes per minute.')
  })

  it('leave a burst off when it falls by a moment past the cards', () => {
    render(strip({ recap: recap({ funniestEmoteBurst: { offsetSeconds: 2420, code: 'KEKW', count: 42 } }) }))
    expect(document.querySelector('[data-moment-burst]')).toBeNull()
  })
})

describe('every moment in order, always under the cards', () => {
  it('lists every moment in the order it happened, in game chapters, the top three filled', () => {
    // #5 (0:30) has no recap count and its minute is unmeasured: no count
    render(strip({ rollups: ROLLUPS.map((row, minute) => (minute === 30 ? { ...row, missing: true } : row)) }))
    const list = document.querySelector('[data-moment-order]')!
    expect(list.querySelector('.ssr-ord-h')!.textContent).toBe('All 6 in the order they happenedrank')
    const items = Array.from(list.querySelectorAll<HTMLElement>('[data-moment-order-chapter], [data-moment-order-row]'))
    expect(items.map((item) => item.dataset.momentRank ?? item.textContent)).toEqual([
      'Just Chattingfrom 0:00', '4', '2',
      'Grand Theft Auto Vfrom 0:25', '5', '6', '1', '3',
    ])
    expect(['1', '2', '3'].every((rank) => orderRow(Number(rank)).classList.contains('t3'))).toBe(true)
    expect(orderRow(4).classList.contains('t3')).toBe(false)
    // the dot's area follows chat a minute from zero; no count, a hollow dot
    expect(parseFloat(orderRow(1).querySelector<HTMLElement>('.ssr-ord-dot')!.style.width)).toBe(16)
    expect(parseFloat(orderRow(6).querySelector<HTMLElement>('.ssr-ord-dot')!.style.width)).toBe(8)
    expect(orderRow(5).querySelector('.ssr-ord-dot')!.classList.contains('nc')).toBe(true)
    expect(orderRow(5).querySelector('[data-moment-count]')!.textContent).toBe('50 score, no count')
    expect(orderRow(4).textContent).toContain('120 chat a minute')
  })

  it('a moment with no recap count reads its measured minute in its row too', () => {
    render(strip())
    expect(orderRow(5).querySelector('.ssr-ord-dot')!.classList.contains('nc')).toBe(false)
    expect(orderRow(5).querySelector('[data-moment-count]')!.getAttribute('data-moment-count')).toBe('chat')
    expect(orderRow(5).textContent).toContain('50 chat a minute')
  })

  it('a lock shows on the card and its row at once', () => {
    render(strip())
    fireEvent.click(card(2))
    expect(orderRow(2).classList.contains('lk')).toBe(true)
    expect(orderRow(2).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(orderRow(2))
    expect(card(2).getAttribute('aria-pressed')).toBe('false')
  })

  it("a row is its moment's toggle: a click locks it, the same row again releases it", () => {
    const onReleaseOffset = vi.fn()
    render(strip({ onReleaseOffset }))
    fireEvent.click(orderRow(5))
    expect(orderRow(5).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(orderRow(5))
    expect(onReleaseOffset).toHaveBeenCalledWith(1800)
  })

  it('has no "Show all" button, and a lock from the chart on a moment past the cards shows on its row', () => {
    const { rerender } = render(strip())
    expect(document.querySelector('[data-moment-list-more]')).toBeNull()
    expect(screen.queryByText(/Show all|Show less/)).toBeNull()
    rerender(strip({ selectedOffsetSeconds: 2400 }))
    expect(orderRow(6).classList.contains('lk')).toBe(true)
  })

  it('is absent with three moments or fewer', () => {
    render(strip({ recap: recap({ topMoments: MOMENTS.slice(0, 3).map((m) => ({ ...m, reasons: ['chat_spike'] })) }) }))
    expect(document.querySelector('[data-moment-order]')).toBeNull()
    expect(screen.queryByText(/Show all/)).toBeNull()
  })
})

describe('session layout v2: minute times (session review ★A)', () => {
  it('a minute-only moment reads h:mm with no "about", on the cards and the time-order list; the list keeps its order and chapters', () => {
    render(strip({ layoutV2: true, order: 'chat' }))
    expect(card(1).querySelector('[data-moment-card-time]')!.textContent).toBe('0:50')
    expect(card(1).querySelector('.msc-about')).toBeNull()
    expect(card(1).getAttribute('aria-label')).toContain('Moment 1, 0:50,')
    const list = document.querySelector('[data-moment-order]')!
    const items = Array.from(list.querySelectorAll<HTMLElement>('[data-moment-order-chapter], [data-moment-order-row]'))
    expect(items.map((item) => item.dataset.momentOffset ?? item.textContent)).toEqual([
      'Just Chattingfrom 0:00', '600', '1200',
      'Grand Theft Auto Vfrom 0:25', '1800', '2400', '3000', '4200',
    ])
    expect(Array.from(list.querySelectorAll('.ssr-ord-t')).map((el) => el.textContent)).toEqual(['0:10', '0:20', '0:30', '0:40', '0:50', '1:10'])
    expect(list.querySelectorAll('.ssr-ord-dot')).toHaveLength(6)
  })

  it('the order note ranks within the recap\'s moments, not every minute of the stream (data audit C1)', () => {
    render(strip({ layoutV2: true, order: 'chat' }))
    expect(document.querySelector('[data-moment-order-note]')!.textContent)
      .toBe('Showing 3 of 6 by chat messages per minute, with opening and closing moments last. Chart pins 1–5 follow this order.')
  })

  it('a second-precise moment keeps its seconds', () => {
    render(strip({
      layoutV2: true,
      recap: recap({ topMoments: [{ offsetSeconds: 3007, score: 90, reasons: ['chat_spike'], chatCount: 300, precisionSeconds: 1, reactionOnsetOffsetSeconds: 3007 }] }),
    }))
    expect(card(1).querySelector('[data-moment-card-time]')!.textContent).toBe('0:50:07')
  })

  it('off, as shipped: "about" and the minute\'s :00', () => {
    render(strip())
    expect(card(1).querySelector('[data-moment-card-time]')!.textContent).toBe('about 0:50:00')
    expect(Array.from(document.querySelectorAll('[data-moment-order] .ssr-ord-t')).map((el) => el.textContent)[0]).toBe('0:10:00')
  })
})
