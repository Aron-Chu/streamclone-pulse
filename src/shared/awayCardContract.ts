/**
 * Contract between the Twitch content script and `content/away-card.js`, the
 * lazily injected script that draws the Chat tab's While you were away card
 * (away card board ★E1 + ★R1, 11 Dec): the moments missed, which open into a
 * list, each one played with the panel's own Jump. The content script keeps
 * what finds the moments (src/ui/awayNote.ts) and one loader
 * (src/ui/AwayCardSlot.tsx), so the card never counts against its size budget.
 *
 * The card renders in the overlay's own React tree, so it takes React from the
 * content script, and the emote picture too: PulseEmoteImg keeps the proxied
 * image cache, which a copy would not share. The moment kind's colour comes
 * from the host as well, so the card does not carry the whole theme.
 */

import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { ReactNode } from 'react'
import type { AwayNote } from '../ui/awayNote.ts'
import type { JumpResult } from '../ui/jumpMomentAction.ts'

/** Packages the script takes whole from the host: package → host key. */
export const AWAY_CARD_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/** Modules the script takes from the host, by repo-relative path: each export → its host key. */
export const AWAY_CARD_SHARED_MODULES = {
  'src/ui/PulseEmoteImg.tsx': { PulseEmoteImg: 'emoteImg' },
  'src/ui/momentReasonStyles.ts': { momentReasonLabelStyle: 'reasonStyle' },
} as const

export interface AwayCardHost {
  react: typeof import('react')
  jsx: typeof import('react/jsx-runtime')
  emoteImg: typeof import('../ui/PulseEmoteImg.tsx').PulseEmoteImg
  reasonStyle: typeof import('../ui/momentReasonStyles.ts').momentReasonLabelStyle
}

export interface AwayCardProps {
  note: AwayNote
  /** Where the live stream is now, from each poll: "6m ago" moves with it. */
  nowOffset?: number
  backendUrl: string
  /** What Jump does here, as the panel says it: 'Jump in VOD' or 'Jump in player'. */
  jumpLabel?: string
  /** The panel's Jump, answering with what happened. */
  onJump?: (point: LiveHeatPoint) => JumpResult
  /** Opens Analytics at a moment: the note's button after a Jump that failed. */
  onAnalytics?: (point: LiveHeatPoint) => void
  /** Opens the Pulse tab, where every moment is listed. */
  onOpen: () => void
  onDismiss: () => void
  /** The card's height with its margins, whenever it changes: the mount sizes the host to it. */
  onHeight?: (height: number) => void
}

export type AwayCardView = (props: AwayCardProps) => ReactNode

declare global {
  /** Set by the content script before it asks for the script; read once when the script runs. */
  var __pulseAwayCardHost: AwayCardHost | undefined
  /** Registered by content/away-card.js in the extension's isolated world. */
  var __pulseAwayCard: AwayCardView | undefined
}
