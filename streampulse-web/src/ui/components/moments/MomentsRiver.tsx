import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { useRankedRetention } from '../../../hooks/useDiscoveryCatalogue'
import { usePublicHubData } from '../../../hooks/usePublicHubData'
import { useRiverMonths, useRiverRead, useRiverStore, useRiverVersion, type RiverStore } from '../../../hooks/useRiverReads'
import { resolveLivePulseMoments } from '../../../lib/figmaSessionAnalytics'
import { discoveryMomentHref, fromHubMoment, uniqueDiscoveryMoments, type DiscoveryMoment } from '../../../lib/discoveryMoments'
import { LATEST_PARAMS, shownOnMomentsPage } from '../../../lib/momentsPage'
import { archiveCompareMoment, archiveNext, archiveRankWords, archiveSearchText } from '../../../lib/momentsArchive'
import { ARCHIVE_UNKNOWN_GAME, archiveMinuteOf, archiveNightMinutes } from '../../../lib/discoveryArchive'
import { fetchRankedDiscovery, type RankedFacet, type RankedMoment, type RankedScope } from '../../../lib/discoveryRanked'
import { handOverMoment, momentPageHref, momentPageWarmth } from '../../../lib/momentPageFlag'
import { useSavedMoments } from '../../../lib/savedDiscoveryMoments'
import { emoteImageUrlFromIdentity } from '../../../lib/emoteAssetUrl'
import {
  RIVER_DAY_LIMIT, RIVER_PHONE_QUERY, pickerCells, pickerScale, riverAddDays, riverDateLong, riverDayInfo, riverDayLabel, riverDayLong,
  riverDayMeta, riverDayName, riverDayScope, riverFacetValue, riverGameShort, riverGameSlots, riverLine, riverLiveGame, riverLinePath, riverLinePeak,
  riverMarkLabel, riverMomentDay, riverMonthBusiest, riverMonthDays, riverMonthName, riverMonthPeak, riverMonthScope, riverMonths,
  riverStartMark, riverTickWidth, riverValidDay, type RiverDayInfo, type RiverMark,
} from '../../../lib/momentsRiver'
import { routeScrollState } from '../../../lib/routeScroll'
import { useMatchMedia } from '../../hooks/useMatchMedia'
import { useAnalyticsMotionEnabled } from '../../motion/motionEnabled'
import { EmoteImg } from '../analytics/EmoteImg'
import { GameArt } from '../hub/v5/HubV5Rack'
import { isExactCategoryBoxArt } from '../../../lib/momentCategoryArtwork'
import { Segmented } from './Segmented'
import type { ArchiveCardPhone } from './MomentsArchiveCard'
import './moments-archive.css'
import './moments-river.css'

// The detail card is the archive's (kept, as Aron asked); it loads when a moment opens.
const MomentsArchiveCard = lazy(() => import('./MomentsArchiveCard').then(module => ({ default: module.MomentsArchiveCard })))

type Avatar = (moment: Pick<RankedMoment, 'login' | 'displayName' | 'profileImageUrl'>) => ReactNode
type Order = 'biggest' | 'newest'
/** Where an open moment's row came from: one day's read, or a month's 10 biggest. */
type Source = { kind: 'day'; day: string; scope: RankedScope } | { kind: 'best'; month: string; scope: RankedScope }
type Opened = { source: Source; key: string }
type OpenMoment = (source: Source, moment: RankedMoment, opener: HTMLElement | null) => void
type CardMoment = Pick<DiscoveryMoment, 'key' | 'login' | 'displayName' | 'category' | 'chatPerMin' | 'topEmotes' | 'at'>
/** What Live now's rows are: the network's live moments from a full, current answer; the featured stream's; or rows kept from an earlier answer. */
type LiveKind = 'live' | 'featured' | 'last'

const NUMBER = new Intl.NumberFormat()
const figure = (value?: number | null) => value != null && Number.isFinite(value) ? NUMBER.format(Math.round(value)) : null
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const clock = (at?: number) => at != null && Number.isFinite(at) ? CLOCK.format(at) : null
const WHEN = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
// A card's time is the viewer's clock. In a UTC day's row, a local time on another date says that date and the zone
// (a 00:05 UTC Friday peak is Thursday evening in Phoenix), on the card and in its name (audit 11).
const LOCAL_LABEL = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const LOCAL_LONG = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
const ZONE = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
const zoneName = (at: number) => ZONE.formatToParts(at).find(part => part.type === 'timeZoneName')?.value ?? ''
const localDay = (at: number) => { const date = new Date(at); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
type CardTime = { shown: string; said: string }
/** A card's time tag and what its name says: the time (after the row's UTC day when asked), or the local date and zone when the local day differs. */
function cardTime(at: number | undefined, utcDay: string | null, withDay: boolean): CardTime | null {
  const time = clock(at)
  if (!time || at == null) return null
  if (!utcDay || localDay(at) === utcDay) return { shown: withDay && utcDay ? `${riverDayLabel(utcDay)} · ${time}` : time, said: utcDay ? `${riverDayLong(utcDay)}, ${time}` : time }
  const zone = zoneName(at)
  return { shown: `${LOCAL_LABEL.format(at).replace(',', '')} · ${time}${zone ? ` ${zone}` : ''}`, said: `${LOCAL_LONG.format(at).replace(',', '')}, ${time}${zone ? ` ${zone}` : ''}` }
}
const markId = (mark: string) => `mr-${mark}`
/** Keys that scroll the page, and so let go of a jump's hold. */
const RIVER_SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' '])
const gameValue = (value: string | null) => value && (/^\d{1,20}$/.test(value) || value === ARCHIVE_UNKNOWN_GAME) ? value : ''
/** The biggest four games' colours (the board's), a neutral one for the rest. */
const slotStyle = (slot: number | undefined) => ({ '--mr-g': slot == null ? 'var(--mr-gx)' : `var(--mr-g${slot})` }) as CSSProperties
const matches = (moment: Parameters<typeof archiveSearchText>[0], query: string) => !query || archiveSearchText(moment).includes(query)
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

/** True while the element is within `margin` of the viewport: rows read as they come near, not before. */
function useNear(ref: RefObject<HTMLElement>, margin: string): boolean {
  const [near, setNear] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return }
    const observer = new IntersectionObserver(entries => setNear(entries[entries.length - 1]!.isIntersecting), { rootMargin: margin })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, margin])
  return near
}

/** A sheet on a phone holds the page still behind it. */
function useScrollLock(on: boolean) {
  useEffect(() => {
    if (!on) return
    const root = document.documentElement, was = root.style.overflow
    root.style.overflow = 'hidden'
    return () => { root.style.overflow = was }
  }, [on])
}

/** Esc closes a dialog; Tab stays inside it. */
function dialogKeys(event: KeyboardEvent<HTMLElement>, container: HTMLElement | null, onClose: () => void) {
  if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); onClose(); return }
  if (event.key !== 'Tab' || !container) return
  const items = [...container.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input, select, textarea, [tabindex]')]
    .filter(item => item.tabIndex >= 0 && item.getClientRects().length > 0)
  if (!items.length) { event.preventDefault(); return }
  const first = items[0]!, last = items[items.length - 1]!, active = document.activeElement
  if (event.shiftKey && (active === first || active === container)) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
}

/** A card's name: who, how big, the game, the top emote it shows (audit 14), what kind of row, and when. */
const cardLabel = (moment: CardMoment, tag: string | null, time: CardTime | null) => {
  const emote = moment.topEmotes?.[0]?.name
  return [moment.displayName || moment.login, figure(moment.chatPerMin) ? `${figure(moment.chatPerMin)} chat a minute` : null, moment.category,
    emote ? `top emote ${emote}` : null, tag, time?.said].filter(Boolean).join(', ')
}

/** The board's card: the game's colour, its tile, the time, the top emote, the chat line (archive only), the figure. */
function CardBody({ moment, line, live = false, time, art, streamId }: {
  moment: CardMoment; line: (number | null)[] | null; live?: boolean; time: CardTime | null
  /** The game's exact box art, where the moment carries it (MomentStreamCard's rule); otherwise the cover is found by name. */
  art?: string
  /** The moment's stream, whose game list the cover is looked up in when Twitch has none by name (the Hub's rule). */
  streamId?: string
}) {
  const emote = moment.topEmotes?.[0]
  const src = emote ? emote.imageUrl ?? emoteImageUrlFromIdentity(emote.provider, emote.id) : undefined
  const path = line ? riverLinePath(line, 200, 56) : null
  const peak = line ? riverLinePeak(line, 56) : null
  return <>
    <span className="mr-frame">
      {/* Live now's cards carry no chat line, so their frame stood empty (live audit, 4 Dec): the game's cover fills it,
          blurred far back, as under a Latest card's line (MomentStreamCard's wash). Nothing shows until the cover is checked. */}
      {!path && moment.category ? <span className="mr-wash" aria-hidden="true"><GameArt url={art} name={moment.category} w={30} h={40} streamIds={[streamId]} /></span> : null}
      {/* The tile is the game's cover, as on the Hub's game cards and the session rail; its initials while there is none. */}
      <span className="mr-art" aria-hidden="true">{moment.category ? <GameArt url={art} name={moment.category} w={30} h={40} streamIds={[streamId]} /> : riverGameShort(moment.category)}</span>
      <span className="mr-tags">
        {live || time ? <span className="mr-time">{live ? <><i className="mr-live" aria-hidden="true" />Live · </> : null}{time?.shown}</span> : <span />}
        {emote ? <span className="mr-em">{src ? <EmoteImg src={src} name={emote.name} width={16} height={16} hideFallbackText /> : null}<span>{emote.name}</span></span> : null}
      </span>
      {path ? <span className="mr-line" aria-hidden="true">
        <svg viewBox="0 0 200 56" preserveAspectRatio="none"><path className="mr-line-a" d={path.area} /><path className="mr-line-l" d={path.line} /></svg>
        {peak ? <span className="mr-dot" style={{ left: `${peak.x}%`, top: `${peak.y}%` }} /> : null}
      </span> : null}
    </span>
    <span className="mr-n">{figure(moment.chatPerMin) ?? '—'}<small> chat a minute</small></span>
    <span className="mr-sub"><b>{moment.displayName || moment.login}</b>{moment.category ? ` · ${moment.category}` : ''}</span>
  </>
}

