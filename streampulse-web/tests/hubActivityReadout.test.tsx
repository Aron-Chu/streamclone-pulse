import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSpHoverStore, type SpBar, type SpHit } from '@streampulse/pulse-charts/spchart'
import type { HubActivityPoint } from '../src/lib/publicHub'
import { formatHubCardInt, hubCardClock, hubCardClockRange } from '../src/lib/hubBucketCardModel'
import { HubActivityReadout, hubHourAgoPct, hubReadoutView } from '../src/ui/components/hub/HubActivityReadout'
import { buildHubActivitySpModel } from '../src/ui/components/hub/hubActivitySpModel'

const MIN = 60_000
const END = Date.UTC(2026, 9, 13, 18, 0, 0)

function points(count = 20): HubActivityPoint[] {
  return Array.from({ length: count }, (_, index) => ({
    t: END - (count - 1 - index) * 6 * MIN,
    chat: (100 + index) * 6,
    emotes: (50 + index) * 6,
    seventv: 20 * 6,
    viewers: 300_000 + (index === 7 ? 50_000 : index * 10),
    hasChatRollup: true,
    hasViewerRollup: true,
    bucketComplete: true,
    viewerCoverage: 'complete',
    viewerContributors: 90 + index,
    viewerExpectedContributors: 120,
    topEmotes: [{ name: index === 19 ? 'Pog' : 'KEKW', count: 40 + index }],
  }))
}

const model = buildHubActivitySpModel(points(), 120, { bucketMinutes: 6 })!
/** Two minutes after the newest bar ended. */
const JUST_AFTER = END + 8 * MIN

function bar(fromIndex: number, toIndex: number, more: Partial<SpBar> = {}): SpBar {
  return {
    startMs: model.data.startMs + fromIndex * model.bucketMs,
    endMs: model.data.startMs + toIndex * model.bucketMs,
    fromIndex,
    toIndex,
    chat: 123.4,
    emotes: 55.2,
    viewers: 301_234,
    overlay: null,
    chatPeak: 130,
    chatPeakIndex: fromIndex,
    emotesPeak: 60,
    emotesPeakIndex: fromIndex,
    observed: toIndex - fromIndex,
    expected: toIndex - fromIndex,
    partial: false,
    ...more,
  }
}

function hit(b: SpBar): SpHit {
  return {
    index: b.fromIndex,
    ms: b.startMs,
    sample: { chat: b.chat, emotes: b.emotes ?? 0, viewers: b.viewers ?? 0, overlay: 0, coverage: 0 },
    bar: b,
    levelMinutes: ((b.endMs - b.startMs) / MIN),
    fine: false,
    x: 100,
    source: 'pointer',
  }
}

