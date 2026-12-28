import { t } from './uiText.ts'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { formatMomentOffset } from '@streampulse/pulse-core'
import { sendBackgroundMessage } from '../content/bridge.ts'
import type { CreatePulseBookmarkInput, PulseBookmark } from '../shared/messages.ts'
import { TWITCH_SIGNIN_ENABLED } from '../shared/twitchSignIn.ts'
import { useFocusReturn } from './useFocusReturn.ts'
import { EXITING, useExitPresence } from './useExitPresence.ts'
import { keptVodOriginDelta, resolveVodOriginAlignment } from '../shared/vodOriginAlignment.ts'
import type { KeptGame } from '../shared/keptGame.ts'
import { ReviewRequest } from './ReviewRequest.tsx'

/** What a moment card saves: the ranked moment it shows, or its raw chart minute (no score). */
export interface BookmarkTarget {
  kind: 'moment' | 'minute'
  offsetSeconds: number
  label: string
}

/**
 * A save stays with its moment within this window, as the chart's pins do, so
 * one that rescoring moved still shows as saved and is not saved twice.
 */
export const BOOKMARK_MATCH_SECONDS = 90

/**
 * The save a card or row shows. A minute owns the saves inside it; a moment,
 * the nearest save within the window that no other listed moment is nearer to.
 */
export function matchBookmark(
  items: readonly PulseBookmark[],
  target: Pick<BookmarkTarget, 'kind' | 'offsetSeconds'>,
  momentOffsets: readonly number[] = [],
): PulseBookmark | undefined {
  const at = Math.floor(target.offsetSeconds)
  const distance = (item: PulseBookmark) => Math.abs(item.offsetSeconds - at)
  let best: PulseBookmark | undefined
  for (const item of items) {
    const mine = target.kind === 'minute'
      ? item.offsetSeconds >= at && item.offsetSeconds < at + 60
      : distance(item) <= BOOKMARK_MATCH_SECONDS
        && !momentOffsets.some(other => Math.abs(item.offsetSeconds - other) < distance(item))
    if (mine && (!best || distance(item) < distance(best))) best = item
  }
  return best
}

export interface BookmarkToast {
  key: number
  text: string
  tone: 'info' | 'error'
  undo?: () => void
  /** Offers to connect an account (a save that needs one). */
  connect?: boolean
  /** Where View opens My Moments: on History for a moment that joined it; Saved otherwise. */
  view?: 'moments-history'
  /** A notice with nothing to undo ("Added to History"): it goes sooner (Aron, 1 Dec). */
  brief?: boolean
  /** This tab lost the extension: Reload page is the one button that can help (★D1, 2 Dec). */
  reload?: boolean
}

/** How long a toast stays when nothing holds it: an error longest, a notice with nothing to undo shortest. */
const toastMs = (toast: BookmarkToast) => toast.tone === 'error' ? 8000 : toast.brief ? 3500 : 6000

interface MomentBookmarksValue {
  /** False without a channel and a stream or VOD to save against; cards then show no bookmark. */
  canSave: boolean
  /** How many saves this panel's stream or replay has (the top's Your saves widget). */
  saved: number
  replay: {
    id?: string
    find: () => Promise<string | null>
    delta: number
    open: (id: string, seconds: number) => Promise<void>
  }
  busy: boolean
  savedFor: (target: Pick<BookmarkTarget, 'kind' | 'offsetSeconds'>) => PulseBookmark | undefined
  /** Saves the target, or removes the save it shows. */
  toggle: (target: BookmarkTarget) => void
  toast: BookmarkToast | null
  dismissToast: () => void
  openSettings: (section: 'moments' | 'moments-history' | 'supporter') => void
}

const MomentBookmarksContext = createContext<MomentBookmarksValue | null>(null)

/** Null outside the panel (demo cards, tests): no bookmark is offered there. */
export const useMomentBookmarks = () => useContext(MomentBookmarksContext)

/** The worker could not save without a linked account (a lapsed link). */
const needsAccount = (code: string) => /account_authorization_required|account_identity_changed/.test(code)

/** The bridge's answer once this tab has lost the extension (it updated or reloaded). */
const disconnected = (code: string) => code === 'extension_context_invalidated'

