import { parseBookmarkPage } from '../shared/bookmarkPage.ts'
import type { CreatePulseBookmarkInput, PulseBookmark } from '../shared/messages.ts'
import type { DeviceBookmark, FirstSignInAnswer } from '../shared/myMoments.ts'
import type { BackupMoment } from '../shared/myMomentsBackup.ts'
import { keptVodOriginDelta } from '../shared/vodOriginAlignment.ts'
import { keptGame, type KeptGame } from '../shared/keptGame.ts'
import { replayAvailability, type LibraryMoment, type LibraryPreferences } from '../ui/library/model.ts'
import type { AccountHistorySync } from './historySync.ts'
import { streamKey } from './bookmarkReplay.ts'

export interface PersonalData {
  preferences: LibraryPreferences
  epoch: number
  history: LibraryMoment[]
  notes: Record<string, string>
  /**
   * Saves made without an account. They leave this database only through an
   * explicit "Add to account" (`import-device-saves`), which posts the hosted
   * bookmark shape each one keeps, and a save's VOD origin delta stays here.
   * Account scopes leave this empty.
   */
  bookmarks: DeviceBookmark[]
  /** Account scopes only: this browser's side of the account's synced history. */
  accountSync?: AccountHistorySync
  /**
   * Account scopes only: the replay found later for a hosted save made
   * stream-only, by bookmark id. The hosted bookmark itself cannot change.
   */
  replayLinks?: Record<string, string>
  /**
   * Account scopes only: the VOD origin delta the panel knew when this device
   * saved a hosted bookmark, by bookmark id, with the VOD it belongs to. The
   * hosted bookmark has no field for it; saves made elsewhere have none.
   */
  replayDeltas?: Record<string, { vodId: string; seconds: number }>
  /**
   * Account scopes only: the game the panel showed when this device saved a
   * hosted bookmark, by bookmark id. Never posted; saves made elsewhere have none.
   */
  saveGames?: Record<string, KeptGame>
  /**
   * The minutes of each replay watched here, by stream id, for the recap's
   * "You missed". Part of History: added to only while it is on, kept as long,
   * and cleared with it. Never sent anywhere, whether or not the account syncs.
   */
  watched?: Record<string, WatchedStream>
  /**
   * The `|local` scope only: the Twitch accounts that signed in on this
   * browser, oldest first, and each one's answer to the one-time "move this
   * browser's saves" ask. Kept here, where no content script can read it.
   */
  firstSignIn?: { seen: string[]; answered: Record<string, FirstSignInAnswer> }
}
/** `ranges`: whole minutes from the stream's start, first and last included, in order. */
export interface WatchedStream { at: number; ranges: Array<[number, number]> }
const WATCHED_STREAMS = 60
const WATCHED_RANGES = 200
export const emptyPersonalData = (): PersonalData => ({ preferences: { captureHistory: false, retentionDays: 30 }, epoch: 0, history: [], notes: {}, bookmarks: [] })
type MomentKey = { channel: string; vodId: string | null; streamId?: string; offsetSeconds: number | null }
/** Channel, stream (or VOD) and whole second, like bookmarks and the account's history keys. */
export const momentIdentity = (m: MomentKey) => `${m.channel}:${m.streamId || m.vodId}:${m.offsetSeconds === null ? null : Math.floor(m.offsetSeconds)}`
export const bookmarkIdentity = (b: PulseBookmark) => momentIdentity({ channel: b.login, vodId: b.vodId ?? null, streamId: b.streamId, offsetSeconds: b.offsetSeconds })
/** The id history entries got before identities used whole seconds (`…:125.6`). */
const fractionalIdentity = (m: MomentKey) => `${m.channel}:${m.streamId || m.vodId}:${m.offsetSeconds}`
/**
 * Re-keys history written with a fractional second to the whole-second
 * identity, on the first read. Duplicates merge
 * into the newest jump; a note follows its moment unless the new id has one.
 */
