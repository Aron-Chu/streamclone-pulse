import { t } from './uiText.ts'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { extensionPayloadStreamEdges, formatMomentOffset, type LiveHeatPoint } from '@streampulse/pulse-core'
import type {
  ExtensionEmote,
  ExtensionGameSegment,
  ExtensionPeak,
  ExtensionRollup,
  PulsePayload,
  PulseRecapMoment,
  PulseStreamRecap,
} from '../shared/messages.ts'
import { LiveMetricIcon } from './liveMetricIcons.tsx'
import { PulseSectionCard } from './PulseSectionCard.tsx'
import { RECAP_TITLE, RecapStateCard } from './recapStateCards.tsx'
import { RecapTimelineChart } from './RecapTimelineChart.tsx'
import {
  mergeRecapMoments,
  offlinePeakPoints,
  RECAP_MOMENTS_MAX_COUNT,
  recapMomentSelectionKey,
  resolveRecapChartPeakOffsets,
  recapReadSpan,
  type RecapReadSpan,
} from './recapChartPeaks.ts'
import { buildRecapEmoteCatalog } from './recapEmotes.ts'
import { pickRecapRollups, recapMomentToLiveHeatPoint } from './recapMomentMetrics.ts'
import type { RecapUiState } from './recapUiState.ts'
import type { FullHistoryRequestResult } from '../shared/fullHistoryAuth.ts'
import type { RecapMomentItem } from '../shared/recapBestContract.ts'
import { PulseMomentRow, momentRowKey } from './PulseMomentRow.tsx'
import { SelectedMomentCard } from './SelectedMomentCard.tsx'
import { MomentCardSlot } from './MomentCardSlot.tsx'
import { TopMomentCard, type TopMomentCardProps } from './TopMomentCard.tsx'
import { TopMomentsControls } from './TopMomentsControls.tsx'
import type { JumpResult } from './jumpMomentAction.ts'
import {
  MOST_REACTED_VISIBLE_COUNT,
  TOP_MOMENTS_TITLE,
  sortLiveHeatPoints,
  usualMinute,
  type MomentSortMode,
  type UsualMinute,
} from './mostReacted.ts'
import { usePinnedCardHold } from './pinnedCardExit.ts'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'
import { useFoldHeight } from './motion/panelMotion.ts'

export interface StreamRecapSectionProps {
  externalPoint?: LiveHeatPoint | null
  /** Under the chart: where the viewer came from, while their arrival keeps its minute picked. */
  arrivalNote?: ReactNode
  /** Spikes this viewer was there for during this stream, counted on their computer. */
  spikeNote?: string
  payload: PulsePayload
  backendUrl: string
  uiState: RecapUiState
  isLive: boolean
  showEmptyState?: boolean
  pollError?: string | null
  onJump: (point: LiveHeatPoint) => JumpResult
  onAnalytics: (point: LiveHeatPoint) => void
  onRetry?: () => void
  onRequestFullRollups?: () => Promise<FullHistoryRequestResult>
  sidebarFill?: boolean
  /** A VOD page, where Jump seeks this player. */
  vodPage?: boolean
  /** This tab plays the payload's VOD: the chart follows the player. */
  followVod?: boolean
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', {
    notation: value >= 10_000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(value)
}

/** A minute of the stream as H:MM ("4:31"): rollups count whole minutes. */
function minuteClock(offsetSeconds: number): string {
  return formatMomentOffset(offsetSeconds).slice(0, -3)
}

function recapMomentKey(streamId: string | undefined, moment: PulseRecapMoment): string {
  return recapMomentSelectionKey(streamId, moment)
}

/**
 * The average under Messages: over the minutes Pulse read, never counting
 * unread minutes as quiet ones (audit finding 4).
 */
function messagesAverageLine(totalMessages: number, read: RecapReadSpan): string | null {
  const minutes = read.readSeconds / 60
  if (minutes < 1) return null
  const average = `${formatNumber(Math.round(totalMessages / minutes))} ${t('avg/min')}`
  if (read.full) return average
  return read.lateStartSeconds != null
    ? `${average} from ${minuteClock(read.lateStartSeconds)}`
    : `${average}, gaps left out`
}

