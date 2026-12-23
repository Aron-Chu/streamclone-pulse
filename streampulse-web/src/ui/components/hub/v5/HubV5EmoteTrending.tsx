/**
 * Trending, beside the emote map on the Emotes page: the emotes rising and
 * cooling in the last hour, each against its own pace over the window
 * (hubV5EmoteTrendModel). A card as in mock e-emotes: each row has its picture
 * (its initials when there is none or it fails), its provider and share, a
 * small spark of its own day ending in a dot, and its extra uses this hour as a
 * large figure in the map's pace colours, with the map's chip under it. A row
 * picks its emote on the map by its exact id; pointing at a row rings its tile.
 *
 * "Last hour" is the hour up to the answer's last closed interval. While that
 * is about now the panel says so; on an older answer or a saved copy it names
 * the time the hour ends and never says "now".
 *
 * When a poll changes the order, rows glide to their new place and a new row
 * fades in (FLIP, 240 ms); reduced motion keeps the fade and drops the glide.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { sanitizeEmoteImageUrl } from '../../../../lib/emoteAssetUrl'
import { useMatchMedia } from '../../../hooks/useMatchMedia'
import '../d3/hub-d3-tokens.css'
import './hub-v5-emotes-page.css'
import { dayProvider } from './hubV5EmoteDayModel'
import { emoteImageAt, providerName, type HubEmoteMapData } from './hubV5EmoteMapModel'
import { TREND_MIN_SPREAD, TREND_MIN_USES, TREND_NEW_LABEL, emoteInitials, emoteTrendFresh, emoteTrends, trendRowFigure, trendRowWords, type EmoteTrendRow } from './hubV5EmoteTrendModel'
import { hubSavedClock } from './hubV5Model'

/** The Trending heading: where focus goes back to when the row that opened a lock is gone. */
export const TREND_HEADING_ID = 'hv5-tr-h'
const UP_ID = 'hv5-tr-up-h'
const DOWN_ID = 'hv5-tr-dn-h'
const NEW_ID = 'hv5-tr-new-h'

export const TREND_UNAVAILABLE = 'Unavailable right now.'
export const TREND_NO_COUNTS = 'No emote counts in this window yet.'
/** The window is no longer than the last hour, or its intervals are too long to tell the hour apart. */
export const TREND_NO_HOUR = 'Not enough history yet to compare the last hour.'
export const TREND_NO_RISING = 'Nothing is rising against its own pace right now.'
export const TREND_NO_COOLING = 'Nothing is cooling against its own pace right now.'
export const trendNoRisingAsOf = (clock: string) => `Nothing was rising against its own pace as of ${clock}.`
export const trendNoCoolingAsOf = (clock: string) => `Nothing was cooling against its own pace as of ${clock}.`
/** Under the lists: what the figures are, and what a row needs. */
export const TREND_FOOT = `Figures are the hour’s uses minus what each emote’s own pace predicts. Uses are counted from each interval’s top 10, so they are lower bounds. Rising needs ${TREND_MIN_USES}+ uses in ${TREND_MIN_SPREAD}+ of the hour’s intervals; cooling, a pace of ${TREND_MIN_USES}+ uses an hour.`

/**
 * The line under the heading: which hour is compared with what. `asOf` is the time the hour ends when the
 * answer is not about now; `saved` when the page shows a saved copy; `behind` the hub's own words while its
 * longer history is behind.
 */
export function trendCaption(windowLabel: string | null, asOf: string | null, saved: boolean, behind?: string | null): string {
  const pace = windowLabel ? `each emote’s own ${windowLabel} pace` : 'each emote’s own pace'
  const hour = saved && asOf ? `Saved copy · hour ending ${asOf} against ${pace}`
    : asOf ? `Hour ending ${asOf} against ${pace}`
      : `Last hour against ${pace}`
  return behind ? `${behind} · ${hour}` : hour
}

