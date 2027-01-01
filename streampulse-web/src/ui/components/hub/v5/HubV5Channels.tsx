/**
 * Channels (sides 2, 1 Jan 2027): every live channel as a row with its live picture, its game, who is watching and its
 * chat a minute. Three columns of rows on a wide window, two on a smaller one, one on a tablet or phone (hub-parts.css);
 * page numbers under them (31 Dec, pick 6A), a filter field, the game chip from Where chat is, and a switch: Most
 * watched, Most chat, or Picking up, which is the backend's trendPct and leads the row with that change. A dash means
 * not measured, with the reason for screen readers and on hover.
 *
 * The row is a link to the stream page. Its arrow opens the stream's last 30 minutes under it, across every column
 * (HubV5ChannelMinutes), read once per open; the open row travels with its channel through a sort.
 *
 * Rows slide on refresh (3A, Aron 11-22): when a new read lands with the same filter, game, sort and range, a row that
 * changed place slides from its old place to its new one in 240 ms (FLIP: only its transform moves), a row new to the
 * page fades in, and a changed figure fades in. Nothing counts up. The switch's sorts slide in 620 ms. Filtering,
 * paging, a range switch, the first rows and reduced motion snap.
 *
 * "+93%" beside a name marks a channel the backend picked as climbing (hubV5FeedModel feedClimbing).
 */
