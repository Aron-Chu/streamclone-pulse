/**
 * The d3-v5 hub activity panel (U6). Its props and the chips under the card
 * come from FigmaGlobalActivityPanel.tsx.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { SpLayer } from "@streampulse/pulse-charts/spchart";
import {
  activityCoverageNote,
  bucketMinutes,
} from "../../../lib/hubActivitySummary";
import {
  formatHubActivityServedLabel,
  hubActivityHonestyDetail,
  hubActivityHonestyEmptyCopy,
  hubActivityContractIssues,
  hubActivityPointsWithinServedWindow,
  hubActivityStandInLine,
  isHubActivityHistoricalProjection,
  isHubActivityLivePoolFallback,
  isHubActivityStandIn,
  resolveHubActivityChartWindowMinutes,
} from "../../../lib/hubActivityHonesty";
import { hubActivityFallbackLine } from "../../../lib/hubActivityFallbackLine";
import {
  deriveHubChartActivityModel,
  selectHubChartActivityInputs,
} from "../../../lib/hubChartActivityModel";
import { HubActivityChart, hubActivityWindowLong, type HubActivityBars } from "../hub/HubActivityChartV5";
import type { HubFacePerson } from "../hub/HubStackLayers";
import { measuredFacts } from "../hub/v5/hubV5Model";
import { ActivityViewerSanityBanner } from "./ActivityViewerSanityBanner";
import {
  hubLiveChannelCount,
  SAMPLED_PEAK_LABEL,
  SAMPLED_VIEWERS_DEFINITION,
  WATCHING_NOW_LABEL,
  watchingNowDefinition,
} from "../../../lib/hubViewerScopes";
import { hubMetricLegend } from "../../../lib/hubMetricHelpers";
import { useCommandCenterLabels } from "../../providers/AnalyticsThemeProvider";
import {
  ActivityHonestyChip,
  ChatCoverageChip,
  type FigmaGlobalActivityPanelProps,
} from "./FigmaGlobalActivityPanel";
import "../hub/hub.css";
import "./hub-activity-fallback-line.css";

export type HubActivityPanelV5Props = FigmaGlobalActivityPanelProps & {
  /**
   * The d3-v5 page's "How this is measured" body (U4). When set, the
   * measurement notes render there instead of in the details under the card,
   * and the chart's (i) calls `onOpenMeasured`.
   */
  measuredTarget?: HTMLElement | null;
  onOpenMeasured?: () => void;
  /** No hub reply has landed yet: the heading names the range picked, not the empty payload's 30 min. */
  awaitingData?: boolean;
  /** A saved copy is on screen: the readout's rest time reads "Saved", not "Now" (S1, 10-28). */
  saved?: boolean;
  /** Under 95% of this chart's buckets are measured and the read has settled: say so in one grey line under it. */
  minutesMissingNote?: boolean;
  /** Time this displayed data was loaded or saved, distinct from data age. */
  lastAppliedAgo?: string;
  lastAppliedFromCache?: boolean;
  /** More plot layers for the chart (the live wire's, VITE_PUBLIC_HUB_WIRE). Keep the array stable. */
  extraLayers?: readonly SpLayer[];
  /** The streamers who can stand on the graph's bars. */
  people?: readonly HubFacePerson[];
  /** Told of the bar under the pointer on the graph, its start (epoch ms) or null. Keep it stable. */
  onBarHover?: (startMs: number | null) => void;
  /** Told of the place under the graph where a picked bar's panel opens. */
  onBarSlot?: (slot: HTMLElement | null) => void;
};

