import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { formatMomentOffset, reactionAnalyticalOffset, type LiveHeatPoint } from '@streampulse/pulse-core'
import type { ExtensionRollup } from '../shared/messages.ts'
import { minuteEmoteTotal } from './chartRollupUtils.ts'
import { CHART_LIGHT_CHAT, CHART_SIGNAL } from './chartTheme.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'

/** Fewer read minutes than this and the sky shows the nameplate alone: no ridge is drawn from too little. */
export const RIDGE_MIN_MINUTES = 10
/** The ridge's full height; a short panel draws it shorter (its box follows the sky's fit-to-height clamp). */
const RIDGE_HEIGHT = 96
/** The chat line's highest peak sits this far down at full height, and never above 30 px, so the Top flag stays inside the box. */
const PEAK_TOP = 34
const PAD = 10
const MINUTE = 60
/** The start of the minute a record belongs to. */
const minuteOf = (rollup: ExtensionRollup) => Math.floor(rollup.offsetSeconds / MINUTE) * MINUTE

/**
 * The minutes Pulse read this stream, oldest first, one per minute: a record
 * counts for the minute its offset falls in, and a later record of the same
 * minute (the live minutes come after the full history) replaces an earlier one.
 */
export function ridgeMinutes(rollups: readonly ExtensionRollup[]): ExtensionRollup[] {
  const byMinute = new Map<number, ExtensionRollup>()
  for (const rollup of rollups) {
    if (rollup.missing || !Number.isFinite(rollup.offsetSeconds)) continue
    byMinute.set(minuteOf(rollup), rollup)
  }
  return [...byMinute.values()].sort((a, b) => minuteOf(a) - minuteOf(b))
}

/** Whether there are enough read minutes to draw a ridge at all. */
export function hasRidge(minutes: readonly ExtensionRollup[]): boolean {
  return minutes.length >= RIDGE_MIN_MINUTES
}

/**
 * The read minutes split into runs of back-to-back minutes. Each run is drawn
 * as its own shape, so a minute with no record is never drawn as a value: the
 * ridge sits on the baseline there.
 */
export function ridgeRuns(minutes: readonly ExtensionRollup[]): ExtensionRollup[][] {
  const runs: ExtensionRollup[][] = []
  for (const minute of minutes) {
    const run = runs[runs.length - 1]
    if (run && minuteOf(minute) - minuteOf(run[run.length - 1]!) <= MINUTE) run.push(minute)
    else runs.push([minute])
  }
  return runs
}

/**
 * Whether the coverage line may say "every minute": the stream's read minutes
 * (all of them, not just the chart's window) are one unbroken run, and that run
 * starts within a minute of `fromSeconds`, the time the line says "since".
 */
export function recordedEveryMinuteSince(records: readonly ExtensionRollup[], fromSeconds: number): boolean {
  const runs = ridgeRuns(ridgeMinutes(records))
  return runs.length === 1 && minuteOf(runs[0]![0]!) - fromSeconds <= MINUTE
}

/**
 * The read minute the Top flag stands on: the top moment's own minute, or the
 * nearest read one within a minute of it. None (the moment fell in a gap) and
 * the flag is not drawn, rather than standing on a peak minutes away.
 */
export function ridgeTopMinute(minutes: readonly ExtensionRollup[], offsetSeconds: number): ExtensionRollup | undefined {
  const own = Math.floor(offsetSeconds / MINUTE) * MINUTE
  let best: ExtensionRollup | undefined
  let gap = Infinity
  for (const rollup of minutes) {
    if (Math.abs(minuteOf(rollup) - own) > MINUTE) continue
    const away = Math.abs(minuteOf(rollup) + MINUTE / 2 - offsetSeconds)
    if (away < gap) { best = rollup; gap = away }
  }
  return best
}
/** The ridge's time axis: from the first read minute's start to the last one's end. */
export function ridgeSpan(minutes: readonly ExtensionRollup[]): { start: number; end: number } {
  const start = minutes[0] ? minuteOf(minutes[0]) : 0
  const last = minutes[minutes.length - 1] ? minuteOf(minutes[minutes.length - 1]!) : start
  return { start, end: Math.max(start, last) + MINUTE }
}

