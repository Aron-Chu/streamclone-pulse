/**
 * The session layout v2's pick (session motion board ★B "The minute replays", Aron 11 Dec): the ring is a layer of its
 * own that settles on each new lock, the rank pops, the glow flash is gone, and a pick in the rail replays the card's
 * minute. The motion itself is CSS (sp-session-pick-v2.css), keyed on `data-pick-fx` / `data-pick-replay`; these tests
 * check when the components set them. Off: as shipped. Made-up data only.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsMinuteRollup, PulseStreamRecap } from '../../apiTypes.ts'
import { configureAnalyticsApi, type AnalyticsApi } from '../../configureApi.ts'
import { setStripPinHover } from '../../utils/sessionStripMoments.ts'
import { resetVodFrameCache } from '../../utils/vodFrames.ts'
import { SessionRecapMomentsStrip } from './SessionRecapMomentsStrip.tsx'

const motion = vi.hoisted(() => ({ enabled: true }))
vi.mock('../../hooks/useConsoleMotion.ts', () => ({ useConsoleMotion: () => ({ motionEnabled: motion.enabled }) }))

const START = '2026-03-02T17:00:00Z'

/** Six moments; rank order is not stream order. */
const MOMENTS = [
  { offsetSeconds: 3000, score: 90, chatCount: 300 },
  { offsetSeconds: 1200, score: 80, chatCount: 210 },
  { offsetSeconds: 4200, score: 70, chatCount: 150 },
  { offsetSeconds: 600, score: 60, chatCount: 120 },
  { offsetSeconds: 1800, score: 50, chatCount: 90 },
  { offsetSeconds: 2400, score: 40, chatCount: 75 },
]

const RECAP: PulseStreamRecap = {
  streamId: 'stream-pick',
  totalMessages: 9_000,
  durationSeconds: 5400,
  topMoments: MOMENTS.map((moment) => ({ ...moment, reasons: ['chat_spike'], emoteCount: 20 })),
}

/** A minute rollup for every minute of a 90-minute stream. */
const ROLLUPS: AnalyticsMinuteRollup[] = Array.from({ length: 90 }, (_, minute) => ({
  minuteTs: new Date(Date.parse(START) + minute * 60_000).toISOString(),
  chatCount: 30 + (minute % 7) * 5,
}))

function strip(props: Partial<Parameters<typeof SessionRecapMomentsStrip>[0]> = {}) {
  return (
    <SessionRecapMomentsStrip
      recap={RECAP}
      streamStartedAt={START}
      rollups={ROLLUPS}
      layout="rightRail"
      onSelectOffset={vi.fn()}
      onReleaseOffset={vi.fn()}
      reel
      layoutV2
      {...props}
    />
  )
}

const card = (rank: number) => document.querySelector<HTMLElement>(`[data-moment-card][data-moment-rank="${rank}"]`)!
const orderRow = (rank: number) => document.querySelector<HTMLElement>(`[data-moment-order-row][data-moment-rank="${rank}"]`)!
const moving = () => Array.from(document.querySelectorAll<HTMLElement>('[data-pick-fx], [data-pick-replay]'))
const clearMotion = () => moving().forEach((el) => {
  el.removeAttribute('data-pick-fx')
  el.removeAttribute('data-pick-replay')
})

beforeEach(() => {
  motion.enabled = true
  resetVodFrameCache()
  configureAnalyticsApi({ getVodStoryboardThumb: async () => null } as unknown as AnalyticsApi)
})
afterEach(() => {
  cleanup()
  act(() => setStripPinHover(null))
})

describe('layout v2 off', () => {
  it('keeps the shipped ring and glow with no ring layer; a pick replays only the card\'s minute (★4A, 14 Dec)', () => {
    render(strip({ layoutV2: false }))
    fireEvent.click(card(2))
    expect(card(2).classList.contains('lk')).toBe(true)
    expect(card(2).querySelectorAll('[data-moment-row-pop]')).toHaveLength(1)
    expect(document.querySelector('[data-moment-pick-ring]')).toBeNull()
    // the card's minute replays; no ring settle, no rank pop and no row motion (those are v2's)
    expect(moving()).toEqual([card(2)])
    expect(card(2).hasAttribute('data-pick-replay')).toBe(true)
    expect(card(2).hasAttribute('data-pick-fx')).toBe(false)
  })

  it('replays the card when its row is picked, and never under reduced motion (★4A)', () => {
    render(strip({ layoutV2: false }))
    fireEvent.click(orderRow(3))
    expect(moving()).toEqual([card(3)])
    cleanup()
    motion.enabled = false
    render(strip({ layoutV2: false }))
    fireEvent.click(card(2))
    expect(moving()).toHaveLength(0)
  })
})

