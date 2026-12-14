import { getBackendUrl } from '../shared/storage.ts'
import { hubLiveChannels, slimHubSnapshot, type HubLive, type HubSnapshot } from '../shared/hubSnapshot.ts'
import { fetchWithTimeout, readResponseText } from './api.ts'

const SESSION_KEY = 'hubSnapshot:v1'
/** The hub itself refreshes about once a minute. */
const FRESH_MS = 60_000
/** An older snapshot still beats an empty popup while the hub is unreachable. */
const STALE_MS = 10 * 60_000

/**
 * What the popup gets. `asOf` (epoch ms) is set only when the numbers are an older
 * copy served because the hub could not be reached: the popup says so instead of
 * showing them as live. Absent means fresh.
 */
export type PopupHubSnapshot = HubSnapshot & { asOf?: number }

interface CachedHub {
  root: string
  at: number
  snapshot: HubSnapshot
  /** Every live channel, for Your streamers; missing from a copy cached before it existed. */
  live?: HubLive[]
}

export interface HubSnapshotDeps {
  now: () => number
  root: () => Promise<string>
  fetchHub: (root: string) => Promise<unknown>
  read: () => Promise<CachedHub | null>
  write: (value: CachedHub) => Promise<void>
}

/**
 * Public, unauthenticated read: no account or device credential is attached,
 * so opening the popup tells the server nothing about who opened it.
 */
async function fetchHub(root: string): Promise<unknown> {
  const res = await fetchWithTimeout(`${root}/v1/public/hub`, { headers: { Accept: 'application/json' }, credentials: 'omit' }, { timeoutMs: 8_000 })
  if (!res.ok) throw new Error(`hub ${res.status}`)
  return JSON.parse(await readResponseText(res))
}

const defaultDeps: HubSnapshotDeps = {
  now: () => Date.now(),
  root: () => getBackendUrl(),
  fetchHub,
  read: async () => {
    const stored = await chrome.storage.session.get(SESSION_KEY)
    return (stored[SESSION_KEY] as CachedHub | undefined) ?? null
  },
  write: value => chrome.storage.session.set({ [SESSION_KEY]: value }),
}

let inFlight: Promise<CachedHub & { asOf?: number }> | null = null

/** One fresh-enough hub read, shared by the popup and Your streamers and by callers close together. */
function loadHub(deps: HubSnapshotDeps): Promise<CachedHub & { asOf?: number }> {
  inFlight ??= (async () => {
    const root = await deps.root()
    const cached = await deps.read().catch(() => null)
    const age = cached && cached.root === root ? deps.now() - cached.at : Infinity
    if (cached?.live && age >= 0 && age < FRESH_MS) return cached
    try {
      const raw = await deps.fetchHub(root)
      const snapshot = slimHubSnapshot(raw)
      if (!snapshot) throw new Error('hub_invalid')
      const fresh = { root, at: deps.now(), snapshot, live: hubLiveChannels(raw) }
      await deps.write(fresh).catch(() => undefined)
      return fresh
    } catch (error) {
      if (cached && age >= 0 && age < STALE_MS) return { ...cached, asOf: cached.at }
      throw error
    }
  })().finally(() => { inFlight = null })
  return inFlight
}

/** A fresh-enough hub snapshot for the popup, shared by popups opened close together. */
export async function loadHubSnapshot(deps: HubSnapshotDeps = defaultDeps): Promise<PopupHubSnapshot> {
  const { snapshot, asOf } = await loadHub(deps)
  return asOf === undefined ? snapshot : { ...snapshot, asOf }
}

/**
 * Every channel live now (the hub's top 250), from the same read as the popup's
 * snapshot. Never an older copy: who is live is said only from a fresh read.
 */
export async function loadHubLive(deps: HubSnapshotDeps = defaultDeps): Promise<HubLive[]> {
  const hub = await loadHub(deps)
  if (hub.asOf !== undefined || !hub.live) throw new Error('hub_stale')
  return hub.live
}

/**
 * Also live in this game (board widget-ideas ★N2): the hub's top 250 in one
 * game, busiest first, without the channel the tab shows. Sorted by viewers
 * only; nothing here ranks by taste.
 */
export function gameLive(live: readonly HubLive[], category: string, login?: string): HubLive[] {
  const game = category.trim().toLowerCase()
  return live
    .filter(channel => channel.category?.trim().toLowerCase() === game && channel.login !== login)
    .sort((a, b) => b.viewers - a.viewers)
}
