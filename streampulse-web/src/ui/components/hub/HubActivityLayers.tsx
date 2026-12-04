/**
 * Hub activity chart layers (SpLayer entries, plan §1.1 item 3 and §1.5):
 *
 * - faces at peaks (hub keepers board, 3A; E1, 1 Dec): each peak of the
 *   emotes/min line that stands out in the settled view wears its bar's top
 *   emote (a bar total) on a tick down to the line; the busiest keeps the count
 *   label ("×3,327") and every face's accessible name carries the unit
 *   ("3,327 uses in 6 min");
 * - moment markers: one hairline tick per marker the caller passes.
 *
 * Both are settle layers: drawn at settle from the settled px and hidden while
 * the view moves, so nothing here runs per frame. The faces re-pick on zoom.
 */
import type { SpChartData, SpLayer } from '@streampulse/pulse-charts/spchart'
import { emoteDisplaySrc } from '../../../lib/emoteAssetUrl'
import { formatHubCardInt } from '../../../lib/hubBucketCardModel'
import type { HubBucketEmote } from '../../../lib/publicHub'
import { barTopEmotes, hubEmoteImage, type HubActivitySpModel } from './hubActivitySpModel'

/** The face's tile and picture (board: a 14 px face on an 18 px tile). */
const FACE_TILE_PX = 18
const FACE_PICTURE_PX = 14
/** Gap between the emote line and the tile; the tick (CSS .hub-act-face::after) spans 8 px of it from the tile. */
const FACE_LIFT_PX = 12
/** A face's centre stays this far inside the plot edges. */
const FACE_EDGE_PX = 10
/** A peak is the tallest bar within this many px each side (at least one bar). */
const FACE_REACH_PX = 14
/** Below this plot width the chart is a phone: closer faces, fewer of them. */
const FACE_PHONE_PX = 720
/** The count label starts 22 px from the tile's edge (CSS .hub-act-face-n), so 13 px past the face's centre. */
const FACE_LABEL_OFFSET_PX = 22 - FACE_TILE_PX / 2
/** The label is never planned narrower than this; a 4-digit count ("×3,327") is 50 px. */
const FACE_LABEL_MIN_PX = 57

/**
 * Planned width of the count label "×{count}": 8 px a character (12 px tabular
 * figures measure 7.8, a comma 3.2) plus 8 px padding, so it errs wide
 * (measured 11-28: ×12,345 is 58 px, ×1,234,567 is 77).
 */
export function faceLabelPx(count: number): number {
  return Math.max(FACE_LABEL_MIN_PX, 8 + 8 * (1 + formatHubCardInt(count).length))
}

/** Which side of the busiest face its count label sits on: right, unless the label would cross the plot edge. */
export function faceLabelSide(x: number, width: number, labelPx = FACE_LABEL_MIN_PX): 'r' | 'l' {
  return x + FACE_LABEL_OFFSET_PX + labelPx < width ? 'r' : 'l'
}

export interface HubMarkerInput {
  key: string
  /** Event time when known, else the bucket start. */
  ms: number
}

export function stampAccessibleName(name: string, count: number, bucketMinutes: number): string {
  return `${name}: ${formatHubCardInt(count)} uses in ${formatHubCardInt(bucketMinutes)} min`
}

/** A bar for the peak pick: its centre (plot px), the value its face sits on, and its slot number at the level. */
export interface PeakBar {
  x: number
  c: number
  slot: number
}

export interface PeakPickOptions {
  /** Plot width (px). */
  width: number
  /** One bar slot in px. */
  pitch: number
  /** Whether bar `index` can wear a face (it has a top emote). */
  ok?: (index: number) => boolean
  /** Planned width of the count label if bar `index` is the busiest face (faceLabelPx); default 57. */
  labelPx?: (index: number) => number
}

