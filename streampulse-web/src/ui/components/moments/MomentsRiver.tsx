import { Children, Fragment, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { useRankedRetention } from '../../../hooks/useDiscoveryCatalogue'
import { usePublicHubData } from '../../../hooks/usePublicHubData'
import { useRiverMonths, useRiverRead, useRiverStore, useRiverVersion, type RiverStore } from '../../../hooks/useRiverReads'
import { resolveLivePulseMoments } from '../../../lib/figmaSessionAnalytics'
import { fromHubMoment, uniqueDiscoveryMoments, type DiscoveryMoment } from '../../../lib/discoveryMoments'
import { LATEST_PARAMS, MOMENT_LINK_PARAMS, linkedMoment, shownOnMomentsPage } from '../../../lib/momentsPage'
import { momentComparisonBadge } from '../../../lib/momentComparison'
import { earlyInStream } from '../../../lib/momentsChecked'
import { archiveCompareMoment, archiveNext, archiveRankWords, archiveSearchText } from '../../../lib/momentsArchive'
import { ARCHIVE_UNKNOWN_GAME, archiveMinuteOf, archiveNightMinutes } from '../../../lib/discoveryArchive'
import { fetchRankedDiscovery, type RankedFacet, type RankedMoment, type RankedScope } from '../../../lib/discoveryRanked'
import { useSavedMoments } from '../../../lib/savedDiscoveryMoments'
import { emoteImageUrlFromIdentity } from '../../../lib/emoteAssetUrl'
import { momentRowClock } from '../../../lib/formatStreamOffset'
import type { NearbyClip } from '../../../lib/momentNearbyClip'
import {
  RIVER_BEST_MIN, RIVER_DAY_LIMIT, RIVER_PHONE_QUERY, RIVER_SEARCH_STEP, pickerCells, pickerScale, riverAddDays, riverBestPicks, riverDateLong, riverDayInfo, riverDayLabel, riverDayLong,
  riverDayMeta, riverDayName, riverDayScope, riverFacetValue, riverGameShort, riverGameSlots, riverLine, riverLiveGame, riverLiveOrder, riverLinePath, riverLinePeak,
  riverMarkLabel, riverMomentDay, riverMonthBusiest, riverMonthDays, riverMonthName, riverMonthPeak, riverMonthRunning, riverMonthScope, riverMonths,
  riverGraphKey, riverSearch, riverSearchStatus, riverStartMark, riverTickWidth, riverValidDay, type RiverDayInfo, type RiverGraph, type RiverMark, type RiverSearch, type RiverSearchStatus,
} from '../../../lib/momentsRiver'
import { routeScrollState } from '../../../lib/routeScroll'
import { useMatchMedia } from '../../hooks/useMatchMedia'
import { useAnalyticsMotionEnabled } from '../../motion/motionEnabled'
import { EmoteImg } from '../analytics/EmoteImg'
import { GameArt } from '../hub/v5/HubV5Rack'
import { isExactCategoryBoxArt } from '../../../lib/momentCategoryArtwork'
import { Segmented } from './Segmented'
import { MomentPictureFrame, useMomentPicture } from './MomentStreamCard'
import { useMomentAge } from './useMomentRelativeAge'
import type { ArchiveCardPhone } from './MomentsArchiveCard'
import './moments-archive.css'
import './moments-river.css'

/** Tabbing along a row: the row's snap would leave every second card part way off a phone's screen. A pointer's focus is left alone. */
function showFocusedCard({ target, currentTarget }: FocusEvent<HTMLElement>): void {
  if (!(target instanceof HTMLElement) || !target.matches(':focus-visible')) return
  const card = [...currentTarget.children].find(child => child.contains(target))
  if (!card) return
  // Coming back from a moment puts focus on a card already in view: the row stays where the reader left it.
  const box = card.getBoundingClientRect(), row = currentTarget.getBoundingClientRect()
  if (box.left >= row.left - 1 && box.right <= row.right + 1) return
  card.scrollIntoView?.({ block: 'nearest', inline: 'start' })
}

// The detail card is the archive's (kept, as Aron asked); it loads when a moment opens.
const MomentsArchiveCard = lazy(() => import('./MomentsArchiveCard').then(module => ({ default: module.MomentsArchiveCard })))
// Only a page without its past days shows this; if it can't load, the plain line stands.
const RecentRecaps = lazy(() => import('./RecentRecaps').then(module => ({ default: module.RecentRecaps }), () => ({ default: ({ fallback }: { lead?: string; fallback: ReactNode }) => <>{fallback}</> })))

type Avatar = (moment: Pick<RankedMoment, 'login' | 'displayName' | 'profileImageUrl'>) => ReactNode
type Order = 'biggest' | 'newest'
/** Where an open moment's row came from: one day's read, or a month's biggest. */
type Source = { kind: 'day'; day: string; scope: RankedScope } | { kind: 'best'; month: string; scope: RankedScope }
const NO_MOMENTS: RankedMoment[] = []
type Opened = { source: Source; key: string }
type OpenMoment = (source: Source, moment: RankedMoment, opener: HTMLElement | null) => void
type CardMoment = Pick<DiscoveryMoment, 'key' | 'login' | 'displayName' | 'category' | 'chatPerMin' | 'topEmotes' | 'at'>
/** What Live now's rows are: the network's live moments from a full, current answer; the featured stream's; or rows kept from an earlier answer. */
type LiveKind = 'live' | 'featured' | 'last'
/** What a Live now card showed, for its sheet: its nearby clip or live frame, and its headline. */
type LivePhoto = { url: string; clip: NearbyClip | null }
type LiveShown = { photo: LivePhoto | null; headline: string; line: RiverGraph['line'] | null }
type OpenLive = (moment: DiscoveryMoment, opener: HTMLElement) => void
/** The sheet's body, the Latest detail: the page supplies it, so the river doesn't carry the page's detail code. */
export type LiveSheet = (moment: DiscoveryMoment, picture: ReactNode, headline: string | undefined, onClose: () => void) => ReactNode
/** The sheet's slide out (M2), the board's 180 ms: the sheet leaves once it has played. */
const LIVE_SHEET_OUT_MS = 180
/** How long the page's arrival (M1) holds after Live now answers: its last card has risen by then. */
const ARRIVAL_MS = 1200

const NUMBER = new Intl.NumberFormat()
const figure = (value?: number | null) => value != null && Number.isFinite(value) ? NUMBER.format(Math.round(value)) : null
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const clock = (at?: number) => at != null && Number.isFinite(at) ? CLOCK.format(at) : null
const WHEN = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
// A card's time is the viewer's clock. In a UTC day's row, a local time on another date says that date and the zone
// (a 00:05 UTC Friday peak is Thursday evening in Phoenix) in the card's name (audit 11). A card in a day's row has room
// for the weekday only, or the tag pushes the emote off the card.
const LOCAL_LABEL = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const LOCAL_LONG = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
const LOCAL_WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })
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
  return { shown: withDay ? `${LOCAL_LABEL.format(at).replace(',', '')} · ${time}${zone ? ` ${zone}` : ''}` : `${LOCAL_WEEKDAY.format(at)} ${time}`, said: `${LOCAL_LONG.format(at).replace(',', '')}, ${time}${zone ? ` ${zone}` : ''}` }
}
/**
 * A Live now moment's time: how long ago on its card. Its name and its sheet's head add the clock, with the day when it isn't
 * today's, since a stream can be live since yesterday.
 */
