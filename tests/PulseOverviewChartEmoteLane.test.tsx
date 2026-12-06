import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExtensionRollup } from '../src/shared/messages.ts'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'

/** 240 minutes, so the chart draws 120 two-minute buckets. */
function longStream(patch: (minute: number) => Partial<ExtensionRollup> = () => ({})): ExtensionRollup[] {
  return Array.from({ length: 240 }, (_, minute) => ({
    offsetSeconds: minute * 60,
    chatCount: 30 + (minute % 7),
    totalEmoteCount: 20 + (minute % 10),
    ...patch(minute),
  }))
}

/** Resting bars live in two shapes per lane (plus a picked bar), one bar per bucket, in x order. */
function emoteBarHeight(html: string, bucket: number): number {
  const bars: Array<{ x: number; height: number }> = []
  for (const [tag] of html.matchAll(/<(?:path|rect)\b[^>]*data-chart-signal-bar="emotes"[^>]*>/g)) {
    if (tag.includes('data-chart-bar-hover')) continue
    const attr = (name: string) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1]
    if (tag.startsWith('<rect')) bars.push({ x: Number(attr('x')), height: Number(attr('height')) })
    else for (const bar of (attr('d') ?? '').matchAll(/M([-\d.]+) [-\d.]+h[-\d.]+v([-\d.]+)/g)) {
      bars.push({ x: Number(bar[1]), height: Number(bar[2]) })
    }
  }
  bars.sort((a, b) => a.x - b.x)
  expect(bars).toHaveLength(120)
  return bars[bucket]!.height
}

describe('PulseOverviewChart emote lane', () => {
  it('draws an emote wall from a quieter minute while the bucket stays its chattiest real minute', () => {
    // Bucket 10 = minutes 20 and 21. Minute 20 is chattier, minute 21 holds the wall.
    const rollups = longStream(minute => (minute === 21 ? { chatCount: 5, totalEmoteCount: 300 } : {}))
    const html = renderToStaticMarkup(<PulseOverviewChart reducedMotion rollups={rollups} selectedIndex={20} />)

    expect(html).toContain('data-chart-point-count="120"')
    // The lane draws the wall: previously this bar showed minute 20's 20 emotes,
    // shorter than its neighbour's 29.
    expect(emoteBarHeight(html, 10)).toBeGreaterThan(5 * emoteBarHeight(html, 9))
    // Selection and the readout offset still resolve to the real chattiest minute.
    expect(html).toContain('data-chart-locked-index="10"')
    expect(html).toContain('data-chart-active-offset="1200"')
    // The wall clips the p95 lane with no mark or number over it (Aron, 2 Dec: "Remove both").
    expect(html).not.toContain('data-chart-emote-clip')
  })

  it('draws no clip mark over a closing flood, even with another lane focused', () => {
    const rollups = longStream(minute => (minute === 239 ? { totalEmoteCount: 2_400 } : {}))
    for (const html of [
      renderToStaticMarkup(<PulseOverviewChart reducedMotion rollups={rollups} />),
      renderToStaticMarkup(<PulseOverviewChart reducedMotion rollups={rollups} activityExpanded focusedSeriesKey="chat" />),
    ]) {
      expect(html).not.toContain('data-chart-emote-clip')
      expect(html).not.toContain('>2.4K<')
      // The emote line itself still draws, clipped at its lane top.
      expect(html).toMatch(/data-chart-signal-bar="emotes"/)
    }
  })

  it('leaves a short stream unclipped, scaled to its true max', () => {
    const rollups = Array.from({ length: 12 }, (_, minute) => ({
      offsetSeconds: minute * 60,
      chatCount: 10,
      totalEmoteCount: minute === 11 ? 2_400 : 5,
    }))
    const html = renderToStaticMarkup(<PulseOverviewChart reducedMotion rollups={rollups} />)
    expect(html).not.toContain('data-chart-emote-clip')
  })
})
