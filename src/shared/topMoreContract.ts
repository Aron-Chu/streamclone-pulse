/**
 * Contract between the top of the live panel (content/top-slot.js) and
 * `content/top-more.js`, the lazily injected script that carries the lines
 * above the top's widgets (★T1): While you were away (★N1), Chat's chanting
 * (★N3) and Next moment in replay (★N4). The top asks for the script the first
 * time one of them can show, so top-slot.js carries only their names and the
 * one loader.
 *
 * It renders inside the top's React tree and takes React and every module that
 * keeps state from the top slot's own host object (src/shared/topSlotContract.ts).
 */

import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { ReactNode } from 'react'
import type { PulsePayload } from './messages.ts'

/** Packages the script takes whole from the host: package → host key. */
export const TOP_MORE_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/** Modules the script takes from the host, by repo-relative path: each export → its host key. */
export const TOP_MORE_SHARED_MODULES = {
  'src/content/chatSpeed.ts': { subscribeChatSeconds: 'seconds' },
  'src/content/twitch.ts': { getPrimaryVideo: 'getPrimaryVideo' },
} as const

export interface TopMoreProps {
  payload?: PulsePayload
  /** The live channel being watched. */
  chat?: string
  /** The chart's spikes, as the top has them. */
  spikes?: readonly LiveHeatPoint[]
  /** Render the point's own emotes using the same image resolver and motion rules as the top strip. */
  faces?: (point: LiveHeatPoint) => ReactNode
  /** The same Jump as a Top moments row. */
  onJump?: (point: LiveHeatPoint) => unknown
}

export type TopMoreView = (props: TopMoreProps) => ReactNode
export type TopMoreViews = { Chant: TopMoreView; Away: TopMoreView; Next: TopMoreView }

declare global {
  /** Registered by content/top-more.js in the extension's isolated world. */
  var __pulseTopMore: TopMoreViews | undefined
}
