// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HOSTED_CHUNK_FILES, injectHostedChunk } from '../src/background/injectChunk.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'
import { createSpikeDetector } from '../src/content/chatSpeed.ts'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { normalizePanelTop } from '../src/shared/storage.ts'
import { TOP_SLOT_SHARED_MODULES } from '../src/shared/topSlotContract.ts'
import { startedLead } from '../src/ui/Overlay.tsx'
import { createTube, depthOf, driftSpeed } from '../src/ui/topSlot/emoteTube.ts'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import {
  chatLine, emoteRows, lastFinished, latestSpike, minuteAt, minuteRate, peakIn, pickTop, streamClock, streamLength, windowRows,
} from '../src/ui/topSlot/topSlotModel.ts'
import { face, TopSlot, type Faces } from '../src/ui/topSlot/TopSlot.tsx'
import { usePanelArrange } from '../src/ui/usePanelArrange.tsx'
import type { TopViewers, TopWidget } from '../src/shared/topSlotContract.ts'
import { topViewers, topViewersFor } from '../src/ui/viewerAvailability.ts'
import { contentScriptModules } from './helpers/contentGraph.ts'

// The chat reader and the tube are watched, not replaced: each test feeds closed seconds and counts still-row draws.
const chatFeed = vi.hoisted(() => ({ listener: undefined as undefined | ((second: import('../src/content/chatSpeed.ts').ChatSecond) => void) }))
const stillDraws = vi.hoisted(() => ({ count: 0 }))
vi.mock('../src/content/chatSpeed.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/content/chatSpeed.ts')>(),
  subscribeChatSeconds: (_login: string, listener: (second: import('../src/content/chatSpeed.ts').ChatSecond) => void) => {
    chatFeed.listener = listener
    return () => { chatFeed.listener = undefined }
  },
}))
vi.mock('../src/ui/topSlot/emoteTube.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/topSlot/emoteTube.ts')>()
  return {
    ...actual,
    createTube: (...args: Parameters<typeof actual.createTube>) => {
      const tube = actual.createTube(...args)
      return { ...tube, still: (...still: Parameters<typeof tube.still>) => { stillDraws.count++; tube.still(...still) } }
    },
  }
})
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const KEKW = 'https://cdn.7tv.app/emote/01kekw/1x.webp'
const POG = 'https://static-cdn.jtvnw.net/emoticons/v2/88/default/dark/1.0'

const minute = (offsetSeconds: number, extra: Partial<ExtensionRollup> = {}): ExtensionRollup =>
  ({ offsetSeconds, chatCount: 10, sevenTvEmoteCount: 0, finalized: true, ...extra })
const payload = (rollups: ExtensionRollup[], extra: Partial<PulsePayload> = {}): PulsePayload =>
  ({ login: 'a', isLive: true, tracking: true, currentOffsetSeconds: 0, rollups, lanes: {} as PulsePayload['lanes'], recap: null, ...extra })

/** A viewer who saved the tube (nothing saved is Chat right now and Top emote now). Call before the first draw; flush after it. */
const savedTube = (): void => {
  vi.stubGlobal('chrome', {
    runtime: { id: 'test' },
    storage: {
      local: { get: async () => ({ panelTop: { pick: ['tube'], still: false } }), set: async () => undefined },
      onChanged: { addListener() {}, removeListener() {} },
    },
  })
}
const flush = () => act(async () => { await Promise.resolve() })

describe('the top of the panel, saved on this computer', () => {
  it('is Chat right now and Top emote now until a valid pick is saved; a saved tube stays', () => {
    expect(normalizePanelTop(undefined)).toEqual({ pick: ['chatnow', 'topnow'], still: false })
    expect(normalizePanelTop({ pick: ['weather'], still: 'yes' })).toEqual({ pick: ['chatnow', 'topnow'], still: false })
    expect(normalizePanelTop({ pick: ['game'], still: true })).toEqual({ pick: ['game'], still: true })
    expect(normalizePanelTop({ pick: ['tube'], still: true })).toEqual({ pick: ['tube'], still: true })
  })

  it('keeps one wide widget, or at most two different small ones', () => {
    expect(normalizePanelTop({ pick: ['top', 'viewers'] }).pick).toEqual(['top'])
    expect(normalizePanelTop({ pick: ['viewers', 'viewers', 'clock', 'pace'] }).pick).toEqual(['viewers', 'clock'])
  })

  it('takes the ten new ids, drops ids this build does not know, and keeps older saves', () => {
    expect(normalizePanelTop({ pick: ['weather', 'spikes', 'vchange'] }).pick).toEqual(['spikes', 'vchange'])
    expect(normalizePanelTop({ pick: ['weather', 'line'] }).pick).toEqual(['line'])
    expect(normalizePanelTop({ pick: ['weather'] }).pick).toEqual(['chatnow', 'topnow'])
    for (const id of ['sofar', 'line', 'spike', 'games']) expect(normalizePanelTop({ pick: [id] }).pick).toEqual([id])
    expect(normalizePanelTop({ pick: ['viewers', 'clock'], still: true })).toEqual({ pick: ['viewers', 'clock'], still: true })
  })

  it('picks from the gallery (★G1): a wide one takes the top, a small one fills the active half or leaves', () => {
    expect(pickTop(['tube'], 'game', 1)).toEqual({ pick: ['game'], half: 1 })
    // A small one over a wide one takes the left half; the next goes right.
    expect(pickTop(['game'], 'viewers', 0)).toEqual({ pick: ['viewers'], half: 1 })
    expect(pickTop(['viewers'], 'clock', 1)).toEqual({ pick: ['viewers', 'clock'], half: 1 })
    // A third small one replaces the active half, never the oldest unseen.
    expect(pickTop(['viewers', 'clock'], 'pace', 1)).toEqual({ pick: ['viewers', 'pace'], half: 1 })
    expect(pickTop(['viewers', 'clock'], 'pace', 0)).toEqual({ pick: ['pace', 'clock'], half: 0 })
    // Removing the left of two moves the right one over.
    expect(pickTop(['viewers', 'clock'], 'viewers', 1)).toEqual({ pick: ['clock'], half: 1 })
    // Removing the last small one brings the tube back.
    expect(pickTop(['clock'], 'clock', 1)).toEqual({ pick: ['tube'], half: 1 })
    expect(pickTop(['viewers', 'clock'], 'line', 1)).toEqual({ pick: ['line'], half: 1 })
  })
})

