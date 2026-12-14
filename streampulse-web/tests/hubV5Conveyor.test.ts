import { createElement } from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HubActivityPoint } from '../src/lib/publicHub'
import { HubV5Conveyor, type HubV5ConveyorRefs } from '../src/ui/components/hub/v5/HubV5Conveyor'
import { conveyorPicKey, emoteFlagKey } from '../src/ui/components/hub/v5/hubV5EmoteMapModel'

// The sanitizer resolves relative URLs against the backend, so the tests pin it.
vi.mock('../src/lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/apiClient')>()),
  getBackendUrl: () => 'https://api.streampulse.stream',
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const MOVING = 'https://cdn.7tv.app/emote/01HMOVE/4x.webp'
const STILL = 'https://cdn.7tv.app/emote/01HSTILL/4x.webp'
const TWITCH = 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/3.0'

const points = [{
  t: Date.UTC(2026, 10, 19, 12, 0),
  bucketComplete: true,
  topEmotes: [
    { name: 'catJAM', provider: 'seventv', count: 90, imageUrl: MOVING },
    { name: 'OMEGALUL', provider: 'seventv', count: 80, imageUrl: STILL },
    { name: 'Kappa', provider: 'twitch', count: 70, imageUrl: TWITCH },
  ],
}] as unknown as HubActivityPoint[]

/** Renders the conveyor, lets the page go idle (jsdom: a timer), and returns its picture loads. */
function bakeConveyor(animated?: ReadonlySet<string>) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const set = vi.spyOn(HTMLImageElement.prototype, 'src', 'set')
  const ctx = { setTransform() {}, clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, drawImage: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  const mast = document.body.appendChild(document.createElement('header'))
  const refs: HubV5ConveyorRefs = { mast: { current: mast }, title: { current: null }, field: { current: null }, tryRow: { current: null }, foot: { current: null } }
  const { rerender } = render(createElement(HubV5Conveyor, { points, refs, animated }))
  act(() => { vi.advanceTimersByTime(1000) })
  mast.remove()
  const urls = () => set.mock.calls.map((c) => c[0])
  const imageFor = (url: string) => set.mock.contexts[set.mock.calls.findIndex((c) => c[0] === url)] as HTMLImageElement
  return { urls, imageFor, draw: ctx.drawImage, refs, rerender }
}

describe('the conveyor pictures', () => {
  it('asks 7TV for the 2x still of an emote the hub flags as animated, and the 2x file of the rest', () => {
    const got = bakeConveyor(new Set([emoteFlagKey('seventv', 'catJAM')]))
    expect(got.urls()).toEqual([
      'https://cdn.7tv.app/emote/01HMOVE/2x_static.webp',
      'https://cdn.7tv.app/emote/01HSTILL/2x.webp',
      'https://static-cdn.jtvnw.net/emoticons/v2/25/static/dark/2.0',
    ])
  })

  it('reuses each row across frames, refreshing it when a spike arrives and dropping back to a still on reduced motion', async () => {
    // The 30 fps cap is a build switch (VITE_HUB_BELT_FPS); this test pins it on to prove the skipped paint.
    vi.stubEnv('VITE_HUB_BELT_FPS', '30')
    vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(1440)
    vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(502)
    const frames = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    let motionChanged = () => {}
    const media = { matches: false, addEventListener: (_: string, cb: () => void) => { motionChanged = cb }, removeEventListener() {} }
    vi.spyOn(window, 'matchMedia').mockReturnValue(media as unknown as MediaQueryList)
    const { urls, imageFor, refs, rerender, draw } = bakeConveyor()
    await act(async () => {
      for (const url of urls()) imageFor(url).onload?.(new Event('load'))
    })
    let clock = performance.now()
    const nextFrame = (delta = 34) => {
      draw.mockClear()
      clock += delta
      frames.mock.calls.at(-1)![0](clock)
      return draw.mock.calls.map(([source]) => source as HTMLCanvasElement)
    }
    const initial = new Set(nextFrame(0))
    expect(initial.size).toBe(15)
    expect(draw.mock.calls.length).toBeLessThanOrEqual(30)
    expect(nextFrame(10)).toHaveLength(0)
    expect(nextFrame().every(image => initial.has(image))).toBe(true)
    const spikes = new Map([[conveyorPicKey(MOVING), { name: 'catJAM', channel: 'sample', uses: 20, at: 0 }]])
    rerender(createElement(HubV5Conveyor, { points, refs, spikes }))
    expect(nextFrame().length).toBeGreaterThan(30)
    const refreshed = nextFrame()
    expect(refreshed.length).toBeLessThanOrEqual(30)
    expect(refreshed.some(image => !initial.has(image))).toBe(true)
    const count = frames.mock.calls.length
    media.matches = true
    draw.mockClear()
    motionChanged()
    expect(draw.mock.calls.length).toBeGreaterThan(30)
    expect(frames).toHaveBeenCalledTimes(count)
    media.matches = false
    motionChanged()
    expect(frames).toHaveBeenCalledTimes(count + 1)
  })

  it('paints every frame when the build sets no cap', async () => {
    vi.stubEnv('VITE_HUB_BELT_FPS', '')
    vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(1440)
    vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(502)
    const frames = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList)
    const { urls, imageFor, draw } = bakeConveyor()
    await act(async () => {
      for (const url of urls()) imageFor(url).onload?.(new Event('load'))
    })
    let clock = performance.now()
    const nextFrame = (delta: number) => {
      draw.mockClear()
      clock += delta
      frames.mock.calls.at(-1)![0](clock)
      return draw.mock.calls.length
    }
    nextFrame(0)
    expect(nextFrame(10)).toBeGreaterThan(0)
  })

  it('keeps every 7TV emote on its 2x file without flags', () => {
    expect(bakeConveyor().urls()).toEqual([
      'https://cdn.7tv.app/emote/01HMOVE/2x.webp',
      'https://cdn.7tv.app/emote/01HSTILL/2x.webp',
      'https://static-cdn.jtvnw.net/emoticons/v2/25/static/dark/2.0',
    ])
  })

  it('falls back to the moving file once when the still fails, then gives up', () => {
    const got = bakeConveyor(new Set([emoteFlagKey('seventv', 'catJAM'), emoteFlagKey('seventv', 'OMEGALUL')]))
    const still = 'https://cdn.7tv.app/emote/01HMOVE/2x_static.webp'
    const img = got.imageFor(still)
    const before = got.urls().length
    act(() => { img.onerror?.(new Event('error')) })
    expect(got.urls().slice(before)).toEqual(['https://cdn.7tv.app/emote/01HMOVE/2x.webp'])
    act(() => { img.onerror?.(new Event('error')) })
    expect(got.urls()).toHaveLength(before + 1)
  })
})
