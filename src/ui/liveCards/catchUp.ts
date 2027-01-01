import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { bestPoints } from '../recapBest/bestMoments.ts'
import type { ExtensionRollup, PulsePayload } from '../../shared/messages.ts'
import { keptVodOriginDelta } from '../../shared/vodOriginAlignment.ts'

/** When each stream was joined, kept on this computer, so a reload never counts as joining again. */
export interface Joined {
  stream: string
  /** Seconds into the stream when it was first opened here. */
  at: number
  /** The bar on the player has been shown. */
  told?: boolean
  /** The card's rows have folded away once. */
  folded?: boolean
  /** Closed, or played to the end. */
  closed?: boolean
}

const KEY = 'sp.joined.v1' // gitleaks:allow (storage key name)
/** A few streams, so going back and forth between channels keeps each one's place. */
const KEPT = 8
/** Joining this soon is not joining late. */
export const LATE_SECONDS = 15 * 60
/** Two minutes worth seeing, or there is nothing to catch up on. */
const FEWEST = 2

const local = (): chrome.storage.LocalStorageArea | undefined => globalThis.chrome?.extension?.inIncognitoContext ? undefined : globalThis.chrome?.storage?.local

async function kept(): Promise<Joined[]> {
  const stored: unknown = (await local()?.get(KEY).catch(() => undefined))?.[KEY]
  return Array.isArray(stored) ? stored.filter((row): row is Joined => typeof row?.stream === 'string' && Number.isFinite(row.at)) : []
}

/** One write at a time, each on top of the last, so the card and the player's bar never undo each other. */
let last: Promise<unknown> = Promise.resolve()
function change(stream: string, next: (row: Joined | undefined) => Joined | undefined): Promise<Joined | undefined> {
  const run = last.then(async () => {
    const rows = await kept()
    const row = rows.find(item => item.stream === stream)
    const written = next(row)
    if (written && written !== row) {
      await local()?.set({ [KEY]: [written, ...rows.filter(item => item !== row)].slice(0, KEPT) }).catch(() => undefined)
    }
    return written
  })
  last = run.catch(() => undefined)
  return run
}

/** Only create a row on live. The viewer can opt out while the history read is pending. */
export const joinedAt = (stream: string, now?: number, current = () => true): Promise<Joined | undefined> =>
  change(stream, row => {
    if (row || now === undefined || !current()) return row
    return { stream, at: Math.max(0, Math.floor(now)) }
  })

export const markJoined = (stream: string, marks: Omit<Partial<Joined>, 'stream' | 'at'>): Promise<Joined | undefined> =>
  change(stream, row => row && { ...row, ...marks })

/** The biggest minutes before the viewer came, in the order they happened. */
export function missedBest(points: readonly LiveHeatPoint[], payload: PulsePayload, joined: number): LiveHeatPoint[] {
  if (joined < LATE_SECONDS) return []
  const before = (offset: number): boolean => offset < joined - 60
  const best = bestPoints(points.filter(point => before(point.offsetSeconds)), catchUpRollups(payload).filter(rollup => before(rollup.offsetSeconds)))
  return best.length >= FEWEST ? best : []
}

/**
 * How far the replay's clock is from Pulse's, read from Twitch's own uptime
 * while live: Pulse can start counting a minute or two after the stream does,
 * and the server only knows the gap once the replay is opened. A few seconds
 * apart is only the two pages updating.
 */
export function liveOriginDelta(payload: PulsePayload, now = Date.now()): number | undefined {
  const started = Date.parse(payload.startedAt ?? '')
  const parts = document.querySelector('.live-time')?.textContent?.trim().split(':').map(Number)
  if (!Number.isFinite(started) || !parts || parts.length < 2 || !parts.every(Number.isFinite)) return undefined
  const gap = Math.round((now - started) / 1000) - parts.reduce((total, part) => total * 60 + part, 0)
  return Math.abs(gap) < 10 ? undefined : keptVodOriginDelta(gap)
}

export const catchUpRollups = (payload: PulsePayload): ExtensionRollup[] => payload.fullRollups?.length ? payload.fullRollups : payload.rollups