describe('what the top reads', () => {
  it('writes the header line and widget times the way the board does', () => {
    expect(streamLength(2 * 3600 + 5 * 60 + 9)).toBe('2h 05m')
    expect(streamLength(45 * 60)).toBe('45m')
    expect(streamClock(2 * 3600 + 4 * 60 + 30)).toBe('2:04')
    const start = Date.parse('2026-11-30T14:42:00Z')
    expect(startedLead(new Date(start).toISOString(), start + (2 * 3600 + 5 * 60) * 1000)).toMatch(/^2h 05m · started /)
    expect(startedLead('not a date')).toBeUndefined()
  })

  it('takes the last finished minute, never one still open, missing or filled in', () => {
    const data = payload([minute(0), minute(60, { topEmotes: [{ name: 'KEKW', count: 3, imageUrl: KEKW }] }), minute(120, { finalized: false }), minute(180, { missing: true })])
    expect(lastFinished(data)?.offsetSeconds).toBe(60)
    expect(lastFinished(payload([minute(0, { unrecorded: true })]))).toBeUndefined()
  })

  it('finds the replay minute under the playhead and the spikes the backend marked in it', () => {
    const data = payload([], { fullRollups: [minute(0), minute(60), minute(120)], peaks: [{ offsetSeconds: 75, score: 1, reasons: [], dominantSignal: 'chat' }] })
    expect(minuteAt(data, 119)?.offsetSeconds).toBe(60)
    expect(minuteAt(data, 400)).toBeUndefined()
    expect(peakIn(data, 60)).toBe(true)
    expect(peakIn(data, 120)).toBe(false)
  })

  it('sorts a minute by count and keeps only emotes it can draw from a known CDN', () => {
    const rows = emoteRows([{ name: 'Pog', count: 2, imageUrl: POG }, { name: 'KEKW', count: 9, imageUrl: KEKW }, { name: 'zero', count: 0 }], 'https://api.streampulse.stream')
    expect(rows.map(row => [row.name, row.n])).toEqual([['KEKW', 9], ['Pog', 2]])
    expect(rows[0].src).toBe(KEKW)
  })

  it('adds up the last 30 seconds of chat, and forgets older ones', () => {
    const now = 100_000
    const rows = windowRows([
      { at: now - 40_000, emotes: [{ name: 'old', src: KEKW, n: 50 }] },
      { at: now - 10_000, emotes: [{ name: 'KEKW', src: KEKW, n: 2 }, { name: 'Pog', src: POG, n: 1 }] },
      { at: now - 1_000, emotes: [{ name: 'Pog', src: POG, n: 4 }] },
    ], now)
    expect(rows.map(row => [row.name, row.n])).toEqual([['Pog', 5], ['KEKW', 2]])
  })

  it('closes each second of chat with its emotes, most used first', () => {
    const detector = createSpikeDetector()
    detector.add(3, [{ name: 'Pog', src: POG }, { name: 'KEKW', src: KEKW }, { name: 'KEKW', src: KEKW }])
    expect(detector.tick(1000).emotes.map(emote => [emote.name, emote.n])).toEqual([['KEKW', 2], ['Pog', 1]])
    expect(detector.tick(2000).emotes).toEqual([])
  })
})

