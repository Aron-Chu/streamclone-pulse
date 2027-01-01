import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AnalyticsChart from './AnalyticsChart.tsx'
import { harnessDetail, holdFrames, setStackWidth, type HeldFrames } from './__fixtures__/sessionChartHarness.ts'

vi.mock('../../hooks/useConsoleMotion.ts', () => ({ useConsoleMotion: () => ({ motionEnabled: false }) }))

let frames: HeldFrames | null = null
let restoreWidth: (() => void) | null = null
afterEach(() => {
  cleanup()
  frames?.restore()
  restoreWidth?.()
})

// minutes 95 to 114 have viewers but no chat count
function detailOf(minutes: number) {
  const detail = harnessDetail(minutes, { skip: [30, 31, 32, 33, 34] })
  detail.rollups.forEach((row, i) => {
    if (i >= 95 && i < 115) Object.assign(row, { chatCount: null, totalEmoteCount: 0, emotes: {} })
  })
  return detail
}
const node = (minutes: number, isLive = false) => (
  <AnalyticsChart
    detail={detailOf(minutes)}
    isLive={isLive}
    selectedEmotes={new Set()}
    onSelectEmote={vi.fn()}
    selectedRollup={null}
    onSelectRollup={vi.fn()}
    viewMode="overview"
    onViewModeChange={vi.fn()}
  />
)
function show(minutes = 200, isLive = false) {
  restoreWidth = setStackWidth(1056)
  frames = holdFrames(act)
  const view = render(node(minutes, isLive))
  frames.flush()
  return view
}
const plotOf = (container: HTMLElement) => container.querySelector('.spc-svg')!
function drag(container: HTMLElement, from: number, to: number) {
  const plot = plotOf(container)
  fireEvent.pointerDown(plot, { pointerId: 1, button: 0, buttons: 1, clientX: from })
  fireEvent.pointerMove(window, { pointerId: 1, buttons: 1, clientX: to })
  fireEvent.pointerUp(window, { pointerId: 1, clientX: to })
  frames!.flush()
}
const readout = (container: HTMLElement) => container.querySelector('[data-session-readout]')!
const viewOf = (container: HTMLElement) => container.querySelector('[data-hub-chart-navigator]')!.getAttribute('data-hub-chart-navigator-window')

describe('AnalyticsChart Trimmer', () => {
  it('a drag at full view picks a span; the readout averages its measured minutes, quietly; Escape goes back', () => {
    const { container } = show()
    drag(container, 100, 300)
    expect(container.querySelectorAll('.spc-grip')).toHaveLength(2)
    expect(readout(container).textContent).toMatch(/^Pinned bar .+-min avg .+ of \d+ min measured$/)
    expect(readout(container).getAttribute('aria-live')).toBe('off')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(container.querySelector('.spc-grip')).toBeNull()
    expect(readout(container).textContent).toMatch(/^End/)
  })

  it('minutes with viewers but no chat count read as not measured, never as 0', () => {
    const { container } = show()
    // about 1000 px over 200 minutes
    drag(container, 515, 575)
    expect(readout(container).textContent).toMatch(/viewers 1\d\d · chat and emotes not measured$/)
  })

  it('Clear shows for a range and drops it', () => {
    const { container } = show()
    const clear = container.querySelector<HTMLButtonElement>('[data-session-readout-clear]')!
    expect(clear.hidden).toBe(true)
    drag(container, 100, 300)
    expect(clear.hidden).toBe(false)
    fireEvent.click(clear)
    frames!.flush()
    expect(container.querySelector('.spc-grip')).toBeNull()
    expect(clear.hidden).toBe(true)
    expect(readout(container).textContent).toMatch(/^End/)
    expect(document.activeElement).toBe(plotOf(container))
  })

  it('zoomed in, a drag pans and picks nothing', () => {
    const { container } = show()
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    frames!.flush()
    const before = viewOf(container)
    expect(before).not.toBe('0:199')
    drag(container, 500, 700)
    expect(viewOf(container)).not.toBe(before)
    expect(container.querySelector('.spc-grip')).toBeNull()
  })

  it('a live minute keeps the span', () => {
    const { container, rerender } = show(200, true)
    drag(container, 100, 300)
    const text = readout(container).textContent
    rerender(node(201, true))
    frames!.flush()
    expect(container.querySelectorAll('.spc-grip')).toHaveLength(2)
    expect(readout(container).textContent).toBe(text)
  })
})