/** An archived moment: `day` is its row's UTC day, shown on the tag when `withDay` (a month's best). */
function ArchiveCard({ moment, slot, day, withDay, onOpen }: {
  moment: RankedMoment; slot: number | undefined; day: string | null; withDay: boolean; onOpen: (moment: RankedMoment, opener: HTMLElement) => void
}) {
  const line = useMemo(() => riverLine(moment.window), [moment.window])
  const time = cardTime(moment.at, day, withDay)
  return <button type="button" className="mr-card" data-key={moment.key} style={slotStyle(slot)} aria-haspopup="dialog"
    aria-label={cardLabel(moment, null, time)} onClick={event => onOpen(moment, event.currentTarget)}>
    <CardBody moment={moment} line={line} time={time} />
  </button>
}

/**
 * A live moment opens its own page (or the Latest detail), as Latest's rows do. Live moments carry no minute line.
 * Only a confirmed live row says Live; the featured stream's and a kept answer's rows show their day and say what they are.
 */
function LiveCard({ moment, slot, kind }: { moment: DiscoveryMoment; slot: number | undefined; kind: LiveKind }) {
  const page = momentPageHref({ streamId: moment.streamId, at: moment.at })
  const time = kind === 'live' ? cardTime(moment.at, null, false) : cardTime(moment.at, riverMomentDay(moment.at), true)
  const tag = kind === 'live' ? 'live now' : kind === 'featured' ? 'from the featured stream' : 'not confirmed live'
  return <Link className="mr-card" to={page ?? discoveryMomentHref(moment)} style={slotStyle(slot)} aria-label={cardLabel(moment, tag, time)}
    state={page ? { from: 'moments', moment: handOverMoment(moment, moment.at) } : undefined}
    {...(page ? momentPageWarmth({ streamId: moment.streamId, at: moment.at }) : {})}>
    <CardBody moment={moment} line={null} live={kind === 'live'} time={time} streamId={moment.streamId}
      art={moment.categoryId && moment.boxArtUrl && !moment.categoryMetadataRejected && isExactCategoryBoxArt(moment.boxArtUrl, moment.categoryId) ? moment.boxArtUrl : undefined} />
  </Link>
}

/** Cards' shapes while a row reads: the row keeps its height, so jumps land where they aim. */
const Waiting = ({ count = 5 }: { count?: number }) => <>{Array.from({ length: count }, (_, index) =>
  <span key={index} className="mr-card mr-card-wait" aria-hidden="true"><span className="mr-frame" /><span className="mr-n">&nbsp;</span><span className="mr-sub">&nbsp;</span></span>)}</>
const RowNote = ({ children }: { children: ReactNode }) => <p className="mr-none" role="status">{children}</p>

function RowSection({ id, mark, className, heading, meta, arrows, motion, rowRef, busy = false, onEnd, children }: {
  id?: string; mark: string; className?: string; heading: ReactNode; meta: string; arrows: boolean; motion: boolean
  rowRef: RefObject<HTMLDivElement>; busy?: boolean; onEnd?: () => void; children: ReactNode
}) {
  const atEnd = (row: HTMLElement) => row.scrollLeft + row.clientWidth >= row.scrollWidth - row.clientWidth * 0.5
  const scroll = (direction: -1 | 1) => {
    const row = rowRef.current
    if (!row) return
    if (direction > 0 && atEnd(row)) onEnd?.()
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: motion ? 'smooth' : 'auto' })
  }
  return <section className={`mr-day${className ? ` ${className}` : ''}`} id={id} data-mark={mark} aria-busy={busy || undefined}>
    <div className="mr-head">{heading}<span className="mr-meta">{meta}</span>
      {arrows ? <span className="mr-arrows">
        <button type="button" aria-label="Earlier cards" onClick={() => scroll(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <button type="button" aria-label="More cards" onClick={() => scroll(1)}><ChevronRight size={16} aria-hidden="true" /></button>
      </span> : null}
    </div>
    <div className="mr-row" ref={rowRef} onScroll={onEnd ? event => { if (atEnd(event.currentTarget)) onEnd() } : undefined}>{children}</div>
  </section>
}

function LiveSection({ query, categoryId, creator, facets, slots, arrows, motion, onName }: {
  query: string; categoryId: string; creator: string; facets: readonly RankedFacet[]; slots: ReadonlyMap<string, number>; arrows: boolean; motion: boolean
  onName: (name: string) => void
}) {
  const hub = usePublicHubData({ activityWindow: '30m', projection: 'moments' })
  const feed = useMemo(() => hub.data ? resolveLivePulseMoments(hub.data) : null, [hub.data])
  const moments = useMemo(() => uniqueDiscoveryMoments((feed?.moments ?? []).map((row): DiscoveryMoment | null => {
    const moment = fromHubMoment(row)
    return moment ? { ...moment, evidenceAsOf: hub.data?.generatedAt } : null
  }).filter((moment): moment is DiscoveryMoment => moment !== null).filter(shownOnMomentsPage)).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)), [feed, hub.data])
  // Live is kept for the network's live rows from a full, current answer (audit 4). The featured stream's rows, and rows from a
  // kept or failed answer, say what they are, and so do the heading and the count.
  const fresh = hub.loadSource === 'full' && !hub.error
  const kind: LiveKind = feed?.source === 'network' && fresh ? 'live' : feed?.source === 'featured_fallback' && fresh ? 'featured' : 'last'
  const name = kind === 'live' || !moments.length ? 'Live now' : kind === 'featured' ? 'Featured stream' : 'Recent moments'
  useEffect(() => { onName(name) }, [name, onName])
  // Live moments carry a game's name only: match it to the archive's games for the colour and the filter.
  const games = useMemo(() => new Map(moments.map(moment => [moment.key, riverLiveGame(moment, facets)])), [moments, facets])
  // A creator link narrows this row too, counts included (audit 5).
  const scoped = creator ? moments.filter(moment => (moment.login || '').toLowerCase() === creator) : moments
  const shown = scoped.filter(moment => (!categoryId || games.get(moment.key) === categoryId) && matches(moment, query))
  const channels = new Set(scoped.map(moment => moment.login)).size
  const rowRef = useRef<HTMLDivElement>(null)
  const count = (n: number) => `${NUMBER.format(n)} moment${n === 1 ? '' : 's'}`
  const meta = !hub.data || !scoped.length ? '' : categoryId || query ? `${shown.length} of ${count(scoped.length)} match`
    : kind === 'live' ? `${count(scoped.length)} from ${channels} live channel${channels === 1 ? '' : 's'}`
      : kind === 'featured' ? `${count(scoped.length)} from the featured stream, while no live channel has one`
        : `${count(scoped.length)} as of ${clock(hub.lastUpdated ?? undefined) ?? 'the last update'}, not confirmed live`
  const none = !moments.length ? 'Nothing live has a moment right now.' : !scoped.length ? `${creator} has no ${kind === 'live' ? 'live ' : ''}moments right now.`
    : kind === 'live' ? 'No live moments match.' : 'No moments match.'
  return <RowSection id={markId('live')} mark="live" className="mr-day-live"
    heading={<h2>{kind === 'live' && moments.length ? <i className="mr-live" aria-hidden="true" /> : null}{name}</h2>}
    meta={meta} arrows={arrows && shown.length > 0} motion={motion} rowRef={rowRef}>
    {!moments.length && (hub.hubEndpointOk === false || hub.loadSource === 'stats-fallback' || Boolean(hub.error)) && !hub.loading ? <RowNote>Couldn’t load what’s live right now. <button type="button" className="mr-link" disabled={hub.refreshing || hub.retryBlocked} onClick={() => hub.refresh()}>Try again</button></RowNote>
      : !hub.data ? hub.loading ? <Waiting /> : <RowNote>Nothing live has a moment right now.</RowNote>
      : !shown.length ? <RowNote>{none}</RowNote>
        : shown.map(moment => <LiveCard key={moment.key} moment={moment} kind={kind} slot={slots.get(games.get(moment.key) ?? '')} />)}
  </RowSection>
}