function problem(error: unknown): Pick<BookmarkToast, 'text' | 'connect' | 'reload'> {
  const code = error instanceof Error ? error.message : String(error ?? '')
  // The worker keeps no bookmarks from a private window, signed in or not: no button can change that.
  if (code === 'private_window_no_bookmarks') return { text: 'Private windows keep no bookmarks.' }
  // With sign-in compiled off nobody can make an account: only an invited
  // tester whose link lapsed is sent to settings to reconnect.
  if (needsAccount(code)) return { text: TWITCH_SIGNIN_ENABLED ? 'Connect your free Pulse account to bookmark.' : 'Reconnect your account in settings to bookmark.', connect: true }
  if (code === 'account_hosted_only') return { text: 'Bookmarks need the hosted StreamPulse connection.' }
  if (disconnected(code)) return { text: 'Extension disconnected. Reload the page to bookmark.', reload: true }
  if (code === 'bookmark_not_found') return { text: 'That bookmark was already removed.' }
  // The device store is full (myMomentsStore's 2 MiB allowance): retrying cannot help, so say what does, in My Moments' own words.
  if (/allowance|quota/i.test(code)) return { text: 'This browser’s storage is full. Remove or export some saves.' }
  return { text: 'Could not update this bookmark. Try again.' }
}

const SYNC_HINT_KEY = 'pulseBookmarkSyncHintShown'

/** True once per browser: the first save kept on this device says sign-in syncs it. */
async function firstDeviceSave(): Promise<boolean> {
  if (!TWITCH_SIGNIN_ENABLED) return false
  try {
    const local = globalThis.chrome?.storage?.local
    if (!local) return false
    if ((await local.get(SYNC_HINT_KEY))[SYNC_HINT_KEY]) return false
    await local.set({ [SYNC_HINT_KEY]: true })
    return true
  } catch {
    return false
  }
}

const NO_OFFSETS: readonly number[] = []

/**
 * An ended stream's archive, from stream history (LIST_PAST_VODS): only the
 * row with this exact stream id, never the channel's latest VOD.
 */
export async function endedStreamVodId(login: string, streamId: string): Promise<string | null> {
  const result = await sendBackgroundMessage({ type: 'LIST_PAST_VODS', login })
  return 'type' in result && result.type === 'PAST_VODS' ? result.items.find(item => item.streamId === streamId && item.videoId)?.videoId ?? null : null
}

/**
 * Free, on-demand bookmarks for the panel's moment cards. Account credentials
 * never leave the worker; without an account it keeps saves on this device.
 *
 * One provider holds the saves of the stream or VOD the panel shows, so the
 * chart's card, the Top Moments card and the rows agree on what is saved.
 */
