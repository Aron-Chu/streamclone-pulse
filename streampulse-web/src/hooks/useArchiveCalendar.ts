import { useEffect, useMemo, useState } from 'react'
import { getBackendUrl } from '../lib/apiClient'
import { fetchRankedDiscovery, type RankedDiscovery, type RankedScope } from '../lib/discoveryRanked'
import type { ArchiveCalendar } from '../lib/discoveryArchive'

/** Months kept in memory, so going back to a month or out of a day draws its strip at once. */
const CACHE_LIMIT = 24
const cache = new Map<string, ArchiveCalendar>()

function remember(key: string, calendar: ArchiveCalendar) {
  cache.delete(key)
  cache.set(key, calendar)
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!)
}

/**
 * The archive's (v2) day strip for the month on screen: its days and whole-site
 * nights. They come with the first ranked page of a range, so the month's own
 * list supplies them; when the list is one day, the month is read once more
 * (one row, Biggest) for the strip alone. days honour the creator and game;
 * nights ignore every filter (the server's rule). Nothing is counted here.
 */
export function useArchiveCalendar(scope: RankedScope | null, month: { from: string; to: string } | null, data: RankedDiscovery | undefined): { calendar?: ArchiveCalendar; failed: boolean } {
  const enabled = scope?.version === 2 && month != null
  const key = enabled ? JSON.stringify([getBackendUrl(), month.from, month.to, scope.creator, scope.categoryId ?? '']) : ''
  // The month's own first page, when that is what the list holds.
  const own = useMemo(() => enabled && data?.schemaVersion === 2 && data.days && data.nights && data.from === month.from && data.to === month.to
    && data.creator === scope.creator && (data.categoryId ?? '') === (scope.categoryId ?? '') ? { days: data.days, nights: data.nights } : undefined,
  // month and scope are encoded in key.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [enabled, key, data])
  const [state, setState] = useState<{ key: string; calendar?: ArchiveCalendar; failed: boolean }>({ key: '', failed: false })
  useEffect(() => {
    if (!enabled) return
    if (own) { remember(key, own); return }
    const cached = cache.get(key)
    if (cached) { remember(key, cached); setState({ key, calendar: cached, failed: false }); return }
    const request = new AbortController()
    setState({ key, failed: false })
    void fetchRankedDiscovery({ ...scope, from: month.from, to: month.to, sort: 'volume', limit: 1 }, request.signal).then(page => {
      if (request.signal.aborted || !page.days || !page.nights) return
      const calendar = { days: page.days, nights: page.nights }
      remember(key, calendar)
      setState({ key, calendar, failed: false })
    }, () => { if (!request.signal.aborted) setState({ key, failed: true }) })
    return () => request.abort()
    // month and scope are encoded in key; own changes only with data for this key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, own])
  if (!enabled) return { failed: false }
  if (own) return { calendar: own, failed: false }
  const cached = cache.get(key)
  if (cached) return { calendar: cached, failed: false }
  return state.key === key ? { calendar: state.calendar, failed: state.failed } : { failed: false }
}
