import { act, fireEvent, render } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { normalizePublicHub, type HubActivityPoint, type HubKickActivity } from '../src/lib/publicHub'
import { getHubBucketSelectionSnapshot, resetHubBucketSelectionForTests } from '../src/lib/hubBucketSelection'
import { hubCardClockRange } from '../src/lib/hubBucketCardModel'
import { kickGapWords } from '../src/ui/components/hub/HubActivityKey'
import { hubKickOnGrid } from '../src/ui/components/hub/hubKickSeries'
import {
  HubActivityChart,
  hubActivityAriaLabel,
  hubActivityHeading,
  hubActivityTip,
  hubNavigatorPresets,
  hubSpanLabel,
  viewerTrendDisplayValues,
} from '../src/ui/components/hub/HubActivityChartV5'

const MIN = 60_000
/** A clock-aligned bucket end, so the grid starts on a 6-minute boundary. */
const END = Date.UTC(2026, 9, 13, 18, 0, 0)
/** jsdom has no layout: give every element a 1600 px box (plot 1532 px at the 68 px tick column). */
const BOX_WIDTH = 1600

function day(more: (index: number) => Partial<HubActivityPoint> = () => ({})): HubActivityPoint[] {
  return Array.from({ length: 240 }, (_, index) => ({
    t: END - (239 - index) * 6 * MIN,
    chat: (100 + ((index * 37) % 200)) * 6,
    emotes: (40 + ((index * 13) % 80)) * 6,
    seventv: (20 + ((index * 7) % 20)) * 6,
    viewers: 200_000 + index * 100,
    hasChatRollup: true,
    hasViewerRollup: true,
    bucketComplete: true,
    viewerCoverage: 'complete',
    viewerContributors: 80,
    viewerExpectedContributors: 100,
    ...more(index),
  }))
}

let clientWidth: PropertyDescriptor | undefined
beforeAll(() => {
  clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => BOX_WIDTH })
})
afterAll(() => {
  if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth)
})
afterEach(() => {
  resetHubBucketSelectionForTests()
  vi.useRealTimers()
})

const draw24 = (props: Partial<Parameters<typeof HubActivityChart>[0]> = {}) =>
  render(<HubActivityChart points={day()} windowMinutes={1440} channelCount={100} bucketMinutes={6} {...props} />)
const numbers = (container: HTMLElement) => [...container.querySelectorAll<HTMLButtonElement>('[data-hub-readout] button.hub-num')]
const number = (container: HTMLElement, key: string) => container.querySelector<HTMLButtonElement>(`[data-hub-readout] button[data-k="${key}"]`)!