export function MomentBookmarksProvider({ login, streamId, vodId, vodOriginDeltaSeconds, resolveVodId, gameAt, momentOffsets = NO_OFFSETS, notice, covered = false, children }: {
  login: string
  streamId?: string
  vodId?: string
  /**
   * How far `vodId`'s archive starts after the stream, from the same payload.
   * A save on that VOD keeps it, so its link lands on the moment.
   */
  vodOriginDeltaSeconds?: number
  /**
   * Finds the stream's archive when the page has no VOD id: the live archive,
   * or an ended stream's (`endedStreamVodId`). A save with only the stream
   * stays "Replay not linked" until My Moments links it (PAGE-1).
   */
  resolveVodId?: () => Promise<string | null>
  /** The game on screen at a stream second, kept on this device beside the save (src/shared/keptGame.ts). */
  gameAt?: (offsetSeconds: number) => KeptGame | undefined
  /** The listed moments' offsets, so a save near two goes to the nearer one. */
  momentOffsets?: readonly number[]
  /** Another note for the same slot, such as an arrival joining History; a new key shows it. */
  notice?: { key: number; text: string } | null
  /**
   * My Moments or the Settings window is over the panel. Both change saves
   * straight through the worker, so the saves are read again when it closes.
   */
  covered?: boolean
  children: ReactNode
}) {
  const [items, setItems] = useState<PulseBookmark[]>([])
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<BookmarkToast | null>(null)
  const [reviewRequested, setReviewRequested] = useState(false)
  const [reviewShown, reviewLeaving] = useExitPresence(reviewRequested)
  const generation = useRef(0)
  const pending = useRef(false)
  const toastKey = useRef(0)
  /** Counts this panel's own saves and removals, so a listing asked for before one never undoes it. */
  const edits = useRef(0)
  /** Numbers each listing, so only the newest one asked for is shown. */
  const asks = useRef(0)
  const hydrateRef = useRef<() => void>(() => undefined)
  const validVodId = vodId && /^\d+$/.test(vodId) ? vodId : undefined
  const canSave = Boolean(login && (streamId || validVodId))
  const filter = { login, streamId, vodId: streamId ? undefined : validVodId, contextVodId: validVodId }
  const inContext = (item: PulseBookmark) => (streamId ? item.streamId === streamId : item.vodId === validVodId)
  const offsetsRef = useRef(momentOffsets)
  offsetsRef.current = momentOffsets
  const resolveRef = useRef(resolveVodId)
  resolveRef.current = resolveVodId
  const deltaRef = useRef(vodOriginDeltaSeconds)
  deltaRef.current = vodOriginDeltaSeconds
  const gameAtRef = useRef(gameAt)
  gameAtRef.current = gameAt

  useEffect(() => {
    let active = true
    const reset = () => {
      generation.current++
      pending.current = false
      setItems([]); setToast(null); setBusy(false)
      setReviewRequested(false)
    }
    const hydrate = () => {
      const current = generation.current
      const since = edits.current
      if (!globalThis.chrome?.runtime?.id || !canSave) return
      const ask = ++asks.current
      // Display only. A signed-out or offline viewer still gets the bookmark;
      // a save reports what went wrong, and re-checks for duplicates first.
      void Promise.resolve(sendBackgroundMessage({ type: 'LIST_BOOKMARKS', ...filter, limit: 100 })).then(result => {
        if (!active || current !== generation.current || pending.current || since !== edits.current || ask !== asks.current) return
        if ('type' in result && result.type === 'BOOKMARKS' && !result.error) {
          // A whole listing replaces what was shown, so a save removed elsewhere
          // (My Moments, another tab) stops showing as saved. A longer one adds.
          setItems(previous => {
            if (!result.nextCursor) return result.items
            const merged = new Map(previous.map(item => [item.id, item]))
            for (const item of result.items) merged.set(item.id, item)
            return [...merged.values()]
          })
        }
      }).catch(() => undefined)
    }
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if ('pulseAccountRevision' in changes || 'backendUrl' in changes) { reset(); hydrate() }
    }
    // Back on this tab: the full-page library may have changed saves meanwhile.
    const shown = () => { if (document.visibilityState === 'visible') hydrate() }
    reset()
    hydrate()
    hydrateRef.current = hydrate
    const storage = globalThis.chrome?.storage?.onChanged
    storage?.addListener(changed)
    document.addEventListener('visibilitychange', shown)
    return () => {
      active = false; generation.current++; hydrateRef.current = () => undefined
      storage?.removeListener(changed); document.removeEventListener('visibilitychange', shown)
    }
  }, [login, streamId, validVodId])

  const wasCovered = useRef(covered)
  useEffect(() => {
    if (wasCovered.current && !covered) hydrateRef.current()
    wasCovered.current = covered
  }, [covered])

  const show = (next: Omit<BookmarkToast, 'key' | 'tone'> & { tone?: BookmarkToast['tone'] }) =>
    setToast({ tone: 'info', ...next, key: ++toastKey.current })

  useEffect(() => {
    if (notice) show({ text: notice.text, view: 'moments-history', brief: true })
  }, [notice?.key])

  /** Runs one bookmark change at a time; a change of account or stream drops its result. */
  async function run(work: (current: number) => Promise<void>) {
    if (pending.current) return
    const current = generation.current
    pending.current = true
    setBusy(true)
    try {
      await work(current)
    } catch (cause) {
      if (current === generation.current) show({ ...problem(cause), tone: 'error' })
    } finally {
      if (current === generation.current) { pending.current = false; setBusy(false) }
    }
  }

  async function create(input: CreatePulseBookmarkInput, current: number, restoreOf?: string) {
    // Only the payload's own VOD has this delta; an archive found by lookup has none.
    const delta = input.vodId && input.vodId === validVodId ? keptVodOriginDelta(deltaRef.current) : undefined
    const game = gameAtRef.current?.(input.offsetSeconds)
    const result = await sendBackgroundMessage({ type: 'SAVE_BOOKMARK', bookmark: input, ...(restoreOf ? { restoreOf } : {}),
      ...(delta === undefined ? {} : { vodOriginDeltaSeconds: delta }), ...(game ? { game } : {}) })
    if (current !== generation.current) return null
    if ('error' in result && result.error) throw new Error(result.error)
    if (!('type' in result) || result.type !== 'BOOKMARK') throw new Error('invalid_bookmark_response')
    edits.current++
    setItems(previous => [result.item, ...previous.filter(item => item.id !== result.item.id)])
    if (result.reviewRequest === true && !restoreOf) setReviewRequested(true)
    return { item: result.item, device: result.device === true }
  }

  async function remove(item: PulseBookmark, current: number) {
    const result = await sendBackgroundMessage({ type: 'REMOVE_BOOKMARK', id: item.id, login: item.login,
      ...(item.streamId ? { streamId: item.streamId } : {}), ...(item.vodId ? { vodId: item.vodId } : {}),
      ...(validVodId ? { contextVodId: validVodId } : {}) })
    if (current !== generation.current) return false
    if ('error' in result && result.error) throw new Error(result.error)
    if (!('type' in result) || result.type !== 'REMOVE_BOOKMARK') throw new Error('invalid_bookmark_response')
    edits.current++
    setItems(previous => previous.filter(other => other.id !== item.id))
    return true
  }

  // The account's note comes back with the save; the worker puts back the note it kept on this device.
  const restore = (item: PulseBookmark) => run(async current => {
    const restored = await create({ login: item.login, ...(item.streamId ? { streamId: item.streamId } : {}),
      ...(item.vodId ? { vodId: item.vodId } : {}), offsetSeconds: item.offsetSeconds, label: item.label,
      ...(item.notes ? { notes: item.notes } : {}), source: 'extension' }, current, item.id)
    if (restored) setToast(null)
  })

  const unsave = (item: PulseBookmark, undoing = false) => run(async current => {
    if (!await remove(item, current)) return
    if (undoing) setToast(null)
    else show({ text: `Removed at ${formatMomentOffset(item.offsetSeconds)}`, undo: () => void restore(item) })
  })

  const save = (target: BookmarkTarget) => run(async current => {
    const offset = Math.floor(target.offsetSeconds)
    if (!Number.isFinite(offset) || offset < 0) return
    // Every page, so a reload or an uncertain earlier answer never saves the
    // same moment twice.
    let cursor: string | undefined
    const seen = new Set<string>()
    do {
      const result = await sendBackgroundMessage({ type: 'LIST_BOOKMARKS', ...filter, limit: 100, ...(cursor ? { cursor } : {}) })
      if (current !== generation.current) return
      if ('error' in result && result.error) throw new Error(result.error)
      if (!('type' in result) || result.type !== 'BOOKMARKS') throw new Error('invalid_bookmark_response')
      const existing = matchBookmark(result.items.filter(inContext), target, offsetsRef.current)
      if (existing) {
        setItems(previous => [...previous.filter(item => item.id !== existing.id), existing])
        show({ text: `Already saved at ${formatMomentOffset(existing.offsetSeconds)}` })
        return
      }
      cursor = result.nextCursor
      if (cursor && (seen.has(cursor) || seen.size >= 50)) throw new Error('invalid_bookmark_pagination')
      if (cursor) seen.add(cursor)
    } while (cursor)

    // Without an archive id the save still goes through, stream-only.
    const archiveId = validVodId ?? await replay.find()
    if (current !== generation.current) return
    const saveVodId = archiveId && /^\d+$/.test(archiveId) ? archiveId : undefined
    const saved = await create({ login, streamId, ...(saveVodId ? { vodId: saveVodId } : {}), offsetSeconds: offset,
      label: target.label, source: 'extension' }, current)
    if (!saved) return
    const text = saved.device && await firstDeviceSave() ? 'Saved on this device · Sign in to sync' : `Saved at ${formatMomentOffset(offset)}`
    if (current !== generation.current) return
    show({ text, undo: () => void unsave(saved.item, true) })
  })

  // Card and action share one match and one clock. A changed stream replaces
  // this value, so a slow answer cannot arm a button for a previous selection.
  const replay = useMemo<MomentBookmarksValue['replay']>(() => {
    let match: Promise<string | null> | undefined
    return {
      id: validVodId,
      find: async () => {
        if (!streamId || vodId || !resolveRef.current) return null
        // Save can reuse a pending or confirmed match. A missing replay may
        // still appear later, so never keep a failed lookup.
        return match ??= resolveRef.current().catch(() => null).then(id => {
          if (id && /^[1-9]\d{0,19}$/.test(id)) return id
          match = undefined
          return null
        })
      },
      delta: validVodId ? vodOriginDeltaSeconds ?? 0 : 0,
      open: async (id, seconds) => {
        const current = generation.current
        const reply = await sendBackgroundMessage({ type: 'CLIP_REPLAY', login, vodId: id, seconds }).catch(() => null)
        if (current === generation.current && !(reply && 'ok' in reply && reply.ok)) show({ text: t('Could not confirm the Twitch clip editor.'), tone: 'error' })
      },
    }
  }, [login, streamId, validVodId, vodId, vodOriginDeltaSeconds])

  const scoped = items.filter(inContext)
  const value = useMemo<MomentBookmarksValue>(() => ({
    canSave,
    saved: scoped.length,
    replay,
    busy,
    savedFor: target => matchBookmark(scoped, target, momentOffsets),
    toggle: target => {
      const existing = matchBookmark(scoped, target, offsetsRef.current)
      void (existing ? unsave(existing) : save(target))
    },
    toast,
    dismissToast: () => setToast(null),
    openSettings: section => {
      void Promise.resolve(sendBackgroundMessage({ type: 'OPEN_SETTINGS_HOST', section })).then(result => {
        if ('error' in result && result.error) throw new Error(result.error)
      }).catch(cause => show(disconnected(cause instanceof Error ? cause.message : '')
        ? { text: 'Extension disconnected.', tone: 'error', reload: true }
        : { text: 'Could not open settings. Try again.', tone: 'error' }))
    },
    // The handlers read refs, or what these change with.
  }), [items, busy, toast, canSave, momentOffsets, login, streamId, validVodId, replay])

  return <MomentBookmarksContext.Provider value={value}>
    {children}
    {reviewShown ? <ReviewRequest leaving={reviewLeaving} onDismiss={() => setReviewRequested(false)} /> : null}
  </MomentBookmarksContext.Provider>
}

