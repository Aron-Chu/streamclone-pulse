// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSampleFrost } from '../src/options/SupporterCosmeticControls.tsx'
import type { PulseWallpaperFrost } from '../src/shared/storage.ts'
import { frostAlpha } from '../src/ui/panelFrost.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// The Settings sample's cards frost over its wallpaper as the panel's do:
// Adapts per card, Steady one shade, and Shade the floor under both.
const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.restoreAllMocks() })

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect

/** A 60x60 wallpaper: white on top, near black below (read as a 10x10 grid). */
function stubPicture() {
  const data = new Uint8ClampedArray(10 * 10 * 4)
  for (let cell = 0; cell < 100; cell++) data.set(cell < 50 ? [255, 255, 255, 255] : [8, 8, 12, 255], cell * 4)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => undefined, getImageData: () => ({ data }) } as unknown as RenderingContext)
}

function mount(mode: PulseWallpaperFrost, scrim: number) {
  const stage = document.createElement('div')
  stage.innerHTML = '<canvas></canvas><div class="pulse-supporter-sample" data-head></div><div class="pulse-settings-preview-frame"><section class="pulse-section-card" data-top></section><section class="pulse-section-card" data-bottom></section></div>'
  document.body.append(stage)
  const canvas = stage.querySelector('canvas')!
  Object.defineProperty(canvas, 'clientWidth', { value: 60 })
  Object.defineProperty(canvas, 'clientHeight', { value: 60 })
  canvas.getBoundingClientRect = () => rect(0, 0, 60, 60)
  const top = stage.querySelector<HTMLElement>('[data-top]')!
  const bottom = stage.querySelector<HTMLElement>('[data-bottom]')!
  // The header card sits over the bright top, as on the panel's header island.
  const head = stage.querySelector<HTMLElement>('[data-head]')!
  head.getBoundingClientRect = () => rect(0, 0, 60, 12)
  top.getBoundingClientRect = () => rect(0, 0, 60, 24)
  bottom.getBoundingClientRect = () => rect(0, 36, 60, 24)
  const host = document.createElement('div')
  const root = createRoot(host)
  function Probe() { useSampleFrost(stage, canvas, 1, mode, scrim); return null }
  act(() => root.render(<Probe />))
  cleanups.push(() => { act(() => root.unmount()); stage.remove() })
  return { top: () => Number(top.style.getPropertyValue('--pulse-frost')), bottom: () => Number(bottom.style.getPropertyValue('--pulse-frost')), head: () => head.style.getPropertyValue('--pulse-frost') }
}

describe('Settings sample frost', () => {
  it('Adapts: each card takes what the picture behind it needs, the dark one only the floor', () => {
    stubPicture()
    const view = mount('adapt', 40)
    expect(view.top()).toBe(frostAlpha([255, 255, 255]))
    expect(view.bottom()).toBe(0.42)
  })

  it('the header card frosts like the other cards: its own shade in Adapts, the one shade in Steady', () => {
    stubPicture()
    expect(Number(mount('adapt', 40).head())).toBe(frostAlpha([255, 255, 255]))
    expect(Number(mount('steady', 40).head())).toBe(frostAlpha([255, 255, 255]))
    expect(Number(mount('adapt', 90).head())).toBe(0.9)
  })

  it('Steady: every card takes the brightest part of the picture', () => {
    stubPicture()
    const view = mount('steady', 40)
    expect(view.bottom()).toBe(frostAlpha([255, 255, 255]))
    expect(view.top()).toBe(view.bottom())
  })

  it('Shade is the floor under both, so values under 74% show too', () => {
    stubPicture()
    expect(mount('adapt', 55).bottom()).toBe(0.55)
    expect(mount('adapt', 90).bottom()).toBe(0.9)
    expect(mount('steady', 95).top()).toBe(0.95)
  })

  it('a picture that cannot be read takes 74%, or the Shade above it', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(mount('adapt', 40).bottom()).toBe(0.74)
    expect(mount('adapt', 85).top()).toBe(0.85)
  })
})
