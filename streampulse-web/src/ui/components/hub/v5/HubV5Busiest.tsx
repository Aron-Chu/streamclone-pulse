/**
 * Busiest now (R5-1, the round-5 Strip; mockup busiest-variants.js Strip +
 * Carousel): the 12 chattiest channels of the shared 5-minute window, whole
 * tiles across the main column with no edge fades (2B, 11-22), ‹ › in the
 * header, no auto-advance and one roving tab stop (arrow keys, Home, End). An up/down wheel over the strip
 * moves it one tile per notch; at either end the page scrolls as usual.
 * Pictures (mockup §5, Aron 10-31; 11-22): each tile shows Twitch's live
 * picture over its face tile, whatever the numbers' basis. The picture is
 * checked against Twitch's offline picture and says nothing about our counts.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { liveNowPreviewUrl } from '../../../../../../packages/analytics-console/src/components/analytics/LiveNowTile.tsx'
import { isTwitchOfflinePreview } from '../../../../../../packages/analytics-console/src/utils/twitchBoxArt.ts'
import { KICK_PAGES_LIVE } from '../../../../lib/hubBusiest'
import type { HubLiveChannel } from '../../../../lib/publicHub'
import { twitchProfileImageRendition } from '../../../../lib/twitchProfileImage'
import { ResilientImage } from '../../ResilientImage'
import { HubToggletip } from '../d3/HubToggletip'
import { rankKickBusiest } from '../../../../lib/hubBusiest'
import { HubV5Icon } from './HubV5Icon'
import { channelVs, HUB_BUSIEST_COUNT, HUB_CHAT_COUNTS_DOWN, HUB_COUNTS_DOWN_AVG, HUB_COUNTS_DOWN_REST, KICK_AND_TWITCH_APART, KICK_AVERAGE_TIP, busiestAria, busiestCue, busiestTip, formatHubInt, hubAvatarTone, hubChatBasis, hubClock, hubCountsPartial, hubSavedClock, hubMonogram, rankBusiest, screenerDown, screenerFailedCount, type HubBusiestRow, type HubBusiestSet } from './hubV5Model'
import type { HubPlatform } from './useHubPlatform'
import { useHubStrip } from './useHubStrip'

const H_ID = 'hv5-busy-h'
const TRACK_ID = 'hv5-busy-track'
/** With Kick rows, a Twitch strip and a Kick strip (board pick 2C, 8 Dec), each with its own ids. */
const PLATFORM_ROWS = {
  twitch: { h: 'hv5-busy-tw-h', track: 'hv5-busy-tw-track', mark: 't', name: 'Twitch' },
  kick: { h: 'hv5-busy-kk-h', track: 'hv5-busy-kk-track', mark: 'k', name: 'Kick' },
} as const
type PlatformMark = 't' | 'k'
/** A tile's face is about half the picture's height, so it asks for Twitch's 150 px rendition; the original is the fallback. */
const FACE_RENDITION = 150
/** The caption's small face is 28–36 px. */
const SMALL_FACE_RENDITION = 70

/** A phone's tile is about 175 px wide, so 440 is enough there at any pixel ratio. */
const PHONE = '(max-width: 719px)'
/** Twitch's live picture size: 440×248, or 640×360 at a pixel ratio of 2 or more on a wider screen (mockup build note, 10-15). */
const livePictureSize = (): readonly [number, number] =>
  typeof window !== 'undefined' && window.devicePixelRatio >= 2 && !window.matchMedia?.(PHONE).matches ? [640, 360] : [440, 248]
/** The strip's first tiles, on every screen at once: their live pictures come before the faces and the other tiles'. */
const FIRST_TILES = 2
const HIGH = { fetchpriority: 'high' }
const LOW = { fetchpriority: 'low' }

/**
 * Kick's live picture is one fixed address that answers 400 to any query, so the 5-minute bucket goes after a #, which is
 * never sent: a new bucket asks again, and Kick's own 60-second cache life decides whether that reaches Kick.
 */
const kickLivePicture = (url: string | undefined, nowMs: number): string | null =>
  url ? `${url}#${Math.floor(nowMs / 300_000)}` : null