/**
 * Faces at peaks (board 3A). `bars` are ascending; [from, to) are the ones in
 * view, and the rest are neighbours just outside it.
 *
 * - A bar is a peak when no bar within r slots is taller, r = ceil(14 px /
 *   pitch) and at least 1. An equal bar on the left wins, so a flat top gets one face.
 * - It stands out when it reaches both 0.4 × the tallest bar in view and the
 *   view's top tercile, so quiet hours get no face. The tallest bar always does.
 * - Tallest first, at least 64 px apart (40 px on a phone), up to 6 (3 on a phone).
 * - No face sits under the busiest face's count label.
 *
 * Returns the picked indices into `bars`, tallest first.
 */
export function pickPeakFaces(bars: readonly PeakBar[], from: number, to: number, opts: PeakPickOptions): number[] {
  const { width, pitch, ok, labelPx } = opts
  const inView: number[] = []
  for (let i = from; i < to; i += 1) {
    const c = bars[i]!.c
    if (Number.isFinite(c)) inView.push(c)
  }
  if (!inView.length) return []
  inView.sort((a, b) => a - b)
  const tallest = inView[inView.length - 1]!
  const floor = Math.max(0.4 * tallest, inView[Math.floor(((inView.length - 1) * 2) / 3)]!)
  if (!(floor > 0)) return []
  const reach = Math.max(1, Math.ceil(FACE_REACH_PX / Math.max(pitch, 1e-6)))
  const peaks: number[] = []
  for (let i = from; i < to; i += 1) {
    const bar = bars[i]!
    if (!(bar.c >= floor) || bar.x < FACE_EDGE_PX || bar.x > width - FACE_EDGE_PX) continue
    let peak = true
    for (let k = i - 1; peak && k >= 0 && bar.slot - bars[k]!.slot <= reach; k -= 1) if (bars[k]!.c >= bar.c) peak = false
    for (let k = i + 1; peak && k < bars.length && bars[k]!.slot - bar.slot <= reach; k += 1) if (bars[k]!.c > bar.c) peak = false
    if (peak) peaks.push(i)
  }
  peaks.sort((a, b) => bars[b]!.c - bars[a]!.c || a - b)
  const phone = width < FACE_PHONE_PX
  const gap = phone ? 40 : 64
  const most = phone ? 3 : 6
  const picked: number[] = []
  for (const i of peaks) {
    if (picked.length >= most) break
    if (!picked.every((j) => Math.abs(bars[j]!.x - bars[i]!.x) >= gap)) continue
    const busiest = picked[0]
    if (busiest !== undefined) {
      // On the label's side, other faces keep clear of the whole label (fix 11-28: 40 px phone faces sat under it).
      const label = labelPx?.(busiest) ?? FACE_LABEL_MIN_PX
      const dx = bars[i]!.x - bars[busiest]!.x
      const labelSide = faceLabelSide(bars[busiest]!.x, width, label) === 'r' ? dx > 0 : dx < 0
      if (labelSide && Math.abs(dx) < FACE_LABEL_OFFSET_PX + label + FACE_TILE_PX / 2) continue
    }
    if (ok && !ok(i)) continue
    picked.push(i)
  }
  return picked
}

/** A bar level as SpChart builds it (buildSpLevels): buckets ascending; a slot with nothing measured has none. */
export interface HubFaceLevel {
  step: number
  slotMs: number
  buckets: readonly { startMs: number; from: number; to: number; avg: readonly number[] }[]
}

/**
 * The emotes/min line's value over a bar's samples [from, to), as SpChart draws
 * the line on the bars' slots (slotAverages): the mean of the measured samples,
 * unmeasured ones (coverage 2) left out. NaN when there are none.
 */
export function emoteLineAt(data: Pick<SpChartData, 'emotes' | 'coverage'>, from: number, to: number): number {
  let sum = 0
  let count = 0
  for (let i = from; i < to; i += 1) {
    if (data.coverage[i] === 2) continue
    const value = data.emotes[i]!
    if (Number.isFinite(value)) {
      sum += value
      count += 1
    }
  }
  return count ? sum / count : Number.NaN
}

/**
 * Faces over the emote line's peaks in the settled view (E1, 1 Dec). `levels`
 * are the chart's own bar levels (the same buildSpLevels call SpChart makes), so
 * a face sits on a drawn point of the line and wears that bar's top emote as the
 * readout counts it.
 */
