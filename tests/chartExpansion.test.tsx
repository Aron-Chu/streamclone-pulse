// @vitest-environment jsdom
import { act, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { useChartExpansion } from '../src/ui/motion/useChartExpansion.ts'
import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'
import { RecapTimelineChart } from '../src/ui/RecapTimelineChart.tsx'
import { shadowStyles } from '../src/ui/theme.ts'
import { ChartViewportControls } from '../src/ui/ChartViewportControls.tsx'
import { panelRule } from './helpers/panelRule.ts'
import { panelComponentCss } from '../src/ui/panelComponentStyles.ts'

interface ProbeProps {
  identity: string
}

let probeRenders = 0

function ExpansionProbe({ identity }: ProbeProps) {
  probeRenders += 1
  const expansion = useChartExpansion({
    identity,
    heights: { collapsed: 184, expanded: 232 },
  })
  return (
    <div
      data-testid="chart-expansion"
      data-expanded={expansion.expanded}
      data-height={expansion.height}
      data-progress={expansion.progress}
    >
      <button
        type="button"
        onClick={() => (expansion.expanded ? expansion.reset() : expansion.expand())}
      >
        {expansion.expanded ? 'Reset' : 'Expand'}
      </button>
    </div>
  )
}

function readProbe(container: HTMLDivElement) {
  const node = container.querySelector('[data-testid="chart-expansion"]')
  if (!node) throw new Error('chart expansion probe did not render')
  return {
    expanded: node.getAttribute('data-expanded') === 'true',
    height: Number(node.getAttribute('data-height')),
    progress: Number(node.getAttribute('data-progress')),
  }
}

const rollups: ExtensionRollup[] = [
  { offsetSeconds: 0, viewerCount: 100, chatCount: 10, sevenTvEmoteCount: 3 },
  { offsetSeconds: 60, viewerCount: 140, chatCount: 25, sevenTvEmoteCount: 9 },
  { offsetSeconds: 120, viewerCount: 120, chatCount: 18, sevenTvEmoteCount: 5 },
]

function makePayload(overrides: Partial<PulsePayload> = {}): PulsePayload {
  return {
    login: 'test-channel',
    isLive: true,
    tracking: true,
    streamId: 'stream-a',
    currentOffsetSeconds: 120,
    rollups,
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
    ...overrides,
  }
}

function shellHeight(html: string): number {
  const match = html.match(/style="[^"]*height:([0-9.]+)px/)
  if (!match) throw new Error(`chart shell height missing: ${html}`)
  return Number(match[1])
}

function chatClipGeometry(html: string): { y: number; height: number } {
  const match = html.match(
    /id="[^"]*-chat-clip"><rect[^>]*y="([0-9.]+)"[^>]*height="([0-9.]+)"/,
  )
  if (!match) throw new Error(`chat clip geometry missing: ${html}`)
  return { y: Number(match[1]), height: Number(match[2]) }
}

describe('useChartExpansion', () => {
  let container: HTMLDivElement
  let root: Root
  let frames: number

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    probeRenders = 0
    frames = 0
    vi.stubGlobal('requestAnimationFrame', () => ++frames)
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  function renderProbe(props: ProbeProps): void {
    act(() => {
      root.render(<ExpansionProbe {...props} />)
    })
  }

  function toggle(): void {
    act(() => {
      ;(container.querySelector('button') as HTMLButtonElement).click()
    })
  }

  it('settles Expand and Reset at the +48px endpoints in one render each', () => {
    renderProbe({ identity: 'channel:stream-a:vod-a' })
    expect(readProbe(container)).toEqual({ expanded: false, height: 184, progress: 0 })

    const before = probeRenders
    toggle()
    expect(readProbe(container)).toEqual({ expanded: true, height: 232, progress: 1 })
    expect(probeRenders - before).toBe(1)

    toggle()
    expect(readProbe(container)).toEqual({ expanded: false, height: 184, progress: 0 })
    expect(probeRenders - before).toBe(2)
    // The shell's CSS transition reveals the height; nothing runs per frame.
    expect(frames).toBe(0)
  })

  it('resets identity atomically before the next stream/VOD can paint', () => {
    renderProbe({ identity: 'channel:stream-a:vod-a' })
    toggle()
    expect(readProbe(container).progress).toBe(1)

    renderProbe({ identity: 'channel:stream-b:vod-b' })
    expect(readProbe(container)).toEqual({ expanded: false, height: 184, progress: 0 })
    toggle()
    expect(readProbe(container)).toEqual({ expanded: true, height: 232, progress: 1 })
  })

  it('reveals the new height with a 180 ms shell transition that reduced motion removes', () => {
    expect(panelRule('pulse-oc')).toContain(
      'transition: height var(--pulse-motion-data, 180ms) var(--pulse-ease-out, cubic-bezier(0.2, 0, 0, 1)), min-height',
    )
    const reducedMotionStyles = shadowStyles.slice(shadowStyles.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reducedMotionStyles).toContain('transition-duration: 0.01ms !important;')
  })
})

