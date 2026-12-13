import type { ReactNode } from "react";
import type { ActivitySummary } from "../../../lib/hubActivitySummary";
import {
  hubActivityHonestyChipLabel,
  hubActivityHonestyDetail,
} from "../../../lib/hubActivityHonesty";
import type { FigmaMomentRow } from "../../../lib/figmaSessionAnalytics";
import type { HubEmote, HubLiveChannel, PublicHub } from "../../../lib/publicHub";
import type { HubActivityRangeControl } from "../hub/HubActivityChartV5";
import { SystemStatusBadge } from "./primitives/SystemStatusBadge";
// Keep this before hub.css: its readability floor overrides hub.css rules of the
// same weight (it used to arrive first through the HubActivityChart import).
import "../hub/hub-public-audit.css";
import "../hub/hub.css";

/** A channel the panel can suggest (moved here from the removed HubSearch). */
export interface HubSuggestion {
  login: string;
  displayName?: string;
  category?: string;
  viewers?: number;
  profileImageUrl?: string;
  live?: boolean;
}

/**
 * The hub activity panel's status chips and props, shared with the d3-v5
 * activity panel (HubActivityPanelV5).
 */

export function CollectorHealthChip({ hub }: { hub: PublicHub }) {
  const roster = hub.corpusPipeline.roster;
  const active = roster.collectorTracking || hub.corpusPipeline.collectorActive;
  const expected =
    roster.expectedCollectorRows || hub.corpusPipeline.collectorMax;
  const deficit = roster.liveCollectorDeficitRows;
  const admissionStalled =
    roster.admissionDisabled > 0 || roster.metadataStale > 0;
  const hasIssue =
    admissionStalled || deficit > 0 || (expected > 0 && active < expected);
  if (!hasIssue) return null;

  return (
    <SystemStatusBadge
      state="degraded"
      label="Live chat coverage is limited"
      className="figma-global-activity__status-chip"
      title="Some channels may show viewers while chat and emote counts are missing."
    />
  );
}

export function ActivityHonestyChip({ hub }: { hub: PublicHub }) {
  const label = hubActivityHonestyChipLabel(hub.activity);
  if (!label) return null;
  const detail = hubActivityHonestyDetail(hub.activity);
  return (
    <SystemStatusBadge
      state="degraded"
      label={label}
      className="figma-global-activity__status-chip"
      title={detail ?? undefined}
    />
  );
}

export interface FigmaGlobalActivityPanelProps {
  hub: PublicHub;
  activitySummary: ActivitySummary;
  suggestions: HubSuggestion[];
  topEmotes?: HubEmote[];
  loading?: boolean;
  unavailable?: boolean;
  rangeControl?: HubActivityRangeControl;
  livePulseSource?:
    | "network"
    | "featured_fallback"
    | "legacy_fallback"
    | "empty";
  chartBucketSelectEnabled?: boolean;
  selectedBucketT?: number | null;
  onBucketSelect?: (bucketT: number | null) => void;
  /** Fired when the chart hover bucket changes (preview inspector). */
  onBucketHover?: (bucketT: number | null) => void;
  showSearch?: boolean;
  updatedAgo?: string;
  activityRefreshing?: boolean;
  /** Changes when the activity time window changes (24h/7d/…) — triggers crossfade. */
  activityWindowKey?: string;
  /** Emotes aggregated from bucket-filtered Pulse Moments (inspector fallback). */
  bucketMomentEmotes?: HubEmote[];
  /** Pulse Moments rows in the active chart bucket (selected or hover preview). */
  bucketMoments?: FigmaMomentRow[];
  /** Historical bucket fetch in flight (selected bucket only). */
  bucketMomentsLoading?: boolean;
  /** Compact link to selected Pulse Moments row (detail stays in table inspector). */
  linkedMoment?: {
    login: string;
    displayName?: string;
    label: string;
  } | null;
  onClearLinkedMoment?: () => void;
  liveChannels?: HubLiveChannel[];
  /** Visual-only bucket highlight when a moment is selected without a locked bucket. */
  accentBucketT?: number | null;
  selectedMomentKey?: string | null;
  onSelectMoment?: (moment: FigmaMomentRow) => void;
  /** A lane mounted directly above the chart it describes (the Hub's activity line). */
  annotationLane?: ReactNode;
}
