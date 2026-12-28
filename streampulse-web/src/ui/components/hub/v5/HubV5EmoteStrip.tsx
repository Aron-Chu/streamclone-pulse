/**
 * "Emotes right now" (VITE_PUBLIC_HUB_WIRE with VITE_PUBLIC_EMOTES_PAGE): in the Hub's emote map's place once
 * the map has its own page, beside Where chat is, and ranked the way it ranks (board g-emotes ★A): one bar of
 * each provider's share of the uses with its key, a Most used | Rising switch, then eight rows (rank, picture,
 * name and provider, share, uses). Rising ranks as the Emotes page's Trending does. Each row links to that
 * emote on the Emotes page.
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
import { PROVIDER_NOT_COUNTED, emoteProviderShares } from './hubV5EmoteProvidersModel'
import { emoteFieldName, emoteImageAt, emoteMapData, emoteSharePct, emoteVariant, splitFieldOf, type HubEmoteAgg, type HubEmoteMapData } from './hubV5EmoteMapModel'
import { TREND_NEW_LABEL, emoteInitials, emoteTrends, trendRowFigure, trendRowWords, type EmoteTrendRow } from './hubV5EmoteTrendModel'
import { formatHubInt } from './hubV5Model'

/** Rows in the strip, either list. */
export const EMOTE_STRIP_COUNT = 8
/** The picture's height; a wide emote takes up to PIC_W. */
const PIC_PX = 32
/** The smaller file a picture falls back to when its own fails (7TV's large files often stall). */
const SMALL_PX = 28
const H_ID = 'hw-st-h'
const NEW_ID = 'hw-st-new'

export const EMOTE_STRIP_NONE = 'Unavailable right now.'
export const EMOTE_STRIP_EMPTY = 'No emotes counted in this window yet.'
export const EMOTE_STRIP_NO_RISE = 'Nothing is above its own pace this hour.'
/** The info button's words. */
export const EMOTE_STRIP_TIP = 'Real totals are higher: we count each interval’s ten most used.'
export const EMOTE_STRIP_TIP_RISE = 'Rising: used more this hour than the emote’s usual hour.'

export interface EmoteStripItem {
  a: HubEmoteAgg
  /** The count the strip ranks and shows: the last hour's, else the window's. */
  count: number
  field: ReturnType<typeof splitFieldOf>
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
    .map((a) => ({ a, count: of(a), field: splitFieldOf(a.prov) }))
}

/** Every counted use the strip's shares are of: the last hour's, else the window's. */
export function emoteStripTotal(data: HubEmoteMapData | null): number {
  if (!data) return 0
  const of = countOf(data)
  return data.emotes.reduce((sum, a) => sum + Math.max(0, of(a)), 0)
}

/** Emotes with counted uses in what the strip covers. */
export function emoteStripDistinct(data: HubEmoteMapData | null): number {
  if (!data) return 0
  const of = countOf(data)
  return data.emotes.filter((a) => of(a) > 0).length
}

/** Each provider's part of the bar and its key, of the same uses as the rows: the last hour's, else the window's. */
export function emoteStripProviders(data: HubEmoteMapData | null) {
  return emoteProviderShares(data).map((p) => ({
    field: p.field,
    name: p.name,
    w: data?.paceOk ? p.hourW ?? 0 : p.w,
    text: data?.paceOk ? p.hourText ?? '0%' : p.shareText,
  }))
}

/** "Last hour" or "Last 30 min": what the counts cover. */
export const emoteStripWindow = (data: HubEmoteMapData | null) => (data?.paceOk ? 'Last hour' : `Last ${data?.windowLabel ?? 'window'}`)

/** An emote's link on the Emotes page. */
export const emoteStripHref = (a: HubEmoteAgg) => `${EMOTES_PATH}?emote=${encodeURIComponent(a.e.name)}&emoteVariant=${emoteVariant(a.id)}`

/**
 * The provider's file for a 32 px tall picture on a 2x screen (Twitch 2.0, 7TV 2x), then the 1x file if
 * that fails, then the name's first letters.
 */
