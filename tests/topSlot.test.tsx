// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createPortal } from 'react-dom'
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
  climbing, emoteRows, lastFinished, latestSpike, minuteAt, peakIn, pickTop, streamClock, streamLength, windowRate, windowRows,
} from '../src/ui/topSlot/topSlotModel.ts'
import { face, TopSlot, type Faces } from '../src/ui/topSlot/TopSlot.tsx'
import { usePanelArrange } from '../src/ui/usePanelArrange.tsx'
import type { TopWidget } from '../src/shared/topSlotContract.ts'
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
  const DEFAULT = { pick: ['chatnow', 'topnow'], still: false, sofar: false, across: 'following' }

  it('is Chat right now and Top emote now until a valid pick is saved; a saved tube stays', () => {
    expect(normalizePanelTop(undefined)).toEqual(DEFAULT)
    expect(normalizePanelTop({ pick: ['weather'], still: 'yes' })).toEqual(DEFAULT)
    expect(normalizePanelTop({ pick: ['games'], still: true })).toEqual({ ...DEFAULT, pick: ['games'], still: true })
    expect(normalizePanelTop({ pick: ['tube'], still: true })).toEqual({ ...DEFAULT, pick: ['tube'], still: true })
  })

  it('keeps one wide widget, or at most two different small ones', () => {
    expect(normalizePanelTop({ pick: ['top', 'peakv'] }).pick).toEqual(['top'])
    expect(normalizePanelTop({ pick: ['peakv', 'peakv', 'saves', 'chatnow'] }).pick).toEqual(['peakv', 'saves'])
  })

  it('takes the nine ids, drops ids this build does not know, and keeps the saved flags', () => {
    expect(normalizePanelTop({ pick: ['weather', 'saves', 'peakv'] }).pick).toEqual(['saves', 'peakv'])
    expect(normalizePanelTop({ pick: ['weather', 'saves'] }).pick).toEqual(['saves'])
    for (const id of ['tube', 'top', 'spike', 'games', 'across', 'chatnow', 'topnow', 'peakv', 'saves']) expect(normalizePanelTop({ pick: [id] }).pick).toEqual([id])
    expect(normalizePanelTop({ pick: ['top'], sofar: true, across: 'busiest' })).toEqual({ ...DEFAULT, pick: ['top'], sofar: true, across: 'busiest' })
    // A flag that is not valid falls back: Now, and Following.
    expect(normalizePanelTop({ pick: ['top'], sofar: 'yes', across: 'nowhere' })).toMatchObject({ sofar: false, across: 'following' })
  })

  it('folds an older id into the widget that took it over, with that view open', () => {
    expect(normalizePanelTop({ pick: ['sofar'] })).toEqual({ ...DEFAULT, pick: ['top'], sofar: true })
    expect(normalizePanelTop({ pick: ['game'] })).toEqual({ ...DEFAULT, pick: ['games'] })
    expect(normalizePanelTop({ pick: ['streamers'] })).toEqual({ ...DEFAULT, pick: ['across'], across: 'following' })
    expect(normalizePanelTop({ pick: ['also'] })).toEqual({ ...DEFAULT, pick: ['across'], across: 'game' })
    // A tab the viewer already chose is kept over the folded default.
    expect(normalizePanelTop({ pick: ['also'], across: 'busiest' }).across).toBe('busiest')
  })

  it('drops the whole saved pick when it holds a cut widget, so the default shows', () => {
    for (const id of ['line', 'viewers', 'vchange', 'pace', 'emin', 'spikes', 'clock', 'chant']) {
      expect(normalizePanelTop({ pick: [id] }).pick).toEqual(['chatnow', 'topnow'])
      expect(normalizePanelTop({ pick: ['peakv', id] }).pick).toEqual(['chatnow', 'topnow'])
      expect(normalizePanelTop({ pick: [id, 'games'] }).pick).toEqual(['chatnow', 'topnow'])
    }
    // The other settings of that save are kept.
    expect(normalizePanelTop({ pick: ['viewers', 'clock'], still: true })).toEqual({ ...DEFAULT, still: true })
  })

  it('picks from the gallery (★G1): a wide one takes the top, a small one fills the active half or leaves', () => {
    expect(pickTop(['tube'], 'games', 1)).toEqual({ pick: ['games'], half: 1 })
    // A small one over a wide one takes the left half; the next goes right.
    expect(pickTop(['games'], 'chatnow', 0)).toEqual({ pick: ['chatnow'], half: 1 })
    expect(pickTop(['chatnow'], 'topnow', 1)).toEqual({ pick: ['chatnow', 'topnow'], half: 1 })
    // A third small one replaces the active half, never the oldest unseen.
    expect(pickTop(['chatnow', 'topnow'], 'peakv', 1)).toEqual({ pick: ['chatnow', 'peakv'], half: 1 })
    expect(pickTop(['chatnow', 'topnow'], 'peakv', 0)).toEqual({ pick: ['peakv', 'topnow'], half: 0 })
    // Removing the left of two moves the right one over.
    expect(pickTop(['chatnow', 'topnow'], 'chatnow', 1)).toEqual({ pick: ['topnow'], half: 1 })
    // Removing the last small one brings the tube back.
    expect(pickTop(['topnow'], 'topnow', 1)).toEqual({ pick: ['tube'], half: 1 })
    expect(pickTop(['chatnow', 'topnow'], 'spike', 1)).toEqual({ pick: ['spike'], half: 1 })
    expect(pickTop(['chatnow', 'topnow'], 'across', 1)).toEqual({ pick: ['across'], half: 1 })
  })
})

