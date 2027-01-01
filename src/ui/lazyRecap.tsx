import * as react from 'react'
import { useEffect, useState, type ComponentProps } from 'react'
import * as jsx from 'react/jsx-runtime'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { getPrimaryVideo } from '../content/twitch.ts'
import { buildHubAnalyticsUrl, defaultWebAnalyticsBaseUrlForApi } from '../shared/analyticsLinks.ts'
import type { RecapHost, RecapViews } from '../shared/recapContract.ts'
import type { PastVodsSection } from './PastVodsSection.tsx'
import type { StreamRecapSection } from './StreamRecapSection.tsx'
import { hostedChunkLoader } from './hostedChunk.ts'
import { PanelLeavesContext } from './panelLeaves.ts'
import { RECAP_TITLE, RecapStateCard } from './recapStateCards.tsx'
import { PulseSectionCard } from './PulseSectionCard.tsx'
import { OutLink, PastVodsCard, PastVodsEmpty, PastVodsLoading } from './pastVodsCard.tsx'
import { ChartLineSwitches } from './StreamActivityChartHeader.tsx'
import { LiveMetricIcon } from './liveMetricIcons.tsx'
import { PulseMomentRow, momentRowKey } from './PulseMomentRow.tsx'
import { formatMomentMetricsLine } from './momentActivity.ts'
import { BookmarkGlyph, useMomentBookmarks } from './momentBookmarks.tsx'
import { PulseThemedSelect } from './PulseThemedSelect.tsx'
import { SelectedMomentCard } from './SelectedMomentCard.tsx'
import { MomentCardSlot } from './MomentCardSlot.tsx'
import { TopMomentCard } from './TopMomentCard.tsx'
import { TopMomentsControls } from './TopMomentsControls.tsx'
import { usePinnedCardHold } from './pinnedCardExit.ts'
import { MOST_REACTED_VISIBLE_COUNT, TOP_MOMENTS_TITLE, momentReactions, momentTimesUsual, sortLiveHeatPoints, usualMinute } from './mostReacted.ts'
import {
  aggregateChartEmotes,
  buildEmoteOverlaySeries,
  CHART_WINDOW_OPTIONS,
  CHART_WINDOW_SECONDS,
  chartEmptyMessage,
  describeRollupGap,
  DEFAULT_CHART_TIMELINE_WINDOW,
  emoteSelectionKey,
  findChartIndexByOffset,
  fullRollupsMissingStreamPrefix,
  MAX_PAST_STREAM_ROWS,
  MAX_PLOTTED_EMOTES,
  PLOT_PICKER_EMOTE_LIMIT,
  pruneUnavailableEmoteSelections,
  toggleEmotePlotKeys,
} from './chatActivityEmotes.ts'
import { markGameArtLoaded, resolveGameArtCandidates, resolveGamesPlayedKeyboardTarget } from './gameArt.ts'
import { onOutsidePointerDown, usePulsePortalRoot } from './pulsePortalContext.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'
import { PulseOverviewChart } from './PulseOverviewChart.tsx'
import { SevenTvEmotePanel } from './SevenTvEmotePanel.tsx'
import { shouldShowChartRail } from './ChartPositionRail.tsx'
import { ChartToolbar, ChartViewportControls, ChartZoomPreview } from './ChartViewportControls.tsx'
import { useChartExpansion } from './motion/useChartExpansion.ts'