describe('chart shells and controls', () => {
  it('keeps the recap viewer lane for explicit zero samples', () => {
    const html = renderToStaticMarkup(
      <RecapTimelineChart
        payload={makePayload({
          isLive: false,
          vodId: 'vod-zero-viewers',
          rollups: [
            { offsetSeconds: 0, viewerCount: 0, chatCount: 10, sevenTvEmoteCount: 2 },
            { offsetSeconds: 60, viewerCount: 0, chatCount: 12, sevenTvEmoteCount: 3 },
          ],
          currentOffsetSeconds: 120,
        })}
        backendUrl="https://api.example.test"
        peakOffsets={[]}
        catalog={[]}
        onSelectPoint={() => undefined}
      />,
    )

    expect(html).toContain('data-chart-series="viewers"')
    expect(html).toContain('data-chart-viewer-axis-min="0"')
  })

  it('reserves the recap viewer lane when capability exists but samples are unavailable', () => {
    const payload = makePayload({
      isLive: false,
      vodId: 'vod-viewer-late',
      helixEnabled: true,
      peakViewers: 20_300,
      rollups: [
        { offsetSeconds: 0, chatCount: 10, sevenTvEmoteCount: 2 },
        { offsetSeconds: 60, chatCount: 12, sevenTvEmoteCount: 3 },
      ],
      currentOffsetSeconds: 120,
    })
    expect(payload.helixEnabled).toBe(true)
    const html = renderToStaticMarkup(
      <RecapTimelineChart
        payload={payload}
        backendUrl="https://api.example.test"
        peakOffsets={[]}
        catalog={[]}
        onSelectPoint={() => undefined}
      />,
    )

    expect(html).toContain('data-chart-viewer-lane="true"')
    expect(html).toContain('data-chart-viewer-strip-share="0.28"')
    // Nothing hovered: the readout is one quiet line, not "Viewers Unavailable".
    // (The games strip above it may still say Unavailable: its card keeps its height.)
    const readoutStart = html.indexOf('data-chart-readout="true"')
    const readout = html.slice(readoutStart, html.indexOf('</div>', readoutStart))
    expect(readout).toContain('Hover the chart to inspect a minute.')
    expect(readout).not.toContain('Unavailable')
  })

  it('keeps populated, loading, and empty shells at the same animated height', () => {
    const loading = renderToStaticMarkup(
      <PulseOverviewChart rollups={[]} loading height={216} chartRegionId="chart-region" />,
    )
    const empty = renderToStaticMarkup(
      <PulseOverviewChart rollups={[]} emptyMessage="No data" height={216} chartRegionId="chart-region" />,
    )
    const populated = renderToStaticMarkup(
      <PulseOverviewChart rollups={rollups} height={216} chartRegionId="chart-region" />,
    )
    const expandedEmpty = renderToStaticMarkup(
      <PulseOverviewChart rollups={[]} emptyMessage="No data" height={264} chartRegionId="chart-region" />,
    )

    expect(shellHeight(loading)).toBe(216)
    expect(shellHeight(empty)).toBe(shellHeight(loading))
    expect(shellHeight(populated)).toBe(shellHeight(loading))
    expect(shellHeight(expandedEmpty) - shellHeight(empty)).toBe(48)
    // The loading and empty messages fill the shell (shadow CSS, not inline).
    expect(loading).toContain('class="pulse-oc-empty"')
    expect(empty).toContain('class="pulse-oc-empty"')
    expect(panelRule('pulse-oc-empty')).toContain(' height: 100%;')
  })

  it('moves lane geometry with the same intermediate expansion progress', () => {
    const renderAt = (progress: number) => renderToStaticMarkup(
      <PulseOverviewChart
        rollups={rollups}
        height={184 + 48 * progress}
        activityExpanded={progress === 1}
        activityExpansionProgress={progress}
        focusedSeriesKey="chat"
        normalizeOverlaySeries
        overlayLines={[{
          key: 'trace:one',
          label: 'Trace',
          color: '#f97316',
          values: [1, 2, 3],
          dashed: true,
        }]}
      />,
    )
    const collapsed = chatClipGeometry(renderAt(0))
    const intermediate = chatClipGeometry(renderAt(0.5))
    const expanded = chatClipGeometry(renderAt(1))

    expect(intermediate.height).toBeGreaterThan(collapsed.height)
    expect(intermediate.height).toBeLessThan(expanded.height)
    expect(intermediate.y).not.toBe(collapsed.y)
    expect(intermediate.y).not.toBe(expanded.y)

    const shareAt = (progress: number) => {
      const html = renderAt(progress)
      return html.match(/data-chart-viewer-strip-share="([0-9.]+)"/)?.[1]
    }
    expect(shareAt(0)).toBe('0.28')
    expect(shareAt(0.5)).toBe('0.25')
    expect(shareAt(1)).toBe('0.22')
  })

  it('keeps both live and recap controls native, focusable, and ARIA-linked', () => {
    const live = renderToStaticMarkup(
      <LiveStatsBand payload={makePayload()} backendUrl="https://api.example.test" />,
    )
    const recap = renderToStaticMarkup(
      <RecapTimelineChart
        payload={makePayload({ isLive: false, vodId: 'vod-a' })}
        backendUrl="https://api.example.test"
        peakOffsets={[]}
        catalog={[]}
        onSelectPoint={() => undefined}
      />,
    )

    for (const html of [live, recap]) {
      const control = html.match(/<button type="button"[^>]*class="pulse-chart-expand-btn[^>]*>/)?.[0]
      expect(control).toBeDefined()
      expect(control).toContain('aria-expanded="false"')
      expect(control).toMatch(/aria-controls="pulse-(live|recap)-chart-[^"]+"/)
      expect(control).toContain('aria-label="Expand stream activity chart"')
      expect(control).not.toContain('tabindex="-1"')
      const controlledId = control?.match(/aria-controls="([^"]+)"/)?.[1]
      expect(controlledId).toBeDefined()
      expect(html).toContain(`id="${controlledId}"`)
    }
  })

  it('keeps shared zoom targets compact and stable at different zoom levels', () => {
    const charts = [600, 1800].map(endSeconds => (
      <ChartViewportControls
        key={endSeconds}
        viewport={{ startSeconds: 0, endSeconds }}
        durationSeconds={3600}
        rangeLabel="Viewing range"
        onViewportChange={() => undefined}
        onZoomIn={() => undefined}
        onZoomOut={() => undefined}
        onReset={() => undefined}
      />
    ))

    for (const chart of charts) {
      const container = document.createElement('div')
      container.innerHTML = renderToStaticMarkup(chart)
      for (const action of ['in', 'out', 'reset']) {
        const button = container.querySelector<HTMLButtonElement>(`[data-chart-zoom-${action}]`)
        if (!button) throw new Error(`chart zoom ${action} control did not render`)
        expect(button.tagName).toBe('BUTTON')
        expect(button.classList.contains('pulse-chart-zoom-button')).toBe(true)
        const sized = action === 'reset' ? 'pulse-vp-reset' : 'pulse-vp-zoom'
        expect(button.classList.contains(sized)).toBe(true)
        expect(panelRule(sized)).toContain(' height: 24px;')
        if (action === 'reset') {
          expect(button.classList.contains('pulse-chart-zoom-reset')).toBe(true)
        } else {
          expect(panelRule(sized)).toContain(' width: 24px;')
        }
      }
    }
  })

  it('limits rail hover feedback to enabled controls and removes transitions for reduced motion', () => {
    expect(shadowStyles).toContain('.pulse-chart-rail-track:hover:not([aria-disabled="true"])')
    expect(shadowStyles).toContain('.pulse-chart-rail-track:focus-visible')
    const reducedMotionStyles = shadowStyles.slice(shadowStyles.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reducedMotionStyles).toMatch(/\.pulse-chart-zoom-button\s*\{\s*transition: none !important;/)
    expect(reducedMotionStyles).toMatch(/\.pulse-chart-zoom-controls\s*\{\s*animation: none !important;/)
    expect(reducedMotionStyles).toMatch(
      /\.pulse-chart-rail-track,\s*\.pulse-chart-rail-thumb\s*\{\s*transition: none !important;/,
    )
  })

  it('provides a visible two-pixel focus treatment for Expand and Reset', () => {
    expect(shadowStyles).toContain(':is(:host, .pulse-host, .pl-library)')
    expect(shadowStyles).toContain('outline: 2px solid rgba(var(--pulse-accent-light-rgb, 196, 181, 253), 0.95);')
    expect(shadowStyles).toContain('outline-offset: 2px;')
  })
})

describe('interactive chart controls', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  function renderChart(element: ReactElement): HTMLButtonElement {
    act(() => root.render(element))
    const button = container.querySelector('.pulse-chart-expand-btn')
    if (!(button instanceof HTMLButtonElement)) throw new Error('chart expand control did not render')
    return button
  }

  it('keeps the short sidebar at the reference height and preserves taller layouts and Expand', async () => {
    container.className = 'pulse-personal-panel'
    let height = 397
    Object.defineProperty(container, 'clientHeight', { get: () => height })
    let resizePanel: () => void = () => { throw new Error('sidebar height observer missing') }
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly callback: () => void) {}
      observe(target: Element) { if (target === container) resizePanel = this.callback }
      unobserve() {}
      disconnect() {}
    })
    const live = <LiveStatsBand payload={makePayload()} backendUrl="https://api.example.test" sidebarFill />
    const button = renderChart(live)
    const svgHeight = () => container.querySelector<SVGSVGElement>('.pulse-overview-chart')?.style.height
    expect(svgHeight()).toBe('188px')
    act(() => button.click())
    expect(svgHeight()).toBe('264px')
    act(() => button.click())
    expect(svgHeight()).toBe('188px')
    for (const [panel, expected] of [[741, 188], [870, 191], [950, 216], [1200, 216], [0, 216]]) {
      height = panel
      act(() => resizePanel())
      expect(svgHeight()).toBe(`${expected}px`)
    }
    renderChart(<LiveStatsBand payload={makePayload()} backendUrl="https://api.example.test" sidebarFill wideDock />)
    expect(svgHeight()).toBe('160px')
    await act(async () => root.render(<LiveStatsBand payload={makePayload()} backendUrl="https://api.example.test" />))
    expect(svgHeight()).toBe('150px')
  })

  it('keeps live and recap Expand/Reset active styling, focus, and ARIA in sync', () => {
    // Both charts style their Spikes and Expand buttons from the same shadow CSS.
    const css = panelComponentCss()
    expect(css).toContain('  .pulse-chart-toggle-btn, .pulse-chart-expand-btn { background: rgba(255, 255, 255, 0.05);')
    expect(css).toContain('  .pulse-chart-toggle-btn-active, .pulse-chart-expand-btn-active { background: rgba(139, 92, 246, 0.12);')
    const charts = [
      <LiveStatsBand payload={makePayload()} backendUrl="https://api.example.test" />,
      <RecapTimelineChart
        payload={makePayload({ isLive: false, vodId: 'vod-a' })}
        backendUrl="https://api.example.test"
        peakOffsets={[]}
        catalog={[]}
        onSelectPoint={() => undefined}
      />,
    ]

    for (const chart of charts) {
      const button = renderChart(chart)
      button.focus()
      expect(document.activeElement).toBe(button)
      expect(button.getAttribute('aria-expanded')).toBe('false')
      expect(button.classList.contains('pulse-chart-expand-btn-active')).toBe(false)

      act(() => button.click())
      expect(document.activeElement).toBe(button)
      expect(button.getAttribute('aria-expanded')).toBe('true')
      expect(button.getAttribute('aria-label')).toBe('Collapse stream activity chart')
      expect(button.classList.contains('pulse-chart-expand-btn-active')).toBe(true)
      // The look comes from the shared class, never an inline style.
      expect(button.style.background).toBe('')

      act(() => button.click())
      expect(document.activeElement).toBe(button)
      expect(button.getAttribute('aria-expanded')).toBe('false')
      expect(button.getAttribute('aria-label')).toBe('Expand stream activity chart')
      expect(button.classList.contains('pulse-chart-expand-btn-active')).toBe(false)
      expect(button.style.background).toBe('')
    }
  })
})