import { forwardRef, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { liveNowPreviewUrl } from '../../../../../../packages/analytics-console/src/components/analytics/LiveNowTile.tsx'
import { isTwitchOfflinePreview } from '../../../../../../packages/analytics-console/src/utils/twitchBoxArt.ts'
import type { HubLiveChannel } from '../../../../lib/publicHub'
import { fetchPortalStreamMinutes } from '../../../../lib/figmaSessionAnalytics'
import { useMatchMedia } from '../../../hooks/useMatchMedia'
import { HubToggletip } from '../d3/HubToggletip'
import { HubV5Avatar, HubV5Dash } from './HubV5Avatar'
import { HubV5ChannelMinutes, type ChannelMinutesState } from './HubV5ChannelMinutes'
import { channelMinutesFrom } from './hubV5ChannelMinutesModel'
import { HubV5Icon } from './HubV5Icon'
import { feedPct, type FeedClimbRow } from './hubV5FeedModel'
import {
  HUB_CHANNEL_CHIPS,
  HUB_CHANNELS_PER_PAGE,
  HUB_TREND_COVERS,
  channelChat,
  channelChatWhy,
  channelHref,
  channelRows,
  channelTrend,
  channelTrendWhy,
  channelsTip,
  formatHubInt,
  formatHubRate,
  formatHubShort,
  formatHubTrend,
  hubChannelPages,
  hubChatBasis,
  hubSavedAt,
  hubTrendWords,
  isHubTrendUp,
  type HubChannelSort,
} from './hubV5Model'
import { savesData } from './hubV5Pictures'

/** Rows are in one column up to here, so a page of them is shorter; a phone's is shorter again. */
const ONE_COLUMN = '(max-width: 1099px)'
const PHONE = '(max-width: 719px)'

/**
 * Twitch's live picture over the channel's face, once it has loaded and proven not to be Twitch's offline picture. Its
 * address moves on every 5 minutes; the browser keeps the last one up until the next has loaded.
 */
function RowPicture({ login, at }: { login: string; at: number }) {
  const src = liveNowPreviewUrl(login, at, 320, 180)
  const [shown, setShown] = useState(false)
  if (!src) return null
  return (
    <img
      alt=""
      width={320}
      height={180}
      decoding="async"
      loading="lazy"
      {...{ fetchpriority: 'low' }}
      crossOrigin="anonymous"
      referrerPolicy="no-referrer"
      src={src}
      data-shown={shown ? '' : undefined}
      onLoad={(event) => {
        void isTwitchOfflinePreview(event.currentTarget)
          .then((offline) => setShown(!offline))
          .catch(() => setShown(true))
      }}
      onError={() => setShown(false)}
    />
  )
}

/** The open row's id, for the arrow's aria-controls. */
const openId = (login: string) => `hv5-ch5-open-${login}`

export interface HubV5ChannelsProps {
  live: readonly HubLiveChannel[]
  poolSize: number
  /** The hub request failed: no count, and the empty table says so (INT-02). */
  unavailable?: boolean
  /** The first hub reply has not landed: no count and no empty line yet. */
  loading?: boolean
  /** When the saved copy on screen was saved (S1, 10-28): the live count includes the time. */
  savedAt?: number | null
  /** The live numbers are past the 3-minute rule (14 Dec, call 4A): the count names their minute, "Showing 212 as of 4:39 PM". */
  staleAt?: string
  /** The page's clock, for the saved time's day. */
  nowMs?: number
  /** The game picked in Where chat is, or null. */
  game: string | null
  onClearGame: () => void
  /** The window of the hub answer on screen (the old one while a new range loads); on 30m and 24h a screener outage fills chat a minute with the recent average (up to 35 min) (candidate, 10-30). */
  windowKey?: string
  /** The live pictures' clock: a time that moves every 5 minutes. */
  picturesAt?: number
  /** The backend's climbing picks on screen (the rail's Climbing list); each shows "+93%" beside its name. */
  climbing?: readonly FeedClimbRow[]
  /** The history entry the Hub is on: Back to it opens the page, sort and filter the reader left. */
  placeKey?: string
}

/** What the reader had on screen, kept for each Hub history entry: Back from a stream page opens the same page of the list. */
interface ChannelsPlace { page: number; q: string; game: string | null; sort: HubChannelSort }
const places = new Map<string, ChannelsPlace>()

const climbWords = (pct: number) => `, ${Math.round(pct)}% busier than the 5 minutes before`

// The public prerender renders the hub with no window.
const calm = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const SLIDE: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
/** The switch's sort (board C1): the rows slide to their new places. */
const CHIP_SLIDE: KeyframeAnimationOptions = { duration: 620, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
const FADE_ROW: KeyframeAnimationOptions = { duration: 200, easing: 'ease-out' }
const FADE_FIG: KeyframeAnimationOptions = { duration: 180, easing: 'ease-out' }
const fadeIn = (el: Element | null | undefined, timing: KeyframeAnimationOptions) => {
  el?.animate?.([{ opacity: 0 }, { opacity: 1 }], timing)
}

/** Where a row sits in the list. */
type Spot = readonly [number, number]
const spotOf = (el: HTMLElement): Spot => [el.offsetLeft, el.offsetTop]
function slide(el: HTMLElement, from: Spot, timing: KeyframeAnimationOptions) {
  const dx = from[0] - el.offsetLeft
  const dy = from[1] - el.offsetTop
  if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) el.animate?.([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], timing)
}

/** What the list showed, to tell a refresh from any other change: its rows in order and their figures. */
interface ShownRows {
  live: readonly HubLiveChannel[]
  view: string
  order: string[]
  figs: Map<string, readonly [string, string]>
}

export const HubV5Channels = forwardRef<HTMLElement, HubV5ChannelsProps>(function HubV5Channels({ live, poolSize, unavailable = false, loading = false, savedAt = null, staleAt, nowMs, game, onClearGame, windowKey, picturesAt, climbing, placeKey }, ref) {
  const [was] = useState(() => (placeKey ? places.get(placeKey) : undefined))
  const [q, setQ] = useState(was?.q ?? '')
  const [sort, setSort] = useState<HubChannelSort>(was?.sort ?? 'viewers')
  const [page, setPage] = useState(was && was.game === game ? was.page : 1)
  // said after a page change; the count beside the numbers moves with every read, so it is not announced
  const [pageSaid, setPageSaid] = useState('')
  const sectionRef = useRef<HTMLElement | null>(null)
  const filterRef = useRef<HTMLInputElement>(null)
  const headRef = useRef<HTMLHeadingElement>(null)
  // C1: the open row (one channel or none) and its one read of the stream's minutes, numbered per open.
  const [open, setOpen] = useState<{ login: string; streamId: string | null; n: number } | null>(null)
  const [read, setRead] = useState<{ n: number; state: ChannelMinutesState } | null>(null)
  const opens = useRef(0)
  // Where each row sat before the switch's sort, so the rows slide to their new places.
  const slideFrom = useRef<Map<string, Spot> | null>(null)
  const phone = useMatchMedia(PHONE)
  const oneColumn = useMatchMedia(ONE_COLUMN)
  const PER = phone ? HUB_CHANNELS_PER_PAGE.phone : oneColumn ? HUB_CHANNELS_PER_PAGE.column : HUB_CHANNELS_PER_PAGE.wide
  const [pictures] = useState(() => typeof navigator !== 'undefined' && !savesData())
  const [openedAt] = useState(() => Date.now())

  // One request per open, none while it stays open (no polling); a refresh of the hub never reads it again.
  useEffect(() => {
    if (!open?.streamId) return
    const { n, streamId } = open
    let current = true
    void fetchPortalStreamMinutes(streamId).then((reply) => {
      if (!current) return
      const minutes = reply ? channelMinutesFrom(reply) : null
      setRead({ n, state: !reply ? { status: 'error' } : minutes ? { status: 'ready', minutes, readAt: Date.now() } : { status: 'none' } })
    })
    return () => { current = false }
  }, [open])
  const readState: ChannelMinutesState = !open ? { status: 'loading' } : !open.streamId ? { status: 'unmatched' }
    : read?.n === open.n ? read.state : { status: 'loading' }
  // A row is open only for the stream it was opened on: a new stream on the same channel closes it.
  const isOpenRow = (c: HubLiveChannel) => open?.login === c.login && open.streamId === (c.streamId?.trim() || null)
  const toggle = (c: HubLiveChannel) => {
    if (isOpenRow(c)) setOpen(null)
    else setOpen({ login: c.login, streamId: c.streamId?.trim() || null, n: ++opens.current })
  }

  // A new game (or none) starts again at the first page.
  const pagedGame = useRef(game)
  useEffect(() => {
    if (pagedGame.current === game) return
    pagedGame.current = game
    setPage(1)
  }, [game])

  useEffect(() => {
    if (!placeKey) return
    places.delete(placeKey)
    places.set(placeKey, { page, q, game, sort })
    if (places.size > 40) places.delete(places.keys().next().value!)
  }, [placeKey, page, q, game, sort])

  const basis = useMemo(() => hubChatBasis(live, windowKey), [live, windowKey])
  const rows = useMemo(() => channelRows(live, { q, game, sort, dir: -1, basis }), [live, q, game, sort, basis])
  const pages = Math.max(1, Math.ceil(rows.length / PER))
  // a shorter list ends on its own last page
  const at = Math.min(page, pages)
  const first = (at - 1) * PER
  const visible = rows.slice(first, first + PER)
  const climbBy = useMemo(() => new Map((climbing ?? []).map((x) => [x.login, x.pct])), [climbing])

  // 3A: after every commit, note what the list shows; when only the read changed, slide the rows from where they were.
  // A row's old place is where the row now at its old index sits (rows are one size), so a resize between reads
  // never reads as a move.
  const listRef = useRef<HTMLOListElement>(null)
  const shownRef = useRef<ShownRows | null>(null)
  const view = `${q}|${game ?? ''}|${sort}|${basis}|${windowKey ?? ''}|${at}`
  useLayoutEffect(() => {
    const figs = new Map(visible.map((c) => {
      const chat = channelChat(c, basis)
      return [c.login, [formatHubShort(c.viewers), chat != null ? formatHubRate(chat) : '']] as const
    }))
    const prev = shownRef.current
    shownRef.current = { live, view, order: visible.map((c) => c.login), figs }
    const body = listRef.current
    if (!prev || !body || prev.live === live || prev.view !== view || !prev.order.length || calm()) return
    const items = Array.from(body.querySelectorAll<HTMLElement>('li[data-login]'))
    const was = new Map(prev.order.map((login, i) => [login, i]))
    items.forEach((li, i) => {
      const login = li.dataset.login ?? ''
      const j = was.get(login)
      if (j == null || j >= items.length) {
        fadeIn(li, FADE_ROW)
        return
      }
      if (j !== i) slide(li, spotOf(items[j]!), SLIDE)
      const before = prev.figs.get(login)
      const now = figs.get(login)
      if (before && now) {
        if (before[0] !== now[0]) fadeIn(li.querySelector('.hv5-ch5-vw'), FADE_FIG)
        if (before[1] !== now[1]) fadeIn(li.querySelector('.hv5-ch5-cv'), FADE_FIG)
      }
    })
  })

  // The switch sorts high to low; the rows (and an open row with its channel) slide to their new places.
  const onSort = (key: HubChannelSort) => {
    if (sort === key) return
    const body = listRef.current
    if (body && !calm()) slideFrom.current = new Map(Array.from(body.querySelectorAll<HTMLElement>('li[data-slide]')).map((li) => [li.dataset.slide ?? '', spotOf(li)]))
    setSort(key)
    setPage(1)
  }
  useLayoutEffect(() => {
    const from = slideFrom.current
    slideFrom.current = null
    const body = listRef.current
    if (!from || !body || calm()) return
    body.querySelectorAll<HTMLElement>('li[data-slide]').forEach((li) => {
      const was = from.get(li.dataset.slide ?? '')
      if (was) slide(li, was, CHIP_SLIDE)
      else fadeIn(li, FADE_ROW)
    })
  }, [sort])

  // A new page is read from its first row: the keyboard moves to the heading over the rows, and the heading comes into view.
  const onPage = (next: number) => {
    if (next < 1 || next > pages || next === at) return
    setPage(next)
    setPageSaid(`Page ${next} of ${pages}`)
    headRef.current?.focus({ preventScroll: true })
    sectionRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' })
  }

  // The empty list's way out: the filter text and the game both go, and typing can start again.
  const onClearFilter = () => {
    setQ('')
    setPage(1)
    if (game) onClearGame()
    filterRef.current?.focus()
  }

  const countLabel = (unavailable || loading) && !live.length ? ''
    : game || q
    ? `${formatHubInt(rows.length)} ${rows.length === 1 ? 'channel' : 'channels'}`
    : `Showing ${formatHubInt(live.length)}${savedAt == null && staleAt ? ` as of ${staleAt}` : ` live${savedAt != null ? ` ${hubSavedAt(savedAt, nowMs ?? Date.now())}` : ''}`}`

  return (
    <section
      id="channels"
      className="hv5-sec hv5-channels"
      aria-labelledby="hv5-cn-h"
      aria-busy={loading || undefined}
      ref={(el) => {
        sectionRef.current = el
        if (typeof ref === 'function') ref(el)
        else if (ref) ref.current = el
      }}
    >
      <div className="hv5-rh">
        <h2 id="hv5-cn-h" ref={headRef} tabIndex={-1}>Channels</h2>
        <HubToggletip tip={channelsTip(basis, sort)} label="About Channels" />
        <span className="hv5-meta" data-hv5-channel-count="">{countLabel}</span>
        {/* the recent average says so (candidate, 10-30) */}
        {basis === 'avg_35' ? <span className="hv5-meta" data-hv5-chat-basis="">Chat/min = recent average</span> : null}
        <span className="hv5-end hv5-ch5-tools">
          {game ? (
            <span className="hv5-chip" data-chip="game">
              {game}
              <button
                className="hv5-ib"
                type="button"
                aria-label={`Remove the ${game} filter`}
                onClick={() => {
                  onClearGame()
                  filterRef.current?.focus()
                }}
              >
                <HubV5Icon name="x" />
              </button>
            </span>
          ) : null}
          <label className="hv5-field hv5-ch5-f">
            <HubV5Icon name="search" />
            <input
              ref={filterRef}
              type="text"
              placeholder="Filter channels or games…"
              aria-label="Filter channels or games"
              autoComplete="off"
              value={q}
              onChange={(event) => {
                setQ(event.target.value.trim() ? event.target.value : '')
                setPage(1)
              }}
              // Escape clears a filter, like the clear button beside a search
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !q) return
                event.preventDefault()
                setQ('')
                setPage(1)
              }}
            />
          </label>
          <span className="hv5-seg hv5-ch5-seg" role="group" aria-label="Sort channels">
            {HUB_CHANNEL_CHIPS.map(([key, label]) => (
              <button key={key} type="button" data-chip-sort={key} aria-pressed={sort === key} title={key === 'trend' ? HUB_TREND_COVERS : undefined} aria-describedby={key === 'trend' ? 'hv5-ch5-tr-covers' : undefined} onClick={() => onSort(key)}>{label}</button>
            ))}
          </span>
        </span>
      </div>
      <span className="hv5-vh" id="hv5-ch5-tr-covers">{HUB_TREND_COVERS}</span>
      {visible.length ? (
        <ol ref={listRef} className="hp-ch" data-hp-sort={sort} aria-labelledby="hv5-cn-h">
          {visible.map((c) => {
            const chat = channelChat(c, basis)
            const trend = sort === 'trend' ? channelTrend(c, basis) : null
            const climb = sort === 'trend' ? undefined : climbBy.get(c.login.toLowerCase())
            const isOpen = isOpenRow(c)
            return (
              <Fragment key={c.login}>
                <li data-login={c.login} data-slide={c.login} data-open={isOpen ? '' : undefined}>
                  <Link className="hv5-ch5-n" to={channelHref(c)}>
                    <span className="hp-ch-p" aria-hidden="true">
                      <HubV5Avatar login={c.login} name={c.displayName} src={c.profileImageUrl} size={32} />
                      {pictures ? <RowPicture login={c.login} at={picturesAt ?? openedAt} /> : null}
                    </span>
                    <span className="hv5-ch5-tx">
                      <span className="hv5-ch5-l1">
                        <span className="hv5-ch5-nm" title={c.displayName || c.login}>{c.displayName || c.login}</span>
                        {climb != null ? (
                          <>
                            <span className="hv5-ch5-up" aria-hidden="true">{feedPct(climb)}</span>
                            <span className="hv5-vh">{climbWords(climb)}</span>
                          </>
                        ) : null}
                      </span>
                      <span className="hv5-ch5-gn" title={c.category || undefined}>{c.category || 'No category'}</span>
                    </span>
                    <span className="hp-ch-q">
                      {/* Picking up: the change leads, in place of who is watching. Its arrow is hidden and its words are said. */}
                      {sort !== 'trend' ? (
                        <span><b className="hv5-ch5-vw" title={formatHubInt(c.viewers)}>{formatHubShort(c.viewers)}</b> watching</span>
                      ) : trend == null ? <span className="hv5-ch5-tr"><HubV5Dash why={channelTrendWhy(c, basis)} /></span> : (
                        <b className={`hv5-ch5-tr${isHubTrendUp(trend) ? ' up' : ''}`}>
                          <span aria-hidden="true">{formatHubTrend(trend)}</span><span className="hv5-vh">{hubTrendWords(trend)}</span>
                        </b>
                      )}
                      {chat != null ? <span><b className="hv5-ch5-cv">{formatHubRate(chat)}</b> chat/min</span>
                        // the row's own screener reason, so a failed read never reads as a short window (fix, 10-30)
                        : <span><HubV5Dash why={channelChatWhy(c)} /></span>}
                    </span>
                  </Link>
                  <button className="hv5-ib hv5-ch5-ex" type="button" aria-expanded={isOpen} aria-controls={isOpen ? openId(c.login) : undefined}
                    aria-label={`Last 30 minutes of ${c.displayName || c.login}`} title="Last 30 minutes" onClick={() => toggle(c)}>
                    <HubV5Icon name="right" />
                  </button>
                </li>
                {isOpen ? (
                  <li className="hv5-ch5-otr" data-slide={`open:${c.login}`}>
                    <HubV5ChannelMinutes id={openId(c.login)} channel={c} state={readState} motion={!calm()} />
                  </li>
                ) : null}
              </Fragment>
            )
          })}
        </ol>
      ) : loading ? null : (
        <p className="hv5-none hv5-ch5-none">{unavailable && !live.length ? 'Unavailable right now.' : !q && !game ? 'No live channels right now.' : (
          <>
            No channels match.
            <button className="hv5-btn hv5-ch5-clear" type="button" onClick={onClearFilter}>Clear filter</button>
          </>
        )}</p>
      )}
      {pages > 1 ? (
        <nav className="hv5-ch5-pg" aria-label="Channel pages">
          <span className="hv5-ch5-of">{formatHubInt(first + 1)}–{formatHubInt(first + visible.length)} of {formatHubInt(rows.length)}</span>
          <span className="hv5-ch5-ps">
            <button className="hv5-ib" type="button" aria-label="Previous page" aria-disabled={at === 1 || undefined} onClick={() => onPage(at - 1)}><HubV5Icon name="left" /></button>
            {hubChannelPages(at, pages).map((p, i) => (p == null
              ? <span key={`gap${i}`} className="hv5-ch5-gap" aria-hidden="true">…</span>
              : <button key={p} className="hv5-ch5-p" type="button" aria-label={`Page ${p}`} aria-current={p === at ? 'page' : undefined} onClick={() => onPage(p)}>{p}</button>))}
            <button className="hv5-ib" type="button" aria-label="Next page" aria-disabled={at === pages || undefined} onClick={() => onPage(at + 1)}><HubV5Icon name="right" /></button>
          </span>
        </nav>
      ) : null}
      <span className="hv5-vh" role="status">{pageSaid}</span>
    </section>
  )
})