/** Only mounted for a selected card. Discovery never opens a tab or sends a watch. */
export function SelectedReplayClip({ replay, offset, about }: { replay: MomentBookmarksValue['replay']; offset: number; about?: boolean }) {
  const [match, setMatch] = useState<{ replay: typeof replay; id: string | null }>()
  const [opening, setOpening] = useState(false)
  useEffect(() => {
    if (replay.id) return
    let active = true
    void replay.find().catch(() => null).then(id => { if (active) setMatch({ replay, id }) })
    return () => { active = false }
  }, [replay])
  const id = replay.id ?? (match?.replay === replay ? match.id : undefined)
  const alignment = resolveVodOriginAlignment(replay.delta)
  const seconds = alignment.kind === 'aligned' ? Math.floor(offset - alignment.originDeltaSeconds) : -1
  const time = formatMomentOffset(seconds)
  const hint = t(about ? 'Opens replay at about {time} in a new tab' : 'Opens replay at {time} in a new tab').replace('{time}', time)
  const face = <>
    {t('Clip')}
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 9 9 3M3 3h6v6" /></svg>
  </>
  return (
    <div className="pulse-replay-action">
      {id === undefined ? <>
        {/* Clip's place is kept while its replay is looked up, so nothing in the row moves. */}
        <span className="pulse-action-chip pulse-sel-clip" aria-hidden="true" data-pending="true">{face}</span>
        <span className="pulse-sr-only" role="status">{t('Checking for a replay…')}</span>
      </>
        : !id || !/^[1-9]\d{0,19}$/.test(id) || !Number.isSafeInteger(seconds) || seconds < 0
          ? <span role="status">{t('No replay for this moment.')}</span>
          // Where it opens is in the button's name and title; the arrow says it leaves the page.
          : <button type="button" className="pulse-action-chip pulse-sel-clip" data-moment-inspector-action="clip"
              aria-label={t('Clip on Twitch') + ' · ' + hint} title={hint} aria-busy={opening} aria-disabled={opening}
              onClick={event => {
                event.stopPropagation()
                if (opening) return
                setOpening(true)
                void replay.open(id, seconds).finally(() => setOpening(false))
              }}>
              {face}
            </button>}
    </div>
  )
}