describe('the emote tube (★A Float)', () => {
  afterEach(() => {
    document.body.replaceChildren()
    delete (document as { hidden?: boolean }).hidden
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function tube(reduced = true) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const box = document.createElement('div')
    const track = document.createElement('div')
    box.append(track)
    document.body.append(box)
    Object.defineProperty(track, 'clientWidth', { value: 300 })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    return { box, track, engine: createTube(box, track, () => reduced) }
  }
  const floats = (track: HTMLElement) => [...track.querySelectorAll<HTMLElement>('.pulse-tube-fl')]
  const tips = (track: HTMLElement) => floats(track).map(el => el.dataset.tip)
  /** The float's centre: pictures here never load, so each is 28 px wide before its scale. */
  const centre = (el: HTMLElement) => Number(/^([-\d.]+)px/.exec(el.style.translate)?.[1]) + 14
  /** Closes one second of chat and lets its staggered arrivals land (a spike's fourth comes up to 1,020 ms in). */
  const feed = (engine: ReturnType<typeof createTube>, ...args: Parameters<ReturnType<typeof createTube>['second']>) => {
    engine.second(...args)
    vi.advanceTimersByTime(1100)
  }
  /** Frames on a clock the test moves. */
  function frames() {
    let clock = 0
    const queue: FrameRequestCallback[] = []
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(cb => { queue.push(cb); return queue.length })
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => undefined)
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    return (count: number) => {
      for (let f = 0; f < count; f++) {
        clock += 1000 / 60
        for (const cb of queue.splice(0)) cb(clock)
      }
    }
  }

  it('sets depth by uses in a second and drifts faster with chat, up to 46 px/s', () => {
    expect([1, 2, 4, 5, 30].map(depthOf)).toEqual([2, 1, 1, 0, 0])
    expect(driftSpeed(0)).toBe(14)
    expect(driftSpeed(4)).toBe(26)
    expect(driftSpeed(50)).toBe(46)
  })

  it('adds at most two new floats a second, three in a spike, and grows a repeat instead of adding it', () => {
    const { track, engine } = tube()
    const emotes = ['A', 'B', 'C', 'D'].map((name, i) => ({ name, src: KEKW, n: 4 - i }))
    engine.second(emotes, 2, false)
    // The second arrival waits about 300 ms.
    expect(tips(track)).toEqual(['A · 4'])
    vi.advanceTimersByTime(1000)
    expect(tips(track)).toEqual(['A · 4', 'B · 3'])
    feed(engine, [{ name: 'A', src: KEKW, n: 2 }], 2, false)
    expect(tips(track)).toEqual(['A · 6', 'B · 3'])
    feed(engine, emotes.slice(1), 2, true, { name: 'Z', src: POG, n: 5 })
    expect(tips(track)).toEqual(['A · 6', 'B · 6', 'Z · 5', 'C · 2', 'D · 1'])
    expect(track.querySelector<HTMLElement>('.pulse-tube-lead')!.dataset.tip).toBe('Z · 5')
    engine.destroy()
  })

  it('sizes and dims by depth, and a repeat past a size step moves nearer', () => {
    const { track, engine } = tube()
    feed(engine, [{ name: 'A', src: KEKW, n: 1 }, { name: 'B', src: KEKW, n: 6 }], 2, false)
    const [a, b] = floats(track)
    expect([a.style.scale, a.style.opacity]).toEqual([String(20 / 28), '0.72'])
    expect([b.style.scale, b.style.opacity]).toEqual(['1', '1'])
    feed(engine, [{ name: 'A', src: KEKW, n: 2 }], 2, false)
    expect([a.style.scale, a.style.opacity, a.dataset.tip]).toEqual([String(24 / 28), '0.92', 'A · 3'])
    engine.destroy()
  })

  it('pops new ones in on the right 40%, never on top of another, and queues them past the edge when that side is full; a leader near the middle', () => {
    for (let run = 0; run < 20; run++) {
      const { track, engine } = tube()
      feed(engine, [{ name: 'A', src: KEKW, n: 6 }, { name: 'B', src: KEKW, n: 1 }, { name: 'C', src: KEKW, n: 3 }], 4, true, { name: 'Z', src: POG, n: 5 })
      const [z] = floats(track)
      expect(centre(z)).toBeGreaterThanOrEqual(0.46 * 300 - 0.1)
      expect(centre(z)).toBeLessThanOrEqual(0.62 * 300 + 0.1)
      const all = floats(track).map(el => ({ x: centre(el), w: 28 * Number(el.style.scale) }))
      all.slice(1).forEach(({ x }, i) => {
        expect(x).toBeGreaterThanOrEqual(0.58 * 300 - 0.1)
        // Past the right 40% only when it was full: then it waits beyond every earlier float and slides in (the board's rule).
        if (x > 0.92 * 300 + 0.1) expect(x).toBeGreaterThan(Math.max(...all.slice(0, i + 1).map(one => one.x)))
      })
      for (const [i, one] of all.entries()) for (const other of all.slice(i + 1)) {
        expect(Math.abs(one.x - other.x)).toBeGreaterThanOrEqual((one.w + other.w) / 2 + 6 - 0.2)
      }
      engine.destroy()
      document.body.replaceChildren()
      vi.useRealTimers()
    }
    // Ten arrivals with no drift fill the right side: the rest wait past it, each beyond the ones before.
    const { track, engine } = tube()
    for (let s = 0; s < 5; s++) feed(engine, [{ name: `q${s}a`, src: KEKW, n: 2 }, { name: `q${s}b`, src: KEKW, n: 2 }], 4, false)
    const xs = floats(track).map(centre)
    expect(xs).toHaveLength(10)
    expect(xs.filter(x => x > 0.92 * 300 + 0.1).length).toBeGreaterThanOrEqual(5)
    xs.forEach((x, i) => { if (x > 0.92 * 300 + 0.1) expect(x).toBeGreaterThan(Math.max(...xs.slice(0, i))) })
    engine.destroy()
  })

  it('lays out the first load at rest from the left, nearest first, and again when a wide picture loads late', () => {
    const loads: (() => void)[] = []
    const listen = HTMLImageElement.prototype.addEventListener
    vi.spyOn(HTMLImageElement.prototype, 'addEventListener').mockImplementation(function (this: HTMLImageElement, type: string, fn: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
      if (type !== 'load') return listen.call(this, type, fn, options)
      // A 2:1 picture that loads after the row is laid out.
      loads.push(() => {
        Object.defineProperty(this, 'naturalWidth', { value: 56 })
        Object.defineProperty(this, 'naturalHeight', { value: 28 })
        ;(fn as () => void)()
      })
    })
    const { track, engine } = tube()
    engine.seed(['A', 'B', 'C', 'D'].map((name, i) => ({ name, src: `${KEKW}?seed=${name}`, n: 6 - i })))
    const lefts = () => floats(track).map(el => Number(/^([-\d.]+)px/.exec(el.style.translate)?.[1]))
    expect(floats(track).map(el => el.style.scale)).toEqual(['1', '1', String(24 / 28), String(24 / 28)])
    // 28, 28, 24 and 24 px on screen, 8 px apart from 8 px (each placed by its 28 px box's left).
    expect(lefts()).toEqual([8, 44, 78, 110])
    for (const load of loads) load()
    // Now 56, 56, 48 and 48 px: laid out again, still 8 px apart, nothing overlapping.
    expect(lefts()).toEqual([8, 72, 132, 188])
    engine.destroy()
  })

  it('never lands an arrival from before the tube was cleared', () => {
    const { track, engine } = tube()
    engine.second([{ name: 'A', src: KEKW, n: 2 }, { name: 'B', src: KEKW, n: 1 }], 2, false)
    expect(tips(track)).toEqual(['A · 2'])
    engine.seed([])
    vi.advanceTimersByTime(1000)
    expect(floats(track)).toHaveLength(0)
    engine.second([{ name: 'A', src: KEKW, n: 2 }, { name: 'B', src: KEKW, n: 1 }], 2, false)
    engine.destroy()
    vi.advanceTimersByTime(1000)
    expect(floats(track)).toHaveLength(0)
  })

  it('starts a first-load row at rest, even after chat had it moving', () => {
    const run = frames()
    const { track, engine } = tube()
    feed(engine, [{ name: 'A', src: KEKW, n: 2 }], 8, false)
    run(10)
    engine.stop()
    engine.seed([{ name: 'B', src: `${KEKW}?rest`, n: 3 }])
    const at = floats(track).map(el => el.style.translate)
    // Not loaded yet: a square the height of the row, not a canvas's own 300 × 150.
    expect(floats(track)[0].querySelector('canvas')!.style.width).toBe('28px')
    track.ownerDocument.dispatchEvent(new Event('visibilitychange'))
    run(30)
    expect(floats(track).map(el => el.style.translate)).toEqual(at)
    expect(track.querySelectorAll('.pulse-tube-fl > img')).toHaveLength(0)
    engine.destroy()
  })

  it('positions with translate, so a pop-in or nudge grows the emote in place', () => {
    const animate = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true })
    try {
      const { track, engine } = tube(false)
      feed(engine, [{ name: 'A', src: KEKW, n: 2 }], 2, false)
      feed(engine, [{ name: 'A', src: KEKW, n: 2 }], 2, false)
      const [a] = floats(track)
      expect(a.style.transform).toBe('')
      expect(a.style.translate).toMatch(/^[-\d.]+px [-\d.]+px$/)
      // The pop-in, then the nudge: both on `scale` alone, which grows around the centre.
      expect(animate).toHaveBeenCalledTimes(2)
      for (const [keyframes] of animate.mock.calls) for (const step of keyframes as Keyframe[]) expect(Object.keys(step).filter(key => key !== 'offset')).toEqual(expect.arrayContaining(['scale']))
      expect(JSON.stringify(animate.mock.calls)).not.toContain('transform')
      engine.destroy()
    } finally {
      delete (HTMLElement.prototype as { animate?: unknown }).animate
    }
  })

  it('plays at most six pictures, the five newest and the leader, and none at rest or on a hidden tab', () => {
    const run = frames()
    const { track, engine } = tube()
    const playing = () => track.querySelectorAll('.pulse-tube-fl > img').length
    feed(engine, [{ name: 'L0', src: KEKW, n: 2 }], 5, true, { name: 'Z', src: POG, n: 5 })
    for (let s = 1; s < 6; s++) {
      feed(engine, [{ name: `e${s}a`, src: KEKW, n: 2 }, { name: `e${s}b`, src: KEKW, n: 1 }], 5, false)
      run(10)
      expect(playing()).toBeLessThanOrEqual(6)
    }
    expect(playing()).toBe(6)
    expect(track.querySelector('.pulse-tube-lead > img')).not.toBeNull()
    // The newest play; the oldest non-leader shows its still frame.
    const others = floats(track).filter(el => !el.classList.contains('pulse-tube-lead'))
    expect(others.slice(-5).every(el => el.firstElementChild!.tagName === 'IMG')).toBe(true)
    expect(others[0].firstElementChild!.tagName).toBe('CANVAS')
    expect((others.at(-1)!.firstElementChild as HTMLImageElement).src).toBe(KEKW)

    // A hidden tab plays nothing, even as chat goes on; back in view, the newest play again.
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(playing()).toBe(0)
    feed(engine, [{ name: 'h', src: KEKW, n: 2 }], 5, false)
    expect(playing()).toBe(0)
    delete (document as { hidden?: boolean }).hidden
    document.dispatchEvent(new Event('visibilitychange'))
    expect(playing()).toBe(6)

    // Quiet for 4 seconds: drift and bob ease to a stop, everything goes still and the frame loop ends.
    for (let s = 0; s < 4; s++) feed(engine, [], 0, false)
    run(60)
    expect(playing()).toBe(0)
    const at = floats(track).map(el => el.style.translate)
    const asked = vi.mocked(requestAnimationFrame).mock.calls.length
    run(30)
    expect(floats(track).map(el => el.style.translate)).toEqual(at)
    expect(vi.mocked(requestAnimationFrame).mock.calls.length).toBe(asked)
    engine.destroy()
  })

  it('takes nothing new while pointed at, but keeps counting', () => {
    const { box, track, engine } = tube()
    feed(engine, [{ name: 'A', src: KEKW, n: 2 }], 2, false)
    box.dispatchEvent(new Event('pointerenter'))
    feed(engine, [{ name: 'A', src: KEKW, n: 3 }, { name: 'B', src: KEKW, n: 4 }], 2, false)
    expect(tips(track)).toEqual(['A · 5'])
    box.dispatchEvent(new Event('pointerleave'))
    feed(engine, [{ name: 'B', src: KEKW, n: 4 }], 2, false)
    expect(tips(track)).toEqual(['A · 5', 'B · 4'])
    engine.destroy()
  })

  it('fills with faces in a busy, varied chat, and stays sparse only when chat repeats the same few', () => {
    const go = (names: string[], seconds: number, perSecond: number) => {
      const run = frames()
      // Spots and bobs are random: a fixed seed keeps the count the same each run.
      let seed = 7
      vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
      const { track, engine } = tube()
      for (let s = 0; s < seconds; s++) {
        engine.second(Array.from({ length: perSecond }, (_, i) => ({ name: names[(s * perSecond + i) % names.length], src: KEKW, n: 2 })), 10, false)
        for (let f = 0; f < 10; f++) {
          vi.advanceTimersByTime(100)
          run(6)
        }
      }
      const shown = floats(track).filter(el => centre(el) > -4 && centre(el) < 300).length
      engine.destroy()
      vi.useRealTimers()
      vi.restoreAllMocks()
      return shown
    }
    const varied = go(Array.from({ length: 40 }, (_, i) => `e${i}`), 20, 3)
    const few = go(['A', 'B'], 20, 2)
    expect(varied).toBeGreaterThanOrEqual(8)
    expect(varied).toBeLessThanOrEqual(12)
    // Two names over and over: each repeat in the right half grows its float instead (the board's rule), so few show.
    expect(few).toBeLessThanOrEqual(4)
  })

  it('never draws an emote it has no picture for', () => {
    const { track, engine } = tube()
    feed(engine, [{ name: 'nopic', n: 3 }], 1, false)
    expect(floats(track)).toHaveLength(0)
    engine.destroy()
  })

  it('draws a still row with what it is at its right', () => {
    const { track, engine } = tube()
    engine.still({ rows: [{ name: 'KEKW', src: KEKW, n: 9 }, { name: 'Pog', src: POG, n: 2 }], label: 'Last 30 s', unit: 'in 30 s', key: 'w' }, false)
    expect(track.querySelector('.pulse-tube-rlab')!.textContent).toBe('Last 30 s')
    expect([...track.querySelectorAll('canvas')].map(el => el.dataset.tip)).toEqual(['KEKW · 9 in 30 s', 'Pog · 2 in 30 s'])
    expect(engine.moving()).toBe(false)
    expect(engine.names()).toEqual(['KEKW', 'Pog'])
    engine.destroy()
  })
})