function DaySection({ store, day, today, info, order, categoryId, creator, query, slots, arrows, motion, onOpen }: {
  store: RiverStore; day: string; today: string; info: RiverDayInfo; order: Order; categoryId: string; creator: string; query: string
  slots: ReadonlyMap<string, number>; arrows: boolean; motion: boolean; onOpen: OpenMoment
}) {
  const scope = useMemo(() => riverDayScope(day, order, categoryId, creator), [day, order, categoryId, creator])
  const source = useMemo((): Source => ({ kind: 'day', day, scope }), [day, scope])
  const rowRef = useRef<HTMLDivElement>(null)
  const near = useNear(rowRef, '100% 0px')
  const read = useRiverRead(store, scope)
  useEffect(() => { if (near) store.request(scope, 'day') }, [near, store, scope])
  const items = read?.items ?? []
  const shown = query ? items.filter(moment => matches(moment, query)) : items
  const name = riverDayName(day, today)
  const done = read?.status === 'ready' ? read : null
  // The day's own answer says whether anything was recorded when its month couldn't be read (audit 9).
  const unrecorded = Boolean(done && done.data?.coverage.state === 'none' && !items.length)
  const known: RiverDayInfo = info.state === 'pending' && done ? { state: 'measured', moments: done.data?.eligibility.rankedDetections ?? items.length, best: null } : info
  const meta = unrecorded ? 'Not recorded' : riverDayMeta(known, done ? { shown: shown.length, items: items.length, more: Boolean(done.cursor) } : null, query)
  // A search reads on past the loaded pages when asked, a page at a time, while the day has more (audit 6).
  const more = query && done?.cursor && !done.more && !done.error
    ? <button type="button" className="mr-more" onClick={() => store.loadMore(scope, 'day')}>Search more of this day</button> : null
  const none = !query ? 'No moments.' : done?.more ? `Searching more of this day for “${query}”…`
    : done?.cursor ? `None of the first ${NUMBER.format(items.length)} of this day’s moments match “${query}”.` : `No moments on this day match “${query}”.`
  // A failed later page keeps the cards already read and its place, and goes on from there (audit 9).
  const retryMore = <button type="button" className="mr-link" onClick={() => read?.cursor ? store.loadMore(scope, 'day', true) : store.retry(scope, 'day')}>{read?.cursor ? 'Try again' : 'Refresh day'}</button>
  const loading = !read || read.status === 'loading'
  return <RowSection id={markId(day)} mark={day} heading={<h3>{name.name}{name.date ? <span>{name.date}</span> : null}</h3>} meta={meta}
    arrows={arrows} motion={motion} rowRef={rowRef} busy={loading} onEnd={read?.cursor ? () => store.loadMore(scope, 'day') : undefined}>
    {loading ? <><Waiting /><span className="mr-sr">Loading this day’s moments…</span></>
      : read.status === 'error' ? <RowNote>{read.error} <button type="button" className="mr-link" onClick={() => store.retry(scope, 'day')}>Try again</button></RowNote>
        : unrecorded ? <RowNote>Nothing was recorded on this day.</RowNote>
          : !shown.length ? <RowNote>{none}{read.error ? <> {read.error} {retryMore}</> : more}</RowNote>
            : <>
              {shown.map(moment => <ArchiveCard key={moment.key} moment={moment} slot={slots.get(moment.categoryId ?? '')} day={day} withDay={false} onOpen={(item, opener) => onOpen(source, item, opener)} />)}
              {read.more ? <Waiting count={1} /> : read.error ? <span className="mr-card-end" role="status">{read.error} {retryMore}</span>
                : more ? <span className="mr-card-end">{more}</span> : null}
            </>}
  </RowSection>
}

function BestSection({ store, month, scope, query, slots, arrows, motion, onOpen }: {
  store: RiverStore; month: string; scope: RankedScope; query: string; slots: ReadonlyMap<string, number>; arrows: boolean; motion: boolean; onOpen: OpenMoment
}) {
  const source = useMemo((): Source => ({ kind: 'best', month, scope }), [month, scope])
  const rowRef = useRef<HTMLDivElement>(null)
  const read = useRiverRead(store, scope)
  const items = read?.items ?? []
  const shown = query ? items.filter(moment => matches(moment, query)) : items
  const done = read?.status === 'ready' ? read : null
  const unrecorded = Boolean(done && done.data?.coverage.state === 'none' && !items.length)
  const meta = !done ? '' : unrecorded ? 'Not recorded' : !items.length ? 'No moments' : query ? `${shown.length} of the ${items.length} biggest match` : `the ${items.length} biggest of the month`
  const loading = !read || read.status === 'loading'
  return <RowSection mark={month} className="mr-day-best" heading={<h3>Best of {riverMonthName(month)}</h3>} meta={meta} arrows={arrows} motion={motion} rowRef={rowRef} busy={loading}>
    {loading ? <><Waiting /><span className="mr-sr">Loading the month’s biggest moments…</span></>
      : read.status === 'error' ? <RowNote>{read.error} <button type="button" className="mr-link" onClick={() => store.retry(scope, 'month')}>Try again</button></RowNote>
        : unrecorded ? <RowNote>Nothing was recorded this month.</RowNote>
          : !shown.length ? <RowNote>{query ? `None of the month’s biggest match “${query}”.` : 'No moments this month.'}</RowNote>
            : shown.map(moment => <ArchiveCard key={moment.key} moment={moment} slot={slots.get(moment.categoryId ?? '')} day={riverMomentDay(moment.at)} withDay onOpen={(item, opener) => onOpen(source, item, opener)} />)}
  </RowSection>
}

/** Today's row: no promise of a time, since a day joins only once its streams have ended and settled (audit 8). */
const TODAY_NOTE = 'Today’s moments join the archive once the day is over and its streams have ended and settled. Live now shows what’s on.'

/** A day its month hasn't described yet: its place and height, with no read and no arrows until the month says what it holds (audit 15). */
function DayWaiting({ day, today }: { day: string; today: string }) {
  const name = riverDayName(day, today)
  return <section className="mr-day mr-day-wait" id={markId(day)} data-mark={day} aria-busy="true">
    <div className="mr-head"><h3>{name.name}{name.date ? <span>{name.date}</span> : null}</h3></div>
    <div className="mr-row"><Waiting /><span className="mr-sr">Loading this day…</span></div>
  </section>
}

function MonthBlock({ store, month, newest, scope, from, through, today, order, categoryId, creator, query, slots, arrows, motion, count, wanted, onOpen }: {
  store: RiverStore; month: string; newest: boolean; scope: RankedScope | null; from: string; through: string; today: string; order: Order; categoryId: string
  creator: string; query: string; slots: ReadonlyMap<string, number>; arrows: boolean; motion: boolean; count: number | 'none' | null; wanted: string | null; onOpen: OpenMoment
}) {
  const ref = useRef<HTMLDivElement>(null)
  const near = useNear(ref, '200% 0px')
  useEffect(() => { if (near && scope) store.request(scope, 'month') }, [near, scope, store])
  const read = useRiverRead(store, scope)
  const days = useMemo(() => riverMonthDays(month, from, today), [month, from, today])
  const calendar = read?.data?.days
  // Until the month's calendar is in, its days wait without reads; then only days with moments read, as they come near (audit 15).
  // A failed calendar, and the day a link asked for, read the day itself.
  const describing = !read || read.status === 'loading'
  const year = month.slice(0, 4)
  return <div className="mr-month-block" ref={ref}>
    <div className="mr-month" id={markId(month)} data-mark={month}>
      <h2>{riverMonthName(month)}{year !== today.slice(0, 4) ? ` ${year}` : ''}</h2>
      {count === 'none' ? <span>not recorded</span> : count != null ? <span>{NUMBER.format(count)} moment{count === 1 ? '' : 's'}{newest ? ' so far' : ''}</span> : null}
      {read?.status === 'error' && scope ? <span className="mr-month-error" role="status">{read.error} <button type="button" className="mr-link" onClick={() => store.retry(scope, 'month')}>Try again</button></span> : null}
    </div>
    {!newest && scope && count !== 'none' ? <BestSection store={store} month={month} scope={scope} query={query} slots={slots} arrows={arrows} motion={motion} onOpen={onOpen} /> : null}
    {days.map(day => {
      const info = riverDayInfo(day, calendar, through)
      if (info.state === 'not_archived') return day === today
        ? <section key={day} className="mr-day mr-day-today" id={markId(day)} data-mark={day}>
          <div className="mr-head"><h3>Today<span>{riverDayLabel(day)}</span></h3></div>
          <p className="mr-note">{TODAY_NOTE}</p>
        </section>
        : <p key={day} className="mr-gap" id={markId(day)} data-mark={day}>{riverDayLabel(day)} · not archived yet</p>
      if (info.state === 'no_measurement') return <p key={day} className="mr-gap" id={markId(day)} data-mark={day}><span className="mr-hatch" aria-hidden="true" />{riverDayLabel(day)} · not recorded</p>
      if (info.state === 'measured' && !info.moments) return <p key={day} className="mr-gap" id={markId(day)} data-mark={day}>{riverDayLabel(day)} · no moments</p>
      if (info.state === 'pending' && describing && day !== wanted) return <DayWaiting key={day} day={day} today={today} />
      return <DaySection key={day} store={store} day={day} today={today} info={info} order={order} categoryId={categoryId} creator={creator} query={query}
        slots={slots} arrows={arrows} motion={motion} onOpen={onOpen} />
    })}
  </div>
}

