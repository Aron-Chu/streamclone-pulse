import { t } from './uiText.ts'
import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { formatMomentOffset } from '@streampulse/pulse-core'
import type { ExtensionEmote, ExtensionRollup } from '../shared/messages.ts'
import { CHART_WINDOW_OPTIONS, CHART_WINDOW_SECONDS, findChartIndexByOffset, type ChartTimelineWindow } from './chatActivityEmotes.ts'
import { ChartPositionRail } from './ChartPositionRail.tsx'
import { isUnrecordedMinute, minuteEmoteTotal } from './chartRollupUtils.ts'
import { useChartHoverOffset, type ChartHoverOffsetStore } from './chartHoverStore.ts'
import type { ChartViewport } from './chartViewport.ts'
import { clockTime } from './clockTime.ts'
import { extensionRollupViewerCount } from './extensionChartAdapter.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'
import { RollingNumber } from './RollingNumber.tsx'
import { formatNumber } from './StreamActivityChartHeader.tsx'

export type ChartLane = 'chat' | 'emotes' | 'viewers'
const LANE_NAMES: Record<ChartLane, string> = { chat: 'Chat', emotes: 'Emotes', viewers: 'Viewers' }

/** What a lane reads while nothing is pointed at: the live number and the words under it. */
export interface LiveReading {
  value: string
  meta: ReactNode
  metaStyle?: CSSProperties
}

const RANGE_NAMES: Record<ChartTimelineWindow, { long: string; short: string }> = {
  '15m': { long: 'Last 15 minutes', short: '15m' },
  '30m': { long: 'Last 30 minutes', short: '30m' },
  '60m': { long: 'Last hour', short: '1h' },
  '2h': { long: 'Last 2 hours', short: '2h' },
  '4h': { long: 'Last 4 hours', short: '4h' },
  full: { long: 'Full stream', short: 'All' },
}

/** "8:33 PM" for a minute of a stream that started at `startedAt`; null when the start is unknown. */
export function streamClock(startedAt: string | null | undefined, offsetSeconds: number): string | null {
  const start = startedAt ? Date.parse(startedAt) : Number.NaN
  return Number.isFinite(start) ? clockTime(start + offsetSeconds * 1000) : null
}