describe('top-slot.js', () => {
  it('injects the fixed script into the sender’s tab and frame, and takes nothing from the caller', async () => {
    const executeScript = vi.fn().mockResolvedValue([])
    expect(HOSTED_CHUNK_FILES.TOP_SLOT_SCRIPT).toBe('content/top-slot.js')
    expect(await injectHostedChunk({ executeScript }, { id: 'ext', frameId: 0, tab: { id: 3 } as chrome.tabs.Tab }, 'TOP_SLOT_SCRIPT')).toBe(true)
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 3, frameIds: [0] }, world: 'ISOLATED', files: ['content/top-slot.js'] })
    expect(parseBackgroundRequest({ type: 'TOP_SLOT_SCRIPT' })).toEqual({ type: 'TOP_SLOT_SCRIPT' })
    expect(parseBackgroundRequest({ type: 'TOP_SLOT_SCRIPT', files: ['evil.js'] })).toBeNull()
    expect(MESSAGE_SENDER_SCOPE.TOP_SLOT_SCRIPT).toBe('twitch-any')
  })

  it('stays out of the content script, which keeps only the reserved row', () => {
    const graph = contentScriptModules()
    expect(graph).toContain('src/ui/topSlot/TopSlotHost.tsx')
    expect(graph.filter(file => file.startsWith('src/ui/topSlot/') && !file.endsWith('TopSlotHost.tsx'))).toEqual([])
    // Every module the script takes from the host is one the content script already runs.
    for (const file of Object.keys(TOP_SLOT_SHARED_MODULES)) expect(graph).toContain(file)
  })

  it('in a build, top-slot.js takes React from twitch.js', () => {
    const contentBundle = resolve(root, 'dist/content/twitch.js')
    const chunkPath = resolve(root, 'dist/content/top-slot.js')
    if (!existsSync(contentBundle) || !existsSync(chunkPath)) return
    const chunk = readFileSync(chunkPath, 'utf8')
    expect(chunk).toContain('Widgets for the top')
    expect(chunk).toContain('__pulseTopSlotHost')
    expect(chunk.includes('react.transitional.element')).toBe(false)
    expect(readFileSync(contentBundle, 'utf8')).toContain('TOP_SLOT_SCRIPT')
  })
})

describe('the still tube in a busy chat', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.replaceChildren()
  })

  it('redraws the last 30 s at most every 5 s, whatever else changes each second', async () => {
    savedTube()
    vi.useFakeTimers()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    globalThis.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia
    const host = document.createElement('div')
    document.body.append(host)
    const view = createRoot(host)
    const draw = (i: number) => act(() => view.render(
      <TopSlot mode="live" payload={payload([minute(0), minute(60)], { currentOffsetSeconds: i })} backendUrl="https://api.streampulse.stream"
        chat="a" spike={i % 2 ? { at: i } : undefined} editing={false} />,
    ))
    await draw(0)
    await flush()
    expect(document.querySelector('.pulse-tube-track')).not.toBeNull()
    const start = stillDraws.count
    const names = ['KEKW', 'Pog', 'LUL', 'ggClap', 'wowPop', 'pulseHype']
    for (let i = 1; i <= 15; i++) {
      await act(async () => {
        vi.advanceTimersByTime(500)
        chatFeed.listener?.({ perMinute: 600, emotes: [{ name: names[i % 6], src: KEKW, n: i }, { name: names[(i + 1) % 6], src: POG, n: 2 }] })
        vi.advanceTimersByTime(500)
      })
      await draw(i)
    }
    expect(document.querySelector('.pulse-tube-rlab')?.textContent).toBe('Last 30 s')
    // 15 busy seconds: the first second draws the window, then one more every 5 s.
    expect(stillDraws.count - start).toBeLessThanOrEqual(4)
    act(() => view.unmount())
  })
})

