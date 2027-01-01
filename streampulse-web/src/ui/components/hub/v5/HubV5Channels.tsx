/**
 * Channels (R5-7, mockup hub-r4.js trow / renderChannels): one short table of
 * the live pool. Channel, Game, Viewers, Chat/min, vs own avg; 25 rows a page
 * with page numbers under them (31 Dec, pick 6A); a filter field and the game
 * chip from Where chat is. A dash means not measured, with the reason for
 * screen readers and on hover.
 *
 * Livelier rows (11-21): the game's small cover beside its name (as Picking up
 * and Where chat is show it), chat/min with Where chat is's purple bar against
 * the highest chat/min in the list, and "+93%" beside a channel the backend
 * picked as climbing (hubV5FeedModel feedClimbing), as the rail lists it.
 *
 * Rows slide on refresh (3A, Aron 11-22): when a new read lands with the same
 * filter, game, sort and range, a row that changed place slides from its old
 * row to its new one in 240 ms (FLIP: only its transform moves), a row new to
 * the page fades in, and a changed figure fades in. Nothing counts up. Sorting,
 * filtering, paging, a range switch, the first rows and reduced motion snap.
 *
 * Real products board C1 (29 Nov, with the audit's changes): Emotes/min back after Chat/min; an Activity change
 * column (the backend's trendPct, chat plus emotes, said in full in the column's explanation); sort chips above the
 * table, Picking up being Activity change high to low, whose rows slide to their new places (620 ms; a column
 * header's sort still snaps). The name stays a link; a separate arrow before it opens the stream's last 30 minutes
 * under the row (HubV5ChannelMinutes), read once per open. The open row travels with its channel through a sort.
 */
import { forwardRef, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { HubLiveChannel } from '../../../../lib/publicHub'
import { fetchPortalStreamMinutes } from '../../../../lib/figmaSessionAnalytics'
import { useMatchMedia } from '../../../hooks/useMatchMedia'
import { HubToggletip } from '../d3/HubToggletip'
import { HubV5Avatar, HubV5Dash } from './HubV5Avatar'
import { HubV5ChannelMinutes, type ChannelMinutesState } from './HubV5ChannelMinutes'
import { channelMinutesFrom } from './hubV5ChannelMinutesModel'
import { HubV5Icon } from './HubV5Icon'
import { GameArt } from './HubV5Rack'
import { feedPct, type FeedClimbRow } from './hubV5FeedModel'
import {
  HUB_CHANNEL_CHIPS,
  HUB_CHANNEL_SORTS,
  HUB_CHANNELS_PER_PAGE as PER,
  HUB_TREND_COVERS,
  channelChat,
  channelChatWhy,
  channelEmotes,
  channelEmotesWhy,
  channelHref,
  channelRows,
  channelTrend,
  channelTrendWhy,
  channelVs,
  channelsTip,
  formatHubInt,
  formatHubMultiplier,
  formatHubRate,
  formatHubTrend,
  hubChannelPages,
  hubChatBasis,
  hubSavedAt,
  hubTrendWords,
  isHubTrendUp,
  isLowMultiplier,
  multiplierWords,
  type HubChannelSort,
  type HubChatBasis,
} from './hubV5Model'

/** Every column, the Game one included when it is hidden: the empty line spans them all. */
const COLUMNS = 2 + HUB_CHANNEL_SORTS.length
/**
 * The open row spans only the columns on screen: a hidden column (display: none) has no place in the table, and a
 * span past the shown ones would add columns back and squeeze the rest. Phones hide Game, Emotes/min and Activity
 * change (hub-v5.css, max-width 719px); a narrow window (max-width 859px) and one game hide Game; Emotes/min hides
 * while no channel has it. The narrowest phones (max-width 374px) hide vs usual too, or no name fits. One change column
 * shows at a time (Hub parts, 30 Dec): vs usual, or Activity change while the list is sorted by it.
 */
const PHONE = '(max-width: 719px)'
const NO_GAME_COLUMN = '(max-width: 859px)'
const NO_VS_COLUMN = '(max-width: 374px)'
const shownColumns = (phone: boolean, noGame: boolean, noEmotes: boolean, noVs: boolean) => (phone ? COLUMNS - 3 - (noVs ? 1 : 0) : COLUMNS - 1 - (noGame ? 1 : 0) - (noEmotes ? 1 : 0))

function TrendCell({ channel, basis }: { channel: HubLiveChannel; basis: HubChatBasis }) {
  const pct = channelTrend(channel, basis)
  if (pct == null) return <HubV5Dash why={channelTrendWhy(channel, basis)} />
  // the arrow is hidden and the words are said, as on the phone line: aria-label on a plain span is not read
  return (
    <span className={`hv5-ch5-tr${isHubTrendUp(pct) ? ' up' : ''}`}>
      <span aria-hidden="true">{formatHubTrend(pct)}</span><span className="hv5-vh">{hubTrendWords(pct)}</span>
    </span>
  )
}

/** The open row's id, for the arrow's aria-controls. */
const openId = (login: string) => `hv5-ch5-open-${login}`

function VsCell({ channel, basis }: { channel: HubLiveChannel; basis: HubChatBasis }) {
  const vs = channelVs(channel, basis)
  if (!('x' in vs)) return <HubV5Dash why={vs.why} />
  // drawn from the middle: a full half is about 2.5 times the usual, or a 2.5th of it
  const k = Math.max(-1, Math.min(1, Math.log2(vs.x) / 1.3))
  return (
    <span className="hp-vs" data-dir={Math.abs(vs.x - 1) < 0.1 ? 'same' : k > 0 ? 'up' : 'down'}>
    <span className="hp-vb" aria-hidden="true"><i style={k >= 0 ? { left: '50%', width: `${k * 50}%` } : { right: '50%', width: `${-k * 50}%` }} /></span>
    <span className={`hv5-ch5-x${isLowMultiplier(vs.x) ? ' lo' : ''}`} role="img" aria-label={`chat ${multiplierWords(vs.x)} times own average`}>
      {formatHubMultiplier(vs.x)}
    </span>
    </span>
  )
}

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
  /** A sort asked for from elsewhere (Picking up's "+N more in Channels"); a new `id` applies it. */
  sortRequest?: { id: number; sort: HubChannelSort; dir: 1 | -1 } | null
  /** The window of the hub answer on screen (the old one while a new range loads); on 30m and 24h a screener outage fills Chat/min with the recent average (up to 35 min) (candidate, 10-30). */
  windowKey?: string
  /** Vetted box art by game name (the page's map from the Moments list); without it a cover is looked up by name. */
  art?: ReadonlyMap<string, string>
  /** The backend's climbing picks on screen (the rail's Climbing list); each shows "+93%" beside its name. */
  climbing?: readonly FeedClimbRow[]
  /** The history entry the Hub is on: Back to it opens the page, sort and filter the reader left. */
  placeKey?: string
}

