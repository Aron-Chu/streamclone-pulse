import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronDown, ChevronUp, X } from 'lucide-react'
import { streamEdgeLabel } from '@streampulse/pulse-core'
import { momentRowClock, momentRowClockText } from '../../../lib/formatStreamOffset'
import { EARLY_STREAM_WORDS, earlyInStream, momentEdge } from '../../../lib/momentsChecked'
import { formatMomentDateTime, formatMomentOccurrence, type LiveWireMomentComparison } from '../../../lib/liveWire'
import { discoveryAnalyticsHref, validVodId } from '../../../lib/discoveryMoments'
import type { RankedMoment } from '../../../lib/discoveryRanked'
import { momentComparisonBadge, momentUsualBadge } from '../../../lib/momentComparison'
import { buildVodTimestampUrl } from '../../../lib/figmaSessionAnalytics'
import { archiveCategoryId, archiveMinuteWindow, type ArchiveNight } from '../../../lib/discoveryArchive'
import { loadMomentMinuteWindow, peekMomentMinuteWindow, type MomentMinuteWindow } from '../../../lib/momentMinuteWindow'
import { nearbyClipWithin, type NearbyClip } from '../../../lib/momentNearbyClip'
import {
  ACTIVITY_FRAME_FULL,
  ACTIVITY_MINUTES_AFTER,
  ACTIVITY_MINUTES_BEFORE,
  momentActivityGeometry,
  momentActivityHeadline,
  momentActivitySeries,
  monotonePath,
  type ActivitySeries,
} from '../../../lib/momentActivityLine'
import { emoteImageUrlFromIdentity } from '../../../lib/emoteAssetUrl'
import { archiveDayLabel, archiveMomentClock, archiveMomentDay } from '../../../lib/momentsArchive'
import { EmoteImg } from '../analytics/EmoteImg'
import { GameArt } from '../hub/v5/HubV5Rack'
import { momentChatBaseline } from './MomentMinuteChart'
import { ARCHIVE_FRAME_ECHO, MomentsArchiveChart } from './MomentsArchiveChart'
import type { EchoView } from './archiveEcho'

/** The replay opens this long before the moment, as on the stream card. */
const REPLAY_LEAD_SECONDS = 30
/** Compare's two small charts (board phone 4): drawn in this box, on one scale. */
const CMP_W = 338
const CMP_H = 92
const CMP_PAD = 9

/**
 * Phones (Aron's pick, board phone 4, 28 Nov): the moment comes first, with its place in the list, Next in a bar
 * under the thumb, and Compare on a whole-site night.
 */
export interface ArchiveCardPhone {
  /** The rank line in the list's own words (archiveRankWords). */
  rank: string
  /** Where Next goes: its place, and its moment once loaded. Null at the end of the list. */
  next: { moment: RankedMoment | null; position: number } | null
  onNext: () => void
  /** Browse is open: the bar steps aside and Compare closes. */
  browsing: boolean
  /** The whole-site night this moment peaked in (v2): the server's other channels for Compare. */
  night: ArchiveNight | null
  /** The other channel's moment: from the list, or its UTC day (archiveCompareMoment). */
  loadCompare: (wanted: { id: string; login: string; at: number }, signal: AbortSignal) => Promise<RankedMoment | null>
  /** A night channel's picture, by login (the night sends no names or pictures). */
  nightAvatar: (login: string) => ReactNode
}

/** Compare: closed, choosing a channel, or showing (or failing to show) the one chosen. */
type Compare = null | { step: 'pick' } | { step: 'load' | 'ready' | 'failed'; id: string; login: string; other: RankedMoment | null }
const COVER_W = 40
const COVER_H = 53
/** Chat replay: from 3 minutes before the peak to 3 after, a minute every 4 seconds (15×; board round 2). */
const ECHO = { start: -3, stopAt: 3, speed: 0.25 } as const

type Emote = NonNullable<RankedMoment['topEmotes']>[number]
const emoteSrc = (emote: Emote) => emote.imageUrl ?? emoteImageUrlFromIdentity(emote.provider, emote.id)
const NUMBER = new Intl.NumberFormat()
/** The viewer's own calendar day of a moment, YYYY-MM-DD. */
const localDay = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const figure = (value?: number | null) => value != null && Number.isFinite(value) ? NUMBER.format(Math.round(value)) : null
/** Chat a minute for the ten minutes either side of the peak, as measured; a minute not measured is a gap (null). */
function chatAround(window: MomentMinuteWindow | null): (number | null)[] {
  const slots = new Map(window?.slots.map(slot => [slot.relative, slot]) ?? [])
  return Array.from({ length: ACTIVITY_MINUTES_BEFORE + ACTIVITY_MINUTES_AFTER + 1 }, (_, index) => {
    const slot = slots.get(index - ACTIVITY_MINUTES_BEFORE)
    return slot?.state === 'measured' && slot.chatPerMin != null && Number.isFinite(slot.chatPerMin) ? slot.chatPerMin : null
  })
}
/** The measured chat of the minute before the peak, as sent: the phone's "from N". */
const minuteBefore = (window: MomentMinuteWindow | null) => chatAround(window)[ACTIVITY_MINUTES_BEFORE - 1] ?? null