/** Where the empty Top moments line says it looked (audit finding 10). */
function emptyMomentsScope(read: RecapReadSpan): string {
  if (read.full) return 'in this stream'
  return read.lateStartSeconds != null
    ? `in the part Pulse read (from ${minuteClock(read.lateStartSeconds)})`
    : 'in the part Pulse read'
}

function isKnownCount(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * The recap's three figures, laid out as live's (LiveStatsBand). A peak names
 * its minute only when a rollup holds it; the average counts the minutes read.
 */
function RecapStats({ rollups, totalMessages, peakChatPerMin, peakViewers, read, sidebarFill }: {
  rollups: readonly ExtensionRollup[]
  totalMessages: number
  peakChatPerMin?: number
  peakViewers?: number
  read: RecapReadSpan
  sidebarFill: boolean
}) {
  let chatPeak: ExtensionRollup | undefined
  let viewerPeak: ExtensionRollup | undefined
  for (const rollup of rollups) {
    // Guardrail policy: only a read minute with a chat count can be the peak.
    // An unread or left-out minute is not a quiet 0.
    if (!rollup.missing && isKnownCount(rollup.chatCount) && rollup.chatCount > (chatPeak?.chatCount ?? -1)) chatPeak = rollup
    if ((rollup.viewerCount ?? -1) > (viewerPeak?.viewerCount ?? -1)) viewerPeak = rollup
  }
  // The backend's recap sends 0 when it read no minute (it skips unread ones),
  // so its 0 counts only when a read minute with a chat count backs it.
  const sentPeak = isKnownCount(peakChatPerMin) && (peakChatPerMin > 0 || chatPeak) ? peakChatPerMin : undefined
  const chat = sentPeak ?? chatPeak?.chatCount ?? null
  const chatUnread = rollups.length > 0 && rollups.every(rollup => rollup.missing)
  const viewers = peakViewers || viewerPeak?.viewerCount
  return (
    <div className={`pulse-metrics pulse-summary${sidebarFill ? ' pulse-metrics-sidebar' : ''}`}>
      <div className="pulse-metric">
        <span className="pulse-metric-label">{t('Peak viewers')}</span>
        <span className="pulse-metric-row">
          <LiveMetricIcon kind="viewers" />
          <span className="pulse-metric-value">{viewers ? formatNumber(viewers) : '—'}</span>
        </span>
        <span className="pulse-metric-meta">
          {!viewers ? t('No viewer data') : viewerPeak?.viewerCount === viewers ? `${t('at')} ${minuteClock(viewerPeak.offsetSeconds)}` : null}
        </span>
      </div>
      <div className="pulse-metric">
        <span className="pulse-metric-label">{t('Peak chat/min')}</span>
        <span className="pulse-metric-row">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#a78bfa" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1 11 5.5 3 9 9 11 6 13 10" />
          </svg>
          <span className="pulse-metric-value">{chat == null ? '—' : formatNumber(chat)}</span>
        </span>
        <span className="pulse-metric-meta">
          {chat == null
            ? chatUnread ? t('No chat read') : t('No chat data')
            : chatPeak && chat > 0 && chatPeak.chatCount === chat ? `${t('about')} ${minuteClock(chatPeak.offsetSeconds)}` : null}
        </span>
      </div>
      <div className="pulse-metric">
        <span className="pulse-metric-label">{t('Messages')}</span>
        <span className="pulse-metric-row">
          <LiveMetricIcon kind="chat" />
          <span className="pulse-metric-value">{formatNumber(totalMessages)}</span>
        </span>
        <span className="pulse-metric-meta">{messagesAverageLine(totalMessages, read)}</span>
      </div>
    </div>
  )
}

/**
 * The listed moment a spike marker on the recap chart stands for: the same
 * moment, or else one within a minute of it, as for the highlight strip.
 */
function listedMoment<T extends { offsetSeconds: number; score: number }>(items: T[], peak: ExtensionPeak): T | undefined {
  return items.find(item => item.offsetSeconds === peak.offsetSeconds && Math.round(item.score) === Math.round(peak.score))
    ?? items.find(item => Math.abs(item.offsetSeconds - peak.offsetSeconds) <= 60)
}

/** Escape in a list whose pick the card shows closes the card. */
function clearOnEscape(card: TopMomentCardProps) {
  return (event: { key: string }) => { if (event.key === 'Escape' && card.point) card.onClear() }
}

/**
 * Top moments, as on live (MostReactedSection): its own card, the title, Sort
 * and My Moments on one line, then the card of a moment picked in the list or
 * by its spike marker on the chart, above the first five rows, then Show more.
 * Collapsed, a picked row past the fold stays listed at the end. Hovering a row
 * marks its minute on the chart. content/recap-best.js draws the same list at
 * the top of the recap instead, once it has a moment to show.
 */
function RecapTopMoments({
  items,
  selectedKey,
  card,
  arrivalNote,
  backendUrl,
  emptyScope,
  usual,
  onSelect,
  onHighlight,
}: {
  /** Ranked by the recap, strongest first. */
  items: RecapMomentItem[]
  /** Where the empty line says it looked: "in this stream", or the part read. */
  emptyScope: string
  usual: UsualMinute | null
  selectedKey: string | null
  /** The card above the list, which shows a moment picked in it. */
  card: TopMomentCardProps
  /** An arrival's chip, right above the card when the arrival is a ranked moment. */
  arrivalNote?: ReactNode
  backendUrl: string
  onSelect: (key: string) => void
  onHighlight: (offsetSeconds: number | null) => void
}) {
  const [sortMode, setSortMode] = useState<MomentSortMode>('reaction')
  const [expanded, setExpanded] = useState(false)
  // Show more / Show less eases the list's height (180 ms) instead of jumping.
  const fold = useFoldHeight<HTMLDivElement>(expanded)
  const sorted = useMemo(() => {
    if (sortMode === 'reaction') return items
    const byPoint = new Map(items.map(item => [item.point, item]))
    return sortLiveHeatPoints(items.map(item => item.point), sortMode).map(point => byPoint.get(point)!)
  }, [items, sortMode])
  const points = items.map(item => item.point)
  const shown = expanded ? sorted : sorted.filter((item, index) => index < MOST_REACTED_VISIBLE_COUNT || item.key === selectedKey)
  const hiddenCount = sorted.length - shown.length
  return (
    <PulseSectionCard
      title={t(TOP_MOMENTS_TITLE)}
      titleAction={
        <TopMomentsControls
          sortMode={sortMode}
          showSort={items.length > 0}
          onSortChange={mode => {
            setSortMode(mode)
            setExpanded(false)
            onHighlight(null)
          }}
        />
      }
    >
      {items.length === 0 && !card.point ? (
        <div className="pulse-tm-status" role="status">
          <strong className="pulse-tm-status-title">No reaction moments</strong>
          <span className="pulse-tm-status-text">There are no qualifying chat or emote moments {emptyScope}.</span>
        </div>
      ) : (
        // The card, the list and its Show more control share one grid child,
        // so the card's slot never adds or drops a grid gap, and a row that
        // leaves the list hands focus on to Show more (PulseMomentRow).
        <div>
          {arrivalNote}
          <TopMomentCard {...card} moments={points} />
          <div ref={fold.ref} className="pulse-sr-list" data-pmf-list="true" onKeyDown={clearOnEscape(card)}>
            {shown.map(({ key, point }) => (
              <PulseMomentRow
                key={momentRowKey(point, points)}
                point={point}
                backendUrl={backendUrl}
                selected={key === selectedKey}
                onHighlight={onHighlight}
                // Picking the moment the card shows again closes the card.
                onSelect={() => (card.point && key === selectedKey ? card.onClear() : onSelect(key))}
                controls={card.point ? card.id : undefined}
                usual={usual}
              />
            ))}
          </div>
          {expanded || hiddenCount > 0 ? (
            <button type="button" className="pulse-tm-more" data-chart-action="true" aria-expanded={expanded} onClick={() => { fold.measure(); setExpanded(value => !value) }}>
              <span>
                {expanded ? 'Show less' : `Show ${hiddenCount} more moment${hiddenCount === 1 ? '' : 's'}`}
              </span>
              <span className="pulse-tm-chevron" aria-hidden="true">
                ›
              </span>
            </button>
          ) : null}
        </div>
      )}
    </PulseSectionCard>
  )
}

/**
 * The card under the chart, for a minute or clip the list does not rank. It is
 * held for one exit window, so clearing a selection fades and collapses
 * instead of vanishing on the same frame.
 */
function RecapChartCard({ arrivalNote, hold, backendUrl, games, jumpLabel, onJump, onAnalytics, onClear }: {
  arrivalNote?: ReactNode
  jumpLabel?: string
  hold: { point: LiveHeatPoint | null; exiting: boolean }
  backendUrl: string
  games?: ExtensionGameSegment[]
  onJump: (point: LiveHeatPoint) => JumpResult
  onAnalytics: (point: LiveHeatPoint) => void
  onClear: () => void
}) {
  if (!arrivalNote && !hold.point) return null
  return (
    <div>
      {arrivalNote}
      {hold.point ? (
        <MomentCardSlot exiting={hold.exiting} momentKey={hold.point.minuteTs} data-chart-inspector-exiting={hold.exiting ? 'true' : undefined}>
          <div className="pulse-sr-slot">
            <SelectedMomentCard
              point={hold.point}
              backendUrl={backendUrl}
              compact
              jumpLabel={jumpLabel}
              onJump={onJump}
              onAnalytics={onAnalytics}
              onClear={onClear}
              games={games}
            />
          </div>
        </MomentCardSlot>
      ) : null}
    </div>
  )
}

/**
 * A clip or an arrival picked outside the section opens its minute here. When
 * it is withdrawn (an arrival unlocked), its pick clears, unless the viewer
 * has picked something else since.
 */
function useExternalPick(
  point: LiveHeatPoint | null | undefined,
  selectedKey: string | null,
  pick: (key: string | null, point?: LiveHeatPoint | null) => void,
): void {
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (point) {
      last.current = `clip:${point.offsetSeconds}`
      pick(last.current, point)
    } else if (last.current) {
      if (selectedKey === last.current) pick(null)
      last.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new external pick acts
  }, [point])
}