describe('what the top reads', () => {
  it('writes the header line and widget times the way the board does', () => {
    expect(streamLength(2 * 3600 + 5 * 60 + 9)).toBe('2h 05m')
    expect(streamLength(45 * 60)).toBe('45m')
    expect(streamClock(2 * 3600 + 4 * 60 + 30)).toBe('2:04:30')
    expect(streamClock(4 * 60 + 30)).toBe('4:30')
    expect(streamClock(12 * 60)).toBe('12:00')
    expect(streamClock(0)).toBe('0:00')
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

  it('★3B: averages Chat right now over the last 30 s, with a 3-second trace that leaves quiet stretches empty', () => {
    const now = 100_000
    const rates = windowRate([
      { at: now - 40_000, rate: 900 },
      { at: now - 29_000, rate: 60 },
      { at: now - 28_000, rate: 120 },
      { at: now - 2_000, rate: 240 },
      { at: now - 1_000, rate: 300 },
      { at: now, rate: 180 },
    ], now)
    // The second 40 s ago is out; 3 s ago and older are in earlier bars.
    expect(rates.perMinute).toBe(180)
    expect(rates.trace).toEqual([90, null, null, null, null, null, null, null, null, 240])
    expect(windowRate([], now)).toEqual({ perMinute: undefined, trace: Array(10).fill(null) })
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
    expect(chunk).toContain('Takes the whole top')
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

/**
 * ★1B: a stand-in for the Add to panel sheet (content/panel-arrange.js) on a `.pulse-shell`: the top asks
 * for it at Top strip, and it hands the top a shelf to draw its widgets on.
 */
function stubSheet(shell: HTMLElement) {
  const strip = document.createElement('div')
  strip.className = 'pulse-ar-strip'
  const sheet = { asks: 0, strip, close: () => act(() => { shell.dispatchEvent(new CustomEvent('pulse-ar-strip', { detail: null })) }) }
  shell.addEventListener('pulse-ar-open', () => {
    if (!shell.hasAttribute('data-ar-open')) return
    shell.removeAttribute('data-ar-open')
    sheet.asks += 1
    shell.append(strip)
    shell.dispatchEvent(new CustomEvent('pulse-ar-strip', { detail: { el: strip, portal: createPortal } }))
  })
  return sheet
}

/** The panel, and in it `inner`, where a test draws the top. */
function panelWith(inner: HTMLElement): HTMLElement {
  const shell = document.createElement('div')
  shell.className = 'pulse-shell'
  shell.append(inner)
  document.body.append(shell)
  return shell
}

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
    const shell = panelWith(body)
    const sheet = stubSheet(shell)
    const view = createRoot(body)
    const draw = (editing: boolean, onEdit?: () => void, held?: boolean) => act(() => view.render(
      <TopSlot mode="live" payload={payload([minute(0), minute(60)])} backendUrl="https://api.streampulse.stream" editing={editing} onEdit={onEdit} held={editing && held} />,
    ))
    const gallery = () => shell.querySelector('[role="group"][aria-label="Top strip"]')
    await draw(false)
    await flush()
    // Opened by holding an island: Change top shows, the sheet stays shut, and the island stays under the pointer.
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

    // Opened by a hold on the top itself: the sheet opens at Top strip with the gallery, and the top stays in view.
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
    expect(sheet.asks).toBe(0)
    await draw(true, onEdit)
    expect(scrollTop).toBe(200)
    expect(sheet.asks).toBe(1)
    expect(gallery()).not.toBeNull()
    expect(gallery()!.parentElement).toBe(sheet.strip)
    expect(body.querySelector('.pulse-top-chg')?.textContent).toBe('Change top')
    // The sheet closes: the gallery goes with it, and the top asks nothing more.
    sheet.close()
    expect(gallery()).toBeNull()
    await draw(true, onEdit)
    expect(sheet.asks).toBe(1)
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

  it('opens the sheet at Top strip from Change top, picks small ones into halves, and keeps a lone one on the left after Done', async () => {
    savedTube()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    // The tube leaves and comes back here: its frames are stubbed, as the tube's own tests do.
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 0)
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => undefined)
    const host = document.createElement('div')
    const shell = panelWith(host)
    const sheet = stubSheet(shell)
    const view = createRoot(host)
    const draw = (editing: boolean) => act(() => view.render(
      <TopSlot mode="live" payload={payload([minute(0), minute(60)])} backendUrl="https://api.streampulse.stream" editing={editing} onEdit={() => undefined} />,
    ))
    const click = (el: Element | null | undefined) => act(() => { (el as HTMLElement).click() })
    const tile = (name: string) => [...shell.querySelectorAll('.pulse-top-tile')].find(el => el.querySelector('b')?.textContent === name)
    await draw(false)
    await flush()
    await draw(true)
    expect(sheet.asks).toBe(0)
    const change = host.querySelector('.pulse-top-chg')!
    // Both openers say what they open, and whether it is open, as Arrange's Add to panel does.
    const expanded = () => ['.pulse-top-chg', '.pulse-top-box[role="button"]']
      .map(selector => host.querySelector(selector)!).map(el => [el.getAttribute('aria-haspopup'), el.getAttribute('aria-expanded')])
    expect(change.textContent).toBe('Change top')
    expect(expanded()).toEqual([['dialog', 'false'], ['dialog', 'false']])
    await click(change)
    expect(sheet.asks).toBe(1)
    expect(expanded()).toEqual([['dialog', 'true'], ['dialog', 'true']])
    const group = shell.querySelector('[role="group"][aria-label="Top strip"]')!
    expect(group.parentElement).toBe(sheet.strip)
    // It opens on the size on top now: the tube is wide. Five wide and four small since ★T1.
    expect(shell.querySelectorAll('.pulse-top-tile')).toHaveLength(5)
    expect(tile('Emote tube')!.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('.pulse-top-motion')).not.toBeNull()
    await click([...shell.querySelectorAll('[role="radio"]')].find(el => el.textContent === 'Small'))
    expect(shell.querySelectorAll('.pulse-top-tile')).toHaveLength(4)
    expect(shell.querySelector('.pulse-top-gtop > span')!.textContent).toBe('Two side by side')
    await click(tile('Peak viewers'))
    expect(host.querySelector('.pulse-top-motion')).toBeNull()
    expect(tile('Peak viewers')!.querySelector('.pulse-top-tag')!.textContent).toBe('Left')
    expect(shell.querySelector('.pulse-top-gtop > span')!.textContent).toBe('Next: right half')
    const halves = host.querySelectorAll('.pulse-top-half')
    expect(halves[1].textContent).toBe('Add a small one')
    expect(halves[1].hasAttribute('data-at')).toBe(true)
    // A half asks for the sheet too, at the small ones, aimed at that half.
    sheet.close()
    expect(expanded()).toEqual([['dialog', 'false'], ['dialog', 'false']])
    await click(halves[0])
    expect(sheet.asks).toBe(2)
    expect(shell.querySelector('.pulse-top-gtop > span')!.textContent).toBe('Next: left half')
    expect(shell.querySelectorAll('.pulse-top-tile')).toHaveLength(4)
    sheet.close()
    // ★W1: Done, the lone small one fills the row; no empty half is left beside it.
    await draw(false)
    expect(host.querySelectorAll('.pulse-top-half')).toHaveLength(0)
    expect(host.querySelector('.pulse-top-face')!.textContent).toContain('no count yet')
    // Back in edit mode, removing the last small one brings the tube back and the gallery to the wide ones.
    await draw(true)
    await click(host.querySelector('.pulse-top-chg'))
    expect(shell.querySelectorAll('.pulse-top-tile')).toHaveLength(4)
    await click(tile('Peak viewers'))
    expect(shell.querySelectorAll('.pulse-top-tile')).toHaveLength(5)
    expect(host.querySelector('.pulse-tube[role="img"]')).not.toBeNull()
    sheet.close()
    expect(shell.querySelector('[aria-label="Top strip"]')).toBeNull()
    act(() => view.unmount())
  })

  it('keeps a 450 ms hold on the top alive when the parent re-renders mid-hold via usePanelArrange', async () => {
    savedTube()
    vi.useFakeTimers()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const prevArrange = globalThis.__pulseArrange
    globalThis.__pulseArrange = () => null
    const host = document.createElement('div')
    const shell = panelWith(host)
    stubSheet(shell)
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
      expect(shell.querySelector('[role="group"][aria-label="Top strip"]')).not.toBeNull()
    } finally {
      act(() => view.unmount())
      globalThis.__pulseArrange = prevArrange
    }
  })

  it('fades a new pick’s face in once, and never again for new figures (Neon motion #3)', async () => {
    // Motion on: an earlier test leaves reduced motion switched on.
    globalThis.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia
    let listeners: Array<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void> = []
    vi.stubGlobal('chrome', {
      runtime: { id: 'test' },
      storage: {
        local: { get: async () => ({ panelTop: { pick: ['peakv', 'saves'], still: false } }), set: async () => undefined },
        onChanged: { addListener: (l: (typeof listeners)[number]) => listeners.push(l), removeListener: (l: (typeof listeners)[number]) => { listeners = listeners.filter(x => x !== l) } },
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    const view = createRoot(host)
    const draw = (viewers: number) => act(() => view.render(
      <TopSlot mode="live" payload={payload([minute(0, { viewerCount: viewers, viewerSamples: 2 })], { peakViewers: viewers })} backendUrl="https://api.streampulse.stream" editing={false} onEdit={() => undefined} />,
    ))
    await draw(1000)
    await flush()
    const first = host.querySelector('.pulse-top-face')!
    expect(first.classList.contains('pulse-top-two')).toBe(true)
    await draw(2400)
    expect(host.querySelector('.pulse-top-face')).toBe(first)
    await act(async () => { for (const l of listeners) l({ panelTop: { newValue: { pick: ['peakv', 'topnow'], still: false } } }, 'local') })
    const next = host.querySelector('.pulse-top-now .pulse-top-face')!
    expect(next).not.toBe(first)
    // The old top stays (the same nodes), out of reach, and fades out over the new one, then goes.
    const leaving = host.querySelectorAll('.pulse-top-leaving')
    expect(leaving).toHaveLength(1)
    expect(leaving[0].contains(first)).toBe(true)
    expect(leaving[0].getAttribute('aria-hidden')).toBe('true')
    expect(leaving[0].hasAttribute('inert')).toBe(true)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 180)) })
    expect(host.querySelector('.pulse-top-leaving')).toBeNull()
    await draw(2500)
    expect(host.querySelector('.pulse-top-face')).toBe(next)
    // A top drawn by another part (here the emote tube) gets the same fade: no blank frame between them.
    await act(async () => { for (const l of listeners) l({ panelTop: { newValue: { pick: ['tube'], still: false } } }, 'local') })
    expect(host.querySelector('.pulse-top-now .pulse-tube-track')).not.toBeNull()
    expect(host.querySelector('.pulse-top-leaving')?.contains(next)).toBe(true)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 180)) })
    expect(host.querySelector('.pulse-top-leaving')).toBeNull()
    act(() => view.unmount())
  })

  it('swaps a face at once under reduced motion: no old face left over it', async () => {
    const prevMatch = globalThis.matchMedia
    globalThis.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia
    let listeners: Array<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void> = []
    vi.stubGlobal('chrome', {
      runtime: { id: 'test' },
      storage: {
        local: { get: async () => ({ panelTop: { pick: ['peakv', 'saves'], still: false } }), set: async () => undefined },
        onChanged: { addListener: (l: (typeof listeners)[number]) => listeners.push(l), removeListener: (l: (typeof listeners)[number]) => { listeners = listeners.filter(x => x !== l) } },
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    const view = createRoot(host)
    try {
      await act(() => view.render(
        <TopSlot mode="live" payload={payload([minute(0, { viewerCount: 1000, viewerSamples: 2 })], { peakViewers: 1000 })} backendUrl="https://api.streampulse.stream" editing={false} onEdit={() => undefined} />,
      ))
      await flush()
      const first = host.querySelector('.pulse-top-face')!
      await act(async () => { for (const l of listeners) l({ panelTop: { newValue: { pick: ['peakv', 'topnow'], still: false } } }, 'local') })
      expect(host.querySelectorAll('.pulse-top-face')).toHaveLength(1)
      expect(host.querySelector('.pulse-top-face')).not.toBe(first)
      expect(host.querySelector('.pulse-top-leaving')).toBeNull()
    } finally {
      act(() => view.unmount())
      globalThis.matchMedia = prevMatch
    }
  })
})

describe('the nine widgets', () => {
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
    chat: { perMinute: 240, rows: [{ name: 'LUL', src: KEKW, n: 7 }], gone: false }, editing: false, still: false, sofar: false, ...extra,
  })
  const host = document.createElement('div')
  const view = createRoot(host)
  const text = (id: TopWidget, x: Faces = faces()) => {
    const f = face(id, x)
    act(() => view.render(<><div className="t">{f.top}</div><div className="l1">{f.l1}</div><div className="l2">{f.l2}</div></>))
    return { top: host.querySelector('.t')!.textContent, l1: host.querySelector('.l1')!.textContent, l2: host.querySelector('.l2')!.textContent }
  }

  it('picks the latest spike by offset', () => {
    expect(latestSpike(spikes)?.offsetSeconds).toBe(480)
    expect(latestSpike([])).toBeUndefined()
    expect(text('spike')).toEqual({ top: 'Spike at 8:00Pog · 3m agoJump ›', l1: 'at 8:00', l2: 'Pog · 3m ago' })
    expect(text('spike', faces({ spikes: [point(480, 'EZ')] }))).toMatchObject({ l2: 'EZ led · 3m ago' })
    expect(text('spike', faces({ spikes: [] }))).toMatchObject({ top: 'No spikes yet this stream', l1: '—' })
  })

  it('keeps the spike time, the age and Jump whole: "led" goes past two letters, the name past four', () => {
    // Up to four letters the name stays, without "led".
    const four = faces({ spikes: [point(480, 'KEKW')] })
    expect(text('spike', four)).toEqual({ top: 'Spike at 8:00KEKW · 3m agoJump ›', l1: 'at 8:00', l2: 'KEKW · 3m ago' })
    const top = host.querySelector('.t')!
    expect(top.querySelector('.pulse-top-name')!.classList.contains('pulse-top-fix')).toBe(true)
    expect(top.querySelector('.pulse-top-note > .pulse-top-fix')!.textContent).toBe('KEKW')
    expect(top.querySelector('.pulse-top-note > .pulse-top-rest')!.textContent).toBe(' · 3m ago')
    expect(top.querySelector('.pulse-top-emote')!.getAttribute('title')).toBe('KEKW')
  })

  for (const name of ['Kappa', 'peepoHappy', 'HyperMegaLongEmoteName']) {
    it(`past four letters (${name.length}) only the name text goes: the picture on the left stays, on the face and in the tile`, () => {
      const long = faces({ spikes: [point(480, name)] })
      // "[picture] Spike at 8:00 · 3m ago · Jump": no name text anywhere, the age whole.
      expect(text('spike', long)).toEqual({ top: 'Spike at 8:003m agoJump ›', l1: 'at 8:00', l2: '3m ago' })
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
      expect(host.querySelector('button')!.getAttribute('aria-label')).toBe(`Jump to the spike at 8:00, ${name} led`)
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

  it('shows the peak viewers of the stream, the highest recorded minute without one, or says why not', () => {
    expect(text('peakv')).toMatchObject({ top: '1,800peak', l2: 'This stream' })
    // No peak from the server yet: the highest recorded minute. The tile says so; "peak, recorded" was cut in a half.
    expect(text('peakv', faces({ payload: { ...full, peakViewers: undefined } }))).toMatchObject({ top: '1,900peak', l2: 'Recorded minutes' })
    expect(text('peakv', faces({ payload: early }))).toMatchObject({ top: '—no count yet', l2: 'No count yet' })
    // Compact from 10,000, as Right now writes it.
    expect(text('peakv', faces({ payload: { ...full, peakViewers: 15_800 } })).top).toBe('15.8Kpeak')
  })

  it('shows the top emotes of the last minute, or of the stream so far, with the Now | So far switch', () => {
    expect(text('top')).toMatchObject({ top: '92NowSo far', l2: 'Last min · 9:00' })
    expect(text('top', faces({ sofar: true }))).toMatchObject({ top: '4.1K1.9KNowSo far', l2: 'This stream so far' })
    expect(text('top', faces({ payload: early }))).toMatchObject({ top: 'No emotes counted yetNowSo far', l1: '—' })
    expect(text('top', faces({ payload: early, sofar: true }))).toMatchObject({ top: 'No emotes counted yetNowSo far', l1: '—' })
  })

  it('switches Top emotes with Now and So far, and in edit mode they only look like buttons', () => {
    const onSofar = vi.fn()
    text('top', faces({ onSofar }))
    const [now, sofar] = [...host.querySelectorAll<HTMLButtonElement>('.t .pulse-top-seg button')]
    expect([now.textContent, now.getAttribute('aria-pressed'), sofar.textContent, sofar.getAttribute('aria-pressed')]).toEqual(['Now', 'true', 'So far', 'false'])
    expect(host.querySelector('.t .pulse-top-seg')!.getAttribute('aria-label')).toBe('Top emotes')
    act(() => sofar.click())
    expect(onSofar).toHaveBeenLastCalledWith(true)
    text('top', faces({ onSofar, sofar: true }))
    const on = [...host.querySelectorAll<HTMLButtonElement>('.t .pulse-top-seg button')]
    expect(on.map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
    act(() => on[0].click())
    expect(onSofar).toHaveBeenLastCalledWith(false)
    // Edit mode: spans, so a tap reaches the top.
    text('top', faces({ onSofar, editing: true }))
    expect(host.querySelector('.t .pulse-top-seg button')).toBeNull()
    expect([...host.querySelectorAll('.t .pulse-top-seg > span')].map(el => el.textContent)).toEqual(['Now', 'So far'])
    expect(host.querySelector('.t .pulse-top-seg')!.hasAttribute('role')).toBe(false)
  })

  it('changes the rows and the saved pick when the switch is clicked in the panel', async () => {
    const set = vi.fn(async () => undefined)
    vi.stubGlobal('chrome', {
      runtime: { id: 'test' },
      storage: { local: { get: async () => ({ panelTop: { pick: ['top'], still: false } }), set }, onChanged: { addListener() {}, removeListener() {} } },
    })
    const mount = document.createElement('div')
    document.body.append(mount)
    const panel = createRoot(mount)
    try {
      await act(() => panel.render(<TopSlot mode="live" payload={full} backendUrl="https://api.streampulse.stream" editing={false} />))
      await flush()
      const pairs = () => [...mount.querySelectorAll('.pulse-top-face .pulse-top-pair b')].map(el => el.textContent)
      expect(pairs()).toEqual(['9', '2'])
      await act(async () => { [...mount.querySelectorAll<HTMLButtonElement>('.pulse-top-seg button')][1].click() })
      expect(pairs()).toEqual(['4.1K', '1.9K'])
      expect(set).toHaveBeenCalledWith({ panelTop: expect.objectContaining({ pick: ['top'], sofar: true }) })
      await act(async () => { [...mount.querySelectorAll<HTMLButtonElement>('.pulse-top-seg button')][0].click() })
      expect(pairs()).toEqual(['9', '2'])
      expect(set).toHaveBeenLastCalledWith({ panelTop: expect.objectContaining({ sofar: false }) })
    } finally {
      act(() => panel.unmount())
      mount.remove()
      vi.unstubAllGlobals()
    }
  })

  it('marks the emotes climbing in the last minute with an up arrow, in Now and So far', () => {
    // KEKW tripled in the last minute; Pog held.
    const climb = payload([
      minute(0, { topEmotes: [{ name: 'KEKW', count: 4, imageUrl: KEKW }, { name: 'Pog', count: 4, imageUrl: POG }] }),
      minute(60, { topEmotes: [{ name: 'KEKW', count: 4, imageUrl: KEKW }, { name: 'Pog', count: 4, imageUrl: POG }] }),
      minute(120, { topEmotes: [{ name: 'KEKW', count: 12, imageUrl: KEKW }, { name: 'Pog', count: 4, imageUrl: POG }] }),
    ], { startedAt: full.startedAt, topEmotes: full.topEmotes })
    for (const sofar of [false, true]) {
      text('top', faces({ payload: climb, sofar }))
      const pairs = [...host.querySelectorAll('.t .pulse-top-pair')]
      expect(pairs.map(p => [p.getAttribute('title'), p.querySelector('.pulse-top-trend')?.getAttribute('aria-label') ?? null])).toEqual([['KEKW', 'rising'], ['Pog', null]])
    }
    // Nothing climbs in a steady stream.
    text('top')
    expect(host.querySelector('.t .pulse-top-trend')).toBeNull()
  })

  it('finds what is climbing against the minutes before, and never overstates an emote they did not list', () => {
    const e = (name: string, count: number) => ({ name, count, imageUrl: KEKW })
    // Needs two finished minutes.
    expect([...climbing(payload([minute(0, { topEmotes: [e('A', 9)] })]))]).toEqual([])
    expect([...climbing(payload([]))]).toEqual([])
    // Up on its average of the minutes before it.
    expect([...climbing(payload([minute(0, { topEmotes: [e('A', 4)] }), minute(60, { topEmotes: [e('A', 4)] }), minute(120, { topEmotes: [e('A', 10)] })]))]).toEqual(['A'])
    expect([...climbing(payload([minute(0, { topEmotes: [e('A', 10)] }), minute(60, { topEmotes: [e('A', 10)] })]))]).toEqual([])
    expect([...climbing(payload([minute(0, { topEmotes: [e('A', 10)] }), minute(60, { topEmotes: [e('A', 4)] })]))]).toEqual([])
    // B was absent from the earlier minutes' top lists: it counts at their lowest listed count (5), the most it can have had.
    // 5 against 5 is no climb (counted as 0 it would be one); 9 is.
    const before = [minute(0, { topEmotes: [e('A', 20), e('C', 5)] }), minute(60, { topEmotes: [e('A', 20), e('C', 5)] })]
    expect([...climbing(payload([...before, minute(120, { topEmotes: [e('A', 20), e('B', 5)] })]))]).toEqual([])
    expect([...climbing(payload([...before, minute(120, { topEmotes: [e('A', 20), e('B', 9)] })]))]).toEqual(['B'])
    // Unfinished minutes are skipped.
    expect([...climbing(payload([minute(0, { topEmotes: [e('A', 4)] }), minute(60, { finalized: false, topEmotes: [e('A', 99)] }), minute(120, { topEmotes: [e('A', 10)] })]))]).toEqual(['A'])
  })

  it('shows the game on now, the two before it, and a count of the older ones', () => {
    expect(text('games')).toMatchObject({ top: 'Game 43m2m2m+2', l1: 'Game 4', l2: '5 games · 11m' })
    const was = [...host.querySelectorAll('.t .pulse-top-was [role="img"]')]
    expect(was.map(el => el.getAttribute('aria-label'))).toEqual(['Earlier: Game 3, 2m', 'Earlier: Game 2, 2m'])
    expect(host.querySelector('.t .pulse-top-was > .pulse-top-mut')!.textContent).toBe('+2')
    // Three games: both before it, nothing older to count.
    expect(text('games', faces({ payload: { ...full, games: full.games!.slice(0, 3) } }))).toMatchObject({ top: 'Game 27m2m2m' })
    expect(host.querySelectorAll('.t .pulse-top-was [role="img"]')).toHaveLength(2)
    expect(host.querySelector('.t .pulse-top-was > .pulse-top-mut')).toBeNull()
    // Two games: one before; one game: none.
    expect(text('games', faces({ payload: { ...full, games: full.games!.slice(0, 2) } })).top).toBe('Game 19m2m')
    expect(text('games', faces({ payload: { ...full, games: full.games!.slice(0, 1) } })).top).toBe('Game 011m')
    expect(host.querySelector('.t .pulse-top-was')).toBeNull()
    // No game list: the category; neither: nothing yet.
    expect(text('games', faces({ payload: { ...early, category: 'Just Chatting' } }))).toMatchObject({ top: 'Just Chatting', l2: 'Now' })
    expect(text('games', faces({ payload: early }))).toMatchObject({ top: 'No category yet', l1: '—' })
  })

  it('gives Across Twitch a gallery tile and no face of its own, since it draws its own top', () => {
    expect(text('across')).toMatchObject({ top: '', l1: 'Who\'s live', l2: 'In 3 tabs' })
  })

  it('reads chat on screen for Chat right now and Top emote now, and says when chat is hidden', () => {
    const hidden = faces({ chat: { rows: [], gone: true } })
    expect(text('chatnow')).toMatchObject({ top: '240/min\u00a0· 30 s messages a minute, last 30 s', l2: 'From chat on screen' })
    // ★3B: a trace of the last 30 s beside it, a bar each 3 s, newest on the right; seconds with no reading stay empty.
    expect(host.querySelector('.t .pulse-top-trace')).toBeNull()
    text('chatnow', faces({ chat: { perMinute: 240, trace: [null, 120, 240, 360], rows: [], gone: false } }))
    const bars = [...host.querySelectorAll<HTMLElement>('.t .pulse-top-trace i')]
    // Each a share of the trace's height, which theme.ts alone sets; a second with no reading has none.
    expect(bars.map(bar => bar.style.height)).toEqual(['', '33%', '67%', '100%'])
    expect(host.querySelector('.t .pulse-top-trace')!.getAttribute('aria-hidden')).toBe('true')
    // What stays on a short row, first to last: "/min", the trace, "· 30 s" (theme.ts .pulse-top-rate). A screen reader
    // hears hidden text instead, with the window, so the window stays when "· 30 s" leaves the row.
    const rate = host.querySelector<HTMLElement>('.t .pulse-top-rate')!
    expect([...rate.children].map(el => el.className || el.textContent)).toEqual(['/min', 'pulse-top-fit', 'pulse-top-trace'])
    expect([rate.getAttribute('aria-hidden'), rate.title]).toEqual(['true', 'Last 30 seconds of visible chat'])
    expect([rate.nextElementSibling!.className, rate.nextElementSibling!.textContent]).toEqual(['pulse-sr-only', ' messages a minute, last 30 s'])
    // Chat hidden: the last finished minute stands in (19 messages); before one, it says chat is hidden.
    expect(text('chatnow', hidden)).toMatchObject({ top: '19/min\u00a0· last minute messages a minute, last minute', l2: 'Last minute' })
    expect(text('chatnow', faces({ payload: early, chat: { rows: [], gone: true } }))).toMatchObject({ top: '—chat hidden', l2: 'Needs chat showing' })
    // Its first seconds, before chat has been read for a while: neutral, as Right now's pill says it.
    expect(text('chatnow', faces({ chat: { rows: [], gone: false } }))).toMatchObject({ top: '—collecting', l2: 'Collecting' })
    // Its count, the same way: what a screen reader hears says the window, 30 s or, when it falls back, the last minute.
    expect(text('topnow')).toMatchObject({ top: 'LUL×7 7 uses in the last 30 s', l2: '7 in the last 30 s' })
    expect(host.querySelector('.t .pulse-top-swap')!.getAttribute('aria-hidden')).toBe('true')
    // The picture always shows and carries the full name, since the name text shows only whole
    // (measured on screen, so jsdom keeps it).
    const picture = host.querySelector('.t .pulse-top-emote')!
    expect([picture.getAttribute('title'), picture.getAttribute('aria-label')]).toEqual(['LUL', 'LUL'])
    expect(text('topnow', hidden)).toMatchObject({ top: 'KEKW×9 last min 9 uses in the last minute', l2: 'Chat hidden' })
    // ★3B: fewer than 3 uses in 30 s isn't a top emote yet: the last minute's top shows.
    const once = faces({ chat: { perMinute: 240, rows: [{ name: 'LUL', src: KEKW, n: 2 }], gone: false } })
    expect(text('topnow', once)).toMatchObject({ top: 'KEKW×9 last min 9 uses in the last minute', l2: 'Last minute' })
    // With no finished minute yet, chat's leader shows whatever its count.
    expect(text('topnow', faces({ payload: early, chat: once.chat }))).toMatchObject({ top: 'LUL×2 2 uses in the last 30 s', l2: '2 in the last 30 s' })
    // With nothing yet, the strip stays empty: the card under it says the stream just started (StartingCard).
    expect(text('topnow', faces({ payload: early, chat: { rows: [], gone: true } }))).toMatchObject({ top: '', l2: 'Waiting' })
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
    text('topnow', rows('LUL', 7))
    const first = pic()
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
    expect(host.querySelector('.t .pulse-top-swap')!.textContent).toBe('×9')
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

  it('★C1 + ★3B: Top emote now never hides its count; its name shows only whole, and its picture names it', () => {
    act(() => view.render(null))
    const long = 'HyperMegaLongEmoteName'
    text('topnow', faces({ chat: { perMinute: 240, rows: [{ name: long, src: KEKW, n: 17 }], gone: false } }))
    const name = host.querySelector<HTMLElement>('.t .pulse-top-name')!
    expect(name.hidden).toBe(false)
    expect(name.textContent).toBe(long)
    // A name that doesn't fit beside its count wraps out of sight in the box they share (theme.ts .pulse-top-fit);
    // the count, last in the box, stays.
    expect(name.parentElement!.className).toBe('pulse-top-fit')
    expect(host.querySelector('.t .pulse-top-emote')!.getAttribute('title')).toBe(long)
    const count = host.querySelector('.t .pulse-top-swap')!
    expect(count.classList.contains('pulse-top-fix')).toBe(true)
    expect(count.textContent).toBe('×17')
    expect([...name.parentElement!.children]).toEqual([name, count])
  })

  it('opens My Moments even at zero, except in edit mode or without a destination', () => {
    expect(text('saves')).toMatchObject({ top: '3saved ›', l2: 'Opens My Moments' })
    expect(host.querySelector('button')?.textContent).toBe('saved ›')
    const open = vi.fn()
    const saves = { count: 0, open }
    expect(text('saves', faces({ saves }))).toMatchObject({ top: '0saved ›', l2: 'Opens My Moments' })
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Open My Moments"]')!.click())
    expect(open).toHaveBeenCalledOnce()
    // In edit mode the top is one target, so its link only looks like one.
    text('saves', faces({ editing: true, saves }))
    expect(host.querySelector('button')).toBeNull()
    expect(text('saves', faces({ saves: { count: 0 } }))).toMatchObject({ top: '0saved', l2: 'Saved this stream' })
  })
})