function laneValue(rollup: ExtensionRollup, lane: ChartLane): number | null {
  const value = lane === 'viewers'
    ? extensionRollupViewerCount(rollup)
    : isUnrecordedMinute(rollup) ? null : lane === 'chat' ? rollup.chatCount : minuteEmoteTotal(rollup)
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * Over the chart: when the numbers are from, and one number per line. They are
 * live at rest, the pointed or picked minute's while the chart is pointed at or
 * clicked, and the best in view while it is zoomed. Each number is also its
 * line's switch. Only this subscribes to the chart's hover store, so moving
 * across minutes re-renders it and not the whole panel.
 */
export function ChartHead({
  hoverStore, rollups, chartOffsets, bucketed, selectedRollup, pinOffsetSeconds, previewOffsetSeconds, previewChartIndex,
  topEmotes, showViewers, backendUrl, startedAt, isLive, live, view, zoomed, hidden, onToggle, actions, overlay,
}: {
  hoverStore: ChartHoverOffsetStore
  rollups: ExtensionRollup[]
  chartOffsets: readonly number[]
  bucketed: boolean
  selectedRollup: ExtensionRollup | undefined
  pinOffsetSeconds: number | null
  previewOffsetSeconds: number | null
  previewChartIndex: number | null
  /** The stream's top emotes, for a minute with emotes but no breakdown of its own. */
  topEmotes: ExtensionEmote[]
  showViewers: boolean
  backendUrl: string
  startedAt?: string | null
  isLive: boolean
  live: Record<ChartLane, LiveReading>
  view: ChartViewport
  /** The chart shows part of its range, or an earlier part of a live stream. */
  zoomed: boolean
  hidden: ReadonlySet<string>
  onToggle: (lane: ChartLane) => void
  actions: ReactNode
  /** Chips for the emotes plotted on the chart. */
  overlay?: ReactNode
}) {
  const hover = useChartHoverOffset(hoverStore)
  const minute = useMemo(() => {
    if (hover != null) {
      const index = findChartIndexByOffset(chartOffsets, hover, { bucketed })
      const hovered = rollups.find(rollup => rollup.offsetSeconds === hover) ?? (index != null ? rollups[index] : undefined)
      if (hovered) return hovered
    }
    if (selectedRollup) return selectedRollup
    return previewOffsetSeconds != null && previewChartIndex != null ? rollups[previewChartIndex] : undefined
  }, [hover, chartOffsets, bucketed, rollups, selectedRollup, previewOffsetSeconds, previewChartIndex])
  const best = useMemo(() => {
    const top: Record<ChartLane, number | null> = { chat: null, emotes: null, viewers: null }
    if (!zoomed) return top
    for (const rollup of rollups) {
      if (rollup.offsetSeconds < view.startSeconds || rollup.offsetSeconds >= view.endSeconds) continue
      for (const lane of ['chat', 'emotes', 'viewers'] as const) {
        const value = laneValue(rollup, lane)
        if (value != null && value > (top[lane] ?? -1)) top[lane] = value
      }
    }
    return top
  }, [zoomed, rollups, view.startSeconds, view.endSeconds])

  const mode = pinOffsetSeconds != null && (hover == null || !minute || minute.offsetSeconds === pinOffsetSeconds)
    ? 'selected'
    : minute ? 'preview' : 'idle'
  const offset = minute?.offsetSeconds ?? pinOffsetSeconds
  const pointing = mode !== 'idle' && offset != null
  const label = pointing
    ? `${t('At')} ${streamClock(startedAt, offset) ?? formatMomentOffset(offset)}`
    : zoomed
      ? `${streamClock(startedAt, view.startSeconds) ?? formatMomentOffset(view.startSeconds)} – ${streamClock(startedAt, view.endSeconds) ?? formatMomentOffset(view.endSeconds)}`
      : t(isLive ? 'Right now' : 'Latest minute')
  // A minute with no record is not a quiet minute: it reads "—" and says so.
  const unrecorded = pointing && minute != null && isUnrecordedMinute(minute)
  const read = (lane: ChartLane): string => {
    if (!pointing && !zoomed) return live[lane].value
    const value = !pointing ? best[lane] : minute && (lane !== 'viewers' || showViewers) ? laneValue(minute, lane) : null
    return value == null ? '—' : formatNumber(value)
  }
  const under = (lane: ChartLane): ReactNode => {
    if (!pointing && !zoomed) return <span style={live[lane].metaStyle}>{live[lane].meta}</span>
    if (!pointing) return t(lane === 'viewers' ? 'at most' : 'best minute')
    if (lane === 'viewers') return t('watching')
    return unrecorded ? <span data-now-unrecorded={lane === 'chat' ? 'true' : undefined}>{t('Not recorded')}</span> : t('that minute')
  }

  const own = minute?.topEmotes?.filter(emote => (emote.count ?? 0) > 0) ?? []
  const emotes = !pointing || mode === 'selected' || unrecorded || !minute
    ? []
    : (own.length > 0 ? own : minuteEmoteTotal(minute) > 0 ? topEmotes : []).slice(0, 3)
  const scope = own.length > 0 ? 'minute' : 'stream'
  const scopeLabel = scope === 'minute' ? 'Top emotes in this minute' : 'Stream top emotes; this minute has no emote breakdown'
  const lanes: ChartLane[] = showViewers ? ['chat', 'emotes', 'viewers'] : ['chat', 'emotes']
  const shown = lanes.filter(lane => !hidden.has(lane))

  return (
    <div className="pulse-head" data-chart-readout="true" data-chart-readout-state={mode} data-now-pointing={pointing ? 'true' : undefined}>
      <div className="pulse-head-top">
        <h3 className="pulse-head-title" title={pointing ? formatMomentOffset(offset) : undefined}>{label}{mode === 'selected' && startedAt && offset != null ? <small> {formatMomentOffset(offset)}</small> : null}</h3>
        {emotes.length > 0 ? (
          <span className="pulse-rb-emotes" aria-label={scopeLabel} title={scopeLabel} data-chart-readout-emotes="true" data-chart-readout-emote-scope={scope}>
            {emotes.map((emote, index) => (
              // Keyed by place, so moving across minutes swaps the picture in the same node instead of remounting three images.
              <span key={index} className="pulse-rb-emote" data-chart-readout-emote="true" title={`${emote.name}${scope === 'stream' ? ' · stream total' : ''}`}>
                <PulseEmoteImg emote={emote} backendUrl={backendUrl} width={16} height={16} style={EMOTE_STYLE} showHoverPreview={false} previewFocusable={false} eager />
              </span>
            ))}
          </span>
        ) : null}
        {actions}
      </div>
      {/* A picked minute is said once, in one go; the numbers below are switches, so they stay out of the announcement. */}
      <span className="pulse-sr-only" aria-live="polite">
        {mode === 'selected' ? `${label}: ${lanes.map(lane => `${t(LANE_NAMES[lane])} ${read(lane)}`).join(', ')}` : ''}
      </span>
      <div className="pulse-head-nums" role="group" aria-label={t('Lines on the chart')} data-chart-legend="true" data-chart-readout-metrics={pointing ? 'true' : undefined}>
        {lanes.map(lane => {
          const on = !hidden.has(lane)
          const last = on && shown.length === 1
          return (
            <button
              key={lane}
              type="button"
              className="pulse-head-num"
              data-lane={lane}
              data-chart-action="true"
              aria-pressed={on}
              aria-disabled={last || undefined}
              aria-label={`${t(LANE_NAMES[lane])} ${read(lane)}`}
              title={t(last ? 'One line stays on' : on ? 'Hide line' : 'Show line')}
              onClick={() => { if (!last) onToggle(lane) }}
            >
              <span className="pulse-head-k"><i aria-hidden="true" />{t(LANE_NAMES[lane])}</span>
              <b><RollingNumber value={read(lane)} instant={hover != null} /></b>
              <small>{under(lane)}</small>
            </button>
          )
        })}
      </div>
      {overlay ? <div className="pulse-ch-overlay-legend">{overlay}</div> : null}
    </div>
  )
}

const EMOTE_STYLE: CSSProperties = { display: 'block', height: 16, objectFit: 'contain', width: 16 }

/** Under the chart, one row at one height: the ranges, or the zoom bar once the chart is clicked or zoomed. */
export function ChartDock({
  open, range, onRange, view, durationSeconds, coverageStartSeconds, selectedOffsetSeconds, zoomed, zoomOutDisabled, zoomInDisabled, disabled = false, onViewportChange, onZoomOut, onZoomIn, onShowSelected, onDone,
}: {
  open: boolean
  range: ChartTimelineWindow
  onRange: (next: ChartTimelineWindow) => void
  view: ChartViewport
  durationSeconds: number
  coverageStartSeconds: number
  selectedOffsetSeconds: number | null
  zoomed: boolean
  zoomOutDisabled: boolean
  zoomInDisabled: boolean
  disabled?: boolean
  onViewportChange: (next: ChartViewport) => void
  onZoomOut: () => void
  onZoomIn: () => void
  /** Brings a picked minute the chart does not show back into view. */
  onShowSelected: () => void
  onDone: () => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const refocus = useRef(false)
  // The pressed button goes with the zoom bar, so focus moves to the range it gives way to.
  useEffect(() => {
    if (open || !refocus.current) return
    refocus.current = false
    row.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
  }, [open])
  // Reset gives the whole range back and keeps a picked minute; Done then lets go of it.
  const done = (): void => { refocus.current = !(zoomed && selectedOffsetSeconds != null); onDone() }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    event.stopPropagation()
    done()
  }
  const away = selectedOffsetSeconds != null && (selectedOffsetSeconds < view.startSeconds || selectedOffsetSeconds >= view.endSeconds)
  // A range longer than the stream would show the same chart as All.
  const options = CHART_WINDOW_OPTIONS.filter(({ value }) => value === 'full' || value === range || CHART_WINDOW_SECONDS[value] < durationSeconds)
  return (
    <div ref={row} className="pulse-dock" data-chart-action="true" onKeyDown={onKeyDown}>
      {open ? (
        <div className="pulse-dock-zoom" role="group" aria-label={t('Zoom')} data-chart-viewport-controls="true">
          {away ? null : <button type="button" className="pulse-dock-btn" aria-label={t('Zoom out')} disabled={disabled || zoomOutDisabled} onClick={onZoomOut}>−</button>}
          <div className="pulse-dock-rail">
            <ChartPositionRail
              viewport={view}
              durationSeconds={durationSeconds}
              coverageStartSeconds={coverageStartSeconds}
              onViewportChange={onViewportChange}
              disabled={disabled}
              ariaLabel="Chart zoom and position"
              selectedOffsetSeconds={selectedOffsetSeconds}
            />
          </div>
          {away
            ? <button type="button" className="pulse-dock-btn pulse-dock-done" data-chart-return-to-selection="true" aria-label={t('Return to selected minute')} disabled={disabled} onClick={onShowSelected}>{t('Show minute')}</button>
            : <button type="button" className="pulse-dock-btn" aria-label={t('Zoom in')} disabled={disabled || zoomInDisabled} onClick={onZoomIn}>+</button>}
          <button type="button" className="pulse-dock-btn pulse-dock-done" disabled={disabled} onClick={done}>{t(zoomed ? 'Reset' : 'Done')}</button>
        </div>
      ) : (
        <div className="pulse-dock-ranges" role="group" aria-label={t('Time range')}>
          {options.map(({ value }) => (
            <button
              key={value}
              type="button"
              data-testid={value === 'full' ? 'show-full-stream' : undefined}
              aria-pressed={value === range}
              aria-label={t(RANGE_NAMES[value].long)}
              disabled={disabled}
              onClick={() => onRange(value)}
            >
              {value === 'full' ? t('All') : RANGE_NAMES[value].short}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
