/**
 * Trending on the Emotes page: which of the emote map's emotes are rising or
 * cooling. It reads the map's own aggregates (hubV5EmoteMapModel): each
 * emote's last hour against its own pace over the window, counted the same
 * way, so a row never says more than its tile's change chip does.
 *
 * The rule (round 3, 10 Dec): rank by extra uses, the last hour's counted uses
 * minus what the emote's own pace predicts for an hour (its window uses spread
 * evenly over the window's intervals). So a big emote that picked up beats a
 * small one that doubled, and the figure on a row is in uses, with the percent
 * beside it. Counts are each interval's top 10 summed, so they are lower bounds.
 */
import { PACE_HEAT_MIN_USES, emoteChange, emoteSharePct, type EmoteChange, type HubEmoteAgg, type HubEmoteMapData } from './hubV5EmoteMapModel'
import { formatHubInt } from './hubV5Model'

/** Rows shown under Rising. */
export const TREND_RISING = 6
/**
 * The thin label over Rising's emotes new to the top 10, which follow the measured rises (board call 38), on the
 * Emotes page and the Hub strip's Rising tab: their figure is a whole count, not a rise, so they are a second group.
 */
export const TREND_NEW_LABEL = 'New in the top 10'
/** Rows shown under Cooling: as many as Rising, when the data has them. */
export const TREND_COOLING = TREND_RISING
/** Points in a row's spark. */
export const TREND_SPARK_POINTS = 24
/** Counted uses a row needs in the hour it is judged on (the map's heat floor). */
export const TREND_MIN_USES = PACE_HEAT_MIN_USES
/**
 * Intervals a row must have made a top 10 in: for Rising, of that hour (or all of them, when the hour has
 * fewer), since one channel's burst fills one or two intervals, so it cannot top the list on a single
 * spike; for Cooling, of the window.
 */
export const TREND_MIN_SPREAD = 3
/**
 * Places Cooling keeps for emotes in no top 10 this hour, when there are any (data audit, board call 39): the
 * day's #2 could leave every top 10 and still not be listed while six measured shortfalls filled the list.
 */
export const TREND_LEFT_KEEP = 2

const DAY_MS = 24 * 60 * 60_000

export interface EmoteTrendRow {
  a: HubEmoteAgg
  /** The same chip the map's Most used list shows for it. */
  change: EmoteChange
  /** Its share of all counted uses over the window, "4.1%". */
  share: string
  /** Its uses in 24 equal steps, oldest first: the row's spark. */
  spark: number[]
  /** The last hour's counted uses minus what its own pace predicts, rounded: the row's figure. */
  extra: number
  /**
   * In top 10s over the window, in none this hour. Its counted uses this hour are nothing, but an emote
   * under each interval's 10th place is not counted at all, so how far it fell is not known: the row says
   * it left the top 10 and gives no figure.
   */
  left: boolean
  /**
   * Whether the row gives its percent: it made a top 10 in most of the window's intervals (board call 40).
   * A niche emote's own pace counts only the intervals it made a top 10 in, so its usual is near zero and its
   * percent runs high ("+1,509%"); it gives the extra uses alone.
   */
  pct: boolean
}

export interface EmoteTrends {
  /** False while the window cannot tell the last hour apart (the map's paceOk): no rows then. */
  available: boolean
  rising: EmoteTrendRow[]
  cooling: EmoteTrendRow[]
}

const NONE: EmoteTrends = { available: false, rising: [], cooling: [] }

/**
 * An emote's own counts (while in a top 10) in 24 equal steps over the last 24 hours the answer holds, or
 * over the whole answer when it is shorter; an interval it made no top 10 in counts nothing. Oldest first.
 */
