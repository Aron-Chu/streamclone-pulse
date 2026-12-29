import { useEffect, useReducer } from 'react'
import { formatAgo } from '@streampulse/pulse-core'

const listeners = new Set<() => void>()
let timer: number | null = null

function tick() {
  for (const listener of listeners) listener()
}

function stopTimer() {
  if (timer != null) window.clearInterval(timer)
  timer = null
}

function startTimer() {
  if (timer == null && listeners.size > 0 && !document.hidden) {
    timer = window.setInterval(tick, 10_000)
  }
}

function onVisibilityChange() {
  if (document.hidden) {
    stopTimer()
  } else {
    tick()
    startTimer()
  }
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) document.addEventListener('visibilitychange', onVisibilityChange)
  listeners.add(listener)
  startTimer()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopTimer()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }
}

/** Midnight before last: formatAgo calls anything before today "Yesterday", so older rows show only their date. */
const startOfYesterday = (now: number) => {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  day.setDate(day.getDate() - 1)
  return day.getTime()
}

/** pulse-core's 'ago', floored to the minute like the Hub's (Z08, 11-13): 'just now', '13 min ago', the clock, 'Yesterday' and the clock. */
function relativeAge(at: string | undefined): string | null {
  if (!at) return null
  const timestamp = Date.parse(at)
  if (!Number.isFinite(timestamp)) return null
  const now = Date.now()
  if (timestamp > now) return 'Time ahead of this device'
  return timestamp < startOfYesterday(now) ? null : formatAgo(timestamp, now)
}

/**
 * How long ago, and only that, for the Live now cards: 'just now', '12 min ago', '18 h ago'. A stream can be live since
 * yesterday, so a clock time alone can't place its moment. Floored like the Hub's. Null for a time ahead of this device.
 */
export function momentAge(at: number | undefined, now: number): string | null {
  if (at == null || !Number.isFinite(at) || at - now >= 60_000) return null
  const minutes = Math.max(0, Math.floor((now - at) / 60_000))
  if (minutes < 1) return 'just now'
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`
}

/** One visible-tab timer; only rows whose displayed label changed rerender. */
function useAgeText<T extends string | number>(at: T | undefined, read: (at: T | undefined) => string | null): string | null {
  const [, refresh] = useReducer((value: number) => value + 1, 0)
  useEffect(() => {
    if (at == null) return
    let previous = read(at)
    return subscribe(() => {
      const next = read(at)
      if (next !== previous) {
        previous = next
        refresh()
      }
    })
  }, [at, read])
  return read(at)
}

export const useMomentRelativeAge = (at: string | undefined): string | null => useAgeText(at, relativeAge)

const ageNow = (at: number | undefined) => momentAge(at, Date.now())
export const useMomentAge = (at: number | undefined): string | null => useAgeText(at, ageNow)
