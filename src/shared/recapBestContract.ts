/**
 * What `content/recap-best.js` registers: Top moments at the top of a
 * finished stream's recap, its Watch button with the bar on the player, the
 * brief about what this viewer saw, and the stream's story (Aron's picks, 30
 * and 31 Dec). The worker injects it together with content/recap.js, just
 * before it (src/background/injectChunk.ts), and it takes React and the
 * modules that hold state from the same host (src/shared/recapContract.ts).
 * The recap renders whole without it.
 */

import type { ReactNode } from 'react'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { ExtensionRollup, PulsePayload } from './messages.ts'
import type { JumpResult } from '../ui/jumpMomentAction.ts'
import type { UsualMinute } from '../ui/mostReacted.ts'
import type { TopMomentCardProps } from '../ui/TopMomentCard.tsx'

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

export interface RecapMomentItem {
  /** The selection key the recap picks the moment by. */
  key: string
  point: LiveHeatPoint
}

/** The cover is the recap's one Top moments list, so it picks moments as well. */
export interface RecapCoverProps extends RecapBestProps {
  /** Ranked by the recap, strongest first. */
  items: RecapMomentItem[]
  selectedKey: string | null
  /** The card above the list, which shows a moment picked in it. */
  card: TopMomentCardProps
  /** An arrival's chip, right above the card when the arrival is a ranked moment. */
  arrivalNote?: ReactNode
  usual: UsualMinute | null
  onSelect: (key: string, point: LiveHeatPoint) => void
  onHighlight: (offsetSeconds: number | null) => void
}

export interface RecapBestViews {
  RecapCover: (props: RecapCoverProps) => ReactNode
  RecapStory: (props: RecapBestProps) => ReactNode
}

declare global {
  /** Registered by content/recap-best.js in the extension's isolated world. */
  var __pulseRecapBest: RecapBestViews | undefined
}
