import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ChartViewportControls, ChartZoomPreview } from '../src/ui/ChartViewportControls.tsx'
import { createChartValueStore } from '../src/ui/chartHoverStore.ts'
import type { ChartViewport } from '../src/ui/chartViewport.ts'

// 2 Dec (Aron: the zoom bar waited for the wheel to stop): the row reads where a wheel zoom is
// headed from the store, clamped the way the drawn view is, and the drawn view once it clears.
describe('ChartZoomPreview', () => {
  const clamp = (view: ChartViewport): ChartViewport => ({
    startSeconds: Math.max(600, view.startSeconds),
    endSeconds: Math.min(3_600, view.endSeconds),
  })
  const show = (view: ChartViewport) => <span data-view={`${view.startSeconds}-${view.endSeconds}`} />

  it('shows the drawn view while no wheel zoom is in flight', () => {
    const store = createChartValueStore<ChartViewport | null>(null)
    const html = renderToStaticMarkup(
      <ChartZoomPreview store={store} viewport={{ startSeconds: 600, endSeconds: 3_600 }} clamp={clamp}>{show}</ChartZoomPreview>,
    )
    expect(html).toContain('data-view="600-3600"')
  })

  it('shows where the wheel is headed, clamped like the drawn view', () => {
    const store = createChartValueStore<ChartViewport | null>(null)
    store.set({ startSeconds: 300, endSeconds: 1_500 })
    const html = renderToStaticMarkup(
      <ChartZoomPreview store={store} viewport={{ startSeconds: 600, endSeconds: 3_600 }} clamp={clamp}>{show}</ChartZoomPreview>,
    )
    expect(html).toContain('data-view="600-1500"')
  })
})

function renderControls(selectedOffsetSeconds: number | null) {
  return renderToStaticMarkup(
    <ChartViewportControls
      viewport={{ startSeconds: 1_800, endSeconds: 2_400 }}
      durationSeconds={3_600}
      rangeLabel="Viewing 00:30:00 – 00:40:00"
      selectedOffsetSeconds={selectedOffsetSeconds}
      onViewportChange={() => undefined}
      onZoomIn={() => undefined}
      onZoomOut={() => undefined}
      onReset={() => undefined}
      onReturnToSelected={() => undefined}
    />,
  )
}

describe('ChartViewportControls selected bucket', () => {
  it('expands zoom context without changing the accessible reset action', () => {
    const html = renderControls(null)
    expect(html).toContain('data-chart-zoom-expanded="true"')
    expect(html).toContain('6.0x zoom')
    expect(html).toContain('aria-label="Reset chart view"')
    expect(html).not.toContain('Reset chart view to full stream')
  })

  it('uses available coverage rather than missing history for zoom context', () => {
    const html = renderToStaticMarkup(
      <ChartViewportControls
        viewport={{ startSeconds: 1800, endSeconds: 3600 }}
        durationSeconds={3600}
        coverageStartSeconds={1800}
        rangeLabel="Available history"
        onViewportChange={() => undefined}
        onZoomIn={() => undefined}
        onZoomOut={() => undefined}
        onReset={() => undefined}
      />,
    )
    expect(html).not.toContain('data-chart-zoom-expanded')
    expect(html).toContain('Chart zoom and position')
  })

  it('offers an accessible return action while the selected bucket is off-screen', () => {
    const html = renderControls(600)

    expect(html).toContain('data-chart-selection-state="off-screen"')
    expect(html).toContain('data-chart-return-to-selection="true"')
    expect(html).toContain('aria-label="Return to selected minute"')
    expect(html).toContain('data-chart-rail-selection-marker="true"')
  })

  it('keeps the rail marker without showing a return action for an in-view bucket', () => {
    const html = renderControls(2_000)

    expect(html).toContain('data-chart-selection-state="in-view"')
    expect(html).toContain('data-chart-rail-selection-marker="true"')
    expect(html).not.toContain('data-chart-return-to-selection="true"')
  })
})
