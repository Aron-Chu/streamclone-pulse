/**
 * The part of the stream the session chart shows while it is zoomed in, for the Moments rail's ribbon bracket
 * (session rail round 3, Aron 2026-11-27). AnalyticsChart publishes it from its viewport store; null when the chart
 * shows the whole stream or is gone. A module store, as the pin hover is (sessionStripMoments.ts), so a zoom
 * re-renders the ribbon and nothing else.
 */
import { useSyncExternalStore } from 'react'

export interface SessionChartView {
  /** The stream the chart shows (detail.stream.streamId). */
  streamId: string
  /** The view's first second on the stream's analytical clock. */
  fromSeconds: number
  /** The end of the view's last minute on the same clock. */
  toSeconds: number
}

let view: SessionChartView | null = null
const listeners = new Set<() => void>()

export function setSessionChartView(next: SessionChartView | null): void {
  if (
    view === next
    || (view && next
      && view.streamId === next.streamId
      && view.fromSeconds === next.fromSeconds
      && view.toSeconds === next.toSeconds)
  ) return
  view = next
  listeners.forEach((listener) => listener())
}

export function getSessionChartView(): SessionChartView | null {
  return view
}

export function subscribeSessionChartView(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The chart's zoomed view of this stream; null when it shows the whole stream or another one. */
export function useSessionChartView(streamId: string | null | undefined): SessionChartView | null {
  const current = useSyncExternalStore(subscribeSessionChartView, getSessionChartView, getSessionChartView)
  return current && streamId && current.streamId === streamId ? current : null
}
