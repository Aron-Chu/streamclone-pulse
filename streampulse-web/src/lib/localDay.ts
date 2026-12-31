import { useSyncExternalStore } from 'react'

/**
 * The one date rule for a stream: the reader's own day it started on, as the stream page and its lists show it.
 * A page built ahead of time can't know that day, so it holds the UTC one until the app starts.
 */
export function localDay(iso: string, year = true, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone }).format(new Date(iso))
}

/** Rewrites the start days in a recap built by scripts/recap-pilot.mjs (streamDay). Other dates in it stay as written. */
export function showLocalDays(root: ParentNode): void {
  for (const time of root.querySelectorAll<HTMLTimeElement>('time[data-local-day]')) {
    if (!Number.isNaN(Date.parse(time.dateTime))) time.textContent = localDay(time.dateTime, time.dataset.localDay === 'year')
  }
}

const never = () => () => {}
/** `localDay` for a page that is also rendered at build time: UTC in the built file, the reader's day in the browser. */
export function useLocalDay(): (iso: string) => string {
  const timeZone = useSyncExternalStore<string | undefined>(never, () => undefined, () => 'UTC')
  return (iso) => localDay(iso, true, timeZone)
}