function liveTime(at: number | undefined, age: string | null): CardTime | null {
  const time = clock(at)
  if (!time || at == null) return null
  const day = localDay(at)
  const when = day === viewerDay() ? time : day === riverAddDays(viewerDay(), -1) ? `Yesterday ${time}` : WHEN.format(at)
  return age ? { shown: age, said: `${age}, ${when}` } : { shown: when, said: when }
}
/** The date on the viewer's own clock. Rows are UTC days, so Today and Yesterday are said only while the two agree. */
const viewerDay = () => localDay(Date.now())
/** Whether the viewer's day starts at another moment than this UTC day. */
const zoneDiffers = (day: string) => new Date(`${day}T00:00:00Z`).getTimezoneOffset() !== 0
/** When a UTC day starts on the viewer's clock, by that day's own offset: the offset changes with the clocks. */
const dayStart = (day: string) => clock(Date.parse(`${day}T00:00:00Z`))
/** A day row's heading. Its date says UTC wherever that isn't the viewer's own day, since the cards under it tell the viewer's time. */
function dayHeading(day: string, today: string) {
  const { name, date } = riverDayName(day, today, viewerDay())
  const beside = date === 'UTC' || !zoneDiffers(day) ? date : date ? `${date} UTC` : 'UTC'
  return <h3>{name}{beside ? <span>{beside}</span> : null}</h3>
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

/**
 * Where a wide screen's sheet starts (S2, 5 Dec): 12px under the controls as they stand when it opens, so it clears them on a
 * page that isn't scrolled too (the CSS keeps it under the stuck controls either way). A phone's sheet comes up from the bottom.
 */
function useSheetTop(ref: RefObject<HTMLDivElement | null>, phone: boolean, showing: boolean | 'moment' | 'error' = true) {
  useLayoutEffect(() => {
    const sheet = ref.current
    if (!sheet || phone || !showing) return
    const bar = sheet.closest('.mr')?.querySelector<HTMLElement>('.mr-controls')
    if (bar) sheet.style.setProperty('--mr-dt-top', `${Math.round(bar.getBoundingClientRect().bottom)}px`)
  }, [ref, phone, showing])
}

/** The × a live card shows (its comparison's; none early in a stream), which Biggest orders Live now by (O2). */
const liveLift = (moment: DiscoveryMoment) => earlyInStream(moment.offsetSeconds) ? null : momentComparisonBadge(moment.comparison, moment.reactionSignal)?.lift ?? null

/** Esc closes a dialog; Tab stays inside it. */
function dialogKeys(event: KeyboardEvent<HTMLElement>, container: HTMLElement | null, onClose: () => void) {
  if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); onClose(); return }
  if (event.key !== 'Tab' || !container) return
  const items = [...container.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input, select, textarea, summary, [tabindex]')]
    // A folded section's own summary is a stop; what it folds away is not, though Chrome still lays it out (checkVisibility says so).
    .filter(item => item.tabIndex >= 0 && item.getClientRects().length > 0 && item.checkVisibility?.() !== false)
  if (!items.length) { event.preventDefault(); return }
  const first = items[0]!, last = items[items.length - 1]!, active = document.activeElement
  if (event.shiftKey && (active === first || active === container)) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
}

/** A card's name: who, how big (a live card's × line, as it shows), the game, the top emote it shows (audit 14), what kind of row, and when. */
const cardLabel = (moment: CardMoment, tag: string | null, time: CardTime | null, headline?: string) => {
  const emote = moment.topEmotes?.[0]?.name
  return [moment.displayName || moment.login, headline ?? (figure(moment.chatPerMin) ? `${figure(moment.chatPerMin)} chat a minute` : null), moment.category,
    emote ? `top emote ${emote}` : null, tag, time?.said].filter(Boolean).join(', ')
}

/** The board's card: the game's colour, its tile, the time, the top emote, the chat line (archive only), the figure. */
function CardBody({ moment, line, live = false, time, art, streamId, photo, onPhotoError, mark }: {
  moment: CardMoment; line: (number | null)[] | null; live?: boolean; time: CardTime | null
  /** The game's exact box art, where the moment carries it (MomentStreamCard's rule); otherwise the cover is found by name. */
  art?: string
  /** The moment's stream, whose game list the cover is looked up in when Twitch has none by name (the Hub's rule). */
  streamId?: string
  /** The moment's own clip frame, over the wash; the chat line then runs along its bottom. */
  photo?: string; onPhotoError?: () => void
  /** A word on the frame that sets this card apart (a month's biggest). */
  mark?: string
}) {
  const emote = moment.topEmotes?.[0]
  const src = emote ? emote.imageUrl ?? emoteImageUrlFromIdentity(emote.provider, emote.id) : undefined
  const path = line ? riverLinePath(line, 200, 56) : null
  const peak = line ? riverLinePeak(line, 56) : null
  return <>
    <span className="mr-frame" data-photo={photo ? '' : undefined}>
      {photo ? <img className="mr-photo" loading="lazy" src={photo} alt="" width={480} height={270} decoding="async" referrerPolicy="no-referrer" onError={onPhotoError} /> : null}
      {/* Live now's cards carry no chat line, so their frame stood empty (live audit, 4 Dec): the game's cover fills it,
          blurred far back, as under a Latest card's line (MomentStreamCard's wash). Nothing shows until the cover is checked. */}
      {!path && moment.category ? <span className="mr-wash" aria-hidden="true"><GameArt url={art} name={moment.category} w={30} h={40} streamIds={[streamId]} /></span> : null}
      {/* The tile is the game's cover, as on the Hub's game cards and the session rail; its initials while there is none. */}
      <span className="mr-art" aria-hidden="true">{moment.category ? <GameArt url={art} name={moment.category} w={30} h={40} streamIds={[streamId]} /> : riverGameShort(moment.category)}</span>
      <span className="mr-tags">
        {live || time ? <span className="mr-time">{live ? <><i className="mr-live" aria-hidden="true" />Live · </> : null}{time?.shown}</span> : <span />}
        {/* The picture alone: beside it a card has room for only part of most names, and the card's own name says the whole one. */}
        {emote ? <span className="mr-em" title={emote.name}>{src ? <EmoteImg src={src} name={emote.name} width={20} height={20} /> : <span>{emote.name}</span>}</span> : null}
      </span>
      {path ? <span className="mr-line" aria-hidden="true">
        <svg viewBox="0 0 200 56" preserveAspectRatio="none"><path className="mr-line-a" d={path.area} /><path className="mr-line-l" d={path.line} /></svg>
        {peak ? <span className="mr-dot" style={{ left: `${peak.x}%`, top: `${peak.y}%` }} /> : null}
      </span> : null}
      {mark ? <span className="mr-first">{mark}</span> : null}
    </span>
    <span className="mr-n">{figure(moment.chatPerMin) ?? '—'}<small> chat a minute</small></span>
    <span className="mr-sub"><b>{moment.displayName || moment.login}</b>{moment.category ? ` · ${moment.category}` : ''}</span>
  </>
}

/** A month's best card's date: the UTC day whose row holds the moment. Its name also says the time, on the viewer's clock. */
function bestTime(at: number | undefined, day: string | null): CardTime | null {
  const time = cardTime(at, day, false)
  if (!time || !day || at == null) return time
  return { shown: riverDayLabel(day), said: localDay(at) === day ? time.said : `${riverDayLong(day)} UTC, ${time.said}` }
}

/** An archived moment in its UTC day's row. */
function ArchiveCard({ moment, slot, day, onOpen }: {
  moment: RankedMoment; slot: number | undefined; day: string | null; onOpen: (moment: RankedMoment, opener: HTMLElement) => void
}) {
  const line = useMemo(() => riverLine(moment.window), [moment.window])
  const time = cardTime(moment.at, day, false)
  return <button type="button" className="mr-card" data-key={moment.key} style={slotStyle(slot)} aria-haspopup="dialog"
    aria-label={cardLabel(moment, null, time)} onClick={event => onOpen(moment, event.currentTarget)}>
    <CardBody moment={moment} line={line} time={time} />
  </button>
}

/** The same card in a month's best: its date for its time, its clip's frame when the server has one, and the biggest marked. */
function BestCard({ moment, slot, onOpen }: { moment: RankedMoment; slot: number | undefined; onOpen: (moment: RankedMoment, opener: HTMLElement) => void }) {
  const line = useMemo(() => riverLine(moment.window), [moment.window])
  const [failed, setFailed] = useState(false)
  const first = moment.rank === 1
  const time = bestTime(moment.at, riverMomentDay(moment.at))
  return <button type="button" className="mr-card" data-key={moment.key} style={slotStyle(slot)} aria-haspopup="dialog"
    aria-label={cardLabel(moment, first ? 'biggest' : null, time)} onClick={event => onOpen(moment, event.currentTarget)}>
    <CardBody moment={moment} line={line} time={time} photo={failed ? undefined : moment.clipThumbnailUrl} onPhotoError={() => setFailed(true)} mark={first ? 'Biggest' : undefined} />
  </button>
}