/** Only a real rise is said on a tile; the rest stay quiet. */
const SAYS_USUAL = 1.25
/** "12.3K", "1.2M" for the picture's watching line. */
const short = (n: number) => (n >= 999_500 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '')}K` : formatHubInt(n))

/** The platform chip (board pick 1B): T on Twitch's purple, K on Kick's green, only while the hub shows both. */
function PlatformChip({ mark, small = false }: { mark: PlatformMark; small?: boolean }) {
  return <i className={`hv5-pchip hv5-pchip-${mark}${small ? ' sm' : ''}`} aria-hidden="true">{mark === 'k' ? 'K' : 'T'}</i>
}

/** The caption's small face, with the chip on it when the tile has one. */
function SmallFaceMark({ mark, children }: { mark?: PlatformMark; children: ReactNode }) {
  return mark ? <span className="hv5-bzv-avw">{children}<PlatformChip mark={mark} small /></span> : <>{children}</>
}

/**
 * One tile. Twitch's live picture covers the face tile once it has loaded
 * and proven not to be Twitch's offline picture (an offline channel's URL answers with that picture, not an error).
 * The URL moves to a new 5-minute bucket (`liveNowPreviewUrl`, as the stream page's Live now tile), and the last
 * proven picture stays up while the next one is checked under it, fully drawn, so the swap never shows the face.
 * A failed or offline picture drops back to the face tile until the next bucket, and a check that ends after its
 * bucket has passed changes nothing. Under the picture (Hub parts, 30 Dec) the caption has the channel's face, or its
 * initials, then the name, the game and chat a minute, with "1.8× usual" (`vs`) only on a real rise. A Kick tile is
 * the same, once the server sends Kick's picture and face; until then the Kick row is `KickLine`. Your follows uses it
 * too: a row with no chat rate Busiest now would count shows its viewers.
 */
export function BusiestTile({ row, total, tab, nowMs, mark, first = false, vs, onPicture }: { row: HubBusiestRow; vs?: number | null; total: number; tab: boolean; nowMs: number; mark?: PlatformMark; first?: boolean; onPicture?: () => void }) {
  const [width, height] = livePictureSize()
  const kick = row.platform === 'kick'
  const src = kick ? kickLivePicture(row.picture, nowMs) : liveNowPreviewUrl(row.login, nowMs, width, height)
  const [shown, setShown] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [failedSmallFace, setFailedSmallFace] = useState<string | null>(null)
  const current = useRef(src)
  // a layout effect, so the new picture's load (a later task) never finds the old URL here and drops its check
  useLayoutEffect(() => { current.current = src }, [src])
  useEffect(() => {
    if (!src) setShown(null)
  }, [src])
  const settle = (pic: string, ok: boolean) => {
    if (current.current !== pic) return
    onPicture?.()
    setShown(ok ? pic : null)
    if (!ok) setFailed(pic)
  }
  const visible = src != null ? shown : null
  const checking = src != null && src !== shown && src !== failed ? src : null
  const watching = row.viewers ? `${short(row.viewers)} watching` : null
  const body = (
    <>
      <span className="hp-pic">
      <span className="hv5-bzv-face" style={{ background: `radial-gradient(120% 90% at 50% 40%, ${hubAvatarTone(row.login)} 0%, #101012 100%)` }}>
        <ResilientImage
          className="hv5-bzv-fa"
          /* a live picture covers it: the small file the caption already loads is enough */
          src={twitchProfileImageRendition(row.avatar, checking ?? visible ? SMALL_FACE_RENDITION : FACE_RENDITION)}
          fallbackSrc={row.avatar}
          fallback={<span className="hv5-bzv-fa hv5-bzv-fam" aria-hidden="true">{hubMonogram(row.displayName, row.login)}</span>}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          {...(src ? LOW : null)}
        />
      </span>
      {/* the next picture first, so it waits under the proven one; React 18 sets props in this order, so
          loading, fetchpriority, crossOrigin and referrerPolicy come before src (set after it, they restart the request,
          and Firefox ignores a late loading="lazy") */}
      {[checking, visible].map((pic) => pic && (
        <img
          key={pic}
          className="hv5-bzv-prev"
          alt=""
          width={width}
          height={height}
          decoding="async"
          loading={first ? 'eager' : 'lazy'}
          {...(first ? HIGH : null)}
          /* Twitch's is read for its offline picture, which needs this; Kick's refuses it */
          crossOrigin={kick ? undefined : 'anonymous'}
          referrerPolicy="no-referrer"
          src={pic}
          data-shown={pic === visible ? '' : undefined}
          data-under={pic !== visible && visible != null ? '' : undefined}
          onLoad={pic === visible ? undefined : kick ? () => settle(pic, true) : (event) => {
            void isTwitchOfflinePreview(event.currentTarget)
              .then((offline) => settle(pic, !offline))
              .catch(() => settle(pic, true))
          }}
          onError={() => settle(pic, false)}
        />
      ))}
      {watching && !row.viewersOnly ? <span className="hp-watch" aria-hidden="true">{watching}</span> : null}
      </span>
      <span className="hp-cap" aria-hidden="true">
        <span className="hp-face">
          {/* initials carry no chip: it would cover them, and the strip's line names the site */}
          <SmallFaceMark mark={row.avatar && failedSmallFace !== row.avatar ? mark : undefined}>
            {row.avatar && failedSmallFace !== row.avatar ? (
              <ResilientImage
                className="hv5-bzv-av"
                src={twitchProfileImageRendition(row.avatar, SMALL_FACE_RENDITION)}
                fallbackSrc={row.avatar}
                fallback={null}
                onError={() => setFailedSmallFace(row.avatar)}
                alt=""
                width={36}
                height={36}
                decoding="async"
                referrerPolicy="no-referrer"
              />
            ) : <span className="hp-mono" style={{ background: hubAvatarTone(row.login) }}>{hubMonogram(row.displayName, row.login)}</span>}
          </SmallFaceMark>
        </span>
        <span className="hp-nm" title={row.displayName}>{row.displayName}</span>
        <span className="hp-gm" title={row.category || undefined}>{row.category || (kick ? 'Kick' : 'No category')}</span>
        <span className="hp-n">
          <b>{row.fig}</b> {row.viewersOnly ? (row.viewers === 1 ? 'viewer' : 'viewers') : 'chat/min'}
          {vs != null && vs >= SAYS_USUAL ? <em>{vs.toFixed(1)}× usual</em> : null}
        </span>
      </span>
      {/* Its words for screen readers, in place of an aria-label the tile's own text would not match (WCAG 2.5.3). */}
      <span className="hv5-vh">{busiestAria(row, total, !!visible)}</span>
    </>
  )
  // a Kick tile links nowhere until the /kick pages exist (KICK_PAGES_LIVE)
  return row.platform === 'kick' && !KICK_PAGES_LIVE
    ? <div className="hp-tile hv5-bzc-c" data-kick="" data-nolink="">{body}</div>
    : <Link className="hp-tile hv5-bzc-c" data-kick={kick ? '' : undefined} to={row.href} tabIndex={tab ? 0 : -1}>{body}</Link>
}

