import { useSyncExternalStore } from 'react'
import { fromHubMoment, type DiscoveryMoment } from './discoveryMoments'
import type { LiveWireMetricComparison, LiveWireMomentComparison } from './liveWire'

export const SAVED_MOMENTS_KEY = 'streampulse.saved-moments.v2'
export const LEGACY_SAVED_MOMENTS_KEY = 'streampulse.saved-moments.v1'
export const SAVED_MOMENTS_LIMIT = 200
/** Signed in, this list is the browser's copy of the account's, which holds up to 5,000 (accountSaves.ts). */
export const ACCOUNT_SAVED_MOMENTS_LIMIT = 5000
export interface SavedMoment extends DiscoveryMoment { savedAt: number; note?: string }
interface Snapshot { items: SavedMoment[]; warning: string }
let snapshot: Snapshot = { items: [], warning: '' }
let initialized = false
let sessionOnly = false
/** The stored list is a copy of the signed-in account's list, not this browser's own. */
let accountCopy = false
const listeners = new Set<() => void>()
const publish = () => listeners.forEach(listener => listener())
/** A save, removal or note made here; the account sync sends it on. */
export type SavedMomentChange = { kind: 'add' | 'remove' | 'note'; item: SavedMoment }
const changeListeners = new Set<(change: SavedMomentChange) => void>()
export function onSavedMomentChange(listener: (change: SavedMomentChange) => void): () => void {
  changeListeners.add(listener)
  return () => { changeListeners.delete(listener) }
}
const announce = (change: SavedMomentChange) => changeListeners.forEach(listener => listener(change))
const envelope = (items: SavedMoment[]) => JSON.stringify({ version: 2, legacyMerged: true, ...(accountCopy ? { account: true } : {}), items })
const cleanText = (value: unknown, limit: number): string | undefined => typeof value === 'string' && value.length <= limit && !/[\u0000-\u001f]/.test(value) ? value : undefined
const cleanEvidenceTime = (value: unknown): string | undefined => {
  const text = cleanText(value, 40)
  const time = text ? Date.parse(text) : NaN
  return Number.isFinite(time) && time > 0 && time <= 4_102_444_800_000 ? new Date(time).toISOString() : undefined
}
const finite = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number | undefined => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : undefined
const integer = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number | undefined => {
  const parsed = finite(value, min, max)
  return parsed != null && Number.isSafeInteger(parsed) ? parsed : undefined
}
function cleanComparisonMetric(value: unknown): LiveWireMetricComparison | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const row = value as Record<string, unknown>
  const states = ['ready', 'new_activity', 'warming', 'partial', 'unavailable'] as const
  if (!states.includes(row.state as typeof states[number])) return undefined
  const currentMeasuredMinutes = integer(row.currentMeasuredMinutes, 0, 100_000)
  const currentExpectedMinutes = integer(row.currentExpectedMinutes, 0, 100_000)
  const baselineMeasuredMinutes = integer(row.baselineMeasuredMinutes, 0, 100_000)
  const baselineExpectedMinutes = integer(row.baselineExpectedMinutes, 0, 100_000)
  const baselineCoveragePct = finite(row.baselineCoveragePct, 0, 100)
  if ([currentMeasuredMinutes, currentExpectedMinutes, baselineMeasuredMinutes, baselineExpectedMinutes, baselineCoveragePct].some(item => item == null)) return undefined
  const optional = (field: string, min: number, max: number) => row[field] == null ? undefined : finite(row[field], min, max)
  const currentPerMin = optional('currentPerMin', 0, 1_000_000_000)
  const baselinePerMin = optional('baselinePerMin', 0, 1_000_000_000)
  const absoluteDeltaPerMin = optional('absoluteDeltaPerMin', -1_000_000_000, 1_000_000_000)
  const changePct = optional('changePct', -1_000_000, 1_000_000)
  const multiplier = optional('multiplier', 0, 1_000_000)
  if ((row.currentPerMin != null && currentPerMin == null) || (row.baselinePerMin != null && baselinePerMin == null)
    || (row.absoluteDeltaPerMin != null && absoluteDeltaPerMin == null) || (row.changePct != null && changePct == null)
    || (row.multiplier != null && multiplier == null)) return undefined
  const reason = row.reason == null ? undefined : cleanText(row.reason, 300)
  if (row.reason != null && reason == null) return undefined
  return { state: row.state as LiveWireMetricComparison['state'], reason, currentPerMin, baselinePerMin, absoluteDeltaPerMin,
    changePct, multiplier, currentMeasuredMinutes: currentMeasuredMinutes!, currentExpectedMinutes: currentExpectedMinutes!,
    baselineMeasuredMinutes: baselineMeasuredMinutes!, baselineExpectedMinutes: baselineExpectedMinutes!, baselineCoveragePct: baselineCoveragePct! }
}
function cleanComparison(value: unknown): LiveWireMomentComparison | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const row = value as Record<string, unknown>
  const window = row.baselineWindow && typeof row.baselineWindow === 'object' && !Array.isArray(row.baselineWindow) ? row.baselineWindow as Record<string, unknown> : null
  const evidence = row.evidence && typeof row.evidence === 'object' && !Array.isArray(row.evidence) ? row.evidence as Record<string, unknown> : null
  // Older v2 saves used ircBound. Never override an explicit false or repair malformed current evidence.
  const chatAvailable = evidence && Object.prototype.hasOwnProperty.call(evidence, 'chatAvailable')
    ? evidence.chatAvailable : evidence?.ircBound
  const eventAt = finite(row.eventAt, 1, 4_102_444_800_000)
  const start = window && finite(window.start, 1, 4_102_444_800_000)
  const end = window && finite(window.end, 1, 4_102_444_800_000)
  const expectedMinutes = window && integer(window.expectedMinutes, 0, 100_000)
  const measuredMinutes = window && integer(window.measuredMinutes, 0, 100_000)
  const coveragePct = window && finite(window.coveragePct, 0, 100)
  const chat = cleanComparisonMetric(row.chat)
  const emotes = cleanComparisonMetric(row.emotes)
  if (row.baselineKind !== 'current_stream_measured_average_before_event' || !eventAt || !start || !end
    || expectedMinutes == null || measuredMinutes == null || coveragePct == null || !chat || !emotes || !evidence
    || typeof chatAvailable !== 'boolean' || typeof evidence.eventRollupAvailable !== 'boolean') return undefined
  const evidenceMeasured = integer(evidence.baselineMeasuredMinutes, 0, 100_000)
  const evidenceExpected = integer(evidence.baselineExpectedMinutes, 0, 100_000)
  const evidenceCoverage = finite(evidence.baselineCoveragePct, 0, 100)
  if (evidenceMeasured == null || evidenceExpected == null || evidenceCoverage == null) return undefined
  return { baselineKind: row.baselineKind, eventAt, baselineWindow: { start, end, expectedMinutes, measuredMinutes, coveragePct }, chat, emotes,
    evidence: { chatAvailable, eventRollupAvailable: evidence.eventRollupAvailable,
      baselineMeasuredMinutes: evidenceMeasured, baselineExpectedMinutes: evidenceExpected, baselineCoveragePct: evidenceCoverage } }
}
function cleanTopEmotes(value: unknown): NonNullable<DiscoveryMoment['topEmotes']> | undefined {
  if (!Array.isArray(value)) return undefined
  const items = value.slice(0, 5).flatMap(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const row = item as Record<string, unknown>
    const name = cleanText(row.name, 100)
    if (!name) return []
    const provider = row.provider == null ? undefined : cleanText(row.provider, 40)
    const count = row.count == null ? undefined : finite(row.count, 0, 1_000_000_000)
    const id = row.id == null ? undefined : cleanText(row.id, 100)
    if ((row.provider != null && provider == null) || (row.count != null && count == null) || (row.id != null && id == null)) return []
    return [{ name, provider, count, ...(id ? { id } : {}) }]
  })
  return items.length ? items : undefined
}