/** What both recaps share: the selection, the chart's props and Top moments' card. */
interface RecapContentProps {
  externalPoint?: LiveHeatPoint | null
  arrivalNote?: ReactNode
  payload: PulsePayload
  backendUrl: string
  catalog: ExtensionEmote[]
  /** Spikes this viewer was there for, above the figures. */
  spikeNote?: string
  /** The recap's figures, above the chart in the same card. */
  stats: ReactNode
  sidebarFill?: boolean
  vodPage?: boolean
  followVod?: boolean
  onJump: (point: LiveHeatPoint) => JumpResult
  onAnalytics: (point: LiveHeatPoint) => void
  onRequestFullRollups?: () => Promise<FullHistoryRequestResult>
}

/**
 * The recap: Top moments first (content/recap-best.js), then a card of the
 * figures, the chart and the story. A moment picked in the list opens its card
 * there; one picked on the chart opens it right under the chart. Without that
 * script, or with no moment to list, Top moments follows the chart as on live.
 */
function RecapCards({
  content,
  items,
  selectedKey,
  selectedPoint,
  listedPick,
  peakOffsets,
  pick,
  onSelectMoment,
}: {
  content: RecapContentProps
  items: RecapMomentItem[]
  selectedKey: string | null
  selectedPoint: LiveHeatPoint | null
  /** The picked moment is one Top moments lists, so its card shows there. */
  listedPick: boolean
  peakOffsets: number[]
  pick: (key: string | null, point?: LiveHeatPoint | null) => void
  onSelectMoment: (peak: ExtensionPeak) => boolean
}) {
  const { payload, backendUrl, arrivalNote, onJump, onAnalytics } = content
  const [hoveredOffset, setHoveredOffset] = useState<number | null>(null)
  const cardId = useId()
  const usual = useMemo(() => usualMinute(payload), [payload])
  const jumpLabel = content.vodPage || payload.vodId ? 'Jump in VOD' : undefined
  // Checked by shape: a page element with this id can show through window's named access.
  const best = typeof globalThis.__pulseRecapBest?.RecapCover === 'function' ? globalThis.__pulseRecapBest : null
  const listFirst = best != null && items.some(({ point }) => !point.missing && !point.collecting)
  const [listKey, setListKey] = useState<string | null>(null)
  const inList = listFirst ? selectedKey != null && selectedKey === listKey : listedPick
  const chartCardHold = usePinnedCardHold(inList ? null : selectedPoint, prefersReducedMotion())
  const select = (key: string | null, point: LiveHeatPoint | null = null, fromList = false): void => {
    pick(key, point)
    setListKey(fromList ? key : null)
    setHoveredOffset(null)
  }
  useExternalPick(content.externalPoint, selectedKey, select)
  const clear = (): void => select(null)
  const points = useMemo(() => items.map(item => item.point), [items])
  const slot = { payload, backendUrl, points, rollups: pickRecapRollups(payload), vodPage: content.vodPage, followVod: content.followVod, onJump }
  const list = {
    items,
    usual,
    selectedKey,
    arrivalNote: inList ? arrivalNote : undefined,
    card: {
      id: cardId,
      point: inList ? selectedPoint : null,
      backendUrl,
      jumpLabel,
      onJump,
      onAnalytics,
      onClear: clear,
      games: payload.games,
    },
    onHighlight: setHoveredOffset,
  }
  return (
    <>
      {best ? <best.RecapCover {...slot} {...list} onSelect={(key, point) => select(key, point, true)} /> : null}
      {/* My Moments stands on Top moments' title line; the list at the top leaves that line to Watch. */}
      <PulseSectionCard title={t(RECAP_TITLE)} titleAction={listFirst ? <TopMomentsControls sortMode="reaction" showSort={false} onSortChange={clear} /> : undefined}>
        {content.spikeNote ? <p className="pulse-sr-state" data-spike-note>{content.spikeNote}</p> : null}
        {content.stats}
      </PulseSectionCard>
      <PulseSectionCard className="pulse-chart-island">
        <RecapTimelineChart
          payload={payload}
          backendUrl={backendUrl}
          peakOffsets={peakOffsets}
          catalog={content.catalog}
          pinOffsetSeconds={selectedPoint?.offsetSeconds ?? null}
          previewOffsetSeconds={hoveredOffset}
          sidebarFill={content.sidebarFill}
          onClearSelection={clear}
          onSelectPoint={point => select(`bucket:${point.offsetSeconds}`, point)}
          // A spike marker of a listed moment shows that moment, not its bare minute.
          onSelectMoment={peak => {
            setListKey(null)
            return onSelectMoment(peak)
          }}
          onRequestFullRollups={content.onRequestFullRollups}
          followVod={content.followVod}
          belowChart={
            <RecapChartCard
              arrivalNote={inList ? undefined : arrivalNote}
              hold={chartCardHold}
              backendUrl={backendUrl}
              games={payload.games}
              jumpLabel={jumpLabel}
              onJump={onJump}
              onAnalytics={onAnalytics}
              onClear={clear}
            />
          }
        />
      </PulseSectionCard>
      {listFirst ? null : (
        <RecapTopMoments {...list} emptyScope={emptyMomentsScope(recapReadSpan(payload))} backendUrl={backendUrl} onSelect={key => select(key)} />
      )}
      {best ? <best.RecapStory {...slot} /> : null}
    </>
  )
}