/**
 * Kick's channels as one line of names and chat a minute, for a Kick row that was sent no picture and no face: all the
 * server sends today (Aron's pick "Line", 1 Jan). The CSS shows the first six, as many as one line holds (four on a
 * phone), so a re-rank never moves the page under it; `all`, for Kick alone, shows every one. The names link once the
 * /kick pages exist.
 */
function KickLine({ rows, all, labelledBy }: { rows: readonly HubBusiestRow[]; all: boolean; labelledBy: string }) {
  return (
    <ol className="hp-line" data-all={all ? '' : undefined} aria-labelledby={labelledBy}>
      {rows.map((row) => (
        <li key={row.login} data-rank={row.rank} data-login={row.login}>
          <span className="hp-line-r" aria-hidden="true">{row.rank}</span>
          {KICK_PAGES_LIVE
            ? <Link className="hp-nm" to={row.href} title={row.displayName}>{row.displayName}</Link>
            : <span className="hp-nm" aria-hidden="true" title={row.displayName}>{row.displayName}</span>}
          <b aria-hidden="true">{row.fig}</b>
          <span className="hp-line-u" aria-hidden="true">chat/min</span>
          <span className="hv5-vh">{busiestAria(row, rows.length)}</span>
        </li>
      ))}
    </ol>
  )
}

