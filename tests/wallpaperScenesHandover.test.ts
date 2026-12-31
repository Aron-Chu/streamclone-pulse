// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WP as engine } from '../src/supporter/wallpaper/engine.ts'
import { askForScenesWith, wallpaperApi } from '../src/supporter/wallpaper/index.ts'
import { WALLPAPER_REPAINT_EVENT } from '../src/shared/wallpaperContract.ts'

/**
 * The six redrawn wallpapers are their own script on Twitch
 * (content/wallpaper-scenes.js), handed over as Emote City is
 * (wallpaperCityHandover.test.ts). One engine per test file, so these run in order.
 */
type Layer = { step: (dt: number, level: number, spike?: boolean) => void; draw: (g: unknown) => void; settled: () => boolean }
type Recipe = { draw: (g: unknown, C: Record<string, unknown>) => void; fx: (env: unknown) => Layer; mv?: number }
type Canvas = HTMLCanvasElement & { __p?: unknown[]; __hint?: unknown }
const WP = engine as unknown as { RECIPES: Record<string, Recipe>; render: (...a: unknown[]) => unknown; epoch: number; wait: Set<Canvas>; paintInto: (...a: unknown[]) => unknown }
const REDRAWN = ['rain', 'topo', 'synth', 'seigaiha', 'terrazzo', 'ereel']
const gradient = { addColorStop: vi.fn() }
const context = { putImageData: vi.fn(), createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), fillRect: vi.fn(), setTransform: vi.fn(), drawImage: vi.fn(), createLinearGradient: () => gradient, createRadialGradient: () => gradient, createPattern: () => null }
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

afterEach(() => { vi.restoreAllMocks() })

describe('the redrawn wallpapers handed over to the engine', () => {
  it('shows a plain sky till then, never keeps it, and asks once at a time', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as RenderingContext)
    let answer: (value?: unknown) => void = () => undefined
    const ask = vi.fn(() => new Promise(resolve => { answer = resolve }))
    askForScenesWith(ask)
    const hints = REDRAWN.map(key => { const C = { w: 30, h: 60, hint: {} }; WP.RECIPES[key]!.draw(context, C); return C.hint })
    expect(hints).toEqual(REDRAWN.map(() => ({ wait: 1 })))
    // A kept sky would answer for the real picture once it is here.
    expect(WP.render('topo', 'none', 1, 30, 60, 1)).not.toBe(WP.render('topo', 'none', 1, 30, 60, 1))
    await settle()
    expect(ask).toHaveBeenCalledOnce()
    answer({ ok: false })
    await settle()
    WP.RECIPES.rain!.draw(context, { w: 30, h: 60, hint: {} })
    await settle()
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('paints each waiting canvas again on arrival, and moves with chat until it goes quiet', () => {
    const base: Canvas = Object.assign(document.createElement('canvas'), { __p: ['rain', 'none', 3, true, false], __hint: {} })
    document.body.append(base)
    const layer = WP.RECIPES.rain!.fx({ W: 30, H: 60, base })
    layer.step(.03, 1)
    expect(layer.settled()).toBe(true)
    WP.wait.add(base)
    const paintInto = vi.spyOn(WP, 'paintInto').mockImplementation((el: unknown) => el)
    const heard = vi.fn()
    base.addEventListener(WALLPAPER_REPAINT_EVENT, heard)
    const moving = { step: vi.fn(), draw: vi.fn() }
    const drawing = { draw: vi.fn(), move: vi.fn(() => moving) }
    const epoch = WP.epoch
    wallpaperApi.scenes!(() => Object.fromEntries(REDRAWN.map(key => [key, drawing])))
    expect(WP.epoch).toBe(epoch + 1)
    expect(paintInto).toHaveBeenCalledExactlyOnceWith(base, 'rain', 'none', 3, true, false)
    expect(heard).toHaveBeenCalledOnce()
    expect(WP.wait.size).toBe(0)

    // The repaint left what its moving part needs on the picture.
    const scene = { street: 1 }
    base.__hint = { scene }
    for (let i = 0; i < 40; i++) layer.step(.05, 1)
    expect(drawing.move).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ base }), scene)
    expect(moving.step.mock.lastCall![0]).toBeCloseTo(.05, 2)
    expect(layer.settled()).toBe(false)
    for (let i = 0; i < 40; i++) layer.step(.05, 2, true)
    expect(moving.step.mock.lastCall![0]).toBeGreaterThan(.1)
    // Quiet chat: it slows to a stop where it is.
    for (let i = 0; i < 60; i++) layer.step(.05, 0)
    expect(layer.settled()).toBe(true)
    layer.draw(context)
    expect(moving.draw).toHaveBeenCalledWith(context)
    // A new layout brings a new scene, and the layer starts over on it.
    base.__hint = { scene: { street: 2 } }
    layer.draw(context)
    expect(drawing.move).toHaveBeenCalledTimes(2)
    base.remove()
  })
})