function clockAt(startedAt: string | null | undefined, offsetSeconds: number): string {
  const start = startedAt ? Date.parse(startedAt) : Number.NaN
  return Number.isFinite(start)
    ? new Date(start + offsetSeconds * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : formatMomentOffset(offsetSeconds)
}

/**
 * T-A's sky without a wallpaper: the viewer's own chat over the whole stream so
 * far, drawn as a ridge (the islands board's `ridge()`), with the top moment's
 * emote on its peak. The ridge is on the stream's clock and draws read minutes
 * only: each run of back-to-back minutes is its own shape, and a minute with no
 * record stays on the baseline. Clicking a stretch of the ridge opens its
 * spike, or its busiest read minute; the emote is the keyboard's way in. The
 * caller shows no ridge below RIDGE_MIN_MINUTES.
 */
export function ChatRidge({
  minutes,
  spikes,
  top,
  startedAt,
  backendUrl,
  onOpenSpike,
  onOpenMinute,
  light = false,
}: {
  minutes: readonly ExtensionRollup[]
  /** The stream's ranked spikes, to open from the stretch they fall in. */
  spikes: readonly LiveHeatPoint[]
  /** The top moment, whose emote sits on its peak. */
  top: LiveHeatPoint | null
  startedAt?: string | null
  backendUrl: string
  onOpenSpike: (point: LiveHeatPoint) => void
  onOpenMinute: (rollup: ExtensionRollup) => void
  /** Twitch's light theme: the canvas is not reached by the light CSS, so the line and dot take the light chat colour here (5.7:1 on white). */
  light?: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [width, setWidth] = useState(0)
  const [height, setHeight] = useState(RIDGE_HEIGHT)
  const chatTop = Math.max(30, Math.min(PEAK_TOP, height - (RIDGE_HEIGHT - PEAK_TOP)))
  const emoteTop = Math.min(chatTop + 10, height - 4)
  const n = minutes.length
  const max = useMemo(() => Math.max(1, ...minutes.map(rollup => rollup.chatCount)) * 1.04, [minutes])
  const span = useMemo(() => ridgeSpan(minutes), [minutes])
  const runs = useMemo(() => ridgeRuns(minutes), [minutes])
  /** A time on the stream's clock to an x on the ridge. */
  const x = (seconds: number) => PAD + ((seconds - span.start) / Math.max(1, span.end - span.start)) * (width - PAD * 2)
  const y = (value: number, topY: number) => height - 3 - (value / max) * (height - 3 - topY)

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const measure = () => { setWidth(canvas.clientWidth); setHeight(canvas.clientHeight || RIDGE_HEIGHT) }
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)
    measure()
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !width || n < 2) return
    const k = Math.min(globalThis.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * k)
    canvas.height = Math.round(height * k)
    const g = canvas.getContext('2d')
    if (!g) return
    g.setTransform(k, 0, 0, k, 0, 0)
    g.clearRect(0, 0, width, height)
    // One shape per run: up from the baseline at the run's first minute, through
    // each minute's middle, and back down at the end of its last minute.
    const top = (run: ExtensionRollup[], value: (rollup: ExtensionRollup) => number, topY: number) => {
      const xy = run.map(rollup => [x(minuteOf(rollup) + MINUTE / 2), y(value(rollup), topY)] as const)
      g.lineTo(xy[0]![0], xy[0]![1])
      xy.forEach(([px, py], j) => {
        if (!j) return
        const [qx, qy] = xy[j - 1]!
        g.quadraticCurveTo(qx, qy, (qx + px) / 2, (qy + py) / 2)
      })
      const [lx, ly] = xy[xy.length - 1]!
      g.lineTo(lx, ly)
    }
    const layer = (value: (rollup: ExtensionRollup) => number, topY: number, a0: number, a1: number, stroke: boolean) => {
      const fill = g.createLinearGradient(0, topY, 0, height)
      fill.addColorStop(0, `rgba(139, 92, 246, ${a0})`)
      fill.addColorStop(1, `rgba(139, 92, 246, ${a1})`)
      for (const run of runs) {
        const from = x(minuteOf(run[0]!))
        const to = x(minuteOf(run[run.length - 1]!) + MINUTE)
        g.beginPath()
        g.moveTo(from, height)
        top(run, value, topY)
        g.lineTo(to, height)
        g.closePath()
        g.fillStyle = fill
        g.fill()
        if (stroke) {
          g.beginPath()
          g.moveTo(from, height - 3)
          top(run, value, topY)
          g.lineTo(to, height - 3)
          g.strokeStyle = light ? CHART_LIGHT_CHAT : 'rgba(196, 181, 253, 0.75)'
          g.lineWidth = 1.4
          g.stroke()
        }
      }
    }
    layer(minuteEmoteTotal, emoteTop, 0.2, 0, false)
    layer(rollup => rollup.chatCount, chatTop, 0.42, 0.02, true)
    g.fillStyle = light ? CHART_LIGHT_CHAT : CHART_SIGNAL.chat
    g.beginPath()
    g.arc(Math.min(x(minuteOf(minutes[n - 1]!) + MINUTE / 2), width - 4), y(minutes[n - 1]!.chatCount, chatTop), 2.6, 0, Math.PI * 2)
    g.fill()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minutes, runs, span, width, height, max, light])

  /** A click opens its stretch's spike, or the busiest read minute in it; a stretch with no read minute opens nothing. */
  function open(clientX: number) {
    const canvas = canvasRef.current
    if (!canvas || n === 0) return
    const box = canvas.getBoundingClientRect()
    const inner = Math.max(1, box.width - PAD * 2)
    const buckets = Math.max(1, Math.floor(inner / 4))
    const size = (span.end - span.start) / buckets
    const at = span.start + Math.min(1, Math.max(0, (clientX - box.left - PAD) / inner)) * (span.end - span.start)
    const from = span.start + Math.min(buckets - 1, Math.floor((at - span.start) / size)) * size
    const to = from + size
    const spike = spikes
      .filter(point => point.offsetSeconds >= from && point.offsetSeconds < to)
      .sort((a, b) => b.score - a.score)[0]
    if (spike) { onOpenSpike(spike); return }
    const stretch = minutes.filter(rollup => minuteOf(rollup) + MINUTE > from && minuteOf(rollup) < to)
    if (stretch.length > 0) onOpenMinute(stretch.reduce((a, b) => (b.chatCount > a.chatCount ? b : a)))
  }

  const topMinute = top ? ridgeTopMinute(minutes, top.offsetSeconds) : undefined
  const topEmote = top?.topEmotes[0]
  const topClock = top ? clockAt(startedAt, reactionAnalyticalOffset(top)) : ''

  return (
    <div className="pulse-ridge-box">
      <canvas
        ref={canvasRef}
        className="pulse-ridge"
        aria-hidden="true"
        onClick={event => open(event.clientX)}
      />
      <span className="pulse-ridge-k">Chat since {clockAt(startedAt, minutes[0] ? minuteOf(minutes[0]) : 0)}</span>
      {top && topMinute && width ? (
        <button
          type="button"
          className="pulse-ridge-f"
          style={{
            left: Math.min(Math.max(4, x(minuteOf(topMinute) + MINUTE / 2) - 13), width - 64),
            top: y(topMinute.chatCount, chatTop),
          }}
          aria-label={`Top moment${topEmote ? `, ${topEmote.name}` : ''}, at ${topClock}. Opens it on the chart.`}
          title={`Top moment · ${topClock}`}
          onClick={() => onOpenSpike(top)}
        >
          {topEmote ? (
            <PulseEmoteImg emote={topEmote} backendUrl={backendUrl} width={20} height={20} showHoverPreview={false} previewFocusable={false} />
          ) : null}
          <span>Top</span>
        </button>
      ) : null}
    </div>
  )
}
