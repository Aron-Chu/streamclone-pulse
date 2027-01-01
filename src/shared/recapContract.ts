/**
 * Contract between the Twitch content script and `content/recap.js`, the
 * lazily injected script that carries the panel's Stream recap
 * (src/ui/StreamRecapSection.tsx and its chart) and Past streams
 * (src/ui/PastVodsSection.tsx), so they never count against the content
 * script's size budget.
 *
 * The recap renders inside the overlay's own React tree, so it must use the
 * content script's React, not a copy, and the same instance of every module
 * the content script also uses that renders or keeps state: components,
 * hooks, contexts, caches, the bridge and the page reader. The content script
 * hands these over in one object before it asks the worker for the script
 * (src/ui/lazyRecap.tsx); vite.recap.config.ts turns the script's imports of
 * them into reads of that object, so the build fails if the script imports
 * anything else from them. Pure helpers and constants are bundled into the
 * script itself (tests/recapScript.test.tsx checks they hold no state).
 */

import type { PastVodsSection } from '../ui/PastVodsSection.tsx'
import type { StreamRecapSection } from '../ui/StreamRecapSection.tsx'

/** Packages the script takes whole from the host: package → host key. */
export const RECAP_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/**
 * Modules the script takes from the host, by repo-relative path: each export
 * it may import → the host key that carries it.
 */
export const RECAP_SHARED_MODULES = {
  'src/content/bridge.ts': { sendBackgroundMessage: 'send' },
  'src/content/twitch.ts': { getPrimaryVideo: 'getPrimaryVideo' },
  'src/ui/panelLeaves.ts': { PanelLeavesContext: 'PanelLeavesContext' },
  'src/ui/recapStateCards.tsx': { RECAP_TITLE: 'RECAP_TITLE', RecapStateCard: 'RecapStateCard' },
  'src/ui/PulseSectionCard.tsx': { PulseSectionCard: 'PulseSectionCard' },
  'src/ui/pastVodsCard.tsx': { OutLink: 'OutLink', PastVodsCard: 'PastVodsCard', PastVodsEmpty: 'PastVodsEmpty', PastVodsLoading: 'PastVodsLoading' },
  'src/ui/StreamActivityChartHeader.tsx': { ChartLineSwitches: 'ChartLineSwitches' },
  'src/ui/liveMetricIcons.tsx': { LiveMetricIcon: 'LiveMetricIcon' },
  'src/ui/PulseMomentRow.tsx': { PulseMomentRow: 'PulseMomentRow', momentRowKey: 'momentRowKey' },
  'src/ui/SelectedMomentCard.tsx': { SelectedMomentCard: 'SelectedMomentCard' },
  'src/ui/MomentCardSlot.tsx': { MomentCardSlot: 'MomentCardSlot' },
  'src/ui/TopMomentCard.tsx': { TopMomentCard: 'TopMomentCard' },
  'src/ui/TopMomentsControls.tsx': { TopMomentsControls: 'TopMomentsControls' },
  'src/ui/pinnedCardExit.ts': { usePinnedCardHold: 'usePinnedCardHold' },
  'src/ui/mostReacted.ts': {
    MOST_REACTED_VISIBLE_COUNT: 'MOST_REACTED_VISIBLE_COUNT',
    usualMinute: 'usualMinute',
    TOP_MOMENTS_TITLE: 'TOP_MOMENTS_TITLE',
    sortLiveHeatPoints: 'sortLiveHeatPoints',
    momentReactions: 'momentReactions',
    momentTimesUsual: 'momentTimesUsual',
  },
  'src/ui/momentActivity.ts': { formatMomentMetricsLine: 'formatMomentMetricsLine' },
  'src/ui/momentBookmarks.tsx': { BookmarkGlyph: 'BookmarkGlyph', useMomentBookmarks: 'useMomentBookmarks' },
  'src/ui/PulseThemedSelect.tsx': { PulseThemedSelect: 'PulseThemedSelect' },
  'src/ui/chatActivityEmotes.ts': {
    aggregateChartEmotes: 'aggregateChartEmotes',
    buildEmoteOverlaySeries: 'buildEmoteOverlaySeries',
    CHART_WINDOW_OPTIONS: 'CHART_WINDOW_OPTIONS',
    CHART_WINDOW_SECONDS: 'CHART_WINDOW_SECONDS',
    chartEmptyMessage: 'chartEmptyMessage',
    describeRollupGap: 'describeRollupGap',
    DEFAULT_CHART_TIMELINE_WINDOW: 'DEFAULT_CHART_TIMELINE_WINDOW',
    emoteSelectionKey: 'emoteSelectionKey',
    findChartIndexByOffset: 'findChartIndexByOffset',
    fullRollupsMissingStreamPrefix: 'fullRollupsMissingStreamPrefix',
    MAX_PAST_STREAM_ROWS: 'MAX_PAST_STREAM_ROWS',
    MAX_PLOTTED_EMOTES: 'MAX_PLOTTED_EMOTES',
    PLOT_PICKER_EMOTE_LIMIT: 'PLOT_PICKER_EMOTE_LIMIT',
    pruneUnavailableEmoteSelections: 'pruneUnavailableEmoteSelections',
    toggleEmotePlotKeys: 'toggleEmotePlotKeys',
  },
  'src/ui/gameArt.ts': {
    markGameArtLoaded: 'markGameArtLoaded',
    resolveGameArtCandidates: 'resolveGameArtCandidates',
    resolveGamesPlayedKeyboardTarget: 'resolveGamesPlayedKeyboardTarget',
  },
  'src/ui/pulsePortalContext.ts': { onOutsidePointerDown: 'onOutsidePointerDown', usePulsePortalRoot: 'usePulsePortalRoot' },
  'src/ui/PulseEmoteImg.tsx': { PulseEmoteImg: 'PulseEmoteImg' },
  'src/ui/PulseOverviewChart.tsx': { PulseOverviewChart: 'PulseOverviewChart' },
  'src/ui/SevenTvEmotePanel.tsx': { SevenTvEmotePanel: 'SevenTvEmotePanel' },
  'src/ui/ChartPositionRail.tsx': { shouldShowChartRail: 'shouldShowChartRail' },
  'src/ui/ChartViewportControls.tsx': { ChartToolbar: 'ChartToolbar', ChartViewportControls: 'ChartViewportControls', ChartZoomPreview: 'ChartZoomPreview' },
  'src/ui/motion/useChartExpansion.ts': { useChartExpansion: 'useChartExpansion' },
} as const