function wholeSecondHistory(data: PersonalData): PersonalData {
  if (!data.history.some(m => m.id === fractionalIdentity(m) && m.id !== momentIdentity(m))) return data
  const notes = { ...data.notes }
  const byId = new Map<string, LibraryMoment>()
  for (const m of data.history) {
    const id = m.id === fractionalIdentity(m) ? momentIdentity(m) : m.id
    if (id !== m.id && notes[m.id] !== undefined) {
      if (notes[id] === undefined) notes[id] = notes[m.id]
      delete notes[m.id]
    }
    const prior = byId.get(id)
    if (!prior || (m.jumpedAt ?? 0) >= (prior.jumpedAt ?? 0)) byId.set(id, { ...m, id })
  }
  return { ...data, notes, history: [...byId.values()].sort((a, b) => (a.jumpedAt ?? 0) - (b.jumpedAt ?? 0)) }
}
export function prunePersonalData(data: PersonalData, now: number): PersonalData {
  // Records written before device bookmarks existed have no `bookmarks` field.
  let current = wholeSecondHistory(data.bookmarks ? data : { ...emptyPersonalData(), ...data })
  if (current.history.length > 1000 || current.history.some(m => !((m.historyExpiresAt ?? 0) > now))) {
    current = { ...current, history: current.history.filter(m => (m.historyExpiresAt ?? 0) > now).slice(-1000) }
  }
  if (current.watched) {
    const keepFrom = now - current.preferences.retentionDays * 86_400_000
    const all = Object.entries(current.watched)
    const kept = all.filter(([, seen]) => seen.at > keepFrom)
    if (kept.length !== all.length) current = { ...current, watched: Object.fromEntries(kept) }
  }
  // A queued identity also reveals what was watched. Remove orphaned keys
  // even when an older version already discarded the corresponding rows.
  const sync = current.accountSync
  if (sync?.pending.length) {
    const kept = new Set(current.history.map(momentIdentity))
    const pending = sync.pending.filter(key => sync.enabled && kept.has(key))
    if (pending.length !== sync.pending.length) current = { ...current, accountSync: { ...sync, pending } }
  }
  return current
}
/**
 * Idempotent per channel, stream (or VOD) and whole second, like the hosted
 * list. Rows must pass the hosted page parser, so an import can post them as-is.
 */
export function addDeviceBookmark(data: PersonalData, input: Pick<CreatePulseBookmarkInput, 'login' | 'streamId' | 'vodId' | 'offsetSeconds' | 'label'>
  & { vodOriginDeltaSeconds?: number; game?: unknown }, now: number): PersonalData {
  const at = new Date(now).toISOString()
  const [bookmark] = parseBookmarkPage({ items: [{ id: `local:${crypto.randomUUID()}`, login: input.login, offsetSeconds: Math.floor(input.offsetSeconds),
    label: (input.label ?? '').slice(0, 160), notes: '', source: 'extension', createdAt: at, updatedAt: at,
    ...(input.streamId ? { streamId: input.streamId } : {}), ...(input.vodId ? { vodId: input.vodId } : {}) }] }, 1).items
  if (!bookmark.streamId && !bookmark.vodId) throw new Error('invalid_bookmark_page')
  if (data.bookmarks.some(b => bookmarkIdentity(b) === bookmarkIdentity(bookmark))) return data
  // Only beside the VOD id it was reported for.
  const delta = bookmark.vodId ? keptVodOriginDelta(input.vodOriginDeltaSeconds) : undefined
  const game = keptGame(input.game)
  return { ...data, bookmarks: [...data.bookmarks, { ...bookmark, ...(delta === undefined ? {} : { vodOriginDeltaSeconds: delta }), ...(game ? { game } : {}) }] }
}
/** Keeps the game of a hosted save this device made; a game already kept stays. */
export function keepSaveGame(data: PersonalData, id: string, raw: unknown): PersonalData {
  const game = keptGame(raw)
  if (!game || data.saveGames?.[id]) return data
  return { ...data, saveGames: { ...data.saveGames, [id]: game } }
}
/** Keeps the delta of a hosted save this device made; a delta already kept stays. */
export function keepReplayDelta(data: PersonalData, id: string, vodId: string | undefined, raw: unknown): PersonalData {
  const seconds = vodId ? keptVodOriginDelta(raw) : undefined
  if (!vodId || seconds === undefined || data.replayDeltas?.[id]) return data
  return { ...data, replayDeltas: { ...data.replayDeltas, [id]: { vodId, seconds } } }
}
/** The delta a save's replay link takes: its own, or the one kept for its id while it names the same VOD. */
export function savedVodOriginDelta(b: DeviceBookmark, kept?: { vodId: string; seconds: number }): number | undefined {
  if (!b.vodId) return undefined
  return keptVodOriginDelta(kept && kept.vodId === b.vodId ? kept.seconds : b.vodOriginDeltaSeconds)
}
/**
 * Stream-only device saves take their stream's VOD id once it is known, by
 * `streamKey`. The row keeps its id and identity (the stream id still
 * leads it), so nothing is added or re-keyed.
 */
