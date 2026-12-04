/**
 * The Moments rail's stream ribbon (session rail round 3, Aron 2026-11-27: "we can combine a and b", then
 * "Go with 1 ★"; board session-rail-round3 `#ab` 1 and `#try`). Chat a minute across the chart's span in six-minute
 * cells (utils/momentRibbon.ts), a gap at each game change with the names under it, numbered pins at moments 1 to 3,
 * ticks under it for the rest, a peak mark at the recap's biggest chat spike, and a bracket for the part the chart
 * shows while it is zoomed in (utils/sessionChartView.ts).
 *
 * A pin is the moment's toggle, as its card and its row are: hover lights every copy, a click locks it on the chart,
 * the same pin again releases it. Ticks and the peak mark are pictures; they light with their moment.
 * Styles: WEB/src/ui/charts/sp-session-rows.css (`.ssr-rib*`).
 */
import { memo, type CSSProperties } from 'react'
import { momentRowHms, momentRowInt } from '../../utils/momentRowDisplay.ts'
import { ribbonPosition, type MomentRibbonModel } from '../../utils/momentRibbon.ts'
import { useSessionChartView } from '../../utils/sessionChartView.ts'

/** How many moments get a numbered pin: the cards above the list (MomentReel REEL_SIZE). */
export const RIBBON_PIN_COUNT = 3
/** A game shorter than this share of the stream keeps its gap but not its name: a few px would print one letter. */
const RIBBON_NAME_MIN_SHARE = 0.12

export interface RibbonMoment {
  rank: number
  offsetSeconds: number
  offsetLabel: string
  approximate?: boolean
}

const pct = (value: number) => `${(value * 100).toFixed(3)}%`
const sameMinute = (a: number, b: number) => Math.floor(a / 60) === Math.floor(b / 60)

/**
 * The bracket for the chart's zoomed view. It alone reads the view, so a zoom step re-renders one span instead of
 * the whole strip (a wheel zoom at 4x CPU spent ~3 s re-rendering the strip before this, measured 27 Nov).
 */
function RibbonBracket({ streamId, totalSeconds }: { streamId: string; totalSeconds: number }) {
  const view = useSessionChartView(streamId)
  if (!view || totalSeconds <= 0) return null
  const from = Math.max(0, Math.min(1, view.fromSeconds / totalSeconds))
  const to = Math.max(from, Math.min(1, view.toSeconds / totalSeconds))
  return to - from > 0 && to - from < 1
    ? <span className="ssr-rib-br" style={{ left: pct(from), width: pct(to - from) }} aria-hidden="true" data-ribbon-view />
    : null
}

/** The chat cells, drawn once per model: hover and lock changes don't rebuild them. */
const RibbonCells = memo(function RibbonCells({ segments }: { segments: MomentRibbonModel['segments'] }) {
  return (
    <>
      {segments.map((segment) => {
        const span = segment.toMinute - segment.fromMinute
        return (
          <svg
            key={segment.fromMinute}
            className="ssr-rib-seg"
            style={{ flexGrow: span } as CSSProperties}
            viewBox={`0 0 ${span} 14`}
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
            data-ribbon-game={segment.name || undefined}
          >
            {segment.cells.map((cell) => {
              const width = Math.max(0.2, cell.toMinute - cell.fromMinute - 0.8)
              const words = cell.busiest == null
                ? 'not measured'
                : `busiest minute ${momentRowInt(cell.busiest)} chat`
              return (
                <rect
                  key={cell.fromMinute}
                  className={cell.shade == null ? 'nm' : `h${cell.shade}`}
                  x={(cell.fromMinute - segment.fromMinute + 0.4).toFixed(2)}
                  y="0"
                  width={width.toFixed(2)}
                  height="14"
                  rx="0.8"
                >
                  <title>{`${momentRowHms(cell.fromMinute * 60)} to ${momentRowHms(cell.toMinute * 60)}: ${words}`}</title>
                </rect>
              )
            })}
          </svg>
        )
      })}
    </>
  )
})