/** The mockup's measured notes (d3-v5 hub.js measuredBody); the bars line follows the chart zoom. */
function HubMeasuredNotes({ hub, bars }: { hub: FigmaGlobalActivityPanelProps["hub"]; bars: HubActivityBars | null }) {
  const facts = measuredFacts(hub);
  const step = bars && bars.bucketMinutes > 0 ? Math.max(1, Math.round(bars.levelMinutes / bars.bucketMinutes)) : 1;
  const bucket = bars?.bucketMinutes ?? hub.activity.bucketMinutes ?? bucketMinutes(resolveHubActivityChartWindowMinutes(hub.activity));
  return (
    <ul className="hv5-measured" data-testid="hub-v5-measured-notes">
      <li>The Hub covers a selection of <b>live Twitch channels</b>.</li>
      {hub.activity.kick ? (
        <li>
          Kick is counted apart, on <b>{hub.activity.kick.channels}</b> of its channels, and its bars stack under Twitch&apos;s on the same scale.
          {hub.activity.kick.complete ? null : " Some Kick messages may be missing."} Striped time was not counted.
        </li>
      ) : null}
      <li>
        Chat and emotes are counted in each channel&apos;s chat. 7TV counts are complete; Twitch, BTTV and FFZ counts are minimums in{" "}
        <b>{facts.lowerBoundBuckets} of {facts.buckets}</b> intervals.
      </li>
      <li>Emote lists add up each interval&apos;s ten most used emotes, so real totals are higher.</li>
      {facts.roster != null ? (
        <li>The viewer line is a sample: each interval adds up viewers on a fixed list of <b>{facts.roster}</b> channels, counting only those live.</li>
      ) : null}
      <li data-hub-measured-bars="">
        Each interval is <b>{bucket} minutes</b>.{" "}
        {step === 1 ? "At this zoom each bar is one interval." : <>At this zoom each bar averages <b>{step}</b> of them ({step * bucket} min).</>}{" "}
        Gaps weren&apos;t measured; they&apos;re never zero.
      </li>
      <li>&quot;× usual&quot; compares a channel&apos;s latest minutes with its own earlier minutes in the same stream, so channels of any size compare fairly.</li>
      <li><a href="/status">Service status →</a></li>
    </ul>
  );
}

/**
 * The hub's activity block (U6): the d3 activity card (header, readout, chart,
 * navigator, provider lanes) and, under it, the measurement details the (i)
 * link opens. The bucket card (U7) reads the shared hub bucket selection; the
 * page props for the old inspector stay accepted until the page moves (U4).
 */