/**
 * A live moment (A3, A4, 5 Dec): Latest's own picture (a nearby clip or a live frame, else the spike line with the top
 * emote over the minute) and Latest's words, the × over the stream's earlier average. It opens in the river's side sheet
 * (A7), as an archived card does. Only a confirmed live row says Live; the featured stream's and a kept answer's rows
 * show their day and say what they are.
 */
function LiveCard({ moment, slot, kind, index, motion, onOpen, onPhoto }: {
  moment: DiscoveryMoment; slot: number | undefined; kind: LiveKind; index: number; motion: boolean; onOpen: OpenLive
  onPhoto: (key: string, shown: LiveShown) => void
}) {
  const pic = useMomentPicture(moment, kind === 'live')
  const age = useMomentAge(kind === 'live' ? moment.at : undefined)
  const time = kind === 'live' ? liveTime(moment.at, age) : cardTime(moment.at, riverMomentDay(moment.at), true)
  const tag = kind === 'live' ? 'live now' : kind === 'featured' ? 'from the featured stream' : 'not confirmed live'
  const photo = pic.picture === 'photo' ? pic.photo : null
  const clip = pic.clip
  const headline = pic.headline
  const line = pic.picture === 'line' || pic.picture === 'photo' ? pic.geometry?.series ?? null : null
  useEffect(() => { onPhoto(moment.key, { photo: photo ? { url: photo, clip } : null, headline, line }) }, [moment.key, photo, clip, headline, line, onPhoto])
  const art = moment.categoryId && moment.boxArtUrl && !moment.categoryMetadataRejected && isExactCategoryBoxArt(moment.boxArtUrl, moment.categoryId) ? moment.boxArtUrl : undefined
  // The row rises in one card after another (M1, 40 ms apart), then each picture draws in as Latest's do.
  const rise = 120 + Math.min(index, 7) * 40
  return <button type="button" className="mr-card mr-live-card moments-stream-card" data-key={moment.key} aria-haspopup="dialog"
    style={{ ...slotStyle(slot), '--mr-d': `${rise}ms`, '--msc-d': `${rise + 40}ms` } as CSSProperties}
    aria-label={cardLabel(moment, tag, time, pic.headline)} onClick={event => onOpen(moment, event.currentTarget)}>
    <MomentPictureFrame inline moment={moment} pic={pic} motion={motion}
      wash={moment.category ? <GameArt url={art} name={moment.category} w={40} h={53} streamIds={[moment.streamId]} /> : null}
      at={kind === 'live' || time ? <>{kind === 'live' ? <i className="mr-live" aria-hidden="true" /> : null}{time?.shown ?? 'Live'}</> : null} />
    <span className="mr-hl">{pic.headline}</span>
    <span className="mr-sub"><b>{moment.displayName || moment.login}</b>{moment.category ? ` · ${moment.category}` : ''}</span>
  </button>
}

/** Cards' shapes while a row reads: the row keeps its height, so jumps land where they aim. */
const Waiting = ({ count = 5 }: { count?: number }) => <>{Array.from({ length: count }, (_, index) =>
  <span key={index} className="mr-card mr-card-wait" aria-hidden="true"><span className="mr-frame" /><span className="mr-n">&nbsp;</span><span className="mr-sub">&nbsp;</span></span>)}</>
const RowNote = ({ children }: { children: ReactNode }) => <p className="mr-none" role="status">{children}</p>