describe('edit mode at the top', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.body.replaceChildren()
  })

  it('scrolls the panel by what edit mode adds under the top only when an island was held, never for Arrange or the top', async () => {
    savedTube()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    // The top is 36 px; in edit mode the rows under it add 131 px.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('pulse-top') ? (this.querySelector('.pulse-top-motion, .pulse-top-gal') ? 167 : 36) : 0
    })
    const body = document.createElement('div')
    body.className = 'pulse-panel-body'
    let scrollTop = 200
    Object.defineProperty(body, 'scrollTop', { get: () => scrollTop, set: (value: number) => { scrollTop = Math.max(0, value) } })
    document.body.append(body)
    const view = createRoot(body)
    const draw = (editing: boolean, onEdit?: () => void, held?: boolean) => act(() => view.render(
      <TopSlot mode="live" payload={payload([minute(0), minute(60)])} backendUrl="https://api.streampulse.stream" editing={editing} onEdit={onEdit} held={editing && held} />,
    ))
    const gallery = () => body.querySelector('[role="group"][aria-label="Widgets for the top"]')
    await draw(false)
    await flush()
    // Opened by holding an island: Change top shows, the gallery stays shut, and the island stays under the pointer.
    await draw(true, undefined, true)
    expect(scrollTop).toBe(331)
    expect(body.querySelector('.pulse-top-chg')?.textContent).toBe('Change top')
    expect(gallery()).toBeNull()
    await draw(false)
    expect(scrollTop).toBe(200)

    // Opened by the Arrange button: nothing is under the pointer, so the panel stays where it is, on Done too.
    await draw(true)
    expect(scrollTop).toBe(200)
    expect(gallery()).toBeNull()
    await draw(false)
    expect(scrollTop).toBe(200)

    // Opened by a hold on the top itself: the gallery opens and the top stays in view.
    vi.useFakeTimers()
    const onEdit = vi.fn()
    await draw(false, onEdit)
    const top = body.querySelector<HTMLElement>('.pulse-top')!
    // A plain click (released before the hold) opens nothing (audit 2 Dec: the release listener was the no-op).
    top.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true, clientX: 10, clientY: 10 }))
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, isPrimary: true, clientX: 10, clientY: 10 }))
    act(() => { vi.advanceTimersByTime(460) })
    expect(onEdit).not.toHaveBeenCalled()
    top.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true, clientX: 10, clientY: 10 }))
    act(() => { vi.advanceTimersByTime(460) })
    expect(onEdit).toHaveBeenCalledTimes(1)
    await draw(true, onEdit)
    expect(scrollTop).toBe(200)
    expect(gallery()).not.toBeNull()
    expect(body.querySelector('.pulse-top-chg')?.textContent).toBe('Hide widgets')
    act(() => view.unmount())
  })

  it('reads the top’s height only on the render that flips edit mode', async () => {
    savedTube()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    let reads = 0
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      if (!this.classList.contains('pulse-top')) return 0
      reads += 1
      return 36
    })
    const body = document.createElement('div')
    body.className = 'pulse-panel-body'
    document.body.append(body)
    const view = createRoot(body)
    const draw = (editing: boolean, last: number) => act(() => view.render(
      <TopSlot mode="live" payload={payload([minute(0), minute(last)])} backendUrl="https://api.streampulse.stream" editing={editing} />,
    ))
    await draw(false, 60)
    await flush()
    reads = 0
    // New polls redraw the top without a layout read.
    await draw(false, 120)
    await draw(false, 180)
    expect(reads).toBe(0)
    await draw(true, 180)
    expect(reads).toBeGreaterThan(0)
    act(() => view.unmount())
  })

  it('opens the gallery from Change top, picks small ones into halves, and keeps a lone one on the left after Done', async () => {
    savedTube()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    // The tube leaves and comes back here: its frames are stubbed, as the tube's own tests do.
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 0)
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => undefined)
    const host = document.createElement('div')
    document.body.append(host)
    const view = createRoot(host)
    const draw = (editing: boolean) => act(() => view.render(
      <TopSlot mode="live" payload={payload([minute(0), minute(60)])} backendUrl="https://api.streampulse.stream" editing={editing} onEdit={() => undefined} />,
    ))
    const click = (el: Element | null | undefined) => act(() => { (el as HTMLElement).click() })
    const tile = (name: string) => [...host.querySelectorAll('.pulse-top-tile')].find(el => el.querySelector('b')?.textContent === name)
    await draw(false)
    await flush()
    await draw(true)
    await click(host.querySelector('.pulse-top-chg'))
    const group =host.querySelector('[role="group"][aria-label="Widgets for the top"]')!
    expect(group).not.toBeNull()
    // It opens on the size on top now: the tube is wide.
    expect(host.querySelectorAll('.pulse-top-tile')).toHaveLength(8)
    expect(tile('Emote tube')!.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('.pulse-top-motion')).not.toBeNull()
    await click([...host.querySelectorAll('[role="radio"]')].find(el => el.textContent === 'Small'))
    expect(host.querySelectorAll('.pulse-top-tile')).toHaveLength(10)
    expect(host.querySelector('.pulse-top-gtop > span')!.textContent).toBe('Two side by side')
    await click(tile('Viewers'))
    expect(host.querySelector('.pulse-top-motion')).toBeNull()
    expect(tile('Viewers')!.querySelector('.pulse-top-tag')!.textContent).toBe('Left')
    expect(host.querySelector('.pulse-top-gtop > span')!.textContent).toBe('Next: right half')
    let halves = host.querySelectorAll('.pulse-top-half')
    expect(halves[1].textContent).toBe('Add a small one')
    expect(halves[1].hasAttribute('data-at')).toBe(true)
    // Done: the lone small one keeps the left half; the right is left empty.
    await draw(false)
    halves = host.querySelectorAll('.pulse-top-half')
    expect(halves).toHaveLength(2)
    expect(halves[0].textContent).toContain('no count yet')
    expect(halves[1].textContent).toBe('')
    // Back in edit mode, removing the last small one brings the tube back and the gallery to the wide ones.
    await draw(true)
    await click(host.querySelector('.pulse-top-chg'))
    expect(host.querySelectorAll('.pulse-top-tile')).toHaveLength(10)
    await click(tile('Viewers'))
    expect(host.querySelectorAll('.pulse-top-tile')).toHaveLength(8)
    expect(host.querySelector('.pulse-tube[role="img"]')).not.toBeNull()
    await click(host.querySelector('.pulse-top-chg'))
    expect(host.querySelector('[aria-label="Widgets for the top"]')).toBeNull()
    act(() => view.unmount())
  })

  it('keeps a 450 ms hold on the top alive when the parent re-renders mid-hold via usePanelArrange', async () => {
    savedTube()
    vi.useFakeTimers()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const prevArrange = globalThis.__pulseArrange
    globalThis.__pulseArrange = () => null
    const host = document.createElement('div')
    document.body.append(host)
    const view = createRoot(host)
    const seenOpen: Array<(() => void) | undefined> = []
    let opened = false
    function Harness({ tick }: { tick: number }) {
      const arrange = usePanelArrange(null, true)
      seenOpen.push(arrange.open)
      if (arrange.arranging) opened = true
      return (
        <TopSlot
          mode="live"
          payload={payload([minute(0), minute(60)], { currentOffsetSeconds: tick })}
          backendUrl="https://api.streampulse.stream"
          editing={arrange.arranging}
          onEdit={arrange.open}
        />
      )
    }
    try {
      await act(() => view.render(<Harness tick={1} />))
      await flush()
      const top = host.querySelector<HTMLElement>('.pulse-top')!
      top.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true, clientX: 10, clientY: 10 }))
      act(() => { vi.advanceTimersByTime(200) })
      // Simulate a poll / chat tick re-rendering Overlay mid-hold.
      await act(() => view.render(<Harness tick={2} />))
      expect(seenOpen[0]).toBeTypeOf('function')
      expect(seenOpen.at(-1)).toBe(seenOpen[0])
      act(() => { vi.advanceTimersByTime(260) })
      await flush()
      expect(opened).toBe(true)
      expect(host.querySelector('[role="group"][aria-label="Widgets for the top"]')).not.toBeNull()
    } finally {
      act(() => view.unmount())
      globalThis.__pulseArrange = prevArrange
    }
  })
})