/** What the reader had on screen, kept for each Hub history entry: Back from a stream page opens the same page of the list. */
interface ChannelsPlace { page: number; q: string; game: string | null; sort: HubChannelSort; dir: 1 | -1 }
const places = new Map<string, ChannelsPlace>()

const climbWords = (pct: number) => `, ${Math.round(pct)}% busier than the 5 minutes before`

// The public prerender renders the hub with no window.
const calm = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const SLIDE: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
/** A chip's sort (board C1): the rows slide to their new places. */
const CHIP_SLIDE: KeyframeAnimationOptions = { duration: 620, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
const FADE_ROW: KeyframeAnimationOptions = { duration: 200, easing: 'ease-out' }
const FADE_FIG: KeyframeAnimationOptions = { duration: 180, easing: 'ease-out' }
const fadeIn = (el: Element | null | undefined, timing: KeyframeAnimationOptions) => {
  el?.animate?.([{ opacity: 0 }, { opacity: 1 }], timing)
}

/** What the table showed, to tell a refresh from any other change: its rows in order and their figures. */
interface ShownRows {
  live: readonly HubLiveChannel[]
  view: string
  order: string[]
  figs: Map<string, readonly [string, string]>
}

export const HubV5Channels = forwardRef<HTMLElement, HubV5ChannelsProps>(function HubV5Channels({ live, poolSize, unavailable = false, loading = false, savedAt = null, staleAt, nowMs, game, onClearGame, sortRequest, windowKey, art, climbing, placeKey }, ref) {
  const [was] = useState(() => (placeKey ? places.get(placeKey) : undefined))
  const [q, setQ] = useState(was?.q ?? '')
  const [sort, setSort] = useState<HubChannelSort>(was?.sort ?? 'viewers')
  const [dir, setDir] = useState<1 | -1>(was?.dir ?? -1)
  const [page, setPage] = useState(was && was.game === game ? was.page : 1)
  // said after a page change; the count beside the numbers moves with every read, so it is not announced
  const [pageSaid, setPageSaid] = useState('')
  const [focusSort, setFocusSort] = useState<HubChannelSort | null>(null)
  const sectionRef = useRef<HTMLElement | null>(null)
  const filterRef = useRef<HTMLInputElement>(null)
  const headRef = useRef<HTMLHeadingElement>(null)
  // C1: the open row (one channel or none) and its one read of the stream's minutes, numbered per open.
  const [open, setOpen] = useState<{ login: string; streamId: string | null; n: number } | null>(null)
  const [read, setRead] = useState<{ n: number; state: ChannelMinutesState } | null>(null)
  const opens = useRef(0)
  // Where each row sat before a chip's sort, so the rows slide to their new places.
  const slideFrom = useRef<Map<string, number> | null>(null)
  const phone = useMatchMedia(PHONE)
  const narrow = useMatchMedia(NO_GAME_COLUMN)
  const tiny = useMatchMedia(NO_VS_COLUMN)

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
    places.set(placeKey, { page, q, game, sort, dir })
    if (places.size > 40) places.delete(places.keys().next().value!)
  }, [placeKey, page, q, game, sort, dir])

  useEffect(() => {
    if (!sortRequest) return
    setSort(sortRequest.sort)
    setDir(sortRequest.dir)
    setPage(1)
  }, [sortRequest])

  const basis = useMemo(() => hubChatBasis(live, windowKey), [live, windowKey])
  const rows = useMemo(() => channelRows(live, { q, game, sort, dir, basis }), [live, q, game, sort, dir, basis])
  const pages = Math.max(1, Math.ceil(rows.length / PER))
  // a shorter list ends on its own last page
  const at = Math.min(page, pages)
  const first = (at - 1) * PER
  const visible = rows.slice(first, first + PER)
  // the bars measure against the highest chat/min in the list as filtered, so they keep their lengths while paging
  const chatMax = useMemo(() => rows.reduce((max, c) => Math.max(max, channelChat(c, basis) ?? 0), 0), [rows, basis])
  // Emotes/min leaves the table while no live channel has a count for it, unless it is the sort on screen.
  const noEmotes = useMemo(() => live.length > 0 && sort !== 'emotes' && live.every((c) => channelEmotes(c, basis) == null), [live, basis, sort])
  const span = shownColumns(phone, narrow || Boolean(game), noEmotes, tiny || sort === 'trend')
  const climbBy = useMemo(() => new Map((climbing ?? []).map((x) => [x.login, x.pct])), [climbing])

  // 3A: after every commit, note what the table shows; when only the read changed, slide the rows from where they were.
  // A row's old place is where the row now at its old index sits (rows are one height), so a resize between reads
  // never reads as a move.
  const tbodyRef = useRef<HTMLTableSectionElement>(null)
  const shownRef = useRef<ShownRows | null>(null)
  const view = `${q}|${game ?? ''}|${sort}|${dir}|${basis}|${windowKey ?? ''}|${at}`
  useLayoutEffect(() => {
    const figs = new Map(visible.map((c) => {
      const chat = channelChat(c, basis)
      return [c.login, [formatHubInt(c.viewers), chat != null ? formatHubRate(chat) : '']] as const
    }))
    const prev = shownRef.current
    shownRef.current = { live, view, order: visible.map((c) => c.login), figs }
    const body = tbodyRef.current
    if (!prev || !body || prev.live === live || prev.view !== view || !prev.order.length || calm()) return
    const trs = Array.from(body.querySelectorAll<HTMLTableRowElement>('tr[data-login]'))
    const was = new Map(prev.order.map((login, i) => [login, i]))
    trs.forEach((tr, i) => {
      const login = tr.dataset.login ?? ''
      const j = was.get(login)
      if (j == null || j >= trs.length) {
        fadeIn(tr, FADE_ROW)
        return
      }
      if (j !== i) {
        const dy = trs[j]!.offsetTop - tr.offsetTop
        if (Math.abs(dy) > 0.5) tr.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], SLIDE)
      }
      const before = prev.figs.get(login)
      const now = figs.get(login)
      if (before && now) {
        if (before[0] !== now[0]) fadeIn(tr.querySelector('.hv5-ch5-vw'), FADE_FIG)
        if (before[1] !== now[1]) fadeIn(tr.querySelector('.hv5-ch5-cv'), FADE_FIG)
      }
    })
  })

  // Sorting re-renders the head; focus stays on the sort button that was pressed.
  useEffect(() => {
    if (!focusSort) return
    sectionRef.current?.querySelector<HTMLButtonElement>(`[data-sort="${focusSort}"]`)?.focus()
    setFocusSort(null)
  }, [focusSort])

  const onSort = (key: HubChannelSort) => {
    if (sort === key) setDir((d) => (d === -1 ? 1 : -1))
    else {
      setSort(key)
      setDir(-1)
    }
    setPage(1)
    setFocusSort(key)
  }

  // A chip sorts its column high to low; the rows (and an open row with its channel) slide to their new places.
  const onChip = (key: HubChannelSort) => {
    if (sort === key && dir === -1) return
    const body = tbodyRef.current
    if (body && !calm()) slideFrom.current = new Map(Array.from(body.querySelectorAll<HTMLTableRowElement>('tr[data-slide]')).map((tr) => [tr.dataset.slide ?? '', tr.offsetTop]))
    setSort(key)
    setDir(-1)
    setPage(1)
  }
  useLayoutEffect(() => {
    const from = slideFrom.current
    slideFrom.current = null
    const body = tbodyRef.current
    if (!from || !body || calm()) return
    body.querySelectorAll<HTMLTableRowElement>('tr[data-slide]').forEach((tr) => {
      const was = from.get(tr.dataset.slide ?? '')
      if (was == null) {
        fadeIn(tr, FADE_ROW)
        return
      }
      const dy = was - tr.offsetTop
      if (Math.abs(dy) > 0.5) tr.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], CHIP_SLIDE)
    })
  }, [sort, dir])

  // A new page is read from its first row: the keyboard moves to the heading over the rows, and the heading comes into view.
  const onPage = (next: number) => {
    if (next < 1 || next > pages || next === at) return
    setPage(next)
    setPageSaid(`Page ${next} of ${pages}`)
    headRef.current?.focus({ preventScroll: true })
    sectionRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' })
  }

  // The empty table's way out: the filter text and the game both go, and typing can start again.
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
        <span className="hv5-meta" data-hv5-channel-count="">{countLabel}</span>
        {/* the recent average says so (candidate, 10-30) */}
        {basis === 'avg_35' ? <span className="hv5-meta" data-hv5-chat-basis="">Chat/min and Emotes/min = recent average</span> : null}
        <HubToggletip tip={channelsTip(basis, sort)} label="About Channels" />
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
        </span>
      </div>
      {/* C1: each chip sorts its column high to low; Picking up is Activity change. */}
      <div className="hv5-ch5-chips" role="group" aria-label="Sort channels">
        {HUB_CHANNEL_CHIPS.map(([key, label]) => (
          <button key={key} type="button" className="hv5-ch5-chip" data-chip-sort={key} aria-pressed={sort === key && dir === -1} onClick={() => onChip(key)}>{label}</button>
        ))}
      </div>
      <span className="hv5-vh" id="hv5-ch5-tr-covers">{HUB_TREND_COVERS}</span>
      <table data-hp-sort={sort} className={`hp-ch hv5-tbl hv5-ch5${game ? ' one-game' : ''}${noEmotes ? ' no-emotes' : ''}`} aria-labelledby="hv5-cn-h">
        <colgroup>
          <col className="k-ch" />
          <col className="k-gm" />
          <col className="k-vw" />
          <col className="k-ct" />
          <col className="k-em" />
          <col className="k-tr" />
          <col className="k-vs" />
        </colgroup>
        <thead>
          <tr>
            <th className="c-ch" scope="col">Channel</th>
            <th className="c-gm" scope="col">Game</th>
            {HUB_CHANNEL_SORTS.map(([key, label]) => (
              <th key={key} className={`r c-${key}`} scope="col" aria-sort={sort === key ? (dir < 0 ? 'descending' : 'ascending') : 'none'}>
                <button className="hv5-sortb" type="button" data-sort={key} data-on={sort === key ? '' : undefined} onClick={() => onSort(key)}
                  title={key === 'vs' ? 'Chat against the stream’s own average' : key === 'trend' ? HUB_TREND_COVERS : label} aria-describedby={key === 'trend' ? 'hv5-ch5-tr-covers' : undefined}>
                  {label}
                  {sort === key ? <HubV5Icon name={dir < 0 ? 'sortDown' : 'sortUp'} /> : null}
                  {/* "vs usual" is the channel's own average: the rest is said after the visible words (WCAG 2.5.3). */}
                  {key === 'vs' ? <span className="hv5-vh">(the channel’s own average)</span> : null}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={tbodyRef}>
          {visible.length ? visible.map((c) => {
            const gm = c.category || '—'
            const chat = channelChat(c, basis)
            const emotes = channelEmotes(c, basis)
            const trend = channelTrend(c, basis)
            const climb = climbBy.get(c.login.toLowerCase())
            const isOpen = isOpenRow(c)
            return (
              <Fragment key={c.login}>
              <tr data-login={c.login} data-slide={c.login} data-open={isOpen ? '' : undefined}>
                <td className="c-ch">
                  <span className="hv5-ch5-c">
                  {/* C1: the arrow opens the row; the name stays the link to the stream page. */}
                  <button className="hv5-ib hv5-ch5-ex" type="button" aria-expanded={isOpen} aria-controls={isOpen ? openId(c.login) : undefined}
                    aria-label={`Last 30 minutes of ${c.displayName || c.login}`} onClick={() => toggle(c)}>
                    <HubV5Icon name="right" />
                  </button>
                  <Link className="hv5-ch5-n" to={channelHref(c)}>
                    <HubV5Avatar login={c.login} name={c.displayName} src={c.profileImageUrl} size={32} />
                    <span className="hv5-ch5-tx">
                      {/* the climbing mark rides the name's line, so a long game name on phones never pushes it toward Viewers */}
                      <span className="hv5-ch5-l1">
                        <span className="hv5-ch5-nm">{c.displayName || c.login}</span>
                        {climb != null ? (
                          <>
                            <span className="hv5-ch5-up" aria-hidden="true">{feedPct(climb)}</span>
                            <span className="hv5-vh">{climbWords(climb)}</span>
                          </>
                        ) : null}
                      </span>
                      <span className="hv5-ch5-g2">{trend != null && sort === 'trend' ? (
                        // phones: Activity change leads the game line, as its column is hidden there (a long game
                        // name gives way first)
                        <span className={`hv5-ch5-g2tr${isHubTrendUp(trend) ? ' up' : ''}`}>
                          <span aria-hidden="true"><b>{formatHubTrend(trend)}</b> · </span><span className="hv5-vh">{hubTrendWords(trend)}, </span>
                        </span>
                      ) : null}{gm}</span>
                    </span>
                  </Link>
                  </span>
                </td>
                <td className="c-gm">
                  {c.category ? (
                    <span className="hv5-ch5-gm">
                      <span className="hv5-tm-cv hv5-tm-gm" aria-hidden="true"><GameArt url={art?.get(c.category)} name={c.category} w={24} h={32} streamIds={[c.streamId]} /></span>
                      <span className="hv5-ch5-gn">{gm}</span>
                    </span>
                  ) : gm}
                </td>
                <td className="r"><span className="hv5-ch5-vw">{formatHubInt(c.viewers)}</span></td>
                <td className="r">
                  {chat != null ? (
                    <span className="hv5-ch5-ct">
                      {chatMax > 0 ? <span className="hv5-gr-bar hv5-ch5-bar" aria-hidden="true"><i style={{ width: `${Math.max(1.5, (chat / chatMax) * 100).toFixed(1)}%` }} /></span> : null}
                      <span className="hv5-ch5-cv">{formatHubRate(chat)}</span>
                    </span>
                  )
                    // the row's own screener reason, so a failed read never reads as a short window (fix, 10-30)
                    : <HubV5Dash why={channelChatWhy(c)} />}
                </td>
                <td className="r c-emotes">{emotes != null ? <span className="hv5-ch5-ev">{formatHubRate(emotes)}</span> : <HubV5Dash why={channelEmotesWhy(c, basis)} />}</td>
                <td className="r c-trend"><TrendCell channel={c} basis={basis} /></td>
                <td className="r c-vs"><VsCell channel={c} basis={basis} /></td>
              </tr>
              {isOpen ? (
                <tr className="hv5-ch5-otr" data-slide={`open:${c.login}`}>
                  <td colSpan={span}><HubV5ChannelMinutes id={openId(c.login)} channel={c} state={readState} motion={!calm()} /></td>
                </tr>
              ) : null}
              </Fragment>
            )
          }) : loading ? null : (
            // Spans only the columns this width shows: a span over the phone's hidden ones squeezes the
            // Channel column under the fixed layout, so "Channel" ran under "Viewers" in the empty state.
            <tr><td colSpan={span} className="hv5-ch5-none">{unavailable && !live.length ? 'Unavailable right now.' : !q && !game ? 'No live channels right now.' : (
              <>
                No channels match.
                <button className="hv5-btn hv5-ch5-clear" type="button" onClick={onClearFilter}>Clear filter</button>
              </>
            )}</td></tr>
          )}
        </tbody>
      </table>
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
