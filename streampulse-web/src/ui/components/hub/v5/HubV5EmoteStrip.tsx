/**
 * "Emotes right now" (VITE_PUBLIC_HUB_WIRE with VITE_PUBLIC_EMOTES_PAGE): in the Hub's emote map's place once the map
 * has its own page, beside Where chat is. Twelve tiles (sides 2, 1 Jan 2027), each an emote's picture, its name and its
 * uses, most used first, with a Most used | Rising switch. Rising ranks as the Emotes page's Trending does and shows the
 * extra uses. Each tile opens that emote on the Emotes page, where the providers' shares are.
 *
 * The counts are the emote map's own (emoteMapData over the chart's points: each closed interval's top 10, added
 * up), so every figure is a lower bound, as the map says. Without an hour to tell apart (a 30 min answer) it
 * ranks the window, says so, and offers no Rising.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { sanitizeEmoteImageUrl } from '../../../../lib/emoteAssetUrl'
import { EMOTES_PATH } from '../../../../lib/emotesPageFlag'
import type { HubActivityPoint } from '../../../../lib/publicHub'
import { HubToggletip } from '../d3/HubToggletip'
import './hub-v5-wire.css'
import { emoteFieldName, emoteImageAt, emoteMapData, emoteVariant, splitFieldOf, tilePicUrl, type HubEmoteAgg, type HubEmoteMapData } from './hubV5EmoteMapModel'
import { emoteInitials, emoteTrends, trendRowFigure, trendRowWords } from './hubV5EmoteTrendModel'
import { formatHubInt } from './hubV5Model'

/** Tiles in the strip: two rows of six, or four of three on a phone. */
export const EMOTE_STRIP_COUNT = 12
/** The picture's height in px, as hub-parts.css draws it: 56 to 90 with the window. */
const picPx = () => (typeof window === 'undefined' ? 56 : Math.min(90, Math.max(56, window.innerWidth * 0.036)))
/** The tallest file asked for, in px: 7TV's 128 px ones are heavy, and often stall. */
const MOST_PX = 96
/** The smaller file a picture falls back to when its own fails (7TV's large files often stall). */
const SMALL_PX = 28
const H_ID = 'hw-st-h'

export const EMOTE_STRIP_NONE = 'Unavailable right now.'
export const EMOTE_STRIP_EMPTY = 'No emotes counted in this window yet.'
export const EMOTE_STRIP_NO_RISE = 'Nothing is above its own pace this hour.'
/** The info button's words. */
export const EMOTE_STRIP_TIP = 'Uses in the time named here. Real totals are higher: we count each interval’s ten most used.'
export const EMOTE_STRIP_TIP_RISE = 'Rising: the extra uses this hour, over the emote’s usual hour.'

export interface EmoteStripItem {
  a: HubEmoteAgg
  /** The count the strip ranks and shows: the last hour's, else the window's. */
  count: number
}

const countOf = (data: HubEmoteMapData) => (a: HubEmoteAgg) => (data.paceOk ? a.c1h : a.c24)

/** The strip's emotes: the last hour's most used when the answer can tell an hour apart, else the window's. */
export function emoteStripItems(data: HubEmoteMapData | null, count = EMOTE_STRIP_COUNT): EmoteStripItem[] {
  if (!data) return []
  const of = countOf(data)
  return data.emotes
    .filter((a) => a.e.name && of(a) > 0)
    .sort((x, y) => of(y) - of(x) || y.c24 - x.c24 || (x.e.name < y.e.name ? -1 : x.e.name > y.e.name ? 1 : 0))
    .slice(0, count)
    .map((a) => ({ a, count: of(a) }))
}

/** "Last hour" or "Last 30 min": what the counts cover. */
export const emoteStripWindow = (data: HubEmoteMapData | null) => (data?.paceOk ? 'Last hour' : `Last ${data?.windowLabel ?? 'window'}`)

/** An emote's link on the Emotes page. */
export const emoteStripHref = (a: HubEmoteAgg) => `${EMOTES_PATH}?emote=${encodeURIComponent(a.e.name)}&emoteVariant=${emoteVariant(a.id)}`

/** The provider's file at the size this screen draws, then the 1x file if that fails, then the name's first letters. */
function StripPic({ name, url }: { name: string; url?: string }) {
  const [px] = useState(() => Math.min(MOST_PX, picPx() * (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)))
  const big = sanitizeEmoteImageUrl(tilePicUrl(url, px, true, false))
  const small = sanitizeEmoteImageUrl(emoteImageAt(url, SMALL_PX))
  const [step, setStep] = useState(0)
  const src = step === 0 ? big : step === 1 && small !== big ? small : ''
  return (
    <span className="hw-st-pw" aria-hidden="true">
      {src ? (
        <img
          key={src}
          className="hw-st-pic"
          loading="lazy"
          src={src}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setStep((s) => s + 1)}
        />
      ) : (
        <span className="hw-st-ph">{emoteInitials(name)}</span>
      )}
    </span>
  )
}