export function MomentRibbon({
  model,
  moments,
  peak,
  streamId,
  lockedOffset,
  hotOffset,
  onHover,
  onActivate,
}: {
  model: MomentRibbonModel
  /** Every moment, in the strip's rank order (pin N is card N). */
  moments: RibbonMoment[]
  /** The recap's biggest chat spike. */
  peak: { offsetSeconds: number; chatPerMin: number } | null
  /** The stream the chart shows; the bracket follows that chart's zoomed view (utils/sessionChartView.ts). */
  streamId: string
  lockedOffset: number | null
  /** The moment under the pointer anywhere on the page (a card, a row, a pin). */
  hotOffset: number | null
  onHover: (offsetSeconds: number | null) => void
  onActivate: (offsetSeconds: number) => void
}) {
  const total = model.minutes
  const totalSeconds = total * 60
  const pins = moments.slice(0, RIBBON_PIN_COUNT)
  const peakAt = peak && Number.isFinite(peak.offsetSeconds) && peak.offsetSeconds >= 0 ? peak : null
  // the peak keeps a mark of its own, whichever moment it is; that moment's tick gives way to it
  const peakMoment = peakAt ? moments.find((moment) => sameMinute(moment.offsetSeconds, peakAt.offsetSeconds)) ?? null : null
  const ticks = moments.slice(RIBBON_PIN_COUNT).filter((moment) => moment !== peakMoment)
  const named = model.segments.some((segment) => segment.name)
  const state = (offset: number | null | undefined) => [
    offset != null && offset === hotOffset ? 'hot' : '',
    offset != null && offset === lockedOffset ? 'lk' : '',
  ].filter(Boolean).join(' ')
  const ribbonLabel = [
    'Chat a minute across the stream, brighter is busier',
    pins.length ? `moments 1 to ${pins.length} numbered` : null,
    peakAt ? `peak ${momentRowInt(peakAt.chatPerMin)} chat a minute at ${momentRowHms(peakAt.offsetSeconds)}` : null,
  ].filter(Boolean).join('; ')

  return (
    <div className="ssr-rib" data-moment-ribbon>
      <div className="ssr-rib-hd">
        <span><b>{moments.length} moment{moments.length === 1 ? '' : 's'}</b></span>
        <span className="ssr-rib-key" aria-hidden="true">
          quiet<i className="h0" /><i className="h1" /><i className="h2" /><i className="h3" />busy
          {peakAt ? <><i className="ssr-rib-kpk" />peak</> : null}
        </span>
      </div>
      <div className="ssr-rib-w">
        <div className="ssr-rib-bar" role="img" aria-label={ribbonLabel}>
          <RibbonCells segments={model.segments} />
        </div>
        <RibbonBracket streamId={streamId} totalSeconds={totalSeconds} />
        {ticks.map((moment) => (
          <i
            key={`t${moment.offsetSeconds}`}
            className={`ssr-rib-tk ${state(moment.offsetSeconds)}`.trim()}
            style={{ left: pct(ribbonPosition(moment.offsetSeconds, total)) }}
            aria-hidden="true"
          />
        ))}
        {peakAt ? (
          <i
            className={`ssr-rib-pk ${state(peakMoment?.offsetSeconds)}`.trim()}
            style={{ left: pct(ribbonPosition(peakAt.offsetSeconds, total)) }}
            title={`Peak: ${momentRowInt(peakAt.chatPerMin)} chat a minute at ${momentRowHms(peakAt.offsetSeconds)}`}
            aria-hidden="true"
            data-ribbon-peak
          />
        ) : null}
        {pins.map((moment) => (
          <button
            key={`p${moment.offsetSeconds}`}
            type="button"
            className={`ssr-rib-pin ${state(moment.offsetSeconds)}`.trim()}
            style={{ left: pct(ribbonPosition(moment.offsetSeconds, total)) }}
            aria-pressed={moment.offsetSeconds === lockedOffset}
            aria-label={`Moment ${moment.rank}, ${moment.approximate ? 'about ' : ''}${moment.offsetLabel}`}
            data-ribbon-pin={moment.rank}
            data-moment-offset={moment.offsetSeconds}
            onClick={() => onActivate(moment.offsetSeconds)}
            onPointerEnter={() => onHover(moment.offsetSeconds)}
            onPointerLeave={() => onHover(null)}
            onFocus={() => onHover(moment.offsetSeconds)}
            onBlur={() => onHover(null)}
          >
            <span aria-hidden="true">{moment.rank}</span>
          </button>
        ))}
      </div>
      {named ? (
        <div className="ssr-rib-ft" aria-hidden="true">
          {model.segments.map((segment) => (
            <span
              key={segment.fromMinute}
              style={{ flexGrow: segment.toMinute - segment.fromMinute } as CSSProperties}
              title={segment.name || undefined}
            >
              {segment.toMinute - segment.fromMinute >= model.minutes * RIBBON_NAME_MIN_SHARE ? segment.name : null}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}
