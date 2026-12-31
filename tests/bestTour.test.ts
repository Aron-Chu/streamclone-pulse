// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { endTour, startTour, toggleTour, tourState } from '../src/ui/recapBest/bestTour.ts'

const f = vi.hoisted(() => ({ video: null as unknown as { currentTime: number; paused: boolean; seeking: boolean; ended: boolean; play: () => Promise<void>; pause: () => void }, view: null as unknown as Record<string, unknown>, input: null as unknown as Record<string, unknown>, ad: false, removed: 0 }))
vi.mock('../src/content/twitch.ts', () => ({ getPrimaryVideo: () => f.video }))
vi.mock('../src/content/adShowing.ts', () => ({ adShowing: () => f.ad }))
vi.mock('../src/ui/recapBest/tourDock.ts', () => ({ createDock: (_video: unknown, input: Record<string, unknown>) => { f.input = input; return { show: (view: Record<string, unknown>) => { f.view = view }, remove: () => { f.removed++ } } } }))

const point = (minute: number) => ({ offsetSeconds: minute * 60, topEmotes: [] }) as unknown as LiveHeatPoint
const stops = [1, 5, 9].map(minute => ({ point: point(minute), from: minute * 60, to: minute * 60 + 50 }))
const jump = vi.fn(async (p: LiveHeatPoint) => { f.video.currentTime = p.offsetSeconds; return { ok: true, text: '' } })
const start = async () => { startTour({ key: 'best', title: 'The best 3', stops, jump, figure: () => ({ value: '1', note: 'n' }) }); await vi.advanceTimersByTimeAsync(300) }
const at = async (seconds: number, ms = 300) => { f.video.currentTime = seconds; await vi.advanceTimersByTimeAsync(ms) }

describe('playing the best moments', () => {
  beforeEach(() => {
    vi.useFakeTimers(); jump.mockClear(); f.ad = false; f.removed = 0
    f.video = { currentTime: 1000, paused: true, seeking: false, ended: false, play: async () => { f.video.paused = false }, pause: () => { f.video.paused = true } }
    history.replaceState(null, '', '/videos/1')
  })
  afterEach(() => { endTour(); vi.useRealTimers() })

  it('plays each to its end, then the next, and pauses after the last', async () => {
    await start()
    expect([f.video.currentTime, f.video.paused, tourState()]).toEqual([60, false, { key: 'best', index: 0, minute: 1, playing: true, done: false }])
    await at(110); expect(f.video.currentTime).toBe(300)
    await at(350); await at(590)
    expect([f.video.paused, tourState()!.done]).toEqual([true, true])
    toggleTour(); await vi.advanceTimersByTimeAsync(300)
    expect(tourState()).toMatchObject({ index: 0, done: false })
  })

  it('leaves a viewer who seeks somewhere else where they went', async () => {
    await start(); await at(2000, 1500)
    expect(tourState()).toBeNull()
    expect([f.video.currentTime, f.removed]).toEqual([2000, 1])
  })

  it('waits out an ad, and ends with the page', async () => {
    await start(); f.ad = true; await at(0, 3000)
    expect(tourState()).not.toBeNull()
    history.replaceState(null, '', '/xqc'); await vi.advanceTimersByTimeAsync(300)
    expect(tourState()).toBeNull()
  })

  it('goes back to where the viewer was', async () => {
    await start()
    ;(f.input.onBack as { run: () => void }).run()
    expect([f.video.currentTime, tourState()]).toEqual([1000, null])
  })

  it('goes back to live by itself after the last, when it came from a live stream', async () => {
    const live = vi.fn()
    startTour({ key: 'catch', title: 'Catch up', stops, jump, figure: () => ({ value: '1', note: 'n' }), backToLive: live }); await vi.advanceTimersByTimeAsync(300)
    expect(f.input.onBack).toMatchObject({ text: 'Back to live', live: true })
    await at(110); await at(350); await at(590)
    expect(live).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(6000)
    expect(live).toHaveBeenCalledTimes(1)
  })

  it('lands on the last of several quick presses with one seek at a time', async () => {
    await start(); jump.mockClear()
    const next = f.input.onNext as () => void
    next(); next()
    await vi.advanceTimersByTimeAsync(300)
    expect(tourState()!.index).toBe(2)
    expect(f.video.currentTime).toBe(540)
  })

  it('says why a jump failed instead of playing on', async () => {
    jump.mockResolvedValueOnce({ ok: false, text: 'Not in this VOD' }); await start()
    expect(f.view.problem).toBe('Not in this VOD')
    expect(f.video.paused).toBe(true)
  })
})