/** What content/recap.js takes from this content script (src/shared/recapContract.ts). */
export function recapHost(): RecapHost {
  return {
    react,
    jsx,
    send: sendBackgroundMessage,
    getPrimaryVideo,
    PanelLeavesContext,
    RECAP_TITLE,
    RecapStateCard,
    PulseSectionCard,
    OutLink,
    PastVodsCard,
    PastVodsEmpty,
    PastVodsLoading,
    LiveMetricIcon,
    ChartLineSwitches,
    PulseMomentRow,
    momentRowKey,
    SelectedMomentCard,
    MomentCardSlot,
    TopMomentCard,
    TopMomentsControls,
    usePinnedCardHold,
    MOST_REACTED_VISIBLE_COUNT,
    usualMinute,
    TOP_MOMENTS_TITLE,
    momentReactions,
    momentTimesUsual,
    formatMomentMetricsLine,
    BookmarkGlyph,
    useMomentBookmarks,
    PulseThemedSelect,
    sortLiveHeatPoints,
    aggregateChartEmotes,
    buildEmoteOverlaySeries,
    CHART_WINDOW_OPTIONS,
    CHART_WINDOW_SECONDS,
    chartEmptyMessage,
    describeRollupGap,
    DEFAULT_CHART_TIMELINE_WINDOW,
    emoteSelectionKey,
    findChartIndexByOffset,
    fullRollupsMissingStreamPrefix,
    MAX_PAST_STREAM_ROWS,
    MAX_PLOTTED_EMOTES,
    PLOT_PICKER_EMOTE_LIMIT,
    pruneUnavailableEmoteSelections,
    toggleEmotePlotKeys,
    markGameArtLoaded,
    resolveGameArtCandidates,
    resolveGamesPlayedKeyboardTarget,
    onOutsidePointerDown,
    usePulsePortalRoot,
    PulseEmoteImg,
    PulseOverviewChart,
    SevenTvEmotePanel,
    shouldShowChartRail,
    ChartToolbar,
    ChartViewportControls,
    ChartZoomPreview,
    useChartExpansion,
  }
}

/**
 * The recap views, from content/recap.js: at once when the worker has already
 * injected it, else after one ask. Null when it cannot load; a later call asks again.
 */
// Checked by shape: a page element named __pulseRecap can show through window's named access.
const recapViews = (): RecapViews | undefined => typeof globalThis.__pulseRecap?.StreamRecapSection === 'function' ? globalThis.__pulseRecap : undefined
export const loadRecap = hostedChunkLoader<RecapViews>(
  'RECAP_SCRIPT',
  recapViews,
  () => { globalThis.__pulseRecapHost ??= recapHost() },
)

/**
 * content/recap.js's views once it is in (asked for while `wanted`), whether
 * the last ask failed, and a retry.
 */
function useRecapViews(wanted: boolean) {
  const [views, setViews] = useState<RecapViews | null>(() => recapViews() ?? null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (views || !wanted) return
    let current = true
    setFailed(false)
    void loadRecap().then(loaded => {
      if (!current) return
      if (loaded) setViews(loaded)
      else setFailed(true)
    })
    return () => { current = false }
  }, [views, wanted, attempt])

  return { views, failed, retry: () => setAttempt(value => value + 1) }
}

/**
 * The panel's Stream recap. The recap itself ships in content/recap.js; until
 * it is in, the card shows what it shows while recap data loads, and if the
 * script can't load, what it shows when the recap is unavailable. Loading,
 * error and empty states never wait on the script.
 */
export function LazyStreamRecap(props: ComponentProps<typeof StreamRecapSection>) {
  const { isLive, uiState } = props
  const { views, failed, retry } = useRecapViews(!isLive)

  if (isLive) return null
  if (uiState !== 'ready' && uiState !== 'partial') {
    return <RecapStateCard uiState={uiState} showEmptyState={props.showEmptyState} pollError={props.pollError} onRetry={props.onRetry} />
  }
  if (views) return <views.StreamRecapSection {...props} />
  return failed ? <RecapStateCard uiState="error" onRetry={retry} /> : <RecapStateCard uiState="loading" />
}

/**
 * The panel's Past streams. The list ships in content/recap.js; until it is
 * in, the card shows its loading state, and if the script can't load, its
 * failed-load state, as when the stream history can't be fetched.
 */
export function LazyPastVods(props: ComponentProps<typeof PastVodsSection>) {
  const { views, failed, retry } = useRecapViews(true)
  if (views) return <views.PastVodsSection {...props} />
  const channelOffline = props.channelOffline ?? false
  return failed ? (
    <PastVodsCard channelOffline={channelOffline} meta="0">
      <PastVodsEmpty error hubHref={buildHubAnalyticsUrl(defaultWebAnalyticsBaseUrlForApi(props.backendUrl))} onRetry={retry} />
    </PastVodsCard>
  ) : (
    <PastVodsCard channelOffline={channelOffline} meta="…">
      <PastVodsLoading />
    </PastVodsCard>
  )
}
