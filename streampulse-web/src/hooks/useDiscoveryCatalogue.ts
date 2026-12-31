import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchDiscoveryCatalogue, type DiscoveryCatalogue, type DiscoveryScope } from '../lib/discoveryCatalogue'
import { uniqueDiscoveryMoments } from '../lib/discoveryMoments'
import { discoveryErrorMessage } from '../lib/discoveryError'
import { isApiError } from '../lib/apiClient'
import { appendRankedPage, fetchRankedDiscovery, type RankedDiscovery, type RankedScope } from '../lib/discoveryCatalogue'
import { fetchRankedAvailability, type RankedAvailability } from '../lib/discoveryAvailability'

const MAX_LOADED = 1000
const RETENTION_MAX_AGE_MS = 2 * 60 * 60 * 1000
const RETENTION_SAFETY_MS = 60 * 1000
const RETENTION_RECHECK_MS = 2 * 60 * 1000
/** v2 reads the server's day again this long after it turns. */
const ROLLOVER_GRACE_MS = 1000
type RetentionState = { key: string; leaseKey: string; localUTCDate: string; login: string; manualVersion: number; availability?: RankedAvailability; expiresAt?: number; loading: boolean; error: string; errorKind?: 'not_deployed' | 'not_open' }
/**
 * The archive (v2) has no certificate to age out. Keep the checked range during routine rechecks;
 * ranked reads can invalidate it if a sweep pulls the latest settled day back.
 */
const keepsArchive = (state: RetentionState, login: string, manualVersion: number) =>
  state.availability?.schemaVersion === 2 && state.login === login && state.manualVersion === manualVersion && !state.error
