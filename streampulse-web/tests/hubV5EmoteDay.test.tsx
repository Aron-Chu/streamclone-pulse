/**
 * The day in emotes on the Emotes page: the model that sums the map's own counts into clock hours by provider
 * (hubV5EmoteDayModel), and the strip that shows an hour on the map, steps through the day, and rises once.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useCallback, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EmoteMapRange } from '../src/ui/components/hub/v5/HubV5EmoteMap'
import { DAY_CAPTION, DAY_NO_COUNTS, DAY_NO_HOURS, DAY_PLAY, DAY_STOP, DAY_UNAVAILABLE, HubV5EmoteDay } from '../src/ui/components/hub/v5/HubV5EmoteDay'
import {
  DAY_STAGGER_MS, DAY_STEP_MS, dayBackLabel, dayHourLabel, dayHourWords, dayLabelStep, dayProvider, dayRiseDelay, dayStatus, emoteDayHours,
} from '../src/ui/components/hub/v5/hubV5EmoteDayModel'
import type { HubEmoteMapData } from '../src/ui/components/hub/v5/hubV5EmoteMapModel'
import { hubClockRange } from '../src/ui/components/hub/v5/hubV5Model'

/** On the viewer's own clock, as the strip is: 10 Dec 2026 at h:m. */
const at = (h: number, m = 0) => new Date(2026, 11, 10, h, m).getTime()

type Series = { prov: string; points: [number, number][] }
function mapData(t0: number, t1: number, series: readonly Series[], bucketMinutes = 6): HubEmoteMapData {
  return {
    t0, t1, bucketMinutes, windowLabel: '24 h',
    emotes: series.map((s, i) => ({ id: `e${i}`, prov: s.prov, series: s.points.map(([t, c]) => ({ t, c })) })),
  } as unknown as HubEmoteMapData
}

/** 00:30 to 03:15: the first whole hour starts at 1:00, the last ends at 3:00. */
const SAMPLE = mapData(at(0, 30), at(3, 15), [
  { prov: 'twitch', points: [[at(0, 36), 50], [at(1, 0), 5], [at(1, 30), 7], [at(2, 12), 3], [at(3, 0), 40]] },
  { prov: '7tv', points: [[at(1, 6), 4]] },
  { prov: 'ffz', points: [[at(2, 54), 1]] },
  { prov: 'kick', points: [[at(2, 0), 2]] },
])

describe('emoteDayHours', () => {
  it('sums each whole clock hour’s counts by provider, leaving out the part-hours at either end', () => {
    const hours = emoteDayHours(SAMPLE)
    expect(hours.map((h) => [h.from, h.to])).toEqual([[at(1), at(2)], [at(2), at(3)]])
    expect(hours[0]).toMatchObject({ total: 16, by: { twitch: 12, seventv: 4, bttv: 0, ffz: 0, other: 0 } })
    expect(hours[1]).toMatchObject({ total: 6, by: { twitch: 3, seventv: 0, bttv: 0, ffz: 1, other: 2 } })
  })

  it('has no hours without data, without a whole hour, or with intervals longer than an hour', () => {
    expect(emoteDayHours(null)).toEqual([])
    expect(emoteDayHours(mapData(at(0, 30), at(1, 45), []))).toEqual([])
    expect(emoteDayHours(mapData(at(0), at(6), [], 120))).toEqual([])
    expect(emoteDayHours(mapData(at(0), at(3), []))).toHaveLength(3)
  })

  it('reads 7TV either way the hub spells it, and anything else as other', () => {
    expect(['twitch', 'Twitch', '7tv', 'seventv', 'bttv', 'ffz', 'kick'].map(dayProvider)).toEqual(['twitch', 'twitch', 'seventv', 'seventv', 'bttv', 'ffz', 'other'])
  })
})