describe('hubReadoutView', () => {
  it('shows Now at rest: the newest closed bucket and the window peaks', () => {
    const view = hubReadoutView(model, null, false, null, JUST_AFTER)!
    expect(view.mode).toBe('now')
    expect(view.time).toBe('Now')
    expect(view.time2).toBe(hubCardClockRange(model.latest!.t, model.latest!.t + model.bucketMs))
    expect(view.chat).toBe(formatHubCardInt(119))
    expect(view.chatPeak).toEqual({ value: formatHubCardInt(119), at: hubCardClock(model.peakChat!.t) })
    expect(view.viewers2).toBe(`peak ${formatHubCardInt(350_000)} · ${hubCardClock(model.data.startMs + 7 * model.bucketMs)} · 97 live channels`)
    expect(view.live).toBe('109 live channels')
  })

  it('holds the last viewer count of the half hour before a newest bar without one, with its time', () => {
    const without = (last: number) => buildHubActivitySpModel(points().map((point, index) => (index >= 20 - last ? { ...point, viewers: Number.NaN } : point)), 120, { bucketMinutes: 6 })!
    const two = hubReadoutView(without(2), null, false, null, JUST_AFTER)!
    expect(two.viewers).toBe(formatHubCardInt(300_170))
    expect(two.live).toBe('107 live channels')
    expect(two.viewersAt).toBe(hubCardClock(model.data.startMs + 17 * model.bucketMs))
    // older than half an hour says nothing about now
    expect(hubReadoutView(without(6), null, false, null, JUST_AFTER)!.viewers).toBe('—')
    expect(hubReadoutView(model, null, false, null, JUST_AFTER)!.viewersAt).toBeUndefined()
  })

  it('gives an old newest bar its age, never "Now"', () => {
    const rest = (after: number) => hubReadoutView(model, null, false, null, END + 6 * MIN + after)!.time
    expect(rest(10 * MIN)).toBe('Now')
    expect(rest(11 * MIN)).toBe('11 min ago')
    expect(rest(85 * MIN)).toBe('1h 25m ago')
    expect(rest(50 * 60 * MIN)).toBe('2d ago')
    // a clock behind ours, and a saved copy, which says so
    expect(rest(-5 * MIN)).toBe('Now')
    expect(hubReadoutView(model, null, true, null, END + 90 * MIN)!.time).toBe('Saved')
  })

  it('shows the hovered bar with an ≈ live count over a merged bar', () => {
    const view = hubReadoutView(model, bar(2, 4))!
    expect(view.mode).toBe('hover')
    expect(view.time).toBe(hubCardClockRange(model.data.startMs + 2 * model.bucketMs, model.data.startMs + 4 * model.bucketMs))
    expect(view.chat).toBe('123')
    expect(view.chatPeak).toBeNull()
    expect(view.live).toBe('≈93 live channels')
  })

  it('says a bar without a viewer value is not a full sample', () => {
    expect(hubReadoutView(model, bar(3, 4, { viewers: null }))!.viewers2).toBe('Not a full sample')
  })

  it('marks emote figures that are only a minimum with a leading ≥ (providerCountsLowerBound)', () => {
    const rows = points().map((point, index) => (index === 4 || index === 19 ? { ...point, providerCountsLowerBound: true } : point))
    const lower = buildHubActivitySpModel(rows, 120, { bucketMinutes: 6 })!
    const now = hubReadoutView(lower, null)!
    expect(now.emotes).toBe(`≥${formatHubCardInt(69)}`)
    expect(now.emotesPeak!.value).toBe(`≥${formatHubCardInt(69)}`)
    expect(now.chat).toBe(formatHubCardInt(119))
    expect(hubReadoutView(lower, bar(3, 5))!.emotes).toBe('≥55')
    expect(hubReadoutView(lower, bar(5, 7))!.emotes).toBe('55')
    expect(hubReadoutView(model, null)!.emotes).toBe(formatHubCardInt(69))
  })

  it('says Saved, not Now, at rest on a saved copy (S1, 10-28); the hovered bar keeps its time', () => {
    const saved = hubReadoutView(model, null, true)!
    expect(saved.time).toBe('Saved')
    expect(saved.time2).toBe(hubReadoutView(model, null)!.time2)
    expect(saved.chat).toBe(formatHubCardInt(119))
    expect(hubReadoutView(model, bar(2, 4), true)!.time).toBe(hubReadoutView(model, bar(2, 4))!.time)
  })

  it('names the day on a graph longer than one, and both days of a range that long', () => {
    const at = (day: number, hour: number) => new Date(2026, 9, day, hour).getTime()
    const time = (m: typeof model, startMs: number, endMs: number) => hubReadoutView(m, bar(2, 9, { startMs, endMs }))!.time
    // two hours of data: the clock says enough
    expect(time(model, at(9, 3), at(9, 6))).toBe('3–6 AM')
    const week = buildHubActivitySpModel(points(300), 10080, { bucketMinutes: 6 })!
    expect(time(week, at(9, 3), at(9, 6))).toBe('Oct 9, 3–6 AM')
    expect(time(week, at(9, 5), at(12, 22))).toBe('Oct 9 to Oct 12')
    // midnight to midnight is that one day
    expect(time(week, at(9, 0), at(10, 0))).toBe('Oct 9')
    expect(hubReadoutView(week, null, false, { startMs: at(9, 5), endMs: at(12, 22), bar: null, range: true })!.time).toBe('Oct 9 to Oct 12')
  })

  it('holds the locked bar at rest (R1, 11-01); hover still shows other bars', () => {
    const b = bar(5, 6)
    const locked = { startMs: b.startMs, endMs: b.endMs, bar: b }
    const view = hubReadoutView(model, null, false, locked)!
    expect(view.mode).toBe('lock')
    expect(view.time).toBe(hubCardClockRange(b.startMs, b.endMs))
    expect(view.chat).toBe('123')
    expect(view.chatPeak).toBeNull()
    // A saved copy on screen: the lock still wins at rest.
    expect(hubReadoutView(model, null, true, locked)!.mode).toBe('lock')
    expect(hubReadoutView(model, bar(2, 4), false, locked)!.mode).toBe('hover')
    // Hovering the locked bar itself keeps its mark.
    expect(hubReadoutView(model, bar(5, 6), false, locked)!.mode).toBe('lock')
  })

  it('shows a locked bar the chart did not measure as its time and dashes, never zeros', () => {
    const startMs = model.data.startMs + 3 * model.bucketMs
    const view = hubReadoutView(model, null, false, { startMs, endMs: startMs + model.bucketMs, bar: null })!
    expect(view).toMatchObject({ mode: 'lock', chat: '—', emotes: '—', viewers: '—', live: '', viewers2: 'Not measured' })
    expect(view.time).toBe(hubCardClockRange(startMs, startMs + model.bucketMs))
  })
})