export function HubActivityPanelV5({
  hub,
  activitySummary,
  updatedAgo,
  lastAppliedAgo,
  lastAppliedFromCache = false,
  topEmotes = [],
  loading,
  unavailable = false,
  rangeControl,
  livePulseSource = "empty",
  chartBucketSelectEnabled = false,
  selectedBucketT = null,
  onBucketSelect,
  activityRefreshing = false,
  accentBucketT = null,
  annotationLane,
  measuredTarget,
  onOpenMeasured,
  awaitingData = false,
  saved = false,
  minutesMissingNote = false,
  extraLayers,
  people,
  onBarHover,
  onBarSlot,
}: HubActivityPanelV5Props) {
  const labels = useCommandCenterLabels();
  const [bars, setBars] = useState<HubActivityBars | null>(null);
  /**
   * The chart's card. The wheel zooms over the graph only (Aron 2026-10-15), but a
   * wheel listener on the whole card, one that takes nothing, makes Chrome wait for
   * the page before it scrolls there. Without it a notch over the lanes under the
   * navigator scrolled the page first, then zoomed the graph it had moved under the pointer.
   */
  const hubChartCardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = hubChartCardRef.current;
    if (!card) return;
    const waitForPage = () => {};
    card.addEventListener("wheel", waitForPage, { passive: false });
    return () => card.removeEventListener("wheel", waitForPage);
  }, []);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const livePoolFallback = isHubActivityLivePoolFallback(hub.activity);
  // The portal's own 30m stand-in: loading or did not load, never the backend's reason (fix, 10-30).
  const standIn = isHubActivityStandIn(hub.activity);
  const standInLine = hubActivityStandInLine(hub.activity, activityRefreshing);
  const fallbackLine = hubActivityFallbackLine(hub.activity);
  const activityLine = unavailable ? null : standInLine ?? fallbackLine;
  const historicalProjection = isHubActivityHistoricalProjection(hub.activity);
  const servedLabel = formatHubActivityServedLabel(hub.activity);
  const honestyDetail = hubActivityHonestyDetail(hub.activity);
  const honestyEmpty = hubActivityHonestyEmptyCopy(hub.activity);
  const activityContractIssues = hubActivityContractIssues(hub.activity);
  const activityContractIssue = activityContractIssues[0] ?? null;
  const requestedMinutes = Math.max(1, hub.activity.windowMinutes || 30);
  const servedMinutes = resolveHubActivityChartWindowMinutes(hub.activity);
  const requestedWindowLabel = hubActivityWindowLong(requestedMinutes);
  const availableWindowLabel = hubActivityWindowLong(servedMinutes);
  // How old the numbers are, or when a saved copy was saved. With neither known the line is left out.
  const ageLine = updatedAgo
    ? `Updated ${/^\d+s ago$/.test(updatedAgo) ? "just now" : updatedAgo}`
    : lastAppliedAgo && lastAppliedFromCache && !activityRefreshing
      ? `Saved ${lastAppliedAgo}`
      : null;


  // Chart inputs ignore trust-line / refresh metadata — only activity fields + live pool sum.
  const chartInputs = selectHubChartActivityInputs(hub);
  const chartModel = useMemo(
    () => deriveHubChartActivityModel(chartInputs),
    [chartInputs.points, chartInputs.windowMinutes, chartInputs.livePoolViewerSum],
  );
  const { peakViewers } = chartModel;
  // A legacy fallback can contain stale rows from the requested long range.
  // The chart model has already bounded those rows to the served slice; keep
  // the raw contract issue visible in diagnostics without withholding a
  // truthful recent chart when the rendered inputs are now bounded.
  const fallbackPayloadRepaired = Boolean(
    activityContractIssue &&
      livePoolFallback &&
      chartModel.chartState !== "unmeasured" &&
      hubActivityPointsWithinServedWindow(
        chartInputs.points,
        chartInputs.windowMinutes,
      ),
  );
  const blockingActivityContractIssue = fallbackPayloadRepaired
    ? null
    : activityContractIssue;
  const chartState = loading
    ? "loading"
    : unavailable || blockingActivityContractIssue
      ? "unavailable"
    : chartModel.chartState === "ready"
      ? livePoolFallback
        ? "degraded"
        : "ready"
      : chartModel.chartState;

  // "How this is measured" (the (i) link): open the details under the card and bring them into view.
  const openMeasured = useCallback(() => {
    const details = detailsRef.current;
    if (!details) return;
    details.open = true;
    const reduced = typeof window !== "undefined" && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    details.scrollIntoView?.({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
    details.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
  }, []);

  const chartNote = chartBucketSelectEnabled
    ? "Click any activity bucket to filter Pulse Moments in this panel (older buckets load corpus peaks). In-progress bucket omitted from chart."
    : livePulseSource === "featured_fallback" ||
        livePulseSource === "legacy_fallback"
      ? "Chart clicks don't filter fallback moments — open a channel session for chart-to-moment. In-progress bucket omitted from chart."
      : "Hover for bucket totals. Tracked chat only (not all of Twitch). In-progress bucket omitted from chart.";
  const measurementSummary = unavailable
    ? "Activity data is unavailable right now."
    : livePoolFallback
      ? `Showing ${servedLabel} of activity. Viewer totals can include channels without chat or emote counts.`
      : historicalProjection
        ? `Showing the measured ${servedLabel} historical projection for tracked channels; sparse buckets remain visible as gaps.`
        : `Showing the served ${servedLabel} tracked-network measurement. Historical projection provenance is not confirmed.`;

  const statuses: ReactNode = (
    <>
      <ActivityViewerSanityBanner
        hub={hub}
        chartPeakViewers={peakViewers}
        chartWindowMinutes={chartInputs.windowMinutes}
      />
      <div className="figma-global-activity__measurement-statuses">
        <ActivityHonestyChip hub={hub} />
        <ChatCoverageChip hub={hub} />
      </div>
      <p className="figma-global-activity__served-window" data-testid="hub-activity-served-window" role="status">
        {unavailable ? 'Activity can’t be loaded right now.'
          : blockingActivityContractIssue ? 'This chart is hidden because its times don’t match the range you picked.'
          : servedMinutes < requestedMinutes ? `Only the last ${availableWindowLabel} of the ${requestedWindowLabel} you picked can be shown.`
          : `Showing the last ${hubActivityWindowLong(servedMinutes)}.`}
      </p>
      {honestyDetail ? <p>{honestyDetail}</p> : null}
    </>
  );

  return (
    <section
      className="figma-global-activity"
      aria-label={labels.liveActivity}
      data-hub-activity-state={chartState}
      data-hub-requested-window-minutes={hub.activity.windowMinutes}
      data-hub-served-window-minutes={chartInputs.windowMinutes}
      data-hub-activity-source={hub.activity.source ?? "unspecified"}
      data-hub-activity-repaired={fallbackPayloadRepaired ? "true" : undefined}
    >
      <div
        ref={hubChartCardRef}
        className="figma-global-activity__hub-chart hub-act"
        data-bench-chart-card=""
        data-refreshing={activityRefreshing ? "true" : undefined}
      >
        <HubActivityChart
          points={chartInputs.points}
          // Unavailable or not landed yet, there is no served window: the heading names the range picked (INT-02), not the empty payload's 30 min.
          windowMinutes={unavailable || awaitingData ? Math.max(1, hub.activity.windowMinutes || 30) : chartInputs.windowMinutes}
          channelCount={hub.activity.channelCount}
          poolSize={hub.poolSize}
          livePoolViewerSum={chartInputs.livePoolViewerSum}
          expectedBuckets={activitySummary.expectedBuckets}
          missingBuckets={activitySummary.missingBuckets}
          coveragePct={activitySummary.coveragePct}
          dataIssue={blockingActivityContractIssue}
          loading={loading}
          rangeControl={rangeControl}
          // one plain line under the header for a stand-in or the backend's fallback (fix + candidate, 10-30)
          annotationLane={activityLine ? <><p className="hub-act-fallback-line" data-hub-activity-line={standIn ? "stand-in" : "fallback"}>{activityLine}</p>{annotationLane}</> : annotationLane}
          emptyTitle={unavailable ? 'Measured activity unavailable' : honestyEmpty?.title}
          emptyDescription={unavailable ? 'The Hub could not load activity for this time range.' : honestyEmpty?.description}
          selectedBucketT={selectedBucketT}
          accentBucketT={selectedBucketT == null ? accentBucketT : null}
          providerTotalsComplete={hub.activity.providerTotalsComplete === true}
          onBucketSelect={chartBucketSelectEnabled ? onBucketSelect : undefined}
          bucketMinutes={hub.activity.bucketMinutes}
          providerCoverage={hub.activity.providerCoverage}
          kickActivity={hub.activity.kick}
          onOpenMeasured={unavailable ? undefined : measuredTarget !== undefined ? onOpenMeasured : openMeasured}
          onBarsChange={setBars}
          saved={saved}
          extraLayers={extraLayers}
          people={people}
          onBucketHover={onBarHover}
          onBarSlot={onBarSlot}
          usualPoints={hub.activity.usual}
        />
      </div>
      {minutesMissingNote && !awaitingData && !unavailable ? (
        <p className="figma-global-activity__served-window" data-testid="hub-minutes-missing-note">{activityCoverageNote(activitySummary)}</p>
      ) : null}
      {!awaitingData && !unavailable && ageLine ? (
        <p className="figma-global-activity__served-window" data-testid="hub-data-age">
          {ageLine}
        </p>
      ) : null}
      {measuredTarget !== undefined ? (
        measuredTarget ? createPortal(
          <>
            {!unavailable ? <HubMeasuredNotes hub={hub} bars={bars} /> : null}
            {statuses}
          </>,
          measuredTarget,
        ) : null
      ) : (
      <details ref={detailsRef} className="figma-global-activity__measurement-details">
        <summary>Measurement and coverage details</summary>
        <p className="figma-global-activity__lede muted">{measurementSummary}</p>
        {!unavailable ? <p>{hubMetricLegend(hub)}</p> : null}
        {!unavailable ? (
          <dl className="figma-global-activity__viewer-definitions" data-testid="hub-viewer-definitions">
            <div>
              <dt>{SAMPLED_PEAK_LABEL} (this chart)</dt>
              <dd>{SAMPLED_VIEWERS_DEFINITION}</dd>
            </div>
            <div>
              <dt>{WATCHING_NOW_LABEL} (page header)</dt>
              <dd>{watchingNowDefinition(hubLiveChannelCount(hub))}</dd>
            </div>
          </dl>
        ) : null}
        {statuses}
        {!unavailable ? <p>{chartNote}</p> : null}
      </details>
      )}
    </section>
  );
}
