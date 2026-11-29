import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, X } from 'lucide-react'
import { momentRowClock, momentRowClockText } from '../../../lib/formatStreamOffset'
import { fetchRankedDiscovery, rankedEmptyMessage, type RankedDiscovery, type RankedMoment, type RankedScope } from '../../../lib/discoveryRanked'
import type { DiscoveryDay } from '../../../lib/discoveryCatalogue'
import { emoteImageUrlFromIdentity } from '../../../lib/emoteAssetUrl'
import { ARCHIVE_UNKNOWN_GAME, archiveMinuteOf, archiveNightMinutes, archiveValidDay, type ArchiveMonthSummary } from '../../../lib/discoveryArchive'
import { ARCHIVE_EMPTY_MESSAGE } from '../../../lib/discoveryAvailability'
import {
  ARCHIVE_PAGE_ROWS,
  archiveCalendarDays,
  archiveCompareMoment,
  archiveDayLabel,
  archiveMomentDay,
  archiveMonthDays,
  archiveMonthRange,
  archiveMonthsFor,
  archiveNext,
  archiveNights,
  archivePickState,
  archiveRankWords,
  archiveRows,
  archiveSeeMore,
  archiveSelectedMonth,
  archiveStreamerMonths,
  readArchiveOrder,
  type ArchiveOrder,
} from '../../../lib/momentsArchive'
import { useArchiveCalendar } from '../../../hooks/useArchiveCalendar'
import { useMomentProfiles } from '../../../hooks/useMomentProfiles'
import { useAnalyticsMotionEnabled } from '../../motion/motionEnabled'
import { useMatchMedia } from '../../hooks/useMatchMedia'
import { EmoteImg } from '../analytics/EmoteImg'
import { MomentSelect } from './MomentSelect'
import { LATE_LOADING_LINE } from './MomentLoadingSkeleton'
import { MomentsArchiveCard } from './MomentsArchiveCard'
import { Segmented } from './Segmented'
import { MomentsArchiveSearch } from './MomentsArchiveSearch'
import './moments-archive.css'

const EASE = 'cubic-bezier(.16,1,.3,1)'
/** Phones and narrow windows: the moment comes first, the list under it (board's 860, on the theme's 850 step). */
const PHONE_QUERY = '(max-width: 850px)'

type Emote = NonNullable<RankedMoment['topEmotes']>[number]
const emoteSrc = (emote: Emote) => emote.imageUrl ?? emoteImageUrlFromIdentity(emote.provider, emote.id)
/** Built once: a formatter per call is slow on long lists (4x CPU profile, 27 Nov). */
const NUMBER = new Intl.NumberFormat()
const figure = (value?: number | null) => value != null && Number.isFinite(value) ? NUMBER.format(Math.round(value)) : null

interface Retention {
  /** 2: the server speaks the moment archive. Absent or 1: the certified recent days. */
  schemaVersion?: 1 | 2
  from?: string; throughExclusive?: string; checkedAt?: string | null; days?: DiscoveryDay[]
  /** v2: the availability read's months, for the picked streamer when there is one. */
  months?: ArchiveMonthSummary[]
  loading: boolean; error: string; notDeployed: boolean; refresh: () => void
  /** v2 answered with no settled day yet. */
  empty?: boolean
}
interface Ranked {
  data?: RankedDiscovery; loading: boolean; canLoad: boolean; limited: boolean; error: string; retained: boolean
  loadMore: () => void; refresh: () => void
}

/**
 * History as a month archive (Aron's round 4 board, 27 Nov): four month buttons,
 * a game filter, Biggest or Newest, search within the month,
 * whole-site nights, 25 rows at a time, and the open moment's card beside the list
 * (on phones, the moment first and the list under it: board phone 4, 28 Nov). Every count and order is the server's (F8). It reads both
 * contracts: v1 (the certified recent days, Newest sorted from the loaded rows) and
 * v2 (the kept archive, Newest read from the server, nights from its days).
 */