/** A strip's cue as the section's header draws it: the recent average, else Live or Not updated since; none without a window. */
function busiestCueOf(set: HubBusiestSet, nowMs: number): { key: string; cue: 'live' | 'stale'; text: string } | null {
  if (set.kickAverage) return { key: 'kick-average', cue: 'stale', text: 'Recent average, up to 35 min' }
  if (set.basis === 'avg_35') return { key: 'avg', cue: 'stale', text: '5-min counts unavailable' }
  if (!Number.isFinite(set.windowEnd)) return null
  return busiestCue(set, nowMs) === 'live'
    ? { key: 'live', cue: 'live', text: 'Live' }
    : { key: `stale ${set.windowEnd}`, cue: 'stale', text: `Not updated since ${hubClock(set.windowEnd)}` }
}

/**
 * One platform's strip in the two-strip view (board pick 2C): a line with the platform, the channels tracked, a link
 * to all of them and its own ‹ ›, then today's strip with its own ids. Each tile carries its platform's chip.
 * `alone`: the switch shows this platform only.
 */
function BusiestPlatformRow({ which, set, head, pool, nowMs, none, apart = false, alone = false, vsOf, onPicture }: { vsOf?: ReadonlyMap<string, number | null>; which: keyof typeof PLATFORM_ROWS; set: HubBusiestSet; head: string; pool: number; nowMs: number; none: string; apart?: boolean; alone?: boolean; onPicture?: () => void }) {
  const ids = PLATFORM_ROWS[which]
  const rows = set.rows
  const N = rows.length
  const [held, setHeld] = useState(false)
  // one picture or face is enough for tiles, and once they have shown they stay, so the row keeps its height
  const line = which === 'kick' && N > 0 && !held && !rows.some((row) => row.picture || row.avatar)
  if (N && !line && !held) setHeld(true)
  const { trackRef, pos, prevOff, nextOff, more, rove, page, onTrackKeyDown } = useHubStrip(line ? 0 : N, line ? '' : rows.map((row) => row.login).join(' '))
  // The section's cue speaks for the strip it was read from; a strip whose freshness or basis differs says its own.
  const own = busiestCueOf(set, nowMs)
  const showOwn = own != null && own.key !== head
  // `apart`: the two strips cover different times, so Twitch's line names its 5 minutes, as Kick's names its average
  const period = !apart || which === 'kick' || !own ? '' : own.cue === 'live' ? ' · last 5 min' : ' · 5-min counts'
  const all = (
    <>
      <span className="hv5-bzp-lg">All {ids.name} channels</span>
      <span className="hv5-bzp-sm" aria-hidden="true">See all</span>
    </>
  )
  return (
    <div className="hv5-bzp-row" data-platform={which} data-period={showOwn && (apart || set.kickAverage) ? '' : undefined}>
      <div className="hv5-bzp-sh">
        <h3 id={ids.h} className="hv5-bzp-pl"><i className={`hv5-pdot hv5-pdot-${ids.mark}`} aria-hidden="true" />{ids.name}</h3>
        {pool > 0 ? <small className="hv5-bzp-n"><b>{formatHubInt(pool)}</b> <span className="hv5-bzp-xl">channels </span>tracked</small> : null}
        {showOwn ? <span className="hv5-bzv-cue" data-cue={own.cue}><i aria-hidden="true" />{own.text}{period}</span> : null}
        {which === 'kick' && rows.some((r) => r.partlyCounted) ? <span className="hp-part">Some Kick messages may be missing from these counts</span> : null}
        {/* Twitch's channels are the Channels list below; Kick's are its own page (SEO plan, 8 Dec), linked once it exists */}
        {which === 'kick'
          ? KICK_PAGES_LIVE ? <Link className="hv5-bzp-all" to="/kick" aria-label="All Kick channels">{all}</Link> : null
          : <a className="hv5-bzp-all" href="#channels" aria-label="All Twitch channels">{all}</a>}
        {line ? null : N ? (
          <div className="hv5-bzc-pg">
            <span className="hv5-bzc-pos" aria-live="polite">{pos}</span>
            <button className="hv5-ib" type="button" aria-label={`Previous ${ids.name} channels`} aria-controls={ids.track} aria-disabled={prevOff} onClick={() => page(-1)}>
              <HubV5Icon name="left" />
            </button>
            <button className="hv5-ib" type="button" aria-label={`Next ${ids.name} channels`} aria-controls={ids.track} aria-disabled={nextOff} onClick={() => page(1)}>
              <HubV5Icon name="right" />
            </button>
          </div>
        ) : held ? (
          <div className="hv5-bzc-pg hv5-bzc-pg-wait" aria-hidden="true">
            <span className="hv5-bzc-pos" /><span className="hv5-ib" /><span className="hv5-ib" />
          </div>
        ) : null}
      </div>
      {line ? (
        <KickLine rows={rows} all={alone} labelledBy={`${H_ID} ${ids.h}`} />
      ) : N ? (
        <div className={`hv5-bzc-vp hv5-bzs-vp${more.l ? ' more-l' : ''}${more.r ? ' more-r' : ''}`}>
          <ol ref={trackRef} id={ids.track} className="hv5-bzc-track" aria-labelledby={`${H_ID} ${ids.h}`} onKeyDown={onTrackKeyDown}>
            {rows.map((row, i) => (
              <li key={row.login} className="hv5-bzc-it" data-rank={row.rank} data-login={row.login}>
                <BusiestTile row={row} total={N} tab={i === rove} nowMs={nowMs} mark={ids.mark} vs={vsOf?.get(row.login)} first={i < FIRST_TILES} onPicture={i < FIRST_TILES ? onPicture : undefined} />
              </li>
            ))}
          </ol>
        </div>
      ) : held ? (
        <div className="hv5-bzs-held" data-busiest-held="">{none}</div>
      ) : (
        <p className="hv5-bzv-none">{none}</p>
      )}
    </div>
  )
}

