import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { isApiError } from '../lib/apiClient'
import { appendArchivePage } from '../lib/discoveryArchive'
import { fetchRankedDiscovery, type RankedDiscovery, type RankedMoment, type RankedScope } from '../lib/discoveryRanked'
import { sameRetention } from './useDiscoveryCatalogue'

/** One archive read in the Day river: a month's (its days, games and biggest) or a day's row. */
export interface RiverRead {
  status: 'loading' | 'ready' | 'error'
  data: RankedDiscovery | null
  items: RankedMoment[]
  /** The next page's cursor, while the server has more. */
  cursor: string | null
  /** A next page is loading. */
  more: boolean
  error: string
}
export type RiverReadKind = 'month' | 'day'

export const riverScopeKey = (scope: RankedScope) => JSON.stringify([scope.from, scope.to, scope.sort ?? '', scope.categoryId ?? '', scope.creator, scope.limit ?? 0])
const failure = (error: unknown) => isApiError(error) && error.status === 404 ? 'The archive isn’t on this server yet.'
  : error === UNCHECKED ? 'These moments didn’t match the archive’s checked dates, so they’re hidden. Try again.' : 'Couldn’t load these moments.'
const UNCHECKED = new Error('unchecked')

/** The archive dates the availability read checked; an answer for other dates is not shown. */
export interface RiverRetention { start: string; through: string; generation: number | null }

/**
 * The river's reads, each made once and kept while the page is open, so scrolling back
 * reads nothing new. A section subscribes to its own read only; the page re-renders for
 * month reads (the calendar, rail and headers), not for every day row.
 */
export class RiverStore {
  constructor(private readonly retention: RiverRetention | null = null) {}
  private latestThrough: string | null = null
  archiveChanged = false
  checked(data: RankedDiscovery): RankedDiscovery {
    if (this.archiveChanged) throw UNCHECKED
    const { retention } = this
    const through = data.certifiedThroughExclusive
    if (retention && data.schemaVersion === 2 && (through === null || through < (this.latestThrough ?? retention.through))) {
      // Rebuilding may remove whole days from cursor snapshots and from the calendar.
      this.archiveChanged = true
      this.dispose()
      this.changed('month')
      throw UNCHECKED
    }
    if (retention && !sameRetention(data, retention.start, retention.through, retention.generation)) throw UNCHECKED
    this.latestThrough = through
    return data
  }
  private reads = new Map<string, { read: RiverRead; kind: RiverReadKind; controller?: AbortController }>()
  private listeners = new Set<() => void>()
  /** Bumped when a month read changes: what the page itself draws from. */
  monthVersion = 0
  /** Bumped when any read changes: the calendar's search counts come from the day rows. */
  version = 0
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private changed(kind: RiverReadKind) {
    this.version += 1
    if (kind === 'month') this.monthVersion += 1
    for (const listener of this.listeners) listener()
  }
  private set(key: string, kind: RiverReadKind, read: RiverRead, controller?: AbortController) {
    this.reads.set(key, { read, kind, controller })
    this.changed(kind)
  }
  getKey(key: string): RiverRead | undefined { return this.reads.get(key)?.read }
  get(scope: RankedScope | null): RiverRead | undefined { return scope ? this.getKey(riverScopeKey(scope)) : undefined }
  /** Reads a scope once; a failed read is read again only through retry. */
  request(scope: RankedScope, kind: RiverReadKind) {
    const key = riverScopeKey(scope)
    if (this.archiveChanged || this.reads.has(key)) return
    const controller = new AbortController()
    this.set(key, kind, { status: 'loading', data: null, items: [], cursor: null, more: false, error: '' }, controller)
    fetchRankedDiscovery(scope, controller.signal).then(answer => {
      if (controller.signal.aborted) return
      const data = this.checked(answer)
      this.set(key, kind, { status: 'ready', data, items: data.items, cursor: data.nextCursor, more: false, error: '' })
    }).catch(error => {
      if (controller.signal.aborted) return
      this.set(key, kind, { status: 'error', data: null, items: [], cursor: null, more: false, error: failure(error) })
    })
  }
  retry(scope: RankedScope, kind: RiverReadKind) {
    const key = riverScopeKey(scope)
    const read = this.reads.get(key)?.read
    if (!read || !(read.status === 'error' || (read.error && !read.cursor))) return
    this.reads.delete(key)
    this.request(scope, kind)
  }
  /**
   * The next page of a row, appended. A failed page keeps the rows already read and the cursor, and says
   * so; it is read again only through `retry` (a scroll or a seek never retries on its own).
   */
  loadMore(scope: RankedScope, kind: RiverReadKind, retry = false) {
    const key = riverScopeKey(scope)
    const entry = this.reads.get(key)
    if (!entry || entry.read.status !== 'ready' || !entry.read.cursor || entry.read.more) return
    if (entry.read.error && !retry) return
    const controller = new AbortController()
    const read = { ...entry.read, more: true, error: '' }
    const previous = read.data
    if (!previous) return
    this.set(key, kind, read, controller)
    fetchRankedDiscovery(scope, controller.signal, read.cursor!, read.items.length + 1).then(answer => {
      if (controller.signal.aborted) return
      const page = this.checked(answer)
      const data = appendArchivePage(previous, page)
      this.set(key, kind, { ...read, data, items: data.items, cursor: data.nextCursor, more: false })
    }).catch(error => {
      if (controller.signal.aborted) return
      if (isApiError(error) && error.code === 'invalid_cursor') {
        this.set(key, kind, { ...read, cursor: null, more: false, error: 'This list has changed or expired. Refresh the day to continue.' })
      } else {
        this.set(key, kind, { ...read, more: false, error: 'Couldn’t load more of this day.' })
      }
    })
  }
  dispose() {
    for (const entry of this.reads.values()) entry.controller?.abort()
    this.reads.clear()
  }
}

/** The page's store: a new one when the archive's bounds or its check change, the old one's reads aborted. */
export function useRiverStore(generation: string, retention: RiverRetention | null = null): RiverStore {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const store = useMemo(() => new RiverStore(retention), [generation])
  useEffect(() => () => store.dispose(), [store])
  return store
}

/** One read, re-rendering its section only when that read changes. */
export function useRiverRead(store: RiverStore, scope: RankedScope | null): RiverRead | undefined {
  const key = scope ? riverScopeKey(scope) : ''
  const get = useCallback(() => key ? store.getKey(key) : undefined, [store, key])
  return useSyncExternalStore(store.subscribe, get, get)
}

/** Every read's version: the calendar re-renders as day rows land while a search counts them. */
export function useRiverVersion(store: RiverStore): number {
  const get = useCallback(() => store.version, [store])
  return useSyncExternalStore(store.subscribe, get, get)
}

/** The month reads' version, so the page re-renders when a month read lands and not for day rows. */
export function useRiverMonths(store: RiverStore): number {
  const get = useCallback(() => store.monthVersion, [store])
  return useSyncExternalStore(store.subscribe, get, get)
}