/** Allowlist bounded public evidence: never persist media URLs, source IDs, credentials, or handoff grants. */
export function savedMomentRecord(moment: DiscoveryMoment & { note?: string }, savedAt = Date.now()): SavedMoment {
  const chatPerMin = finite(moment.chatPerMin)
  const emotesPerMin = finite(moment.emotesPerMin)
  const comparison = cleanComparison(moment.comparison)
  const topEmotes = cleanTopEmotes(moment.topEmotes)
  const revision = integer(moment.revision, 1)
  const evidenceAsOf = cleanEvidenceTime(moment.evidenceAsOf)
  const storyId = cleanText(moment.storyId, 220)
  const measurementScope = ['verified_minute', 'detector_snapshot'].includes(moment.measurementScope ?? '') ? moment.measurementScope : undefined
  return { key: moment.key, login: moment.login, streamId: moment.streamId, offsetSeconds: moment.offsetSeconds,
    label: moment.label.slice(0, 300), provenance: 'saved', savedAt,
    ...(moment.publicMomentId ? { publicMomentId: moment.publicMomentId } : {}), ...(moment.at == null ? {} : { at: moment.at }),
    ...(moment.displayName ? { displayName: moment.displayName.slice(0, 100) } : {}), ...(moment.category ? { category: moment.category.slice(0, 150) } : {}),
    ...(chatPerMin == null ? {} : { chatPerMin }), ...(emotesPerMin == null ? {} : { emotesPerMin }),
    ...(evidenceAsOf ? { evidenceAsOf } : {}), ...(measurementScope ? { measurementScope } : {}),
    ...(comparison ? { comparison } : {}), ...(moment.reactionSignal === 'chat' || moment.reactionSignal === 'emotes' ? { reactionSignal: moment.reactionSignal } : {}),
    ...(topEmotes ? { topEmotes } : {}), ...(revision == null ? {} : { revision }), ...(storyId ? { storyId } : {}),
    ...(typeof moment.note === 'string' ? { note: moment.note.slice(0, 1000) } : {}) }
}
export function parseSavedMoments(raw: string | null): SavedMoment[] {
  if (!raw) return []
  // The account's copy may hold up to 5,000 moments; this browser's own list keeps its 500 KB cap.
  if (raw.length > 5_000_000) throw new Error('Saved data is too large')
  const envelope = JSON.parse(raw)
  if (envelope?.account !== true && raw.length > 500_000) throw new Error('Saved data is too large')
  const limit = envelope?.account === true ? ACCOUNT_SAVED_MOMENTS_LIMIT : SAVED_MOMENTS_LIMIT
  if (![1, 2].includes(envelope?.version) || !Array.isArray(envelope.items) || envelope.items.length > limit) throw new Error('Unsupported saved data')
  const unique = new Map<string, SavedMoment>()
  for (const row of envelope.items) {
    if (!row || typeof row.label !== 'string' || row.label.length > 300 || !Number.isFinite(row.savedAt) || row.savedAt <= 0) throw new Error('Invalid saved moment')
    const moment = fromHubMoment({ publicMomentId: row.publicMomentId, login: row.login, streamId: row.streamId,
      offsetSeconds: row.offsetSeconds, at: row.at, label: row.label, displayName: row.displayName, category: row.category,
      chatPerMin: envelope.version === 2 ? finite(row.chatPerMin) : undefined,
      emotesPerMin: envelope.version === 2 ? finite(row.emotesPerMin) : undefined,
      comparison: envelope.version === 2 ? cleanComparison(row.comparison) : undefined,
      kind: envelope.version === 2 ? row.reactionSignal : undefined,
      topEmotes: envelope.version === 2 ? cleanTopEmotes(row.topEmotes) : undefined })
    if (!moment) throw new Error('Invalid saved identity')
    // Loading historical metadata must not replace its rates with a newer adapter's
    // preferred comparison values. Retain the saved scope only when supported.
    const verifiedRates = moment.measurementScope === 'verified_minute'
      && moment.chatPerMin === row.chatPerMin && moment.emotesPerMin === row.emotesPerMin
    moment.chatPerMin = envelope.version === 2 ? finite(row.chatPerMin) : undefined
    moment.emotesPerMin = envelope.version === 2 ? finite(row.emotesPerMin) : undefined
    moment.measurementScope = envelope.version !== 2 ? undefined
      : row.measurementScope === 'detector_snapshot' ? 'detector_snapshot'
        : row.measurementScope === 'verified_minute' && verifiedRates ? 'verified_minute' : undefined
    moment.evidenceAsOf = envelope.version === 2 ? cleanEvidenceTime(row.evidenceAsOf) : undefined
    moment.revision = envelope.version === 2 ? integer(row.revision, 1) : undefined
    moment.storyId = cleanText(row.storyId, 220)
    unique.set(moment.key, savedMomentRecord({ ...moment, note: row.note }, row.savedAt))
  }
  return [...unique.values()]
}
function mergeSavedMoments(current: SavedMoment[], legacy: SavedMoment[]): SavedMoment[] {
  const merged = new Map(current.map(item => [item.key, item]))
  for (const item of legacy) {
    const existing = merged.get(item.key)
    // Keep v2's measured evidence on duplicate identities. The candidate v1
    // writer was the only version that supported notes, so bring those across.
    if (existing) {
      if (existing.note == null && item.note != null) merged.set(item.key, { ...existing, note: item.note })
    } else merged.set(item.key, item)
  }
  return [...merged.values()]
}
function readStored(): { items: SavedMoment[]; migrated: boolean; warning?: string } {
  const current = window.localStorage.getItem(SAVED_MOMENTS_KEY)
  let currentItems: SavedMoment[]
  try {
    currentItems = parseSavedMoments(current)
    accountCopy = current != null && JSON.parse(current)?.account === true
  }
  catch {
    // Do not overwrite an unreadable v2 envelope. A readable v1 list is still
    // useful as a session-only backup, including its local notes.
    const legacy = window.localStorage.getItem(LEGACY_SAVED_MOMENTS_KEY)
    if (legacy == null) throw new Error('Unreadable saved data')
    return { items: parseSavedMoments(legacy), migrated: false,
      warning: 'Current saved data could not be read. Older saves remain visible for this session only; neither stored list was overwritten.' }
  }
  // A successful union migration makes v2 authoritative. Keep v1 as a
  // rollback copy without resurrecting a row removed from v2 on every read.
  if (current != null && JSON.parse(current)?.legacyMerged === true) return { items: currentItems, migrated: false }
  const legacy = window.localStorage.getItem(LEGACY_SAVED_MOMENTS_KEY)
  if (legacy == null) return { items: currentItems, migrated: false }
  try { return { items: mergeSavedMoments(currentItems, parseSavedMoments(legacy)), migrated: true } }
  catch {
    if (current == null) throw new Error('Unreadable saved data')
    return { items: currentItems, migrated: false,
      warning: 'An older saved list could not be read. Current saves remain visible; changes are available for this session only; stored data was not overwritten.' }
  }
}
function loadStored(): Snapshot {
  const stored = readStored()
  if (stored.warning) { sessionOnly = true; return { items: stored.items, warning: stored.warning } }
  if (!stored.migrated) return { items: stored.items, warning: '' }
  if (stored.items.length > SAVED_MOMENTS_LIMIT) {
    sessionOnly = true
    return { items: stored.items, warning: 'The two saved lists contain more than 200 distinct moments. Both remain visible for this session; stored data was not overwritten.' }
  }
  try {
    window.localStorage.setItem(SAVED_MOMENTS_KEY, envelope(stored.items))
    return { items: stored.items, warning: '' }
  } catch {
    sessionOnly = true
    return { items: stored.items, warning: 'Saved data was loaded, but could not be upgraded. Changes are available for this session only; existing stored data was not overwritten.' }
  }
}
function initialize() {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  try { snapshot = loadStored() }
  catch { sessionOnly = true; snapshot = { items: [], warning: 'Saved data could not be read. Saves are available for this session only; existing stored data was not overwritten.' } }
}
function refreshStored() {
  if (sessionOnly) return
  try {
    const stored = loadStored()
    // Keep getSnapshot referentially stable when localStorage still contains
    // the same bounded records. useSyncExternalStore treats every new object
    // as a store change; replacing this snapshot during saved-detail hydration
    // could otherwise create a render/refresh loop even when nothing changed.
    if (JSON.stringify(stored.items) !== JSON.stringify(snapshot.items) || stored.warning !== snapshot.warning) {
      snapshot = stored
    }
  }
  catch { sessionOnly = true; snapshot = { ...snapshot, warning: 'Saved data could not be read. Saves are available for this session only; existing stored data was not overwritten.' } }
}
function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== SAVED_MOMENTS_KEY && event.key !== LEGACY_SAVED_MOMENTS_KEY) return
  refreshStored(); publish()
}
function persist(items: SavedMoment[]) {
  let warning = snapshot.warning
  if (!sessionOnly) {
    try { window.localStorage.setItem(SAVED_MOMENTS_KEY, envelope(items)) }
    catch { sessionOnly = true; warning = 'Storage unavailable. Saves are available for this session only.' }
  }
  snapshot = { items, warning }; publish()
}

