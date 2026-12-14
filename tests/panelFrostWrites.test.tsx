// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { frostGrid } from '../src/supporter/wallpaper/frostGrid.ts'
import { usePanelFrost } from '../src/ui/panelFrost.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const box = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 300, width: 300, height, x: 0, y: top, toJSON() {} }) as DOMRect

function Probe({ shell, canvas }: { shell: HTMLElement; canvas: HTMLCanvasElement }) {
  usePanelFrost(shell, canvas, 1, 'adapt', 0)
  return null
}

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('G1 frost on scroll', () => {
  it('writes an island’s shade only when it changes', () => {
    // The wallpaper: white in its top half, near black below.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      drawImage() {},
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4)
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.fill(y < h / 2 ? 255 : 10, (y * w + x) * 4, (y * w + x) * 4 + 4)
        return { data }
      },
    }) as unknown as RenderingContext)
    // The engine that painted it reads it (content/wallpaper.js on Twitch).
    vi.stubGlobal('__pulseWallpaper', { paint: () => true, grid: frostGrid })
    let frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    const flush = () => { const due = frames; frames = []; for (const callback of due) callback(0) }

    const shell = document.createElement('div')
    shell.innerHTML = '<div class="pulse-panel-body"><div class="pulse-workspace"><section class="pulse-section-card"></section></div></div>'
    document.body.append(shell)
    const body = shell.querySelector<HTMLElement>('.pulse-panel-body')!
    const island = shell.querySelector<HTMLElement>('.pulse-section-card')!
    const canvas = document.createElement('canvas')
    Object.defineProperty(canvas, 'clientWidth', { value: 300 })
    Object.defineProperty(canvas, 'clientHeight', { value: 600 })
    canvas.getBoundingClientRect = () => box(0, 600)
    body.getBoundingClientRect = () => box(0, 600)
    let at = box(420, 120)
    island.getBoundingClientRect = () => at
    const writes = vi.spyOn(island.style, 'setProperty')
    const frostWrites = () => writes.mock.calls.filter(([name]) => name === '--pulse-frost')

    root = createRoot(document.createElement('div'))
    act(() => root!.render(createElement(Probe, { shell, canvas })))
    // Over the dark half: the floor, written once.
    expect(frostWrites()).toEqual([['--pulse-frost', '0.42']])

    // Scrolling without the island crossing different picture writes nothing.
    for (let i = 0; i < 3; i++) { body.dispatchEvent(new Event('scroll')); flush() }
    expect(frostWrites()).toHaveLength(1)

    // Over the white half it needs more dark: one write, then none while it stays there.
    at = box(40, 120)
    body.dispatchEvent(new Event('scroll'))
    flush()
    expect(frostWrites()).toHaveLength(2)
    expect(Number(frostWrites()[1]![1])).toBeGreaterThan(0.42)
    body.dispatchEvent(new Event('scroll'))
    flush()
    expect(frostWrites()).toHaveLength(2)
    shell.remove()
  })
})