export function emoteSpark(a: Pick<HubEmoteAgg, 'series'>, data: Pick<HubEmoteMapData, 't0' | 't1'>, n = TREND_SPARK_POINTS): number[] {
  const out = Array.from({ length: n }, () => 0)
  const from = Math.max(data.t0, data.t1 - DAY_MS)
  const span = data.t1 - from
  if (!(span > 0)) return out
  for (const s of a.series) {
    if (s.t < from || s.t >= data.t1) continue
    out[Math.min(n - 1, Math.floor(((s.t - from) / span) * n))]! += s.c
  }
  return out
}

/** The chip's change without its arrow ("+38%", "−20%", "new"): the row's second line; its colour carries the direction. */
export const trendFigure = (change: Pick<EmoteChange, 'text'>) => change.text.replace(/^[↗↘→]\s*/, '')

/** A row's figure: its extra uses, signed ("+1,240", "−310"). */
export const trendUses = (extra: number) => `${extra < 0 ? '−' : '+'}${formatHubInt(Math.abs(extra))}`

/**
 * What a row shows on the right: its extra uses large ("+1,240"), and under it the unit with the map's chip
 * ("uses · +38%", "uses · new"). A row that left the top 10 shows the map's dash and says so.
 */
export function trendRowFigure(row: Pick<EmoteTrendRow, 'a' | 'change' | 'extra' | 'left' | 'pct'>): { uses: string; note: string } {
  if (row.left) return { uses: '–', note: 'left the top 10' }
  if (row.a.isNew || row.pct) return { uses: trendUses(row.extra), note: `uses · ${trendFigure(row.change)}` }
  return { uses: trendUses(row.extra), note: 'uses' }
}

/** What a row's figure says, in words, for screen readers. */
export function trendRowWords(row: Pick<EmoteTrendRow, 'a' | 'change' | 'extra' | 'left' | 'pct'>, windowLabel = '24 h'): string {
  if (row.left) return 'in top 10s earlier in the window and in none this hour, so how far it fell is not known'
  if (row.a.isNew) return `${formatHubInt(row.extra)} uses this hour and none before it`
  const n = formatHubInt(Math.abs(row.extra))
  const said = `${n} ${row.extra < 0 ? 'fewer' : 'more'} uses this hour than its own ${windowLabel} pace predicts`
  return row.pct ? `${said}, ${row.change.words}` : said
}

/** What its own pace predicts for an hour: its window uses spread evenly over the window's intervals, times the hour's. */
export function emotePaceUses(a: Pick<HubEmoteAgg, 'c24'>, data: Pick<HubEmoteMapData, 'intervals' | 'lastHourIntervals'>): number {
  return data.intervals > 0 ? (a.c24 * data.lastHourIntervals) / data.intervals : 0
}

/** The last hour's counted uses minus what its own pace predicts (the map's pace, in uses). */
export const emoteExtraUses = (a: Pick<HubEmoteAgg, 'c24' | 'c1h'>, data: Pick<HubEmoteMapData, 'intervals' | 'lastHourIntervals'>) => a.c1h - emotePaceUses(a, data)

/** A picture's stand-in: the name's first two letters or digits ("LUL" → "LU", ":)" → ":)"). */
export function emoteInitials(name: string): string {
  return name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) || name.slice(0, 2)
}

/** Whether the comparison's hour is the hour up to about now: its last closed interval is within two intervals and a minute of the clock (the map's own test). */
export function emoteTrendFresh(data: Pick<HubEmoteMapData, 't1' | 'bucketMinutes'>, nowMs: number): boolean {
  return nowMs - data.t1 <= 2 * data.bucketMinutes * 60_000 + 60_000
}

/** Equal figures: the more used emote first, then by name and id, so two polls of the same data list the same rows. */
function steady(x: EmoteTrendRow, y: EmoteTrendRow): number {
  return y.a.c24 - x.a.c24 || x.a.e.name.localeCompare(y.a.e.name) || (x.a.id < y.a.id ? -1 : x.a.id > y.a.id ? 1 : 0)
}

