import { apiClient } from './apiClient'
import type { DiscoveryDay } from './discoveryCatalogue'
import { currentDiscoveryName } from './discoveryRanked'
import { readArchiveBlock, readArchiveMonths, readArchiveStreamers, type ArchiveBlock, type ArchiveMonthSummary, type MomentArchiveStreamersResponse } from './discoveryArchive'

const DAY_MS = 86_400_000
const MAX_CERTIFICATE_AGE_MS = 2 * 60 * 60 * 1000
export const CERTIFIED_HISTORY_DAYS = 30

export interface RankedAvailability {
  /** 1: the 30-day certificate. 2: the moment archive, whose bounds fill certifiedFrom and certifiedThroughExclusive. */
  schemaVersion: 1 | 2
  asOf: string
  serverToday: string
  certifiedFrom: string
  certifiedThroughExclusive: string
  /** v2 has no separate proof time: the answer's asOf. */
  verifiedAt: string
  /** v1 only; null on v2. */
  certificateGeneration: number | null
  login: string
  /** v1's per-day strip. v2 has none here: the month's days come with its first ranked page. */
  days: DiscoveryDay[]
  /** v2 only: one summary per archived month, oldest first. */
  months?: ArchiveMonthSummary[]
  archive?: ArchiveBlock
}

/** Said where a view needs dates to work and the archive holds no settled day yet. */
export const ARCHIVE_EMPTY_MESSAGE = 'The moment archive has no settled days yet. Try again later.'

const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const day = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(Date.parse(value)).toISOString().slice(0, 10) === value
const instant = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(value)
  && Number.isFinite(Date.parse(value))
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function certifiedWindowStart(certifiedFrom: string, serverToday: string) {
  return certifiedFrom > utcDay(Date.parse(serverToday) - CERTIFIED_HISTORY_DAYS * DAY_MS)
    ? certifiedFrom : utcDay(Date.parse(serverToday) - CERTIFIED_HISTORY_DAYS * DAY_MS)
}

/** Only the ranked availability route can establish calendar and retention evidence. */
export function normalizeRankedAvailability(value: unknown, requestedLogin = ''): RankedAvailability {
  const body = record(value)
  const invalid = (): never => { throw new Error('The archive’s days could not be verified.') }
  if (body.schemaVersion === 2) return normalizeArchiveAvailability(body, requestedLogin, invalid)
  if (body.schemaVersion !== 1 || body.state !== 'ready' || currentDiscoveryName(body.scope) !== 'indexed_completed_public_streams' || body.login !== requestedLogin
    || !count(body.certificateGeneration) || body.certificateGeneration < 1
    || !instant(body.asOf) || !instant(body.verifiedAt) || !day(body.serverToday)
    || !day(body.certifiedFrom) || !day(body.certifiedThroughExclusive)
    || body.serverToday !== body.asOf.slice(0, 10)
    || body.certifiedFrom >= body.certifiedThroughExclusive || body.certifiedThroughExclusive > body.serverToday
    || Date.parse(body.verifiedAt) > Date.parse(body.asOf)
    || Date.parse(body.asOf) - Date.parse(body.verifiedAt) >= MAX_CERTIFICATE_AGE_MS
    || !Array.isArray(body.days)) return invalid()

  const from = certifiedWindowStart(body.certifiedFrom, body.serverToday)
  const length = (Date.parse(body.certifiedThroughExclusive) - Date.parse(from)) / DAY_MS
  if (!Number.isInteger(length) || length < 1 || length > CERTIFIED_HISTORY_DAYS || body.days.length !== length) return invalid()
  const days: DiscoveryDay[] = body.days.map((value, index) => {
    const entry = record(value)
    if (entry.day !== utcDay(Date.parse(from) + index * DAY_MS) || !count(entry.streams) || !count(entry.measuredStreamMinutes)) return invalid()
    if (entry.state === 'measured') {
      if (entry.coverage !== 'partial' || entry.streams === 0 || entry.measuredStreamMinutes === 0
        || !count(entry.chatMessages) || !count(entry.emoteUses) || !count(entry.detections)) return invalid()
    } else if (entry.state !== 'no_measurement' || entry.coverage !== 'none' || entry.streams !== 0
      || entry.measuredStreamMinutes !== 0 || entry.chatMessages !== null || entry.emoteUses !== null
      || entry.detections !== null) return invalid()
    return entry as unknown as DiscoveryDay
  })
  return { schemaVersion: 1, asOf: body.asOf, serverToday: body.serverToday, certifiedFrom: body.certifiedFrom,
    certifiedThroughExclusive: body.certifiedThroughExclusive, verifiedAt: body.verifiedAt,
    certificateGeneration: body.certificateGeneration,
    login: requestedLogin, days }
}

/**
 * v2: the archive's bounds and its months. There is no certificate to age out:
 * the archive is kept, and its freshness is the archive block's. A server that
 * has not swept yet answers with null bounds: nothing wrong with the data, but
 * nothing to show either.
 */
function normalizeArchiveAvailability(body: Record<string, unknown>, requestedLogin: string, invalid: () => never): RankedAvailability {
  if (body.state !== 'ready' || body.scope !== 'moment_archive' || (body.login ?? '') !== requestedLogin
    || !instant(body.asOf) || !day(body.serverToday) || body.serverToday !== body.asOf.slice(0, 10)) return invalid()
  const archive = readArchiveBlock(body.archive)
  if (!archive) return invalid()
  const months = readArchiveMonths(body.months, archive)
  if (!months) return invalid()
  if (archive.throughExclusive && archive.throughExclusive > body.serverToday) return invalid()
  // No settled day yet (unswept, no streams, or the first days' streams still settling): an empty archive, which is
  // an answer, not a failure. Its bounds stay empty; the archive block says how far the sweep has got.
  const settled = Boolean(archive.from && archive.throughExclusive && archive.from < archive.throughExclusive)
  return { schemaVersion: 2, asOf: body.asOf, serverToday: body.serverToday, certifiedFrom: settled ? archive.from! : '',
    certifiedThroughExclusive: settled ? archive.throughExclusive! : '', verifiedAt: body.asOf, certificateGeneration: null,
    login: requestedLogin, days: [], months, archive }
}

export async function fetchRankedAvailability(login: string, signal: AbortSignal) {
  if (login && !/^[a-z0-9_]{1,25}$/.test(login)) throw new Error('Choose a valid creator login.')
  const query = new URLSearchParams()
  if (login) query.set('login', login)
  const suffix = query.size ? `?${query}` : ''
  const { data } = await apiClient<unknown>(`/v1/public/discovery/ranked/availability${suffix}`, { signal, timeoutMs: 8000, maxResponseBytes: 150_000 })
  return normalizeRankedAvailability(data, login)
}

/** The archive search: channels with archived moments whose login starts with `prefix` (already checked and lowercased). */
export async function fetchArchiveStreamers(prefix: string, signal: AbortSignal): Promise<MomentArchiveStreamersResponse> {
  const { data } = await apiClient<unknown>(`/v1/public/discovery/ranked/streamers?${new URLSearchParams({ prefix })}`, { signal, timeoutMs: 8000, maxResponseBytes: 150_000 })
  return readArchiveStreamers(data, prefix)
}