describe('HubActivityChart: the d3 activity card on SpChart', () => {
  it('heads the card, and the three numbers choose what the bars show', () => {
    const { container } = draw24()
    const title = container.querySelector('h2')!
    expect(title.textContent).toBe('Activity')
    expect(title.getAttribute('aria-label')).toBe('Activity · last 24 h')
    expect(numbers(container).map((number) => number.querySelector('.hn-n')!.textContent)).toEqual(['Chat a minute', 'Emotes a minute', 'Watching'])
    expect(numbers(container).map((number) => number.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false'])
    expect(container.querySelector('button.hub-tip')!.getAttribute('aria-label')).toBe('About this chart')
  })

  it('follows the window in the heading and the chart label', () => {
    expect(hubActivityHeading(30)).toBe('Activity · last 30 min')
    expect(hubActivityHeading(1440)).toBe('Activity · last 24 h')
    expect(hubActivityHeading(10080)).toBe('Activity · last 7 days')
    expect(hubActivityAriaLabel(1440)).toBe('Activity, last 24 hours. Arrow keys move the cursor, plus and minus zoom, 0 resets, Enter selects a bucket. With a card open, left and right step; Escape closes.')
    expect(hubActivityTip(6, 1)).toBe('Counts only the channels we track. Each bar covers 6 minutes.')
    expect(hubActivityTip(6, 3)).toBe('Counts only the channels we track. Each bar covers 18 minutes.')
    expect(hubSpanLabel(42)).toBe('42 min')
    expect(hubSpanLabel(120)).toBe('2 h')
    expect(hubSpanLabel(150)).toBe('2h 30m')
  })

  it('breaks the Watching line where viewers were not counted, and draws no peak caps', () => {
    const line = (points: HubActivityPoint[]) => {
      const view = draw24({ points })
      const d = view.container.querySelector('svg[data-bench-plot] .spc-line-overlay path')!.getAttribute('d')!
      expect(view.container.querySelectorAll('svg[data-bench-plot] [class*="peak"], svg[data-bench-plot] [class*="cap"]')).toHaveLength(0)
      view.unmount()
      return d.match(/M/g)!.length
    }
    expect(line(day())).toBe(1)
    expect(line(day((index) => (index >= 100 && index < 110 ? { viewers: 0, viewerCoverage: undefined, hasViewerRollup: false } : {})))).toBe(2)
  })

  it('shows the window seg only with a range control', () => {
    const { container, rerender } = render(<HubActivityChart points={day()} windowMinutes={1440} channelCount={100} bucketMinutes={6} />)
    expect(container.querySelector('[data-hub-window-seg]')).toBeNull()
    rerender(
      <HubActivityChart
        points={day()}
        windowMinutes={1440}
        channelCount={100}
        bucketMinutes={6}
        rangeControl={{ active: '24h', options: [{ key: '30m', label: '30m' }, { key: '24h', label: '24h' }, { key: '7d', label: '7d' }], onSelect: () => {} }}
      />,
    )
    expect(container.querySelector('[data-hub-window-seg] [aria-pressed="true"]')!.textContent).toBe('24h')
  })

  it('draws bars on the served bucket (activity.bucketMinutes), with no peak caps and no hard-coded size', () => {
    const { container, rerender } = render(<HubActivityChart points={day()} windowMinutes={1440} channelCount={100} bucketMinutes={6} />)
    const plot = container.querySelector('svg[data-bench-plot]')!
    // 240 buckets of 6 minutes across 1532 px: five to a bar, so each is wide enough to stand a face on
    expect(plot.getAttribute('data-activity-bucket-minutes')).toBe('30')
    expect(container.querySelectorAll('.hub-bars .hub-bar').length).toBeGreaterThanOrEqual(48)
    expect(plot.getAttribute('aria-label')).toBe(hubActivityAriaLabel(1440))
    expect(container.querySelector('.hx-chat-bar-peak, [data-peak-cap], .spc-peak-cap')).toBeNull()
    expect(container.textContent).not.toMatch(/\bpeak cap\b/i)
    // 5-minute buckets: again five to a bar, on the same 24 h window
    const five = Array.from({ length: 288 }, (_, index) => ({ ...day()[index % 240]!, t: END - (287 - index) * 5 * MIN }))
    rerender(<HubActivityChart points={five} windowMinutes={1440} channelCount={100} bucketMinutes={5} />)
    expect(container.querySelector('svg[data-bench-plot]')!.getAttribute('data-activity-bucket-minutes')).toBe('25')
  })

  it('draws one graph: bars with a line over them, no second panel', () => {
    const { container } = draw24()
    expect(container.querySelector('.spc.spc--hub')).toBeTruthy()
    expect((container.querySelector('.spc-plot') as HTMLElement).style.height).toBe('440px')
    expect(container.querySelector('svg[data-bench-plot]')!.getAttribute('height')).toBe('440')
  })

  it('keeps the line on something the bars do not already show', () => {
    const { container } = draw24()
    const stack = () => (container.querySelector('.hub-act-stack') as HTMLElement).dataset
    const lines = () => [...container.querySelectorAll('[aria-label="Line over the bars"] button')].map((button) => button.textContent)
    const line = (name: string) => fireEvent.click([...container.querySelectorAll('[aria-label="Line over the bars"] button')].find((button) => button.textContent === name)!)
    expect([stack().hubBars, stack().hubLine]).toEqual(['chat', 'viewers'])
    expect(lines()).toEqual(['Watching', 'Emotes', 'Off'])
    // the bars take Watching: the line moves on, and goes back when the bars do
    fireEvent.click(number(container, 'viewers'))
    expect([stack().hubBars, stack().hubLine]).toEqual(['viewers', 'emotes'])
    expect(lines()).toEqual(['Emotes', 'Chat', 'Off'])
    fireEvent.click(number(container, 'chat'))
    expect(stack().hubLine).toBe('viewers')
    line('Off')
    expect(container.querySelector('.spc-line-overlay')).toBeNull()
    expect(container.querySelector('[data-hub-line-figure]')).toBeNull()
  })

  it('offers the usual line only when the server sends it for every site in the bars', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: END + 7 * MIN })
    const usual = day().map((p) => ({ t: p.t, chat: 600, emotes: 240, viewers: 180_000 }))
    const offered = (props: Partial<Parameters<typeof HubActivityChart>[0]>) => {
      const view = draw24(props)
      const button = view.container.querySelector('[data-line="usual"]')
      if (button) {
        fireEvent.click(button)
        expect(number(view.container, 'chat').querySelector('.hn-s')!.textContent).toMatch(/^(as usual|\d+% (above|below) usual)$/)
      }
      view.unmount()
      return button != null
    }
    expect(offered({})).toBe(false)
    expect(offered({ usualPoints: usual })).toBe(true)
    // Kick is in the bars and has no usual of its own: a part would be set against the whole
    const kickActivity = { bucketMinutes: 6, channels: 3, complete: true, points: day().map((p) => ({ t: p.t, chat: 60, emotes: 6 })) }
    expect(offered({ usualPoints: usual, kickActivity })).toBe(false)
    expect(offered({ usualPoints: usual, kickActivity: { ...kickActivity, usual } })).toBe(true)
  })

  it('stands the streamers of the busiest moments on their bars, and takes them off the Watching bars', () => {
    const at = (index: number) => END - (239 - index) * 6 * MIN
    const { container } = draw24({ people: [
      { key: 'a', login: 'xqc', name: 'xQc', at: at(120), chatPerMin: 900, usual: '5.8× usual' },
      { key: 'b', login: 'xqc', name: 'xQc', at: at(40), chatPerMin: 500, usual: null },
      { key: 'c', login: 'soda', name: 'soda', at: at(200), chatPerMin: 300, usual: null },
    ] })
    // one place a streamer, at the busiest of their moments
    const faces = () => [...container.querySelectorAll('[data-hub-person]')].map((face) => face.getAttribute('aria-label'))
    expect(faces()).toEqual(['xQc, 5.8× usual', 'soda'])
    fireEvent.click(number(container, 'viewers'))
    expect(faces()).toEqual([])
  })

  it("draws a face's emote from the smallest file, a still one for Twitch", () => {
    const picture = (src: string) => {
      const view = draw24({ people: [{ key: 'a', login: 'xqc', name: 'xQc', at: END - 100 * 6 * MIN, chatPerMin: 900, usual: null, emote: { name: 'OMEGALUL', src } }] })
      const img = view.container.querySelector('.hub-face-e')?.getAttribute('src')
      view.unmount()
      return img
    }
    expect(picture('https://cdn.7tv.app/emote/01ABC/4x.webp')).toBe('https://cdn.7tv.app/emote/01ABC/1x.webp')
    expect(picture('https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0')).toBe('https://static-cdn.jtvnw.net/emoticons/v2/25/static/dark/1.0')
    // A host off the allowlist draws no picture at all.
    expect(picture('https://evil.example/x.webp')).toBeUndefined()
  })

  it('sets the newest numbers against the same time an hour ago, in words a screen reader gets too', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: END + 7 * MIN })
    // 6-minute bars: an hour is 10 bars back
    const points = day((index) => ({ chat: index === 239 ? 1_500 : index === 229 ? 1_000 : 600, emotes: 480 }))
    const { container } = draw24({ points })
    const line = (key: string) => number(container, key).querySelector('.hn-s')!
    expect(line('chat').textContent).toBe('▲ up 50% vs an hour ago')
    expect(line('chat').querySelector('[aria-hidden]')!.textContent).toBe('▲ ')
    expect(line('emotes').textContent).toBe('same as an hour ago')
    // Watching follows how many channels were counted, so it says that
    expect(line('viewers').textContent).toBe('in 80 channels')
  })

  it('says the peak where an hour ago was not counted, never a made-up change', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: END + 7 * MIN })
    const points = day((index) => (index === 229 ? { chat: 0, emotes: 0, hasChatRollup: false } : { chat: 600 }))
    const { container } = draw24({ points })
    expect(number(container, 'chat').querySelector('.hn-s')!.textContent).toMatch(/^peak 100, /)
  })

  it('a drag reads the span: averages of the measured buckets, dashes where nothing was recorded, Escape for Now', () => {
    const gap = (index: number) => (index >= 100 && index < 140
      ? { chat: 0, emotes: 0, viewers: 0, hasChatRollup: false, hasViewerRollup: false, viewerCoverage: undefined, bucketComplete: false }
      : { chat: 600 })
    const { container } = render(<HubActivityChart points={day(gap)} windowMinutes={1440} channelCount={100} bucketMinutes={6} />)
    const plot = container.querySelector('svg[data-bench-plot]')!
    const x = (index: number) => ((index + 0.5) * (BOX_WIDTH - 68)) / 240
    const drag = (from: number, to: number) => {
      fireEvent.pointerDown(plot, { pointerId: 1, button: 0, clientX: x(from) })
      fireEvent.pointerMove(window, { pointerId: 1, clientX: x(to) })
      fireEvent.pointerUp(window, { pointerId: 1, clientX: x(to) })
      fireEvent.click(plot, { clientX: x(to) })
    }
    const row = () => container.querySelector('[data-hub-readout]')!.textContent!
    drag(90, 109)
    const half = row()
    expect(half).toContain('100')
    drag(105, 130)
    expect(row()).toContain('Not measured')
    fireEvent.keyDown(plot, { key: 'Escape' })
    expect(container.querySelector('.spc-grip')).toBeNull()
    // the day in this fixture is long past, so the resting row gives the newest bar's age
    expect(number(container, 'chat').querySelector('.hn-s')!.textContent).toMatch(/^\d+d ago$/)
  })

  it('a range over buckets with viewers but no chat count keeps the viewers, and a mixed one says how much was measured', () => {
    const unread = (index: number) => (index >= 100 && index < 140 ? { chat: 0, emotes: 0, hasChatRollup: false } : { chat: 600 })
    const { container } = render(<HubActivityChart points={day(unread)} windowMinutes={1440} channelCount={100} bucketMinutes={6} />)
    const plot = container.querySelector('svg[data-bench-plot]')!
    const x = (index: number) => ((index + 0.5) * (BOX_WIDTH - 68)) / 240
    const drag = (from: number, to: number) => {
      fireEvent.pointerDown(plot, { pointerId: 1, button: 0, clientX: x(from) })
      fireEvent.pointerMove(window, { pointerId: 1, clientX: x(to) })
      fireEvent.pointerUp(window, { pointerId: 1, clientX: x(to) })
      fireEvent.click(plot, { clientX: x(to) })
    }
    const slot = (key: string) => number(container, key)
    drag(105, 130)
    expect(slot('chat').querySelector('.hn-v')!.textContent).toBe('—')
    expect(slot('chat').querySelector('.hn-s')!.textContent).toBe('Not measured')
    expect(slot('emotes').querySelector('.hn-s')!.textContent).toBe('Not measured')
    expect(slot('viewers').querySelector('.hn-v')!.textContent).toMatch(/^21\d,\d{3}$/)
    // half-hour bars start on the clock, so this takes in 25 buckets, 11 of them counted
    drag(90, 109)
    expect(slot('chat').querySelector('.hn-v')!.textContent).toBe('100')
    expect(slot('chat').querySelector('.hn-s')!.textContent).toBe('44% measured')
    // all of it counted: the line under the number says the time instead
    drag(10, 39)
    expect(slot('chat').querySelector('.hn-s')!.textContent).toBe(hubCardClockRange(END - 230 * 6 * MIN, END - 195 * 6 * MIN))
  })

  it('a range has a Clear in the readout, which drops it', () => {
    const { container } = render(<HubActivityChart points={day()} windowMinutes={1440} channelCount={100} bucketMinutes={6} />)
    const plot = container.querySelector<SVGSVGElement>('svg[data-bench-plot]')!
    const clear = () => container.querySelector<HTMLButtonElement>('[data-hub-readout-clear]')
    expect(clear()).toBeNull()
    fireEvent.pointerDown(plot, { pointerId: 1, button: 0, clientX: 300 })
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 600 })
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 600 })
    expect(clear()!.textContent).toBe('Clear')
    fireEvent.click(clear()!)
    expect(container.querySelector('.spc-grip')).toBeNull()
    expect(clear()).toBeNull()
    expect(document.activeElement).toBe(plot)
  })

  it('hosts the d3 navigator as the extension rail with the day drawn small and the bucket readout', () => {
    const { container } = render(<HubActivityChart points={day()} windowMinutes={1440} channelCount={100} bucketMinutes={6} />)
    const navigator = container.querySelector('[data-hub-chart-navigator]')!
    expect(navigator.className).toContain('spc-nav')
    expect(navigator.getAttribute('data-hub-chart-navigator-window')).toBe('0:239')
    expect(navigator.querySelector('.hx-chart-navigator__overview path')!.getAttribute('d')).toMatch(/^M/)
    expect(navigator.querySelector('.hx-chart-navigator__bucket-count')!.textContent).toBe(', 240 of 240 6-minute intervals in view')
    expect(navigator.querySelector('.hx-chart-navigator__readout strong')!.textContent).toBe('Last 24 hours')
    // the box-only plot hook (wheel anchor, bridge bounds) has the exact plot box
    const plotBox = container.querySelector('[data-hub-plot-box]') as HTMLElement
    expect(plotBox.style.width).toBe(`${BOX_WIDTH - 68}px`)
    expect(plotBox.style.height).toBe('440px')
    // the wheel-surface hook is the plot rows themselves, so it contains the plot's hit targets
    const surfaces = container.querySelectorAll('[data-hub-chart-wheel-surface]')
    expect(surfaces).toHaveLength(1)
    expect(surfaces[0]!.classList.contains('spc-plot')).toBe(true)
    expect(surfaces[0]!.contains(container.querySelector('svg[data-bench-plot] rect[data-chart-touch-action]'))).toBe(true)
    expect(container.querySelector('.hx-plot-stack')!.getAttribute('data-hub-chart-viewport-end')).toBe('239')
  })

  it('opens "How this is measured" from the (i)', async () => {
    let opened = 0
    const { container, findByText } = render(
      <HubActivityChart points={day()} windowMinutes={1440} channelCount={100} bucketMinutes={6} onOpenMeasured={() => { opened += 1 }} />,
    )
    act(() => { fireEvent.click(container.querySelector('button.hub-tip')!) })
    const link = await findByText('How this is measured')
    expect(document.body.textContent).toContain('Counts only the channels we track. Each bar covers 30 minutes.')
    act(() => { fireEvent.click(link) })
    expect(opened).toBe(1)
  })
})