/** The stream's earlier average for the series the line draws (MomentStreamCard's rule). */
function seriesUsual(comparison: LiveWireMomentComparison | undefined, series: ActivitySeries): number | null {
  if (series === 'chat') return momentChatBaseline(comparison)?.baseline ?? null
  const metric = comparison?.emotes
  return metric && ['ready', 'new_activity'].includes(metric.state) && typeof metric.baselinePerMin === 'number'
    && Number.isFinite(metric.baselinePerMin) && metric.baselinePerMin > 0 ? metric.baselinePerMin : null
}

/**
 * The moment's minutes, read once it is the open one; a skim past it is not a read (the shared settle wait).
 * The archive (v2) sends its 21 minutes with the row, so there is nothing to read.
 */
function useMinutes(moment: RankedMoment): { status: 'waiting' | 'ready' | 'none'; window: MomentMinuteWindow | null } {
  const key = moment.key
  const sent = useMemo(() => moment.window ? archiveMinuteWindow(moment.window) : null, [moment.window])
  const [state, setState] = useState(() => {
    const cached = sent ? null : peekMomentMinuteWindow(moment)
    return { key, status: cached ? cached.value ? 'ready' as const : 'none' as const : 'waiting' as const, window: cached?.value ?? null }
  })
  useEffect(() => {
    if (sent) return
    const cached = peekMomentMinuteWindow(moment)
    if (cached) { setState({ key, status: cached.value ? 'ready' : 'none', window: cached.value }); return }
    const controller = new AbortController()
    void loadMomentMinuteWindow(moment, controller.signal)
      .then(window => { if (!controller.signal.aborted) setState({ key, status: window ? 'ready' : 'none', window }) })
      .catch(() => { if (!controller.signal.aborted) setState({ key, status: 'none', window: null }) })
    return () => controller.abort()
    // The detection's identity is the read's whole input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, moment.streamId, moment.offsetSeconds, sent])
  if (sent) return { status: 'ready', window: sent }
  return state.key === key ? state : { status: 'waiting', window: null }
}

/** The archive's usual rate for the line's series, as the server sent it; nothing is divided here. */
function sentUsual(usual: RankedMoment['usual'], series: ActivitySeries): number | null {
  const value = series === 'chat' ? usual?.chatPerMin : usual?.emotesPerMin
  return value != null && Number.isFinite(value) && value > 0 ? value : null
}

/** A clip viewers made near the moment, when the moment has no VOD of its own. */
function useNearbyClip(moment: RankedMoment, wanted: boolean): NearbyClip | null | undefined {
  const [state, setState] = useState<{ key: string; clip: NearbyClip | null }>({ key: '', clip: null })
  useEffect(() => {
    if (!wanted) return
    let current = true
    void nearbyClipWithin(moment).catch(() => null).then(clip => { if (current) setState({ key: moment.key, clip }) })
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, moment.key])
  // Undefined while the lookup runs, so the card never says "no video" and then finds one.
  return !wanted ? null : state.key === moment.key ? state.clip : undefined
}

/**
 * The open moment (round 4 board, Aron's stars, 27 Nov): today's Mixed chart for
 * ten minutes either side of the peak, morphing between moments; the game's cover
 * with the channel's face as its badge; the way to the video; and the peak minute's
 * top 3 emotes, where the card ends (real products board M3, 29 Nov: Coming soon
 * went). Every figure is the server's: the card computes no × and no score (F8).
 */
export function MomentsArchiveCard({ moment, archive = false, newest = false, rankTotal, scopeLabel, motion, avatar, shareHref, night, onShowDay, onStep, canPrevious = true, canNext = true, onClose, phone }: {
  moment: RankedMoment
  /** The moment came from the archive (v2): its minutes, usual rate and video links came with it. */
  archive?: boolean
  /** The list is the server's Newest order, so the rank is a place in time, not a size. */
  newest?: boolean
  /** The server's count of ranked moments in this selection. */
  rankTotal: number | null
  /** "November", "Nov 12": what the rank is out of. */
  scopeLabel: string
  motion: boolean
  avatar: ReactNode
  /** The archive's link to this moment. */
  shareHref: string
  /** A whole-site night in this moment's minute: how many channels peaked in it (the server's count). */
  night: number | null
  onShowDay?: (day: string) => void
  onStep: (direction: -1 | 1) => void
  /** Previous and Next stop at the ends of the shown rows, as the family's review does. */
  canPrevious?: boolean
  canNext?: boolean
  /** A close button in the header. */
  onClose?: () => void
  /** Phones: the moment first (board phone 4). */
  phone?: ArchiveCardPhone
}) {
  const name = moment.displayName || moment.login
  const day = archiveMomentDay(moment)
  const occurred = formatMomentDateTime(moment.at)
  const clock = momentRowClock(moment.offsetSeconds)
  // The Hub's rules, as on the reference card: no × in a stream's first 20 minutes, whatever the server sent, and the edge named.
  const early = earlyInStream(moment.offsetSeconds)
  const edge = momentEdge(moment.offsetSeconds, moment.streamEdge)
  const badge = early ? null : archive ? momentUsualBadge(moment.usual, moment.reactionSignal) : momentComparisonBadge(moment.comparison, moment.reactionSignal)
  // As MomentStreamCard: early words or the edge, then a wordless badge (v1 new activity) as "Chat new".
  const quiet = early ? (edge ? streamEdgeLabel(edge) : EARLY_STREAM_WORDS)
    : [edge ? streamEdgeLabel(edge) : null, badge && !badge.words ? `${badge.label} new` : null].filter(Boolean).join(' · ') || null
  const minutes = useMinutes(moment)
  const vod = validVodId(moment.vodId) ? moment.vodId : null
  // The archive says whether there is a clip; only a v1 row looks for one viewers made nearby.
  const nearby = useNearbyClip(moment, !archive && !vod)
  const clipHref = archive ? moment.clipUrl ?? null : nearby?.url ?? null
  const stage: 'clip' | 'vod' | 'none' | 'waiting' = archive ? clipHref ? 'clip' : vod ? 'vod' : 'none'
    : vod ? 'vod' : nearby ? 'clip' : nearby === undefined ? 'waiting' : 'none'
  // The archive's clip frame when it stored one (Twitch's hosts only); else the game's cover.
  const photo = archive ? moment.clipThumbnailUrl ?? null : nearby?.thumbnailUrl ?? null
  const [echoOn, setEchoOn] = useState(false)
  const series = minutes.window ? momentActivitySeries(minutes.window, badge?.series) : null
  const geometry = useMemo(() => {
    if (!minutes.window || !series) return null
    const usual = early ? null : archive ? sentUsual(moment.usual, series) : seriesUsual(moment.comparison, series)
    return momentActivityGeometry(minutes.window, usual, { series, frame: echoOn ? ARCHIVE_FRAME_ECHO : ACTIVITY_FRAME_FULL })
  }, [minutes.window, series, archive, early, moment.comparison, moment.usual, echoOn])
  const emotes = useMemo(() => (moment.topEmotes ?? []).slice(0, 3), [moment.topEmotes])
  const lead = emotes[0]
  const leadSrc = lead ? emoteSrc(lead) : null
  const headline = badge?.words ? momentActivityHeadline(badge.words, geometry?.series === badge.series ? geometry.surge?.minutes : null) : moment.label
  // The VOD's own offset when the archive sends one; the stream offset otherwise (the same convention).
  const vodAt = Math.max(0, (moment.vodOffsetSeconds ?? moment.offsetSeconds) - REPLAY_LEAD_SECONDS)
  const replay = vod ? buildVodTimestampUrl(vod, vodAt) : null
  // The cover by the game's id when the server sent one (Twitch's box art by id), else by name.
  const art = moment.category ? <GameArt name={moment.category} w={COVER_W} h={COVER_H} streamIds={[moment.streamId]}
    url={archiveCategoryId(moment.categoryId) && !moment.categoryMetadataRejected ? `https://static-cdn.jtvnw.net/ttv-boxart/${moment.categoryId}-144x192.jpg` : undefined} /> : null
  const chat = figure(moment.chatPerMin)
  const uses = figure(moment.emotesPerMin)
  // The link starts 30 seconds early only when the recording has 30 seconds before the peak (else it is clamped to 0).
  const leadUp = (moment.vodOffsetSeconds ?? moment.offsetSeconds) >= REPLAY_LEAD_SECONDS
  // The minute before the peak, as measured: the phone's "from N" (the server's count, nothing worked out).
  const before = figure(minuteBefore(minutes.window))

  // Compare (phones, a whole-site night): the night's other channels, then two charts on one clock.
  const [cmp, setCmp] = useState<Compare>(null)
  const others = useMemo(() => phone?.night?.moments.filter(item => item.id !== moment.detectionId) ?? [], [phone?.night, moment.detectionId])
  const canCompare = Boolean(phone?.night && others.length && moment.at != null && day && minutes.window)
  const cmpTime = canCompare ? archiveMomentClock(moment.at!, day!) : ''
  const cmpGo = useRef<HTMLButtonElement>(null)
  const cmpRoot = useRef<HTMLDivElement>(null)
  const cmpFocus = useRef<'go' | 'first' | 'done' | null>(null)
  const closeCompare = useCallback(() => { cmpFocus.current = 'go'; setCmp(null) }, [])
  const browsing = phone?.browsing ?? false
  const loadCompare = phone?.loadCompare
  const compared = canCompare && cmp && cmp.step === 'ready' && cmp.other?.window ? cmp.other : null

  // Moving to another moment ends a replay and a comparison, as on the board; so does opening Browse.
  useEffect(() => { setEchoOn(false); setCmp(null) }, [moment.key])
  useEffect(() => { if (browsing || !canCompare) setCmp(null) }, [browsing, canCompare])
  // The chosen channel's moment: the list's own copy, or its day read once; a miss or a failed read says so.
  const loading = cmp && cmp.step === 'load' ? cmp : null
  useEffect(() => {
    if (!loading || !loadCompare || moment.at == null) return
    const controller = new AbortController()
    const { id, login } = loading
    loadCompare({ id, login, at: moment.at }, controller.signal)
      .then(other => { if (!controller.signal.aborted) setCmp(other?.window?.length ? { step: 'ready', id, login, other } : { step: 'failed', id, login, other: null }) },
        () => { if (!controller.signal.aborted) setCmp({ step: 'failed', id, login, other: null }) })
    return () => controller.abort()
  }, [loading, loadCompare, moment.at])
  // Focus follows Compare as on the board: into the list, onto Done, back to the button.
  useEffect(() => {
    const want = cmpFocus.current
    if (!want) return
    const root = cmpRoot.current
    const target = want === 'go' ? cmpGo.current : want === 'first' ? root?.querySelector<HTMLElement>('.mac-cmp-row') : root?.querySelector<HTMLElement>('[data-cmp-done]')
    if (!target) return
    cmpFocus.current = null
    target.focus({ preventScroll: true })
    target.scrollIntoView?.({ block: 'nearest' })
  }, [cmp])
  // Consume Escape before the detail drawer's key handler sees it.
  useEffect(() => {
    if (!cmp || !canCompare) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      closeCompare()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [canCompare, closeCompare, cmp])

  const playChat = geometry && !compared ? <button type="button" className="mac-play" aria-pressed={echoOn} onClick={() => setEchoOn(on => !on)}>
    {echoOn ? 'Show the chart' : motion ? 'Play chat' : 'Show chat'}
  </button> : null
  const echoNote = echoOn ? <p className="mac-note">{motion ? 'Played from counts, 15 times faster than it happened.' : 'Drawn from counts at the peak minute.'} Each minute’s message rate and emote mix are measured; the lines and name colours are drawn. No chat text or names are kept.</p> : null
  const headLine = <p className="mac-headline">{headline}{quiet ? <>{' '}<span className="mac-quiet" title={badge?.long}>{quiet}</span></> : null}</p>
  const analyticsLabel = `Stream analytics for ${name} ${moment.label} at ${momentRowClockText(moment.offsetSeconds)}`
  const newTab = <span className="sr-only"> (opens in a new tab)</span>
  const close = onClose ? <button type="button" className="mac-icon" aria-label="Close" onClick={onClose}><X size={16} aria-hidden="true" /></button> : null
  return <article className="mac-card" aria-labelledby="mac-card-title" data-key={moment.key} data-phone={phone ? '' : undefined}>
    <header className="mac-head">
      <span className="mac-cover">{art ?? <span className="mac-cover-none" aria-hidden="true" />}<span className="mac-badge">{avatar}</span></span>
      <div className="mac-who">
        {/* Phones land here after a day, a row or a clear (board phone 4), so the title takes focus. */}
        <h2 id="mac-card-title" tabIndex={phone ? -1 : undefined}>{name}</h2>
        {/* Near midnight the viewer's date and the UTC day the list files it under differ: both are said. */}
        <p>{[moment.category, occurred ? `${formatMomentOccurrence(occurred)}${day && localDay(occurred) !== day ? ` (${archiveDayLabel(day)} UTC)` : ''}` : null,
          // Phones: how far in is on the chart's chip already (board phone 4), so the line keeps to the game and the time.
          phone ? null : `${clock.approximate ? 'about ' : ''}${clock.text} in`].filter(Boolean).join(' · ')}</p>
      </div>
      {/* Phones: the peak figure where the tools were (Next is in the thumb bar); "from" is the measured minute before. */}
      {phone ? <div className="mac-tools mac-tools-phone">
          {chat ? <p className="mac-big"><b>{chat}</b><span>chat a minute</span>{before ? <span className="mac-from">from {before}</span> : null}</p> : null}
          {close}
        </div>
        : <div className="mac-tools">
          <button type="button" className="mac-icon" aria-label="Previous moment" disabled={!canPrevious} onClick={() => onStep(-1)}><ChevronUp size={16} aria-hidden="true" /></button>
          <button type="button" className="mac-icon" aria-label="Next moment" disabled={!canNext} onClick={() => onStep(1)}><ChevronDown size={16} aria-hidden="true" /></button>
          {close}
        </div>}
    </header>
    <p className="mac-rank">{phone ? phone.rank : <>#{moment.rank.toLocaleString()}{rankTotal != null ? ` of ${rankTotal.toLocaleString()}` : ''} in {scopeLabel}, {newest ? 'newest first' : 'by chat a minute'}</>}</p>
    {compared && phone && minutes.window ? <CompareCharts hero={moment} heroWindow={minutes.window} other={compared} time={cmpTime} heroAvatar={avatar} otherAvatar={phone.nightAvatar(compared.login)} />
    : <figure className="mac-figure" data-stage={stage} data-echo={echoOn ? '' : undefined} data-state={geometry ? 'chart' : minutes.status}>
      <div className="mac-wash" aria-hidden="true">{photo ? <img src={photo} alt="" width={480} height={270} decoding="async" referrerPolicy="no-referrer" /> : art}</div>
      <div className="mac-dim" aria-hidden="true" />
      {geometry ? <MomentsArchiveChart geometry={geometry} slots={minutes.window!.slots} motion={motion} momentKey={moment.key}
        emote={lead && leadSrc && !echoOn ? { name: lead.name, src: leadSrc } : null} />
        : minutes.status === 'none' ? <p className="mac-figure-note">The minutes around this moment can’t be read right now.</p> : <span className="mac-figure-wait" aria-hidden="true" />}
      {minutes.window && echoOn ? <ChatReplay window={minutes.window} emotes={emotes} peakUses={moment.emotesPerMin} motion={motion} seed={moment.rank} /> : null}
      <span className="mac-chips">
        <span>{clock.approximate ? 'about ' : ''}{clock.text} in</span>
        {vod ? <span>VOD</span> : null}{clipHref ? <span>Clip</span> : null}
      </span>
      <figcaption className="sr-only">{geometry ? `Chat around the moment, ten minutes either side. ${geometry.series === 'chat' ? 'Line: chat a minute; bars: emote uses.' : 'Line: emote uses; bars: chat a minute.'}` : 'Chart unavailable.'}</figcaption>
    </figure>}
    {geometry && !compared ? <div className="mac-under">
      <ul className="mac-legend" aria-hidden="true">
        <li><i className="mac-lg-line" />{geometry.series === 'chat' ? 'Chat a minute' : 'Emote uses'}</li>
        <li><i className="mac-lg-bars" />{geometry.series === 'chat' ? 'Emote uses' : 'Chat a minute'}</li>
        {geometry.baselineY != null ? <li><i className="mac-lg-dash" />Usual</li> : null}
        {geometry.surge ? <li><i className="mac-lg-surge" />Surge</li> : null}
      </ul>
      {phone ? null : playChat}
    </div> : null}
    {phone ? null : echoNote}
    {/* Compare (Astra's "Two channels, one clock"): only on a whole-site night, under the chart. */}
    {canCompare && phone?.night ? <div className="mac-cmp" ref={cmpRoot}>
      {!cmp ? <button ref={cmpGo} type="button" className="mac-cmp-go" onClick={() => { cmpFocus.current = 'first'; setEchoOn(false); setCmp({ step: 'pick' }) }}>
        {/* The time keeps its zone on one line, and the count never splits, at 375px and narrower. */}
        <span className="mac-ring" aria-hidden="true" /><span>Compare channels at <span className="mac-cmp-at">{cmpTime}</span></span><small>{phone.night.channels.toLocaleString()} peaked</small>
      </button>
        : cmp.step === 'pick' ? <div className="mac-cmp-pick" role="group" aria-labelledby="mac-cmp-h">
          <p className="mac-cmp-h" id="mac-cmp-h">Compare with a channel that peaked at <span className="mac-cmp-at">{cmpTime}</span></p>
          {others.map(item => <button key={item.id} type="button" className="mac-cmp-row" onClick={() => { cmpFocus.current = 'done'; setCmp({ step: 'load', id: item.id, login: item.login, other: null }) }}>
            <span className="mac-cmp-n">{phone.night!.moments.indexOf(item) + 1}</span>
            <span className="maa-face">{phone.nightAvatar(item.login)}</span>
            <span className="maa-who"><b>{item.login}</b></span>
            <span className="maa-fig">{figure(item.chatPerMin) ?? '—'}<small>chat a minute</small></span>
          </button>)}
          <button type="button" className="mac-btn" onClick={closeCompare}>Cancel</button>
        </div>
        // One row for loading, done and failed, so Done keeps its place (and focus) as the read lands.
        : <div className="mac-cmp-end" data-failed={cmp.step === 'failed' ? '' : undefined}>
          <p role="status">{cmp.step === 'load' ? `Loading ${cmp.login}’s chart…` : cmp.step === 'failed' ? `Couldn’t load ${cmp.login}’s chart. ${moment.login}’s chart stays.` : `Both peaked at ${cmpTime}. That minute is all the two share for certain.`}</p>
          {cmp.step === 'load' ? null : <button type="button" className="mac-btn" onClick={() => { cmpFocus.current = 'first'; setCmp({ step: 'pick' }) }}>{cmp.step === 'failed' ? 'Pick another' : 'Change channel'}</button>}
          <button type="button" className="mac-btn" data-cmp-done="" onClick={closeCompare}>Done</button>
        </div>}
    </div> : null}
    {/* Phones (board phone 4): the chart, Compare, then the uses line; the headline follows it. */}
    {phone ? <>{uses && !compared ? <p className="mac-sub">{uses} emote uses in the peak minute</p> : null}{headLine}</>
      // The figure the pressed card led with leads here too, then the × and the uses.
      : <>{chat ? <p className="mac-peak"><b>{chat}</b> chat a minute</p> : null}{headLine}{uses ? <p className="mac-fig">{uses} emote uses at the peak</p> : null}</>}
    {night && day && !canCompare ? <p className="mac-night"><span className="mac-ring" aria-hidden="true" />Whole-site night: {night.toLocaleString()} channels peaked in this same minute.{onShowDay ? <button type="button" className="mac-link" onClick={() => onShowDay(day)}>Show that day</button> : null}</p> : null}
    <div className="mac-actions">
      {/* Phones: the video's way in is the thumb bar's, said once. */}
      {phone ? null : replay ? <a className="mac-go" href={replay} target="_blank" rel="noopener noreferrer">Watch the lead-up <span aria-hidden="true">↗</span>{newTab}</a>
        : clipHref ? <a className="mac-go" href={clipHref} target="_blank" rel="noopener noreferrer">Watch the clip <span aria-hidden="true">↗</span>{newTab}</a> : null}
      {phone && !replay && !clipHref ? null : <Link className={stage === 'none' ? 'mac-go' : 'mac-btn'} to={discoveryAnalyticsHref(moment)} aria-label={analyticsLabel}>Analytics</Link>}
      <CopyLink href={shareHref} />
      {/* Phones: Play chat sits with the other actions, as on the board. */}
      {phone ? playChat : null}
    </div>
    {phone ? echoNote : null}
    {replay ? !phone && leadUp ? <p className="mac-keep">Starts 30 seconds before the peak.</p> : null
      : stage === 'none' ? <p className="mac-keep">No video link for this moment. The chart stays.</p> : null}
    {emotes.length ? <>
      <h3 className="mac-h3">Top 3 emotes in the peak minute</h3>
      <ul className="mac-emotes">
        {emotes.map((emote, index) => {
          const src = emoteSrc(emote)
          return <li key={`${emote.provider}:${emote.name}:${index}`}>
            {/* With no picture, the shared EmoteImg draws its placeholder in the slot (as for a broken one), so the columns hold. */}
            <EmoteImg name={emote.name} src={src ?? undefined} width={28} height={28} hideFallbackText />
            <span className="mac-emote-name">{emote.name}</span>
            {figure(emote.count) ? <span className="mac-emote-count">{figure(emote.count)}<span className="sr-only"> uses</span></span> : null}
          </li>
        })}
      </ul>
    </> : null}
    {/* The thumb bar (board phone 4): pinned in reach until you scroll past the moment, then it settles here.
        It steps aside while Browse or the Compare list is open, so it never covers what you're choosing. */}
    {phone && !browsing && cmp?.step !== 'pick' ? <div className="mac-bar">
      {replay ? <a className="mac-go mac-bar-go" href={replay} target="_blank" rel="noopener noreferrer">
        <span>Watch the lead-up <span aria-hidden="true">↗</span></span>{leadUp ? <small>Starts 30 seconds before the peak</small> : null}{newTab}</a>
        : clipHref ? <a className="mac-go mac-bar-go" href={clipHref} target="_blank" rel="noopener noreferrer"><span>Watch the clip <span aria-hidden="true">↗</span></span>{newTab}</a>
          : <Link className="mac-btn mac-bar-go" to={discoveryAnalyticsHref(moment)} aria-label={analyticsLabel}>Analytics</Link>}
      <button type="button" className="mac-next" disabled={!phone.next} onClick={phone.onNext}
        aria-label={phone.next ? `Next moment: #${phone.next.position.toLocaleString()}${phone.next.moment ? `, ${phone.next.moment.displayName || phone.next.moment.login}` : ''}` : 'Next moment, none left'}>
        Next{phone.next ? <small>#{phone.next.position.toLocaleString()}</small> : null}<ArrowRight size={16} aria-hidden="true" />
      </button>
    </div> : null}
    {minutes.window ? <table className="sr-only">
      <caption>Chat around the moment, a minute at a time</caption>
      <thead><tr><th scope="col">Minute</th><th scope="col">Messages</th><th scope="col">Emote uses</th></tr></thead>
      <tbody>{minutes.window.slots.filter(slot => slot.relative >= -ACTIVITY_MINUTES_BEFORE && slot.relative <= ACTIVITY_MINUTES_AFTER).map(slot => <tr key={slot.relative}>
        <th scope="row">{slot.relative === 0 ? 'Peak' : slot.relative < 0 ? `${-slot.relative} before` : `${slot.relative} after`}</th>
        <td>{slot.state === 'measured' && slot.chatPerMin != null ? slot.chatPerMin.toLocaleString() : 'Not measured'}</td>
        <td>{slot.emotesPerMin != null ? slot.emotesPerMin.toLocaleString() : '—'}</td>
      </tr>)}</tbody>
    </table> : null}
  </article>
}

/**
 * Compare's two charts (board phone 4): chat a minute for two channels, ten minutes either side of the minute both
 * peaked in, on one clock and one scale. Every point is a measured count; a minute not measured is a gap.
 */
function CompareCharts({ hero, heroWindow, other, time, heroAvatar, otherAvatar }: {
  hero: RankedMoment; heroWindow: MomentMinuteWindow; other: RankedMoment; time: string; heroAvatar: ReactNode; otherAvatar: ReactNode
}) {
  const otherWindow = useMemo(() => other.window ? archiveMinuteWindow(other.window) : null, [other.window])
  const channels = [
    { moment: hero, values: chatAround(heroWindow), face: heroAvatar },
    { moment: other, values: chatAround(otherWindow), face: otherAvatar },
  ]
  const max = Math.max(1, ...channels.flatMap(channel => channel.values.filter((value): value is number => value != null)))
  const last = ACTIVITY_MINUTES_BEFORE + ACTIVITY_MINUTES_AFTER
  const x = (index: number) => CMP_PAD + index * (CMP_W - CMP_PAD * 2) / last
  const y = (value: number) => CMP_H - 6 - value / max * (CMP_H - 18)
  const said = (moment: RankedMoment, values: (number | null)[]) => {
    const chat = figure(moment.chatPerMin), from = figure(values[ACTIVITY_MINUTES_BEFORE - 1])
    return `${moment.login} at ${chat ?? 'an unmeasured rate'}${from ? `, up from ${from}` : ''}`
  }
  return <figure className="mac-cmp-fig">
    {channels.map(({ moment, values, face }) => {
      // Each measured run is its own line, so a gap stays a gap.
      const runs: { x: number; y: number }[][] = []
      values.forEach((value, index) => {
        if (value == null) return
        const point = { x: x(index), y: y(value) }
        if (index > 0 && values[index - 1] != null) runs[runs.length - 1]!.push(point)
        else runs.push([point])
      })
      const peak = values[ACTIVITY_MINUTES_BEFORE]
      const from = figure(values[ACTIVITY_MINUTES_BEFORE - 1])
      return <div className="mac-cmp-ch" key={moment.key}>
        <p className="mac-cmp-l"><span className="mac-cmp-face">{face}</span><b>{moment.login}</b>{moment.category ? <span>{moment.category}</span> : null}
          <em>{figure(moment.chatPerMin) ?? '—'}{from ? <small> from {from}</small> : null}</em></p>
        <svg className="mac-cmp-svg" viewBox={`0 0 ${CMP_W} ${CMP_H}`} aria-hidden="true">
          {runs.map((run, index) => {
            const line = monotonePath(run)
            return <g key={index}>
              <path className="mac-area" d={`${line}L${run[run.length - 1]!.x},${CMP_H}L${run[0]!.x},${CMP_H}Z`} />
              <path className="mac-line" d={line} />
            </g>
          })}
          <line className="mac-mark" x1={x(ACTIVITY_MINUTES_BEFORE)} x2={x(ACTIVITY_MINUTES_BEFORE)} y1={0} y2={CMP_H} />
          {peak != null ? <circle className="mac-dot" cx={x(ACTIVITY_MINUTES_BEFORE)} cy={y(peak)} r={4.5} /> : null}
        </svg>
      </div>
    })}
    <p className="mac-cmp-x" aria-hidden="true"><span>10 min before</span><span>{time}</span><span>10 min after</span></p>
    <figcaption className="sr-only">Chat a minute on one scale, ten minutes either side of {time}: {said(hero, channels[0]!.values)}; {said(other, channels[1]!.values)}.</figcaption>
  </figure>
}

function CopyLink({ href }: { href: string }) {
  const [status, setStatus] = useState('')
  useEffect(() => { setStatus('') }, [href])
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(''), 2400)
    return () => clearTimeout(timer)
  }, [status])
  return <>
    <button type="button" className="mac-link" onClick={() => {
      if (!navigator.clipboard) { setStatus('Copy isn’t available in this browser.'); return }
      void navigator.clipboard.writeText(href).then(() => setStatus('Link copied.'), () => setStatus('Couldn’t copy the link.'))
    }}>Copy link</button>
    <span className="mac-copied" role="status">{status}</span>
  </>
}

/**
 * Chat replay from counts, loaded on the first press as its own chunk. Reduced
 * motion draws one still frame of the peak minute instead (Show chat).
 */
function ChatReplay({ window: minutes, emotes, peakUses, motion, seed }: { window: MomentMinuteWindow; emotes: readonly Emote[]; peakUses?: number | null; motion: boolean; seed: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [at, setAt] = useState<number>(motion ? ECHO.start : 0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let view: EchoView | null = null
    let live = true
    const slots = minutes.slots.filter(slot => slot.relative >= -ACTIVITY_MINUTES_BEFORE && slot.relative <= ACTIVITY_MINUTES_AFTER)
    const rows = slots.map(slot => ({ chat: slot.state === 'measured' ? slot.chatPerMin ?? 0 : 0, uses: slot.emotesPerMin ?? 0 }))
    // Each top emote's share of the peak minute's uses, from the server's counts.
    const total = Math.max(emotes.reduce((sum, emote) => sum + (emote.count ?? 0), 0), peakUses ?? 0)
    const mix = emotes.map(emote => ({ name: emote.name, src: emoteSrc(emote) ?? null, share: total > 0 ? (emote.count ?? 0) / total : 0 }))
    import('./archiveEcho').then(({ startEcho }) => {
      if (!live || !canvas.current) return
      view = startEcho(canvas.current, rows, mix, { from: -ACTIVITY_MINUTES_BEFORE, start: motion ? ECHO.start : 0, stopAt: ECHO.stopAt, speed: ECHO.speed, still: !motion, seed,
        onTime: t => setAt(Math.round(t)) })
    }, () => { if (live) setFailed(true) })
    return () => { live = false; view?.destroy() }
  }, [minutes, emotes, peakUses, motion, seed])
  return <div className="mac-echo">
    <canvas ref={canvas} aria-hidden="true" />
    <span className="mac-echo-at" aria-live="off">{failed ? 'Chat replay couldn’t load.' : at === 0 ? 'Peak minute' : at < 0 ? `${-at} min before` : `${at} min after`}</span>
    <span className="mac-playhead" aria-hidden="true" style={{ '--mac-play': `${(at + ACTIVITY_MINUTES_BEFORE) / (ACTIVITY_MINUTES_BEFORE + ACTIVITY_MINUTES_AFTER) * 100}%` } as CSSProperties} />
  </div>
}