/** A bounded server read provides certified date limits and calendar cells. */
export function useRankedRetention(enabled: boolean, login = '') {
  const localUTCDate = new Date().toISOString().slice(0, 10)
  const [attempt, setAttempt] = useState(0)
  const [{ version: manualVersion, discard }, setManualCheck] = useState({ version: 0, discard: false })
  const refresh = useCallback(() => setManualCheck(check => ({ version: check.version + 1, discard: false })), [])
  // A ranked answer invalidated the checked range, so hide it while availability is re-read.
  const invalidate = useCallback(() => setManualCheck(check => ({ version: check.version + 1, discard: true })), [])
  const lastVisibilityCheck = useRef(0)
  const key = JSON.stringify([enabled, localUTCDate, login, attempt, manualVersion])
  // A background recheck bumps `attempt` only. The retained lease stays current
  // meanwhile, so dependent ranked reads keep their loaded pages and scroll.
  const leaseKey = JSON.stringify([enabled, localUTCDate, login, manualVersion])
  const [state, setState] = useState<RetentionState>({ key, leaseKey, localUTCDate, login, manualVersion, loading: enabled, error: '' })
  useEffect(() => {
    if (!enabled) return
    const request = new AbortController()
    // A background recheck of an archive that failed keeps the failure on screen until there is an answer,
    // so what the page shows in its place (the newest recaps) stays put.
    setState(previous => previous.leaseKey === leaseKey && previous.error ? { ...previous, key, loading: true }
      : keepsArchive(previous, login, manualVersion) || ((!discard || previous.manualVersion === manualVersion)
      && previous.localUTCDate === localUTCDate && previous.login === login && previous.availability
      && previous.expiresAt && performance.now() < previous.expiresAt && !previous.error)
      ? { ...previous, key, leaseKey, loading: true }
      : { key, leaseKey, localUTCDate, login, manualVersion, loading: true, error: '' })
    void Promise.resolve().then(async () => {
      if (request.signal.aborted) return
      const availability = await fetchRankedAvailability(login, request.signal)
      // The server clock defines UTC date and proof age. A monotonic countdown
      // expires the local lease before either the certificate or UTC day ends.
      const untilMidnight = Date.parse(availability.serverToday) + 86_400_000 - Date.parse(availability.asOf)
      // v2: nothing to expire, so no safety margin; the server's day is read again just after it turns (and at least every two hours).
      const remaining = availability.schemaVersion === 2 ? Math.min(RETENTION_MAX_AGE_MS, untilMidnight + ROLLOVER_GRACE_MS)
        : Math.min(RETENTION_MAX_AGE_MS - (Date.parse(availability.asOf) - Date.parse(availability.verifiedAt)) - RETENTION_SAFETY_MS, untilMidnight - RETENTION_SAFETY_MS)
      if (!Number.isFinite(remaining) || remaining <= 0) throw new Error('The archive’s days can’t be checked right now. Try again in a moment.')
      if (!request.signal.aborted) setState({ key, leaseKey, localUTCDate, login, manualVersion, availability, expiresAt: performance.now() + remaining, loading: false, error: '' })
    }).catch(error => {
      if (request.signal.aborted) return
      // The archive's routes answer 503 discovery_unavailable while they are switched off, and also when a
      // read fails. The page cannot tell which, so its words fit both and never promise a quick return.
      const notOpen = isApiError(error) && error.status === 503 && error.code === 'discovery_unavailable'
      const message = isApiError(error) && error.status === 404 ? 'Ranked history is not deployed on this server yet.'
        : notOpen ? 'The archive may not be switched on yet.'
        : isApiError(error) && error.status === 503 ? 'The archive’s days can’t be read right now. Try again later.'
        : error instanceof Error && (error.message.startsWith('The archive’s days') || error.message.startsWith('The moment archive')) ? error.message
        : 'The archive’s days couldn’t be checked. Try again later.'
      const gone = isApiError(error) && error.status === 404
      // A failed recheck keeps the archive's days on screen; the next recheck tries again.
      setState(previous => !gone && keepsArchive(previous, login, manualVersion) ? { ...previous, key, leaseKey, expiresAt: performance.now() + RETENTION_RECHECK_MS, loading: false }
        : { key, leaseKey, localUTCDate, login, manualVersion, loading: false, error: message, ...(gone ? { errorKind: 'not_deployed' as const } : notOpen ? { errorKind: 'not_open' as const } : {}) })
    })
    return () => request.abort()
  }, [key, leaseKey, enabled, localUTCDate, login, manualVersion, discard])
  useEffect(() => {
    const archive = state.availability?.schemaVersion === 2
    // While a v2 recheck is in flight its old lease has run out; the answer sets the next one.
    if (!enabled || state.key !== key || !state.expiresAt || (archive && state.loading)) return
    const timer = setTimeout(() => {
      if (archive || document.visibilityState === 'visible') setAttempt(value => value + 1)
      else setState(previous => ({ ...previous, availability: undefined, loading: false, error: 'The check on the archive’s days ran out. Come back to this tab to try again.' }))
    }, Math.max(0, state.expiresAt - performance.now()))
    return () => clearTimeout(timer)
  }, [enabled, key, state.expiresAt, state.key, state.availability, state.loading])
  useEffect(() => {
    if (!enabled) return
    const check = () => {
      if (document.visibilityState !== 'visible' || state.loading) return
      const hasLease = Boolean(state.availability && state.expiresAt && performance.now() < state.expiresAt && !state.error)
      if (performance.now() - lastVisibilityCheck.current < (hasLease ? 5_000 : 1_000)) return
      lastVisibilityCheck.current = performance.now()
      setAttempt(value => value + 1)
    }
    const interval = setInterval(check, RETENTION_RECHECK_MS)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check) }
  }, [enabled, state.availability, state.error, state.expiresAt, state.loading])
  const pending = enabled && (state.key !== key || state.loading)
  const current = enabled && (keepsArchive(state, login, manualVersion)
    || (state.leaseKey === leaseKey && !state.error && Boolean(state.availability && state.expiresAt && performance.now() < state.expiresAt)))
  // v2 with no settled day yet: a successful answer, with nothing to list.
  const empty = current && state.availability?.schemaVersion === 2 && !state.availability.certifiedFrom
  return { from: current ? state.availability?.certifiedFrom : undefined,
    throughExclusive: current ? state.availability?.certifiedThroughExclusive : undefined,
    serverToday: current ? state.availability?.serverToday : undefined,
    asOf: current ? state.availability?.asOf : undefined,
    checkedAt: current ? state.availability?.verifiedAt : undefined,
    certificateGeneration: current ? state.availability?.certificateGeneration : undefined,
    days: current ? state.availability?.days : undefined,
    /** 1 or 2, once the server has answered; which contract History and Explore read. */
    schemaVersion: current ? state.availability?.schemaVersion : undefined,
    months: current ? state.availability?.months : undefined,
    archive: current ? state.availability?.archive : undefined,
    /** The archive answered, but holds no settled day yet (unswept, no streams, or its first days still settling). */
    empty,
    manualVersion: current ? state.manualVersion : 0,
    loading: pending && !current, rechecking: pending && current,
    error: enabled && state.leaseKey === leaseKey ? state.error : '',
    notDeployed: enabled && state.leaseKey === leaseKey && state.errorKind === 'not_deployed',
    /** The archive answered that it is unavailable: switched off, or a read failed. */
    notOpen: enabled && state.leaseKey === leaseKey && state.errorKind === 'not_open',
    refresh, invalidate }
}