describe('hubHourAgoPct', () => {
  it('compares the newest bar with the one an hour before it', () => {
    // 119 chats a minute now, 109 ten bars back
    expect(hubHourAgoPct(model, 'chat')).toBe(9)
    expect(hubHourAgoPct(model, 'emotes')).toBe(17)
  })

  it('says nothing where an hour ago was not counted, or a bar is longer than an hour', () => {
    const gap = buildHubActivitySpModel(points().filter((_, index) => index !== 9), 120, { bucketMinutes: 6 })!
    expect(hubHourAgoPct(gap, 'chat')).toBeNull()
    expect(hubHourAgoPct({ ...model, bucketMinutes: 180 }, 'chat')).toBeNull()
    // 7 days draws 42-minute bars: no bar stands an hour back, so none is called that
    expect(hubHourAgoPct({ ...model, bucketMinutes: 42 }, 'chat')).toBeNull()
  })

  it('says nothing when Kick was counted at only one of the two times', () => {
    const kick = buildHubActivitySpModel(points().slice(12), 120, { bucketMinutes: 6 })!
    const aligned = { ...kick, data: { ...kick.data, coverage: Array.from(model.data.coverage, (c, i) => (i < 12 ? 2 : c)) } }
    expect(hubHourAgoPct(model, 'chat', aligned)).toBeNull()
    // Kick sends no viewers, so Watching still compares
    expect(hubHourAgoPct(model, 'viewers', aligned)).not.toBeNull()
  })
})

