import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsMinuteRollup, ChannelUsual } from '../../apiTypes.ts'
import { ChannelUsualPending, StreamWidgets, aheadOfUsual, halfHours, louderThanUsual, streamMinutes } from './StreamWidgets.tsx'
import { buildSessionChartModel } from './sessionSpChartModel.ts'

const START = Date.UTC(2026, 6, 16, 18)
const KEY = '7tv:e1:Wave'

/** One made-up minute per entry; null is a minute whose chat was not read, undefined is no row at all. */
function modelOf(chat: (number | null | undefined)[]) {
  const rollups = chat.flatMap((v, m): AnalyticsMinuteRollup[] => (v === undefined ? [] : [{
    minuteTs: new Date(START + m * 60_000).toISOString(),
    viewerAvg: 100,
    viewerSamples: 1,
    ...(v == null
      ? { chatCount: undefined, signalObservations: { chat: { state: 'missing' } } }
      : { chatCount: v, totalEmoteCount: 1, emotes: { [KEY]: 1 } }),
  } as unknown as AnalyticsMinuteRollup]))
  return buildSessionChartModel({ rollups, streamStartedAt: new Date(START).toISOString() })!
}

function usualOf(over: Partial<ChannelUsual> = {}): ChannelUsual {
  return {
    channel: 'made_up', state: 'ready', windowDays: 30, streams: 12, chatPerMinute: 10, slotMinutes: 10,
    slots: Array.from({ length: 12 }, () => ({ chatPerMinute: 10, streams: 12 })),
    ...over,
  } as ChannelUsual
}

const flat = (n: number, v = 20) => Array.from({ length: n }, () => v as number | null | undefined)
const minutesOf = (chat: (number | null | undefined)[]) => streamMinutes(modelOf(chat), START + 1e9)
const topEmotes = [{ key: KEY, name: 'Wave', provider: '7tv', count: 9, imageUrl: 'https://cdn.7tv.app/emote/e1/1x.webp' }] as never

function show(chat: (number | null | undefined)[], usual: ChannelUsual | null | undefined, pending = false) {
  const onZoom = vi.fn()
  vi.setSystemTime(START + chat.length * 60_000)
  const view = render(
    <ChannelUsualPending.Provider value={pending}>
      <StreamWidgets model={modelOf(chat)} usual={usual} topEmotes={topEmotes} onZoom={onZoom} />
    </ChannelUsualPending.Provider>,
  )
  return { ...view, onZoom, text: () => view.container.textContent ?? '' }
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(START + 1e9) })
afterEach(() => { cleanup(); vi.useRealTimers() })

it('stops saying now once minutes stop arriving', () => {
  const { text } = show(flat(95), usualOf())
  expect(text()).toContain('Now')
  expect(text()).toContain('by now')
  expect(text()).toContain('2.0×its usual chat')
  act(() => { vi.advanceTimersByTime(12 * 60_000) })
  expect(text()).not.toContain('Now')
  expect(text()).toContain('by 1:35')
  expect(text()).toContain('no chat read just now')
})

describe('the figures', () => {
  it('leaves out a minute whose chat was not read and keeps a measured 0', () => {
    expect(minutesOf([5, null, 0, undefined, 7])).toMatchObject({ chat: [5, null, 0, null, 7], recorded: 3 })
  })

  it('counts a measured 0 with no viewers, which the chart does not plot, also after the last plotted minute', () => {
    const row = (m: number, over: object) => ({ minuteTs: new Date(START + m * 60_000).toISOString(), chatCount: 0, ...over }) as AnalyticsMinuteRollup
    const rows = [row(0, { chatCount: 6 }), row(1, {}), row(2, { chatCount: undefined }), row(3, { chatCount: 3 }), row(4, {}), row(5, { missing: true }), row(6, {})]
    const model = buildSessionChartModel({ rollups: rows, streamStartedAt: new Date(START).toISOString() })!
    expect(streamMinutes(model, START + 7 * 60_000, rows)).toMatchObject({ chat: [6, 0, null, 3, 0, null, 0], recorded: 5 })
  })

  it('leaves out the minute still being counted', () => {
    expect(streamMinutes(modelOf([5, 6, 7]), START + 2.5 * 60_000).chat).toEqual([5, 6])
  })

  it('compares the last three recorded minutes with usual, and says nothing when none is recent', () => {
    expect(louderThanUsual([1, 10, 20, null, 30], 10)).toBe(2)
    expect(louderThanUsual([10, 0, 0, 0], 10)).toBe(0)
    expect(louderThanUsual([50, ...Array(10).fill(null)], 10)).toBeNull()
  })

  it('takes each half hour’s busiest recorded minute, and none for a half hour with no chat read', () => {
    const chat = [...flat(30, 10), ...Array(30).fill(null), ...flat(30, 0), ...flat(5, 40)]
    const cells = halfHours(minutesOf(chat), 10)
    expect(cells.map(c => c.from)).toEqual([-90, -60, -30, 0, 30, 60, 90])
    expect(cells.map(c => c.x)).toEqual([null, null, null, 1, null, 0, 4])
    expect(cells[3]!.emote).toBe('7tv:wave')
    expect(cells[4]!.emote).toBeNull()
  })

  it('adds up both sides over the same recorded minutes only', () => {
    const sums = aheadOfUsual([...flat(20, 20), ...Array(20).fill(null), ...flat(20, 20)] as (number | null)[], usualOf())!
    expect([sums.me.at(-1), sums.us.at(-1), sums.cut]).toEqual([800, 400, false])
  })

  it('reads each minute against its own slot', () => {
    const slots = [10, 20, 30, 40].map(chatPerMinute => ({ chatPerMinute, streams: 3 }))
    expect(aheadOfUsual(flat(40, 1) as number[], usualOf({ slots }))!.us.at(-1)).toBe(1000)
  })

  it('stops where usual ends, and compares nothing under 30 shared minutes', () => {
    const slots = Array.from({ length: 4 }, () => ({ chatPerMinute: 10, streams: 3 }))
    const sums = aheadOfUsual(flat(90) as number[], usualOf({ slots }))!
    expect([sums.me.length, sums.cut]).toEqual([40, true])
    expect(aheadOfUsual(flat(90) as number[], usualOf({ slots: slots.slice(0, 2) }))).toBeNull()
    expect(aheadOfUsual(flat(90) as number[], usualOf({ slots: [] }))).toBeNull()
  })
})