/** The bookmark mark: an outline to save, filled once saved. */
export function BookmarkGlyph({ filled, size = 15 }: { filled: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M6 3h12v18l-6-4-6 4z" />
    </svg>
  )
}

/** My Moments, from a moments heading. Nothing outside the panel. */
export function MyMomentsLink() {
  const bookmarks = useMomentBookmarks()
  if (!bookmarks) return null
  return (
    <button
      type="button"
      className="pulse-my-moments-link"
      data-chart-action="true"
      data-moment-action="open-library"
      title="Open your bookmarks and history"
      onClick={() => bookmarks.openSettings('moments')}
    >
      {t('My Moments')}
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M3 1l4 4-4 4" stroke="currentColor" strokeWidth="1.6" fill="none" /></svg>
    </button>
  )
}

/**
 * Where a save went, with Undo. It floats over the bottom of the panel, so
 * nothing above it moves, and it waits while the pointer or focus is on it.
 */
export function MomentBookmarkToast() {
  const bookmarks = useMomentBookmarks()
  const current = bookmarks?.toast ?? null
  // A dismissed toast stays for its exit, showing what it said.
  const [shown, closing] = useExitPresence(current != null)
  const last = useRef(current)
  if (current) last.current = current
  const toast = current ?? (shown ? last.current : null)
  const [held, setHeld] = useState(false)
  const dismiss = bookmarks?.dismissToast
  // Undo and Escape hand focus back to the control the toast answered (Save stays put), not to the page.
  const [anchor, back] = useFocusReturn<HTMLDivElement>(current?.key)
  useEffect(() => {
    if (!current || held || !dismiss) return
    const timer = setTimeout(dismiss, toastMs(current))
    return () => clearTimeout(timer)
  }, [current, held, dismiss])
  useEffect(() => setHeld(false), [current?.key])
  if (!bookmarks) return null
  return (
    <div ref={anchor} className="pulse-bookmark-toast-anchor" data-chart-action="true" aria-live="polite">
      {toast ? (
        <div
          key={toast.key}
          className={closing ? 'pulse-bookmark-toast pulse-exit' : 'pulse-bookmark-toast'}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          data-bookmark-toast={toast.tone}
          onMouseEnter={() => setHeld(true)}
          onMouseLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          onKeyDown={event => { if (event.key === 'Escape') { dismiss?.(); back() } }}
          {...(closing ? EXITING : null)}
        >
          <span className="pulse-bookmark-toast-text">{toast.text}</span>
          {toast.undo ? (
            <button type="button" data-bookmark-toast-action="undo" onClick={() => { toast.undo!(); back() }}>{t('Undo')}</button>
          ) : null}
          {toast.reload ? (
            <button type="button" data-bookmark-toast-action="reload" onClick={() => window.location.reload()}>{t('Reload page')}</button>
          ) : toast.connect ? (
            <button type="button" data-moment-action="connect-account" onClick={() => bookmarks.openSettings('supporter')}>
              {TWITCH_SIGNIN_ENABLED ? 'Connect' : 'Settings'}
            </button>
          ) : (
            <button type="button" data-bookmark-toast-action="view" onClick={() => bookmarks.openSettings(toast.view ?? 'moments')}>View</button>
          )}
        </div>
      ) : null}
    </div>
  )
}
