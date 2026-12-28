/**
 * Contract between the Twitch content script and `content/one-line.js`, the
 * lazily injected script that draws the panel's single graph (after Cash App;
 * Aron's pick, 24 Dec): one number, one thick line over its minute bars, and
 * Chat, Emotes and Viewers as three tabs. The three-line chart stays in the
 * content script and is what shows until this one is in, so the graph never
 * counts against its size budget (src/ui/OneLineSlot.tsx).
 *
 * It renders in the overlay's own React tree, so it takes React from the
 * content script, and the emote picture too: PulseEmoteImg keeps the proxied
 * image cache, which a copy would not share. The palettes sit in the module
 * that holds the chart's saved look, so they come from the host as well.
 */

import type { ReactNode } from 'react'
import type { ChartTimelineWindow } from '../ui/chatActivityEmotes.ts'
import type { ExtensionPeak, ExtensionRollup } from './messages.ts'
import type { ChartLook } from './storage.ts'

/** Packages the script takes whole from the host: package → host key. */
export const ONE_LINE_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/** Modules the script takes from the host, by repo-relative path: each export → its host key. */
export const ONE_LINE_SHARED_MODULES = {
  'src/ui/PulseEmoteImg.tsx': { PulseEmoteImg: 'emoteImg' },
  'src/ui/chartLook.ts': { CHART_PALETTES: 'palettes' },
} as const

export interface OneLineHost {
  react: typeof import('react')
  jsx: typeof import('react/jsx-runtime')
  emoteImg: typeof import('../ui/PulseEmoteImg.tsx').PulseEmoteImg
  palettes: typeof import('../ui/chartLook.ts').CHART_PALETTES
}

/** What the overlay hands over as it has it; the script works out the rest. */
export interface OneLineProps {
  rollups: ExtensionRollup[]
  /** The part of the stream on show; null is all of it. */
  view: { startSeconds: number; endSeconds: number } | null
  /** The three-line chart was left zoomed in. */
  zoomed: boolean
  stats: { chatPerMin1m: number | null; totalEmotePerMin: number | null; viewerState?: string | null }
  /** The latest minutes, one row each, for what is usual right now. */
  recent: ExtensionRollup[]
  peaks: ExtensionPeak[]
  /** The live viewer count; null when it is unknown. */
  viewers: number | null
  /** What stands under the viewer number while nothing is pointed at. */
  viewerMeta: ReactNode
  showViewers: boolean
  look: ChartLook
  onLook: (next: ChartLook) => unknown
  range: ChartTimelineWindow
  onRange: (next: ChartTimelineWindow) => void
  durationSeconds: number
  /** The picked point's place in `rollups`. */
  pin: number | null
  onSelect?: (index: number) => void
  onClear?: () => void
  backendUrl: string
  empty?: string
}

export type OneLineView = (props: OneLineProps) => ReactNode

declare global {
  /** Set by the content script before it asks for the script; read once when the script runs. */
  var __pulseOneLineHost: OneLineHost | undefined
  /** Registered by content/one-line.js in the extension's isolated world. */
  var __pulseOneLine: OneLineView | undefined
}
