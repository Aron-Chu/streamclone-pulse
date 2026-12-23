import { afterEach, expect, it, vi } from 'vitest'
import { WP } from '../src/supporter/wallpaper/engine.ts'
import { wallpaperApi } from '../src/supporter/wallpaper/index.ts'

afterEach(() => {
  wallpaperApi.setSprites([])
  vi.unstubAllGlobals()
})

function mockCanvas() {
  const drawImage = vi.fn()
  const noop = () => {}
  const context = {
    fillRect: noop, setTransform: noop, createRadialGradient: noop, clearRect: noop,
    save: noop, restore: noop, translate: noop, rotate: noop, drawImage,
  }
  const canvas = () => ({
    getContext: () => context, style: {}, dataset: {}, setAttribute: noop, remove: noop,
    getBoundingClientRect: () => ({ top: 0, bottom: 900 }),
    clientWidth: 340, clientHeight: 900, hasAttribute: () => false, after: noop,
    parentElement: { closest: () => null, querySelectorAll: () => [] },
  })
  vi.stubGlobal('document', { createElement: canvas, addEventListener: noop, removeEventListener: noop })
  return { canvas, drawImage }
}

it('reuses high-DPI thumbnails, evicts the least recently used by area, and keeps one large picture separately', () => {
  mockCanvas()
  WP.add('test', { tile: { flat: true, grain: 0 } })
  const render = (seed: number, w = 256, h = 128) => WP.render('tile', 'none', seed, w, h, 2)
  const large = render(1, 340, 760)
  const tiles = Array.from({ length: 24 }, (_, i) => render(i))
  expect(render(0)).toBe(tiles[0])
  render(24)
  expect(render(0)).toBe(tiles[0])
  expect(render(1)).not.toBe(tiles[1])
  expect(render(1, 340, 760)).toBe(large)
  render(2, 340, 760)
  expect(render(1, 340, 760)).not.toBe(large)
})

it('bounds tiny thumbnails by count and invalidates only emote-dependent tiles when faces change', () => {
  mockCanvas()
  WP.add('test', { small: { flat: true, grain: 0 }, faces: { flat: true, grain: 0, e: 1 } })
  const small = (i: number) => WP.render('small', 'none', i, 32, 20, 1)
  const first = small(0)
  for (let i = 1; i <= 48; i++) small(i)
  expect(small(0)).not.toBe(first)
  const face = () => WP.render('faces', 'none', 1, 163, 101, 2)
  const before = face()
  const other = small(2)
  expect(face()).toBe(before)
  wallpaperApi.setSprites([{ width: 48, height: 48 } as HTMLCanvasElement])
  expect(face()).not.toBe(before)
  expect(small(2)).toBe(other)
})

it('only thins Emote rain on sustained late frames, then recovers and settles when chat goes quiet', () => {
  const { drawImage, canvas } = mockCanvas()
  let time = 1000
  let frame: FrameRequestCallback
  vi.stubGlobal('performance', { now: () => time })
  vi.stubGlobal('devicePixelRatio', 2)
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frame = fn; return 1 })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
  wallpaperApi.setSprites([{ width: 48, height: 48 } as HTMLCanvasElement])
  const motion = wallpaperApi.motion(canvas() as unknown as HTMLCanvasElement, 'emoterain')!
  function run(count: number, ms: number) {
    for (let i = 0; i < count; i++) {
      drawImage.mockClear()
      time += ms
      frame(time)
    }
    return drawImage.mock.calls.length
  }
  motion.pace(2.5, 1)
  expect(run(55, 34)).toBeGreaterThan(44)
  run(1, 50)
  expect(run(12, 34)).toBeGreaterThan(44)
  run(4, 50)
  expect(run(9, 34)).toBe(44)
  expect(run(80, 34)).toBe(30)
  expect(run(500, 34)).toBeGreaterThan(30)
  motion.pace(0, 0)
  expect(run(8, 34)).toBe(0)
  motion.stop()
})