describe('the seventeen widgets', () => {
  const start = Date.parse('2026-11-30T14:42:00Z')
  // Ten finished minutes; the last (0:09) ended a minute ago.
  const now = start + 660_000
  const emotes = [{ name: 'KEKW', count: 9, imageUrl: KEKW }, { name: 'Pog', count: 2, imageUrl: POG }]
  const minutes = Array.from({ length: 10 }, (_, i) => minute(i * 60, { viewerCount: 1000 + i * 100, viewerSamples: 2, chatCount: 10 + i, totalEmoteCount: 5, topEmotes: emotes }))
  const full = payload(minutes, {
    startedAt: new Date(start).toISOString(), peakViewers: 1800, topEmotes: [{ name: 'KEKW', count: 4100, imageUrl: KEKW }, { name: 'Pog', count: 1900, imageUrl: POG }],
    games: [0, 1, 2, 3, 4].map(i => ({ gameName: `Game ${i}`, offsetSeconds: i * 120, durationSeconds: 120 })),
  })
  const early = payload([], { startedAt: new Date(now - 30_000).toISOString() })
  const point = (offsetSeconds: number, lead: string): LiveHeatPoint =>
    ({ offsetSeconds, topEmotes: [{ key: lead, name: lead, count: 4, imageUrl: lead === 'Pog' ? POG : KEKW }] } as unknown as LiveHeatPoint)
  // The chart's list, ranked by reaction: the latest spike is not first.
  const spikes = [point(120, 'KEKW'), point(480, 'Pog'), point(300, 'KEKW')]
  const faces = (extra: Partial<Faces> = {}): Faces => ({
    payload: full, backendUrl: 'https://api.streampulse.stream', now, saves: { count: 3, open: () => undefined }, spikes,
    chat: { perMinute: 240, rows: [{ name: 'LUL', src: KEKW, n: 7 }], gone: false }, editing: false, still: false, ...extra,
  })
  const host = document.createElement('div')
  const view = createRoot(host)
  const text = (id: TopWidget, x: Faces = faces()) => {
    const f = face(id, x)
    act(() => view.render(<><div className="t">{f.top}</div><div className="l1">{f.l1}</div><div className="l2">{f.l2}</div></>))
    return { top: host.querySelector('.t')!.textContent, l1: host.querySelector('.l1')!.textContent, l2: host.querySelector('.l2')!.textContent }
  }
  // Right now's figures for `full`: 1,900 now, up 500 on five minutes ago.
  const fresh: TopViewers = { count: 1900, delta5m: 500, state: 'fresh' }

  it('picks the latest spike by offset, and counts spikes over the whole stream', () => {
    expect(latestSpike(spikes)?.offsetSeconds).toBe(480)
    expect(latestSpike([])).toBeUndefined()
    expect(text('spike')).toEqual({ top: 'Spike at 0:08Pog · 3m agoJump ›', l1: 'Spike at 0:08', l2: 'Pog · 3m ago' })
    expect(text('spike', faces({ spikes: [point(480, 'EZ')] }))).toMatchObject({ l2: 'EZ led · 3m ago' })
    expect(text('spikes')).toMatchObject({ top: '3spikes', l2: 'Whole stream' })
    expect(text('spikes', faces({ spikes: [] }))).toMatchObject({ top: '0none yet', l2: 'None yet' })
    expect(text('spike', faces({ spikes: [] }))).toMatchObject({ top: 'No spikes yet this stream', l1: '—' })
  })

  it('keeps the spike time, the age and Jump whole: "led" goes past two letters, the name past four', () => {
    // Up to four letters the name stays, without "led".
    const four = faces({ spikes: [point(480, 'KEKW')] })
    expect(text('spike', four)).toEqual({ top: 'Spike at 0:08KEKW · 3m agoJump ›', l1: 'Spike at 0:08', l2: 'KEKW · 3m ago' })
    const top = host.querySelector('.t')!
    expect(top.querySelector('.pulse-top-name')!.classList.contains('pulse-top-fix')).toBe(true)
    expect(top.querySelector('.pulse-top-note > .pulse-top-fix')!.textContent).toBe('KEKW')
    expect(top.querySelector('.pulse-top-note > .pulse-top-rest')!.textContent).toBe(' · 3m ago')
    expect(top.querySelector('.pulse-top-emote')!.getAttribute('title')).toBe('KEKW')
  })

  for (const name of ['Kappa', 'peepoHappy', 'HyperMegaLongEmoteName']) {
    it(`past four letters (${name.length}) only the name text goes: the picture on the left stays, on the face and in the tile`, () => {
      const long = faces({ spikes: [point(480, name)] })
      // "[picture] Spike at 0:08 · 3m ago · Jump": no name text anywhere, the age whole.
      expect(text('spike', long)).toEqual({ top: 'Spike at 0:083m agoJump ›', l1: 'Spike at 0:08', l2: '3m ago' })
      for (const line of [host.querySelector('.t')!, host.querySelector('.l2')!]) {
        const note = line.querySelector('.pulse-top-note')!
        expect(note.querySelector('.pulse-top-fix, .pulse-top-emote')).toBeNull()
        expect(note.querySelector('.pulse-top-rest')!.textContent).toBe('3m ago')
      }
      // The normal pictures stay: 24 px leading the face, 16 px leading the tile's first line, each named in full.
      for (const [line, size] of [['.t', '24px'], ['.l1', '16px']] as const) {
        const pictures = host.querySelectorAll<HTMLElement>(`${line} .pulse-top-emote`)
        expect(pictures).toHaveLength(1)
        expect(pictures[0].style.height).toBe(size)
        expect(pictures[0].getAttribute('title')).toBe(name)
        expect(pictures[0].getAttribute('aria-label')).toBe(name)
      }
      expect(host.querySelector('.t .pulse-top-glyph')).toBeNull()
      act(() => view.render(<>{face('spike', { ...long, onJump: () => undefined }).top}</>))
      expect(host.querySelector('button')!.getAttribute('aria-label')).toBe(`Jump to the spike at 0:08, ${name} led`)
    })
  }

  it('jumps to the latest spike, and in edit mode its link does not act', () => {
    const onJump = vi.fn()
    act(() => view.render(<>{face('spike', faces({ onJump })).top}</>))
    act(() => host.querySelector('button')!.click())
    expect(onJump).toHaveBeenCalledWith(spikes[1])
    act(() => view.render(<>{face('spike', faces({ onJump, editing: true })).top}</>))
    expect(host.querySelector('button')).toBeNull()
  })

  it('shows Right now’s viewers with their age, the change over 5 minutes and the peak, or says why not', () => {
    expect(text('viewers', faces({ viewers: fresh }))).toMatchObject({ top: '1,9001m ago', l2: '1m ago' })
    expect(text('vchange', faces({ viewers: fresh }))).toMatchObject({ top: '+5005m · 1m ago', l2: 'Over 5 min · 1m ago' })
    // Right now writes the change in full; so does the top.
    expect(text('vchange', faces({ viewers: { ...fresh, delta5m: -12_345 } })).top).toBe('-12,3455m · 1m ago')
    // From the live viewer snapshot: its own age.
    expect(text('viewers', faces({ viewers: { ...fresh, count: 2100, ageSeconds: 130 } }))).toMatchObject({ top: '2,1002m ago' })
    // A count of unknown age says so in full on the face: at 340 px "age unknown" fits in a half only without the icon,
    // which still marks the tile.
    expect(text('viewers', faces({ viewers: { ...fresh, state: 'unknown', delta5m: null, ageSeconds: null } }))).toMatchObject({ top: '1,900age unknown', l1: '1,900', l2: 'Age unknown' })
    expect(host.querySelector('.t svg')).toBeNull()
    expect(host.querySelector('.l1 svg')).not.toBeNull()
    // Right now shows "—" (a stale count, or its change while viewer data is delayed): so do they.
    const stale: TopViewers = { count: null, delta5m: null, state: 'stale', lastKnown: 15_800, ageSeconds: 600 }
    // Right now's "Last known 15.8K · 10m ago": the face keeps the last count big, "last" before it in place of
    // the icon, so an old count never looks current, and its age after it.
    expect(text('viewers', faces({ viewers: stale }))).toMatchObject({ top: 'last15.8K10m ago', l1: '15.8K', l2: 'Last 15.8K · 10m ago' })
    expect(host.querySelector('.t .pulse-top-big')!.textContent).toBe('15.8K')
    expect(host.querySelector('.t svg')).toBeNull()
    expect(host.querySelector('.l1 svg')).not.toBeNull()
    expect(text('vchange', faces({ viewers: stale }))).toMatchObject({ top: '—last 15.8K', l2: 'Count is old' })
    expect(text('vchange', faces({ viewers: { ...stale, lastKnown: undefined } }))).toMatchObject({ top: '—count is old', l2: 'Count is old' })
    expect(text('vchange', faces({ viewers: { ...fresh, delta5m: null } }))).toMatchObject({ top: '—5m', l2: 'Over 5 min' })
    expect(text('viewers', faces({ payload: early }))).toMatchObject({ top: '—no count yet', l2: 'No count yet' })
    expect(text('vchange', faces({ payload: early }))).toMatchObject({ top: '—no count yet' })
    expect(text('vchange', faces({ payload: { ...full, rollups: minutes.slice(0, 4) }, viewers: { ...fresh, delta5m: null } }))).toMatchObject({ top: '—needs 5 min', l2: 'Needs 5 minutes' })
    expect(text('peakv')).toMatchObject({ top: '1,800peak', l2: 'This stream' })
    // No peak from the server yet: the highest recorded minute. The tile says so; "peak, recorded" was cut in a half.
    expect(text('peakv', faces({ payload: { ...full, peakViewers: undefined } }))).toMatchObject({ top: '1,900peak', l2: 'Recorded minutes' })
    expect(text('peakv', faces({ payload: early }))).toMatchObject({ top: '—no count yet' })
  })

  it('takes the top’s viewer figures from Right now’s own: the same count, change and "—"', () => {
    expect(topViewersFor(full, null, true, 600)).toEqual({ count: 1900, delta5m: 500, state: 'fresh', lastKnown: undefined, ageSeconds: undefined })
    // The viewer timeline is delayed (newest sample over 2 minutes old): Right now's change is "—".
    expect(topViewersFor(full, null, true, 1200).delta5m).toBeNull()
    // A live snapshot wins, with its age; a stale one is "—" and "Last known".
    expect(topViewersFor(full, { viewerCount: 2100, freshnessSeconds: 40 }, true, 600)).toMatchObject({ count: 2100, ageSeconds: 40, state: 'fresh' })
    expect(topViewers({ currentViewers: 2100, viewerDelta5m: null, viewerState: 'stale', viewerSource: 'liveMetadata' }, { viewerCount: 2100, freshnessSeconds: 900 }, false))
      .toEqual({ count: null, delta5m: null, state: 'stale', lastKnown: 2100, ageSeconds: 900 })
    // No viewer sample in any minute, or no minutes yet: no count and no change, never 0.
    for (const none of [payload([minute(0), minute(60)], { startedAt: full.startedAt }), payload([], { startedAt: full.startedAt })]) {
      const top = topViewersFor(none, null, true, 600)
      expect(top.count).toBeNull()
      expect(top.delta5m).toBeNull()
    }
  })

  it('reads chat and emotes a minute from the last finished minute, and a left-out count as unknown', () => {
    expect(minuteRate(full, 'chatCount').n).toBe(19)
    expect(text('pace').top).toMatch(/^19\/min/)
    expect(text('emin').top).toMatch(/^5\/min/)
    expect(minuteRate(payload([minute(0, { chatCount: undefined as unknown as number })]), 'chatCount')).toEqual({ n: null, trend: 'stable' })
    expect(text('pace', faces({ payload: early }))).toMatchObject({ top: '—/min', l2: 'Last minute' })
  })

  it('draws the chat line with a gap for a minute not recorded, and waits for two minutes', () => {
    expect(chatLine(payload([minute(0, { chatCount: 5 }), minute(60, { chatCount: 7 }), minute(180, { chatCount: 9 })]))).toEqual([5, 7, null, 9])
    expect(chatLine(payload([minute(0)]))).toEqual([])
    expect(text('line')).toMatchObject({ top: '19/min · 0:09', l2: '19/min at 0:09' })
    expect(host.querySelector('.pulse-top-spark')).not.toBeNull()
    expect(text('line', faces({ payload: early }))).toMatchObject({ top: 'Waiting for the first minutes', l1: '—' })
  })

  it('shows the top emotes of the last minute and of the stream so far', () => {
    expect(text('top')).toMatchObject({ top: '92Last min · 0:09', l2: 'Last min · 0:09' })
    expect(text('sofar')).toMatchObject({ top: '4.1K1.9KThis stream', l2: 'This stream so far' })
    expect(text('top', faces({ payload: early }))).toMatchObject({ top: 'Waiting for the first minute', l1: '—' })
    expect(text('sofar', faces({ payload: early }))).toMatchObject({ top: 'No emotes counted yet', l1: '—' })
  })

  it('shows the game on now, the games so far with a fold past four, and the stream clock', () => {
    expect(text('game')).toMatchObject({ top: 'Game 43m', l1: 'Game 4', l2: '3m on it' })
    expect(text('games')).toMatchObject({ top: '+12m2m2m3m5 games', l2: '5 games · 11m' })
    expect(text('games', faces({ payload: early }))).toMatchObject({ top: 'No games yet', l1: '—' })
    expect(text('clock')).toMatchObject({ top: '11mon air' })
    expect(text('clock').l2).toMatch(/^Started /)
    expect(text('clock', faces({ payload: payload([]) }))).toMatchObject({ top: '—', l2: 'No start time' })
  })

  it('reads chat on screen for Chat right now and Top emote now, and says when chat is hidden', () => {
    const hidden = faces({ chat: { rows: [], gone: true } })
    expect(text('chatnow')).toMatchObject({ top: '240/min now', l2: 'From chat on screen' })
    expect(text('chatnow', hidden)).toMatchObject({ top: '—chat hidden', l2: 'Needs chat showing' })
    // Its first seconds, before chat has been read for a while: neutral, as Right now's pill says it.
    expect(text('chatnow', faces({ chat: { rows: [], gone: false } }))).toMatchObject({ top: '—collecting', l2: 'Collecting' })
    expect(text('topnow')).toMatchObject({ top: 'LUL7 in 30 s', l2: '7 in the last 30 s' })
    // The spike's rule: the picture always shows and carries the full name, since the name text leaves
    // when it would cut "N in 30 s" (measured on screen, so jsdom keeps it).
    const picture = host.querySelector('.t .pulse-top-emote')!
    expect([picture.getAttribute('title'), picture.getAttribute('aria-label')]).toEqual(['LUL', 'LUL'])
    expect(text('topnow', hidden)).toMatchObject({ top: 'KEKWlast minute', l2: 'Chat hidden' })
    expect(text('topnow', faces({ payload: early, chat: { rows: [], gone: true } }))).toMatchObject({ top: 'Waiting for the first minute' })
    // "Last minute · chat hidden" was cut in its 340 px tile.
    expect(text('tube', hidden).l2).toBe('Chat hidden')
    expect(text('tube', faces({ still: true })).l2).toBe('Still · last minute')
    expect(text('tube').l2).toBe('Moves with chat')
  })

  it('plays Top emote now from chat’s own picture, still under reduced motion, and brings a new one in', () => {
    const motion = (reduce: boolean) => {
      globalThis.matchMedia = ((query: string) => ({ matches: reduce && query.includes('reduce'), addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia
    }
    const rows = (name: string, n: number) => faces({ chat: { perMinute: 240, rows: [{ name, src: KEKW, n }], gone: false } })
    const pic = () => host.querySelector<HTMLElement>('.t .pulse-top-emote')!
    act(() => view.render(null))
    motion(false)
    // The name is checked again when the picture before it loads and widens, not only when the half resizes.
    const watched: Element[] = []
    const hadObserver = globalThis.ResizeObserver
    globalThis.ResizeObserver = class { observe(target: Element) { watched.push(target) } disconnect() {} unobserve() {} } as unknown as typeof ResizeObserver
    text('topnow', rows('LUL', 7))
    globalThis.ResizeObserver = hadObserver
    const first = pic()
    expect(watched).toContain(first)
    // It plays as a background over its still frame, which keeps sizing the box (the CSS hides it), so a
    // picture that will not load leaves the box blank: there is no <img> to draw a broken-picture mark.
    expect(first.style.backgroundImage).toBe(`url("${KEKW}")`)
    expect(first.querySelector('canvas')).not.toBeNull()
    expect(first.querySelector('img')).toBeNull()
    expect(first.classList.contains('pulse-animate-in')).toBe(true)
    expect(host.querySelector('.t .pulse-top-name')!.classList.contains('pulse-animate-in')).toBe(true)
    const count = host.querySelector('.t .pulse-top-swap')!
    // Same emote, new count: the picture stays; the count is drawn anew, so it fades in over the old one.
    text('topnow', rows('LUL', 9))
    expect(pic()).toBe(first)
    expect(host.querySelector('.t .pulse-top-swap')).not.toBe(count)
    expect(host.querySelector('.t .pulse-top-swap')!.textContent).toBe('9 in 30 s')
    // A new top emote: picture and name arrive anew.
    text('topnow', rows('Pog', 9))
    expect(pic()).not.toBe(first)
    expect(pic().getAttribute('aria-label')).toBe('Pog')
    // Reduced motion: a still frame, never the moving picture. Gallery tiles stay still frames.
    act(() => view.render(null))
    motion(true)
    text('topnow', rows('LUL', 7))
    expect(pic().style.backgroundImage).toBe('')
    expect(pic().classList.contains('pulse-animate-in')).toBe(false)
    expect(pic().querySelector('canvas')).not.toBeNull()
    motion(false)
    act(() => view.render(null))
    text('topnow', rows('LUL', 7))
    expect(host.querySelector<HTMLElement>('.l1 .pulse-top-emote')!.style.backgroundImage).toBe('')
    expect(host.querySelector('.l1 .pulse-top-emote canvas')).not.toBeNull()
  })

  it('fits Top emote now’s name again when its name or its count changes, not on every draw', () => {
    act(() => view.render(null))
    let reads = 0
    let width = 0
    const spy = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('pulse-top-name')) reads += 1
      return width
    })
    try {
      const rows = (name: string, n: number, perMinute = 240) => faces({ chat: { perMinute, rows: [{ name, src: KEKW, n }], gone: false } })
      const shown = () => !host.querySelector<HTMLElement>('.t .pulse-top-name')!.hidden
      text('topnow', rows('LUL', 7))
      expect(reads).toBe(1)
      // Drawn again for something else (chat's pace): the same name and count are not measured.
      text('topnow', rows('LUL', 7, 260))
      expect(reads).toBe(1)
      // A wider count narrows the name: it is checked again, and leaves rather than cut the count.
      width = 999
      text('topnow', rows('LUL', 17))
      expect(reads).toBe(2)
      expect(shown()).toBe(false)
      // A new name is measured, and shows when it fits.
      width = 0
      text('topnow', rows('Pog', 17))
      expect(reads).toBe(3)
      expect(shown()).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  it('counts this stream’s saves and opens My Moments only when there are some', () => {
    expect(text('saves')).toMatchObject({ top: '3saved ›', l2: 'Opens My Moments' })
    expect(host.querySelector('button')?.textContent).toBe('saved ›')
    // In edit mode the top is one target, so its link only looks like one.
    text('saves', faces({ editing: true }))
    expect(host.querySelector('button')).toBeNull()
    expect(text('saves', faces({ saves: { count: 0 } }))).toMatchObject({ top: '0saved', l2: 'Saved this stream' })
  })
})
