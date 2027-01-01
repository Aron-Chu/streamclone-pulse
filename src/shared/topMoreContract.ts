/**
 * Contract between the top of the live panel (content/top-slot.js) and
 * `content/top-more.js`, the lazily injected script that carries what shows for
 * a while on the top (★T1): the lines above it, While you were away (★N1) and
 * Next moment in replay (★N4), and the two that take over its tiles, Chat's
 * chanting (★N3) and Chat's voting. The top asks for the script the first
 * time one of them can show, so top-slot.js carries only their names and the
 * one loader.
 *
 * It renders inside the top's React tree and takes React and every module that
 * keeps state from the top slot's own host object (src/shared/topSlotContract.ts).
 */

import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { ComponentType, ReactNode } from 'react'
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
  /** The widget a chant is drawn in: only the emote ones show it. */
  at?: string
  /** The chart's spikes, as the top has them. */
  spikes?: readonly LiveHeatPoint[]
  /** The point's own emotes, from the same image resolver as the top strip. */
  faces?: (point: LiveHeatPoint) => readonly { name: string; src?: string; n: number }[]
  /** The top's Emote tube is set to Still. */
  still?: boolean
  /** The top's own emote picture (still under reduced motion). */
  Emote?: ComponentType<{ emote: { name: string; src?: string; n: number }; size: number; title?: string; play?: boolean }>
  /** The same Jump as a Top moments row. */
  onJump?: (point: LiveHeatPoint) => unknown
}

export type TopMoreView = (props: TopMoreProps) => ReactNode
export type TopMoreViews = { Chant: TopMoreView; Vote: TopMoreView; Away: TopMoreView; Next: TopMoreView }

declare global {
  /** Registered by content/top-more.js in the extension's isolated world. */
  var __pulseTopMore: TopMoreViews | undefined
}
