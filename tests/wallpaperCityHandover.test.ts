// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WP as engine } from '../src/supporter/wallpaper/engine.ts'
import { askForCityWith, wallpaperApi } from '../src/supporter/wallpaper/index.ts'
import { WALLPAPER_REPAINT_EVENT } from '../src/shared/wallpaperContract.ts'

/**
 * Emote City's drawing is its own script on Twitch (content/wallpaper-city.js).
 * The engine draws its sky alone and asks for it once; when it arrives, each
 * canvas that drew the sky paints again and the moving layer starts the city's
 * own. One engine per test file, so these run in order.
 */
type Layer = { step: (...a: unknown[]) => void; draw: (g: unknown) => void; settled: () => boolean; still: () => void }
type Recipe = { draw: (g: unknown, C: Record<string, unknown>) => void; fx: (env: unknown) => Layer }
const WP = engine as unknown as {
  RECIPES: Record<string, Recipe>
  H: { mulberry: (seed: number) => () => number }
  epoch: number
  wait: Set<HTMLCanvasElement & { __p?: unknown[] }>
  paintInto: (...a: unknown[]) => unknown
}
const ecity = WP.RECIPES.ecity!
const P = { sky: [4, 4, 8], a: [20, 20, 40], b: [60, 60, 120], c: [200, 200, 240], h: [] }
const context = { putImageData: vi.fn(), drawImage: vi.fn(), imageSmoothingEnabled: true }
const frame = (): Record<string, unknown> => ({ w: 30, h: 60, P, rnd: WP.H.mulberry(5), winter: false, hint: {} })
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('Emote City handed over to the wallpaper engine', () => {
  it('draws its sky alone till then, and asks once at a time', async () => {
    vi.stubGlobal('ImageData', class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as RenderingContext)
    let answer: (value?: unknown) => void = () => undefined
    const ask = vi.fn(() => new Promise(resolve => { answer = resolve }))
    askForCityWith(ask)

    const C = frame()
    ecity.draw(context, C)
    expect(C.hint).toEqual({ wait: 1 })
    expect(context.putImageData).toHaveBeenCalled()
    ecity.draw(context, frame())
    await settle()
    expect(ask).toHaveBeenCalledOnce()

    // The worker could not inject it: the next drawing asks again.
    answer({ ok: false })
    await settle()
    ecity.draw(context, frame())
    await settle()
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('paints each waiting canvas again on arrival, starts the moving layer, and takes it once', () => {
    const layer = ecity.fx({ W: 30, H: 60 })
    expect(layer.settled()).toBe(true)
    layer.step(.03, 1, 0, false)

    const shown = Object.assign(document.createElement('canvas'), { __p: ['ecity', 'glass', 3, true, true] })
    const gone = Object.assign(document.createElement('canvas'), { __p: ['ecity', 'none', 1, false, false] })
    document.body.append(shown)
    WP.wait.add(shown).add(gone)
    const paintInto = vi.spyOn(WP, 'paintInto').mockImplementation((el: unknown) => el)
    // The panel hears it and reads the new picture for its frost (PulseWallpaper.tsx).
    const heard: string[] = []
    shown.addEventListener(WALLPAPER_REPAINT_EVENT, () => heard.push('shown'))
    gone.addEventListener(WALLPAPER_REPAINT_EVENT, () => heard.push('gone'))
    const moving = { step: vi.fn(), draw: vi.fn(), settled: vi.fn(() => false), still: vi.fn() }
    const city = { draw: vi.fn(), fx: vi.fn(() => moving) }
    const make = vi.fn(() => city)
    const epoch = WP.epoch

    wallpaperApi.city!(make)
    expect(make).toHaveBeenCalledOnce()
    expect((make.mock.calls[0] as unknown[])[3]).toEqual({ sky: [4, 7, 15], a: [16, 35, 71], b: [59, 109, 176], c: [219, 234, 254] })
    expect(WP.epoch).toBe(epoch + 1)
    expect(paintInto).toHaveBeenCalledExactlyOnceWith(shown, 'ecity', 'glass', 3, true, true)
    expect(WP.wait.size).toBe(0)
    expect(heard).toEqual(['shown'])

    layer.step(.03, 1, 0, false)
    layer.draw(context)
    expect(moving.step).toHaveBeenCalledExactlyOnceWith(.03, 1, 0, false)
    expect(moving.draw).toHaveBeenCalledExactlyOnceWith(context)
    expect(layer.settled()).toBe(false)

    const C = frame()
    ecity.draw(context, C)
    expect(city.draw).toHaveBeenCalledExactlyOnceWith(context, C)
    expect(C.hint).toEqual({})

    const later = vi.fn()
    wallpaperApi.city!(later)
    expect(later).not.toHaveBeenCalled()
    shown.remove()
  })
})