function StripPic({ name, url }: { name: string; url?: string }) {
  const big = sanitizeEmoteImageUrl(emoteImageAt(url, PIC_PX))
  const small = sanitizeEmoteImageUrl(emoteImageAt(url, SMALL_PX))
  const [step, setStep] = useState(0)
  const src = step === 0 ? big : step === 1 && small !== big ? small : ''
  return (
    <span className="hw-st-pw" aria-hidden="true">
      {src ? (
        <img
          key={src}
          className="hw-st-pic"
          src={src}
          alt=""
          height={PIC_PX}
          loading="lazy"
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

/** One Rising row at its rank: its uses this hour, and its rise (or, new to the top 10, its whole count). */
function riseRow(row: EmoteTrendRow, rank: number, windowLabel: string) {
  const { a } = row
  const field = splitFieldOf(a.prov)
  const provider = emoteFieldName(field, true)
  return (
    <li key={a.id}>
      <Link className="hw-st-r" to={emoteStripHref(a)} data-field={field}>
        <span className="hw-st-rk" aria-hidden="true">{rank}</span>
        <StripPic name={a.e.name} url={a.e.imageUrl} />
        <span className="hw-st-nm" aria-hidden="true">{a.e.name}<small>{provider}</small></span>
        <span className="hw-st-v" aria-hidden="true"><i className="hv5-gr-sw" />{formatHubInt(a.c1h)}</span>
        <span className="hw-st-c hw-st-up" aria-hidden="true">{trendRowFigure(row).uses}</span>
        <span className="hv5-vh">
          {`${rank}. ${a.e.name}, ${provider}, at least ${formatHubInt(a.c1h)} uses in the last hour, ${trendRowWords(row, windowLabel)}. Opens it on the Emotes page.`}
        </span>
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
  const total = useMemo(() => emoteStripTotal(data), [data])
  const providers = useMemo(() => emoteStripProviders(data), [data])
  const trends = useMemo(() => emoteTrends(data), [data])
  const rising = trends.rising.slice(0, EMOTE_STRIP_COUNT)
  const riseUp = rising.filter((r) => !r.a.isNew)
  const riseNew = rising.filter((r) => r.a.isNew)
  const [picked, setPicked] = useState<Mode>('top')
  const mode: Mode = trends.available ? picked : 'top'
  const when = emoteStripWindow(data)
  const span = data?.paceOk ? 'the last hour' : `the last ${data?.windowLabel ?? 'window'}`
  const distinct = emoteStripDistinct(data)
  const shareOf = (n: number) => (total > 0 ? emoteSharePct((n / total) * 100) : '0%')
  return (
    <section id="emotes" className="hv5-sec hw-strip" aria-labelledby={H_ID} aria-busy={loading || undefined} data-hub-emote-strip="">
      <div className="hv5-rh">
        {/* a range of days with no hour to tell apart is not "right now" */}
        <h2 id={H_ID}>{!data || data.paceOk || data.t1 - data.t0 <= 60 * 60_000 ? 'Emotes right now' : 'Top emotes'}</h2>
        {items.length ? <HubToggletip tip={trends.available ? `${EMOTE_STRIP_TIP} ${EMOTE_STRIP_TIP_RISE}` : EMOTE_STRIP_TIP} label="About these emotes" /> : null}
        {/* the shares below are of counted uses (each interval's top 10), not every use: the header says so once (call 3B) */}
        <span className="hw-st-meta">{items.length ? `${when} · ${formatHubInt(distinct)} ${distinct === 1 ? 'emote' : 'emotes'} · % of counted uses` : when}</span>
        <span className="hv5-end"><Link className="hv5-mo-all" to={EMOTES_PATH}>Open the Emotes page →</Link></span>
      </div>
      {items.length && data ? (
        <>
          {/* one bar of the providers' shares, then its key (the bar's words are the key's) */}
          <div className="hv5-gs hw-st-bar" aria-hidden="true">
            {providers.filter((p) => p.w > 0).map((p) => <i key={p.field} data-field={p.field} style={{ flexGrow: p.w }} />)}
          </div>
          <ul className="hw-st-key" aria-label={`Uses by provider, ${when.toLowerCase()}`}>
            {providers.map((p) => (
              <li key={p.field} data-field={p.field}>{p.name} <b>{p.text === PROVIDER_NOT_COUNTED
                ? <><span aria-hidden="true">{p.text}</span><span className="hv5-vh">none in a top 10</span></>
                : p.text}</b></li>
            ))}
          </ul>
          {trends.available ? (
            <div className="hv5-seg hw-st-seg" role="group" aria-label="Which emotes">
              <button type="button" aria-pressed={mode === 'top'} onClick={() => setPicked('top')}>Most used</button>
              <button type="button" aria-pressed={mode === 'rise'} onClick={() => setPicked('rise')}>Rising</button>
            </div>
          ) : null}
          {mode === 'top' ? (
            <ol className="hw-st-rows" data-mode="top" aria-label={`Most used, ${when.toLowerCase()}`}>
              {items.map(({ a, count, field }, i) => {
                const provider = emoteFieldName(field, true)
                const share = shareOf(count)
                return (
                  <li key={a.id}>
                    <Link className="hw-st-r" to={emoteStripHref(a)} data-field={field}>
                      <span className="hw-st-rk" aria-hidden="true">{i + 1}</span>
                      <StripPic name={a.e.name} url={a.e.imageUrl} />
                      <span className="hw-st-nm" aria-hidden="true">{a.e.name}<small>{provider}</small></span>
                      <span className="hw-st-v" aria-hidden="true"><i className="hv5-gr-sw" />{share}</span>
                      <span className="hw-st-c" aria-hidden="true">{`${formatHubInt(count)} uses`}</span>
                      <span className="hv5-vh">
                        {`${i + 1}. ${a.e.name}, ${provider}, ${share} of counted uses, at least ${formatHubInt(count)} counted uses in ${span}. Opens it on the Emotes page.`}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ol>
          ) : rising.length ? (
            // measured rises, then the emotes new to the top 10 under a thin label, ranks running on (board call 38);
            // Rising has at most six rows, so the label still fits the eight rows' box and the foot stays put
            <div className="hw-st-rows" data-mode="rise">
              {riseUp.length ? (
                <ol aria-label="Rising in the last hour">{riseUp.map((row, i) => riseRow(row, i + 1, data.windowLabel))}</ol>
              ) : null}
              {riseNew.length ? (
                <>
                  <p id={NEW_ID} className="hw-st-sub">{TREND_NEW_LABEL}</p>
                  <ol start={riseUp.length + 1} aria-labelledby={NEW_ID}>
                    {riseNew.map((row, i) => riseRow(row, riseUp.length + i + 1, data.windowLabel))}
                  </ol>
                </>
              ) : null}
            </div>
          ) : (
            <p className="hw-st-q hw-st-none">{EMOTE_STRIP_NO_RISE}</p>
          )}
        </>
      ) : loading ? (
        <div className="hw-st-wait" aria-hidden="true" />
      ) : (
        <p className="hw-st-q">{unavailable ? EMOTE_STRIP_NONE : EMOTE_STRIP_EMPTY}</p>
      )}
    </section>
  )
}