const PIC = 28
const SPARK_W = 64
const SPARK_H = 20
const GLIDE = { duration: 240, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
const FADE = { duration: 200, easing: 'ease-out' }

/** The emote's own day as a thin line ending in a dot in its change's colour: a look only, the figure carries the number. */
function Spark({ values, dir }: { values: readonly number[]; dir: string }) {
  const max = Math.max(...values)
  if (!(max > 0)) return <span className="hv5-tr-sp" aria-hidden="true" />
  const step = SPARK_W / (values.length - 1)
  const y = (v: number) => (SPARK_H - 3 - (v / max) * (SPARK_H - 6)).toFixed(1)
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${y(v)}`).join('')
  return (
    <span className="hv5-tr-sp" data-dir={dir} aria-hidden="true">
      <svg width={SPARK_W} height={SPARK_H} viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} focusable="false">
        <path d={d} />
        <circle cx={SPARK_W} cy={y(values[values.length - 1]!)} r="2.2" />
      </svg>
    </span>
  )
}

/** The emote's picture, or its initials when it has none, the URL is not one the page may load, or it fails. */
function TrendPic({ name, url }: { name: string; url: string | undefined }) {
  const src = sanitizeEmoteImageUrl(emoteImageAt(url, PIC))
  const src2x = sanitizeEmoteImageUrl(emoteImageAt(url, PIC * 2))
  const [failed, setFailed] = useState<string | null>(null)
  if (!src || failed === src) return <span className="hv5-tr-ph">{emoteInitials(name)}</span>
  return (
    <img
      src={src}
      srcSet={src2x && src2x !== src ? `${src2x} 2x` : undefined}
      alt=""
      width={PIC}
      height={PIC}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
    />
  )
}

function TrendRow({ row, windowLabel, onPick, onHint }: { row: EmoteTrendRow; windowLabel: string; onPick: HubV5EmoteTrendingProps['onPick']; onHint?: HubV5EmoteTrendingProps['onHint'] }) {
  const { a, change, share, spark } = row
  const provider = providerName(a.prov)
  const fig = trendRowFigure(row)
  const dir = row.left ? 'out' : change.dir
  const hint = onHint ? () => onHint(a.id) : undefined
  const unhint = onHint ? () => onHint(null) : undefined
  return (
    <li>
      <button
        type="button"
        className="hv5-tr-r"
        data-trend-id={a.id}
        onClick={() => onPick({ name: a.e.name, id: a.id })}
        onPointerEnter={hint}
        onPointerLeave={unhint}
        onFocus={hint}
        onBlur={unhint}
      >
        <span className="hv5-tr-im" aria-hidden="true"><TrendPic name={a.e.name} url={a.e.imageUrl} /></span>
        <span className="hv5-tr-n" aria-hidden="true">
          <span className="hv5-tr-nm">{a.e.name}</span>
          <small><i className="hv5-tr-dot" data-prov={dayProvider(a.prov)} />{`${provider} · ${share} of counted uses`}</small>
        </span>
        <Spark values={spark} dir={dir} />
        <span className="hv5-tr-fig" aria-hidden="true">
          <span className="hv5-tr-pc" data-dir={dir}>{fig.uses}</span>
          <small>{fig.note}</small>
        </span>
        {/* What screen readers hear: the visible parts are hidden from them, so the name never disagrees with them (WCAG 2.5.3). */}
        <span className="hv5-vh">{`${a.e.name}, ${provider}, ${share} of counted uses, ${trendRowWords(row, windowLabel)}. Shows it on the map.`}</span>
      </button>
    </li>
  )
}

export interface HubV5EmoteTrendingProps {
  /** The emote map's aggregates for the answer on screen; null while there is none. */
  data: HubEmoteMapData | null
  /** The page's clock: whether the answer's last hour is the hour up to now. */
  nowMs: number
  loading?: boolean
  /** The hub read gave up: the empty line says so. */
  unavailable?: boolean
  /** The page shows a saved copy: the caption says so, with the time its hour ends. */
  saved?: boolean
  /** "24-hour history is behind right now" while the backend serves its live-pool fallback (the map's own words). */
  historyBehind?: string | null
  /** A row was picked: find exactly this emote on the map. */
  onPick: (pick: { name: string; id: string }) => void
  /** A row is pointed at or focused (its emote's id), or no longer (null): the map rings its tile. */
  onHint?: (id: string | null) => void
}

export function HubV5EmoteTrending({ data, nowMs, loading, unavailable, saved = false, historyBehind, onPick, onHint }: HubV5EmoteTrendingProps) {
  const trends = useMemo(() => emoteTrends(data), [data])
  const measuredUp = trends.rising.filter((r) => !r.a.isNew)
  const newUp = trends.rising.filter((r) => r.a.isNew)
  // the time the compared hour ends, named only when that is not about now
  const asOf = data && (saved || !emoteTrendFresh(data, nowMs)) ? hubSavedClock(data.t1, nowMs) : null
  const reduce = useMatchMedia('(prefers-reduced-motion: reduce)')
  const secRef = useRef<HTMLElement>(null)
  // FLIP: each row's place after the last commit, with the order it was in
  const placed = useRef<{ order: string; top: Map<string, number> }>({ order: '', top: new Map() })
  const order = `${trends.rising.map((r) => r.a.id).join('\n')}|${trends.cooling.map((r) => r.a.id).join('\n')}`
  useLayoutEffect(() => {
    const sec = secRef.current
    if (!sec) return
    const rows = [...sec.querySelectorAll<HTMLElement>('[data-trend-id]')]
    // offsetTop (from the card, which is positioned) ignores a glide still running; a hidden card (a lock is open) has none
    const shown = sec.offsetParent !== null
    const top = new Map(shown ? rows.map((el) => [el.dataset.trendId!, el.offsetTop] as const) : [])
    const prev = placed.current
    if (shown && prev.order && prev.order !== order && prev.top.size > 0) {
      for (const el of rows) {
        if (typeof el.animate !== 'function') continue
        const was = prev.top.get(el.dataset.trendId!)
        if (was == null) el.animate([{ opacity: 0 }, { opacity: 1 }], FADE)
        else if (!reduce && Math.abs(was - el.offsetTop) > 0.5) el.animate([{ transform: `translateY(${was - el.offsetTop}px)` }, { transform: 'none' }], GLIDE)
      }
    }
    placed.current = { order, top }
  })
  return (
    <section ref={secRef} id="trending" className="hv5-sec hv5-trend" aria-labelledby={TREND_HEADING_ID} aria-busy={loading || undefined}>
      <div className="hv5-tr-head">
        <h2 id={TREND_HEADING_ID} tabIndex={-1}>Trending</h2>
        <p className="hv5-meta" data-trend-caption="">{trendCaption(data?.windowLabel ?? null, asOf, saved, data ? historyBehind : null)}</p>
      </div>
      {!data ? (
        loading
          ? <div className="hv5-tr-skel" aria-hidden="true" />
          : <p className="hv5-none">{unavailable ? TREND_UNAVAILABLE : TREND_NO_COUNTS}</p>
      ) : !trends.available ? (
        <p className="hv5-none">{TREND_NO_HOUR}</p>
      ) : (
        <>
          <h3 id={UP_ID} className="hv5-tr-h">Rising</h3>
          {trends.rising.length ? (
            <>
              {/* measured rises, then the emotes new to the top 10 under their own label, so +1,813 (new) after +953 reads as
                  a second group, not a mis-sort (board call 38) */}
              {measuredUp.length ? (
                <ol className="hv5-tr-list" aria-labelledby={UP_ID}>
                  {measuredUp.map((row) => <TrendRow key={row.a.id} row={row} windowLabel={data.windowLabel} onPick={onPick} onHint={onHint} />)}
                </ol>
              ) : null}
              {newUp.length ? (
                <>
                  <h4 id={NEW_ID} className="hv5-tr-sub">{TREND_NEW_LABEL}</h4>
                  <ol className="hv5-tr-list" aria-labelledby={`${UP_ID} ${NEW_ID}`}>
                    {newUp.map((row) => <TrendRow key={row.a.id} row={row} windowLabel={data.windowLabel} onPick={onPick} onHint={onHint} />)}
                  </ol>
                </>
              ) : null}
            </>
          ) : <p className="hv5-none">{asOf ? trendNoRisingAsOf(asOf) : TREND_NO_RISING}</p>}
          <h3 id={DOWN_ID} className="hv5-tr-h">Cooling</h3>
          {trends.cooling.length ? (
            <ol className="hv5-tr-list" aria-labelledby={DOWN_ID}>
              {trends.cooling.map((row) => <TrendRow key={row.a.id} row={row} windowLabel={data.windowLabel} onPick={onPick} onHint={onHint} />)}
            </ol>
          ) : <p className="hv5-none">{asOf ? trendNoCoolingAsOf(asOf) : TREND_NO_COOLING}</p>}
          {trends.rising.length || trends.cooling.length ? <p className="hv5-tr-foot">{TREND_FOOT}</p> : null}
        </>
      )}
    </section>
  )
}
