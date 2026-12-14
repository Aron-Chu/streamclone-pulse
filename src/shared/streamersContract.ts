/**
 * Contract between the top of the live panel (content/top-slot.js) and
 * `content/streamers.js`, the lazily injected script that carries Across
 * Twitch (★T1): its Following tab (Your streamers, ★S2 with ★L1) with the card
 * it opens, This game and Busiest. The top asks for the script the first time
 * the widget is on top, so neither the content script nor top-slot.js carries it.
 *
 * It renders inside the top's React tree and takes React and the bridge from
 * the top slot's own host object (src/shared/topSlotContract.ts), which the
 * content script hands over before top-slot.js runs.
 */

import type { ReactNode } from 'react'
import type { PulsePayload } from './messages.ts'
import type { AcrossTab } from './topSlotContract.ts'

/** Packages the script takes whole from the host: package → host key. */
export const STREAMERS_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/** Modules the script takes from the host, by repo-relative path: each export → its host key. */
export const STREAMERS_SHARED_MODULES = {
  'src/content/bridge.ts': { sendBackgroundMessage: 'send' },
} as const

export interface StreamersProps {
  /** The live channel being watched: Following's card offers to add or remove it, and This game leaves it out. */
  chat?: string
  /** This game reads the stream's game from it. */
  payload?: PulsePayload
  backendUrl?: string
  /** The tab on show, kept with the top's own setting. */
  tab: AcrossTab
  onTab: (tab: AcrossTab) => void
  /** Edit mode is open: the widget only looks like the top, and the card stays shut. */
  editing: boolean
  /** Wraps the widget in the top's own box, so it keeps the top's hold-to-edit. */
  box: (face: ReactNode) => ReactNode
}

export type StreamersView = (props: StreamersProps) => ReactNode

declare global {
  /** Registered by content/streamers.js in the extension's isolated world. */
  var __pulseStreamers: StreamersView | undefined
}