export function linkDeviceReplays(data: PersonalData, vods: ReadonlyMap<string, string>): PersonalData {
  let linked = false
  const bookmarks = data.bookmarks.map(b => {
    const vodId = !b.vodId && b.streamId ? vods.get(streamKey(b.login, b.streamId)) : undefined
    if (!vodId) return b
    linked = true
    return { ...b, vodId }
  })
  return linked ? { ...data, bookmarks } : data
}
/** Keeps the replay found for hosted stream-only saves, by bookmark id; a link already kept stays. */
export function linkAccountReplays(data: PersonalData, links: Record<string, string>): PersonalData {
  return { ...data, replayLinks: { ...links, ...data.replayLinks } }
}
/**
 * Import: a backup file's saves join this browser's own, oldest first and
 * keeping when each was saved. One this scope keeps already (same channel,
 * stream or VOD, and second), or that `have` lists, is skipped; nothing kept
 * is changed or removed. A new save's note comes with it.
 */
export function importSaves(data: PersonalData, saves: readonly BackupMoment[], have: ReadonlySet<string> = new Set()): PersonalData {
  let next = data
  for (const s of [...saves].sort((a, b) => a.at - b.at)) {
    if (have.has(momentIdentity(s))) continue
    const added = addDeviceBookmark(next, { login: s.channel, streamId: s.streamId, vodId: s.vodId ?? undefined, offsetSeconds: s.offsetSeconds,
      label: s.title === 'Saved moment' ? '' : s.title, vodOriginDeltaSeconds: s.vodOriginDeltaSeconds }, s.at)
    if (added === next) continue
    const id = added.bookmarks[added.bookmarks.length - 1].id
    next = s.note ? { ...added, notes: { ...added.notes, [id]: s.note } } : added
  }
  return next
}
/**
 * Import: a backup file's visits join History while it is on, each within
 * this browser's retention from when it was watched. A visit History lists
 * already keeps its own time.
 */