/**
 * Whether a ranked page belongs to the date range the availability read checked.
 * v1: the same certificate, exactly. v2: the same archive start, and an end no
 * earlier than checked. If a rebuild pulls the end back, recheck availability.
 */
export function sameRetention(data: Pick<RankedDiscovery, 'schemaVersion' | 'indexedRetentionStart' | 'certifiedThroughExclusive' | 'certificateGeneration'>,
  start?: string, through?: string, generation?: number | null): boolean {
  if (!start) return true
  if (data.schemaVersion === 2) return generation == null && data.indexedRetentionStart === start
    && Boolean(through && data.certifiedThroughExclusive && data.certifiedThroughExclusive >= through)
  return data.indexedRetentionStart === start && data.certifiedThroughExclusive === through && data.certificateGeneration === generation
}

const NOT_CALIBRATED = 'Ranking by how unusual a moment was isn’t calibrated yet. Biggest ranks by chat a minute.'

export function useRankedDiscovery(enabled: boolean, scope: RankedScope | null, expectedRetentionStart?: string, refreshVersion = 0, expectedCertifiedThroughExclusive?: string, expectedCertificateGeneration?: number | null) {
  const key = JSON.stringify([enabled, scope, expectedRetentionStart, expectedCertifiedThroughExclusive, expectedCertificateGeneration, refreshVersion])
  const activeKey = useRef(key); activeKey.current = key
  const controller = useRef<AbortController>()
  const generation = useRef(0)
  const locked = useRef(false)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ key: string; data?: RankedDiscovery; loading: boolean; error: string; seen: string[]; failed: boolean; truncated?: boolean }>({ key, loading: enabled, error: '', seen: [], failed: false })
  useEffect(() => {
    controller.current?.abort()
    const ticket = ++generation.current
    locked.current = false
    if (!enabled || !scope) return
    const request = new AbortController(); controller.current = request; locked.current = true
    setState(previous => ({ ...previous, key, loading: true, error: '', failed: false }))
    void fetchRankedDiscovery(scope, request.signal).then(data => {
      if (!sameRetention(data, expectedRetentionStart, expectedCertifiedThroughExclusive, expectedCertificateGeneration)) throw new Error('The moments answer could not be verified. Reload to try again.')
      // v1 refuses a delayed index; the archive (v2) keeps what it holds and says it is catching up.
      if (expectedRetentionStart && data.schemaVersion === 1 && data.freshness !== 'ready') throw new Error('Ranked index delayed')
      if (!request.signal.aborted && ticket === generation.current && activeKey.current === key) {
        const truncated = data.items.length > MAX_LOADED
        setState({ key, data: truncated ? { ...data, items: data.items.slice(0, MAX_LOADED) } : data, truncated,
          loading: false, error: '', failed: false, seen: data.nextCursor ? [data.nextCursor] : [] })
      }
    }).catch(error => {
      if (!request.signal.aborted && ticket === generation.current && activeKey.current === key) {
        const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
        const message = isApiError(error) && error.status === 404 ? 'Ranked discovery is not deployed on this server (HTTP 404). Latest remains a separate, unranked live preview.'
          : code === 'ranking_not_calibrated' ? NOT_CALIBRATED
          : isApiError(error) && error.status === 503 ? 'The server is busy or restarting. This doesn’t mean there are no moments.'
          : code === 'discovery_out_of_retention' ? 'These dates are older than the archive keeps. Choose later dates.'
          : code === 'discovery_busy' || code === 'discovery_rate_limited' ? 'Explore is busy. Wait a moment, then reload.'
          : error instanceof Error && error.message === 'The moments answer could not be verified. Reload to try again.' ? error.message
          : 'Try again soon. This doesn’t mean there are no moments.'
        const invalidated = isApiError(error) && error.status === 503 || code === 'discovery_out_of_retention'
          || error instanceof Error && (error.message === 'Ranked index delayed' || error.message === 'The moments answer could not be verified. Reload to try again.')
        setState(previous => ({ ...previous, key, data: invalidated ? undefined : previous.data, loading: false, failed: true, error: message }))
      }
    }).finally(() => { if (ticket === generation.current) locked.current = false })
    return () => { request.abort(); controller.current?.abort(); generation.current++ }
  }, [key, attempt])
  const loading = enabled && Boolean(scope) && (state.key !== key || state.loading)
  const data = enabled && (!expectedRetentionStart || (state.data && sameRetention(state.data, expectedRetentionStart, expectedCertifiedThroughExclusive, expectedCertificateGeneration))) ? state.data : undefined
  const limited = Boolean(data && (state.truncated || (data.items.length >= MAX_LOADED && data.nextCursor)))
  const canLoad = enabled && Boolean(scope && state.key === key && data?.nextCursor && !state.failed && !loading && !limited)
  const loadMore = useCallback(async () => {
    if (!canLoad || locked.current || !scope || !state.data) return
    locked.current = true
    const previous = state.data, ticket = generation.current
    const request = new AbortController(); controller.current = request
    setState(s => ({ ...s, loading: true, error: '' }))
    try {
      const page = await fetchRankedDiscovery(scope, request.signal, previous.nextCursor!, previous.items.length + 1)
      if (!sameRetention(page, expectedRetentionStart, expectedCertifiedThroughExclusive, expectedCertificateGeneration)
        || (expectedRetentionStart && page.schemaVersion === 1 && page.freshness !== 'ready')) throw new Error('Retention boundary changed')
      if (request.signal.aborted || ticket !== generation.current || activeKey.current !== key) return
      if (page.nextCursor && state.seen.includes(page.nextCursor)) throw new Error('Repeated cursor')
      const data = appendRankedPage(previous, page)
      const truncated = data.items.length > MAX_LOADED
      setState({ key, data: truncated ? { ...data, items: data.items.slice(0, MAX_LOADED) } : data, truncated,
        loading: false, error: '', failed: false, seen: page.nextCursor ? [...state.seen, page.nextCursor] : state.seen })
    } catch (error) {
      if (!request.signal.aborted && ticket === generation.current && activeKey.current === key) {
        const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
        const invalidated = isApiError(error) && error.status === 503 || code === 'discovery_out_of_retention'
          || error instanceof Error && error.message === 'Retention boundary changed'
        setState(s => ({ ...s, data: invalidated ? undefined : s.data, loading: false, failed: true,
          error: invalidated ? 'These dates can no longer be checked. Reload to try again.'
            : code === 'invalid_cursor' ? 'This list has expired. The loaded rows stay; reload for a fresh list.'
            : 'More moments couldn’t load. The ones shown stay. Reload for a fresh list.' }))
      }
    } finally { if (ticket === generation.current) locked.current = false }
  }, [canLoad, expectedRetentionStart, expectedCertifiedThroughExclusive, expectedCertificateGeneration, key, scope, state])
  return { data, loading, canLoad, limited, loadMore,
    error: enabled && state.key === key ? state.error : '', retained: Boolean(data && (loading || state.failed || state.key !== key)),
    refresh: () => { if (!locked.current) setAttempt(value => value + 1) } }
}