type Exports<Path extends keyof typeof RECAP_SHARED_MODULES, Module> = {
  [Name in keyof (typeof RECAP_SHARED_MODULES)[Path] as (typeof RECAP_SHARED_MODULES)[Path][Name] & string]:
    Name extends keyof Module ? Module[Name] : never
}

export type RecapHost =
  & { react: typeof import('react'); jsx: typeof import('react/jsx-runtime') }
  & Exports<'src/content/bridge.ts', typeof import('../content/bridge.ts')>
  & Exports<'src/content/twitch.ts', typeof import('../content/twitch.ts')>
  & Exports<'src/ui/panelLeaves.ts', typeof import('../ui/panelLeaves.ts')>
  & Exports<'src/ui/recapStateCards.tsx', typeof import('../ui/recapStateCards.tsx')>
  & Exports<'src/ui/PulseSectionCard.tsx', typeof import('../ui/PulseSectionCard.tsx')>
  & Exports<'src/ui/pastVodsCard.tsx', typeof import('../ui/pastVodsCard.tsx')>
  & Exports<'src/ui/StreamActivityChartHeader.tsx', typeof import('../ui/StreamActivityChartHeader.tsx')>
  & Exports<'src/ui/liveMetricIcons.tsx', typeof import('../ui/liveMetricIcons.tsx')>
  & Exports<'src/ui/PulseMomentRow.tsx', typeof import('../ui/PulseMomentRow.tsx')>
  & Exports<'src/ui/SelectedMomentCard.tsx', typeof import('../ui/SelectedMomentCard.tsx')>
  & Exports<'src/ui/MomentCardSlot.tsx', typeof import('../ui/MomentCardSlot.tsx')>
  & Exports<'src/ui/TopMomentCard.tsx', typeof import('../ui/TopMomentCard.tsx')>
  & Exports<'src/ui/TopMomentsControls.tsx', typeof import('../ui/TopMomentsControls.tsx')>
  & Exports<'src/ui/pinnedCardExit.ts', typeof import('../ui/pinnedCardExit.ts')>
  & Exports<'src/ui/mostReacted.ts', typeof import('../ui/mostReacted.ts')>
  & Exports<'src/ui/momentActivity.ts', typeof import('../ui/momentActivity.ts')>
  & Exports<'src/ui/momentBookmarks.tsx', typeof import('../ui/momentBookmarks.tsx')>
  & Exports<'src/ui/PulseThemedSelect.tsx', typeof import('../ui/PulseThemedSelect.tsx')>
  & Exports<'src/ui/chatActivityEmotes.ts', typeof import('../ui/chatActivityEmotes.ts')>
  & Exports<'src/ui/gameArt.ts', typeof import('../ui/gameArt.ts')>
  & Exports<'src/ui/pulsePortalContext.ts', typeof import('../ui/pulsePortalContext.ts')>
  & Exports<'src/ui/PulseEmoteImg.tsx', typeof import('../ui/PulseEmoteImg.tsx')>
  & Exports<'src/ui/PulseOverviewChart.tsx', typeof import('../ui/PulseOverviewChart.tsx')>
  & Exports<'src/ui/SevenTvEmotePanel.tsx', typeof import('../ui/SevenTvEmotePanel.tsx')>
  & Exports<'src/ui/ChartPositionRail.tsx', typeof import('../ui/ChartPositionRail.tsx')>
  & Exports<'src/ui/ChartViewportControls.tsx', typeof import('../ui/ChartViewportControls.tsx')>
  & Exports<'src/ui/motion/useChartExpansion.ts', typeof import('../ui/motion/useChartExpansion.ts')>

/** What content/recap.js registers. */
export interface RecapViews {
  StreamRecapSection: typeof StreamRecapSection
  PastVodsSection: typeof PastVodsSection
}

declare global {
  /** Set by the content script before it asks for the script; read once when the script runs. */
  var __pulseRecapHost: RecapHost | undefined
  /** Registered by content/recap.js in the extension's isolated world. */
  var __pulseRecap: RecapViews | undefined
}