function GameChips({ facets, slots, categoryId, total, month, onGame }: {
  facets: readonly RankedFacet[]; slots: ReadonlyMap<string, number>; categoryId: string; total: number | null; month: string | undefined; onGame: (value: string) => void
}) {
  const chips = [...facets].filter(facet => facet.categoryId).sort((a, b) => b.count - a.count).slice(0, 4)
    .map(facet => ({ value: riverFacetValue(facet), name: facet.category || 'Unknown game', count: facet.count as number | null }))
  if (categoryId && !chips.some(chip => chip.value === categoryId)) {
    const facet = facets.find(item => riverFacetValue(item) === categoryId)
    chips.push({ value: categoryId, name: facet?.category || (categoryId === ARCHIVE_UNKNOWN_GAME ? 'Unknown game' : 'This game'), count: facet?.count ?? null })
  }
  return <div className="mr-chips" role="group" aria-label={month ? `Game (counts for ${riverMonthName(month)})` : 'Game'}>
    <button type="button" className="mr-chip" aria-pressed={!categoryId} onClick={() => onGame('')}>All games{total != null ? <span>{NUMBER.format(total)}</span> : null}</button>
    {chips.map(chip => <button key={chip.value} type="button" className="mr-chip" aria-pressed={categoryId === chip.value} onClick={() => onGame(chip.value)}>
      <i style={slotStyle(slots.get(chip.value))} aria-hidden="true" />{chip.name}{chip.count != null ? <span>{NUMBER.format(chip.count)}</span> : null}
    </button>)}
  </div>
}

function Tick({ day, info, busiest, on, onJump }: { day: string; info: RiverDayInfo; busiest: number; on: boolean; onJump: (day: string) => void }) {
  const n = Number(day.slice(8))
  const say = `${riverDayLabel(day)} · ${info.state === 'measured' ? `${NUMBER.format(info.moments ?? 0)} moments` : info.state === 'no_measurement' ? 'not recorded' : info.state === 'not_archived' ? 'not archived yet' : 'loading'}`
  const width = info.state === 'measured' ? riverTickWidth(info.moments, busiest) : 0
  return <button type="button" className="mr-tk" data-gap={info.state === 'no_measurement' ? '' : undefined} aria-current={on ? 'location' : undefined}
    aria-label={say} title={say} style={{ '--mr-w': `${width}px` } as CSSProperties} onClick={() => onJump(day)}>
    <span className="mr-tk-n" data-n={n}>{n === 1 || n % 7 === 1 ? n : ''}</span><span className="mr-tk-b" aria-hidden="true" />
  </button>
}

/** "Pick a day": the month as a calendar, each day's count and a line for its biggest; a pick scrolls the river there. */
function RiverPicker({ store, months, scopes, startMonth, picked, today, from, through, phone, anchor, query, order, categoryId, creator, gameSlot, onPick, onClose }: {
  store: RiverStore; months: readonly string[]; scopes: ReadonlyMap<string, RankedScope | null>; startMonth: string; picked: string | null
  today: string; from: string; through: string; phone: boolean; anchor: RefObject<HTMLElement>; query: string
  order: Order; categoryId: string; creator: string
  gameSlot: number | undefined | null; onPick: (day: string) => void; onClose: () => void
}) {
  // While searching, a day's number is its matches among the moments read for it (audit 6), so the calendar follows the river's reads.
  useRiverVersion(store)
  const [month, setMonth] = useState(() => months.includes(startMonth) ? startMonth : months[0]!)
  const index = months.indexOf(month)
  const scope = scopes.get(month) ?? null
  useEffect(() => { if (scope) store.request(scope, 'month') }, [scope, store])
  const read = useRiverRead(store, scope)
  const calendar = read?.data?.days
  const failed = read?.status === 'error'
  const peak = riverMonthPeak(calendar)
  const { lead, days } = pickerCells(month)
  const cells = days.map(day => ({ day, info: day < from || day > today ? null : riverDayInfo(day, calendar, through) }))
  const open = cells.filter(cell => cell.info?.state === 'measured' && (cell.info.moments ?? 0) > 0).map(cell => cell.day)
  const [focus, setFocus] = useState<string | null>(null)
  const current = focus && open.includes(focus) ? focus : picked && open.includes(picked) ? picked : open.length ? open[open.length - 1]! : null
  const dialogRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  useScrollLock(phone)
  // Hung under its button and kept inside the window; hidden until it is placed.
  const [place, setPlace] = useState<CSSProperties>(phone ? {} : { visibility: 'hidden' })
  const placed = phone || place.visibility !== 'hidden'
  // Focus the day you're on (else the newest with moments) once the month's days are in; the dialog itself until then.
  // A hidden dialog can't take focus, so this waits until it is placed.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !placed) return
    const active = document.activeElement
    if (active && active !== dialog && dialog.contains(active)) return
    const cell = current ? gridRef.current?.querySelector<HTMLElement>(`[data-day="${current}"]`) : null
    ;(cell ?? dialog).focus({ preventScroll: true })
  }, [current, read?.status, placed])
  useLayoutEffect(() => {
    if (phone) return
    const set = () => {
      const button = anchor.current, dialog = dialogRef.current
      if (!button || !dialog) return
      const at = button.getBoundingClientRect()
      setPlace({ left: Math.max(12, Math.min(at.left, window.innerWidth - dialog.offsetWidth - 12)), top: Math.max(8, Math.min(at.bottom + 6, window.innerHeight - dialog.offsetHeight - 12)) })
    }
    set()
    window.addEventListener('resize', set)
    return () => window.removeEventListener('resize', set)
  }, [phone, anchor, month, read?.status])
  const step = (by: 1 | -1) => { const next = months[index + by]; if (next) { setMonth(next); setFocus(null) } }
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!current) return
    const by = ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 } as Record<string, number>)[event.key]
    let next: string | undefined
    if (event.key === 'Home') next = open[0]
    else if (event.key === 'End') next = open[open.length - 1]
    else if (by) {
      const target = riverAddDays(current, by)
      next = by > 0 ? open.find(day => day >= target) : [...open].reverse().find(day => day <= target)
    } else return
    event.preventDefault()
    if (!next) return
    setFocus(next)
    gridRef.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus()
  }
  return <div className="mr-layer" data-phone={phone ? '' : undefined}>
    <div className="mr-scrim" aria-hidden="true" onClick={onClose} />
    <div className="mr-pk" ref={dialogRef} role="dialog" aria-modal="true" aria-label="Pick a day" tabIndex={-1}
      style={{ ...(phone ? {} : place), ...(gameSlot === null ? {} : slotStyle(gameSlot)) }} onKeyDown={event => dialogKeys(event, dialogRef.current, onClose)}>
      <div className="mr-pk-nav">
        <button type="button" aria-label="Earlier month" disabled={index >= months.length - 1} onClick={() => step(1)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <h2 aria-live="polite">{riverMonthName(month)} {month.slice(0, 4)}</h2>
        <button type="button" aria-label="Later month" disabled={index <= 0} onClick={() => step(-1)}><ChevronRight size={16} aria-hidden="true" /></button>
        <button type="button" className="mr-pk-x" aria-label="Close" onClick={onClose}><X size={18} aria-hidden="true" /></button>
      </div>
      {read?.status === 'error' && scope ? <p className="mr-pk-error" role="status">{read.error} <button type="button" className="mr-link" onClick={() => store.retry(scope, 'month')}>Try again</button></p> : null}
      <div className="mr-pk-grid" ref={gridRef} onKeyDown={move} aria-busy={scope && (!read || read.status === 'loading') ? true : undefined}>
        {WEEKDAYS.map(weekday => <span key={weekday} className="mr-pk-wd" aria-hidden="true">{weekday}</span>)}
        {Array.from({ length: lead }, (_, at) => <span key={`pad-${at}`} className="mr-pc mr-pc-pad" aria-hidden="true" />)}
        {cells.map(({ day, info }) => {
          const n = Number(day.slice(8)), isToday = day === today ? '' : undefined
          // A day you can't pick still says its date and why (audit 14); its bare number is hidden from screen readers.
          const said = (state: string) => <><span className="mr-pc-d" aria-hidden="true">{n}</span><span className="mr-sr">{riverDayLong(day)}, {state}</span></>
          if (!info) return day > today ? <span key={day} className="mr-pc mr-pc-off" aria-hidden="true"><span className="mr-pc-d">{n}</span></span>
            : <span key={day} className="mr-pc mr-pc-off" title={`Before the archive starts on ${riverDateLong(from)}`}>{said(`before the archive starts on ${riverDateLong(from)}`)}</span>
          if (info.state === 'no_measurement') return <span key={day} className="mr-pc mr-pc-none" title={`${riverDayLabel(day)} · not recorded`}><span className="mr-hatch" aria-hidden="true" />{said('not recorded')}</span>
          if (info.state !== 'measured' || !info.moments) {
            const state = info.state === 'not_archived' ? 'not archived yet' : info.state === 'pending' ? failed ? 'couldn’t load' : 'loading' : 'no moments'
            return <span key={day} className="mr-pc mr-pc-empty" data-today={isToday} title={`${riverDayLabel(day)} · ${state}`}>{said(isToday === '' ? `today, ${state}` : state)}</span>
          }
          const scale = pickerScale(info.best?.chatPerMin, peak)
          const who = info.best ? info.best.displayName || info.best.login : ''
          const total = `${NUMBER.format(info.moments)} moment${info.moments === 1 ? '' : 's'}`
          // Searching: the day's matches among the moments read for it, "+" while more of it is unread, "·" before it is read.
          const dayRead = query ? store.get(riverDayScope(day, order, categoryId, creator)) : undefined
          const hits = query && dayRead?.status === 'ready' ? dayRead.items.filter(moment => matches(moment, query)).length : null
          const partial = Boolean(dayRead?.cursor)
          const say = !query ? `${riverDayLong(day)}, ${total}${info.best && who ? `, biggest ${figure(info.best.chatPerMin)} chat a minute by ${who}` : ''}`
            : hits == null ? `${riverDayLong(day)}, ${total}, not searched yet`
              : partial ? `${riverDayLong(day)}, ${NUMBER.format(hits)} match “${query}” among the first ${NUMBER.format(dayRead?.items.length ?? 0)} of ${total}`
                : `${riverDayLong(day)}, ${NUMBER.format(hits)} of ${total} match “${query}”`
          const shown = !query ? NUMBER.format(info.moments) : hits == null ? '·' : `${NUMBER.format(hits)}${partial ? '+' : ''}`
          return <button key={day} type="button" className="mr-pc" data-day={day} data-on={day === picked ? '' : undefined} data-today={isToday}
            aria-current={day === picked ? 'date' : undefined} aria-label={say} title={say} tabIndex={day === current ? 0 : -1}
            style={{ '--mr-k': scale.toFixed(2) } as CSSProperties} onClick={() => onPick(day)}>
            <span className="mr-pc-d" aria-hidden="true">{n}</span><span className="mr-pc-c" aria-hidden="true">{shown}</span>
            {scale && !query ? <span className="mr-pc-l" aria-hidden="true" /> : null}
          </button>
        })}
      </div>
      <p className="mr-pk-foot">{query
        ? 'While searching, each number counts the day’s matches among its loaded moments: + means more of the day is unread, · that it isn’t searched yet. Hatched days weren’t recorded.'
        : 'The number is the day’s moments; the line is its biggest. Hatched days weren’t recorded.'}</p>
    </div>
  </div>
}