/**
 * Nothing is selected, highlighted or locked on the chart until the viewer
 * picks something; the strongest moment is not picked for them. Another
 * stream starts with nothing picked: the pick resets while rendering, before
 * the cards' effects run, so a clip or arrival they pick on mount stays.
 */
function useRecapPick(streamKey: string): {
  selectedKey: string | null
  overridePoint: LiveHeatPoint | null
  pick: (key: string | null, point?: LiveHeatPoint | null) => void
} {
  const [state, setState] = useState<{ streamKey: string; key: string | null; point: LiveHeatPoint | null }>({ streamKey, key: null, point: null })
  const current = state.streamKey === streamKey ? state : { streamKey, key: null, point: null }
  if (current !== state) setState(current)
  return {
    selectedKey: current.key,
    overridePoint: current.point,
    pick: (key, point = null) => setState({ streamKey, key, point }),
  }
}

function RecapReadyContent({ recap, ...content }: RecapContentProps & { recap: PulseStreamRecap }) {
  const { payload, catalog } = content
  const rollups = pickRecapRollups(payload)
  const mergedMoments = useMemo(
    () => mergeRecapMoments(recap, payload.peaks, RECAP_MOMENTS_MAX_COUNT, rollups, !payload.isLive),
    [recap, payload.peaks, payload.isLive, rollups],
  )
  const { selectedKey, overridePoint, pick } = useRecapPick(payload.streamId ?? '')
  const selectedMoment = mergedMoments.find(moment => recapMomentKey(payload.streamId, moment) === selectedKey) ?? null
  const selectedPoint = selectedMoment
    ? recapMomentToLiveHeatPoint(selectedMoment, catalog, payload.startedAt, rollups, payload.peaks)
    : overridePoint
  const peakOffsets = useMemo(
    () => resolveRecapChartPeakOffsets(mergedMoments, payload.peaks),
    [mergedMoments, payload.peaks],
  )
  const items = useMemo(
    () => mergedMoments.map(moment => ({
      key: recapMomentKey(payload.streamId, moment),
      point: recapMomentToLiveHeatPoint(moment, catalog, payload.startedAt, rollups, payload.peaks),
    })),
    [mergedMoments, catalog, payload.streamId, payload.startedAt, rollups, payload.peaks],
  )
  return (
    <RecapCards
      content={content}
      items={items}
      selectedKey={selectedKey}
      selectedPoint={selectedPoint}
      listedPick={selectedMoment != null}
      peakOffsets={peakOffsets}
      pick={pick}
      onSelectMoment={peak => {
        const moment = listedMoment(mergedMoments, peak)
        if (moment) pick(recapMomentKey(payload.streamId, moment))
        return moment != null
      }}
    />
  )
}