/** The intervals of the last hour it made a top 10 in. */
function hourIntervals(a: Pick<HubEmoteAgg, 'series'>, data: Pick<HubEmoteMapData, 'hourFrom' | 't1'>): number {
  let n = 0
  for (const s of a.series) if (s.t >= data.hourFrom && s.t < data.t1) n += 1
  return n
}

/** The measured shortfalls, then the emotes that left the top 10, with TREND_LEFT_KEEP places kept for those. */
function coolingRows(measured: EmoteTrendRow[], left: EmoteTrendRow[]): EmoteTrendRow[] {
  const shown = measured.slice(0, TREND_COOLING - Math.min(TREND_LEFT_KEEP, left.length))
  return [...shown, ...left.slice(0, TREND_COOLING - shown.length)]
}

/**
 * Rising: an emote at least 5% over its own pace this hour (the map's chip), with TREND_MIN_USES counted
 * uses spread over TREND_MIN_SPREAD of the hour's intervals, most extra uses first. An emote new this hour
 * has no pace to rise against, so it only fills the places measured rises leave, most extra uses first:
 * on a real day dozens of one-channel emotes are new each hour.
 *
 * Cooling, the same rule in reverse: at least 5% under its own pace, with real volume (its pace predicts
 * TREND_MIN_USES for the hour, and it made a top 10 in TREND_MIN_SPREAD of the window's intervals), the
 * biggest shortfall first. The hour's spread floor is Rising's alone: an emote that is cooling makes fewer
 * of the hour's top 10s by being so. After the measured ones come emotes in no top 10 this hour (the same
 * floors), biggest pace first, with TREND_LEFT_KEEP places kept for them (call 39). Their shortfall is not
 * shown: under each interval's 10th place an emote is not counted, so it may be out only because others rose
 * past it.
 */
export function emoteTrends(data: HubEmoteMapData | null): EmoteTrends {
  if (!data || !data.paceOk) return NONE
  const total = data.emotes.reduce((sum, a) => sum + a.c24, 0)
  const hourSpread = Math.min(TREND_MIN_SPREAD, data.lastHourIntervals)
  const row = (a: HubEmoteAgg, left = false): EmoteTrendRow => ({
    a,
    change: emoteChange(a, data.windowLabel),
    share: emoteSharePct(total > 0 ? (a.c24 / total) * 100 : 0),
    spark: emoteSpark(a, data),
    // new this hour: it had no uses before the hour, so every use this hour is above that
    extra: a.isNew ? a.c1h : Math.round(emoteExtraUses(a, data)),
    left,
    pct: a.n * 2 > data.intervals,
  })
  const byExtra = (x: EmoteTrendRow, y: EmoteTrendRow) => y.extra - x.extra || steady(x, y)
  const rising: EmoteTrendRow[] = []
  const fresh: EmoteTrendRow[] = []
  const cooling: EmoteTrendRow[] = []
  const left: EmoteTrendRow[] = []
  for (const a of data.emotes) {
    // Cooling's volume floor: its pace predicts real uses for the hour, from top 10s across the window
    const paced = emotePaceUses(a, data) >= TREND_MIN_USES && a.n >= TREND_MIN_SPREAD
    if (a.c1h > 0) {
      const change = emoteChange(a, data.windowLabel)
      if (change.dir === 'up' && a.c1h >= TREND_MIN_USES && hourIntervals(a, data) >= hourSpread) (a.isNew ? fresh : rising).push(row(a))
      else if (change.dir === 'dn' && paced) cooling.push(row(a))
    } else if (paced) left.push(row(a, true))
  }
  return {
    available: true,
    rising: [...rising.sort(byExtra), ...fresh.sort(byExtra)].slice(0, TREND_RISING),
    // a shortfall is negative extra: the most negative first
    cooling: coolingRows(cooling.sort((x, y) => x.extra - y.extra || steady(x, y)), left.sort((x, y) => y.a.c24 - x.a.c24 || steady(x, y))),
  }
}
