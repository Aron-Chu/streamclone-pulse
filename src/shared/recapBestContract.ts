/**
 * What `content/recap-best.js` registers: the best-five list at the top of
 * a finished stream's recap, its Watch button with the bar on the player, the
 * brief about what this viewer saw, and the stream's story (Aron's picks, 30
 * Dec). The worker injects it together with content/recap.js, just
 * before it (src/background/injectChunk.ts), and it takes React and the
 * modules that hold state from the same host (src/shared/recapContract.ts).
 * The recap renders whole without it.
 */

import type { ReactNode } from 'react'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { ExtensionRollup, PulsePayload } from './messages.ts'
import type { JumpResult } from '../ui/jumpMomentAction.ts'

export interface RecapBestProps {
  payload: PulsePayload
  backendUrl: string
  /** Top moments, strongest first. */
  points: LiveHeatPoint[]
  rollups: ExtensionRollup[]
  /** A VOD page, where Jump seeks this player. */
  vodPage?: boolean
  /** This tab plays the payload's own VOD. */
  followVod?: boolean
  onJump: (point: LiveHeatPoint) => JumpResult
}

type Slot = (props: RecapBestProps) => ReactNode

export interface RecapBestViews {
  RecapCover: Slot
  RecapStory: Slot
}

declare global {
  /** Registered by content/recap-best.js in the extension's isolated world. */
  var __pulseRecapBest: RecapBestViews | undefined
}
