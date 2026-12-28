/**
 * Contract between the Twitch content script and `content/islands.js`, the
 * lazily injected script that carries Following (in a build that can connect
 * Twitch) and the Add sheet's extras (★I2-I6): Versus usual, Chat range, Will
 * it last?, Rising emotes and Stream calendar. The extras start off the panel, and the content script asks for the script only once
 * one is on it or the Add sheet opens (src/ui/PanelIslands.tsx), so they never
 * count against its size budget.
 *
 * The islands render inside the overlay's own React tree, so they take React,
 * the bridge, the section card, the emote image and Right now's live stats
 * (pulse-core, so Versus usual reads the figures Right now shows, without a
 * second copy) from the content script in one object, handed over before the content script asks the worker for the
 * script. vite.islands.config.ts turns the script's imports of them into reads
 * of that object, so the build fails if an island imports anything else from
 * them. Their arithmetic is pure and bundled into the script
 * (src/ui/islands/islandsModel.ts).
 */

import type { ReactNode } from 'react'
import type { LiveViewerMetadata } from '@streampulse/pulse-core'
import type { PulsePayload } from './messages.ts'
import type { PanelArrangeHost } from './panelArrangeContract.ts'
import type { PanelIsland } from './storage.ts'

/** Packages the script takes whole from the host: package → host key. */
export const ISLANDS_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/** Modules the script takes from the host, by repo-relative path: each export it may import → the host key that carries it. */
export const ISLANDS_SHARED_MODULES = {
  'src/shared/pastVods.ts': { buildTwitchVodUrl: 'buildTwitchVodUrl' },
  'src/content/bridge.ts': { sendBackgroundMessage: 'send' },
  'src/ui/viewerAvailability.ts': { topViewers: 'topViewers' },
  'src/ui/motion/useReducedMotion.ts': { prefersReducedMotion: 'prefersReducedMotion' },
  'src/ui/PulseSectionCard.tsx': { PulseSectionCard: 'PulseSectionCard' },
  'src/ui/PulseEmoteImg.tsx': { PulseEmoteImg: 'PulseEmoteImg' },
  'packages/pulse-core/src/index.ts': { formatMomentOffset: 'formatMomentOffset', deriveLiveStats: 'deriveLiveStats', toLiveStatsInputFromExtension: 'toLiveStatsInput' },
} as const

export interface IslandsHost {
  react: typeof import('react')
  jsx: typeof import('react/jsx-runtime')
  buildTwitchVodUrl: typeof import('./pastVods.ts').buildTwitchVodUrl
  send: typeof import('../content/bridge.ts').sendBackgroundMessage
  PulseSectionCard: typeof import('../ui/PulseSectionCard.tsx').PulseSectionCard
  PulseEmoteImg: typeof import('../ui/PulseEmoteImg.tsx').PulseEmoteImg
  topViewers: typeof import('../ui/viewerAvailability.ts').topViewers
  prefersReducedMotion: typeof import('../ui/motion/useReducedMotion.ts').prefersReducedMotion
  formatMomentOffset: typeof import('@streampulse/pulse-core').formatMomentOffset
  deriveLiveStats: typeof import('@streampulse/pulse-core').deriveLiveStats
  toLiveStatsInput: typeof import('@streampulse/pulse-core').toLiveStatsInputFromExtension
}

/**
 * The Add sheet's live tiles (27 Dec): the picture box of each extra that is off the panel, which
 * content/panel-arrange.js owns and this script fills with the stream's own figures while the sheet is open.
 */
export interface IslandTiles {
  boxes: readonly (readonly [PanelIsland, HTMLElement])[]
  /** React DOM's portal, which this script doesn't take from the host. */
  portal: PanelArrangeHost['dom']['createPortal']
}

export interface IslandsProps {
  /** The extras on the panel; each draws as its own island, placed by the layout's CSS order. */
  shown: readonly PanelIsland[]
  /** The live stream, as Right now has it. */
  payload: PulsePayload
  /** Twitch's own viewer count, as Right now has it. */
  liveMetadata?: LiveViewerMetadata | null
  backendUrl: string
  /** Available only outside Arrange with a linked recording. Uses the chart's replay path. */
  onJump?: (offsetSeconds: number) => unknown
  /** Set while the Add sheet is open. */
  tiles?: IslandTiles | null
  /** Following's "Not now": off the panel, back from the Add sheet. */
  onHide?: () => void
}

export type IslandsView = (props: IslandsProps) => ReactNode

declare global {
  /** Set by the content script before it asks for the script; read once when the script runs. */
  var __pulseIslandsHost: IslandsHost | undefined
  /** Registered by content/islands.js in the extension's isolated world. */
  var __pulseIslands: IslandsView | undefined
}
