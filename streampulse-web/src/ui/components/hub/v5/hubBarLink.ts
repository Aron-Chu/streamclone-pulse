/** Links to one bar of the activity graph: `?window=24h&bar=<start, unix seconds>`. */
import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getHubBucketSelectionSnapshot, selectHubBucket, subscribeHubChartBridge, wireBarFor } from '../../../../lib/hubBucketSelection'
import { hubWindowMinutes, isHubUrlWindow, type HubUrlWindow } from '../../../../lib/hubWindows'

const PARAM = 'bar'
/** How long a linked bar is waited for. The day can take most of a minute to come back; by then the reader is elsewhere. */
const WAIT_MS = 10_000
const READING = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
/** Shortest first; a link copied on the 30-minute graph opens on the day, which still holds the bar an hour later. */
const HOLDS: readonly HubUrlWindow[] = ['24h', '7d', '1m']

export function hubBarLink(href: string, t: number): string {
  const url = new URL(href)
  url.hash = ''
  const window = url.searchParams.get('window') ?? url.searchParams.get('activityWindow')
  url.searchParams.delete('activityWindow')
  url.searchParams.set('window', isHubUrlWindow(window) && window !== '30m' ? window : '24h')
  url.searchParams.set(PARAM, String(Math.round(t / 1000)))
  return url.href
}

/** The bar a link names, or null for a link without one (or with a time that cannot be on the graph). */
export function linkedBarMs(search: URLSearchParams, now: number): number | null {
  const raw = search.get(PARAM)
  const ms = raw && /^\d{9,11}$/.test(raw) ? Number(raw) * 1000 : NaN
  return Number.isFinite(ms) && ms <= now ? ms : null
}

/** The shortest window that still holds `ms`, no shorter than the one asked for; null when no window does. */
export function windowHolding(ms: number, asked: HubUrlWindow, now: number): HubUrlWindow | null {
  const age = (now - ms) / 60_000
  if (age < hubWindowMinutes(asked)) return asked
  return HOLDS.find((key) => age < hubWindowMinutes(key)) ?? null
}

/** Opens the bar the page's own link names, once the graph holds it. A pick made first wins, and so does a reader
 *  who has begun to scroll, tap or type: a bar that lands after that would pull the page from under them. */
export function useLinkedBar(asked: HubUrlWindow, points: readonly { t: number }[]): void {
  const [search, setSearch] = useSearchParams()
  const wanted = useRef<number | null | undefined>(undefined)
  if (wanted.current === undefined) wanted.current = linkedBarMs(search, Date.now())
  const named = search.has(PARAM)

  // The link did its job (or never could): the address goes back to plain, on a window that holds the bar.
  useEffect(() => {
    if (!named) return
    const ms = wanted.current
    const holds = ms == null ? null : windowHolding(ms, asked, Date.now())
    if (!holds) wanted.current = null
    setSearch((prev) => {
      const next = new URLSearchParams(prev)
      next.delete(PARAM)
      if (holds) next.set('window', holds)
      return next
    }, { replace: true })
  }, [named, asked, setSearch])

  useEffect(() => {
    if (wanted.current == null) return
    const stop = () => {
      window.clearTimeout(timer)
      for (const type of READING) window.removeEventListener(type, leave, true)
    }
    const leave = () => { wanted.current = null; stop() }
    const timer = window.setTimeout(leave, WAIT_MS)
    for (const type of READING) window.addEventListener(type, leave, { capture: true, passive: true })
    return stop
  }, [])

  useEffect(() => {
    const open = () => {
      const ms = wanted.current
      if (ms == null) return
      if (getHubBucketSelectionSnapshot().selection) { wanted.current = null; return }
      if (!points.some((point) => point.t <= ms) || !(points[points.length - 1]!.t >= ms)) return
      const bar = wireBarFor(ms, false)
      if (!bar) return
      wanted.current = null
      selectHubBucket({ ...bar, source: 'latest' })
      document.getElementById('activity')?.scrollIntoView({ block: 'start' })
    }
    // the graph draws after its points land: its bridge says when
    const frame = requestAnimationFrame(open)
    const off = subscribeHubChartBridge(() => requestAnimationFrame(open))
    return () => { cancelAnimationFrame(frame); off() }
  }, [points])
}
