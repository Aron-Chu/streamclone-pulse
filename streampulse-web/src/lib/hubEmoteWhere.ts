/**
 * Where an emote is used (G1, emote lock board, 7 Dec): its top 3 games and top 3
 * chat languages over the hub's window, and the chat language that uses it most
 * for its size. A language is the stream's language tag, never where viewers are.
 * One public read per window, kept for the tab for 10 minutes, as long as the
 * backend keeps it; locks on other emotes in that window read the same answer.
 */
import { apiClient } from './apiClient'
import type { HubApiWindow } from './hubWindows'

export interface HubEmoteWhereGame {
  name: string
  categoryId?: string
  count: number
}

export interface HubEmoteWhereLanguage {
  /** The stream language tag, lower case ("en", "ja", "pt-br"). */
  code: string
  count: number
}

export interface HubEmoteWhere {
  name: string
  provider?: string
  total: number
  games: HubEmoteWhereGame[]
  languages: HubEmoteWhereLanguage[]
  /** Uses it most for its size, with enough chat to say; ratio is its share of this emote against its share of all emote uses. */
  lovedMostBy?: { code: string; ratio: number }
}

export interface PublicHubEmoteWhere {
  windowMinutes: number
  bucketMinutes: number
  /** The closed 3-hour buckets the answer read, ISO times; absent when it read none. */
  coveredSince?: string
  coveredThrough?: string
  emotes: HubEmoteWhere[]
}

export const HUB_EMOTE_WHERE_TTL_MS = 10 * 60_000

const finiteCount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0)
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

export function normalizeHubEmoteWhere(input: unknown): PublicHubEmoteWhere {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const emotes: HubEmoteWhere[] = []
  for (const item of Array.isArray(raw.emotes) ? raw.emotes : []) {
    if (!item || typeof item !== 'object') continue
    const e = item as Record<string, unknown>
    const name = text(e.name)
    const total = finiteCount(e.total)
    if (!name || !total) continue
    const games = (Array.isArray(e.games) ? e.games : [])
      .map((g) => ({ name: text((g as Record<string, unknown>)?.name), categoryId: text((g as Record<string, unknown>)?.categoryId) || undefined, count: finiteCount((g as Record<string, unknown>)?.count) }))
      .filter((g) => g.name && g.count > 0)
      .slice(0, 3)
    const languages = (Array.isArray(e.languages) ? e.languages : [])
      .map((l) => ({ code: text((l as Record<string, unknown>)?.code).toLowerCase(), count: finiteCount((l as Record<string, unknown>)?.count) }))
      .filter((l) => l.code && l.count > 0)
      .slice(0, 3)
    const loved = e.lovedMostBy as Record<string, unknown> | undefined
    const lovedCode = text(loved?.code).toLowerCase()
    const ratio = typeof loved?.ratio === 'number' && Number.isFinite(loved.ratio) && loved.ratio > 1 ? loved.ratio : 0
    emotes.push({
      name,
      provider: text(e.provider) || undefined,
      total,
      games,
      languages,
      lovedMostBy: lovedCode && ratio ? { code: lovedCode, ratio } : undefined,
    })
  }
  return {
    windowMinutes: finiteCount(raw.windowMinutes),
    bucketMinutes: finiteCount(raw.bucketMinutes),
    coveredSince: text(raw.coveredSince) || undefined,
    coveredThrough: text(raw.coveredThrough) || undefined,
    emotes,
  }
}

/** 7TV is "7tv" in some emote keys and "seventv" in others. */
const providerKey = (p: string | undefined) => {
  const v = (p ?? '').trim().toLowerCase()
  return v === '7tv' ? 'seventv' : v
}

/** The answer's row for one emote: the same name on the same provider. */
export function findHubEmoteWhere(answer: PublicHubEmoteWhere | null | undefined, emote: { name: string; provider?: string }): HubEmoteWhere | null {
  if (!answer) return null
  const prov = providerKey(emote.provider)
  return answer.emotes.find((e) => e.name === emote.name && providerKey(e.provider) === prov) ?? null
}

type Cached = { at: number; data: PublicHubEmoteWhere }
const cache = new Map<HubApiWindow, Cached>()
const inFlight = new Map<HubApiWindow, Promise<PublicHubEmoteWhere>>()

/** The tab's answer for a window while it is under 10 minutes old. */
export function readHubEmoteWhere(window: HubApiWindow, now = Date.now()): PublicHubEmoteWhere | null {
  const hit = cache.get(window)
  return hit && now - hit.at < HUB_EMOTE_WHERE_TTL_MS ? hit.data : null
}

/**
 * One read per window at a time. A lock that closes stops listening; the read
 * itself finishes, so the next lock in that window gets it from the cache.
 */
export function loadHubEmoteWhere(window: HubApiWindow): Promise<PublicHubEmoteWhere> {
  const hit = readHubEmoteWhere(window)
  if (hit) return Promise.resolve(hit)
  const running = inFlight.get(window)
  if (running) return running
  const request = apiClient<unknown>(`/v1/public/hub/emote-where?${new URLSearchParams({ activityWindow: window }).toString()}`)
    .then((response) => {
      const data = normalizeHubEmoteWhere(response.data)
      cache.set(window, { at: Date.now(), data })
      return data
    })
    .finally(() => inFlight.delete(window))
  inFlight.set(window, request)
  return request
}

/** Tests only. */
export function resetHubEmoteWhereCache(): void {
  cache.clear()
  inFlight.clear()
}
