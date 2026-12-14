// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExtensionPeak, ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import type { PulseBannerPreference } from '../src/shared/storage.ts'

const send = vi.hoisted(() => vi.fn())
vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: send }))

async function banner() {
  vi.resetModules()
  return import('../src/ui/PulseBanner.tsx')
}

type Signal = Pick<PulsePayload, 'isLive' | 'currentOffsetSeconds' | 'rollups' | 'peaks'>
const minute = (offsetSeconds: number, chatCount: number, extra: Partial<ExtensionRollup> = {}): ExtensionRollup =>
  ({ offsetSeconds, chatCount, sevenTvEmoteCount: 0, ...extra })
const peak = (offsetSeconds: number) => ({ offsetSeconds, score: 1, reasons: [], dominantSignal: 'chat' }) as unknown as ExtensionPeak

afterEach(() => { vi.unstubAllGlobals(); send.mockReset() })

describe('Afterglow’s signal: the panel’s own live numbers', () => {
  it('reads chat in the latest finished minute, skipping one still counting or missing', async () => {
    const { afterglowSignal } = await banner()
    expect(afterglowSignal(null)).toEqual({ perMinute: 0 })
    expect(afterglowSignal(undefined)).toEqual({ perMinute: 0 })
    const payload: Signal = { isLive: true, currentOffsetSeconds: 400, rollups: [minute(180, 40), minute(240, 75), minute(300, 0, { missing: true }), minute(360, 12, { finalized: false })], peaks: [] }
    expect(afterglowSignal(payload)).toEqual({ perMinute: 75 })
    // A legacy minute without finalization counts as finished.
    expect(afterglowSignal({ ...payload, rollups: [minute(360, 33)] })).toEqual({ perMinute: 33 })
    expect(afterglowSignal({ ...payload, rollups: [] })).toEqual({ perMinute: 0 })
  })

  it('names the newest peak while it is fresh and the stream is live, and never otherwise', async () => {
    const { afterglowSignal } = await banner()
    const base: Signal = { isLive: true, currentOffsetSeconds: 1000, rollups: [minute(900, 50)], peaks: [peak(600), peak(900), peak(700)] }
    expect(afterglowSignal(base)).toEqual({ perMinute: 50, spikeAt: 900 })
    expect(afterglowSignal({ ...base, currentOffsetSeconds: 1050 })).toEqual({ perMinute: 50, spikeAt: 900 })
    expect(afterglowSignal({ ...base, currentOffsetSeconds: 1051 })).toEqual({ perMinute: 50 })
    expect(afterglowSignal({ ...base, isLive: false })).toEqual({ perMinute: 50 })
    expect(afterglowSignal({ ...base, peaks: undefined })).toEqual({ perMinute: 50 })
  })
})

describe('a member’s look for one channel', () => {
  const everywhere: PulseBannerPreference = { mode: 'afterglow', intensity: 35, title: '' }

  it('wins on its channel only', async () => {
    const { channelBanner } = await banner()
    const channels = { xqc: 'still' as const }
    expect(channelBanner(everywhere, channels, 'xqc')).toEqual({ mode: 'still', intensity: 35, title: '' })
    expect(channelBanner(everywhere, channels, 'shroud')).toBe(everywhere)
    expect(channelBanner(everywhere, channels)).toBe(everywhere)
    expect(channelBanner(everywhere, {}, 'xqc')).toBe(everywhere)
  })
})

describe('loading the Afterglow renderer', () => {
  it('uses what an extension page registered, without asking the worker', async () => {
    const create = vi.fn()
    vi.stubGlobal('__pulseAfterglow', create)
    const { loadAfterglow } = await banner()
    await expect(loadAfterglow()).resolves.toBe(create)
    expect(send).not.toHaveBeenCalled()
  })

  it('asks the worker once on a Twitch tab, and again after a failure', async () => {
    vi.stubGlobal('__pulseAfterglow', undefined)
    send.mockImplementationOnce(() => { throw new Error('Extension context invalidated.') })
    const { loadAfterglow } = await banner()
    // A bridge that throws at once still ends in a plain line, never a thrown effect.
    await expect(loadAfterglow()).resolves.toBeNull()
    const create = vi.fn()
    send.mockImplementation(async () => { vi.stubGlobal('__pulseAfterglow', create); return { type: 'AFTERGLOW_SCRIPT', ok: true } })
    await expect(loadAfterglow()).resolves.toBe(create)
    await expect(loadAfterglow()).resolves.toBe(create)
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenLastCalledWith({ type: 'AFTERGLOW_SCRIPT' })
  })
})

describe('Afterglow plays each peak once on a page', () => {
  it('skips a peak it already played when the header is drawn again, and plays a new peak or a replay', async () => {
    const spike = vi.fn()
    const api = { setRate: vi.fn(), setColor: vi.fn(), setIntensity: vi.fn(), spike, destroy: vi.fn() }
    vi.stubGlobal('__pulseAfterglow', vi.fn(() => api))
    const { PulseBannerBackdrop } = await banner()
    // After banner() so React is the same instance the component imported.
    const { act, createElement } = await import('react')
    const { createRoot } = await import('react-dom/client')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const value: PulseBannerPreference = { mode: 'afterglow', intensity: 35, title: '' }
    const host = document.createElement('div')
    document.body.append(host)
    let root = createRoot(host)
    const draw = async (props: { spikeAt?: number; replay?: number }) => {
      await act(async () => root.render(createElement(PulseBannerBackdrop, { value, perks: true, ...props })))
      // The renderer loads on a promise; let it land.
      await act(async () => { await Promise.resolve(); await Promise.resolve() })
    }
    try {
      await draw({ spikeAt: 900 })
      expect(spike).toHaveBeenCalledTimes(1)
      // Closing Quick settings draws the header again with the same peak.
      act(() => root.unmount())
      root = createRoot(host)
      await draw({ spikeAt: 900 })
      expect(spike).toHaveBeenCalledTimes(1)
      await draw({ spikeAt: 960 })
      expect(spike).toHaveBeenCalledTimes(2)
      await draw({ spikeAt: 960, replay: 1 })
      expect(spike).toHaveBeenCalledTimes(3)
    } finally {
      act(() => root.unmount())
      host.remove()
    }
  })
})