/** An ended stream's peaks with no recap, strongest first and its start or end spam last. */
function offlinePointKey(point: LiveHeatPoint): string {
  return `${point.offsetSeconds}:${point.score}`
}

function OfflineFallbackContent(content: RecapContentProps) {
  const { payload, catalog } = content
  const peakPoints = offlinePeakPoints(payload, catalog)
  const { selectedKey, overridePoint, pick } = useRecapPick(
    `${payload.login}:${payload.streamId ?? ''}:${payload.vodId ?? ''}:${payload.startedAt ?? ''}`,
  )
  const listedPoint = peakPoints.find(point => offlinePointKey(point) === selectedKey)
  const selectedPoint = selectedKey == null ? null : listedPoint ?? overridePoint
  const peakOffsets = useMemo(
    () => resolveRecapChartPeakOffsets(undefined, payload.peaks, undefined, extensionPayloadStreamEdges(payload)),
    [payload.peaks, payload.isLive, payload.rollups, payload.fullRollups],
  )
  return (
    <RecapCards
      content={content}
      items={peakPoints.map(point => ({ key: offlinePointKey(point), point }))}
      selectedKey={selectedKey}
      selectedPoint={selectedPoint}
      listedPick={listedPoint != null}
      peakOffsets={peakOffsets}
      pick={pick}
      onSelectMoment={peak => {
        const point = listedMoment(peakPoints, peak)
        if (point) pick(offlinePointKey(point))
        return point != null
      }}
    />
  )
}

