import { useEffect, useState } from 'react'
import { getBackendUrl, isApiError } from '../lib/apiClient'
import { archiveStreamerPrefix, type MomentArchiveStreamer } from '../lib/discoveryArchive'
import { fetchArchiveStreamers } from '../lib/discoveryAvailability'

/** The pause in typing before the box asks (the route's own advice: about 250 ms). */
export const ARCHIVE_SEARCH_DELAY_MS = 250

export type ArchiveStreamersAnswer =
  | { status: 'idle' }
  | { status: 'loading'; prefix: string }
  | { status: 'ready'; prefix: string; streamers: MomentArchiveStreamer[]; more: boolean }
  /** The route isn't on this server yet (404): the box offers the typed text as an exact login. */
  | { status: 'missing'; prefix: string }
  /** 429 discovery_busy, 503 discovery_unavailable, or any other failure. */
  | { status: 'busy' | 'unavailable' | 'failed'; prefix: string }

type Settled = Exclude<ArchiveStreamersAnswer, { status: 'idle' | 'loading' }>

/** Answers kept for this visit, so retyping or backspacing to a prefix shows it at once. */
const CACHE_LIMIT = 40
const cache = new Map<string, Settled>()
function remember(key: string, answer: Settled) {
  cache.delete(key)
  cache.set(key, answer)
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!)
}

/**
 * The archive search's streamers for the box's text (v2 only): nothing under
 * two characters or for text no login can start with, one read per settled
 * prefix, and an answer only for the prefix on screen (a late one is dropped).
 */
export function useArchiveStreamers(text: string, enabled: boolean): ArchiveStreamersAnswer {
  const prefix = enabled ? archiveStreamerPrefix(text) : null
  const key = prefix ? `${getBackendUrl()}|${prefix}` : ''
  const [state, setState] = useState<{ key: string; answer?: Settled }>({ key: '' })
  useEffect(() => {
    if (!prefix) return
    const kept = cache.get(key)
    if (kept) { setState({ key, answer: kept }); return }
    const request = new AbortController()
    const timer = window.setTimeout(() => {
      void fetchArchiveStreamers(prefix, request.signal).then(
        page => ({ status: 'ready', prefix, streamers: page.streamers, more: page.more }) as Settled,
        error => ({ status: isApiError(error) && error.status === 404 ? 'missing' : isApiError(error) && error.status === 429 ? 'busy'
          : isApiError(error) && error.status === 503 ? 'unavailable' : 'failed', prefix }) as Settled,
      ).then(answer => {
        if (request.signal.aborted) return
        // A busy or failed read is not kept: the next keystroke asks again.
        if (answer.status === 'ready' || answer.status === 'missing') remember(key, answer)
        setState({ key, answer })
      })
    }, ARCHIVE_SEARCH_DELAY_MS)
    return () => { window.clearTimeout(timer); request.abort() }
  }, [key, prefix])
  if (!prefix) return { status: 'idle' }
  const kept = cache.get(key)
  if (kept) return kept
  return state.key === key && state.answer ? state.answer : { status: 'loading', prefix }
}