/** The archive's detail card in a drawer (a sheet on phones); ‹ › step through the row it came from. */
function RiverDetail({ store, opened, query, phone, motion, avatar, categoryId, gameName, creator, onMove, onClose, onShowDay }: {
  store: RiverStore; opened: Opened; query: string; phone: boolean; motion: boolean; avatar: Avatar; categoryId: string; gameName: string | null; creator: string
  onMove: (moment: RankedMoment) => void; onClose: () => void; onShowDay: (day: string) => void
}) {
  const { source } = opened
  const read = useRiverRead(store, source.scope)
  // Its row's read, made again when the archive's reads were renewed under an open card.
  useEffect(() => { store.request(source.scope, source.kind === 'day' ? 'day' : 'month') }, [store, source])
  const items = read?.items ?? []
  const list = query ? items.filter(moment => matches(moment, query)) : items
  const index = list.findIndex(moment => moment.key === opened.key)
  const moment = index >= 0 ? list[index] : items.find(item => item.key === opened.key)
  const cursor = read?.cursor
  useEffect(() => {
    if (source.kind === 'day' && cursor && index >= 0 && index >= list.length - 2) store.loadMore(source.scope, 'day')
  }, [source, cursor, index, list.length, store])
  const gone = read?.status === 'ready' && !moment
  useEffect(() => { if (gone) onClose() }, [gone, onClose])
  useScrollLock(phone)
  const dialogRef = useRef<HTMLDivElement>(null)
  // Focus moves in when the card first shows, before it paints, so Esc and Tab reach it even right after Back, Forward or a reload.
  // A shared link can open this before its moment has arrived (audit 14); stepping to another moment keeps focus where it is.
  const showing = Boolean(moment || read?.status === 'error')
  useLayoutEffect(() => { if (showing) dialogRef.current?.focus({ preventScroll: true }) }, [showing])
  // Phones (board phone 4, audit 13): the card's place in its row, Next (reading the row's next page first when it must) and Compare, as History passes them.
  const waiting = useRef<number | null>(null)
  useEffect(() => {
    const want = waiting.current
    if (want == null) return
    const row = list[want]
    if (row) { waiting.current = null; onMove(row) }
    else if (!read?.more) waiting.current = null
    // Only the rows arriving (or the read ending) moves Next on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length, read?.more])
  const loadCompare = useCallback((wanted: { id: string; login: string; at: number }, signal: AbortSignal) =>
    archiveCompareMoment(wanted, items, async (readScope, next, firstRank) => {
      const page = await fetchRankedDiscovery(readScope, signal, next, firstRank)
      signal.throwIfAborted()
      return store.checked(page)
    }), [items, store])
  const nightAvatar = useCallback((login: string) => avatar({ login, displayName: login }), [avatar])
  if (!moment && read?.status === 'error') return <div className="mr-layer" data-phone={phone ? '' : undefined}>
    <div className="mr-scrim" aria-hidden="true" onClick={onClose} />
    <div className="mr-dt mr-seek" ref={dialogRef} role="dialog" aria-modal="true" aria-label="Moment unavailable" tabIndex={-1}
      onKeyDown={event => dialogKeys(event, dialogRef.current, onClose)}>
      <p role="status">{read.error}</p>
      <div className="mr-seek-acts"><button type="button" onClick={() => store.retry(source.scope, source.kind === 'day' ? 'day' : 'month')}>Try again</button>
        <button type="button" onClick={onClose}>Close</button></div>
    </div>
  </div>
  if (!moment) return null
  const nights = read?.data?.nights ? archiveNightMinutes(read.data.nights) : null
  const minute = archiveMinuteOf(moment.at)
  const night = minute != null ? nights?.get(minute) ?? null : null
  // The phone card's night panel takes the night itself, found by its minute as History does.
  const nightRow = minute != null ? read?.data?.nights?.find(item => item.at === minute) ?? null : null
  const day = source.kind === 'day' ? source.day : riverMomentDay(moment.at)
  const link = new URLSearchParams()
  if (day) link.set('day', day)
  link.set('pick', moment.detectionId)
  if (categoryId) link.set('categoryId', categoryId)
  if (creator) { link.set('scope', 'creator'); link.set('creator', creator) }
  const newest = source.kind === 'day' && read?.data?.sort === 'newest'
  const next = phone ? archiveNext(list, moment.key, source.kind === 'day' && Boolean(cursor) && !query) : null
  const onNext = () => {
    if (!next) return
    if (next.moment) { onMove(next.moment); return }
    waiting.current = next.position - 1
    store.loadMore(source.scope, 'day')
  }
  const where = source.kind === 'day' ? riverDayLabel(source.day) : riverMonthName(source.month)
  const total = query ? list.length : read?.data?.eligibility.rankedDetections ?? list.length
  const phoneCard: ArchiveCardPhone | undefined = phone ? {
    rank: archiveRankWords(index >= 0 ? index + 1 : moment.rank, total, { game: gameName, creator: creator || null, query, where, day: source.kind === 'day', newest }),
    next, onNext, browsing: false, night: nightRow, loadCompare, nightAvatar,
  } : undefined
  return <div className="mr-layer" data-phone={phone ? '' : undefined}>
    <div className="mr-scrim" aria-hidden="true" onClick={onClose} />
    <div className="mr-dt" ref={dialogRef} role="dialog" aria-modal="true" aria-label={`Moment: ${moment.displayName || moment.login}`} tabIndex={-1}
      onKeyDown={event => dialogKeys(event, dialogRef.current, onClose)}>
      <Suspense fallback={<p className="mr-note" role="status">Loading the moment…</p>}>
        <MomentsArchiveCard moment={moment} archive newest={newest} phone={phoneCard}
          rankTotal={read?.data?.eligibility.rankedDetections ?? null} scopeLabel={source.kind === 'day' ? riverDayLabel(source.day) : riverMonthName(source.month)}
          motion={motion} avatar={avatar(moment)} shareHref={`${window.location.origin}/analytics/moments?${link.toString()}`} night={night}
          onShowDay={source.kind === 'best' ? onShowDay : undefined} onStep={direction => { const next = list[index + direction]; if (next) onMove(next) }}
          canPrevious={index > 0} canNext={index >= 0 && index < list.length - 1} onClose={onClose} />
      </Suspense>
    </div>
  </div>
}

/** How many of a day's moments a shared link reads before it asks to look further: five pages, then the reader decides. */
const PICK_SEEK = RIVER_DAY_LIMIT * 5
type PickTarget = { day: string; id: string }
type Archive = 'checking' | 'failed' | 'unavailable' | 'empty' | 'ready'

/**
 * A shared moment (?day=…&pick=…) while its day is read: the link stays in the address the whole time,
 * up to five pages are read for it, then the reader can look further, retry a failed read, or show the day.
 */
function SharedPick({ store, target, scope, archive, notOpen = false, from, inArchive, filtered, phone, onFound, onRetryArchive, onShowDay, onClose }: {
  store: RiverStore; target: PickTarget; scope: RankedScope; archive: Archive; notOpen?: boolean; from: string; inArchive: boolean; filtered: boolean; phone: boolean
  onFound: (moment: RankedMoment) => void; onRetryArchive: () => void; onShowDay: (day: string) => void; onClose: () => void
}) {
  const reading = archive === 'ready' && inArchive
  const read = useRiverRead(store, reading ? scope : null)
  const [until, setUntil] = useState(PICK_SEEK)
  useEffect(() => { if (reading) store.request(scope, 'day') }, [reading, store, scope])
  const found = read?.items.find(item => item.detectionId === target.id) ?? null
  const status = archive === 'checking' ? 'checking' : archive === 'failed' ? 'archive-failed' : archive === 'empty' ? 'empty' : archive === 'unavailable' ? 'unavailable'
    : !inArchive ? 'outside' : !read || read.status === 'loading' ? 'reading' : read.status === 'error' ? 'failed'
      : found ? 'found' : read.more ? 'reading' : read.error ? 'more-failed' : !read.cursor ? 'missing' : read.items.length >= until ? 'paused' : 'reading'
  useEffect(() => { if (found) onFound(found) }, [found, onFound])
  useEffect(() => {
    if (status === 'reading' && read?.status === 'ready' && read.cursor && !read.more && !read.error && read.items.length < until) store.loadMore(scope, 'day')
  }, [status, read, until, store, scope])
  useScrollLock(phone)
  const dialogRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { dialogRef.current?.focus({ preventScroll: true }) }, [])
  if (status === 'found') return null
  const date = riverDayLong(target.day)
  const loaded = read?.items.length ?? 0
  const message = status === 'checking' ? 'Checking which days the archive holds…'
    : status === 'archive-failed' ? notOpen ? 'The archive isn’t open, so this moment can’t be found yet.' : 'The archive’s dates couldn’t be checked, so this moment can’t be found yet.'
      : status === 'empty' ? 'The archive has no settled days yet, so this moment can’t be found yet.'
      : status === 'unavailable' ? 'This server’s archive can’t list days yet, so this moment can’t be opened here.'
        : status === 'outside' ? from && target.day < from ? `${date} is before the archive starts on ${riverDateLong(from)}.`
          : `${date} isn’t in the archive yet. A day joins once it’s over and its streams have ended and settled.`
          : status === 'reading' ? `Finding the shared moment on ${date}…${loaded ? ` Read ${NUMBER.format(loaded)} of the day’s moments so far.` : ''}`
            : status === 'more-failed' && !read?.cursor ? read?.error
            : status === 'failed' || status === 'more-failed' ? `Couldn’t read ${date}’s moments${loaded ? ` past the first ${NUMBER.format(loaded)}` : ''}. The link is kept; try again.`
              : status === 'paused' ? `The shared moment isn’t in the first ${NUMBER.format(loaded)} of ${date}’s moments.`
                : `This moment isn’t in the archive for ${date}${filtered ? ' with these filters' : ''}. The link may be incomplete, or the day was rebuilt since it was shared.`
  const retry = status === 'archive-failed' || status === 'empty' ? onRetryArchive : status === 'failed' || (status === 'more-failed' && !read?.cursor) ? () => store.retry(scope, 'day') : status === 'more-failed' ? () => store.loadMore(scope, 'day', true) : null
  return <div className="mr-layer" data-phone={phone ? '' : undefined}>
    <div className="mr-scrim" aria-hidden="true" onClick={onClose} />
    <div className="mr-dt mr-seek" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="mr-seek-title" aria-busy={status === 'reading' || status === 'checking'}
      tabIndex={-1} onKeyDown={event => dialogKeys(event, dialogRef.current, onClose)}>
      <h2 id="mr-seek-title">Shared moment</h2>
      <p className="mr-seek-msg" role="status">{message}</p>
      <div className="mr-seek-acts">
        {retry ? <button type="button" className="mr-seek-go" onClick={retry}>{status === 'empty' ? 'Check again' : status === 'more-failed' && !read?.cursor ? 'Refresh day' : 'Try again'}</button> : null}
        {status === 'paused' ? <button type="button" className="mr-seek-go" onClick={() => setUntil(value => value + PICK_SEEK)}>Keep looking</button> : null}
        {inArchive && archive === 'ready' && status !== 'reading' ? <button type="button" onClick={() => onShowDay(target.day)}>Show {riverDayLabel(target.day)}</button> : null}
        <button type="button" onClick={onClose}>Close</button>
      </div>
    </div>
  </div>
}

function Notice({ title, body, retry, retryLabel = 'Try again' }: { title: string; body: string; retry?: () => void; retryLabel?: string }) {
  return <section className="moments-notice maa-notice mr-notice" role="status"><h2>{title}</h2><p>{body}</p>
    <div className="maa-notice-actions">{retry ? <button type="button" onClick={retry}>{retryLabel}</button> : null}<Link to="/analytics/moments?view=recent">Browse Latest moments</Link></div>
  </section>
}

/**
 * The Moments page (Aron's pick A + calendar picker, 28 Nov): Live now, then every day back to the
 * archive's start, each a sideways row of its moments; a month rail and a calendar to jump with.
 * Every number is the server's: the archive's reads, day by day as they scroll near.
 */
export function MomentsRiver({ avatar }: { avatar: Avatar }) {
  const [params, setParams] = useSearchParams()
  const latest = useRef(params)
  useLayoutEffect(() => { latest.current = params }, [params])
  const update = useCallback((changes: Record<string, string | null>) => {
    const next = new URLSearchParams(latest.current)
    for (const [key, value] of Object.entries(changes)) { if (value) next.set(key, value); else next.delete(key) }
    latest.current = next
    setParams(next, { replace: true })
  }, [setParams])
  // History's old links land here: the river is the archive now. History's own filters are translated or dropped with the view,
  // so a filtered bookmark (?view=history&sort=volume&day=…) stays on the river instead of turning into Latest's (audit 12).
  useEffect(() => {
    if (params.get('view') !== 'history' && params.get('collection') !== 'history') return
    const next = new URLSearchParams(params)
    if (next.get('collection') === 'history' && next.has('creator') && !next.has('scope')) next.set('scope', 'creator')
    if (next.get('sort') === 'newest' && !next.has('order')) next.set('order', 'newest')
    if (next.get('categoryMissing') === 'true' && !next.has('categoryId')) next.set('categoryId', ARCHIVE_UNKNOWN_GAME)
    if (!next.has('categoryId') && next.get('category')) next.set('archiveGame', next.get('category')!)
    for (const key of ['view', 'collection', 'calendar', 'categoryMissing', ...LATEST_PARAMS]) next.delete(key)
    latest.current = next
    setParams(next, { replace: true })
  }, [params, setParams])

  const phone = useMatchMedia(RIVER_PHONE_QUERY)
  const motion = useAnalyticsMotionEnabled()
  const saved = useSavedMoments()
  const creator = params.get('scope') === 'creator' || (!params.has('scope') && params.get('collection') === 'history') ? (params.get('creator') || '').trim().toLowerCase() : ''
  const categoryId = gameValue(params.get('categoryId'))
  const legacyGame = categoryId ? '' : params.get('archiveGame') || params.get('category') || ''
  const order: Order = params.get('order') === 'newest' ? 'newest' : 'biggest'
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()

  const retention = useRankedRetention(true, creator)
  const from = retention.from || '', through = retention.throughExclusive || ''
  const today = (retention.serverToday || through).slice(0, 10)
  const checked = Boolean(from && through && riverValidDay(today) && retention.schemaVersion === 2 && from <= today)
  const store = useRiverStore(checked ? JSON.stringify([from, through, retention.certificateGeneration ?? '', retention.manualVersion ?? 0, creator]) : '',
    checked ? { start: from, through, generation: retention.certificateGeneration ?? null } : null)
  useRiverMonths(store)
  const archiveChanged = store.archiveChanged
  const ready = checked && !archiveChanged
  const months = useMemo(() => ready ? riverMonths(from, today) : [], [ready, from, today])
  const scopes = useMemo(() => new Map(months.map(month => [month, riverMonthScope(month, from, through, categoryId, creator)])), [months, from, through, categoryId, creator])
  // The chips count the newest month with archived days, every game (so a picked game keeps its siblings).
  const bookmarkMonth = (params.get('day') || params.get('month') || '').slice(0, 7)
  const chipMonth = legacyGame && months.includes(bookmarkMonth) ? bookmarkMonth : months.find(month => scopes.get(month))
  const chipScope = useMemo(() => chipMonth ? riverMonthScope(chipMonth, from, through, '', creator) : null, [chipMonth, from, through, creator])
  useEffect(() => { if (chipScope) store.request(chipScope, 'month') }, [chipScope, store])
  const chipRead = useRiverRead(store, chipScope)
  // Retry once while the endpoints disagree. A successfully read new range can recover again later.
  const recovery = useRef<{ creator: string; from: string; through: string } | null>(null)
  const invalidateArchive = retention.invalidate
  useEffect(() => {
    const prior = recovery.current
    if (archiveChanged && prior?.creator !== creator) {
      recovery.current = { creator, from, through }
      invalidateArchive()
    } else if (chipRead?.status === 'ready' && prior && (prior.creator !== creator || prior.from !== from || prior.through !== through)) {
      recovery.current = null
    }
  }, [archiveChanged, chipRead?.status, creator, from, invalidateArchive, through])
  const facets = useMemo(() => chipRead?.data?.facets ?? [], [chipRead?.data?.facets])
  useEffect(() => {
    if (!legacyGame || chipRead?.status !== 'ready') return
    const ids = facets.filter(game => game.category === legacyGame && game.categoryId)
    if (ids.length === 1) update({ categoryId: ids[0]!.categoryId!, archiveGame: null })
  }, [legacyGame, chipRead?.status, facets, update])
  const slots = useMemo(() => riverGameSlots(facets), [facets])
  // A month's count, or 'none' when nothing in it was recorded: the availability's months, else the month's own read (audit 9).
  const monthCount = (month: string): number | 'none' | null => {
    const listed = retention.months?.find(item => item.month === month)
    const read = store.get(scopes.get(month) ?? null)
    if (listed?.state === 'no_measurement' || (!listed && read?.status === 'ready' && read.data?.coverage.state === 'none' && !read.data.eligibility.totalDetections)) return 'none'
    if (categoryId) return read?.data?.eligibility.totalDetections ?? null
    return listed?.moments ?? read?.data?.eligibility.totalDetections ?? null
  }

  // What you're on: the last mark above the sticky bar's edge.
  const [mark, setMark] = useState<RiverMark>('live')
  // Live now's heading as it reads (Featured stream, Recent moments), for the phone bar.
  const [liveName, setLiveName] = useState('Live now')
  const currentMonth = mark === 'live' ? months[0] ?? '' : mark.slice(0, 7)
  useEffect(() => { const scope = scopes.get(currentMonth); if (scope) store.request(scope, 'month') }, [currentMonth, scopes, store])
  const rootRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const header = document.querySelector<HTMLElement>('.site-header')
    const set = () => {
      // The site header scrolls away on a phone (≤719px), so the bar sticks to the top there.
      const stuck = header && /sticky|fixed/.test(getComputedStyle(header).position)
      root.style.setProperty('--mr-top', `${stuck ? header.offsetHeight : 0}px`)
      root.style.setProperty('--mr-stick', `${stickyRef.current?.offsetHeight ?? 0}px`)
    }
    set()
    window.addEventListener('resize', set)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set)
    if (header) observer?.observe(header)
    if (stickyRef.current) observer?.observe(stickyRef.current)
    return () => { window.removeEventListener('resize', set); observer?.disconnect() }
  }, [phone])
  const edge = () => stickyRef.current?.getBoundingClientRect().bottom ?? 0
  // Where the sticky bar's bottom sits once it sticks: a jump from the top of the page lands under it there, not where the bar starts.
  const landing = () => {
    const bar = stickyRef.current
    if (!bar) return 0
    const top = parseFloat(getComputedStyle(bar).top)
    return Number.isFinite(top) ? top + bar.offsetHeight : bar.getBoundingClientRect().bottom
  }
  // A jump's mark: held until you scroll yourself (audit 10), and for a far jump also kept in place while the rows above it load.
  const hold = useRef<{ mark: string; until: number; correct: boolean } | null>(null)
  useEffect(() => {
    let frame = 0
    const read = () => {
      frame = 0
      const want = hold.current
      if (want && Date.now() <= want.until) { setMark(want.mark); return }
      // A jump lands its mark 8px under the bar, so the line sits below that. Marks run top to bottom: find the last one above it by halving (audit 15).
      const line = edge() + 10
      const marks = mainRef.current?.querySelectorAll<HTMLElement>('[data-mark]')
      let low = 0, high = (marks?.length ?? 0) - 1, current: RiverMark = 'live'
      while (marks && low <= high) {
        const mid = (low + high) >> 1
        if (marks[mid]!.getBoundingClientRect().top <= line) { current = marks[mid]!.dataset.mark!; low = mid + 1 } else high = mid - 1
      }
      setMark(current)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(read) }
    read()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (frame) cancelAnimationFrame(frame) }
  }, [ready, phone])

  // A jump puts its mark just under the sticky bar. A far one is instant, then held there while the rows above it load.
  const jumpTo = useCallback((target: string, instant = false) => {
    const element = document.getElementById(markId(target))
    if (!element) return
    const delta = element.getBoundingClientRect().top - landing() - 8
    const near = Math.abs(delta) < window.innerHeight * 2
    const smooth = near && motion && !instant
    window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: smooth ? 'smooth' : 'auto' })
    hold.current = { mark: target, until: Date.now() + 8000, correct: !smooth }
    setMark(target)
  }, [motion])
  useEffect(() => {
    const main = mainRef.current
    if (!main || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const want = hold.current
      if (!want?.correct) return
      if (Date.now() > want.until) { hold.current = null; return }
      const element = document.getElementById(markId(want.mark))
      if (element) window.scrollTo({ top: Math.max(0, window.scrollY + element.getBoundingClientRect().top - landing() - 8), behavior: 'auto' })
    })
    observer.observe(main)
    // Only your own scroll lets go: a wheel, a touch, a scrolling key, or a press on the page or its scrollbar.
    // A press on a control (Pick a day, a card, the rail) or a key in a field or the calendar keeps the jump (audit 10).
    const release = () => { hold.current = null }
    const control = (target: EventTarget | null, selector: string) => target instanceof Element && target.closest(selector) != null
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!RIVER_SCROLL_KEYS.has(event.key) || control(event.target, 'input, textarea, select, [contenteditable], [role="dialog"]')) return
      if (event.key === ' ' && control(event.target, 'button, a')) return
      release()
    }
    const onPointer = (event: globalThis.PointerEvent) => { if (!control(event.target, 'button, a, input, select, textarea, label, [role="dialog"]')) release() }
    window.addEventListener('wheel', release, { passive: true })
    window.addEventListener('touchstart', release, { passive: true })
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      observer.disconnect()
      window.removeEventListener('wheel', release)
      window.removeEventListener('touchstart', release)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [ready, phone])
  // A link's day or month, once the archive's days are known.
  const started = useRef(false)
  useEffect(() => {
    if (!ready || started.current) return
    started.current = true
    const start = riverStartMark(latest.current, from, today)
    if (start) requestAnimationFrame(() => jumpTo(start, true))
  }, [ready, from, today, jumpTo])

  // The open moment is the address's (?day=…&pick=…), so a shared link, a refresh, Back and Forward open the same detection.
  const location = useLocation()
  const navigate = useNavigate()
  const pickId = params.get('pick'), linkDay = params.get('day')
  // The day a link asks for reads at once, before its month says what it holds (audit 15).
  const wanted = riverValidDay(linkDay) ? linkDay : null
  const target = useMemo<PickTarget | null>(() => riverValidDay(linkDay) && pickId ? { day: linkDay!, id: pickId } : null, [linkDay, pickId])
  const pickScope = useMemo(() => target ? riverDayScope(target.day, order, categoryId, creator) : null, [target, order, categoryId, creator])
  // Which row an open card steps through: the one it was opened from, else its day once the shared link's read finds it.
  const inArchive = Boolean(ready && !legacyGame && target && target.day >= from && target.day < through)
  const [hint, setHint] = useState<({ id: string; day: string; store: RiverStore } & Opened) | null>(null)
  const opened: Opened | null = inArchive && target && hint && !hint.store.archiveChanged && hint.id === target.id && hint.day === target.day
    ? { source: hint.source, key: hint.key } : null
  const opener = useRef<HTMLElement | null>(null)
  // An entry the river pushed for a card closes by going back to the river's own entry, so Forward opens it again.
  const pushedByRiver = (location.state as { riverOpen?: unknown } | null)?.riverOpen === true
  const closing = useRef(false)
  const afterClose = useRef<string | null>(null)
  const setPick = useCallback((moment: RankedMoment, day: string, push: boolean) => {
    const next = new URLSearchParams(latest.current)
    next.set('day', day)
    next.set('pick', moment.detectionId)
    latest.current = next
    setParams(next, push ? { state: { riverOpen: true, ...routeScrollState('keep') } } : { replace: true, state: location.state })
  }, [setParams, location.state])
  const openMoment = useCallback<OpenMoment>((source, moment, from) => {
    const day = source.kind === 'day' ? source.day : riverMomentDay(moment.at)
    if (!day) return
    opener.current = from
    setHint({ id: moment.detectionId, day, source, key: moment.key, store })
    setPick(moment, day, true)
  }, [setPick, store])
  const moveMoment = useCallback((moment: RankedMoment) => {
    if (!hint) return
    const day = hint.source.kind === 'day' ? hint.source.day : riverMomentDay(moment.at)
    if (!day) return
    setHint({ ...hint, id: moment.detectionId, day, key: moment.key })
    setPick(moment, day, false)
  }, [hint, setPick])
  const foundPick = useCallback((moment: RankedMoment) => {
    if (!target || !pickScope) return
    setHint({ id: target.id, day: target.day, source: { kind: 'day', day: target.day, scope: pickScope }, key: moment.key, store })
  }, [target, pickScope, store])
  const closeMoment = useCallback(() => {
    if (closing.current) return
    closing.current = true
    if (pushedByRiver) navigate(-1)
    else update({ pick: null })
  }, [pushedByRiver, navigate, update])
  // Once the address has no moment: focus back on the card it came from, and a day asked for on the way out.
  const shownKey = useRef<string | null>(null)
  useEffect(() => {
    if (target) { if (opened?.key) shownKey.current = opened.key; return }
    closing.current = false
    const key = shownKey.current
    shownKey.current = null
    const card = opener.current?.isConnected ? opener.current
      : key ? [...mainRef.current?.querySelectorAll<HTMLElement>('.mr-card[data-key]') ?? []].find(element => element.dataset.key === key) ?? null : null
    opener.current = null
    card?.focus({ preventScroll: true })
    const day = afterClose.current
    afterClose.current = null
    if (day) requestAnimationFrame(() => jumpTo(day))
  }, [target, opened?.key, jumpTo])

  const [picking, setPicking] = useState(false)
  useEffect(() => { if (target) setPicking(false) }, [target])
  const pickButton = useRef<HTMLButtonElement>(null)
  // Focus goes back to the button that opened the calendar: the rail's, the phone bar's, or the keyboard's Jump to a day (audit 14).
  const pickOpener = useRef<HTMLElement | null>(null)
  const openPicker = useCallback((button: HTMLElement) => { pickOpener.current = button; setPicking(true) }, [])
  const refocusPicker = useCallback(() => {
    const button = pickOpener.current?.isConnected ? pickOpener.current : pickButton.current
    pickOpener.current = null
    button?.focus({ preventScroll: true })
  }, [])
  const closePicker = useCallback(() => { setPicking(false); refocusPicker() }, [refocusPicker])
  const pickDay = useCallback((day: string) => {
    setPicking(false)
    refocusPicker()
    requestAnimationFrame(() => jumpTo(day))
  }, [jumpTo, refocusPicker])
  const showDay = useCallback((day: string) => { afterClose.current = day; closeMoment() }, [closeMoment])

  const arrows = !phone
  // An answer with no settled day yet (unswept, or its first days still settling) is a state of its own, not an error (audit 8).
  const archive: Archive = ready ? 'ready' : retention.notDeployed ? 'unavailable' : retention.error || archiveChanged ? 'failed' : retention.empty ? 'empty'
    : retention.loading || !from ? 'checking' : 'unavailable'
  const swept = retention.archive?.sweptAt ?? null
  // The archive answered unavailable: switched off, or a read failed. Same rank as any other error, under "dates changed".
  const notOpen = !ready && !archiveChanged && retention.notOpen
  const notice = retention.notDeployed ? <Notice title="The archive isn’t on this server yet." body="Live now still shows what’s on." />
    : archiveChanged ? <Notice title="The archive’s dates changed." body="Check again to see which days are settled." retry={invalidateArchive} />
    : notOpen ? <Notice title="The archive isn’t open." body="It may not be switched on yet. Live now still shows what’s on." retry={retention.refresh} retryLabel="Check again" />
    : !ready && retention.error ? <Notice title="The archive’s dates couldn’t be checked." body={retention.error} retry={retention.refresh} />
      : !ready && retention.empty ? <Notice title={swept == null ? 'The archive hasn’t been built yet.' : 'No settled days yet.'}
        body={`${swept == null ? 'Its first sweep hasn’t run. ' : ''}A day joins once it’s over and its streams have ended and settled. Live now shows what’s on.`}
        retry={retention.refresh} retryLabel="Check again" />
        : !ready && (retention.loading || !from) ? <section className="moments-notice maa-notice mr-notice" role="status"><h2>Checking the archive…</h2><p>Checking which days the archive holds.</p></section>
          : !ready ? <Notice title="This server’s archive can’t list days yet." body="Live now and Latest still work." /> : null
  // Behind or stale: how far the archive has settled, with no promise of when the next day lands (audit 8).
  const behind = ready && through < today
  const stale = ready && retention.archive?.freshness === 'stale'
  const sweptAt = swept ? new Date(swept) : null
  const sync = behind || stale ? <p className="mr-sync" role="status">
    {behind ? `Settled through ${riverDateLong(riverAddDays(through, -1))}. Newer days join once they’re over and their streams have settled.` : ''}
    {behind && stale ? ' ' : ''}
    {stale ? `The archive last updated ${sweptAt && Number.isFinite(sweptAt.getTime()) ? WHEN.format(sweptAt) : 'a while ago'}, so it may be behind.` : ''}
  </p> : null
  const body = <>
    <LiveSection query={query} categoryId={categoryId} creator={creator} facets={facets} slots={slots} arrows={arrows} motion={motion} onName={setLiveName} />
    {notice}
    {sync}
    {ready && legacyGame ? <p className="mr-note" role="status">{chipRead?.status === 'loading' ? 'Looking up the game in this bookmark…' : `Pick a game to open this bookmark for “${legacyGame}”, or select All games.`}</p> : null}
    {ready && !legacyGame ? months.map((month, at) => <MonthBlock key={month} store={store} month={month} newest={at === 0} scope={scopes.get(month) ?? null} from={from} through={through}
      today={today} order={order} categoryId={categoryId} creator={creator} query={query} slots={slots} arrows={arrows} motion={motion} count={monthCount(month)}
      wanted={wanted} onOpen={openMoment} />) : null}
    {ready ? <p className="mr-end">The archive starts on {riverDateLong(from)}. Its days run midnight to midnight UTC.</p> : null}
  </>
  const chips = <GameChips facets={facets} slots={slots} categoryId={categoryId} total={chipRead?.data?.eligibility.totalDetections ?? null} month={chipMonth}
    onGame={value => update({ categoryId: value || null, archiveGame: null, pick: null })} />
  const searchBox = <label className="mr-search"><Search size={16} aria-hidden="true" />
    <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={phone ? 'Search moments' : 'Search channel, game or emote'}
      aria-label="Search the loaded moments by channel, game or emote" /></label>
  const creatorPill = creator ? <button type="button" className="mr-creator" aria-label={`Show every channel, not only ${creator}`} onClick={() => update({ scope: null, creator: null, pick: null })}>
    Only {creator}<X size={14} aria-hidden="true" /></button> : null
  const orderControl = <Segmented label="Order" index={order === 'newest' ? 1 : 0} count={2}>
    <button type="button" aria-pressed={order === 'biggest'} onClick={() => update({ order: null })}>Biggest</button>
    <button type="button" aria-pressed={order === 'newest'} onClick={() => update({ order: 'newest' })}>Newest</button>
  </Segmented>
  const savedLink = <Link className="mr-saved" to="/analytics/moments?view=saved">Saved ({saved.items.length})</Link>
  const gameName = !categoryId ? null : categoryId === ARCHIVE_UNKNOWN_GAME ? 'Unknown game' : facets.find(facet => riverFacetValue(facet) === categoryId)?.category ?? null
  const railRead = store.get(scopes.get(currentMonth) ?? null)
  const railDays = ready && currentMonth ? riverMonthDays(currentMonth, from, today) : []
  const busiest = riverMonthBusiest(railRead?.data?.days)
  const pickedDay = mark === 'live' ? today : riverValidDay(mark) ? mark : null
  // A month mark is its own month; a day mark's month is its first seven characters.
  const pickedMonth = mark === 'live' ? today.slice(0, 7) : mark.slice(0, 7)

  return <div className="mr" ref={rootRef} data-motion={motion ? '' : undefined} data-phone={phone ? '' : undefined}>
    {phone ? <>
      <div className="mr-controls mr-controls-phone">{searchBox}{chips}{creatorPill}<div className="mr-phone-row">{orderControl}{savedLink}</div></div>
      <div className="mr-mbar" ref={stickyRef}>
        <div className="mr-mbar-months" role="group" aria-label="Month">
          {months.map(month => <button key={month} type="button" aria-pressed={month === currentMonth} onClick={() => jumpTo(month)}>{riverMonthName(month, true)}</button>)}
        </div>
        <span className="mr-mbar-day">{mark === 'live' ? liveName : riverMarkLabel(mark, today)}</span>
        <button ref={pickButton} type="button" className="mr-pick mr-pick-icon" aria-haspopup="dialog" aria-expanded={picking} aria-label="Pick a day" disabled={!ready}
          onClick={event => openPicker(event.currentTarget)}><CalendarDays size={16} aria-hidden="true" /></button>
      </div>
      <div className="mr-main" ref={mainRef}>{body}</div>
    </> : <>
      <div className="mr-controls" ref={stickyRef}>
        {chips}{searchBox}{orderControl}{creatorPill}{savedLink}
        <button type="button" className="mr-skip" aria-haspopup="dialog" aria-expanded={picking} disabled={!ready} onClick={event => openPicker(event.currentTarget)}>Jump to a day</button>
      </div>
      <div className="mr-grid">
        <div className="mr-main" ref={mainRef}>{body}</div>
        <nav className="mr-rail" aria-label="Jump to a month or day">
          <button ref={pickButton} type="button" className="mr-pick" aria-haspopup="dialog" aria-expanded={picking} disabled={!ready} onClick={event => openPicker(event.currentTarget)}>
            <CalendarDays size={16} aria-hidden="true" />Pick a day</button>
          {months.map(month => {
            const count = monthCount(month)
            return <div key={month} className="mr-rm" data-open={month === currentMonth ? '' : undefined}>
              <button type="button" className="mr-rm-l" aria-current={month === currentMonth ? 'location' : undefined} onClick={() => jumpTo(month)}>
                <span>{riverMonthName(month)}</span>{count === 'none' ? <small>–<span className="mr-sr"> not recorded</span></small> : count != null ? <small>{NUMBER.format(count)}</small> : null}</button>
              {month === currentMonth ? <div className="mr-ticks">{railDays.map(day => <Tick key={day} day={day} info={riverDayInfo(day, railRead?.data?.days, through)}
                busiest={busiest} on={day === mark} onJump={jumpTo} />)}</div> : null}
            </div>
          })}
        </nav>
      </div>
    </>}
    {picking && ready && !target ? <RiverPicker store={store} months={months} scopes={scopes} startMonth={pickedMonth} picked={pickedDay} today={today} from={from} through={through}
      phone={phone} anchor={pickOpener.current?.isConnected ? pickOpener : pickButton} query={query} order={order} categoryId={categoryId} creator={creator} gameSlot={categoryId ? slots.get(categoryId) : null}
      onPick={pickDay} onClose={closePicker} /> : null}
    {opened ? <RiverDetail store={store} opened={opened} query={query} phone={phone} motion={motion} avatar={avatar} categoryId={categoryId} gameName={gameName} creator={creator}
      onMove={moveMoment} onClose={closeMoment} onShowDay={showDay} />
      : !legacyGame && target && pickScope ? <SharedPick store={store} target={target} scope={pickScope} archive={archive} notOpen={notOpen} from={from} inArchive={inArchive}
        filtered={Boolean(categoryId || creator)} phone={phone} onFound={foundPick} onRetryArchive={archiveChanged ? invalidateArchive : retention.refresh} onShowDay={showDay} onClose={closeMoment} /> : null}
  </div>
}
