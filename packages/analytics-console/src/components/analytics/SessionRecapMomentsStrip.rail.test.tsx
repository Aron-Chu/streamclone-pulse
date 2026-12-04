/**
 * The session rail's round 3 (Aron 2026-11-27, board session-rail-round3 `#ab` 1): the ribbon over the cards, the
 * count-led cards, the burst tag and moment 1's spark, and every moment in order under the cards. Every number on it is one the
 * page already has (F8): no client scoring, no "× usual".
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsMinuteRollup, PulseStreamRecap } from '../../apiTypes.ts'
import { configureAnalyticsApi, type AnalyticsApi } from '../../configureApi.ts'
import { setSessionChartView } from '../../utils/sessionChartView.ts'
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
const pin = (rank: number) => document.querySelector<HTMLElement>(`[data-ribbon-pin="${rank}"]`)!
const orderRow = (rank: number) => document.querySelector<HTMLElement>(`[data-moment-order-row][data-moment-rank="${rank}"]`)!

beforeEach(() => {
  resetVodFrameCache()
  configureAnalyticsApi({ getVodStoryboardThumb: async () => null } as unknown as AnalyticsApi)
})
afterEach(() => {
  cleanup()
  act(() => setSessionChartView(null))
  act(() => setStripPinHover(null))
})

describe('the ribbon', () => {
  it('draws the stream in game segments, pins #1 to #3, ticks for the rest and marks the peak', () => {
    render(strip({ recap: recap({ biggestChatSpike: { offsetSeconds: 3000, chatPerMin: 300 } }) }))
    const ribbon = document.querySelector('[data-moment-ribbon]')!
    expect(ribbon.querySelector('.ssr-rib-hd')!.textContent).toContain('6 moments')
    expect(Array.from(ribbon.querySelectorAll<SVGElement>('[data-ribbon-game]')).map((seg) => seg.dataset.ribbonGame))
      .toEqual(['Just Chatting', 'Grand Theft Auto V'])
    expect(ribbon.querySelector('.ssr-rib-ft')!.textContent).toBe('Just ChattingGrand Theft Auto V')
    expect(ribbon.querySelector('[role="img"]')!.getAttribute('aria-label'))
      .toBe('Chat a minute across the stream, brighter is busier; moments 1 to 3 numbered; peak 300 chat a minute at 0:50:00')
    expect([1, 2, 3].map((rank) => pin(rank).getAttribute('aria-label')))
      .toEqual(['Moment 1, about 0:50:00', 'Moment 2, about 0:20:00', 'Moment 3, about 1:10:00'])
    // #1 sits at the middle of minute 50 of 90
    expect(pin(1).style.left).toBe(`${((50.5 / 90) * 100).toFixed(3)}%`)
    expect(ribbon.querySelectorAll('.ssr-rib-tk')).toHaveLength(3)
    const peak = ribbon.querySelector<HTMLElement>('[data-ribbon-peak]')!
    expect(peak.getAttribute('aria-hidden')).toBe('true')
    expect(peak.getAttribute('title')).toBe('Peak: 300 chat a minute at 0:50:00')
  })

  it('a game too short to name keeps its gap and its title, never a one-letter name', () => {
    render(strip({ games: [...GAMES, { gameName: 'Elden Ring', categoryId: '512953', boxArtUrl: '', offsetSeconds: 4800, durationSeconds: 600 }] }))
    const names = Array.from(document.querySelectorAll<HTMLElement>('[data-moment-ribbon] .ssr-rib-ft span'))
    expect(names.map((span) => [span.textContent, span.title])).toEqual([
      ['Just Chatting', 'Just Chatting'],
      ['Grand Theft Auto V', 'Grand Theft Auto V'],
      ['', 'Elden Ring'],
    ])
  })

  it('a pin lights its card and a click locks both; the same pin again releases it', () => {
    const onSelectOffset = vi.fn()
    const onReleaseOffset = vi.fn()
    render(strip({ onSelectOffset, onReleaseOffset }))
    fireEvent.pointerEnter(pin(2))
    expect(card(2).classList.contains('ghost')).toBe(true)
    fireEvent.pointerLeave(pin(2))
    expect(card(2).classList.contains('ghost')).toBe(false)
    fireEvent.click(pin(2))
    expect(onSelectOffset).toHaveBeenLastCalledWith(1200)
    expect(pin(2).getAttribute('aria-pressed')).toBe('true')
    expect(card(2).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(pin(2))
    expect(onReleaseOffset).toHaveBeenCalledWith(1200)
    expect(card(2).getAttribute('aria-pressed')).toBe('false')
  })

  it("hovering a card lights its pin; a chart pin over a moment lights both", () => {
    render(strip())
    fireEvent.pointerEnter(card(3))
    expect(pin(3).classList.contains('hot')).toBe(true)
    fireEvent.pointerLeave(card(3))
    expect(pin(3).classList.contains('hot')).toBe(false)
    act(() => setStripPinHover(3000))
    expect(pin(1).classList.contains('hot')).toBe(true)
    expect(card(1).classList.contains('ghost')).toBe(true)
  })

  it("brackets the chart's zoom on this stream only", () => {
    render(strip())
    expect(document.querySelector('[data-ribbon-view]')).toBeNull()
    act(() => setSessionChartView({ streamId: STREAM, fromSeconds: 1800, toSeconds: 2700 }))
    const bracket = document.querySelector<HTMLElement>('[data-ribbon-view]')!
    expect(bracket.style.left).toBe(`${((30 / 90) * 100).toFixed(3)}%`)
    expect(bracket.style.width).toBe(`${((15 / 90) * 100).toFixed(3)}%`)
    act(() => setSessionChartView({ streamId: 'another-stream', fromSeconds: 1800, toSeconds: 2700 }))
    expect(document.querySelector('[data-ribbon-view]')).toBeNull()
  })

  it('draws nothing without measured minutes, and nothing in row mode', () => {
    const { unmount } = render(strip({ rollups: [] }))
    expect(document.querySelector('[data-moment-ribbon]')).toBeNull()
    unmount()
    render(strip({ lockMode: 'row' }))
    expect(document.querySelector('[data-moment-ribbon]')).toBeNull()
    expect(document.querySelector('[data-moment-order]')).toBeNull()
  })
})

describe('the cards', () => {
  it('lead with chat a minute; a moment with no count shows its score, greyed', () => {
    render(strip({ recap: recap({ topMoments: [{ offsetSeconds: 3000, score: 90, reasons: ['chat_spike'] }] }) }))
    const count = card(1).querySelector('[data-moment-count]')!
    expect(count.getAttribute('data-moment-count')).toBe('score')
    expect(count.textContent).toBe('90 score, no count')
    expect(card(1).getAttribute('aria-label')).toContain('no chat count for that minute, reaction score 90')
  })

  it('carry the burst on the card it falls in, and every card its spark (B1, 11-30)', () => {
    render(strip({
      recap: recap({ funniestEmoteBurst: { offsetSeconds: 1230, code: 'KEKW', count: 42 } }),
      topEmotesCatalog: [{ key: 'KEKW', name: 'KEKW', count: 900, imageUrl: 'https://cdn.7tv.app/emote/01KEKW/1x.webp' }],
    }))
    expect(card(1).querySelector('[data-moment-burst]')).toBeNull()
    const tag = card(2).querySelector('[data-moment-burst]')!
    expect(tag.textContent).toBe('KEKW Burst 42 at 0:20:30')
    expect(card(2).getAttribute('aria-label')).toContain('biggest emote burst KEKW 42 at 0:20:30')
    expect(card(1).querySelector('[data-moment-card-spark]')).not.toBeNull()
    expect(card(2).querySelector('[data-moment-card-spark]')).not.toBeNull()
    expect(card(3).querySelector('[data-moment-card-spark]')).not.toBeNull()
    // only #1 puts its top emote over the dot
    expect(card(2).querySelector('.ssr-spk-pk')).toBeNull()
    expect(card(3).querySelector('.ssr-spk-pk')).toBeNull()
  })

  it('leave a burst off when it falls by a moment past the cards', () => {
    render(strip({ recap: recap({ funniestEmoteBurst: { offsetSeconds: 2420, code: 'KEKW', count: 42 } }) }))
    expect(document.querySelector('[data-moment-burst]')).toBeNull()
  })
})

describe('every moment in order, always under the cards', () => {
  it('lists every moment in the order it happened, in game chapters, the top three filled', () => {
    render(strip())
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