/** One tile. `figure` is what it shows under the name, `words` the same for a screen reader. */
function StripTile({ a, rank, figure, words, up = false }: { a: HubEmoteAgg; rank: number; figure: string; words: string; up?: boolean }) {
  const provider = emoteFieldName(splitFieldOf(a.prov), true)
  return (
    <li>
      <Link className="hw-st-r" to={emoteStripHref(a)} title={`${a.e.name}, ${provider}`}>
        <StripPic name={a.e.name} url={a.e.imageUrl} />
        <span className="hw-st-nm" aria-hidden="true">{a.e.name}</span>
        <span className={`hw-st-c${up ? ' hw-st-up' : ''}`} aria-hidden="true">{figure}{up && a.isNew ? <small> new</small> : null}</span>
        <span className="hv5-vh">{`${rank}. ${a.e.name}, ${provider}, ${words}. Opens it on the Emotes page.`}</span>
      </Link>
    </li>
  )
}

type Mode = 'top' | 'rise'

export function HubV5EmoteStrip({
  points,
  bucketMinutes,
  loading = false,
  unavailable = false,
}: {
  points: readonly HubActivityPoint[]
  bucketMinutes: number
  loading?: boolean
  unavailable?: boolean
}) {
  const data = useMemo(() => emoteMapData(points, bucketMinutes), [points, bucketMinutes])
  const items = useMemo(() => emoteStripItems(data), [data])
  const trends = useMemo(() => emoteTrends(data), [data])
  const rising = trends.rising.slice(0, EMOTE_STRIP_COUNT)
  const [picked, setPicked] = useState<Mode>('top')
  const mode: Mode = trends.available ? picked : 'top'
  const when = emoteStripWindow(data)
  const span = data?.paceOk ? 'the last hour' : `the last ${data?.windowLabel ?? 'window'}`
  return (
    <section id="emotes" className="hv5-sec hw-strip hp-emo" aria-labelledby={H_ID} aria-busy={loading || undefined} data-hub-emote-strip="">
      <div className="hv5-rh">
        {/* a range of days with no hour to tell apart is not "right now" */}
        <h2 id={H_ID}>{!data || data.paceOk || data.t1 - data.t0 <= 60 * 60_000 ? 'Emotes right now' : 'Top emotes'}</h2>
        {items.length ? <HubToggletip tip={trends.available ? `${EMOTE_STRIP_TIP} ${EMOTE_STRIP_TIP_RISE}` : EMOTE_STRIP_TIP} label="About these emotes" /> : null}
        {data ? <span className="hv5-meta hw-st-meta">{when}</span> : null}
        <span className="hv5-end">
          {items.length && trends.available ? (
            <span className="hv5-seg hw-st-seg" role="group" aria-label="Which emotes">
              <button type="button" aria-pressed={mode === 'top'} onClick={() => setPicked('top')}>Most used</button>
              <button type="button" aria-pressed={mode === 'rise'} onClick={() => setPicked('rise')}>Rising</button>
            </span>
          ) : null}
          <Link className="hv5-mo-all" to={EMOTES_PATH}>All emotes</Link>
        </span>
      </div>
      {items.length && data ? (
        mode === 'top' ? (
          <ol className="hw-st-rows" data-mode="top" aria-label={`Most used, ${when.toLowerCase()}`}>
            {items.map(({ a, count }, i) => (
              <StripTile key={a.id} a={a} rank={i + 1} figure={formatHubInt(count)} words={`at least ${formatHubInt(count)} counted uses in ${span}`} />
            ))}
          </ol>
        ) : rising.length ? (
          // Rising has at most six, the measured rises before the emotes new this hour: three across, so the box keeps its two rows
          <ol className="hw-st-rows" data-mode="rise" aria-label="Rising in the last hour">
            {rising.map((row, i) => (
              <StripTile key={row.a.id} a={row.a} rank={i + 1} up figure={trendRowFigure(row).uses}
                words={`at least ${formatHubInt(row.a.c1h)} uses in the last hour, ${trendRowWords(row, data.windowLabel)}`} />
            ))}
          </ol>
        ) : (
          <p className="hw-st-q hw-st-none">{EMOTE_STRIP_NO_RISE}</p>
        )
      ) : loading ? (
        <div className="hw-st-wait" aria-hidden="true" />
      ) : (
        <p className="hw-st-q">{unavailable ? EMOTE_STRIP_NONE : EMOTE_STRIP_EMPTY}</p>
      )}
    </section>
  )
}
