/**
 * A click on the graph picks the minute under it, beside a highlight or not: 13:59 and 14:01 are their own minutes,
 * and a highlight has its own pin, row and "Nearest" button. Made-up data: 200 minutes over about 1,000 px, one
 * moment at minute 100.
 */
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AnalyticsChart from './AnalyticsChart.tsx'
import { HARNESS_STARTED_AT, harnessDetail, holdFrames, setStackWidth, type HeldFrames } from './__fixtures__/sessionChartHarness.ts'

vi.mock('../../hooks/useConsoleMotion.ts', () => ({ useConsoleMotion: () => ({ motionEnabled: false }) }))

const START = Date.parse(HARNESS_STARTED_AT)
const MOMENT = 100 * 60
const onSelectOffset = vi.fn()
const onSelectRollup = vi.fn()
const onSelectReactionMoment = vi.fn()
const detail = harnessDetail(200)
let frames: HeldFrames
let restoreWidth: () => void

beforeEach(() => {
  for (const spy of [onSelectOffset, onSelectRollup, onSelectReactionMoment]) spy.mockClear()
  restoreWidth = setStackWidth(1056)
  frames = holdFrames(act)
})
afterEach(() => {
  cleanup()
  frames.restore()
  restoreWidth()
})

function show(selectedMinute: number | null = null) {
  const view = render(
    <AnalyticsChart
      detail={detail}
      sessionLayout="v2"
      selectedEmotes={new Set()}
      onSelectEmote={vi.fn()}
      selectedRollup={selectedMinute == null ? null : detail.rollups[selectedMinute]!}
      selectedOffsetSeconds={selectedMinute == null ? null : selectedMinute * 60}
      onSelectRollup={onSelectRollup}
      onSelectReactionMoment={onSelectReactionMoment}
      reactionMoments={[{ offsetSeconds: MOMENT, score: 90 }] as never}
      stripPins={{ recap: null, onSelectOffset } as never}
      viewMode="overview"
      onViewModeChange={vi.fn()}
    />,
  )
  frames.flush()
  return view.container.querySelector<SVGElement>('.spc-svg')!
}

/** The plot is the stack less the 56 px value column. */
const PLOT_PX = 1000
const at = (minute: number) => ({ clientX: ((minute + 0.5) / 200) * PLOT_PX })
/** The minute each click asked for: a moment by its offset, any other minute by its row. */
const picked = () => onSelectReactionMoment.mock.lastCall
  ? onSelectReactionMoment.mock.lastCall[0].offsetSeconds / 60
  : (Date.parse(onSelectRollup.mock.lastCall![0].minuteTs) - START) / 60_000

describe('a click beside a highlight', () => {
  it.each([98, 99, 100, 101, 102])('minute %i picks itself, by mouse', minute => {
    fireEvent.click(show(), at(minute))
    expect(picked()).toBe(minute)
    expect(onSelectOffset).not.toHaveBeenCalled()
  })

  it.each([99, 100, 101])('minute %i picks itself, by touch', minute => {
    const plot = show()
    const tap = () => {
      const down = createEvent.pointerDown(plot, { button: 0, clientY: 0, ...at(minute) })
      for (const [key, value] of Object.entries({ pointerType: 'touch', clientY: 0, ...at(minute) })) Object.defineProperty(down, key, { value })
      fireEvent(plot, down)
      fireEvent.click(plot, at(minute))
    }
    tap() // the first tap reads the minute out
    expect(onSelectRollup).not.toHaveBeenCalled()
    tap()
    expect(picked()).toBe(minute)
  })

  it.each([99, 101])('minute %i picks itself, by key', minute => {
    const plot = show()
    plot.focus()
    for (let i = 0; i < 200 - minute; i += 1) fireEvent.keyDown(plot, { key: 'ArrowLeft' })
    fireEvent.keyDown(plot, { key: 'Enter' })
    expect(picked()).toBe(minute)
  })

  it('a second click on the picked minute lets it go, and one beside it moves to that minute', () => {
    const plot = show(101)
    fireEvent.click(plot, at(101))
    expect(onSelectRollup).toHaveBeenLastCalledWith(null)
    fireEvent.click(plot, at(99))
    expect(picked()).toBe(99)
  })

  it('zoomed in, every minute in view can still be picked', () => {
    const plot = show()
    for (let i = 0; i < 8; i += 1) {
      const zoom = screen.getByRole('button', { name: 'Zoom in' }) as HTMLButtonElement
      if (!zoom.disabled) fireEvent.click(zoom)
      frames.flush()
    }
    for (let x = 5; x < PLOT_PX; x += 10) fireEvent.click(plot, { clientX: x })
    const minutes = new Set(onSelectRollup.mock.calls.map(([row]) => (Date.parse(row.minuteTs) - START) / 60_000))
    expect(minutes.has(99) && minutes.has(101)).toBe(true)
    expect(onSelectReactionMoment).toHaveBeenCalled()
  })
})
