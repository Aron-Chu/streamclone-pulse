import type { AnalyticsMinuteRollup } from '../apiTypes.ts'

/** Plain seconds, "10440" or "3.25". Anything else (a sign, text, hex, an exponent, past safe integers) is no offset. */
function parseSeconds(raw: string | null): number | null {
  if (!raw || !/^\d+(\.\d+)?$/.test(raw)) return null
  const seconds = Number(raw)
  return seconds <= Number.MAX_SAFE_INTEGER ? seconds : null
}

export function parseMomentHash(hash: string): number | null {
  return parseSeconds(new URLSearchParams(hash.replace(/^#/, '')).get('t'))
}

/** Reads `#t=` (portal) or `?offset=` / `?t=` (extension / legacy) deep links. */
export function parseDeepLinkOffset(hash: string, search: string): number | null {
  const fromHash = parseMomentHash(hash)
  if (fromHash != null) return fromHash
  const query = search.startsWith('?') ? search.slice(1) : search
  if (!query) return null
  const params = new URLSearchParams(query)
  return parseSeconds(params.get('offset') ?? params.get('t'))
}

/** Whether the address names an offset at all, readable or not. */
export function namesOffset(hash: string, search: string): boolean {
  return /(^|[#&])t=/.test(hash) || /[?&](offset|t)=/.test(search)
}

/** How long one row lasts: the smallest space between rows. A long stream's rows can each hold up to 10 minutes. */
function rowSeconds(offsets: readonly number[]): number {
  let step = Number.POSITIVE_INFINITY
  for (let i = 1; i < offsets.length; i += 1) {
    const space = offsets[i]! - offsets[i - 1]!
    if (space > 0 && space < step) step = space
  }
  return Number.isFinite(step) ? Math.min(600, Math.max(60, step)) : 60
}

/**
 * Whether a shared offset falls inside the stream. `endedAt` is a confirmed end, so pass null for a live stream or
 * one whose end is only estimated: then the end of the last row stands in. A confirmed end is exact, except that a
 * measured minute's own start always counts (goodbye chat can be measured just past the end, and its link must open).
 */
export function offsetInStream(
  rollups: AnalyticsMinuteRollup[],
  stream: { startedAt?: string; endedAt?: string | null } | undefined,
  offsetSeconds: number,
): boolean {
  if (!rollups.length) return false
  const offsets = rollups.map(row => rollupOffsetSeconds(row, stream?.startedAt))
  const length = (Date.parse(stream?.endedAt ?? '') - Date.parse(stream?.startedAt ?? '')) / 1000
  if (length > 0) return offsetSeconds < length || rollups.some((row, i) => !row.missing && offsets[i] === offsetSeconds)
  return offsetSeconds < offsets[offsets.length - 1]! + rowSeconds(offsets)
}

export function rollupOffsetSeconds(rollup: AnalyticsMinuteRollup, startedAt?: string): number {
  if (!startedAt) return 0
  const startedMs = Date.parse(startedAt)
  const minuteMs = Date.parse(rollup.minuteTs)
  if (!Number.isFinite(startedMs) || !Number.isFinite(minuteMs)) return 0
  return Math.max(0, Math.round((minuteMs - startedMs) / 1000))
}

/**
 * The row that holds an offset. Where nothing was measured it is an empty row marked `missing`, never a neighbour:
 * a link to 0:15:00 must not show 0:14:00's numbers under that time. Null only without rows.
 */
export function rollupAtOffset(
  rollups: AnalyticsMinuteRollup[],
  startedAt: string | undefined,
  offsetSeconds: number,
): AnalyticsMinuteRollup | null {
  if (!rollups.length) return null
  const startedMs = Date.parse(startedAt ?? '')
  if (!Number.isFinite(startedMs)) return findNearestRollupByOffset(rollups, startedAt, offsetSeconds)
  const offsets = rollups.map(row => rollupOffsetSeconds(row, startedAt))
  const step = rowSeconds(offsets)
  let held = -1
  for (let i = 0; i < offsets.length; i += 1) {
    if (offsets[i]! <= offsetSeconds && offsetSeconds < offsets[i]! + step && (held < 0 || offsets[i]! >= offsets[held]!)) held = i
  }
  if (held >= 0 && !rollups[held]!.missing) return rollups[held]!
  // the rows' own minutes: the first can start at 0:54
  const phase = offsets[0]! % 60
  const minute = held >= 0 ? offsets[held]! : Math.max(0, Math.floor((offsetSeconds - phase) / 60) * 60 + phase)
  return { minuteTs: new Date(startedMs + minute * 1000).toISOString(), missing: true }
}

/** What is known around a minute with no data: where tracking stopped and started again, as "0:03:00". */
export function untrackedSpanAround(
  rollups: AnalyticsMinuteRollup[],
  startedAt: string | undefined,
  offsetSeconds: number,
): { fromSec: number | null; toSec: number | null; certain: boolean } {
  const offsets = rollups.map(row => rollupOffsetSeconds(row, startedAt))
  const step = rowSeconds(offsets)
  let before: number | null = null
  let after: number | null = null
  let certain = false
  rollups.forEach((row, i) => {
    const at = offsets[i]!
    if (row.missing) certain ||= at <= offsetSeconds && offsetSeconds < at + step
    else if (at <= offsetSeconds) before = Math.max(before ?? 0, at + step)
    else after = Math.min(after ?? Number.POSITIVE_INFINITY, at)
  })
  // One minute the server didn't mark can just be a quiet one, so it isn't called untracked.
  if ((after ?? offsetSeconds + 1) - (before ?? 0) > step) certain = true
  return { fromSec: before, toSec: after, certain }
}

export function findNearestRollupByOffset(
  rollups: AnalyticsMinuteRollup[],
  startedAt: string | undefined,
  offsetSeconds: number,
): AnalyticsMinuteRollup | null {
  let best: AnalyticsMinuteRollup | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const rollup of rollups) {
    if (rollup.missing) continue
    const distance = Math.abs(rollupOffsetSeconds(rollup, startedAt) - offsetSeconds)
    if (distance < bestDistance) {
      best = rollup
      bestDistance = distance
    }
  }
  return best
}