export function importHistory(data: PersonalData, history: readonly BackupMoment[], now: number): PersonalData {
  if (!data.preferences.captureHistory) return data
  const listed = new Set(data.history.map(m => m.id))
  const added: LibraryMoment[] = []
  for (const h of history) {
    const id = momentIdentity(h)
    const expires = h.at + data.preferences.retentionDays * 86400000
    if (listed.has(id) || expires <= now || h.at > now) continue
    listed.add(id)
    added.push({ id, channel: h.channel, title: h.title, vodId: h.vodId, ...(h.streamId ? { streamId: h.streamId } : {}), offsetSeconds: h.offsetSeconds,
      ...(h.vodOriginDeltaSeconds === undefined ? {} : { vodOriginDeltaSeconds: h.vodOriginDeltaSeconds }),
      availability: replayAvailability(h, h.at, now), note: '', jumpedAt: h.at, historyExpiresAt: expires })
  }
  if (!added.length) return data
  return { ...data, history: [...data.history, ...added].sort((a, b) => (a.jumpedAt ?? 0) - (b.jumpedAt ?? 0)).slice(-1000) }
}
/** The accounts kept in `firstSignIn`; an older one dropped from it would be asked again. */
const FIRST_SIGN_IN_ACCOUNTS = 20
/** Notes that `accountId` signed in on this browser, and its answer when given. */
export function noteFirstSignIn(data: PersonalData, accountId: string, answer?: FirstSignInAnswer): PersonalData {
  const current = data.firstSignIn ?? { seen: [], answered: {} }
  if (current.seen[current.seen.length - 1] === accountId && (!answer || current.answered[accountId] === answer) && data.firstSignIn) return data
  const seen = [...current.seen.filter(id => id !== accountId), accountId].slice(-FIRST_SIGN_IN_ACCOUNTS)
  const answered = Object.fromEntries(Object.entries({ ...current.answered, ...(answer ? { [accountId]: answer } : {}) }).filter(([id]) => seen.includes(id)))
  return { ...data, firstSignIn: { seen, answered } }
}
/** One more minute of a stream's replay watched; touching minutes join into one range. */
export function addWatchedMinute(data: PersonalData, stream: string, minute: number, now: number): PersonalData {
  if (!data.preferences.captureHistory) return data
  const ranges: Array<[number, number]> = []
  for (const [from, to] of [...data.watched?.[stream]?.ranges ?? [], [minute, minute] as [number, number]].sort((a, b) => a[0] - b[0])) {
    const last = ranges[ranges.length - 1]
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to)
    else ranges.push([from, to])
  }
  const others = Object.entries(data.watched ?? {}).filter(([id]) => id !== stream).sort((a, b) => b[1].at - a[1].at).slice(0, WATCHED_STREAMS - 1)
  return { ...data, watched: { ...Object.fromEntries(others), [stream]: { at: now, ranges: ranges.slice(0, WATCHED_RANGES) } } }
}
export function recordWatched(data: PersonalData, moment: LibraryMoment, epoch: number, now: number): PersonalData {
  const next = prunePersonalData(data, now)
  if (!data.preferences.captureHistory || data.epoch !== epoch) return next
  // A watch without a game keeps the one an earlier watch of the same moment kept.
  const { game: rawGame, ...rest } = moment
  const game = keptGame(rawGame) ?? next.history.find(m => m.id === moment.id)?.game
  const entry = { ...rest, ...(game ? { game } : {}), jumpedAt: now, historyExpiresAt: now + data.preferences.retentionDays * 86400000 }
  const sync = next.accountSync
  // While the account syncs, the jump waits in the queue until it is sent.
  const key = `${entry.channel}:${entry.streamId || entry.vodId}:${Math.floor(entry.offsetSeconds ?? 0)}`
  return { ...next, history: [...next.history.filter(m => m.id !== entry.id), entry].slice(-1000),
    ...(sync?.enabled ? { accountSync: { ...sync, pending: [...sync.pending.filter(k => k !== key), key] } } : {}) }
}
async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('pulse-my-moments-v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('personal')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
/** Removes one scope's record: an account's copy (history, notes) after this device leaves it. */
export async function deletePersonal(scope: string): Promise<void> {
  const db = await database()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('personal', 'readwrite')
      tx.objectStore('personal').delete(scope)
      tx.oncomplete = () => resolve()
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Local storage unavailable'))
    })
  } finally { db.close() }
}
/**
 * Reads one scope's record, or changes it, in one read-and-write transaction.
 * A read that meets an expired watch also takes it out of storage.
 */
export async function personalTransaction(scope: string, update?: (data: PersonalData) => PersonalData): Promise<PersonalData> {
  const db = await database()
  try {
    return await new Promise((resolve, reject) => {
      // Expiry and concurrent saves must share the same atomic read/write.
      // Reading an unchanged (or missing) scope never issues a put.
      const tx = db.transaction('personal', 'readwrite')
      const store = tx.objectStore('personal')
      const request = store.get(scope)
      let data: PersonalData | undefined
      let failure: unknown
      request.onsuccess = () => {
        try {
          const stored = request.result ?? emptyPersonalData()
          const now = Date.now()
          data = prunePersonalData(stored, now)
          if (update) {
            data = prunePersonalData(update(data), now)
            // Only a change can go over. A prune only makes the record smaller,
            // so the allowance never keeps an expired watch in storage.
            if (data !== stored && new TextEncoder().encode(JSON.stringify(data)).length > 2 * 1048576) throw new Error('Local data allowance reached. Export and remove notes or clear history.')
          }
          if (data !== stored) store.put(data, scope)
        } catch (error) { failure = error; tx.abort() }
      }
      tx.oncomplete = () => resolve(data!)
      // A read whose prune could not be written still shows nothing expired;
      // the next read tries again. A change that was not saved always says so.
      tx.onerror = tx.onabort = () => !update && data ? resolve(data) : reject(failure ?? tx.error ?? new Error('Local storage unavailable'))
    })
  } finally { db.close() }
}
