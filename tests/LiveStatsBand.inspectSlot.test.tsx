import { JSDOM } from 'jsdom'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ExtensionPeak, ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'
import { ink, theme } from '../src/ui/theme.ts'

function makePayload(peaks: ExtensionPeak[]): PulsePayload {
  return {
    login: 'test',
    isLive: true,
    tracking: true,
    currentOffsetSeconds: 600,
    startedAt: '2026-06-11T12:00:00.000Z',
    rollups: Array.from({ length: 10 }, (_, i) => ({
      offsetSeconds: i * 60,
      chatCount: 20 + i,
      sevenTvEmoteCount: 4,
      totalEmoteCount: 8 + i,
    })),
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
    peaks,
    topEmotes: [{ id: '1', name: 'KEKW', count: 12 }],
  }
}

const refinedPeak: ExtensionPeak = {
  offsetSeconds: 120,
  score: 92,
  reasons: ['chat_spike'],
  reasonLabel: 'Chat spike',
  dominantSignal: 'chat',
  chatCount: 40,
  emoteCount: 3,
  precisionSeconds: 1,
  reactionOnsetOffsetSeconds: 128,
  seekOffsetSeconds: 124,
}

describe('LiveStatsBand chart layout', () => {
  it('adds no second Analytics link: the panel\'s Hub button is the one', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([])}
        backendUrl="https://api.example.test"
        onOpenAnalytics={vi.fn()}
      />,
    )
    expect(markup).not.toContain('Stream analytics')
    expect(markup).not.toContain('Open full analytics')
    expect(markup).not.toContain('Open Analytics Hub')
  })

  it('keeps the numbers (each a switch for its line), games, chart, ranges and picker in one card, in that order', () => {
    const payload = makePayload([refinedPeak])
    payload.games = [
      {
        id: 'game-1',
        categoryId: '509658',
        gameName: 'Just Chatting',
        offsetSeconds: 0,
        durationSeconds: 600,
      },
      {
        id: 'game-2',
        categoryId: '516575',
        gameName: 'VALORANT',
        offsetSeconds: 480,
        durationSeconds: 120,
      },
    ]
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={payload}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={null}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    // One card (24 Dec): the numbers over the chart, one row under it.
    expect(markup).not.toContain('pulse-now-island')
    const islandIdx = markup.indexOf('pulse-chart-island')
    const legendIdx = markup.indexOf('data-chart-legend="true"')
    const chartIdx = markup.indexOf('data-testid="pulse-overview-chart"')
    const gamesIdx = markup.indexOf('data-games-played="true"')
    const rangesIdx = markup.indexOf('class="pulse-dock-ranges"')
    const plotIdx = markup.indexOf('Plot on chart')
    for (const idx of [islandIdx, legendIdx, chartIdx, gamesIdx, rangesIdx, plotIdx]) expect(idx).toBeGreaterThan(-1)
    expect(markup).not.toContain('Stream activity')
    expect(islandIdx).toBeLessThan(legendIdx)
    // Games played sit right above the chart (Aron, 1 Dec).
    expect(legendIdx).toBeLessThan(gamesIdx)
    expect(gamesIdx).toBeLessThan(chartIdx)
    expect(chartIdx).toBeLessThan(rangesIdx)
    expect(rangesIdx).toBeLessThan(plotIdx)
    // Nothing is clicked or zoomed, so the zoom bar is away.
    expect(markup).not.toContain('data-chart-viewport-controls="true"')
    expect(markup.indexOf('data-chart-moment-toggle="true"')).toBeGreaterThan(islandIdx)
    expect(markup.indexOf('data-chart-moment-toggle="true"')).toBeLessThan(chartIdx)
  })

  it('opens the zoom bar with its rail once a minute is picked, in the compact sidebar too', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={120}
        sidebarFill
        compact
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).toContain('data-chart-rail="true"')
    expect(markup).toContain('aria-label="Zoom out"')
    expect(markup).toContain('aria-label="Zoom in"')
    // The whole stream is still in view, so there is nothing to reset.
    expect(markup).toContain('>Done</button>')
    expect(markup).not.toContain('class="pulse-dock-ranges"')
    expect(markup).toContain('Spikes')
    expect(markup).toContain('aria-label="Expand stream activity chart"')
  })

  it('keeps the coverage line below the chart and its ranges', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    const chartIdx = markup.indexOf('data-testid="pulse-overview-chart"')
    const rangeIdx = markup.indexOf('class="pulse-dock-ranges"')
    const coverageIdx = markup.indexOf('pulse-cov')
    expect(chartIdx).toBeGreaterThan(-1)
    expect(rangeIdx).toBeGreaterThan(-1)
    expect(coverageIdx).toBeGreaterThan(-1)
    expect(chartIdx).toBeLessThan(rangeIdx)
    expect(rangeIdx).toBeLessThan(coverageIdx)
    expect(rangeIdx).toBeLessThan(markup.indexOf('Plot on chart'))
  })

  it('renders the top readout band and the chart-owned selection card when pinned', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={120}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).toContain('data-chart-inspector-owner="activity-chart"')
    expect(markup.match(/data-chart-inspector-owner="activity-chart"/g)).toHaveLength(1)
    expect(markup).toContain('data-chart-inspector-kind="minute"')
    expect(markup).toContain('data-chart-minute-card="true"')
    expect(markup).toContain('data-chart-readout-state="selected"')
    expect(markup).toContain('Viewers')
    expect(markup).toContain('Viewers not sampled')
    expect(markup).toContain('chat')
    expect(markup).toContain('emotes')
  })

  it('labels a reserved but unsampled viewer lane as unavailable', () => {
    const payload = makePayload([refinedPeak])
    payload.helixEnabled = true
    payload.peakViewers = 20_300
    payload.currentOffsetSeconds = 60
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={payload}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={60}
        isLive
        pinOffsetSeconds={120}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).toContain('data-chart-inspector-owner="activity-chart"')
    expect(markup).toContain('Viewers')
    expect(markup).toContain('Viewers not sampled')
    expect(markup).toContain('data-chart-viewer-lane-label="true"')
    expect(markup).toContain('data-chart-viewer-strip-share="0.28"')
  })

  it('labels extension refresh-off state as viewer updates paused', () => {
    const payload = makePayload([refinedPeak])
    payload.helixEnabled = true
    payload.currentOffsetSeconds = 60
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={payload}
        backendUrl="https://api.streampulse.stream"
        currentOffsetSeconds={60}
        isLive
        autoUpdate={false}
      />,
    )
    expect(markup).toContain('Viewer updates paused')
    expect(markup).not.toContain('Viewer data unavailable')
  })

  it('says a viewer delay once, and shows no 5m change while it lasts', () => {
    const payload = makePayload([])
    // Steady viewers through minute 9, then nothing new for 6 minutes.
    payload.rollups = payload.rollups.map(rollup => ({ ...rollup, viewerCount: 1_000 }))
    payload.currentOffsetSeconds = 900
    const markup = renderToStaticMarkup(
      <LiveStatsBand payload={payload} backendUrl="https://api.streampulse.stream" currentOffsetSeconds={900} isLive />,
    )
    // Shown text only: the status lane also repeats its line as a tooltip.
    expect(markup.match(/>[^<]*delayed[^<]*</g)).toEqual(['>Viewer timeline delayed<'])
    expect(markup).not.toContain('data-chart-confidence')
    expect(markup).toContain('— · 5m')
    expect(markup).not.toContain('>0 · 5m')
  })

  it('reads a minute that closes late as on time, not as a delay', () => {
    const payload = makePayload([])
    // Samples come with the chat minutes, which close a minute or two behind the clock.
    payload.rollups = payload.rollups.map((rollup, i) => ({ ...rollup, viewerCount: 1_000 + i * 10 }))
    payload.currentOffsetSeconds = 700
    const markup = renderToStaticMarkup(
      <LiveStatsBand payload={payload} backendUrl="https://api.streampulse.stream" currentOffsetSeconds={700} isLive />,
    )
    expect(markup).not.toContain('Viewer timeline delayed')
    expect(markup).not.toContain('— · 5m')
  })

  it('says a viewer delay in amber, and paused updates in the muted grey', () => {
    const statusColor = (markup: string, text: string) => markup.match(new RegExp(`<span style="([^"]*)">${text}</span>`))?.[1]
      .split(';').find(rule => rule.startsWith('color:'))?.slice('color:'.length)
    const delayed = makePayload([])
    delayed.rollups = delayed.rollups.map(rollup => ({ ...rollup, viewerCount: 1_000 }))
    delayed.currentOffsetSeconds = 900
    const late = renderToStaticMarkup(
      <LiveStatsBand payload={delayed} backendUrl="https://api.streampulse.stream" currentOffsetSeconds={900} isLive />,
    )
    expect(statusColor(late, 'Viewer timeline delayed')).toBe(ink('#fcd34d'))
    const paused = makePayload([])
    paused.helixEnabled = true
    paused.currentOffsetSeconds = 60
    const off = renderToStaticMarkup(
      <LiveStatsBand payload={paused} backendUrl="https://api.streampulse.stream" currentOffsetSeconds={60} isLive autoUpdate={false} />,
    )
    expect(statusColor(off, 'Viewer updates paused')).toBe(theme.textMuted)
  })

  it('names the missing 5m change, not the count, when the count has no known age', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([])}
        backendUrl="https://api.streampulse.stream"
        currentOffsetSeconds={600}
        isLive
        liveMetadata={{ available: true, isLive: true, viewerCount: 1_200 }}
      />,
    )
    // Each digit of a number is its own element (it rolls when it changes).
    expect(new JSDOM(markup).window.document.body.textContent).toContain('1,200')
    expect(markup).toContain('unknown · 5m')
    expect(markup).not.toContain('5m · unavailable')
  })

  it('renders an idle readout band above the chart without a bottom inspector card', () => {
    const idle = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={null}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(idle).not.toContain('data-chart-inspector-owner="activity-chart"')
    expect(idle).toContain('data-chart-readout-state="idle"')
    // The card reads the latest numbers while nothing is pointed at.
    expect(idle).toMatch(/Right now|Latest minute/)
  })

  it('shows the numbers of a one-minute stream with All as its only range', () => {
    const payload = makePayload([])
    payload.currentOffsetSeconds = 60
    payload.rollups = payload.rollups.slice(0, 1)
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={payload}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={60}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).toMatch(/Right now|Latest minute/)
    expect(markup).not.toContain('data-chart-rail="true"')
    const ranges = [...new JSDOM(markup).window.document.querySelectorAll('.pulse-dock-ranges button')]
    expect(ranges.map(button => [button.textContent, button.getAttribute('aria-pressed')])).toEqual([['All', 'true']])
  })

  it('reads "Right now" at rest while the newest minute runs ahead of the stream clock', () => {
    const payload = makePayload([])
    payload.currentOffsetSeconds = 570
    const markup = renderToStaticMarkup(
      <LiveStatsBand payload={payload} backendUrl="http://localhost:8081" currentOffsetSeconds={570} isLive />,
    )
    expect(markup).toContain('>Right now</h3>')
    expect(markup).toContain('class="pulse-dock-ranges"')
    expect(markup).not.toContain('best minute')
  })

  it('pins the chart index and renders the chart-owned minute inspector', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={7_200}
        pinOffsetSeconds={128}
        hasVodContext
        onJumpMoment={vi.fn()}
        onJumpToOffset={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).toContain('data-chart-locked-index="1"')
    expect(markup).toContain('data-chart-scrubber="true"')
    expect(markup).toContain('data-chart-inspector-owner="activity-chart"')
    expect(markup).toContain('data-chart-minute-card="true"')
    expect(markup).toContain('Plot on chart')
  })

  it('retains controlled raw-minute data when the selected bucket is outside the loaded subset', () => {
    const selectedMinute: ExtensionRollup = {
      offsetSeconds: 930,
      chatCount: 777,
      sevenTvEmoteCount: 9,
      totalEmoteCount: 14,
    }
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={1_200}
        pinOffsetSeconds={selectedMinute.offsetSeconds}
        chartMinuteSelection={selectedMinute}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )

    expect(markup).not.toContain('data-chart-locked-index=')
    expect(markup).toContain('data-chart-inspector-owner="activity-chart"')
    // Each figure's number is its own white run before the unit (board A).
    expect(markup).toContain('<b class="pulse-sel-fig">777</b> chat')
    expect(markup).toContain('<b class="pulse-sel-fig">14</b> emotes')
  })

  it('updates the pinned chart index when the selected offset changes', () => {
    const first = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={120}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    const second = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={240}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(first).toContain('data-chart-locked-index="2"')
    expect(second).toContain('data-chart-locked-index="4"')
  })

  it('keeps the chart scrubber available while idle', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={null}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).toContain('data-chart-scrubber="true"')
    expect(markup).toContain('data-chart-mode="idle"')
    expect(markup).not.toContain('data-chart-minute-card="true"')
  })

  it('does not open an inspector for a Top Moments row preview', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={null}
        previewOffsetSeconds={120}
        hasVodContext
        onJumpMoment={vi.fn()}
        onJumpToOffset={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    // The Top Moments row sits BELOW the chart. Opening a card for a row hover
    // would shift that row out from under the pointer, so only chart hover
    // (component-internal state) drives the preview inspector.
    expect(markup).toContain('data-chart-preview-index="2"')
    expect(markup).not.toContain('data-chart-inspector-owner="activity-chart"')
    expect(markup).not.toContain('data-chart-minute-card="true"')
    expect(markup).not.toContain('data-moment-inspector-state="preview"')
  })

  it('lets a committed pin win over a preview minute', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={240}
        previewOffsetSeconds={120}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup.match(/data-chart-inspector-owner="activity-chart"/g)).toHaveLength(1)
    expect(markup).toContain('data-chart-inspector-kind="minute"')
    expect(markup).not.toContain('data-chart-inspector-kind="minute-preview"')
    expect(markup).toContain('data-moment-inspector-state="selected"')
    expect(markup).toContain('data-chart-inspector-kind="minute" aria-live="polite"')
  })

  it('uses the same chart-owned inspector for a selected Top Moment', () => {
    const payload = makePayload([refinedPeak])
    payload.rollups[2] = {
      ...payload.rollups[2],
      topEmotes: [
        { id: '1', name: 'KEKW', count: 18 },
        { id: '2', name: 'LOL', count: 12 },
        { id: '3', name: 'PLACE', count: 7 },
      ],
    }
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={payload}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={128}
        selectedMomentOffsetSeconds={128}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).not.toContain('data-selected-minute-slot="true"')
    expect(markup).toContain('data-chart-inspector-owner="activity-chart"')
    expect(markup).toContain('data-chart-inspector-kind="moment"')
    expect(markup).toContain('data-selected-moment-card="true"')
    expect(markup).not.toContain('data-chart-minute-card="true"')
    expect(markup).toContain('Top emotes for selected moment')
    expect(markup).toContain('KEKW')
    expect(markup).toContain('18 uses')
    expect(markup).toContain('Jump in player')
    expect(markup).toContain('pulse-sel-link-text">Hub<')
    const selectedCardStart = markup.indexOf('data-selected-moment-card="true"')
    const selectedCardEnd = markup.indexOf('</div>', selectedCardStart)
    expect(selectedCardStart).toBeGreaterThan(-1)
    expect(selectedCardEnd).toBeGreaterThan(selectedCardStart)
    expect(markup.slice(selectedCardStart, selectedCardEnd)).not.toContain('Bookmark')
  })

  it('keeps the chart lock visible for a quiet minute', () => {
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={makePayload([refinedPeak])}
        backendUrl="http://localhost:8081"
        currentOffsetSeconds={600}
        pinOffsetSeconds={480}
        hasVodContext
        onJumpMoment={vi.fn()}
        onJumpToOffset={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).toContain('data-chart-scrubber="true"')
    expect(markup).toContain('data-chart-mode="locked"')
    expect(markup).toContain('data-chart-locked-index="8"')
    expect(markup).toContain('data-chart-inspector-owner="activity-chart"')
    expect(markup).toContain('data-chart-minute-card="true"')
    expect(markup).toContain('Plot on chart')
  })

  it('keeps an observed zero viewer sample distinct from an unsampled minute', () => {
    const payload = makePayload([refinedPeak])
    payload.rollups[2] = { ...payload.rollups[2], viewerSamples: 1 }
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={payload}
        backendUrl="https://api.streampulse.stream"
        currentOffsetSeconds={600}
        pinOffsetSeconds={120}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).toContain('data-viewer-sample-state="sampled"')
    expect(markup).toContain('<b class="pulse-sel-fig">0</b> viewers')
    expect(markup).not.toContain('Viewers not sampled')
  })

  it('marks the honest viewer sampling interval for a completed stream', () => {
    const payload = makePayload([refinedPeak])
    payload.isLive = false
    payload.rollups = payload.rollups.map((rollup, index) => ({
      ...rollup,
      ...(index >= 3 && index <= 7 ? { viewerSamples: 1, viewerCount: 1_000 + index } : {}),
    }))
    const markup = renderToStaticMarkup(
      <LiveStatsBand
        payload={payload}
        backendUrl="https://api.streampulse.stream"
        currentOffsetSeconds={600}
        isLive={false}
        onJumpMoment={vi.fn()}
        onOpenAnalytics={vi.fn()}
        onPinOffset={vi.fn()}
      />,
    )
    expect(markup).not.toContain('data-viewer-sample-marker="start"')
    expect(markup).toContain('data-viewer-sample-marker="end"')
    expect(markup).not.toContain('Viewer tracking began')
    expect(markup).toContain('Viewer tracking ended')
    // O1's coverage line: an ended stream's muted dot, and the viewer interval
    // in words because it is narrower than the recorded minutes.
    expect(markup).toMatch(/data-chart-coverage-hint="true" data-tone="done"/)
    expect(markup).toMatch(/· viewers [^<·]+–[^<·]+<\/span>/)
  })
})