export function MomentsArchive({ params, now, retention, ranked, scope, validation, onParams, avatar }: {
  params: URLSearchParams
  /** The certificate's clock (the page's certifiedClock). */
  now: Date
  retention: Retention
  ranked: Ranked
  /** The ranked read the list was asked with; the archive's month read (its nights) uses the same filters. */
  scope: RankedScope | null
  /** Why the URL's filters can't be read, in the ranked contract's words. */
  validation: string
  onParams: (values: Record<string, string | null>, replace?: boolean) => void
  /** A channel's picture; a night's other channels come with a login only. */
  avatar: (moment: Pick<RankedMoment, 'login' | 'displayName' | 'profileImageUrl'>) => ReactNode
}) {
  const motion = useAnalyticsMotionEnabled()
  const phone = useMatchMedia(PHONE_QUERY)
  const v2 = retention.schemaVersion === 2
  const range = retention.from && retention.throughExclusive ? archiveMonthsFor(now, retention.from, retention.throughExclusive, v2 ? 2 : 1) : null
  // A picked streamer (the URL's channel) steps through only their months with moments (v2).
  const creator = params.get('scope') === 'creator' ? params.get('creator') || null : null
  const streamerMonths = v2 && creator && range ? archiveStreamerMonths(retention.months, range.today, retention.from!, retention.throughExclusive!) : null
  const months = streamerMonths ?? range?.months ?? []
  const month = range ? archiveSelectedMonth(params, months) : null
  const monthInfo = months.find(item => item.month === month)
  // A malformed day ("yesterday") is dropped here; the page's "Choose a valid UTC day." says why.
  const askedDay = params.get('day')
  const day = askedDay && archiveValidDay(askedDay) ? askedDay : null
  const order = readArchiveOrder(params.get('order'))
  // v2 filters by the game's id; v1 by its name, with a bucket for an unknown game.
  const category = v2 ? params.get('categoryId') ?? '' : params.get('categoryMissing') === 'true' ? '__unknown__' : params.get('category') ?? ''
  const [query, setQuery] = useState('')
  const data = ranked.data
  const monthRange = v2 && month && retention.from && retention.throughExclusive ? archiveMonthRange(month, retention.from, retention.throughExclusive) : null
  const calendar = useArchiveCalendar(v2 ? scope : null, monthRange, data)
  const days = useMemo(() => !month || !range ? [] : v2 ? archiveCalendarDays(month, calendar.calendar, range.today) : archiveMonthDays(month, retention.days, range.today),
    [month, range?.today, v2, calendar.calendar, retention.days])
  const nights = useMemo(() => archiveNights(days), [days])
  // A moment is on a whole-site night when its minute is one the server listed (v2 only).
  const nightMinutes = useMemo(() => archiveNightMinutes(calendar.calendar?.nights ?? []), [calendar.calendar])
  const nightOf = (moment: RankedMoment) => { const minute = archiveMinuteOf(moment.at); return minute == null ? null : nightMinutes.get(minute) ?? null }
  // v2 orders on the server (Newest is its own read, shown once it arrives); v1 sorts the loaded rows here.
  const shownOrder: ArchiveOrder = v2 ? data?.sort === 'newest' ? 'newest' : 'biggest' : order
  // A link that asks for top on one channel gets the server's own ranking: neither Biggest nor Newest.
  const ranksTop = v2 && data?.sort === 'top'
  const rows = useMemo(() => archiveRows(data?.items ?? [], v2 ? 'biggest' : order, query), [data?.items, v2, order, query])
  const scopeKey = `${month}|${day}|${category}|${order}|${query}`
  const [shown, setShown] = useState({ key: scopeKey, count: ARCHIVE_PAGE_ROWS })
  const count = shown.key === scopeKey ? shown.count : ARCHIVE_PAGE_ROWS
  const slice = useMemo(() => rows.slice(0, count), [rows, count])
  // Channel pictures by login, through the shared lookup (the archive sends none).
  const visible = useMomentProfiles(slice)
  const faces = useMemo(() => new Map(visible.map(row => [row.key, row])), [visible])
  const pick = params.get('pick')
  const picked = pick ? rows.find(row => row.detectionId === pick) ?? null : null
  // A shared link's moment can sit past the first 50: read on (up to the list's 1,000 cap) until it turns up, and say so when it doesn't.
  const [link, setLink] = useState<{ pick: string; state: 'seek' | 'found' | 'missing' } | null>(() => { const first = params.get('pick'); return first ? { pick: first, state: 'seek' } : null })
  const linkSeeking = link?.state === 'seek' && link.pick === pick
  const linkMissing = link?.state === 'missing' && link.pick === pick
  const loadMoreRows = ranked.loadMore
  // It looks through every loaded row, whatever the search box holds, and waits while a read has failed (Try again resumes it).
  const seekPaused = Boolean(ranked.error)
  useEffect(() => {
    if (link?.state !== 'seek') return
    if (link.pick !== pick) { setLink(null); return }
    if (!data || seekPaused) return
    const state = archivePickState(pick, data.items, ranked.loading || ranked.canLoad)
    if (state === 'found') setLink({ pick: link.pick, state: 'found' })
    else if (state === 'missing') setLink({ pick: link.pick, state: 'missing' })
    else if (!ranked.loading) loadMoreRows()
  }, [link, pick, data, seekPaused, ranked.loading, ranked.canLoad, loadMoreRows])
  // The open moment: the link's pick, else the list's first for the current sort and filters (phones show it first).
  // While a link's moment is still being read, nothing stands in for it.
  const selected = picked ?? (linkSeeking && !seekPaused ? null : rows[0] ?? null)
  // Previous and Next step through every loaded row, as the family's review does (AnalyticsMomentsPage).
  const selectedIndex = selected ? rows.findIndex(row => row.key === selected.key) : -1
  // A link's moment past the shown rows is listed too, so the list marks it.
  const linkFound = link?.state === 'found' && link.pick === pick
  useEffect(() => {
    if (linkFound && selectedIndex >= count) setShown({ key: scopeKey, count: Math.ceil((selectedIndex + 1) / ARCHIVE_PAGE_ROWS) * ARCHIVE_PAGE_ROWS })
  }, [linkFound, selectedIndex, count, scopeKey])
  const scopeLabel = day ? archiveDayLabel(day) : monthInfo?.label ?? 'this month'
  const listRef = useRef<HTMLOListElement>(null)
  const flip = useRef<{ places: Map<string, number>; order: ArchiveOrder } | null>(null)
  // Phones (board phone 4): Browse holds the controls; the moment's title and the archive's top take focus and scroll.
  const [browsing, setBrowsing] = useState(false)
  const topRef = useRef<HTMLDivElement>(null)
  const browseRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (!phone) setBrowsing(false) }, [phone])
  const toTop = useCallback((focus: 'hero' | 'browse' | null) => {
    requestAnimationFrame(() => {
      topRef.current?.scrollIntoView?.({ block: 'start', behavior: motion ? 'smooth' : 'auto' })
      if (focus === 'hero') document.getElementById('mac-card-title')?.focus({ preventScroll: true })
      else if (focus === 'browse') browseRef.current?.focus({ preventScroll: true })
    })
  }, [motion])

  // Search starts over with each month or day.
  useEffect(() => { setQuery('') }, [month, day])

  // The family's late line: a first load still running after 5s says so (AnalyticsMomentsPage).
  const loadingFirst = !data && (ranked.loading || retention.loading)
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!loadingFirst) { setLate(false); return }
    const timer = setTimeout(() => setLate(true), 5_000)
    return () => clearTimeout(timer)
  }, [loadingFirst])

  const setPick = useCallback((moment: RankedMoment | null, focus = false) => {
    onParams({ pick: moment?.detectionId ?? null }, true)
    if (focus && moment) requestAnimationFrame(() => rowFor(listRef.current, moment.key)?.focus())
  }, [onParams])
  // Quick arrow presses each start from the last pick, even before the URL's re-render lands.
  const current = useRef<string | null>(null)
  useLayoutEffect(() => { current.current = selected?.key ?? null }, [selected?.key])
  const step = (direction: -1 | 1, focus = false) => {
    const from = current.current ? rows.findIndex(row => row.key === current.current) : selectedIndex
    const index = Math.max(0, Math.min(rows.length - 1, (from < 0 ? -1 : from) + direction))
    const next = rows[index]
    if (!next) return
    // A step past the shown rows shows the next page, so the picked row is in the list.
    if (index >= count) setShown({ key: scopeKey, count: count + ARCHIVE_PAGE_ROWS })
    current.current = next.key
    setPick(next, focus)
  }
  // Phones: a row or Next shows that moment at the top. A row moves focus to its title; Next keeps it on Next.
  const showMoment = (moment: RankedMoment, focus: 'hero' | null) => {
    const index = rows.findIndex(row => row.key === moment.key)
    if (index >= count) setShown({ key: scopeKey, count: count + ARCHIVE_PAGE_ROWS })
    current.current = moment.key
    onParams({ pick: moment.detectionId }, true)
    toTop(focus)
  }
  // Next walks the list in its own sort and filters; past the loaded rows it loads the server's next page first.
  const next = selected ? archiveNext(rows, selected.key, ranked.canLoad && !query && !ranked.limited) : null
  const waitingNext = useRef<{ key: string; scope: string } | null>(null)
  const nextScope = JSON.stringify([scopeKey, scope, creator])
  const onNext = () => {
    if (!next) return
    if (next.moment) { showMoment(next.moment, null); return }
    if (!selected) return
    waitingNext.current = { key: selected.key, scope: nextScope }
    ranked.loadMore()
  }
  useEffect(() => {
    const want = waitingNext.current
    if (want == null) return
    if (want.key !== current.current || want.key !== selected?.key || want.scope !== nextScope) { waitingNext.current = null; return }
    const at = rows.findIndex(row => row.key === want.key)
    const row = at >= 0 ? rows[at + 1] : undefined
    if (row) { waitingNext.current = null; showMoment(row, null) }
    else if (!ranked.loading) waitingNext.current = null
    // Only the rows arriving (or the read ending) moves Next on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, ranked.loading, selected?.key, nextScope])
  // What the list is filtered to, in the pill's words: the day, the streamer, the game, the search.
  const gameName = !category ? null : category === ARCHIVE_UNKNOWN_GAME || category === '__unknown__' ? 'Unknown game'
    : v2 ? data?.facets.find(facet => facet.categoryId === category)?.category ?? null : category
  const filterWords = [day ? archiveDayLabel(day) : null, creator, gameName, query.trim() ? `“${query.trim()}”` : null].filter(Boolean).join(' · ')
  const monthLabel = monthInfo?.label ?? 'this month'
  const clearFilters = () => {
    setQuery('')
    onParams({ day: null, pick: null, categoryId: null, category: null, categoryMissing: null, scope: null, creator: null,
      month: creator && !range?.months.some(item => item.month === month) ? null : month }, true)
    toTop('browse')
  }
  // A link to one game's moment that is the only match: the day's (or month's) other games, from the server's facets.
  const seeMore = archiveSeeMore(rows.length, Boolean(category), query, ranked.canLoad, data?.facets ?? [])
  const rankWords = selected && !ranked.retained ? archiveRankWords(selectedIndex + 1, query ? rows.length : data?.eligibility.rankedDetections ?? rows.length,
    { game: gameName, creator, query, where: scopeLabel, day: Boolean(day), newest: shownOrder === 'newest', top: ranksTop }) : ''
  // Compare reads the other channel's moment from the loaded list, else its UTC day (archiveCompareMoment).
  const items = data?.items
  const loadCompare = useCallback((wanted: { id: string; login: string; at: number }, signal: AbortSignal) =>
    archiveCompareMoment(wanted, items ?? [], (readScope, cursor, firstRank) => fetchRankedDiscovery(readScope, signal, cursor, firstRank)), [items])
  const nightAvatar = useCallback((login: string) => avatar({ login, displayName: login }), [avatar])
  const chooseMonth = (value: string) => {
    if (value === month && !day) return
    onParams({ month: value, day: null, pick: null })
  }
  // A pick or a clear re-checks the archive's dates for the new scope, which remounts the search box: it takes focus back.
  const refocusSearch = useRef(0)
  // A streamer from the search: their newest month with moments, every channel's game filter dropped.
  const pickStreamer = (login: string, lastMonth: string | null) => {
    refocusSearch.current = Date.now()
    onParams({ scope: 'creator', creator: login, month: lastMonth, day: null, pick: null, categoryId: null, category: null, categoryMissing: null, sort: null })
  }
  // Back to every channel: the month stays when the site's months hold it.
  const clearStreamer = () => {
    refocusSearch.current = Date.now()
    onParams({ scope: null, creator: null, pick: null, day: null, categoryId: null, category: null, categoryMissing: null,
      ...(range?.months.some(item => item.month === month) ? {} : { month: null }) })
  }
  // A link to a streamer with no month opens their newest one, not this month (where they may have none).
  const firstStreamerMonth = streamerMonths?.[0]?.month
  useEffect(() => {
    if (firstStreamerMonth && !params.has('month') && !params.has('day')) onParams({ month: firstStreamerMonth }, true)
  }, [firstStreamerMonth, params, onParams])
  const chooseOrder = (value: ArchiveOrder) => {
    // A link's sort (top, say) gives way to the pressed order.
    if (value === order && !params.has('sort')) return
    // FLIP: where each row was, so it can glide to where it lands.
    const places = new Map<string, number>()
    listRef.current?.querySelectorAll<HTMLElement>('[data-key]').forEach(row => places.set(row.dataset.key!, row.getBoundingClientRect().top))
    flip.current = { places, order: value }
    onParams({ order: value === 'newest' ? 'newest' : null, sort: null }, true)
  }
  const chooseDay = useCallback((value: string | null) => {
    onParams({ day: value, month: value ? value.slice(0, 7) : month, pick: null }, true)
  }, [month, onParams])

  // Reorder: rows glide from where they were (320ms). v2's rows arrive with their own read, so the glide waits for them.
  useLayoutEffect(() => {
    const pending = flip.current
    if (!pending || pending.order !== shownOrder) return
    flip.current = null
    if (!motion) return
    listRef.current?.querySelectorAll<HTMLElement>('[data-key]').forEach(row => {
      const before = pending.places.get(row.dataset.key!)
      const dy = before == null ? 0 : before - row.getBoundingClientRect().top
      if (before == null) row.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE })
      else if (Math.abs(dy) > 0.5) row.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: EASE })
    })
  }, [shownOrder, motion, data])
  // A new month, day or game: rows slide in, newest first (24px, 14ms apart, 300ms). A new order glides instead.
  const dataKey = data ? `${data.from}|${data.to}|${data.category}|${data.categoryMissing}|${data.categoryId ?? ''}|${data.creator}` : ''
  const lastDataKey = useRef('')
  useLayoutEffect(() => {
    const previous = lastDataKey.current
    lastDataKey.current = dataKey
    if (!motion || !previous || !dataKey || previous === dataKey) return
    const older = dataKey < previous ? 1 : -1
    listRef.current?.querySelectorAll<HTMLElement>('[data-key]').forEach((row, index) => {
      if (index > 12) return
      row.animate?.([{ transform: `translateX(${older * 24}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: index * 14, easing: EASE, fill: 'backwards' })
    })
  }, [dataKey, motion])

  // The card paints a frame after the rows, so the list is the first thing on screen.
  const [cardReady, setCardReady] = useState(false)
  useEffect(() => { const id = requestAnimationFrame(() => setCardReady(true)); return () => cancelAnimationFrame(id) }, [])

  const onListKey = (event: KeyboardEvent<HTMLOListElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); step(event.key === 'ArrowDown' ? 1 : -1, true) }
    else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); const row = event.key === 'Home' ? visible[0] : visible.at(-1); if (row) setPick(row, true) }
  }
  const share = (moment: RankedMoment) => {
    const next = new URLSearchParams(params)
    next.set('view', 'history')
    if (month && !next.has('day')) next.set('month', month)
    next.set('pick', moment.detectionId)
    return `${window.location.origin}/analytics/moments?${next.toString()}`
  }

  // States, honest and in plain words.
  // The shared hooks' words for an unavailable or undeployed History, and the way back to Latest.
  if ((retention.notDeployed || retention.error || retention.empty) && !data) return <section className="moments-notice maa-notice" role="status"><h3>History unavailable</h3><p>{retention.error || (retention.empty ? ARCHIVE_EMPTY_MESSAGE : 'No verified retained UTC day is available yet.')}</p>
    <div className="maa-notice-actions">{retention.notDeployed ? null : <button type="button" onClick={retention.refresh}>Retry history</button>}<Link to="/analytics/moments?view=recent">Browse Latest moments</Link></div></section>
  // Nothing from another selection stands in while this one's dates are checked.
  if (!range) return retention.loading || !retention.from ? <div><section className="moments-notice maa-notice" role="status"><h3>{v2 ? 'Checking the archive…' : 'Checking certified dates…'}</h3><p>{v2 ? 'Checking which days the archive holds before loading a month.' : 'Checking the certified retained range before loading a date.'}</p><div className="maa-notice-actions"><Link to="/analytics/moments?view=recent">Browse Latest moments</Link></div></section><ArchivePlaceholder late={late} /></div>
    : <section className="moments-notice maa-notice" role="status"><h3>{v2 ? 'The archive’s dates couldn’t be checked.' : 'No recent days are certified yet.'}</h3><p>{v2 ? 'Try again later.' : 'The archive shows days once the server has checked them.'}</p></section>

  const loaded = data?.items.length ?? 0
  const selectedNight = v2 && selected ? calendar.calendar?.nights.find(item => item.at === archiveMinuteOf(selected.at)) ?? null : null
  const card = () => selected && cardReady ? <MomentsArchiveCard key="card" moment={selected} archive={v2} newest={v2 && shownOrder === 'newest'}
    rankTotal={data?.eligibility.rankedDetections ?? null} scopeLabel={scopeLabel} motion={motion}
    avatar={avatar(faces.get(selected.key) ?? selected)} shareHref={share(selected)} night={v2 ? nightOf(selected) : null}
    onShowDay={day ? undefined : chooseDay} onStep={direction => step(direction, false)} canPrevious={selectedIndex > 0} canNext={selectedIndex >= 0 && selectedIndex < rows.length - 1}
    phone={phone ? { rank: rankWords, next, onNext, browsing, night: selectedNight, loadCompare, nightAvatar } : undefined} />
    : linkSeeking && data && !seekPaused ? <p className="maa-muted" role="status">Finding the linked moment…</p> : null
  const before = (item: { month: string }) => Boolean(retention.from && `${item.month}-01` < retention.from)
  const controls = <div className="maa-controls">
    {months.length ? <Segmented label="Month" index={months.findIndex(item => item.month === month)} count={months.length}>
      {months.map(item => <button key={item.month} type="button" aria-pressed={item.month === month} disabled={!item.from} onClick={() => chooseMonth(item.month)}
        title={item.from ? undefined : v2 ? before(item) ? `The archive starts on ${archiveDayLabel(retention.from!)}.` : 'Not archived yet: a day is archived once it settles.' : 'Not kept yet: the server keeps the last 30 days for now.'}>
        <span>{item.label}</span>{item.from ? null : <small>{v2 ? before(item) ? 'Before the archive' : 'Not archived yet' : 'Not kept yet'}</small>}
      </button>)}
    </Segmented> : null}
    <div className="maa-row-controls">
      {loadingFirst ? <div className="maa-field" aria-hidden="true"><span>Game</span><span className="maa-field-pending" /></div> : null}
      {data && data.facets.length ? <div className="maa-field"><span id="maa-game-label">Game</span>
        {v2 ? <MomentSelect aria-label="Game" value={category} onValueChange={value => onParams({ categoryId: value || null, pick: null })}>
          <option value="">All games</option>
          {data.facets.map(facet => <option key={facet.categoryId ?? ARCHIVE_UNKNOWN_GAME} value={facet.categoryId ?? ARCHIVE_UNKNOWN_GAME}>{`${facet.categoryMissing ? 'Unknown game' : facet.category} (${facet.count.toLocaleString()})`}</option>)}
        </MomentSelect>
        : <MomentSelect aria-label="Game" value={category} onValueChange={value => onParams(value === '__unknown__' ? { category: null, categoryMissing: 'true', pick: null } : { category: value || null, categoryMissing: null, pick: null })}>
          <option value="">All games</option>
          {data.facets.map(facet => <option key={`${facet.categoryMissing}:${facet.category}`} value={facet.categoryMissing ? '__unknown__' : facet.category}>{`${facet.categoryMissing ? 'Unknown game' : facet.category} (${facet.count.toLocaleString()})`}</option>)}
        </MomentSelect>}</div> : null}
      <Segmented label="Order" index={ranksTop ? -1 : order === 'newest' ? 1 : 0} count={2}>
        <button type="button" aria-pressed={!ranksTop && order === 'biggest'} onClick={() => chooseOrder('biggest')}>Biggest</button>
        <button type="button" aria-pressed={!ranksTop && order === 'newest'} onClick={() => chooseOrder('newest')}>Newest</button>
      </Segmented>
      <MomentsArchiveSearch query={query} onQuery={setQuery} scopeLabel={scopeLabel} creator={creator} lookup={v2} year={range.today.slice(0, 4)}
        onPickStreamer={pickStreamer} onClearStreamer={clearStreamer} refocus={refocusSearch} />
    </div>
    {streamerMonths && !streamerMonths.length ? <p className="maa-muted" role="status">No archived moments from {creator} yet.</p> : null}
  </div>
  // What the month's read and the ranking say, under the controls.
  const notes = <>
    {v2 && calendar.failed && !ranked.error ? <p className="maa-muted" role="status">Couldn’t load this month’s days. The list below still works.</p> : null}
    {nights.size ? <p className="maa-key"><span className="maa-ring" aria-hidden="true" />Whole-site night: 5 or more channels peaked in the same minute.</p> : null}
    {data && !ranked.retained ? <p className="maa-muted">{v2 ? coverageWords(data, Boolean(category)) : `${data.coverage.state === 'none' ? 'No indexed measurement in this selection.' : `${data.eligibility.rankedDetections.toLocaleString()} moments · ${data.coverage.indexedStreams.toLocaleString()} broadcasts · partial measurement`}${data.freshness === 'stale' ? ` · Index delayed${data.dataThrough ? `, figures through ${archiveDayLabel(data.dataThrough.slice(0, 10))}` : ''}` : ''}`}</p> : null}
    {ranksTop ? <p className="maa-muted">Ranked by peak chat against the channel’s earlier average.</p> : null}
  </>
  const notices = <>
    {linkMissing && selected && !validation ? <p className="maa-muted" role="status">The linked moment isn’t in this list, so the first moment is open.</p> : null}
    {validation ? <section className="moments-notice maa-notice" role="status"><h3>{validation}</h3><button type="button" onClick={() => onParams({ year: null, month: null, day: null, pick: null, category: null, categoryMissing: null, categoryId: null, sort: null })}>Show the newest month</button></section> : null}
    {ranked.error ? <section className="moments-notice maa-notice" role="status"><h3>Couldn’t load this month’s moments.</h3><p>{ranked.error}{data ? ' The list below is the last one that loaded.' : ''}</p>
      {/* A link that asked for a ranking the server hasn't calibrated (sort=top) goes back to Biggest; the server's gate stays the judge. */}
      <div className="maa-notice-actions">{params.has('sort') ? <button type="button" onClick={() => onParams({ sort: null, order: null, pick: null })}>Show Biggest</button> : null}<button type="button" onClick={ranked.refresh}>Try again</button></div></section> : null}
  </>
  // Phones list the rest under the moment; wide screens list every row beside it.
  const listed = phone ? visible.filter(row => row.key !== selected?.key) : visible
  const list = <section className="maa-list" aria-label={`Moments in ${scopeLabel}`} aria-busy={ranked.loading}>
    {/* Phones head the rest only when rows follow the moment. */}
    {phone ? selected && listed.length ? <h2 className="maa-lst-h">{query ? `More matches ${day ? 'on' : 'in'} ${scopeLabel}` : day ? `More on ${scopeLabel}` : `More from ${monthLabel}`}</h2> : <h2 className="sr-only">Moments in {scopeLabel}</h2>
      : <h2 className="sr-only">Moments in {scopeLabel}</h2>}
    <span className="sr-only" role="status" aria-live="polite">{ranked.loading && !data ? late ? LATE_LOADING_LINE : 'Loading moments.' : data && !ranked.loading ? `${rows.length} ${rows.length === 1 ? 'moment' : 'moments'}${query ? ' match' : ' loaded'}.` : ''}</span>
    {loadingFirst ? <ArchivePlaceholder late={late} /> : null}
    {data && !ranked.loading && !ranked.error && !loaded ? <p className="maa-empty" role="status">{rankedEmptyMessage(data)}</p> : null}
    {data && loaded > 0 && query && !rows.length ? <p className="maa-empty" role="status">No loaded moment matches “{query}”.{ranked.canLoad ? ` Search covers the ${loaded.toLocaleString()} loaded.` : ''}</p> : null}
    {!v2 && order === 'newest' && ranked.canLoad && rows.length && !query ? <p className="maa-muted">Newest of the {loaded.toLocaleString()} loaded. Show more to reach further.</p> : null}
    {query && ranked.canLoad && rows.length ? <p className="maa-muted">Search covers the {loaded.toLocaleString()} loaded. Clear it and show more to reach further.</p> : null}
    {/* As the board: a game or streamer filter is named ("That's the only Just Chatting moment on Nov 2."). */}
    {phone && selected && rows.length === 1 && !(ranked.canLoad && !query) ? <p className="maa-muted">{query ? `The only match ${day ? 'on' : 'in'} ${scopeLabel}.`
      : gameName || creator ? `That’s the only ${gameName ? `${gameName} ` : ''}moment${creator ? ` from ${creator}` : ''} ${day ? 'on' : 'in'} ${scopeLabel}.`
      : `The only moment ${day ? 'on' : 'in'} ${scopeLabel}.`}</p> : null}
    {phone && seeMore ? <button type="button" className="maa-more" onClick={() => onParams({ categoryId: null, category: null, categoryMissing: null }, true)}>
      See {seeMore.toLocaleString()} more {seeMore === 1 ? 'moment' : 'moments'} {day ? 'on' : 'in'} {scopeLabel}</button> : null}
    {/* The glide sits beside the list, not in it: an <ol> holds only <li>. */}
    <div className="maa-rows-wrap">
      {phone ? null : <SelectionGlide list={listRef} selectedKey={selected?.key ?? null} motion={motion} rows={visible.length} />}
      <ol ref={listRef} className="maa-rows" data-retained={ranked.retained ? '' : undefined} onKeyDown={phone ? undefined : onListKey}>
        {listed.map(moment => <ArchiveRow key={moment.key} moment={moment} order={shownOrder} selected={!phone && selected?.key === moment.key} night={nightOf(moment) != null}
          controls={!phone} avatar={avatar(moment)} onPick={() => phone ? showMoment(moment, 'hero') : setPick(moment)} />)}
      </ol>
    </div>
    {rows.length > count || (ranked.canLoad && !query) ? <button type="button" className="maa-more" disabled={ranked.loading} onClick={() => {
      if (count + ARCHIVE_PAGE_ROWS > rows.length && ranked.canLoad && !query) ranked.loadMore()
      setShown({ key: scopeKey, count: count + ARCHIVE_PAGE_ROWS })
    }}>{ranked.loading && rows.length <= count ? 'Loading…' : `Show ${ARCHIVE_PAGE_ROWS} more`}</button> : null}
    {ranked.limited ? <p className="maa-muted" role="status">1,000 moments loaded. Pick a day or a game to see more.</p> : null}
  </section>
  if (phone) return <div className="maa" data-motion={motion ? '' : undefined} data-phone="" ref={topRef}>
    {/* Board phone 4: one Browse button holds the months, game, order and search; the pill names any filter. */}
    <div className="maa-browse">
      <button ref={browseRef} type="button" className="maa-browse-go" aria-expanded={browsing} aria-controls="maa-browse-panel" onClick={() => setBrowsing(open => !open)}>
        Browse {monthLabel}<ChevronDown size={16} aria-hidden="true" />
      </button>
      {filterWords ? <button type="button" className="maa-scope-x" aria-label={`Clear ${filterWords} and show all of ${monthLabel}`} onClick={clearFilters}>
        <span>{filterWords}</span><X size={14} aria-hidden="true" />
      </button>
        : <span className="maa-scope">{ranksTop ? 'Against usual' : shownOrder === 'newest' ? 'Newest first' : 'Biggest first'}</span>}
    </div>
    <div id="maa-browse-panel" className="maa-browse-panel" hidden={!browsing} onKeyDown={event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      setBrowsing(false)
      browseRef.current?.focus()
    }}>
      {controls}
      {notes}
    </div>
    {notices}
    {card()}
    {list}
  </div>
  return <div className="maa" data-motion={motion ? '' : undefined}>
    {controls}
    {notes}
    {notices}
    <div className="maa-layout">
      {list}
      <aside className="maa-card" id="maa-card" aria-label="Open moment">{card()}</aside>
    </div>
  </div>
}

/**
 * The archive's (v2) line under the controls: its counts, and when its last sweep is over two hours old, that it is catching up.
 * The server's coverage ignores the game filter (totals follow it), so with a game picked the line counts moments only.
 */
function coverageWords(data: RankedDiscovery, gamePicked: boolean): string {
  const moments = `${data.eligibility.totalDetections.toLocaleString()} ${data.eligibility.totalDetections === 1 ? 'moment' : 'moments'}`
  const counts = data.coverage.state === 'none' ? 'Nothing was recorded in this selection.'
    : gamePicked ? `${moments} in this game · partial measurement`
    : `${moments} · ${data.coverage.indexedStreams.toLocaleString()} ${data.coverage.indexedStreams === 1 ? 'stream' : 'streams'} · partial measurement`
  if (data.freshness !== 'stale') return counts
  const swept = data.archive?.sweptAt
  return `${counts} · Archive catching up${swept ? `, last updated ${archiveDayLabel(swept.slice(0, 10))} ${swept.slice(11, 16)} UTC` : ''}`
}

/** A labelled group of pressed buttons with a thumb that glides to the pressed one (board). */

function ArchiveRow({ moment, order, selected, night, controls, avatar, onPick }: { moment: RankedMoment; order: ArchiveOrder; selected: boolean; night: boolean; controls: boolean; avatar: ReactNode; onPick: () => void }) {
  const name = moment.displayName || moment.login
  const day = archiveMomentDay(moment)
  const clock = momentRowClock(moment.offsetSeconds)
  const chat = figure(moment.chatPerMin)
  const emotes = (moment.topEmotes ?? []).slice(0, 3)
  const described = `maa-d-${moment.key.replace(/[^\w-]/g, '_')}`
  // What the row shows beyond its name, so a screen reader hears it too.
  const details = [order === 'biggest' ? `Rank ${moment.rank}` : null, moment.category, day ? archiveDayLabel(day) : null,
    emotes.length ? `Top emotes ${emotes.map(emote => emote.name).join(', ')}` : null, chat ? `${chat} chat a minute` : null, night ? 'Whole-site night' : null].filter(Boolean).join('. ')
  return <li className="maa-item">
    <button type="button" className={`maa-row${selected ? ' is-selected' : ''}`} data-key={moment.key} data-night={night ? '' : undefined}
      aria-label={`${moment.label} — Open moment for ${name} at ${momentRowClockText(moment.offsetSeconds)} into broadcast`} aria-describedby={described}
      aria-current={selected ? 'true' : undefined} aria-controls={selected && controls ? 'maa-card' : undefined} onClick={onPick}>
      <span className="maa-rank">{order === 'biggest' ? `#${moment.rank}` : day ? archiveDayLabel(day) : ''}</span>
      <span className="maa-face">{avatar}</span>
      <span className="maa-who"><b>{name}</b><span>{[moment.category, order === 'biggest' && day ? archiveDayLabel(day) : null, `${clock.approximate ? 'about ' : ''}${clock.text} in`].filter(Boolean).join(' · ')}</span></span>
      <span className="maa-emotes">{emotes.map((emote, index) => {
        const src = emoteSrc(emote)
        return <span key={`${emote.provider}:${emote.name}:${index}`} className="maa-emote">{src ? <EmoteImg name={emote.name} src={src} width={22} height={22} hideFallbackText /> : null}<span className="maa-emote-name">{emote.name}</span></span>
      })}</span>
      <span className="maa-fig">{chat ?? '—'}<small>chat a min</small></span>
    </button>
    <span id={described} className="sr-only">{details}</span>
  </li>
}

/** The selected row's fill and ring, one element that glides between rows (Aron: a full select, no left bar). */
function SelectionGlide({ list, selectedKey, motion, rows }: { list: RefObject<HTMLOListElement>; selectedKey: string | null; motion: boolean; rows: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const placed = useRef(false)
  useLayoutEffect(() => {
    const glide = ref.current
    const row = selectedKey ? rowFor(list.current, selectedKey) : null
    if (!glide) return
    if (!row) { glide.style.opacity = '0'; placed.current = false; return }
    // The first placement doesn't glide in from nowhere.
    glide.style.transition = motion && placed.current ? '' : 'none'
    // Each <li> contains its layout (content-visibility), so the row's own offsetTop is 0: place by the <li>.
    const item = row.closest('li') ?? row
    glide.style.transform = `translateY(${item.offsetTop + row.offsetTop}px)`
    glide.style.height = `${row.offsetHeight}px`
    glide.style.opacity = '1'
    placed.current = true
  }, [list, selectedKey, motion, rows])
  return <span ref={ref} className="maa-glide" aria-hidden="true" />
}

/** A row's button by its moment key (keys carry ':' and more; no selector escaping needed). */
function rowFor(list: HTMLElement | null, key: string): HTMLElement | null {
  for (const row of list?.querySelectorAll<HTMLElement>('[data-key]') ?? []) if (row.dataset.key === key) return row
  return null
}

/** Row-sized placeholders; the first holds the family's late line when a first load runs past 5s (the list's status says it aloud). */
function ArchivePlaceholder({ late = false }: { late?: boolean }) {
  return <div className="maa-placeholder" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span key={index} data-late={index === 0 && late ? '' : undefined}>{index === 0 && late ? LATE_LOADING_LINE : null}</span>)}</div>
}
