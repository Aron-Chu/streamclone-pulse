/** Seconds into the stream, [fromSec, toSec). */
export interface UntrackedRange { fromSec: number; toSec: number }

interface MissingRange { fromOffsetSeconds: number; toOffsetSeconds: number }

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/**
 * The stretches the server says were not tracked, each ending where tracking starts again.
 *
 * A server range ends at the START of its last missing minute (240–540 for a stream measured again at 600), except a
 * short opening range, which already ends at the first measured second. So the end is moved on only to a minute that is
 * known to be measured: the server's own coverage start for the opening, else the next measured minute. With neither,
 * the range stays as it was sent. A range of one empty minute (its two ends equal) can be a quiet one and is left out.
 */
export function untrackedRanges(args: {
  coverageStartOffsetSeconds?: number | null
  missingRanges?: readonly MissingRange[] | null
  /** Start offsets of the measured minutes, in order. */
  measuredOffsets?: readonly number[]
}): UntrackedRange[] {
  const start = isNumber(args.coverageStartOffsetSeconds) && args.coverageStartOffsetSeconds > 0 ? args.coverageStartOffsetSeconds : null
  const out: UntrackedRange[] = start == null ? [] : [{ fromSec: 0, toSec: start }]
  for (const range of args.missingRanges ?? []) {
    const from = range?.fromOffsetSeconds
    const to = range?.toOffsetSeconds
    if (!isNumber(from) || !isNumber(to) || to <= from) continue
    if (from <= 0 && start != null) continue // the coverage start already says where the opening ends
    const next = args.measuredOffsets?.find(offset => offset >= to)
    out.push({ fromSec: Math.max(0, from), toSec: next != null && next - to <= 60 ? next : to })
  }
  return out
}

/** Seconds at the start of the stream that were not tracked, or null. */
export function untrackedLeadSeconds(args: Parameters<typeof untrackedRanges>[0]): number | null {
  return untrackedRanges(args).find(range => range.fromSec <= 0)?.toSec ?? null
}
