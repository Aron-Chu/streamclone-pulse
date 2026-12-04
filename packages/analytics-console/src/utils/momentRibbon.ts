/**
 * The Moments rail's stream ribbon (session rail round 3, Aron 2026-11-27, board session-rail-round3 A + B 1):
 * chat a minute across the stream in six-minute cells, each shaded by its busiest measured minute, with a gap at
 * every game change. It spans what the chart's full view spans: from the stream's start to its last minute row.
 *
 * Every number is one the page already has: the chart's minute rollups (`chatCount`; a `missing` minute is never
 * read as zero) and the session's game segments. The four shades follow this stream's own range (cuts at the 60th,
 * 85th and 95th percentile of its cells), as the chart's height follows its own peak. No scoring here (F8).
 */
import { rollupHasMinuteData } from '@streampulse/pulse-charts'
import type { AnalyticsMinuteRollup } from '../apiTypes.ts'
import type { MomentRowGameSegment } from './momentRowDisplay.ts'

export const RIBBON_CELL_MINUTES = 6
/** Shade cuts, as fractions of the stream's cells sorted by their busiest minute. */
export const RIBBON_SHADE_CUTS = [0.6, 0.85, 0.95] as const

export type RibbonShade = 0 | 1 | 2 | 3

export interface RibbonCell {
  fromMinute: number
  toMinute: number
  /** The cell's busiest measured minute (chat that minute); null when no minute in it was measured. */
  busiest: number | null
  shade: RibbonShade | null
}

export interface RibbonSegment {
  fromMinute: number
  toMinute: number
  /** The game's name; '' when the session has no games. */
  name: string
  cells: RibbonCell[]
}

export interface MomentRibbonModel {
  /** The span the chart plots, in whole minutes from the stream's start (the ribbon's width). */
  minutes: number
  segments: RibbonSegment[]
}

/** Chat a minute by stream minute (0 = the stream's first minute), measured minutes only. */
export function ribbonChatByMinute(
  rollups: AnalyticsMinuteRollup[] | null | undefined,
  streamStartedAt: string | null | undefined,
): Map<number, number> {
  const out = new Map<number, number>()
  const start = streamStartedAt ? Date.parse(streamStartedAt) : Number.NaN
  if (!Number.isFinite(start)) return out
  for (const rollup of rollups ?? []) {
    if (rollup.missing) continue
    const chat = rollup.chatCount
    if (typeof chat !== 'number' || !Number.isFinite(chat) || chat < 0) continue
    const at = Date.parse(rollup.minuteTs)
    if (!Number.isFinite(at)) continue
    const minute = Math.floor((at - start) / 60_000)
    if (minute < 0) continue
    out.set(minute, Math.max(out.get(minute) ?? 0, chat))
  }
  return out
}

/** Where each game starts, in stream minutes; consecutive segments of one game merge. */
function gameStarts(
  games: MomentRowGameSegment[] | null | undefined,
  minutes: number,
): Array<{ fromMinute: number; name: string }> {
  const sorted = (games ?? [])
    .filter((game) => Number.isFinite(game.offsetSeconds))
    .slice()
    .sort((a, b) => a.offsetSeconds - b.offsetSeconds)
  const out: Array<{ fromMinute: number; name: string }> = []
  for (const game of sorted) {
    const name = (game.gameName ?? '').trim()
    // a game that starts after the last minute is not in this stream's ribbon
    if (out.length > 0 && game.offsetSeconds >= minutes * 60) break
    const fromMinute = out.length === 0 ? 0 : Math.max(0, Math.floor(game.offsetSeconds / 60))
    const prev = out[out.length - 1]
    if (prev && prev.name === name) continue
    if (prev && fromMinute <= prev.fromMinute) {
      // two games in one minute: the later one names it
      prev.name = name
      continue
    }
    out.push({ fromMinute, name })
  }
  return out.length ? out : [{ fromMinute: 0, name: '' }]
}

function shadeOf(value: number, cuts: readonly [number, number, number] | null, flat: RibbonShade): RibbonShade {
  if (!cuts) return flat
  if (value >= cuts[2]) return 3
  if (value >= cuts[1]) return 2
  if (value >= cuts[0]) return 1
  return 0
}

/**
 * The last minute the chart plots: its newest minute with data (AnalyticsChart's plotEndMinutes, which drops trailing
 * missing or empty rows through rollupsThroughMinute). The ribbon ends there too, never at the stream's recorded end,
 * which can come hours after the last minute (a session closed late) and would leave the ribbon's right side empty.
 */
function lastRollupMinute(rollups: AnalyticsMinuteRollup[] | null | undefined, start: number): number {
  let last = -1
  for (const rollup of rollups ?? []) {
    if (!rollupHasMinuteData(rollup)) continue
    const at = Date.parse(rollup.minuteTs)
    if (Number.isFinite(at)) last = Math.max(last, Math.floor((at - start) / 60_000))
  }
  return last
}

export function buildMomentRibbon(args: {
  rollups: AnalyticsMinuteRollup[] | null | undefined
  streamStartedAt: string | null | undefined
  games?: MomentRowGameSegment[] | null
}): MomentRibbonModel | null {
  const chat = ribbonChatByMinute(args.rollups, args.streamStartedAt)
  if (chat.size === 0) return null
  const last = Math.max(...chat.keys(), lastRollupMinute(args.rollups, Date.parse(args.streamStartedAt!)))
  const minutes = last + 1
  const starts = gameStarts(args.games, minutes)

  const segments: RibbonSegment[] = starts.map((start, index) => {
    const toMinute = starts[index + 1]?.fromMinute ?? minutes
    const cells: RibbonCell[] = []
    for (let t = start.fromMinute; t < toMinute; t += RIBBON_CELL_MINUTES) {
      const end = Math.min(toMinute, t + RIBBON_CELL_MINUTES)
      let busiest: number | null = null
      for (let m = t; m < end; m += 1) {
        const value = chat.get(m)
        if (value != null) busiest = Math.max(busiest ?? 0, value)
      }
      cells.push({ fromMinute: t, toMinute: end, busiest, shade: null })
    }
    return { fromMinute: start.fromMinute, toMinute, name: start.name, cells }
  })

  const sorted = segments
    .flatMap((segment) => segment.cells.map((cell) => cell.busiest))
    .filter((value): value is number => value != null)
    .sort((a, b) => a - b)
  const q = (p: number) => sorted[Math.floor(p * (sorted.length - 1))]!
  const flatRange = sorted[0] === sorted[sorted.length - 1]
  const cuts = flatRange ? null : ([q(RIBBON_SHADE_CUTS[0]), q(RIBBON_SHADE_CUTS[1]), q(RIBBON_SHADE_CUTS[2])] as const)
  const flat: RibbonShade = (sorted[sorted.length - 1] ?? 0) > 0 ? 1 : 0
  for (const segment of segments) {
    for (const cell of segment.cells) {
      cell.shade = cell.busiest == null ? null : shadeOf(cell.busiest, cuts, flat)
    }
  }
  return { minutes, segments }
}

/** A moment's place on the ribbon, 0 to 1: the middle of its minute. */
export function ribbonPosition(offsetSeconds: number, minutes: number): number {
  if (!Number.isFinite(offsetSeconds) || minutes <= 0) return 0
  return Math.max(0, Math.min(1, (Math.floor(offsetSeconds / 60) + 0.5) / minutes))
}
