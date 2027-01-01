/**
 * What the live wire draws on the activity chart: the hovered row's bar, found on the chart's own bar grid
 * (unmeasured minutes left out), and the arrival on the newest bar.
 */
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { SpLayerContext } from '@streampulse/pulse-charts/spchart'
import { createWireMarkStore, hubWireLayer, wireBarAt, wireNewestBar } from '../src/ui/components/hub/v5/HubV5WireMarks'

const MIN = 60_000
const T0 = Date.UTC(2026, 11, 10, 12, 0)
const N = 30
// one sample a minute, 5 min bars; the chat is 50 a minute, except minutes 12 and 13 (unmeasured: coverage 2)
const chat = Array.from({ length: N }, (_, i) => (i === 12 || i === 13 ? 400 : 50))
const coverage = Array.from({ length: N }, (_, i) => (i === 12 || i === 13 ? 2 : 0))
const ctx = {
  width: 600,
  box: { x: 0, y: 10, width: 600, height: 200 },
  level: { step: 5, slotMs: 5 * MIN, minutes: 5 },
  data: { startMs: T0, stepMs: MIN, chat, emotes: chat, viewers: chat, coverage },
  xOfIndex: (i: number) => i * 20,
  yRates: (v: number) => 210 - v,
} as unknown as SpLayerContext

afterEach(cleanup)

describe('wireBarAt', () => {
  it('finds the bar holding a time on the chart’s grid, at its measured average', () => {
    const bar = wireBarAt(ctx, T0 + 11 * MIN + 30_000)!
    // bar 10–15: x at sample 12.5, the average of its measured minutes (50), 72% of the 100 px pitch, held at 48
    expect(bar).toEqual({ x: 250, top: 150, w: 48, h: 50 })
  })

  it('has none out of view or before the data', () => {
    expect(wireBarAt(ctx, T0 - 10 * MIN)).toBeNull()
    expect(wireBarAt({ ...ctx, xOfIndex: (i: number) => i * 20 - 1000 } as SpLayerContext, T0 + 2 * MIN)).toBeNull()
  })

  it('takes the newest bar for an arrival', () => {
    expect(wireNewestBar(ctx)!.x).toBe(550)
  })
})

describe('the chart layer', () => {
  it('outlines the hovered row’s bar and drops the arrival on the newest bar', () => {
    const store = createWireMarkStore()
    const layer = hubWireLayer(store)
    expect(layer).toMatchObject({ id: 'hub-wire', panel: 'rates', mode: 'settle', surface: 'html' })
    const { container } = render(<div>{layer.render(ctx)}</div>)
    expect(container.querySelector('[data-hub-wire-bar]')).toBeNull()

    act(() => store.set({ hover: T0 + 11 * MIN }))
    const bar = container.querySelector<HTMLElement>('[data-hub-wire-bar]')!
    expect([bar.style.left, bar.style.top, bar.style.width, bar.style.height]).toEqual(['226px', '150px', '48px', '50px'])

    act(() => store.set({ ev: { key: 1, img: null, animate: true } }))
    const ev = container.querySelector<HTMLElement>('[data-hub-wire-event]')!
    expect(ev.classList.contains('hw-go')).toBe(true)
    expect(ev.style.left).toBe('550px')
    expect(ev.querySelector('.hw-ev-dot')).not.toBeNull()

    act(() => store.set({ ev: { key: 2, img: null, animate: false } }))
    expect(container.querySelector('[data-hub-wire-event]')!.classList.contains('hw-go')).toBe(false)
  })
})