/**
 * `unavailable`: the hub request failed, so an empty list says so rather than that no channel qualifies (INT-02).
 * `windowKey`: the window of the hub answer on screen (the old one while a new range loads); on 30m and 24h a screener outage ranks by the recent average (up to 35 min) (candidate, 10-30).
 * `countsDown`: the page folded Picking up now and Where chat is for a counts outage (H1, 11-19), so this list says why, once.
 * `kick`: Kick's live rows. With none the section is today's one strip; with some it is a Twitch strip and a Kick
 * strip, and `platform` (the All / Twitch / Kick switch) shows one of them alone (board picks 1B 2C 3A, 8 Dec).
 * `tools`: the platform switch and Show my Twitch follows, at the header's end (Hub parts, 30 Dec).
 * `onPicture`: one of the first tiles' live pictures is up, or has turned out not to be there.
 */
export function HubV5Busiest({ live, kick, poolSize = 0, kickPoolSize = 0, platform = 'all', nowMs, loading = false, unavailable = false, windowKey, countsDown = false, tools, onPicture }: { live: readonly HubLiveChannel[]; tools?: ReactNode; kick?: readonly HubLiveChannel[]; poolSize?: number; kickPoolSize?: number; platform?: HubPlatform; nowMs: number; loading?: boolean; unavailable?: boolean; windowKey?: string; countsDown?: boolean; onPicture?: () => void }) {
  // Twitch's offline picture, which each live one is checked against, loads before the first check asks for it.
  useEffect(() => { isTwitchOfflinePreview.warm?.(...livePictureSize()) }, [])
  const twitchSet = useMemo(() => rankBusiest(live, HUB_BUSIEST_COUNT, hubChatBasis(live, windowKey)), [live, windowKey])
  const kickSet = useMemo(() => (kick?.length ? rankKickBusiest(kick) : null), [kick])
  const split = kickSet != null
  const showTwitch = !split || platform !== 'kick'
  const showKick = split && platform !== 'twitch'
  // the header speaks for the strip on screen: Kick's alone, else Twitch's (as before Kick)
  const set = kickSet && !showTwitch ? kickSet : twitchSet
  // the recent average is never "Live" (candidate, 10-30)
  const avg = set.basis === 'avg_35'
  const cue = busiestCue(set, nowMs)
  // Twitch's 5 minutes over Kick's average: the header speaks for neither, and each strip's line names its own time
  const apart = showTwitch && showKick && !!kickSet?.kickAverage && !avg
  const head = apart ? '' : busiestCueOf(set, nowMs)?.key ?? ''
  // Count the full shared window before the tile limit. A 4-of-5 row is not a read failure.
  const ranked = twitchSet.eligible - twitchSet.otherWindow
  const limited = showTwitch && !avg && !countsDown && ranked > 0 && 2 * ranked < twitchSet.synced
  const rows = twitchSet.rows
  // each channel's chat against its own usual, as the Channels list has it
  const vsOf = useMemo(() => new Map(live.map((c) => { const v = channelVs(c); return [c.login, 'x' in v ? v.x : null] as const })), [live])
  const N = rows.length
  // The one-strip track exists only without Kick rows. While the two strips show, the hook counts none, so when
  // Kick rows leave the count changes and it binds to the new track, even if Twitch's count is the same (CodeRabbit).
  const { trackRef, pos, prevOff, nextOff, more, rove, page, onTrackKeyDown } = useHubStrip(split ? 0 : N, split ? '' : rows.map((row) => row.login).join(' '))

  const hasWindow = Number.isFinite(set.windowEnd)
  // first load: the (i) and a "Live" cue keep their room, hidden, so the line beside them does not move when they arrive
  const headWait = loading && !N && !hasWindow && !avg
  // Once tiles have shown, a poll that finds none keeps their box (and the pager's room), with its line in it, until
  // they come back: on live data it flipped between 173 and 64 px twice in two minutes, moving the graph and wire under
  // it 109 px each time (board call 44).
  const [held, setHeld] = useState(false)
  if (N && !held) setHeld(true)
  // our 5-minute read failed, not the channels: say so rather than blame their windows (fix, 10-30)
  const twitchNone = unavailable ? 'Unavailable right now.' : screenerDown(live) ? (countsDown ? `${HUB_CHAT_COUNTS_DOWN} ${HUB_COUNTS_DOWN_REST}` : HUB_CHAT_COUNTS_DOWN) : 'No synced channel has a full 5-minute window right now.'
  const none = <p className="hv5-bzv-none">{twitchNone}</p>

  return (
    <section id="busiest" className="hv5-sec hv5-busiest hp-busy" aria-labelledby={H_ID} data-cue={hasWindow ? cue : avg ? 'stale' : undefined} data-platforms={split ? 'twitch kick' : undefined}>
      <div className="hv5-bzv-in">
        <header className="hv5-bzv-rh">
          <h2 id={H_ID}>Busiest now</h2>
          {hasWindow || avg || apart ? <HubToggletip tip={<span className="hv5-pre">{[
            // with no Twitch window there is no Twitch number to compare
            apart && hasWindow ? KICK_AND_TWITCH_APART : null,
            set.kickAverage || !(hasWindow || avg) ? null : busiestTip(set, cue, showKick && !!kickSet?.kickAverage),
            showKick && kickSet?.kickAverage ? KICK_AVERAGE_TIP : null,
          ].filter(Boolean).join('\n\n')}</span>} label="About Busiest now" /> : null}
          {set.kickAverage || apart ? null : avg ? (
            <span className="hv5-bzv-cue" data-cue="stale">
              <i aria-hidden="true" />
              5-min counts unavailable
            </span>
          ) : hasWindow ? (
            <span className="hv5-bzv-cue" data-cue={cue}>
              <i aria-hidden="true" />
              {cue === 'live' ? 'Live' : `Not updated since ${hubClock(set.windowEnd)}`}
            </span>
          ) : headWait ? (
            <>
              <span className="hub-tip" data-wait="" aria-hidden="true" />
              <span className="hv5-bzv-cue" data-cue="live" data-wait="" aria-hidden="true">
                <i />
                Live
              </span>
            </>
          ) : null}
          {/* past the live rule the line names its window's end, never "last 5 min" (14 Dec, call 4A) */}
          <p className="hv5-bzv-meta">{apart ? 'Chat messages per minute' : set.kickAverage ? 'Chat messages per minute · recent average, up to 35 min' : avg ? 'Chat messages per minute · recent average' : hasWindow && cue === 'stale' ? `Chat messages per minute · 5 min to ${hubSavedClock(set.windowEnd, nowMs)}` : 'Chat messages per minute · last 5 min'}</p>
          {tools ? <span className="hp-tools">{tools}</span> : null}
          {/* two strips page on their own lines */}
          {split ? null : N ? (
            <div className="hv5-bzc-pg">
              <span className="hv5-bzc-pos" aria-live="polite">{pos}</span>
              <button className="hv5-ib" type="button" aria-label="Previous channels" aria-controls={TRACK_ID} aria-disabled={prevOff} onClick={() => page(-1)}>
                <HubV5Icon name="left" />
              </button>
              <button className="hv5-ib" type="button" aria-label="Next channels" aria-controls={TRACK_ID} aria-disabled={nextOff} onClick={() => page(1)}>
                <HubV5Icon name="right" />
              </button>
            </div>
          ) : loading || held ? (
            // the pager's room while the tiles load, or are away: on a phone it takes its own row
            <div className="hv5-bzc-pg hv5-bzc-pg-wait" aria-hidden="true">
              <span className="hv5-bzc-pos" />
              <span className="hv5-ib" />
              <span className="hv5-ib" />
            </div>
          ) : null}
        </header>
        {split ? (
          <>
            {showTwitch ? <BusiestPlatformRow vsOf={vsOf} which="twitch" set={twitchSet} head={head} pool={poolSize} nowMs={nowMs} none={twitchNone} apart={apart} onPicture={onPicture} /> : null}
            {showKick && kickSet ? <BusiestPlatformRow which="kick" alone={!showTwitch} set={kickSet} head={head} pool={kickPoolSize} nowMs={nowMs} none="No recent Kick chat counts available." /> : null}
          </>
        ) : N ? (
          // keyed, so the tiles' frame is a new element and not the placeholder moved up 4 px (a layout shift)
          <div key="strip" className={`hv5-bzc-vp hv5-bzs-vp${more.l ? ' more-l' : ''}${more.r ? ' more-r' : ''}`}>
            <ol ref={trackRef} id={TRACK_ID} className="hv5-bzc-track" aria-labelledby={H_ID} onKeyDown={onTrackKeyDown}>
              {rows.map((row, i) => (
                <li key={row.login} className="hv5-bzc-it" data-rank={row.rank} data-login={row.login}>
                  <BusiestTile row={row} total={N} tab={i === rove} nowMs={nowMs} vs={vsOf.get(row.login)} first={i < FIRST_TILES} onPicture={i < FIRST_TILES ? onPicture : undefined} />
                </li>
              ))}
            </ol>
          </div>
        ) : held ? (
          <div key="held" className="hv5-bzs-held" data-busiest-held="">{loading ? null : none}</div>
        ) : loading ? (
          <div key="wait" className="hv5-bzs-wait" aria-hidden="true" />
        ) : none}
        {limited ? <p className="hv5-bzv-down" data-ranking-coverage="">
          Only {formatHubInt(ranked)} of {formatHubInt(twitchSet.synced)} synced Twitch channels had chat counts for the same full 5 minutes.
        </p> : null}
        {/* tiles on the 5-minute basis mean some counts loaded: say how many did not, never "unavailable" above counts (4 Dec) */}
        {N && countsDown && showTwitch ? <p className="hv5-bzv-down" data-counts-down="">{avg ? HUB_COUNTS_DOWN_AVG : hubCountsPartial(screenerFailedCount(live), live.length)}</p> : null}
      </div>
    </section>
  )
}
