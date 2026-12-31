import type { HubActivityPoint, HubKickActivity } from '../../../lib/publicHub'

/**
 * Kick's counts on the graph's own bars, so both sites share one time axis. A bar the server sent nothing for was not
 * counted: it stays unmeasured, never zero. Null when Kick is on other bars, or has no counted bar in the range.
 */
export function hubKickOnGrid(points: readonly HubActivityPoint[], kick: HubKickActivity, bucketMinutes: number): HubActivityPoint[] | null {
  if (kick.bucketMinutes !== bucketMinutes) return null
  const byTime = new Map(kick.points.map((p) => [p.t, p]))
  let counted = 0
  const own = points.map((p): HubActivityPoint => {
    const k = byTime.get(p.t)
    if (!k) return { t: p.t, chat: 0, emotes: 0, seventv: 0, viewers: 0, hasChatRollup: false, gapKind: 'unmeasured', bucketComplete: p.bucketComplete }
    counted += 1
    return { t: p.t, chat: k.chat, emotes: k.emotes, seventv: k.emotes, viewers: 0, hasChatRollup: true, bucketComplete: p.bucketComplete }
  })
  return counted ? own : null
}
