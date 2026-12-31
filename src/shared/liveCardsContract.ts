/**
 * Contract between the Twitch content script and `content/live-cards.js`, the
 * lazily injected script that carries what sits above the live graph (Catch up
 * and the card that reacts to a spike) and the Mini dock, so none of them count
 * against the content script's size budget.
 *
 * It renders in the overlay's React tree, so it takes React and every module
 * that keeps state from the content script: the chat reader, the player lookup,
 * the bridge and the emote picture. Pure helpers are bundled into the script.
 */

import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { ReactNode } from 'react'
import type { JumpResult } from '../ui/jumpMomentAction.ts'
import type { MiniDockProps } from '../ui/MiniDock.tsx'
import type { PulsePayload } from './messages.ts'

/** Packages the script takes whole from the host: package → host key. */
export const LIVE_CARDS_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/** Modules the script takes from the host, by repo-relative path: each export → its host key. */
export const LIVE_CARDS_SHARED_MODULES = {
  'src/ui/uiText.ts': { t: 't', uiLanguage: 'uiLanguage' },
  'src/content/bridge.ts': { sendBackgroundMessage: 'send' },
  'src/content/chatSpeed.ts': { subscribeChatSeconds: 'seconds' },
  'src/content/twitch.ts': { getPrimaryVideo: 'getPrimaryVideo' },
  'src/ui/PulseEmoteImg.tsx': { PulseEmoteImg: 'emoteImg' },
  'src/ui/momentReasonStyles.ts': { momentReasonLabelStyle: 'reasonStyle' },
} as const

export interface LiveCardsHost {
  react: typeof import('react')
  jsx: typeof import('react/jsx-runtime')
  t: typeof import('../ui/uiText.ts').t
  uiLanguage: typeof import('../ui/uiText.ts').uiLanguage
  send: typeof import('../content/bridge.ts').sendBackgroundMessage
  seconds: typeof import('../content/chatSpeed.ts').subscribeChatSeconds
  getPrimaryVideo: typeof import('../content/twitch.ts').getPrimaryVideo
  emoteImg: typeof import('../ui/PulseEmoteImg.tsx').PulseEmoteImg
  reasonStyle: typeof import('../ui/momentReasonStyles.ts').momentReasonLabelStyle
}

export interface LiveCardsProps {
  login: string
  payload: PulsePayload
  backendUrl: string
  /** The replay Twitch is recording of this stream; none while it is unknown or replays are off. */
  vodId: string | null | undefined
  /** This page plays that replay, where Catch up runs. */
  onReplay: boolean
  /** The stream's moments so far, strongest first. */
  points: readonly LiveHeatPoint[]
  /** The panel's own Jump: on the replay it seeks this player. */
  onJump: (point: LiveHeatPoint) => JumpResult
}

export interface LiveCardsViews {
  LiveCards: (props: LiveCardsProps) => ReactNode
  /** Catch up's bar on Twitch's player; draws nothing in the panel. */
  PlayerCatchUp: (props: LiveCardsProps) => ReactNode
  MiniDock: (props: MiniDockProps) => ReactNode
}

declare global {
  /** Set by the content script before it asks for the script; read once when the script runs. */
  var __pulseLiveCardsHost: LiveCardsHost | undefined
  /** Registered by content/live-cards.js in the extension's isolated world. */
  var __pulseLiveCards: LiveCardsViews | undefined
}
