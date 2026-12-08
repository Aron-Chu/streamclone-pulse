/**
 * Which buckets the locks' warm-up reads (L1, hub rail board 2026-11-02): the
 * 3 busiest closed bars by chat, one server bucket each, no repeats. The newest
 * bar is left out: it is still filling. The emote lock no longer reads an
 * interval's streams (1C, emote lock board 7 Dec: its chats sit behind Open in
 * Moments), so its spike bars are no longer warmed.
 */
import { HUB_WARM_MAX } from '../../../../lib/hubLockWarmup'
import type { HubActivityPoint } from '../../../../lib/publicHub'

export const WARM_BUSIEST = 3

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const measured = (p: HubActivityPoint) => p.hasChatRollup !== false && !p.gapKind && finite(p.chat)

export function lockWarmTargets(points: readonly HubActivityPoint[], bucketMinutes: number): number[] {
  if (!(bucketMinutes > 0)) return []
  const slot = bucketMinutes * 60_000
  const ordered = points.filter((p) => p && finite(p.t)).slice().sort((a, b) => a.t - b.t)
  const closed = ordered.slice(0, -1)
  const out: number[] = []
  const add = (t: number) => {
    const b = Math.floor(t / slot) * slot
    if (out.length < HUB_WARM_MAX && !out.includes(b)) out.push(b)
  }
  for (const p of closed.filter((q) => measured(q) && q.bucketComplete !== false).sort((a, b) => b.chat! - a.chat!).slice(0, WARM_BUSIEST)) add(p.t)
  return out
}

/** The bar [t, endT) holds a measured bucket, so its lock would read (a gap bar reads nothing). */
export function lockWarmBar(points: readonly HubActivityPoint[], t: number, endT: number): boolean {
  return points.some((p) => p && finite(p.t) && p.t >= t && p.t < endT && measured(p))
}