export function useDiscoveryCatalogue(enabled: boolean, scope: DiscoveryScope) {
  const key = JSON.stringify([enabled, scope.month, scope.creator, scope.day, scope.category ?? ''])
  const [state, setState] = useState<{ key: string; data?: DiscoveryCatalogue; loading: boolean; error: string; truncated?: boolean; seenCursors: string[] }>({ key, loading: enabled, error: '', seenCursors: [] })
  const controller = useRef<AbortController>()
  const generation = useRef(0)
  const activeKey = useRef(key)
  activeKey.current = key
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    controller.current?.abort()
    const ticket = ++generation.current
    if (!enabled) return
    const request = new AbortController(); controller.current = request
    setState({ key, loading: true, error: '', seenCursors: [] })
    fetchDiscoveryCatalogue(scope, request.signal).then(data => {
      if (!request.signal.aborted && ticket === generation.current && key === activeKey.current) setState({ key, data, loading: false, error: '', seenCursors: data.nextCursor ? [data.nextCursor] : [] })
    }).catch(error => {
      if (!request.signal.aborted && ticket === generation.current && key === activeKey.current) setState({ key, loading: false, error: discoveryErrorMessage(error), seenCursors: [] })
    })
    return () => { request.abort(); controller.current?.abort(); generation.current++ }
    // Scope fields are encoded in key; selection of a moment does not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt])
  const data = state.key === key ? state.data : undefined
  const loading = enabled && (state.key !== key || state.loading)
  const loadMore = useCallback(async () => {
    if (!enabled || loading || !data?.nextCursor || data.items.length >= MAX_LOADED) return
    const ticket = generation.current
    const request = new AbortController(); controller.current?.abort(); controller.current = request
    setState(previous => ({ ...previous, loading: true, error: '' }))
    try {
      const page = await fetchDiscoveryCatalogue(scope, request.signal, data.nextCursor)
      if (page.asOf !== data.asOf || page.nextCursor === data.nextCursor || (page.nextCursor && state.seenCursors.includes(page.nextCursor))) throw new Error('Pagination snapshot changed')
      if (!request.signal.aborted && ticket === generation.current && key === activeKey.current) {
        const items = uniqueDiscoveryMoments([...data.items, ...page.items])
        if (page.items.length > 0 && items.length === data.items.length) throw new Error('Pagination made no progress')
        setState({ key, loading: false, error: '', truncated: items.length > MAX_LOADED, seenCursors: page.nextCursor ? [...state.seenCursors, page.nextCursor] : state.seenCursors,
          data: { ...page, items: items.slice(0, MAX_LOADED) } })
      }
    } catch {
      if (!request.signal.aborted && ticket === generation.current && key === activeKey.current) setState(previous => ({ ...previous, loading: false, error: 'More moments couldn’t load. Try again, or reload if it keeps failing.' }))
    }
  }, [data, enabled, key, loading, scope, state.seenCursors])
  return { data, loading, loadMore, refresh: () => setAttempt(value => value + 1),
    error: state.key === key ? state.error : '', limited: Boolean(data && (state.truncated || (data.items.length >= MAX_LOADED && data.nextCursor))) }
}