describe('Kick on the graph (Hub parts, 30 Dec)', () => {
  /** Kick on the graph's own 6-minute bars; bars 60-79 were not counted. */
  const kickOf = (more: Partial<HubKickActivity> = {}): HubKickActivity => ({
    bucketMinutes: 6,
    channels: 184,
    complete: false,
    points: day().filter((_, index) => index < 60 || index >= 80).map((p) => ({ t: p.t, chat: 1_200, emotes: 180 })),
    ...more,
  })
  const draw = (kickActivity?: HubKickActivity) => draw24({ kickActivity })
  const site = (container: HTMLElement, name: string) => container.querySelector<HTMLButtonElement>(`.hk-site.${name}`)
  const last = Math.round(day()[239]!.chat / 6)

  it('draws no Kick and no switch while the server sends none, or counts it on other bars', () => {
    for (const kick of [undefined, kickOf({ bucketMinutes: 1 }), kickOf({ points: [{ t: END + 6 * MIN, chat: 5, emotes: 1 }] })]) {
      const { container, unmount } = draw(kick)
      expect(container.querySelector('.hk-sites')).toBeNull()
      expect(container.querySelector('.hb-k')).toBeNull()
      expect(container.querySelector('[data-hub-kick-line]')).toBeNull()
      expect(number(container, 'chat').querySelector('.hn-v')!.textContent).toBe(String(last))
      unmount()
    }
  })

  it('plots Kick on its own scale-matched trace and leaves the missing stretch open', () => {
    const { container } = draw(kickOf())
    const trace = () => container.querySelector('[data-hub-kick-line]')
    expect(trace()?.getAttribute('data-hub-kick-line')).toBe('chat')
    expect(container.querySelector('svg[data-bench-plot]')?.getAttribute('aria-label')).toContain('Kick messages per minute')
    const path = trace()!.getAttribute('d')!
    expect(path.match(/M/g)).toHaveLength(2)
    expect(path).not.toMatch(/NaN|Infinity/)
    // Constant Kick is flat, even while the Twitch rate varies.
    const ys = [...path.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => Number(m[1]))
    expect(ys.length).toBeGreaterThan(2)
    expect(new Set(ys).size).toBe(1)
    expect(ys[0]).toBeCloseTo(Number(container.querySelector('.hb-k')!.getAttribute('y')), 1)
    fireEvent.click(site(container, 'kick')!)
    expect(trace()).toBeNull()
    fireEvent.click(site(container, 'kick')!)
    fireEvent.click(number(container, 'emotes'))
    expect(trace()?.getAttribute('data-hub-kick-line')).toBe('emotes')
    fireEvent.click(number(container, 'viewers'))
    expect(trace()).toBeNull()
    fireEvent.click(number(container, 'chat'))
    fireEvent.click(site(container, 'twitch')!)
    expect(trace()?.getAttribute('d')?.match(/M/g)).toHaveLength(2)
  })

  it('stacks Kick under Twitch, adds the numbers up, and says each site’s part', () => {
    const { container } = draw(kickOf())
    expect(number(container, 'chat').querySelector('.hn-v')!.textContent).toBe(String(last + 200))
    expect(site(container, 'twitch')!.querySelector('b')!.textContent).toBe(String(last))
    expect(site(container, 'kick')!.querySelector('b')!.textContent).toBe('200')
    const share = (name: string) => Number.parseInt(site(container, name)!.querySelector('small')!.textContent!, 10)
    expect(share('twitch') + share('kick')).toBe(100)
    // each bar: Twitch's part ends where Kick's begins, two pixels apart
    const bar = container.querySelector('.hub-bar')!
    const [twitch, kick] = [bar.querySelector('.hb-t')!, bar.querySelector('.hb-k')!].map((part) => ({ y: Number(part.getAttribute('y')), h: Number(part.getAttribute('height')) }))
    expect(twitch!.y + twitch!.h + 2).toBeCloseTo(kick!.y, 0)
    // Kick sends no viewers, so Watching bars are Twitch alone
    fireEvent.click(number(container, 'viewers'))
    expect(container.querySelector('.hb-k')).toBeNull()
    expect(site(container, 'kick')!.querySelector('em')!.textContent).toBe('viewers not counted')
  })

  it('marks the time Kick was not counted, never as zero, and takes you there', () => {
    const { container } = draw(kickOf())
    expect(container.querySelector('[data-hub-kick-hatch]')!.getAttribute('d')).toMatch(/^M/)
    const start = END - 239 * 6 * MIN
    const gap = { startMs: start + 60 * 6 * MIN, endMs: start + 80 * 6 * MIN }
    const link = container.querySelector<HTMLButtonElement>('[data-hub-kick-gap]')!
    expect(link.textContent).toBe(kickGapWords(gap))
    fireEvent.click(link)
    const picked = getHubBucketSelectionSnapshot().selection!
    expect(picked.t).toBeGreaterThanOrEqual(gap.startMs - 24 * MIN)
    expect(picked.endT).toBeLessThanOrEqual(gap.endMs + 24 * MIN)
    expect(site(container, 'kick')!.querySelector('em')!.textContent).toBe('not counted')
    expect(container.querySelector('.hub-nums-note')!.textContent).toBe('Kick was not counted here')
  })

  it('says when Kick’s counts start, if that is after the graph does', () => {
    const { container } = draw(kickOf({ points: kickOf().points.slice(60) }))
    expect(container.querySelector('[data-hub-kick-gap]')).toBeNull()
    expect(container.querySelector('.hk-since')!.textContent).toMatch(/^Kick counted from /)
  })

  it('each site is a switch and one always stays on; Kick alone has no viewers and opens no bar', () => {
    const { container } = draw(kickOf())
    fireEvent.click(site(container, 'kick')!)
    expect(site(container, 'kick')!.getAttribute('aria-pressed')).toBe('false')
    expect(number(container, 'chat').querySelector('.hn-v')!.textContent).toBe(String(last))
    expect(container.querySelector('.hb-k')).toBeNull()
    // the last one on says so, and stays
    expect(site(container, 'twitch')!.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(site(container, 'twitch')!)
    expect(site(container, 'twitch')!.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(site(container, 'kick')!)
    fireEvent.click(site(container, 'twitch')!)
    expect(number(container, 'chat').querySelector('.hn-v')!.textContent).toBe('200')
    expect(number(container, 'viewers').disabled).toBe(true)
    expect(number(container, 'viewers').querySelector('.hn-s')!.textContent).toBe('Twitch only')
    const plot = container.querySelector('svg[data-bench-plot]')!
    expect(plot.getAttribute('aria-label')).toMatch(/^Kick\. Activity/)
    fireEvent.click(plot, { clientX: 800 })
    expect(getHubBucketSelectionSnapshot().selection).toBeNull()
  })

  it('leaves an uncounted bar unmeasured on the shared bars', () => {
    const own = hubKickOnGrid(day(), kickOf(), 6)!
    expect(own).toHaveLength(240)
    expect(own[59]).toMatchObject({ chat: 1_200, emotes: 180, hasChatRollup: true })
    expect(own[60]).toMatchObject({ hasChatRollup: false, gapKind: 'unmeasured' })
  })

  it('reads the server’s Kick counts, and drops an answer it cannot trust', () => {
    const read = (kick: unknown) => normalizePublicHub({ activity: { points: day(), bucketMinutes: 6, kick } } as unknown as Parameters<typeof normalizePublicHub>[0]).activity.kick
    const good = { t: END, chat: 5, emotes: 1 }
    expect(read({ bucketMinutes: 6, channels: 3, complete: true, points: [good, { t: END, chat: -1, emotes: 0 }, { t: 'x', chat: 1, emotes: 1 }, null] }))
      .toEqual({ bucketMinutes: 6, channels: 3, complete: true, points: [good] })
    // counts are called complete only when the server says exactly that
    expect(read({ bucketMinutes: 6, channels: 3, complete: 'yes', points: [good] })!.complete).toBe(false)
    for (const bad of [undefined, null, {}, { bucketMinutes: 0, channels: 3, points: [good] }, { bucketMinutes: 6, points: [good] }, { bucketMinutes: 6, channels: 3, points: [] }, { bucketMinutes: 6, channels: 3, points: 'no' }]) expect(read(bad)).toBeUndefined()
  })
})

describe('HubActivityChart states (backend is the truth)', () => {
  it('shows the loading state with skeleton bars', () => {
    const { container } = render(<HubActivityChart points={[]} windowMinutes={1440} channelCount={0} loading />)
    expect(container.querySelector('[data-hub-chart-state="loading"]')!.textContent).toContain('Loading measured activity…')
    expect(container.querySelector('svg[data-bench-plot]')).toBeNull()
  })

  it('withholds a malformed fallback payload instead of plotting misleading geometry', () => {
    const start = Math.floor((Date.now() - 40 * 60_000) / 60_000) * 60_000
    const { container } = render(
      <HubActivityChart
        points={[
          { t: start, chat: 10, seventv: 2, viewers: 100, bucketComplete: true },
          { t: start + 31 * 60_000, chat: 10, seventv: 2, viewers: 100, bucketComplete: true },
        ]}
        windowMinutes={30}
        channelCount={1}
        dataIssue="payload spans 31 minutes but advertises 30 served minutes"
      />,
    )
    expect(container.querySelector('[data-hub-chart-state="unavailable"]')).toBeTruthy()
    expect(container.querySelector('svg[data-bench-plot]')).toBeNull()
    // in plain words: the reason the check gives is for developers
    expect(container.textContent).toContain('its times don’t match the range you picked')
    expect(container.textContent).not.toMatch(/payload|served|advertis/)
  })

  it('shows an explicit unmeasured state instead of an empty chart', () => {
    const end = Math.floor((Date.now() - 5 * 60_000) / 60_000) * 60_000
    const { container } = render(
      <HubActivityChart
        points={[
          { t: end - 60_000, chat: 0, seventv: 0, viewers: 0, gapKind: 'unmeasured' },
          { t: end, chat: 0, seventv: 0, viewers: 0, gapKind: 'unmeasured' },
        ]}
        windowMinutes={2}
        channelCount={1}
        emptyTitle="Recent live activity only"
      />,
    )
    expect(container.querySelector('[data-hub-chart-state="unmeasured"]')!.textContent).toContain('Recent live activity only')
    expect(container.querySelector('svg[data-bench-plot]')).toBeNull()
  })

  it('shows a quiet state when measured buckets contain no signals', () => {
    const end = Math.floor((Date.now() - 5 * 60_000) / 60_000) * 60_000
    const { container } = render(
      <HubActivityChart
        points={[
          { t: end - 60_000, chat: 0, seventv: 0, viewers: 0, hasChatRollup: true, hasViewerRollup: true, bucketComplete: true },
          { t: end, chat: 0, seventv: 0, viewers: 0, hasChatRollup: true, hasViewerRollup: true, bucketComplete: true },
        ]}
        windowMinutes={2}
        channelCount={1}
      />,
    )
    expect(container.querySelector('[data-hub-chart-state="quiet"]')).toBeTruthy()
    expect(container.querySelector('svg[data-bench-plot]')).toBeNull()
  })

  it('waits for live activity with fewer than two points', () => {
    const { container } = render(<HubActivityChart points={[]} windowMinutes={1440} channelCount={0} />)
    expect(container.querySelector('[data-hub-chart-state="unmeasured"]')!.textContent).toContain('Waiting for live activity')
  })
})

describe('kept exports', () => {
  it('preserves qualified viewer peaks when another bucket makes the series partial', () => {
    const points = [400000, 3000000, 450000, 0].map((viewers, index) => ({
      t: 1789245000000 + index * 360000,
      viewers, chat: 100, seventv: 20, bucketComplete: true,
      hasViewerRollup: index < 3,
      viewerCoverage: index < 3 ? 'complete' : 'unknown',
      viewerExpectedContributors: index < 3 ? 500 : undefined,
      viewerContributors: index < 3 ? 80 : undefined,
    }))
    expect(viewerTrendDisplayValues(points, 1440)).toEqual([400000, 3000000, 450000, 0])
  })

  it('calms a legacy one-bucket spike without smoothing across a missing bucket', () => {
    const end = Math.floor((Date.now() - 5 * 60_000) / 60_000) * 60_000
    const values = viewerTrendDisplayValues([
      { t: end - 4 * 60_000, chat: 10, seventv: 2, viewers: 100, hasViewerRollup: true, viewerCoverage: 'unknown', bucketComplete: true },
      { t: end - 3 * 60_000, chat: 10, seventv: 2, viewers: 10_000, hasViewerRollup: true, viewerCoverage: 'partial', bucketComplete: true },
      { t: end - 2 * 60_000, chat: 10, seventv: 2, viewers: 120, hasViewerRollup: true, viewerCoverage: 'unknown', bucketComplete: true },
      { t: end - 60_000, chat: 10, seventv: 2, viewers: 0, hasViewerRollup: false, gapKind: 'unmeasured', bucketComplete: true },
      { t: end, chat: 10, seventv: 2, viewers: 8_000, hasViewerRollup: true, viewerCoverage: 'unknown', bucketComplete: true },
    ], 5)
    expect(values).toEqual([100, 120, 120, 0, 8_000])
  })

  it('keeps the navigator presets for each window', () => {
    expect(hubNavigatorPresets(1440, 240).map((preset) => `${preset.label}:${preset.pointCount}`)).toEqual(['1h:10', '6h:60', '12h:120'])
    expect(hubNavigatorPresets(30, 30).map((preset) => preset.label)).toEqual(['5m', '15m'])
  })
})
