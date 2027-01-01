// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// 30 Dec: Chrome rounds a click down to whole pixels but reports the pointer in
// fractions, so on a long stream a click could pick the minute beside the preview.
let root: Root | null = null
let node: HTMLDivElement | null = null
afterEach(() => { act(() => root?.unmount()); root = null; node?.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('a click picks the minute the pointer is previewing, not the rounded pixel beside it', () => {
  const rollups = Array.from({ length: 61 }, (_, i) => ({ offsetSeconds: i * 60, viewerCount: 100, chatCount: 20 + i, sevenTvEmoteCount: 5 }))
  const select = vi.fn()
  const hover = vi.fn()
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  node = document.body.appendChild(document.createElement('div'))
  root = createRoot(node)
  act(() => root!.render(<PulseOverviewChart rollups={rollups} onSelectIndex={select} onHoverOffsetChange={hover} reducedMotion />))
  const plot = node.querySelector<SVGRectElement>('[data-chart-scrubber]')!
  const height = Number(plot.getAttribute('height'))
  // one minute per pixel: minute 30 begins at 29.5 px and minute 31 at 30.5 px
  vi.spyOn(plot, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width: 60, height, right: 60, bottom: height, toJSON: () => ({}) })
  Object.assign(plot, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {} })
  const at = { bubbles: true, clientY: height - 4 }
  const move = new MouseEvent('pointermove', at)
  Object.defineProperty(move, 'clientX', { value: 30.8 })
  act(() => { plot.dispatchEvent(move); frames.splice(0).forEach(cb => cb(0)) })
  expect(hover).toHaveBeenLastCalledWith(31 * 60)
  act(() => { plot.dispatchEvent(new MouseEvent('click', { ...at, clientX: 30 })) })
  expect(select).toHaveBeenLastCalledWith(31)
  // a click somewhere else still goes where it was made
  act(() => { plot.dispatchEvent(new MouseEvent('click', { ...at, clientX: 12 })) })
  expect(select).toHaveBeenLastCalledWith(12)
})