describe('the strip’s words', () => {
  it('labels an hour on the hub’s clock without its zero minute, every third hour', () => {
    expect(dayHourLabel(at(14))).toBe('2 PM')
    expect(dayHourLabel(at(0))).toBe('12 AM')
    expect([at(0), at(3), at(6), at(7), at(9), at(12)].map(dayLabelStep)).toEqual([6, 3, 6, 0, 3, 6])
  })

  it('says what the map shows, and how to get the whole window back', () => {
    expect(dayStatus(null, '24 h')).toBe('Showing the last 24 h')
    expect(dayStatus({ from: at(14), to: at(15) }, '24 h')).toBe(`Showing ${hubClockRange(at(14), at(15))}`)
    expect(dayBackLabel('24 h')).toBe('Back to 24 h')
  })

  it('names an hour’s floor and its mix for screen readers', () => {
    const [first, second] = emoteDayHours(SAMPLE)
    expect(dayHourWords(first!)).toBe(`${hubClockRange(at(1), at(2))}: at least 16 uses. Twitch 75%, 7TV 25%`)
    expect(dayHourWords(second!)).toBe(`${hubClockRange(at(2), at(3))}: at least 6 uses. Twitch 50%, FFZ 17%, other 33%`)
    expect(dayHourWords({ ...second!, total: 0 })).toBe(`${hubClockRange(at(2), at(3))}: no emote counts`)
    expect(dayHourWords({ from: at(1), to: at(2), total: 1000, by: { twitch: 996, seventv: 4, bttv: 0, ffz: 0, other: 0 } }))
      .toBe(`${hubClockRange(at(1), at(2))}: at least 1,000 uses. Twitch 100%, 7TV <1%`)
  })

  it('staggers the rise by at most its cap across the whole strip', () => {
    expect(dayRiseDelay(0, 24)).toBe(0)
    expect(dayRiseDelay(23, 24)).toBeLessThanOrEqual(DAY_STAGGER_MS)
    expect(dayRiseDelay(3, 4)).toBe(42)
    expect(dayRiseDelay(0, 1)).toBe(0)
  })
})

/** Four whole hours, 1:00 to 5:00, the third with nothing in it. */
const DAY = mapData(at(1), at(5), [
  { prov: 'twitch', points: [[at(1), 30], [at(2), 20], [at(4), 10]] },
  { prov: 'seventv', points: [[at(1, 30), 10], [at(4, 30), 10]] },
])