function RowSection({ id, mark, className, heading, meta, arrows, motion, rowRef, busy = false, onEnd, foot, children }: {
  id?: string; mark: string; className?: string; heading: ReactNode; meta: string; arrows: boolean; motion: boolean
  rowRef: RefObject<HTMLDivElement>; busy?: boolean; onEnd?: () => void; foot?: ReactNode; children: ReactNode
}) {
  // Arrows only where the row has more than it shows.
  const [scrolls, setScrolls] = useState(true)
  const cards = Children.count(children)
  useEffect(() => {
    const row = rowRef.current
    if (!row || !arrows || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setScrolls(!row.clientWidth || row.scrollWidth > row.clientWidth + 1))
    observer.observe(row)
    return () => observer.disconnect()
  }, [arrows, cards, rowRef])
  const atEnd = (row: HTMLElement) => row.scrollLeft + row.clientWidth >= row.scrollWidth - row.clientWidth * 0.5
  const scroll = (direction: -1 | 1) => {
    const row = rowRef.current
    if (!row) return
    if (direction > 0 && atEnd(row)) onEnd?.()
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: motion ? 'smooth' : 'auto' })
  }
  return <section className={`mr-day${className ? ` ${className}` : ''}`} id={id} data-mark={mark} aria-busy={busy || undefined}>
    <div className="mr-head">{heading}<span className="mr-meta">{meta}</span>
      {arrows && (scrolls || onEnd) ? <span className="mr-arrows">
        <button type="button" aria-label="Earlier cards" onClick={() => scroll(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <button type="button" aria-label="More cards" onClick={() => scroll(1)}><ChevronRight size={16} aria-hidden="true" /></button>
      </span> : null}
    </div>
    <div className="mr-row" ref={rowRef} onFocus={showFocusedCard} onScroll={onEnd ? event => { if (atEnd(event.currentTarget)) onEnd() } : undefined}>{children}</div>
    {foot}
  </section>
}

/** Live now's moments, read once for its row and its sheet, in the page's order (O2). */
function useLiveRow(query: string, categoryId: string, creator: string, facets: readonly RankedFacet[], order: Order) {
  const hub = usePublicHubData({ activityWindow: '30m', projection: 'moments' })
  const feed = useMemo(() => hub.data ? resolveLivePulseMoments(hub.data) : null, [hub.data])
  const moments = useMemo(() => riverLiveOrder(uniqueDiscoveryMoments((feed?.moments ?? []).map((row): DiscoveryMoment | null => {
    const moment = fromHubMoment(row)
    return moment ? { ...moment, evidenceAsOf: hub.data?.generatedAt } : null
  }).filter((moment): moment is DiscoveryMoment => moment !== null).filter(shownOnMomentsPage)), order, liveLift), [feed, hub.data, order])
  // Live is kept for the network's live rows from a full, current answer (audit 4). The featured stream's rows, and rows from a
  // kept or failed answer, say what they are, and so do the heading and the count.
  const fresh = hub.loadSource === 'full' && !hub.error
  const kind: LiveKind = feed?.source === 'network' && fresh ? 'live' : feed?.source === 'featured_fallback' && fresh ? 'featured' : 'last'
  const name = kind === 'live' || !moments.length ? 'Live now' : kind === 'featured' ? 'Featured stream' : 'Recent moments'
  // Live moments carry a game's name only: match it to the archive's games for the colour and the filter.
  const games = useMemo(() => new Map(moments.map(moment => [moment.key, riverLiveGame(moment, facets)])), [moments, facets])
  // A creator link narrows this row too, counts included (audit 5).
  const scoped = useMemo(() => creator ? moments.filter(moment => (moment.login || '').toLowerCase() === creator) : moments, [moments, creator])
  const shown = useMemo(() => scoped.filter(moment => (!categoryId || games.get(moment.key) === categoryId) && matches(moment, query)), [scoped, categoryId, games, query])
  return { hub, moments, kind, name, games, scoped, shown }
}
type LiveRow = ReturnType<typeof useLiveRow>

function LiveSection({ live, query, categoryId, creator, slots, arrows, motion, onOpen, onPhoto }: {
  live: LiveRow; query: string; categoryId: string; creator: string; slots: ReadonlyMap<string, number>; arrows: boolean; motion: boolean
  onOpen: OpenLive; onPhoto: (key: string, shown: LiveShown) => void
}) {
  const { hub, moments, kind, name, games, scoped, shown } = live
  const channels = new Set(scoped.map(moment => moment.login)).size
  // Which count each drawn graph's line is, for the row's key.
  const [graphs, setGraphs] = useState<ReadonlyMap<string, RiverGraph | null>>(new Map())
  const note = useCallback((key: string, card: LiveShown) => {
    onPhoto(key, card)
    const named = card.line != null && card.headline.toLowerCase().includes(card.line === 'chat' ? 'chat' : 'emote')
    setGraphs(before => {
      const was = before.get(key) ?? null
      return (was?.line ?? null) === card.line && (was?.named ?? false) === named ? before : new Map(before).set(key, card.line ? { line: card.line, named } : null)
    })
  }, [onPhoto])
  const graphKey = riverGraphKey(shown.map(moment => graphs.get(moment.key)).filter((graph): graph is RiverGraph => Boolean(graph)))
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
    meta={meta} arrows={arrows && shown.length > 0} motion={motion} rowRef={rowRef}
    foot={shown.length ? <p className="mr-key">{graphKey || '\u00a0'}</p> : null}>
    {!moments.length && (hub.hubEndpointOk === false || hub.loadSource === 'stats-fallback' || Boolean(hub.error)) && !hub.loading ? <RowNote>Couldn’t load what’s live right now. <button type="button" className="mr-link" disabled={hub.refreshing || hub.retryBlocked} onClick={() => hub.refresh()}>Try again</button></RowNote>
      : !hub.data ? hub.loading ? <Waiting /> : <RowNote>Nothing live has a moment right now.</RowNote>
      : !shown.length ? <RowNote>{none}</RowNote>
        : shown.map((moment, index) => <LiveCard key={moment.key} moment={moment} kind={kind} index={index} motion={motion} onOpen={onOpen} onPhoto={note}
          slot={slots.get(games.get(moment.key) ?? '')} />)}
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
  return <RowSection id={markId(day)} mark={day} heading={dayHeading(day, today)} meta={meta}
    arrows={arrows} motion={motion} rowRef={rowRef} busy={loading} onEnd={read?.cursor ? () => store.loadMore(scope, 'day') : undefined}>
    {loading ? <><Waiting /><span className="mr-sr">Loading this day’s moments…</span></>
      : read.status === 'error' ? <RowNote>{read.error} <button type="button" className="mr-link" onClick={() => store.retry(scope, 'day')}>Try again</button></RowNote>
        : unrecorded ? <RowNote>Nothing was recorded on this day.</RowNote>
          : !shown.length ? <RowNote>{none}{read.error ? <> {read.error} {retryMore}</> : more}</RowNote>
            : <>
              {shown.map(moment => <ArchiveCard key={moment.key} moment={moment} slot={slots.get(moment.categoryId ?? '')} day={day} onOpen={(item, opener) => onOpen(source, item, opener)} />)}
              {read.more ? <Waiting count={1} /> : read.error ? <span className="mr-card-end" role="status">{read.error} {retryMore}</span>
                : more ? <span className="mr-card-end">{more}</span> : null}
            </>}
  </RowSection>
}

/**
 * "Best of December": the month's biggest, first under its heading, from the read the month already makes. A running month
 * says "so far". The row is left out when the month has too few moments, none match, or its read failed (its heading says so, once).
 */
function BestSection({ store, month, scope, query, slots, arrows, motion, onOpen }: {
  store: RiverStore; month: string; scope: RankedScope; query: string; slots: ReadonlyMap<string, number>; arrows: boolean; motion: boolean; onOpen: OpenMoment
}) {
  const source = useMemo((): Source => ({ kind: 'best', month, scope }), [month, scope])
  const rowRef = useRef<HTMLDivElement>(null)
  const read = useRiverRead(store, scope)
  const items = read?.items ?? NO_MOMENTS
  const { picks, perStreamer } = useMemo(() => riverBestPicks(items), [items])
  const shown = query ? picks.filter(moment => matches(moment, query)) : picks
  const loading = !read || read.status === 'loading'
  if (!loading && (items.length < RIVER_BEST_MIN || !shown.length)) return null
  const running = riverMonthRunning(month, scope)
  // Said before the read lands too, so the cards never move for it.
  const meta = query && !loading ? `${shown.length} of the ${picks.length} match`
    : `${perStreamer || loading ? 'each streamer’s biggest minute' : 'most chat in a minute'}${running ? `, up to ${riverDayLabel(riverAddDays(scope.to, -1))}` : ''}`
  return <RowSection mark={month} className="mr-day-best" heading={<h3>Best of {riverMonthName(month)}{running ? ' so far' : ''}</h3>} meta={meta} arrows={arrows} motion={motion} rowRef={rowRef} busy={loading}>
    {loading ? <><Waiting /><span className="mr-sr">Loading the month’s biggest moments…</span></>
      : shown.map(moment => <BestCard key={moment.key} moment={moment} slot={slots.get(moment.categoryId ?? '')} onOpen={(item, opener) => onOpen(source, item, opener)} />)}
  </RowSection>
}

/** A day its month hasn't described yet: its place and height, with no read and no arrows until the month says what it holds (audit 15). */
function DayWaiting({ day, today }: { day: string; today: string }) {
  return <section className="mr-day mr-day-wait" id={markId(day)} data-mark={day} aria-busy="true">
    <div className="mr-head">{dayHeading(day, today)}</div>
    <div className="mr-row"><Waiting /><span className="mr-sr">Loading this day…</span></div>
  </section>
}

function MonthBlock({ store, month, newest, scope, from, through, today, order, categoryId, creator, query, only, slots, arrows, motion, count, wanted, onOpen }: {
  store: RiverStore; month: string; newest: boolean; scope: RankedScope | null; from: string; through: string; today: string; order: Order; categoryId: string
  creator: string; query: string
  /** While searching, the days to show: those with a match, and one asked for by name. */
  only: ReadonlySet<string> | null
  slots: ReadonlyMap<string, number>; arrows: boolean; motion: boolean; count: number | 'none' | null; wanted: string | null; onOpen: OpenMoment
}) {
  const ref = useRef<HTMLDivElement>(null)
  const near = useNear(ref, '200% 0px')
  useEffect(() => { if (near && scope) store.request(scope, 'month') }, [near, scope, store])
  const read = useRiverRead(store, scope)
  // Today has no row until the archive holds it: Live now is what's on today.
  const days = useMemo(() => riverMonthDays(month, from, today).filter(day => (day !== today || day < through) && (!only || only.has(day))), [month, from, through, today, only])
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
    {scope && count !== 'none' && (count == null || count >= RIVER_BEST_MIN) ? <BestSection store={store} month={month} scope={scope} query={query} slots={slots} arrows={arrows} motion={motion} onOpen={onOpen} /> : null}
    {/* Said once, above the first day rows: the rows are UTC days, the cards' times are the viewer's (a Thursday row can hold a Wednesday evening). */}
    {newest && zoneDiffers(today) ? <p className="mr-zone">Dates here are UTC days, {dayStart(today)} to {dayStart(riverAddDays(today, 1))} your time. Each card shows your time.</p> : null}
    {days.map((day, at) => {
      // The clocks changed between this row and the one above it, so its days start at another hour than the note above said.
      const above = at ? days[at - 1]! : newest || only ? today : riverAddDays(day, 1)
      const shifted = dayStart(day) !== dayStart(above) ? <p className="mr-zone">Your clocks changed here: this day and earlier ones start at {dayStart(day)} your time.</p> : null
      const info = riverDayInfo(day, calendar, through)
      const row = info.state === 'not_archived' ? <p className="mr-gap" id={markId(day)} data-mark={day}>{riverDayLabel(day)} · not archived yet</p>
        : info.state === 'no_measurement' ? <p className="mr-gap" id={markId(day)} data-mark={day}><span className="mr-hatch" aria-hidden="true" />{riverDayLabel(day)} · not recorded</p>
          : info.state === 'measured' && !info.moments ? <p className="mr-gap" id={markId(day)} data-mark={day}>{riverDayLabel(day)} · no moments</p>
            : info.state === 'pending' && describing && day !== wanted ? <DayWaiting day={day} today={today} />
              : <DaySection store={store} day={day} today={today} info={info} order={order} categoryId={categoryId} creator={creator} query={query}
                slots={slots} arrows={arrows} motion={motion} onOpen={onOpen} />
      return <Fragment key={day}>{shifted}{row}</Fragment>
    })}
  </div>
}

/**
 * The search's one line, under what it found: how far it has looked, and the one way to look further. Days without a match
 * have no row, so with none at all this is the page's only message.
 */
function SearchFoot({ search, status, none, waiting, onOlder, onRetry, onClear }: {
  search: RiverSearch; status: RiverSearchStatus; none: boolean; waiting: boolean; onOlder: () => void; onRetry: () => void; onClear: () => void
}) {
  const busy = waiting || search.reading.length > 0
  const further = search.next.length > 0 || search.deeper.length > 0
  const footRef = useRef<HTMLDivElement>(null)
  // The last press reads the last of the archive and the button goes: focus stays here, not at the page's top.
  const pressed = useRef(false)
  useEffect(() => {
    if (busy || !pressed.current) return
    pressed.current = false
    if (!further) footRef.current?.focus({ preventScroll: true })
  }, [busy, further])
  return <div className="mr-search-foot" ref={footRef} tabIndex={-1} aria-busy={busy || undefined}>
    {status.none ? <p className="mr-search-none">{status.none}</p> : null}
    {status.checked ? <p>{status.checked}</p> : null}
    {search.failed.length || search.cut.length ? <p>{status.missed} <button type="button" className="mr-link" onClick={() => { footRef.current?.focus({ preventScroll: true }); onRetry() }}>Try again</button></p> : null}
    {none || further ? <div className="mr-search-acts">
      {further && !waiting ? <button type="button" className="mr-more" aria-disabled={busy || undefined} onClick={() => { if (!busy) { pressed.current = true; onOlder() } }}>
        {busy ? 'Searching…' : search.next.length ? 'Search older days' : 'Search more of these days'}</button> : null}
      {none ? <button type="button" className="mr-more mr-search-clear" onClick={onClear}>Clear search</button> : null}
    </div> : null}
  </div>
}

function GameChips({ facets, slots, categoryId, total, month, asked, onGame }: {
  facets: readonly RankedFacet[]; slots: ReadonlyMap<string, number>; categoryId: string; total: number | null; month: string | undefined
  /** A bookmark asks for a game ("Pick a game … or select All games"), so the row stays to answer it. */
  asked: boolean; onGame: (value: string) => void
}) {
  const chips = [...facets].filter(facet => facet.categoryId).sort((a, b) => b.count - a.count).slice(0, 4)
    .map(facet => ({ value: riverFacetValue(facet), name: facet.category || 'Unknown game', count: facet.count as number | null }))
  if (categoryId && !chips.some(chip => chip.value === categoryId)) {
    const facet = facets.find(item => riverFacetValue(item) === categoryId)
    chips.push({ value: categoryId, name: facet?.category || (categoryId === ARCHIVE_UNKNOWN_GAME ? 'Unknown game' : 'This game'), count: facet?.count ?? null })
  }
  // One game that holds every moment, or none, is nothing to pick between (A2): the row shows once a pick would
  // narrow the month (a second game, or moments with no known game beside the one), or a game is already picked.
  const narrows = chips.length > 1 || (chips.length === 1 && total != null && chips[0]!.count != null && chips[0]!.count < total)
  if (!narrows && !categoryId && !asked) return null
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
  const loaded = read?.items ?? NO_MOMENTS
  // A month's best steps through the cards its row shows.
  const items = useMemo(() => {
    if (source.kind === 'day') return loaded
    const { picks } = riverBestPicks(loaded)
    const shown = loaded.find(item => item.key === opened.key)
    return !shown || picks.includes(shown) ? picks : [shown, ...picks]
  }, [loaded, source.kind, opened.key])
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
  // Measured again when the error card gives way to the moment: they are two different sheets.
  useSheetTop(dialogRef, phone, moment ? 'moment' : showing && 'error')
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

/**
 * A Live now moment in the river's side sheet (A7, 5 Dec): the archive cards' sheet, with the Latest detail inside
 * (the page's liveSheet). ‹ › step through the row as it shows; Esc, × or a click outside closes it, and you stay where
 * you were. It slides in from the side, from below on a phone, and back out as it closes (M2).
 */
function LiveDetail({ moment, list, kind, phone, motion, card, sheet, onMove, onClose }: {
  moment: DiscoveryMoment; list: readonly DiscoveryMoment[]; kind: LiveKind; phone: boolean; motion: boolean
  /** What its card showed, when it has one: the sheet leads with the same picture and says the same headline. */
  card: LiveShown | undefined
  sheet: LiveSheet; onMove: (moment: DiscoveryMoment) => void; onClose: () => void
}) {
  useScrollLock(phone)
  const dialogRef = useRef<HTMLDivElement>(null)
  useSheetTop(dialogRef, phone)
  // Focus moves in before the sheet paints, so Esc and Tab reach it at once; stepping keeps focus where it is.
  useLayoutEffect(() => { dialogRef.current?.focus({ preventScroll: true }) }, [])
  const [leaving, setLeaving] = useState(false)
  const close = useCallback(() => {
    if (leaving) return
    const still = !motion || (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    if (still) onClose()
    else setLeaving(true)
  }, [leaving, motion, onClose])
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(onClose, LIVE_SHEET_OUT_MS)
    return () => clearTimeout(timer)
  }, [leaving, onClose])
  const index = list.findIndex(item => item.key === moment.key)
  const previous = index > 0 ? list[index - 1] : undefined
  const next = index >= 0 ? list[index + 1] : undefined
  const age = useMomentAge(kind === 'live' ? moment.at : undefined)
  const time = kind === 'live' ? liveTime(moment.at, age) : cardTime(moment.at, riverMomentDay(moment.at), true)
  const into = momentRowClock(moment.offsetSeconds)
  // The card's nearby clip or live frame leads; with neither, its headline does.
  const photo = card?.photo ?? null
  const picture = photo ? <figure className="mr-live-photo">
    <img src={photo.url} alt="" width={480} height={270} decoding="async" referrerPolicy="no-referrer" />
    {/* The card's own two chips, as the board draws the sheet: the time, and what the picture is in Latest's words. */}
    <figcaption className="mr-live-photo-chips">{kind === 'live' || time ? <span>{kind === 'live' ? <i className="mr-live" aria-hidden="true" /> : null}{time?.shown ?? 'Live'}</span> : null}<span>{photo.clip ? 'Nearby clip' : 'Live now'}</span></figcaption>
  </figure> : null
  return <div className="mr-layer mr-live-layer" data-phone={phone ? '' : undefined} data-leaving={leaving ? '' : undefined}>
    <div className="mr-scrim" aria-hidden="true" onClick={close} />
    <div className="mr-dt mr-live-dt" ref={dialogRef} role="dialog" aria-modal="true" aria-label={`Moment: ${moment.displayName || moment.login}`} tabIndex={-1}
      onKeyDown={event => dialogKeys(event, dialogRef.current, close)}>
      <header className="mac-head mr-live-head">
        <div className="mac-who">
          <h2>{kind === 'live' ? <><i className="mr-live" aria-hidden="true" />Live · </> : null}{(kind === 'live' ? time?.said : time?.shown) ?? (moment.displayName || moment.login)}</h2>
          <p>{into.approximate ? 'about ' : ''}{into.text} in</p>
        </div>
        <div className="mac-tools">
          <button type="button" className="mac-icon" aria-label="Previous moment" disabled={!previous} onClick={() => { if (previous) onMove(previous) }}><ChevronLeft size={16} aria-hidden="true" /></button>
          <button type="button" className="mac-icon" aria-label="Next moment" disabled={!next} onClick={() => { if (next) onMove(next) }}><ChevronRight size={16} aria-hidden="true" /></button>
          <button type="button" className="mac-icon" aria-label="Close" onClick={close}><X size={16} aria-hidden="true" /></button>
        </div>
      </header>
      <div className="mr-live-body" key={moment.key}>{sheet(moment, picture, card?.headline, close)}</div>
    </div>
  </div>
}

/** A linked moment's sheet shows that one moment: it has nothing to step to. */
const LINK_STAYS = () => {}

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
  useSheetTop(dialogRef, phone)
  useLayoutEffect(() => { dialogRef.current?.focus({ preventScroll: true }) }, [])
  if (status === 'found') return null
  const date = riverDayLong(target.day)
  const loaded = read?.items.length ?? 0
  const message = status === 'checking' ? 'Looking for past days…'
    : status === 'archive-failed' ? notOpen ? 'Past days aren’t here right now, so this moment can’t be opened.' : 'Past days didn’t load, so this moment can’t be opened yet.'
      : status === 'empty' ? 'Past days aren’t here yet, so this moment can’t be opened.'
      : status === 'unavailable' ? 'Past days aren’t here yet, so this moment can’t be opened.'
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

/** What works when this page has no past days: a stream's own page keeps its moments. */
const PAST_DAYS_ELSEWHERE = 'To see an older stream, search its streamer at the top of the page.'

/** The archive's state while it isn't open, as one quiet line under Live now (A6): the hatch the calendar uses for days not recorded, what's so, and what you can do. */
function Notice({ title, body, retry, retryLabel = 'Try again' }: { title: string; body?: string; retry?: () => void; retryLabel?: string }) {
  return <p className="mr-notice" role="status"><span className="mr-hatch" aria-hidden="true" />
    <span><b>{title}</b> {body}</span>
    {retry ? <button type="button" className="mr-link" onClick={retry}>{retryLabel}</button> : null}
  </p>
}

/**
 * The Moments page (Aron's pick A + calendar picker, 28 Nov): Live now, then every day back to the
 * archive's start, each a sideways row of its moments; a month rail and a calendar to jump with.
 * Every number is the server's: the archive's reads, day by day as they scroll near.
 */
export function MomentsRiver({ avatar, liveSheet }: { avatar: Avatar; liveSheet: LiveSheet }) {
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
  // Use the emote link as a loaded-results search. Keep typed searches out of URLs.
  const [typedSearch, setSearch] = useState('')
  const search = params.get('emote') ?? typedSearch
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

  // A search reads the loaded days itself (nothing below the fold loads for it), and its days show once they match.
  const searching = Boolean(query) && ready && !legacyGame
  const archivedDays = useMemo(() => months.flatMap(month => riverMonthDays(month, from, today)).filter(day => day < through), [months, from, today, through])
  const [asked, setAsked] = useState<{ query: string; day: string } | null>(null)
  const askedMark = useRef<{ target: string; instant: boolean } | null>(null)
  const dayScope = useCallback((day: string) => riverDayScope(day, order, categoryId, creator), [order, categoryId, creator])
  // Read as one string, so the page draws again only when the search's answer changes, not for every day that lands.
  const readSearch = () => {
    if (!searching) return ''
    const calendars = new Map(months.map(month => [month, store.get(scopes.get(month) ?? null)?.data]))
    const days = archivedDays.filter(day => {
      const info = riverDayInfo(day, calendars.get(day.slice(0, 7))?.days, through)
      return info.state === 'pending' || (info.state === 'measured' && Boolean(info.moments))
    })
    const best = months.filter(month => {
      const items = store.get(scopes.get(month) ?? null)?.items ?? NO_MOMENTS
      return items.length >= RIVER_BEST_MIN && riverBestPicks(items).picks.some(moment => matches(moment, query))
    })
    return JSON.stringify({ ...riverSearch(days, day => store.get(dayScope(day)), moment => matches(moment, query)), best })
  }
  const searchKey = useSyncExternalStore(store.subscribe, readSearch, readSearch)
  const found = useMemo(() => searchKey ? JSON.parse(searchKey) as RiverSearch & { best: string[] } : null, [searchKey])
  const only = useMemo(() => found ? new Set([...found.found, ...(asked?.query === query ? [asked.day] : [])]) : null, [found, asked, query])

  // What you're on: the last mark above the sticky bar's edge.
  const [mark, setMark] = useState<RiverMark>('live')
  // Live now's row: its heading as it reads (Featured stream, Recent moments) also names the phone bar.
  const live = useLiveRow(query, categoryId, creator, facets, order)
  const liveName = live.name
  // The page's arrival (M1): the controls, Live now and its cards rise in once, as the first answer lands; later answers don't replay it.
  const [arriving, setArriving] = useState(motion)
  const liveAnswered = Boolean(live.hub.data) || !live.hub.loading
  useEffect(() => {
    if (!arriving || !liveAnswered) return
    const timer = setTimeout(() => setArriving(false), ARRIVAL_MS)
    return () => clearTimeout(timer)
  }, [arriving, liveAnswered])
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
  const scrollToMark = useCallback((target: string, instant = false) => {
    const element = document.getElementById(markId(target))
    if (!element) return
    const delta = element.getBoundingClientRect().top - landing() - 8
    const near = Math.abs(delta) < window.innerHeight * 2
    const smooth = near && motion && !instant
    window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: smooth ? 'smooth' : 'auto' })
    hold.current = { mark: target, until: Date.now() + 8000, correct: !smooth }
    setMark(target)
  }, [motion])
  // A search shows only the days it matched. One asked for by name (the rail, the calendar, a link) gets its row for that search too.
  const jumpTo = useCallback((target: string, instant = false) => {
    if (document.getElementById(markId(target))) { scrollToMark(target, instant); return }
    // Today has no row yet: Live now is today.
    if (target === today) { scrollToMark('live', instant); return }
    const day = searching ? riverValidDay(target) ? target : archivedDays.find(item => item.startsWith(target)) : undefined
    if (!day) return
    askedMark.current = { target, instant }
    setAsked({ query, day })
  }, [scrollToMark, today, searching, archivedDays, query])
  useEffect(() => {
    const want = askedMark.current
    if (!asked || !want) return
    askedMark.current = null
    requestAnimationFrame(() => scrollToMark(want.target, want.instant))
  }, [asked, scrollToMark])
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
  // A month's best is in its day's row too, so the card is looked for in the row it was opened from first.
  const shownKey = useRef<{ key: string; best: boolean } | null>(null)
  const openedBest = opened ? opened.source.kind !== 'day' : false
  useEffect(() => {
    if (target) { if (opened?.key) shownKey.current = { key: opened.key, best: openedBest }; return }
    closing.current = false
    const last = shownKey.current
    shownKey.current = null
    const found = last ? [...mainRef.current?.querySelectorAll<HTMLElement>('.mr-card[data-key]') ?? []].filter(element => element.dataset.key === last.key) : []
    const card = opener.current?.isConnected ? opener.current
      : found.find(element => Boolean(element.closest('.mr-day-best')) === last?.best) ?? found[0] ?? null
    opener.current = null
    card?.focus({ preventScroll: true })
    const day = afterClose.current
    afterClose.current = null
    if (day) requestAnimationFrame(() => jumpTo(day))
  }, [target, opened?.key, openedBest, jumpTo])

  // A Live now card's sheet: its moment is the history entry's (state.riverLive), so Back closes it. The entry's address is the
  // moment's own link (?login=…&stream=…&offset=…), so a copy or a reload opens that moment again.
  const liveState = (location.state as { riverLive?: unknown } | null)?.riverLive
  const liveKey = typeof liveState === 'string' ? liveState : null
  const liveFound = liveKey ? live.shown.find(moment => moment.key === liveKey) ?? live.moments.find(moment => moment.key === liveKey) ?? null : null
  const liveCards = useRef(new Map<string, LiveShown>())
  const notePhoto = useCallback((key: string, shown: LiveShown) => { liveCards.current.set(key, shown) }, [])
  const liveOpener = useRef<HTMLElement | null>(null)
  const riverHref = useCallback((moment: DiscoveryMoment | null) => {
    const next = new URLSearchParams(latest.current)
    for (const key of MOMENT_LINK_PARAMS) next.delete(key)
    if (moment) {
      next.set('login', moment.login)
      next.set('stream', moment.streamId)
      next.set('offset', String(Math.max(0, Math.floor(moment.offsetSeconds))))
      if (moment.publicMomentId) next.set('moment', moment.publicMomentId)
    }
    const query = next.toString()
    return `${location.pathname}${query ? `?${query}` : ''}`
  }, [location.pathname])
  const openLive = useCallback<OpenLive>((moment, from) => {
    liveOpener.current = from
    navigate(riverHref(moment), { state: { riverLive: moment.key, ...routeScrollState('keep') } })
  }, [navigate, riverHref])
  // Stepping moves the return too: closing goes back to the card of the moment now shown.
  const moveLive = (moment: DiscoveryMoment) => {
    liveOpener.current = null
    navigate(riverHref(moment), { replace: true, state: { riverLive: moment.key, ...routeScrollState('keep') } })
  }
  const closeLive = useCallback(() => navigate(-1), [navigate])
  // A link to one moment (?login=…&stream=…&offset=…: the Hub's Top moments, older links) opens its sheet over the river once
  // Live now has answered: the row's moment when it has it, else the moment the link names. It shows that one moment; closing
  // it leaves the river's own address, in place, since the link may have come from another page (5 Dec).
  // A Live now card's own link is its live sheet's while Live now holds the moment. Reloaded after it left, the link opens it.
  const linkAsked = useMemo(() => linkedMoment(params), [params])
  const [linkHeld, setLinkHeld] = useState<{ seed: string, moment: DiscoveryMoment } | null>(null)
  const liveMoment = linkAsked && linkHeld?.seed === linkAsked.key ? null : liveFound
  const [liveSeen, setLiveSeen] = useState<string | null>(null)
  useEffect(() => { setLiveSeen(seen => liveMoment ? liveKey : liveKey ? seen : null) }, [liveKey, liveMoment])
  const linkSeed = liveMoment || (liveKey && liveSeen === liveKey) ? null : linkAsked
  // The Hub's link rounds the offset down; the row keeps the measured one.
  const linkRow = linkSeed ? live.moments.find(moment => moment.login === linkSeed.login && moment.streamId === linkSeed.streamId
    && Math.floor(moment.offsetSeconds) === linkSeed.offsetSeconds) ?? null : null
  // The first moment the sheet shows stays while it is open: a refresh that drops the row, a retry while the Hub is down,
  // or a row arriving after the link's own moment never hides or swaps it (a swap would remount the body and drop focus).
  // The same row keeps its fresh numbers, and the sheet keeps the last of them once the row drops.
  const held = linkHeld && linkSeed && linkHeld.seed === linkSeed.key ? linkHeld.moment : null
  const linkMoment = !linkSeed ? null : held ? (linkRow?.key === held.key ? linkRow : held)
    : linkRow ?? (live.hub.loading && !live.hub.data ? null : linkSeed)
  useEffect(() => {
    if (!linkSeed) setLinkHeld(null)
    else if (linkMoment && (!held || (linkMoment !== held && linkMoment.key === held.key))) setLinkHeld({ seed: linkSeed.key, moment: linkMoment })
  }, [linkSeed, linkMoment, held])
  const linkList = useMemo(() => linkMoment ? [linkMoment] : [], [linkMoment])
  // Live now's kind belongs to its current answer: a moment it no longer holds says only when it was.
  const linkKind: LiveKind = linkMoment && linkRow?.key === linkMoment.key ? live.kind : 'last'
  const linkClosed = useRef<string | null>(null)
  const closeLink = useCallback(() => {
    // The link's row, when Live now holds it, is the card to go back to, even while the sheet holds the link's own moment.
    linkClosed.current = linkRow?.key ?? linkMoment?.key ?? null
    navigate(riverHref(null), { replace: true, state: routeScrollState('keep') })
  }, [navigate, riverHref, linkRow?.key, linkMoment?.key])
  // Closed, focus goes to that moment's Live now card when one shows, else to the page's main region.
  useEffect(() => {
    const key = linkClosed.current
    if (linkSeed || !key) return
    linkClosed.current = null
    const card = [...mainRef.current?.querySelectorAll<HTMLElement>('.mr-day-live .mr-card[data-key]') ?? []].find(element => element.dataset.key === key)
    ;(card ?? document.getElementById('analytics-main'))?.focus({ preventScroll: true })
  }, [linkSeed])
  // A moment that has left Live now's answer closes its sheet, in place.
  const liveGone = Boolean(liveKey && !liveMoment && !linkSeed && live.hub.data && !live.hub.loading)
  useEffect(() => {
    if (liveGone) navigate(riverHref(null), { replace: true, state: routeScrollState('keep') })
  }, [liveGone, navigate, riverHref])
  // Once the sheet closes, focus goes back to the card it came from.
  const liveShown = useRef<string | null>(null)
  useEffect(() => {
    if (liveKey) { liveShown.current = liveKey; return }
    const key = liveShown.current
    if (!key) return
    liveShown.current = null
    const card = liveOpener.current?.isConnected ? liveOpener.current
      : [...mainRef.current?.querySelectorAll<HTMLElement>('.mr-day-live .mr-card[data-key]') ?? []].find(element => element.dataset.key === key) ?? null
    liveOpener.current = null
    card?.focus({ preventScroll: true })
  }, [liveKey])

  const [picking, setPicking] = useState(false)
  useEffect(() => { if (target) setPicking(false) }, [target])
  const pickButton = useRef<HTMLButtonElement>(null)
  // Focus goes back to the button that opened the calendar: the controls' or the phone bar's (audit 14).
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
  const plainNotice = retention.notDeployed ? <Notice title="Past days aren’t here yet." body={PAST_DAYS_ELSEWHERE} />
    : archiveChanged ? <Notice title="The list of past days changed." body="Load it again to see them." retry={invalidateArchive} retryLabel="Load again" />
    : notOpen ? <Notice title="Past days aren’t here right now." body={PAST_DAYS_ELSEWHERE} />
    : !ready && retention.error ? <Notice title="Past days didn’t load." body={retention.error} retry={retention.refresh} />
      : !ready && retention.empty ? <Notice title="Past days aren’t here yet." body={PAST_DAYS_ELSEWHERE} />
        : !ready && (retention.loading || !from) ? <><span data-mr-waiting="" hidden /><Notice title="Looking for past days…" /></>
          : !ready ? <Notice title="Past days aren’t here yet." body={PAST_DAYS_ELSEWHERE} /> : null
  // Without the past days the newest recaps take the space (4A, 31 Dec). A state you can retry keeps its line above them;
  // a search, a game or one streamer asked for something recaps don't answer, so those keep the line alone.
  // "Try again" keeps the recaps where they are while the answer is out.
  const recapsUp = useRef(false)
  recapsUp.current = archive !== 'ready' && (archive !== 'checking' || recapsUp.current)
  const retryable = (archive === 'failed' && !notOpen) || archive === 'checking'
  const recapsLead = notOpen ? 'The big moments from past days are off for now.' : 'The big moments from past days aren’t here yet.'
  const notice = !recapsUp.current || query || creator || categoryId ? plainNotice : <>
    {retryable ? plainNotice : null}
    <Suspense fallback={retryable ? null : <><span data-mr-waiting="" hidden /><Notice title="Looking for past days…" /></>}>
      <RecentRecaps lead={retryable ? undefined : recapsLead} fallback={retryable ? null : plainNotice} />
    </Suspense>
  </>
  // Behind or stale: how far the archive has settled, with no promise of when the next day lands (audit 8).
  const behind = ready && through < today
  const stale = ready && retention.archive?.freshness === 'stale'
  const sweptAt = swept ? new Date(swept) : null
  const sync = behind || stale ? <p className="mr-sync" role="status">
    {behind ? `Settled through ${riverDateLong(riverAddDays(through, -1))}. Newer days join once they’re over and their streams have settled.` : ''}
    {behind && stale ? ' ' : ''}
    {stale ? `The archive last updated ${sweptAt && Number.isFinite(sweptAt.getTime()) ? WHEN.format(sweptAt) : 'a while ago'}, so it may be behind.` : ''}
  </p> : null
  // The search's newest day is read even when no row has asked for it, once its month says which days hold moments.
  const newestRead = chipRead?.status
  const firstUnread = found && !found.back && !found.reading.length && !found.failed.length && newestRead && newestRead !== 'loading' ? found.next[0] : undefined
  useEffect(() => { if (firstUnread) store.request(dayScope(firstUnread), 'day') }, [firstUnread, store, dayScope])
  const searchWaits = Boolean(found && !found.back && !found.failed.length && (found.reading.length || found.next.length || !newestRead || newestRead === 'loading'))
  const liveQuiet = searching && live.moments.length > 0 && !live.shown.length
  const nothing = Boolean(found && !found.found.length && !found.best.length && !live.shown.length)
  const searchOlder = () => {
    if (!found) return
    for (const day of found.next) {
      const month = scopes.get(day.slice(0, 7))
      if (month) store.request(month, 'month')
      store.request(dayScope(day), 'day')
    }
    if (!found.next.length) for (const day of found.deeper.slice(0, RIVER_SEARCH_STEP)) store.loadMore(dayScope(day), 'day')
  }
  const searchRetry = () => {
    for (const day of [...found?.failed ?? [], ...found?.cut ?? []]) if (store.get(dayScope(day))?.cursor) store.loadMore(dayScope(day), 'day', true); else store.retry(dayScope(day), 'day')
  }
  const searchInput = useRef<HTMLInputElement>(null)
  const clearSearch = () => {
    setSearch('')
    if (params.has('emote')) update({ emote: null })
    searchInput.current?.focus()
  }
  const status = found ? riverSearchStatus(found, { asked: search.trim(), none: nothing, waiting: searchWaits, order }) : null
  // The same words as the page's, said once the typing and the reads settle, by one region that is always there.
  const say = status?.said ?? ''
  const [said, setSaid] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSaid(say), 600)
    return () => clearTimeout(timer)
  }, [say])
  const body = <>
    <p className="mr-sr" role="status" data-mr-said="">{said}</p>
    {status && !nothing && !searchWaits ? <p className="mr-search-top">Matches for “{search.trim()}”, {order} first. {status.checked}{status.missed ? ` ${status.missed}` : ''}</p> : null}
    {liveQuiet ? null : <LiveSection live={live} query={query} categoryId={categoryId} creator={creator} slots={slots} arrows={arrows} motion={motion} onOpen={openLive} onPhoto={notePhoto} />}
    {notice}
    {sync}
    {ready && legacyGame ? <p className="mr-note" role="status">{chipRead?.status === 'loading' ? 'Looking up the game in this bookmark…' : `Pick a game to open this bookmark for “${legacyGame}”, or select All games.`}</p> : null}
    {ready && !legacyGame ? months.map((month, at) => only && !found?.best.includes(month) && ![...only].some(day => day.startsWith(month)) ? null : <MonthBlock key={month} store={store} month={month} newest={at === 0} scope={scopes.get(month) ?? null} from={from} through={through}
      today={today} order={order} categoryId={categoryId} creator={creator} query={query} slots={slots} arrows={arrows} motion={motion} count={monthCount(month)}
      only={only} wanted={wanted} onOpen={openMoment} />) : null}
    {found ? <SearchFoot search={found} status={status!} none={nothing} waiting={searchWaits} onOlder={searchOlder} onRetry={searchRetry} onClear={clearSearch} /> : null}
    {ready && !nothing ? <p className="mr-end">The archive starts on {riverDateLong(from)}. Its days run midnight to midnight UTC.</p> : null}
  </>
  const chips = <GameChips facets={facets} slots={slots} categoryId={categoryId} total={chipRead?.data?.eligibility.totalDetections ?? null} month={chipMonth} asked={Boolean(legacyGame)}
    onGame={value => update({ categoryId: value || null, archiveGame: null, pick: null })} />
  const searchBox = <label className="mr-search"><Search size={16} aria-hidden="true" />
    <input ref={searchInput} type="search" value={search} onChange={event => {
      setSearch(event.target.value)
      if (params.has('emote')) update({ emote: null })
    }} placeholder={phone ? 'Search moments' : 'Search channel, game or emote'}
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
  const railDays = ready && currentMonth ? riverMonthDays(currentMonth, from, today).filter(day => day !== today || day < through) : []
  const busiest = riverMonthBusiest(railRead?.data?.days)
  const pickedDay = mark === 'live' ? today : riverValidDay(mark) ? mark : null
  // A month mark is its own month; a day mark's month is its first seven characters.
  const pickedMonth = mark === 'live' ? today.slice(0, 7) : mark.slice(0, 7)

  return <div className="mr" ref={rootRef} data-motion={motion ? '' : undefined} data-arriving={motion && arriving ? '' : undefined} data-phone={phone ? '' : undefined}>
    {phone ? <>
      <div className="mr-controls mr-controls-phone">{searchBox}{chips}{creatorPill}<div className="mr-phone-row">{orderControl}{savedLink}</div></div>
      <div className="mr-mbar" ref={stickyRef}>
        <div className="mr-mbar-months" role="group" aria-label="Month">
          {months.map(month => <button key={month} type="button" aria-pressed={month === currentMonth} onClick={() => jumpTo(month)}>{riverMonthName(month, true)}</button>)}
        </div>
        <span className="mr-mbar-day">{mark === 'live' ? liveName : riverMarkLabel(mark, today, viewerDay())}</span>
        {ready ? <button ref={pickButton} type="button" className="mr-pick mr-pick-icon" aria-haspopup="dialog" aria-expanded={picking} aria-label="Pick a day"
          onClick={event => openPicker(event.currentTarget)}><CalendarDays size={16} aria-hidden="true" /></button> : null}
      </div>
      <div className="mr-main" ref={mainRef}>{body}</div>
    </> : <>
      <div className="mr-controls" ref={stickyRef}>
        {chips}{searchBox}{orderControl}
        {ready ? <button ref={pickButton} type="button" className="mr-pick" aria-haspopup="dialog" aria-expanded={picking} onClick={event => openPicker(event.currentTarget)}>
          <CalendarDays size={16} aria-hidden="true" />Pick a day</button> : null}
        {creatorPill}{savedLink}
      </div>
      <div className="mr-grid" data-rail={ready ? '' : undefined}>
        <div className="mr-main" ref={mainRef}>{body}</div>
        {/* No empty column while the archive is closed (A5): the rail comes with the archive's days. */}
        {ready ? <nav className="mr-rail" aria-label="Jump to a month or day">
          {months.map(month => {
            const count = monthCount(month)
            return <div key={month} className="mr-rm" data-open={month === currentMonth ? '' : undefined}>
              <button type="button" className="mr-rm-l" aria-current={month === currentMonth ? 'location' : undefined} onClick={() => jumpTo(month)}>
                <span>{riverMonthName(month)}</span>{count === 'none' ? <small>–<span className="mr-sr"> not recorded</span></small> : count != null ? <small>{NUMBER.format(count)}</small> : null}</button>
              {month === currentMonth ? <div className="mr-ticks">{railDays.map(day => <Tick key={day} day={day} info={riverDayInfo(day, railRead?.data?.days, through)}
                busiest={busiest} on={day === mark} onJump={jumpTo} />)}</div> : null}
            </div>
          })}
        </nav> : null}
      </div>
    </>}
    {picking && ready && !target ? <RiverPicker store={store} months={months} scopes={scopes} startMonth={pickedMonth} picked={pickedDay} today={today} from={from} through={through}
      phone={phone} anchor={pickOpener.current?.isConnected ? pickOpener : pickButton} query={query} order={order} categoryId={categoryId} creator={creator} gameSlot={categoryId ? slots.get(categoryId) : null}
      onPick={pickDay} onClose={closePicker} /> : null}
    {opened ? <RiverDetail store={store} opened={opened} query={query} phone={phone} motion={motion} avatar={avatar} categoryId={categoryId} gameName={gameName} creator={creator}
      onMove={moveMoment} onClose={closeMoment} onShowDay={showDay} />
      : !legacyGame && target && pickScope ? <SharedPick store={store} target={target} scope={pickScope} archive={archive} notOpen={notOpen} from={from} inArchive={inArchive}
        filtered={Boolean(categoryId || creator)} phone={phone} onFound={foundPick} onRetryArchive={archiveChanged ? invalidateArchive : retention.refresh} onShowDay={showDay} onClose={closeMoment} /> : null}
    {liveMoment && !target ? <LiveDetail moment={liveMoment} list={live.shown} kind={live.kind} phone={phone} motion={motion} card={liveCards.current.get(liveMoment.key)}
      sheet={liveSheet} onMove={moveLive} onClose={closeLive} />
      : linkMoment && !target ? <LiveDetail moment={linkMoment} list={linkList} kind={linkKind} phone={phone} motion={motion} card={liveCards.current.get(linkMoment.key)}
        sheet={liveSheet} onMove={LINK_STAYS} onClose={closeLink} /> : null}
  </div>
}