describe('HubActivityReadout', () => {
  beforeEach(() => { vi.useFakeTimers({ now: JUST_AFTER }) })
  afterEach(() => { vi.useRealTimers() })
  const show = (props: Partial<Parameters<typeof HubActivityReadout>[0]> = {}) => {
    const hover = createSpHoverStore()
    const { container } = render(<HubActivityReadout model={model} hover={hover} bars="chat" {...props} />)
    const row = container.querySelector('[data-hub-readout]')!
    return {
      hover,
      row,
      mode: () => row.getAttribute('data-hub-readout-mode'),
      figure: (key: string) => row.querySelector(`[data-k="${key}"] .hn-v`)!.textContent,
      under: (key: string) => row.querySelector(`[data-k="${key}"] .hn-s`)!.textContent,
    }
  }
  const lockOn = (b: SpBar) => ({ startMs: b.startMs, endMs: b.endMs, bar: b })

  it('compares the newest bar with an hour ago, in words a screen reader gets too', () => {
    const { under } = show()
    expect(under('chat')).toBe('▲ up 9% vs an hour ago')
  })

  it('says how many channels Watching adds up, never a change that follows that count', () => {
    expect(show().under('viewers')).toBe('in 109 channels')
    const late = buildHubActivitySpModel(points().map((point, index) => (index === 19 ? { ...point, viewers: Number.NaN } : point)), 120, { bucketMinutes: 6 })!
    const { figure, under } = show({ model: late })
    expect(figure('viewers')).toBe('300,180')
    expect(under('viewers')).toBe(`in 108 channels, ${hubCardClock(model.data.startMs + 18 * model.bucketMs)}`)
  })

  it('keeps the channel count on Watching at any age, over any bar and on a saved copy', () => {
    const { hover, row, under } = show()
    act(() => { vi.advanceTimersByTime(20 * MIN) })
    expect(under('chat')).toBe('22 min ago')
    expect(under('viewers')).toBe('in 109 channels')
    act(() => hover.set({ ...hit(bar(5, 6)), source: 'keyboard' }))
    expect(under('viewers')).toBe('in 95 channels')
    expect(row.querySelector('[aria-atomic]')!.textContent).toContain('301,234 watching in 95 channels')
    act(() => hover.set(hit(bar(2, 4))))
    expect(under('viewers')).toBe('in about 93 channels')
    act(() => hover.set(hit(bar(3, 4, { viewers: null }))))
    expect(under('viewers')).toBe('Not a full sample')
    expect(show({ saved: true }).under('viewers')).toBe('in 109 channels')
    expect(show({ locked: lockOn(bar(5, 6)) }).under('viewers')).toBe('in 95 channels')
  })

  it('ages the newest bar while the page sits open with no new numbers', () => {
    const { under } = show()
    act(() => { vi.advanceTimersByTime(20 * MIN) })
    expect(under('chat')).toBe('22 min ago')
  })

  it('follows the hover store: newest at rest, the bar under the cursor, newest again on leave', () => {
    const { hover, mode, figure, under } = show()
    const b = bar(5, 6)
    expect(mode()).toBe('now')
    expect(figure('chat')).toBe('119')
    act(() => hover.set(hit(b)))
    expect(mode()).toBe('hover')
    expect(figure('chat')).toBe('123')
    expect(figure('viewers')).toBe('301,234')
    expect(under('chat')).toBe(hubCardClockRange(b.startMs, b.endMs))
    act(() => hover.set(null))
    expect(mode()).toBe('now')
  })

  it('holds the locked bar at rest and returns to it when the hover leaves', () => {
    const b = bar(5, 6)
    const { hover, mode, under } = show({ locked: lockOn(b) })
    expect(mode()).toBe('lock')
    expect(under('chat')).toBe(hubCardClockRange(b.startMs, b.endMs))
    act(() => hover.set(hit(bar(2, 3))))
    expect(mode()).toBe('hover')
    act(() => hover.set(null))
    expect(mode()).toBe('lock')
  })

  it('reads a bar out for the keyboard cursor only, never for the pointer or a locked bar', () => {
    const { hover, row } = show({ locked: lockOn(bar(5, 6)) })
    const live = row.querySelector('[aria-atomic]')!
    expect(live.getAttribute('aria-live')).toBe('off')
    expect(live.textContent).toBe('')
    act(() => hover.set(hit(bar(2, 3))))
    expect(live.getAttribute('aria-live')).toBe('off')
    act(() => hover.set({ ...hit(bar(2, 3)), source: 'keyboard' }))
    expect(live.getAttribute('aria-live')).toBe('polite')
    expect(live.textContent).toContain('123 chat a minute')
  })

  it('says a saved copy is saved, not a change against an hour ago', () => {
    expect(show({ saved: true }).under('chat')).toMatch(/^saved, /)
  })

  it('each number puts its own bars on the graph; Kick alone has no Watching', () => {
    const onBars = vi.fn()
    const { row } = show({ onBars })
    expect(row.querySelector('[data-k="chat"]')!.getAttribute('aria-pressed')).toBe('true')
    ;(row.querySelector('[data-k="emotes"]') as HTMLButtonElement).click()
    expect(onBars).toHaveBeenCalledWith('emotes')
    const alone = show({ noViewers: true })
    expect((alone.row.querySelector('[data-k="viewers"]') as HTMLButtonElement).disabled).toBe(true)
    expect(alone.figure('viewers')).toBe('—')
    expect(alone.under('viewers')).toBe('Twitch only')
  })

  it('reads against the usual while that line is up', () => {
    const usual = new Float64Array(model.data.chat.length).fill(100)
    const { under } = show({ usual })
    expect(under('chat')).toBe('19% above usual')
    expect(under('emotes')).toContain('vs an hour ago')
    const watched = new Float64Array(model.data.chat.length).fill(model.latest!.viewers! * 2)
    expect(show({ usual: watched, bars: 'viewers' }).under('viewers')).toBe('in 109 channels, 50% below usual')
    // a saved copy says its age, not a comparison with now's usual
    expect(show({ usual, saved: true }).under('chat')).toMatch(/^saved, /)
  })

  it('says when the bar being read has no Kick count', () => {
    const kick = { ...model, data: { ...model.data, coverage: Array.from(model.data.coverage, (c, i) => (i < 4 ? 2 : c)) } }
    const { hover, row } = show({ kick })
    act(() => hover.set(hit(bar(2, 3))))
    expect(row.querySelector('.hub-nums-note')!.textContent).toBe('Kick was not counted here')
    act(() => hover.set(hit(bar(6, 7))))
    expect(row.querySelector('.hub-nums-note')).toBeNull()
  })
})
