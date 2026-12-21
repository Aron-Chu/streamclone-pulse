import type { PastVodRow } from '../shared/messages.ts'

export type PastVodsOptions = { liveStreamId?: string; isLive?: boolean }
type FetchRows = (login: string, options: PastVodsOptions) => Promise<PastVodRow[]>

/**
 * A channel's past streams, kept for `ttlMs`. Callers that ask while a fetch
 * is still out share it: on a live channel the usual-viewers chip and the past
 * streams list ask in the same render, and each used to send its own pair of
 * requests.
 */
export function createPastVodsList(fetchRows: FetchRows, ttlMs = 5 * 60 * 1000, now = Date.now) {
  const cache = new Map<string, { rows: PastVodRow[]; fetchedAt: number }>()
  const pending = new Map<string, Promise<PastVodRow[]>>()

  return async (login: string, options?: PastVodsOptions): Promise<PastVodRow[]> => {
    const key = `${login.toLowerCase()}:${options?.isLive ? options.liveStreamId ?? 'live' : 'offline'}`
    const cached = cache.get(key)
    const fetchedAt = now()
    if (cached && fetchedAt - cached.fetchedAt < ttlMs) return cached.rows
    const shared = pending.get(key)
    if (shared) return shared

    const request = fetchRows(login, { liveStreamId: options?.liveStreamId, isLive: options?.isLive })
      .then(rows => {
        cache.set(key, { rows, fetchedAt })
        return rows
      })
    pending.set(key, request)
    const settle = (): void => { pending.delete(key) }
    request.then(settle, settle)
    return request
  }
}