/** This browser's list as it stands, and whether it is the account's copy. */
export function savedMomentsNow(): { items: SavedMoment[]; account: boolean } {
  initialize(); refreshStored()
  return { items: snapshot.items, account: accountCopy }
}
/**
 * Makes the list the account's copy (signed in), or this browser's own again.
 * Moments already here keep their measured evidence; the account brings the
 * identity, label, note and save time.
 */
export function replaceSavedMoments(items: SavedMoment[], { account }: { account: boolean }): void {
  initialize(); refreshStored()
  const here = new Map(snapshot.items.map(item => [item.key, item]))
  const next = items.slice(0, account ? ACCOUNT_SAVED_MOMENTS_LIMIT : SAVED_MOMENTS_LIMIT).map(item => {
    const previous = here.get(item.key)
    return previous ? savedMomentRecord({ ...previous, label: item.label, note: item.note, provenance: 'saved' }, item.savedAt) : item
  })
  if (accountCopy === account && JSON.stringify(next) === JSON.stringify(snapshot.items)) return
  accountCopy = account
  // A full save is the point of this call, so a list that was session-only
  // (an unreadable copy) is replaced rather than kept beside it.
  sessionOnly = false
  persist(next)
}
/** Sign-out (Aron's O1 pick): the account keeps everything, so this browser keeps nothing. */
export function clearSavedMoments(): void {
  initialize()
  try {
    window.localStorage.removeItem(SAVED_MOMENTS_KEY)
    window.localStorage.removeItem(LEGACY_SAVED_MOMENTS_KEY)
  } catch { /* Nothing stored to clear. */ }
  accountCopy = false
  sessionOnly = false
  snapshot = { items: [], warning: '' }; publish()
}
export function refreshSavedMoment(moment: DiscoveryMoment): boolean {
  initialize()
  refreshStored()
  const index = snapshot.items.findIndex(item => item.key === moment.key)
  if (index < 0) return false
  const previous = snapshot.items[index]!
  const enriched = { ...previous } as DiscoveryMoment
  for (const [key, value] of Object.entries(moment)) if (value !== undefined) Object.assign(enriched, { [key]: value })
  const next = savedMomentRecord({ ...enriched, note: previous.note, provenance: 'saved' }, previous.savedAt)
  if (JSON.stringify(previous) === JSON.stringify(next)) return false
  const items = [...snapshot.items]
  items[index] = next
  persist(items)
  return true
}
export function toggleSavedMoment(moment: DiscoveryMoment): string {
  initialize()
  refreshStored()
  const existing = snapshot.items.find(item => item.key === moment.key)
  if (existing) {
    persist(snapshot.items.filter(item => item.key !== moment.key))
    announce({ kind: 'remove', item: existing })
    return 'Removed from saved moments.'
  }
  if (accountCopy ? snapshot.items.length >= ACCOUNT_SAVED_MOMENTS_LIMIT : snapshot.items.length >= SAVED_MOMENTS_LIMIT) {
    return accountCopy ? '5,000 saved moments reached. Remove a saved moment before adding another.' : '200 saved moments reached. Remove a saved moment before adding another.'
  }
  const item = savedMomentRecord(moment)
  persist([item, ...snapshot.items])
  announce({ kind: 'add', item })
  return sessionOnly ? 'Saved for this session only.' : accountCopy ? 'Saved to your account.' : 'Saved on this device.'
}
export function updateSavedMomentNote(key: string, note: string): string {
  initialize(); refreshStored()
  if (!snapshot.items.some(item => item.key === key)) return 'This moment is no longer saved.'
  const items = snapshot.items.map(item => item.key === key ? { ...item, note: note.slice(0, 1000) } : item)
  persist(items)
  announce({ kind: 'note', item: items.find(item => item.key === key)! })
  return sessionOnly ? 'Note saved for this session only.' : accountCopy ? 'Note saved to your account.' : 'Note saved on this device.'
}
function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => { listeners.delete(listener); if (!listeners.size) window.removeEventListener('storage', onStorage) }
}
const serverSnapshot: Snapshot = { items: [], warning: '' }
export function useSavedMoments() {
  initialize()
  return useSyncExternalStore(subscribe, () => snapshot, () => serverSnapshot)
}
