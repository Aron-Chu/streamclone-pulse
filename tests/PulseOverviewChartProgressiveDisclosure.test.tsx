import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'

describe('PulseOverviewChart signal disclosure', () => {
  const rollups = [
    { offsetSeconds: 0, viewerCount: 100, chatCount: 10, sevenTvEmoteCount: 3 },
    { offsetSeconds: 60, viewerCount: 140, chatCount: 25, sevenTvEmoteCount: 9 },
    { offsetSeconds: 120, viewerCount: 120, chatCount: 18, sevenTvEmoteCount: 5 },
  ]

  it('keeps viewer, chat, and emote trends visible at rest without bars or composite overview', () => {
    const html = renderToStaticMarkup(<PulseOverviewChart reducedMotion rollups={rollups} />)

    expect(html).toContain('data-chart-mode="idle"')
    expect(html).toContain('data-chart-presentation="idle"')
    expect(html).toContain('data-chart-layer="signals" opacity="1"')
    expect(html).toContain('data-chart-layer="interaction" opacity="0"')
    expect(html).toContain('data-chart-series="viewers"')
    expect(html).toContain('data-chart-viewer-renderer="shared-no-dot"')
    expect(html).not.toContain('data-chart-viewer-point=')
    expect(html).not.toContain('data-chart-layer="viewer-points"')
    expect(html).toContain('data-chart-series="chat"')
    expect(html).toContain('data-chart-series="emotes"')
    expect(html).not.toContain('data-chart-layer="overview"')
    expect(html).toContain('data-chart-scrubber="true"')
    expect(html).not.toContain('data-chart-emote-marker')
    expect(html).toContain('outline:none')

    const signalBars = [...html.matchAll(/data-chart-signal-bar="(?:chat|emotes)"[^>]*opacity="([^"]+)"/g)]
    expect(signalBars.length).toBeGreaterThan(0)
    // Whisper bar material is always mounted but hidden through the ref-backed
    // group opacity; individual rects carry their translucent resting alphas.
    expect(html).toContain('data-chart-signal-group="chat" opacity="0"')
    expect(html).toContain('data-chart-signal-group="emotes" opacity="0"')
    expect(html).not.toContain('data-chart-layer="overview"')
    expect(html).toContain('data-chart-series="viewers"')
    expect(html).not.toContain('data-chart-viewer-point=')
    expect(html).toContain('data-chart-series="chat"')
    expect(html).toContain('data-chart-series="emotes"')
  })

  it('keeps bars, one bucket band, and committed time identity visible after pointer leave', () => {
    const html = renderToStaticMarkup(
      <PulseOverviewChart reducedMotion rollups={rollups} selectedIndex={1} />,
    )

    expect(html).toContain('data-chart-mode="locked"')
    expect(html).toContain('data-chart-presentation="locked"')
    expect(html).toContain('data-chart-active-index="1"')
    expect(html).toContain('data-chart-active-offset="60"')
    expect(html).toContain('data-chart-locked-index="1"')
    expect(html).toContain('data-chart-layer="interaction" opacity="1"')
    expect(html).toContain('data-chart-signal-group="chat" opacity="1"')
    expect(html).toContain('data-chart-signal-group="emotes" opacity="1"')
    expect(html).toContain('data-chart-selection-band="locked"')
    expect(html).not.toContain('stroke="rgba(var(--pulse-accent-soft-rgb, 196, 181, 253), 0.88)"')
    // The chart owns only the plot/bucket highlight; the compact readout lives in the
    // parent chart inspection band.
    expect(html).not.toContain(' · 140<')
  })

  it('keeps plotted geometry immediate with a single short hover-chrome fade', () => {
    const html = renderToStaticMarkup(
      <PulseOverviewChart rollups={rollups} selectedIndex={1} />,
    )

    // No broad line morphing: exactly one short opacity fade (hover chrome).
    expect(html.match(/transition:/g)).toHaveLength(1)
    expect(html).toContain('opacity var(--pulse-motion-interactive) var(--pulse-ease-standard)')
    expect(html).not.toContain('420ms')
    // Reduced motion removes even that.
    const still = renderToStaticMarkup(
      <PulseOverviewChart reducedMotion rollups={rollups} selectedIndex={1} />,
    )
    expect(still.match(/transition:/g) ?? []).toHaveLength(0)
  })

  it('keeps an explicit zero viewer sample visible as a viewer lane', () => {
    const html = renderToStaticMarkup(
      <PulseOverviewChart
        reducedMotion
        rollups={[
          { offsetSeconds: 0, viewerCount: 0, chatCount: 8, sevenTvEmoteCount: 2 },
          { offsetSeconds: 60, viewerCount: 0, chatCount: 10, sevenTvEmoteCount: 3 },
        ]}
      />,
    )

    expect(html).toContain('data-chart-series="viewers"')
    expect(html).toContain('data-chart-viewer-axis-min="0"')
    expect(html).toContain('data-chart-viewer-axis-max="1"')
  })

  it('keeps the committed lock primary while another bucket is a muted preview', () => {
    const html = renderToStaticMarkup(
      <PulseOverviewChart
        reducedMotion
        rollups={rollups}
        selectedIndex={0}
        previewIndex={2}
      />,
    )

    expect(html).toContain('data-chart-active-index="0"')
    expect(html).toContain('data-chart-locked-index="0"')
    expect(html).toContain('data-chart-preview-index="2"')
    expect(html).toContain('data-chart-selection-band="locked"')
    expect(html).toContain('data-chart-selection-band="preview"')
    expect(html).not.toContain('data-chart-hover-band="muted"')
    expect(html).not.toContain('stroke="rgba(var(--pulse-accent-soft-rgb, 196, 181, 253), 0.88)"')
    expect(html).toContain('>0:00:00<')
  })

  it('keeps resting chat and emote lines readable on the full overview range', () => {
    const durationSeconds = 180
    const html = renderToStaticMarkup(
      <PulseOverviewChart
        reducedMotion
        rollups={rollups}
        durationSeconds={durationSeconds}
        viewport={{ startSeconds: 0, endSeconds: durationSeconds }}
      />,
    )

    // The same strength as zoomed in: at 0.3 the lines were 1.7:1 on the card (27 Dec).
    expect(html).toMatch(/data-chart-series="chat"[^>]*opacity="0\.66"/)
    expect(html).toMatch(/data-chart-series="emotes"[^>]*opacity="0\.66"/)
  })
})