export function StreamRecapSection({
  externalPoint,
  arrivalNote,
  spikeNote,
  payload,
  backendUrl,
  uiState,
  isLive,
  showEmptyState = true,
  pollError,
  onJump,
  onAnalytics,
  onRetry,
  onRequestFullRollups,
  sidebarFill = false,
  vodPage = false,
  followVod,
}: StreamRecapSectionProps) {
  // Every hook goes above the live return: Overlay keeps this section mounted while its stream
  // flips live ↔ ended, and a hook below the return would change the hook count and throw.
  const catalog = useMemo(() => buildRecapEmoteCatalog(payload), [payload])
  if (isLive) return null

  const recap = payload.recap

  if (uiState !== 'ready' && uiState !== 'partial') {
    return <RecapStateCard uiState={uiState} showEmptyState={showEmptyState} pollError={pollError} onRetry={onRetry} />
  }

  const rollups = pickRecapRollups(payload)
  const content: RecapContentProps = {
    externalPoint,
    arrivalNote,
    payload,
    backendUrl,
    catalog,
    spikeNote,
    stats: (
      <RecapStats
        rollups={rollups}
        totalMessages={recap?.totalMessages ?? rollups.reduce((sum, rollup) => sum + (rollup.chatCount ?? 0), 0)}
        peakChatPerMin={recap?.peakChatPerMin}
        peakViewers={payload.peakViewers}
        read={recapReadSpan(payload)}
        sidebarFill={sidebarFill}
      />
    ),
    sidebarFill,
    vodPage,
    followVod,
    onJump,
    onAnalytics,
    onRequestFullRollups,
  }
  return recap ? <RecapReadyContent recap={recap} {...content} /> : <OfflineFallbackContent {...content} />
}