export function hubFacesLayer(
  model: HubActivitySpModel,
  levels: readonly HubFaceLevel[],
  emoteImages?: ReadonlyMap<string, string> | null,
): SpLayer | null {
  if (!levels.length) return null
  return {
    id: 'hub-faces',
    panel: 'rates',
    mode: 'settle',
    surface: 'html',
    render(ctx) {
      const level = levels.find((candidate) => candidate.step === ctx.level.step)
      if (!level) return null
      const { buckets } = level
      const pitch = ctx.xOfIndex(level.step) - ctx.xOfIndex(0)
      const reach = Math.max(1, Math.ceil(FACE_REACH_PX / Math.max(pitch, 1e-6)))
      const mid = (index: number) => (buckets[index]!.from + buckets[index]!.to) / 2
      // in view: the bar's centre lies inside the settled range
      let from = 0
      while (from < buckets.length && mid(from) < ctx.range.startIndex) from += 1
      let to = from
      while (to < buckets.length && mid(to) <= ctx.range.endIndex + 1) to += 1
      const lo = Math.max(0, from - reach)
      const hi = Math.min(buckets.length, to + reach)
      const bars: PeakBar[] = []
      for (let k = lo; k < hi; k += 1) {
        const bucket = buckets[k]!
        bars.push({ x: ctx.xOfIndex(mid(k)), c: emoteLineAt(ctx.data, bucket.from, bucket.to), slot: Math.round(bucket.startMs / level.slotMs) })
      }
      const tops = new Map<number, HubBucketEmote>()
      const picks = pickPeakFaces(bars, from - lo, to - lo, {
        width: ctx.width,
        pitch,
        ok: (index) => {
          const bucket = buckets[lo + index]!
          const top = barTopEmotes(model, bucket.from, bucket.to, 1)[0]
          if (!top || !(top.count > 0)) return false
          tops.set(index, top)
          return true
        },
        labelPx: (index) => faceLabelPx(tops.get(index)?.count ?? 0),
      })
      if (!picks.length) return null
      return picks.map((index, n) => {
        const bar = bars[index]!
        const emote = tops.get(index)!
        const imageUrl = hubEmoteImage(emote, emoteImages) || null
        const src = imageUrl ? emoteDisplaySrc(imageUrl, FACE_PICTURE_PX) : undefined
        const top = ctx.yRates(bar.c) - ctx.box.y - FACE_LIFT_PX - FACE_TILE_PX
        const busiest = n === 0
        return (
          <span
            key={buckets[lo + index]!.startMs}
            className="hub-act-face"
            data-hub-face=""
            data-hub-stamp={busiest ? '' : undefined}
            data-side={busiest ? faceLabelSide(bar.x, ctx.width, faceLabelPx(emote.count)) : undefined}
            role="img"
            aria-label={stampAccessibleName(emote.name, emote.count, ctx.level.minutes)}
            style={{ left: Math.round(bar.x * 10) / 10, top: Math.round(top * 10) / 10 }}
          >
            {src ? <img src={src} alt="" width={FACE_PICTURE_PX} height={FACE_PICTURE_PX} decoding="async" referrerPolicy="no-referrer" /> : null}
            {busiest ? <span className="hub-act-face-n" aria-hidden="true">×{formatHubCardInt(emote.count)}</span> : null}
          </span>
        )
      })
    },
  }
}

export function hubMarkersLayer(markers: readonly HubMarkerInput[]): SpLayer | null {
  if (!markers.length) return null
  return {
    id: 'hub-markers',
    panel: 'rates',
    mode: 'settle',
    render(ctx) {
      let d = ''
      for (const marker of markers) {
        const x = Math.round(ctx.xOfMs(marker.ms)) + 0.5
        if (x < 0 || x > ctx.width) continue
        d += `M${x} ${ctx.box.y}v6`
      }
      return d ? <path className="hub-act-marker" data-hub-moment-markers="" d={d} /> : null
    },
  }
}
