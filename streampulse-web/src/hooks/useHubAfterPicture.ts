import { startTransition, useCallback, useEffect, useState } from 'react'
import type { PublicHubState } from './usePublicHubData'

/** On a phone everything under the live tiles is below the first screen. */
const PHONE = '(max-width: 719px)'
/** A picture that is slower than this doesn't keep the rest of the page waiting. */
export const HUB_PICTURE_WAIT_MS = 2000
const READER_EVENTS = ['scroll', 'pointerdown', 'keydown'] as const

const answered = (hub: PublicHubState) => hub.data != null && hub.loadSource !== 'cache'

/** The page's state just before an answer: the same skeletons a slow read shows. */
const unread = (hub: PublicHubState): PublicHubState => ({
  ...hub, data: null, loading: true, refreshing: false, activityRefreshing: false, loadSource: null, hubEndpointOk: false, liveEmpty: false,
  lastUpdated: null, displayedSnapshotAt: null, dataAsOf: null, lastSuccessfulPollAt: null, pollSequence: 0, cachedAt: null,
  hubReadPending: true, hubReadRunning: true,
})

/**
 * What the page under the live tiles shows (12-30). Drawing it takes a weak phone two seconds, and nothing else moves
 * meanwhile, so the first answer goes to the tiles alone. The rest follows right after on a wide screen; on a phone it
 * follows the first live picture, HUB_PICTURE_WAIT_MS, or the reader's first scroll or tap, whichever is first.
 * `atOnce`: the reader is already on their way to something further down. Later answers go straight through.
 */
export function useHubAfterPicture(newest: PublicHubState, atOnce: boolean): { hub: PublicHubState; onPicture: () => void } {
  const [before, setBefore] = useState<PublicHubState | null>(() => (answered(newest) ? unread(newest) : newest))
  const holding = before != null && answered(newest)
  const onPicture = useCallback(() => startTransition(() => setBefore(null)), [])
  useEffect(() => {
    if (!holding) return undefined
    if (atOnce || window.scrollY > 0 || !window.matchMedia?.(PHONE).matches) {
      onPicture()
      return undefined
    }
    const timer = window.setTimeout(onPicture, HUB_PICTURE_WAIT_MS)
    for (const type of READER_EVENTS) window.addEventListener(type, onPicture, { passive: true })
    return () => {
      window.clearTimeout(timer)
      for (const type of READER_EVENTS) window.removeEventListener(type, onPicture)
    }
  }, [holding, atOnce, onPicture])
  return { hub: holding ? before : newest, onPicture }
}
