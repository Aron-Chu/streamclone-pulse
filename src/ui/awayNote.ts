import { useEffect, useRef, useState } from 'react'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { heatPointMatchesOffset, sortLiveHeatPoints } from './mostReacted.ts'

/** A tab hidden for less than this was a glance away, not an absence. */
export const AWAY_MIN_MS = 5 * 60_000
/** The first poll after coming back must land within this, or the note is skipped. */
const FRESH_WITHIN_MS = 90_000

export interface AwayNote {
  awayMinutes: number
  count: number
  /** The biggest of them, ranked as the panel's Top moments list ranks. */
  top: LiveHeatPoint
  /** All of them in that order, the biggest first: the card's list (★E1). */
  moments: LiveHeatPoint[]
}

/**
 * The finished moments after `fromOffset` up to `toOffset`, with the biggest;
 * null when none. A moment within the panel's 90 s match of one in `seen` was
 * already there before the tab was hidden, its minute moved since, as the
 * new-moments count treats it.
 */
export function momentsWhileAway(
  points: readonly LiveHeatPoint[],
  fromOffset: number,
  toOffset: number,
  seen: readonly number[] = [],
): Omit<AwayNote, 'awayMinutes'> | null {
  const inside = points.filter(point => (
    !point.collecting
    && point.offsetSeconds > fromOffset
    && point.offsetSeconds <= toOffset
    && !seen.some(offset => heatPointMatchesOffset(point, offset))
  ))
  if (inside.length === 0) return null
  const moments = sortLiveHeatPoints(inside, 'reaction')
  return { count: moments.length, top: moments[0], moments }
}

/** "18 min", "1 h", "1 h 5 min". */
export function awayDurationText(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${minutes} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

interface Absence {
  key: string
  hiddenAtMs: number
  /** Stream position of the last payload before the tab was hidden. */
  fromOffset: number
  /** The moments that payload already listed. */
  seen: number[]
  visibleAtMs: number | null
}

/**
 * The moments a live stream had while its tab was hidden for 5 minutes or
 * more, or null. It reads only what the live poll fetches when the tab comes
 * back: that payload lists the stream's top peaks, so the ones after where the
 * tab was hidden are the ones missed. No poll within 90 s, no note.
 */
export function useAwayNote(args: {
  /** Live, charted in full, Top moments on, and the Chat tab showing. */
  active: boolean
  /** Channel and broadcast: a new one drops what the last one found. */
  streamKey: string
  points?: readonly LiveHeatPoint[] | null
  currentOffsetSeconds?: number
}): { note: AwayNote | null; dismiss: () => void } {
  const { active, streamKey, points, currentOffsetSeconds } = args
  const [note, setNote] = useState<{ key: string; value: AwayNote } | null>(null)
  const latest = useRef({ active, streamKey, points, currentOffsetSeconds })
  latest.current = { active, streamKey, points, currentOffsetSeconds }
  const absence = useRef<Absence | null>(null)

  useEffect(() => {
    const onVisibility = (): void => {
      const now = Date.now()
      if (document.visibilityState === 'hidden') {
        const { active: on, streamKey: key, points: shown, currentOffsetSeconds: offset } = latest.current
        absence.current = on && offset != null
          ? { key, hiddenAtMs: now, fromOffset: offset, seen: (shown ?? []).map(point => point.offsetSeconds), visibleAtMs: null }
          : null
        setNote(null)
      } else if (absence.current && absence.current.visibleAtMs == null) {
        if (now - absence.current.hiddenAtMs >= AWAY_MIN_MS) absence.current.visibleAtMs = now
        else absence.current = null
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  useEffect(() => {
    const away = absence.current
    if (!active) {
      // Pulse opened, or the stream stopped being one Pulse charts live: nothing to catch up on here.
      absence.current = null
      setNote(null)
      return
    }
    if (!away?.visibleAtMs || currentOffsetSeconds == null) return
    if (away.key !== streamKey || Date.now() - away.visibleAtMs > FRESH_WITHIN_MS) {
      absence.current = null
      return
    }
    const awaySeconds = (away.visibleAtMs - away.hiddenAtMs) / 1000
    // Still the payload from before the tab was hidden: wait for the poll's.
    if (currentOffsetSeconds < away.fromOffset + awaySeconds / 2) return
    absence.current = null
    const found = momentsWhileAway(points ?? [], away.fromOffset, currentOffsetSeconds, away.seen)
    setNote(found ? { key: streamKey, value: { awayMinutes: Math.round(awaySeconds / 60), ...found } } : null)
  }, [active, streamKey, points, currentOffsetSeconds])

  return {
    note: active && note?.key === streamKey ? note.value : null,
    dismiss: () => setNote(null),
  }
}
