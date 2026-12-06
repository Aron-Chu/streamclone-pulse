/**
 * Contract between the Twitch content script and `content/top-slot.js`, the
 * lazily injected script that carries the top of the live panel: the emote
 * tube (★A Drift) and the widgets a viewer can pick in its place (★C1, in edit
 * mode), so they never count against the content script's size budget. The
 * content script keeps only the slot's reserved row (src/ui/topSlot/TopSlotHost.tsx).
 *
 * The slot renders inside the overlay's React tree, so it takes React and every
 * module that keeps state from the content script: the chat reader, the saved
 * moments context and the player lookup. Pure helpers are bundled into the
 * script itself.
 */

import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { ChatSpike } from '../content/chatSpeed.ts'
import type { PulsePayload } from './messages.ts'

/** What the top of the live panel can hold: one wide widget, or up to two small ones (★G1, in gallery order). */
export const TOP_WIDE = ['tube', 'top', 'sofar', 'line', 'spike', 'game', 'games', 'streamers'] as const
export const TOP_SMALL = ['viewers', 'vchange', 'peakv', 'pace', 'chatnow', 'emin', 'topnow', 'spikes', 'clock', 'saves'] as const
export type TopWidget = (typeof TOP_WIDE)[number] | (typeof TOP_SMALL)[number]
/** `pick`: one wide widget, or one or two small ones as left half then right; `still`: the emote tube draws a still row. */
export type PanelTop = { pick: TopWidget[]; still: boolean }

/** Packages the script takes whole from the host: package → host key. */
export const TOP_SLOT_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/** Modules the script takes from the host, by repo-relative path: each export → its host key. */
export const TOP_SLOT_SHARED_MODULES = {
  // Your streamers' own script (content/streamers.js) takes the bridge from this host; the top asks for it.
  'src/content/bridge.ts': { sendBackgroundMessage: 'send' },
  'src/content/chatSpeed.ts': { subscribeChatSeconds: 'seconds' },
  'src/content/twitch.ts': { getPrimaryVideo: 'getPrimaryVideo' },
  'src/shared/emoteUrl.ts': { extensionEmoteImageUrls: 'emoteUrls' },
  'src/ui/gameArt.ts': { resolveGameArtCandidates: 'gameArt' },
  'src/ui/hostedChunk.ts': { hostedChunkLoader: 'chunk' },
  'src/ui/liveMetricIcons.tsx': { LiveMetricIcon: 'LiveMetricIcon' },
  'src/ui/momentBookmarks.tsx': { BookmarkGlyph: 'BookmarkGlyph', useMomentBookmarks: 'useMomentBookmarks' },
  'src/ui/motion/useReducedMotion.ts': { useReducedMotion: 'useReducedMotion' },
  'src/ui/useChatSpeed.ts': { spikeLead: 'spikeLead' },
} as const

export interface TopSlotHost {
  react: typeof import('react')
  jsx: typeof import('react/jsx-runtime')
  seconds: typeof import('../content/chatSpeed.ts').subscribeChatSeconds
  getPrimaryVideo: typeof import('../content/twitch.ts').getPrimaryVideo
  emoteUrls: typeof import('./emoteUrl.ts').extensionEmoteImageUrls
  gameArt: typeof import('../ui/gameArt.ts').resolveGameArtCandidates
  LiveMetricIcon: typeof import('../ui/liveMetricIcons.tsx').LiveMetricIcon
  useReducedMotion: typeof import('../ui/motion/useReducedMotion.ts').useReducedMotion
  BookmarkGlyph: typeof import('../ui/momentBookmarks.tsx').BookmarkGlyph
  useMomentBookmarks: typeof import('../ui/momentBookmarks.tsx').useMomentBookmarks
  spikeLead: typeof import('../ui/useChatSpeed.ts').spikeLead
  send: typeof import('../content/bridge.ts').sendBackgroundMessage
  chunk: typeof import('../ui/hostedChunk.ts').hostedChunkLoader
}

export interface TopSlotProps {
  /** Live: the moving tube or the picked widgets. Replay: a still row of the minute under the playhead. */
  mode: 'live' | 'replay'
  payload: PulsePayload
  backendUrl: string
  /** The live channel whose chat this computer reads; unset on a replay. */
  chat?: string
  /** The chat spike in progress, as the header reads it. */
  spike?: ChatSpike
  /** Edit mode is open: the top can be changed, from its gallery of widgets. */
  editing: boolean
  /** Opens edit mode (a 450 ms hold on the top); unset where the panel cannot be arranged. */
  onEdit?: () => void
  /** The chart's spikes for the whole stream (resolveMostReactedHeat), ranked by reaction: Latest spike and Spikes so far. */
  spikes?: readonly LiveHeatPoint[]
  /** Plays one of `spikes`, the same Jump as a Top moments row. */
  onJump?: (point: LiveHeatPoint) => unknown
  /** Edit mode was opened by holding an island: the panel scrolls so the island stays under the pointer. */
  held?: boolean
  /** Right now's viewer figures, so Viewers and Viewer change never disagree with it. */
  viewers?: TopViewers
}

/**
 * Right now's viewer count and 5-minute change (pulse-core deriveLiveStats,
 * as LiveStatsBand shows them). Null is the "—" Right now shows.
 */
export interface TopViewers {
  /** The count, null while Right now shows "—" (none yet, or only a stale one). */
  count: number | null
  /** The 5-minute change, null while Right now shows "—" for it. */
  delta5m: number | null
  /** fresh, stale (Right now: "Last known"), or unknown (its age is unknown). */
  state: 'fresh' | 'stale' | 'unknown'
  /** The stale count Right now calls "Last known". */
  lastKnown?: number
  /** Seconds old when the count came from the live viewer snapshot; unset for a minute's count. */
  ageSeconds?: number | null
}

export type TopSlotView = (props: TopSlotProps) => import('react').ReactNode

declare global {
  /** Set by the content script before it asks for the script; read once when the script runs. */
  var __pulseTopSlotHost: TopSlotHost | undefined
  /** Registered by content/top-slot.js in the extension's isolated world. */
  var __pulseTopSlot: TopSlotView | undefined
}