describe('StreamWidgets', () => {
  it('shows all three with what usual is from', () => {
    const { text } = show(flat(90), usualOf())
    expect(screen.getByRole('region', { name: 'This stream against usual' })).toBeTruthy()
    expect(text()).toContain('2.0×its usual chat')
    expect(text()).toContain('100% more chat than usual by now.')
    expect(text()).toContain('Usual is from 12 of this channel’s earlier streams, past 30 days.')
    expect(text()).not.toContain('left out')
    expect(text()).not.toContain('stops at')
  })

  it('takes the streams and days from the reply', () => {
    expect(show(flat(90), usualOf({ streams: 3, windowDays: 14 })).text()).toContain('from 3 of this channel’s earlier streams, past 14 days.')
  })

  it.each([
    ['not enough history', { channel: 'made_up', state: 'not_enough', windowDays: 30, streams: 1 } as ChannelUsual],
    ['no reply', null],
    ['nothing passed', undefined],
  ])('renders nothing with %s', (_why, usual) => {
    expect(show(flat(90), usual).container.innerHTML).toBe('')
  })

  it('renders nothing under 30 recorded minutes, whatever the clock says', () => {
    expect(show(flat(29), usualOf()).container.innerHTML).toBe('')
    cleanup()
    expect(show([...flat(29), ...Array(60).fill(null)], usualOf()).container.innerHTML).toBe('')
    cleanup()
    expect(show(flat(29), null, true).container.innerHTML).toBe('')
  })

  it('holds its space while the read is out, with nothing for a screen reader', () => {
    const { container } = show(flat(90), null, true)
    expect(container.querySelector('.swg-wait')!.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelectorAll('figure')).toHaveLength(3)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('names each half hour, disables one with no chat read and zooms to the one picked', () => {
    const { onZoom, text } = show([...flat(30, 10), ...Array(30).fill(null), ...flat(20, 0)], usualOf())
    fireEvent.click(screen.getByRole('button', { name: '0:00, busiest minute 1.0× usual, top emote Wave. Zoom the graph here' }))
    expect(onZoom).toHaveBeenCalledWith(START, START + 30 * 60_000)
    const gap = screen.getByRole('button', { name: '0:30, no chat read' }) as HTMLButtonElement
    expect([gap.disabled, gap.querySelector('b')!.textContent]).toEqual([true, '–'])
    const quiet = screen.getByRole('button', { name: /^Now, since 1:00, busiest minute 0× usual/ })
    expect(quiet.querySelector('b')!.textContent).toBe('0×')
    expect(text()).toContain('Minutes with no chat read are left out.')
  })

  it('says where usual ends', () => {
    const { text } = show(flat(90), usualOf({ slots: Array.from({ length: 4 }, () => ({ chatPerMinute: 10, streams: 3 })) }))
    expect(text()).toContain('100% more chat than usual by 0:40.')
    expect(text()).toContain('Ahead of usual stops at 0:40: there is no usual past that.')
  })

  it('keeps the other two when nothing can be compared minute by minute', () => {
    const { text } = show(flat(90), usualOf({ slots: [] }))
    expect(text()).toContain('Not enough matching minutes to compare.')
    expect(screen.queryByRole('slider')).toBeNull()
    expect(text()).toContain('2.0×')
  })

  it('reads any minute from the keyboard', () => {
    show([...flat(60, 5), ...flat(60, 35)], usualOf())
    const slider = screen.getByRole('slider', { name: 'Compare at another minute' })
    expect(slider.getAttribute('aria-valuetext')).toBe('100% more chat than usual by now. This stream 2.4K messages, usual 1.2K')
    fireEvent.keyDown(slider, { key: 'Home' })
    expect(slider.getAttribute('aria-valuetext')).toBe('50% less chat than usual at 0:00. This stream 5 messages, usual 10')
    fireEvent.keyDown(slider, { key: 'PageUp' })
    expect(slider.getAttribute('aria-valuenow')).toBe('30')
    fireEvent.keyDown(slider, { key: 'End' })
    expect(slider.getAttribute('aria-valuetext')).toContain('by now')
  })
})