describe('layout v2: the pick (board ★B)', () => {
  it('a card pick settles the ring and replays the minute, on the card and its row; no glow flash', () => {
    render(strip())
    expect(card(2).querySelector('[data-moment-pick-ring]')).not.toBeNull()
    expect(orderRow(2).querySelector('[data-moment-pick-ring]')).not.toBeNull()
    expect(moving()).toHaveLength(0) // nothing plays until a pick
    fireEvent.click(card(2))
    expect(card(2).classList.contains('lk')).toBe(true)
    expect(card(2).hasAttribute('data-pick-fx')).toBe(true)
    expect(card(2).hasAttribute('data-pick-replay')).toBe(true)
    expect(orderRow(2).hasAttribute('data-pick-fx')).toBe(true)
    expect(orderRow(2).hasAttribute('data-pick-replay')).toBe(true)
    expect(moving()).toHaveLength(2) // only that moment's card and row
    expect(document.querySelector('[data-moment-row-pop]')).toBeNull()
  })

  it('a row pick replays its card too; a row with no card moves alone', () => {
    render(strip())
    fireEvent.click(orderRow(3))
    expect(card(3).hasAttribute('data-pick-replay')).toBe(true)
    expect(orderRow(3).hasAttribute('data-pick-replay')).toBe(true)
    clearMotion()
    fireEvent.click(orderRow(5))
    expect(orderRow(5).hasAttribute('data-pick-fx')).toBe(true)
    expect(orderRow(5).hasAttribute('data-pick-replay')).toBe(true)
    expect(moving()).toEqual([orderRow(5)])
  })

  it('a lock from the chart settles the ring and pops the rank, and does not replay the minute', () => {
    const { rerender } = render(strip({ selectedOffsetSeconds: null }))
    rerender(strip({ selectedOffsetSeconds: 3000 }))
    expect(card(1).classList.contains('lk')).toBe(true)
    expect(card(1).hasAttribute('data-pick-fx')).toBe(true)
    expect(card(1).hasAttribute('data-pick-replay')).toBe(false)
    expect(orderRow(1).hasAttribute('data-pick-fx')).toBe(true)
    expect(orderRow(1).hasAttribute('data-pick-replay')).toBe(false)
  })

  it('a moment locked when the rail first draws plays nothing', () => {
    render(strip({ selectedOffsetSeconds: 1200 }))
    expect(card(2).classList.contains('lk')).toBe(true)
    expect(moving()).toHaveLength(0)
  })

  it('the page echoing the pick plays it once; picking the card again after letting go plays it again', () => {
    const onSelectOffset = vi.fn()
    const onReleaseOffset = vi.fn()
    const { rerender } = render(strip({ selectedOffsetSeconds: null, onSelectOffset, onReleaseOffset }))
    fireEvent.click(card(2))
    expect(onSelectOffset).toHaveBeenLastCalledWith(1200)
    clearMotion()
    rerender(strip({ selectedOffsetSeconds: 1200, onSelectOffset, onReleaseOffset }))
    expect(card(2).classList.contains('lk')).toBe(true)
    expect(moving()).toHaveLength(0)
    fireEvent.click(card(2)) // let go
    expect(onReleaseOffset).toHaveBeenCalledWith(1200)
    rerender(strip({ selectedOffsetSeconds: null, onSelectOffset, onReleaseOffset }))
    expect(card(2).classList.contains('lk')).toBe(false)
    expect(moving()).toHaveLength(0)
    fireEvent.click(card(2))
    expect(card(2).hasAttribute('data-pick-fx')).toBe(true)
    expect(card(2).hasAttribute('data-pick-replay')).toBe(true)
  })

  it('a pick changes no words, labels or order in the rail', () => {
    render(strip())
    const words = () => document.querySelector('[data-moment-list]')!.textContent
    const labels = () => Array.from(document.querySelectorAll('[data-moment-row]')).map((el) => el.getAttribute('aria-label'))
    const before = { words: words(), labels: labels() }
    fireEvent.click(card(2))
    expect(words()).toBe(before.words)
    expect(labels()).toEqual(before.labels)
  })

  it('with reduced motion nothing moves: the ring shows the selected state at once', () => {
    motion.enabled = false
    render(strip())
    fireEvent.click(card(2))
    expect(card(2).classList.contains('lk')).toBe(true)
    expect(card(2).querySelector('[data-moment-pick-ring]')).not.toBeNull()
    expect(document.querySelector('[data-moment-row-pop]')).toBeNull()
    fireEvent.click(orderRow(5))
    expect(orderRow(5).classList.contains('lk')).toBe(true)
    expect(moving()).toHaveLength(0)
  })
})
