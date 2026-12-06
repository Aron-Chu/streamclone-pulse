import { useEffect, useRef, useState } from 'react'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { LivePollController } from '../content/livePoll.ts'
import { getNewMomentsMark, setNewMomentsMark } from '../shared/storage.ts'
import { heatPointMatchesOffset } from './mostReacted.ts'

/** The moments Pulse saw on a live channel since it was last open. */
export interface NewMomentsTally {
  /** Stream position the count starts after. */
  since: number
  /**
   * One offset per moment already accounted for. A moment found again within
   * the panel's own 90 s match takes its new offset, so a peak whose minute
   * moves, or that is refined, stays one moment.
   */
  seen: number[]
  count: number
}

/** Counts each moment in `points` that is new to the tally and after `since`. */
export function tallyMoments(tally: NewMomentsTally, points: readonly LiveHeatPoint[]): number {
  for (const point of points) {
    const index = tally.seen.findIndex(offset => heatPointMatchesOffset(point, offset))
    if (index >= 0) {
      tally.seen[index] = point.offsetSeconds
    } else {
      tally.seen.push(point.offsetSeconds)
      if (point.offsetSeconds > tally.since) tally.count += 1
    }
  }
  return tally.count
}

/** A tally with nothing new yet: Pulse showed `points` at `currentOffsetSeconds`. */
export function openTally(points: readonly LiveHeatPoint[], currentOffsetSeconds?: number): NewMomentsTally {
  const tally: NewMomentsTally = { since: Infinity, seen: [], count: 0 }
  tallyMoments(tally, points)
  tally.since = Math.max(currentOffsetSeconds ?? -1, ...tally.seen)
  return tally
}

interface Tracker {
  key: string
  /** Null while unknown: Pulse missed a poll since it was last open. */
  tally: NewMomentsTally | null
  setAtMs: number
  unsaved: boolean
  loading: boolean
  /** Pulse is open and this open's mark is saved; cleared on close, so each open saves once. */
  opened: boolean
}

const NO_POINTS: readonly LiveHeatPoint[] = []

/**
 * How many moments are new since Pulse was last open on this live channel, or
 * null when there is no count to show. It reads only what the live poll already
 * fetched. A missed poll (hidden tab, auto-update off) hides the count until
 * Pulse opens again, and a new broadcast starts the count over.
 */
export function useNewMoments(args: {
  login: string
  streamId?: string | null
  points?: readonly LiveHeatPoint[] | null
  currentOffsetSeconds?: number
  /** A live channel Pulse charts in full, whose panel lists Top moments. */
  active: boolean
  open: boolean
  autoUpdate: boolean
  livePollStore?: Pick<LivePollController, 'getSnapshot' | 'subscribe'>
}): number | null {
  const { streamId, currentOffsetSeconds, open, autoUpdate, livePollStore } = args
  const points = args.points ?? NO_POINTS
  const active = args.active && Boolean(streamId) && Boolean(livePollStore)
  const channel = args.login.toLowerCase()
  const key = `${channel} ${streamId}`
  const trackerRef = useRef<Tracker | null>(null)
  const pointsRef = useRef(points)
  pointsRef.current = points
  const [count, setCount] = useState<number | null>(null)

  function save(tracker: Tracker): void {
    tracker.unsaved = false
    void setNewMomentsMark(channel, {
      streamId: streamId!,
      lastSeenOffsetSeconds: tracker.tally?.since ?? null,
      lastOpenedAtMs: tracker.setAtMs,
    }).catch(() => undefined)
  }

  function show(tracker: Tracker): void {
    setCount(tracker.tally ? tallyMoments(tracker.tally, pointsRef.current) : null)
  }

  /** Coverage lost: no count until Pulse opens again, kept across a reload. */
  function lose(tracker: Tracker | null): void {
    if (!tracker?.tally || tracker.key !== key) return
    tracker.tally = null
    setCount(null)
    if (!tracker.loading) save(tracker)
  }

  useEffect(() => {
    if (!active) return
    let tracker = trackerRef.current
    const fresh = (loading: boolean): Tracker => (trackerRef.current = {
      key, tally: openTally(points, currentOffsetSeconds), setAtMs: Date.now(), unsaved: !loading, loading, opened: open,
    })
    if (open || (tracker && tracker.key !== key && tracker.key.startsWith(`${channel} `))) {
      // Open, or a new broadcast on this channel: everything listed now is seen.
      // Saved once on opening and again on closing, not on every poll in between.
      const opening = open && !(tracker?.opened && tracker.key === key)
      tracker = fresh(false)
      if (opening) save(tracker)
    } else if (tracker?.key !== key) {
      // A page that loads with Pulse closed picks up where it was last left.
      const loading = tracker = fresh(true)
      setCount(null)
      void getNewMomentsMark(channel).catch(() => null).then(mark => {
        if (trackerRef.current !== loading) return
        loading.loading = false
        if (mark && mark.streamId === streamId && loading.tally) {
          loading.tally = mark.lastSeenOffsetSeconds === null ? null : { since: mark.lastSeenOffsetSeconds, seen: [], count: 0 }
          loading.setAtMs = mark.lastOpenedAtMs
        } else {
          save(loading)
        }
        show(loading)
      })
    }
    if (open) {
      setCount(null)
      return
    }
    tracker.opened = false
    if (!autoUpdate) lose(tracker)
    if (tracker.loading) return
    if (tracker.unsaved) save(tracker)
    show(tracker)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a poll's new points carry its offset
  }, [active, open, key, points, autoUpdate])

  useEffect(() => {
    if (!active || open) return
    // A poll skipped (tab hidden) or switched off after one ran.
    let polled = false
    const check = (): void => {
      const phase = livePollStore!.getSnapshot().phase
      if (phase !== 'idle' && phase !== 'paused') polled = true
      else if (polled) lose(trackerRef.current)
    }
    check()
    return livePollStore!.subscribe(check)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the tracker lose() reads
  }, [active, open, key, livePollStore])

  return active && !open && trackerRef.current?.key === key ? count : null
}