describe('HubV5EmoteDay', () => {
  let seen: ((on: boolean) => void) | null = null

  beforeEach(() => {
    // the strip is on screen as soon as it is watched; a test can take it off again
    seen = null
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private readonly cb: IntersectionObserverCallback) {}
      observe(el: Element) {
        seen = (on) => this.cb([{ isIntersecting: on, intersectionRatio: on ? 1 : 0, target: el } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver)
        seen(true)
      }
      unobserve() {}
      disconnect() {}
      takeRecords() { return [] }
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const strip = () => document.querySelector<HTMLElement>('#day')!
  const bars = () => [...strip().querySelectorAll<HTMLButtonElement>('.hv5-day-b')]
  const status = () => strip().querySelector('.hv5-day-status')!.textContent
  const play = () => strip().querySelector<HTMLButtonElement>('.hv5-day-play')!
  const back = () => within(strip()).queryByRole('button', { name: 'Back to 24 h' })

  /** The page's part: it holds the hour shown and hands it back as `pinned`. */
  function Page({ data, spy, slot }: { data: HubEmoteMapData | null; spy: (range: EmoteMapRange | null) => void; slot?: HTMLElement }) {
    const [range, setRange] = useState<EmoteMapRange | null>(null)
    const onPin = useCallback((r: EmoteMapRange | null) => {
      spy(r)
      setRange(r)
    }, [spy])
    return <HubV5EmoteDay data={data} pinned={range?.from ?? null} onPin={onPin} barSlot={slot} />
  }

  /** The map's place for the hour bar (HubV5EmoteMap's hourSlot), outside the strip. */
  function mapSlot() {
    const slot = document.createElement('div')
    document.body.append(slot)
    return slot
  }
  const pin = (slot: HTMLElement) => slot.querySelector<HTMLElement>('.hv5-day-pin')

  it('pins a small hour bar to the map while it plays, and only then', () => {
    vi.useFakeTimers()
    const slot = mapSlot()
    render(<Page data={DAY} spy={vi.fn()} slot={slot} />)
    expect(pin(slot)).toBeNull()
    fireEvent.click(play())
    expect(strip().contains(pin(slot))).toBe(false)
    expect(pin(slot)!.querySelector('.hv5-day-pin-t')!.textContent).toBe(hubClockRange(at(1), at(2)))
    // how far through the day: one hour of four
    expect(pin(slot)!.querySelector<HTMLElement>('.hv5-day-pin-tr i')!.style.getPropertyValue('--p')).toBe('0.25')
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(pin(slot)!.querySelector('.hv5-day-pin-t')!.textContent).toBe(hubClockRange(at(2), at(3)))
    expect(pin(slot)!.querySelector<HTMLElement>('.hv5-day-pin-tr i')!.style.getPropertyValue('--p')).toBe('0.5')
    // Stop takes it away, though the hour stays on the map
    fireEvent.click(play())
    expect(pin(slot)).toBeNull()
    expect(status()).toBe(`Showing ${hubClockRange(at(2), at(3))}`)
    // a picked hour is not a play: no bar
    fireEvent.click(bars()[0]!)
    expect(pin(slot)).toBeNull()
    // the last hour gets its bar, the track full, for one step; then the day played out takes it away too
    fireEvent.click(play())
    for (let i = 0; i < 3; i += 1) act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(pin(slot)!.querySelector('.hv5-day-pin-t')!.textContent).toBe(hubClockRange(at(4), at(5)))
    expect(pin(slot)!.querySelector<HTMLElement>('.hv5-day-pin-tr i')!.style.getPropertyValue('--p')).toBe('1')
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(play().textContent).toBe(DAY_PLAY)
    expect(status()).toBe(`Showing ${hubClockRange(at(4), at(5))}`)
    expect(pin(slot)).toBeNull()
    slot.remove()
  })

  it('plays on while its hour bar is on screen though the strip is not, and waits when neither is', () => {
    vi.useFakeTimers()
    // one switch per watched element: the strip and the hour bar each come and go on their own
    const watched = new Map<Element, (on: boolean) => void>()
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private readonly cb: IntersectionObserverCallback) {}
      observe(el: Element) {
        const on = (is: boolean) => this.cb([{ isIntersecting: is, intersectionRatio: is ? 1 : 0, target: el } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver)
        watched.set(el, on)
        on(true)
      }
      unobserve() {}
      disconnect() {}
      takeRecords() { return [] }
    })
    const slot = mapSlot()
    const spy = vi.fn()
    render(<Page data={DAY} spy={spy} slot={slot} />)
    fireEvent.click(play())
    // scrolled up to the map: the strip is off screen, its bar on the map is not
    act(() => watched.get(strip())!(false))
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(2) }))
    // past the map too: it waits
    act(() => watched.get(pin(slot)!)!(false))
    act(() => vi.advanceTimersByTime(DAY_STEP_MS * 3))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(2) }))
    expect(play().textContent).toBe(DAY_STOP)
    act(() => watched.get(pin(slot)!)!(true))
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(3) }))
    slot.remove()
  })

  it('draws one bar per hour, stacked by provider, its height its uses against the busiest hour', () => {
    render(<Page data={DAY} spy={vi.fn()} />)
    expect(within(strip()).getByRole('heading', { level: 2, name: 'The day in emotes' })).toBeTruthy()
    expect(strip().querySelector('.hv5-day-cap')!.textContent).toBe(DAY_CAPTION)
    expect(within(strip()).getByRole('toolbar', { name: 'Hours' })).toBeTruthy()
    expect(bars()).toHaveLength(4)
    const stacks = bars().map((b) => b.querySelector<HTMLElement>('.hv5-day-stk')!)
    expect(stacks.map((s) => s.style.height)).toEqual(['100%', '50%', '0%', '50%'])
    expect([...stacks[0]!.querySelectorAll('i')].map((i) => [i.getAttribute('data-prov'), i.style.height])).toEqual([['twitch', '75%'], ['seventv', '25%']])
    expect(stacks[2]!.hasAttribute('data-empty')).toBe(true)
    expect(bars()[0]!.getAttribute('aria-label')).toBe(`${hubClockRange(at(1), at(2))}: at least 40 uses. Twitch 75%, 7TV 25%`)
    expect(status()).toBe('Showing the last 24 h')
    expect(back()).toBeNull()
    // one tab stop: the newest hour until another is focused
    expect(bars().map((b) => b.tabIndex)).toEqual([-1, -1, -1, 0])
  })

  it('shows a picked hour on the map, then the whole window again', () => {
    const spy = vi.fn()
    render(<Page data={DAY} spy={spy} />)
    fireEvent.click(bars()[1]!)
    expect(spy).toHaveBeenLastCalledWith({ from: at(2), to: at(3), label: hubClockRange(at(2), at(3)) })
    expect(status()).toBe(`Showing ${hubClockRange(at(2), at(3))}`)
    expect(bars()[1]!.getAttribute('aria-pressed')).toBe('true')
    expect(strip().hasAttribute('data-shown')).toBe(true)
    // the same hour again lets go of it
    fireEvent.click(bars()[1]!)
    expect(spy).toHaveBeenLastCalledWith(null)
    expect(status()).toBe('Showing the last 24 h')
    // Back does the same, and hands focus to Play beside it
    fireEvent.click(bars()[3]!)
    fireEvent.click(back()!)
    expect(spy).toHaveBeenLastCalledWith(null)
    expect(back()).toBeNull()
    expect(document.activeElement).toBe(play())
  })

  it('moves between hours with the arrow keys, and while an hour is shown the map follows', () => {
    const spy = vi.fn()
    render(<Page data={DAY} spy={spy} />)
    act(() => bars()[3]!.focus())
    fireEvent.keyDown(bars()[3]!, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(bars()[2])
    expect(bars().map((b) => b.tabIndex)).toEqual([-1, -1, 0, -1])
    expect(spy).not.toHaveBeenCalled()
    fireEvent.keyDown(bars()[2]!, { key: 'Home' })
    expect(document.activeElement).toBe(bars()[0])
    fireEvent.click(bars()[0]!)
    fireEvent.keyDown(bars()[0]!, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(bars()[1])
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(2), to: at(3) }))
    fireEvent.keyDown(bars()[1]!, { key: 'End' })
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(4), to: at(5) }))
    // past either end it stays put
    fireEvent.keyDown(bars()[3]!, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(bars()[3])
  })

  it('plays the day an hour a step, oldest first, and stops on the last hour with Back beside it', () => {
    vi.useFakeTimers()
    const spy = vi.fn()
    render(<Page data={DAY} spy={spy} />)
    fireEvent.click(play())
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(1) }))
    expect(play().textContent).toBe(DAY_STOP)
    // quiet while playing: a step every 1.2 s would talk over itself
    expect(strip().querySelector('.hv5-day-status')!.getAttribute('aria-live')).toBe('off')
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(2) }))
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(4), to: at(5) }))
    // it stays on the last hour one step, then stops
    expect(play().textContent).toBe(DAY_STOP)
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(4), to: at(5) }))
    expect(play().textContent).toBe(DAY_PLAY)
    expect(back()).toBeTruthy()
    expect(status()).toBe(`Showing ${hubClockRange(at(4), at(5))}`)
    expect(strip().querySelector('.hv5-day-status')!.getAttribute('aria-live')).toBe('polite')
    const calls = spy.mock.calls.length
    act(() => vi.advanceTimersByTime(DAY_STEP_MS * 3))
    expect(spy).toHaveBeenCalledTimes(calls)
  })

  it('stops when asked, and when an hour is picked', () => {
    vi.useFakeTimers()
    const spy = vi.fn()
    render(<Page data={DAY} spy={spy} />)
    fireEvent.click(play())
    fireEvent.click(play())
    expect(play().textContent).toBe(DAY_PLAY)
    act(() => vi.advanceTimersByTime(DAY_STEP_MS * 2))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(1) }))
    fireEvent.click(play())
    fireEvent.click(bars()[2]!)
    expect(play().textContent).toBe(DAY_PLAY)
    act(() => vi.advanceTimersByTime(DAY_STEP_MS * 2))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(3) }))
  })

  it('waits while the tab is hidden or the strip is off screen', () => {
    vi.useFakeTimers()
    const spy = vi.fn()
    render(<Page data={DAY} spy={spy} />)
    fireEvent.click(play())
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    act(() => vi.advanceTimersByTime(DAY_STEP_MS * 3))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(1) }))
    hidden.mockReturnValue(false)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(2) }))
    act(() => seen!(false))
    act(() => vi.advanceTimersByTime(DAY_STEP_MS * 3))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(2) }))
    expect(play().textContent).toBe(DAY_STOP)
    act(() => seen!(true))
    act(() => vi.advanceTimersByTime(DAY_STEP_MS))
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: at(3) }))
  })

  it('goes back to the whole window when the hour shown leaves it', () => {
    const spy = vi.fn()
    const view = render(<Page data={DAY} spy={spy} />)
    fireEvent.click(bars()[0]!)
    // a newer hour closed: the window now starts at 2:00
    view.rerender(<Page data={mapData(at(2), at(6), [{ prov: 'twitch', points: [[at(5), 5]] }])} spy={spy} />)
    expect(spy).toHaveBeenLastCalledWith(null)
    expect(status()).toBe('Showing the last 24 h')
  })

  it('rises once when first seen, never again on a poll, and not at all with reduced motion', () => {
    vi.useFakeTimers()
    const view = render(<Page data={DAY} spy={vi.fn()} />)
    expect(strip().getAttribute('data-rise')).toBe('run')
    act(() => vi.advanceTimersByTime(1000))
    expect(strip().getAttribute('data-rise')).toBe('done')
    view.rerender(<Page data={mapData(at(1), at(5), [{ prov: 'twitch', points: [[at(1), 5]] }])} spy={vi.fn()} />)
    expect(strip().getAttribute('data-rise')).toBe('done')
    cleanup()
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('reduce'), media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }))
    render(<Page data={DAY} spy={vi.fn()} />)
    expect(strip().getAttribute('data-rise')).toBe('done')
  })

  it('waits at the foot until it is on screen', () => {
    vi.stubGlobal('IntersectionObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() { return [] }
    })
    render(<Page data={DAY} spy={vi.fn()} />)
    expect(strip().getAttribute('data-rise')).toBe('wait')
  })

  it('keeps its place while the hub read runs, then says unavailable, empty or too short', () => {
    const view = render(<HubV5EmoteDay data={null} loading pinned={null} onPin={() => {}} />)
    expect(strip().getAttribute('aria-busy')).toBe('true')
    expect(strip().querySelector('.hv5-day-skel')).toBeTruthy()
    expect(strip().querySelector('.hv5-day-cap')).toBeTruthy()
    expect(within(strip()).queryByRole('button')).toBeNull()
    view.rerender(<HubV5EmoteDay data={null} unavailable pinned={null} onPin={() => {}} />)
    expect(screen.getByText(DAY_UNAVAILABLE)).toBeTruthy()
    // an empty line says enough on its own: no caption over nothing
    expect(strip().querySelector('.hv5-day-cap')).toBeNull()
    view.rerender(<HubV5EmoteDay data={null} pinned={null} onPin={() => {}} />)
    expect(screen.getByText(DAY_NO_COUNTS)).toBeTruthy()
    view.rerender(<HubV5EmoteDay data={mapData(at(1, 10), at(1, 50), [])} pinned={null} onPin={() => {}} />)
    expect(screen.getByText(DAY_NO_HOURS)).toBeTruthy()
    expect(status()).toBe('')
    expect(within(strip()).queryByRole('button')).toBeNull()
  })
})
