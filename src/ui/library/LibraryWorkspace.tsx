import { t } from '../uiText.ts'
import { PulseThemedSelect } from '../PulseThemedSelect.tsx'
import { useEffect, useId, useRef, useState } from 'react'
import { SwitchRow } from '../settingsWindow/sections.tsx'
import { PulseSectionCard } from '../PulseSectionCard.tsx'
import { PICTURE_LIMITS } from '../../shared/momentPictureStore.ts'
import { BACKUP_MAX_BYTES, parseMomentsBackup } from '../../shared/myMomentsBackup.ts'
import { DeviceSaveItem, LibraryDialog, MomentEditor, MomentListItem } from './LibraryPrimitives.tsx'
import { DAY, hasRecent, replayAvailability, visibleMoments, vodReplaySecond, type HistorySyncView, type LibraryMoment, type LibraryPreferences, type LibraryRepository, type LibrarySnapshot, type LibraryView, type MomentReference } from './model.ts'
import { useLibrary } from './useLibrary.ts'
import { MomentPreview, type MomentContextState } from './MomentPreview.tsx'
import type { MomentPresentation } from './MomentMedia.tsx'
import type { BookmarksState, DeviceBookmark } from '../../shared/myMoments.ts'
import { keptVodOriginDelta } from '../../shared/vodOriginAlignment.ts'
import { TWITCH_SIGNIN_ENABLED } from '../../shared/twitchSignIn.ts'
import { rememberMomentArrival } from '../../shared/momentArrival.ts'
import { buildAnalyticsUrl, DEFAULT_WEB_ANALYTICS_BASE_URL } from '../../shared/analyticsLinks.ts'
import { prefersReducedMotion, useFoldingRows, useReplayEntrance, useTabIndicator } from './motion.ts'
import { dayHeaders } from './momentDays.ts'
import { MomentsCards } from './MomentsCards.tsx'
import { EXIT_MS, EXITING, useExitPresence } from '../useExitPresence.ts'
import './library.css'

export interface LibraryWorkspaceProps {
  /** Account-scoped worker adapter. Never query a repository from a content script. */
  repository: LibraryRepository
  initialView?: LibraryView
  /** Device/account namespace change must remount this component or replace repository identity. */
  onExport: (json: string) => void | Promise<void>
  /** Optional display-only analysis projections keyed by canonical moment ID. */
  contexts?: Readonly<Record<string, MomentContextState>>
  presentations?: Readonly<Record<string, MomentPresentation>>
  /** Moments whose kept picture was looked for (the page's cards show No picture for one with none). */
  looked?: ReadonlySet<string>
  /** Like `contexts`, but shown in Preview only; list rows stay as they are. */
  previewContexts?: Readonly<Record<string, MomentContextState>>
  /** Called with the moments a Bookmarks or History page lists, each time that page changes. */
  onShowMoments?: (moments: readonly LibraryMoment[]) => void
  /** Called when a moment's Preview opens: a minute whose read failed is asked again (F1). */
  onPreviewMoment?: (moment: LibraryMoment) => void
  /** Portal origin for moment Analytics links; production when omitted. */
  analyticsOrigin?: string
  /**
   * Whether this build can create an account (Continue with Twitch). With
   * sign-in compiled off nobody can make one, so nothing here offers it.
   * Fixed at build time; a prop for tests only.
   */
  accountsOpen?: boolean
  now?: () => number
  /**
   * One part of My Moments on the StreamPulse page (board settings-window,
   * Phase 2): 'moments' is Saved and History, the My Moments section;
   * 'storage' is how long history is kept, space, sync and backup, shown
   * under it. Without it, all three tabs.
   */
  part?: 'moments' | 'storage'
}

const views: readonly { id: LibraryView; label: string }[] = [
  { id: 'saved', label: 'Saved' },
  { id: 'recent', label: 'History' },
  { id: 'storage', label: 'Storage & privacy' },
]

type Confirmation = { kind: 'remove'; moment: LibraryMoment } | { kind: 'clear' } | { kind: 'retention'; preferences: LibraryPreferences } | { kind: 'sync-off' }
  /** Add saves made without an account to it: one, or all when `moment` is absent. */
  | { kind: 'import'; moment?: LibraryMoment }

/** Same channel, broadcast and whole second: how the worker matches a bookmark to its history entry. */
function sameSource(a: MomentReference, b: MomentReference): boolean {
  const broadcast = a.streamId || a.vodId
  return !!broadcast && broadcast === (b.streamId || b.vodId) && a.channel.toLowerCase() === b.channel.toLowerCase()
    && a.offsetSeconds !== null && b.offsetSeconds !== null && Math.floor(a.offsetSeconds) === Math.floor(b.offsetSeconds)
}
/** A row's moment, or the same moment back under a new id (an account save after Undo). */
const sameRow = (a: LibraryMoment, b: LibraryMoment) => a.id === b.id || sameSource(a, b)
const rowId = (moment: LibraryMoment) => moment.id

/** Pre-link device saves as rows, newest first. Only the worker's linked snapshot carries any. */
function deviceSaveMoments(snapshot: LibrarySnapshot | null): LibraryMoment[] {
  const saves = snapshot && 'deviceBookmarks' in snapshot ? (snapshot as { deviceBookmarks: Partial<DeviceBookmark>[] }).deviceBookmarks : []
  return saves.flatMap(b => {
    if (typeof b.id !== 'string') return []
    const vodId = b.vodId ?? null
    const offsetSeconds = typeof b.offsetSeconds === 'number' ? b.offsetSeconds : null
    const savedAt = Date.parse(b.createdAt ?? '')
    const delta = vodId ? keptVodOriginDelta(b.vodOriginDeltaSeconds) : undefined
    return [{ id: b.id, channel: b.login ?? '', title: b.label || 'Saved moment', vodId, streamId: b.streamId, offsetSeconds,
      ...(delta === undefined ? {} : { vodOriginDeltaSeconds: delta }),
      availability: replayAvailability({ vodId, offsetSeconds }, Number.isFinite(savedAt) ? savedAt : undefined), ...(Number.isFinite(savedAt) ? { savedAt } : {}), note: b.notes ?? '' }]
  }).sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0) || a.id.localeCompare(b.id))
}

/** Saves (the account's and this device's) and History entries a snapshot lists: what an import added. */
function counts(snapshot: LibrarySnapshot) {
  return { saves: snapshot.moments.filter(m => m.savedAt !== undefined).length + deviceSaveMoments(snapshot).length,
    visits: snapshot.moments.filter(m => m.jumpedAt !== undefined).length }
}
/** History kept on this device before an account was linked; only an account's snapshot counts it. */
const deviceHistory = (snapshot: LibrarySnapshot) => 'deviceHistory' in snapshot ? Number((snapshot as { deviceHistory?: number }).deviceHistory) || 0 : 0

/**
 * My Moments with Sign in with Twitch compiled off (every store build today):
 * there is no account anyone can create, so the copy says where saves live
 * and offers no account action. It promises nothing until accounts ship.
 */
export const DEVICE_ONLY_INTRO = 'Find your way back to the stream. Bookmarks are free and stay in this browser, along with your notes and watched history.'
/** An account already linked, while nobody can make one (F15): its saves follow it, and no sign-up is promised. */
export const ACCOUNT_INTRO = 'Find your way back to the stream. Saves follow your Pulse account to every browser it’s connected in. Notes stay on this device. Watched history does too, unless you sync it to your account.'

/**
 * Names why the hosted list is missing and what to do about it.
 *
 * The worker distinguishes these; an earlier single "could not be loaded"
 * banner covered a missing sign-in, an expired link and a dead network alike,
 * so it could never point at the one action that resolves the common case.
 */
function BookmarksNotice({ state, onRetry, accountsOpen, deviceSection }: { state: BookmarksState; onRetry: () => void; accountsOpen: boolean; deviceSection: boolean }) {
  if (state === 'ready') return null
  // Without sign-in nobody can make an account, so a missing one is not a
  // problem to fix: no Connect button, and no Retry that could change nothing.
  // The page's intro already says saves stay in this browser: no box repeating it (F4).
  if (state === 'not_linked' && !accountsOpen) return null
  const linkable = state === 'not_linked' || state === 'expired'
  return (
    <PulseSectionCard
      // The device saves below already carry "Saved on this device"; it is said once.
      title={state === 'not_linked' ? deviceSection ? undefined : 'Saved on this device' : state === 'expired' ? 'Your account link expired' : 'Could not reach StreamPulse'}
      headingLevel={3}
    >
      <p className="pl-muted">
        {state === 'not_linked'
          ? 'Connect a free Pulse account and new bookmarks follow you to any device. Bookmarks, notes and watched history saved here stay on this device.'
          : linkable
            ? 'Saved moments sync through your account so they survive a reinstall. Notes stay on this device, and so does watched history unless you turn on history sync.'
            : 'Your account bookmarks could not be loaded, so they are not listed here. Nothing was changed; watched history and notes on this device are unaffected.'}
      </p>
      <div className="pl-row">
        {/* Retry only where a retry can change something: the unreachable state. */}
        {linkable ? <a className="pl-button pl-primary" href="#account">Connect account</a> : <button type="button" className="pl-button" onClick={onRetry}>{t('Retry')}</button>}
      </div>
    </PulseSectionCard>
  )
}

export function LibraryWorkspace({ repository, initialView = 'saved', onExport, contexts, presentations, previewContexts, onShowMoments, onPreviewMoment, analyticsOrigin, now = Date.now, accountsOpen = TWITCH_SIGNIN_ENABLED, part, looked }: LibraryWorkspaceProps) {
  const library = useLibrary(repository)
  const tabs = part === 'moments' ? views.filter(item => item.id !== 'storage') : views
  const [view, setView] = useState<LibraryView>(part === 'storage' ? 'storage' : tabs.some(item => item.id === initialView) ? initialView : 'saved')
  const [query, setQuery] = useState('')
  const [watchLater, setWatchLater] = useState(false)
  const [channel, setChannel] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<LibraryMoment | null>(null)
  // Preview follows its moment by source: a save or Undo can bring it back under a new id.
  const [preview, setPreview] = useState<LibraryMoment | null>(null)
  // Closed and playing its exit; it unmounts, and hands focus back, once that has run.
  const [previewClosing, setPreviewClosing] = useState(false)
  // The bookmark Preview just removed, kept for Undo; and one whose note Undo still has to put back.
  const [removed, setRemoved] = useState<LibraryMoment | null>(null)
  const [restore, setRestore] = useState<LibraryMoment | null>(null)
  // The History visit ✕ just removed, with when it was watched, for Undo.
  const [removedVisit, setRemovedVisit] = useState<{ moment: LibraryMoment; jumpedAt: number } | null>(null)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [localNotice, setLocalNotice] = useState('')
  const [clock, setClock] = useState(now())
  const heading = useRef<HTMLHeadingElement>(null)
  const tablist = useRef<HTMLDivElement>(null)
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([])
  // T2: one underline slides to the selected tab.
  useTabIndicator(tablist, tabButtons, tabs.findIndex(item => item.id === view))
  const resultsPanel = useRef<HTMLElement>(null)
  useReplayEntrance(resultsPanel, view)
  const feedback = useRef<HTMLDivElement>(null)
  const undoButton = useRef<HTMLButtonElement>(null)
  const count = useRef<HTMLParagraphElement>(null)
  // J1: once an action settles, its result is in view and has focus, so nobody
  // is left on the page body: Undo after a remove, the 'N moments' line after
  // paging or Clear filters (from the top of the list), else the message.
  // Only paging scrolls: the message and Undo stay in view at the top (sticky),
  // so a remove leaves the page where it was (item 5).
  const [focusNext, setFocusNext] = useState<'undo' | 'count' | 'feedback' | null>(null)
  useEffect(() => {
    if (!focusNext || library.busy) return
    setFocusNext(null)
    const target = (focusNext === 'undo' ? undoButton.current : focusNext === 'count' ? count.current : null) ?? feedback.current
    if (focusNext === 'count') target?.scrollIntoView?.({ block: 'start' })
    target?.focus({ preventScroll: true })
  })
  const id = useId()
  useEffect(() => {
    setEditing(null); setPreview(null); setPreviewClosing(false); setRemoved(null); setRestore(null); setRemovedVisit(null); setConfirmation(null); setQuery(''); setChannel(''); setWatchLater(false); setPage(1); setLocalNotice('')
  }, [repository])
  // Preview leaves with the exit before it unmounts (M3); with reduced motion it goes at once.
  function closePreview() {
    if (prefersReducedMotion()) { setPreview(null); setRemoved(null) }
    else setPreviewClosing(true)
  }
  useEffect(() => {
    if (!previewClosing) return
    const timer = window.setTimeout(() => { setPreviewClosing(false); setPreview(null); setRemoved(null) }, EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [previewClosing])
  useEffect(() => { const timer = window.setInterval(() => setClock(now()), 30_000); return () => window.clearInterval(timer) }, [now])
  useEffect(() => { setPage(1) }, [query, view, channel, watchLater])
  useEffect(() => { setLocalNotice('') }, [library.notice])
  function navigate(next: LibraryView, focus: 'heading' | 'tab' = 'heading') {
    setView(next); setQuery(''); setChannel(''); setWatchLater(false); setPage(1); setLocalNotice(''); setRemoved(null); setRemovedVisit(null); library.clearNotice()
    if (focus === 'heading') heading.current?.focus()
  }
  function navigateFromTab(index: number, event: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; preventDefault(): void }) {
    const { key } = event
    const next = key === 'ArrowRight' ? (index + 1) % tabs.length
      : key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
        : key === 'Home' ? 0
          : key === 'End' ? tabs.length - 1 : -1
    if (next === -1) return
    // The key moves between tabs, so the page must not scroll with it too.
    // A browser shortcut (Alt, Ctrl or Cmd held) keeps its own default.
    if (!event.altKey && !event.ctrlKey && !event.metaKey) event.preventDefault()
    navigate(tabs[next].id, 'tab')
    tabButtons.current[next]?.focus()
  }
  const snapshot = library.snapshot
  const bookmarksState: BookmarksState = snapshot && 'bookmarksState' in snapshot
    ? (snapshot as { bookmarksState: BookmarksState }).bookmarksState
    : 'ready'
  // Saves made before an account was linked; not uploaded, so list them where
  // they are rather than only counting them.
  const deviceMoments = deviceSaveMoments(snapshot)
  const deviceSaves = deviceMoments.length
  // The account list did not load: an empty Bookmarks tab would claim there are
  // none, beside a notice saying they could not be read.
  const accountListUnknown = bookmarksState === 'error' || bookmarksState === 'expired'
  // Unfiltered population decides whether filters are worth showing at all.
  const population = snapshot ? visibleMoments(snapshot, view, '', '', clock) : []
  const items = snapshot
    ? visibleMoments(snapshot, view, query, '', clock).filter(m => (!channel || m.channel === channel) && (view !== 'saved' || !watchLater || !hasRecent(m, clock)))
    : []
  const pageSize = 12
  const pages = Math.max(1, Math.ceil(items.length / pageSize))
  const currentPage = Math.min(page, pages)
  const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  // The rows as drawn: a removed one stays, folding away, until the fold has run (M3).
  // Rows drawn with the panel come in with its fade; later ones bring their own.
  const listScope = `${view}:${snapshot ? 'ready' : 'loading'}`
  const rows = useFoldingRows(pageItems, rowId, sameRow, listScope)
  // L1: a header over the first row of each day, with that day's count; rows keep only the time.
  const days = dayHeaders(rows.rows.map(row => row.item), moment => view === 'recent' ? moment.jumpedAt : moment.savedAt, clock, items)
  const deviceRows = useFoldingRows(deviceMoments, rowId, sameRow, listScope)
  const previewLive = preview ? snapshot?.moments.find(moment => moment.id === preview.id) ?? snapshot?.moments.find(moment => sameSource(moment, preview)) : undefined
  // Removed from Preview with nothing left in History: keep showing it, unsaved, for Undo.
  const previewMoment = previewLive ?? (preview && removed ? { ...removed, savedAt: undefined } : undefined)
  // Data keyed by the id Preview opened with still describes the moment after it comes back.
  const previewPresentation = previewMoment && preview ? presentations?.[previewMoment.id] ?? presentations?.[preview.id] : undefined
  const previewContext = previewMoment && preview ? previewContexts?.[previewMoment.id] ?? contexts?.[previewMoment.id] ?? previewContexts?.[preview.id] ?? contexts?.[preview.id] : undefined
  // The preview's Hub link opens the session page at this minute, the same link as the row's.
  const previewAnalysis = previewPresentation?.analysisUrl ?? (previewMoment?.streamId ? buildAnalyticsUrl({ webAnalyticsBaseUrl: analyticsOrigin ?? DEFAULT_WEB_ANALYTICS_BASE_URL,
    channelLogin: previewMoment.channel, streamId: previewMoment.streamId, offsetSeconds: previewMoment.offsetSeconds ?? undefined }) ?? undefined : undefined)
  const contentView = view === 'saved' || view === 'recent'
  // Told once per listed page, not per render: the latest callback and rows ride in a ref.
  const shown = useRef({ items: pageItems, notify: onShowMoments })
  shown.current = { items: pageItems, notify: onShowMoments }
  // The page's cards (part 'moments') tell it what they list themselves.
  const shownKey = contentView && part !== 'moments' && pageItems.length ? JSON.stringify(pageItems.map(moment => moment.id)) : ''
  useEffect(() => { if (shownKey) shown.current.notify?.(shown.current.items) }, [shownKey])
  // A Watch link leaves a note so the panel in the new tab locks that moment;
  // 10 s of it playing there then joins History, as after a jump in the panel.
  const openedLink = (moment: MomentReference) => {
    void rememberMomentArrival({ vodId: moment.vodId, offsetSeconds: moment.offsetSeconds, source: 'library',
      login: moment.channel, streamId: moment.streamId, title: moment.title,
      vodSecond: vodReplaySecond(moment), vodOriginDeltaSeconds: moment.vodOriginDeltaSeconds })
    setLocalNotice(snapshot?.preferences.captureHistory ? 'Opened on Twitch. 10 s of playback there adds it to History.' : 'Opened on Twitch.')
  }
  const modal = !!editing || !!confirmation || !!previewMoment
  const filtered = Boolean(query.trim() || channel || watchLater)
  async function exportAll() {
    setLocalNotice('')
    const json = await library.exportData()
    if (json !== null) {
      try {
        await onExport(json)
        setLocalNotice(bookmarksState === 'ready'
          ? 'Export prepared. It includes all your authorized records, not just these search results.'
          : bookmarksState === 'not_linked'
            ? 'Export prepared. It includes every moment and note on this device, not just these search results.'
            : 'Device export prepared. Cloud bookmarks were not included until your account connection is restored.')
      }
      catch { setLocalNotice('Could not prepare the download. Your data has not been changed.') }
      setFocusNext('feedback')
    }
  }
  function save(reference: MomentReference) { void library.run({ kind: 'save', reference }, 'Moment saved. It will remain when history expires.') }
  // Removing deletes the save and its note; Undo saves it again and puts the note back.
  async function removeFromPreview(moment: LibraryMoment, message = 'Bookmark removed.') {
    setRemoved(moment); setRestore(null); setRemovedVisit(null)
    const done = await library.run({ kind: 'unsave', id: moment.id }, message)
    if (!done) setRemoved(null)
    return done
  }
  async function undoRemove() {
    if (!removed) return
    if (await library.run({ kind: 'save', reference: removed, savedAt: removed.savedAt }, 'Back in Saved.')) { setRemoved(null); if (removed.note) setRestore(removed) }
  }
  // ✕ on History drops that one visit; a save of the same moment stays. Undo puts the visit back.
  async function removeVisit(moment: LibraryMoment) {
    if (moment.jumpedAt === undefined) return false
    setRemovedVisit({ moment, jumpedAt: moment.jumpedAt }); setRemoved(null)
    const done = await library.run({ kind: 'remove-visit', reference: moment }, 'Removed from History.')
    if (!done) setRemovedVisit(null)
    return done
  }
  // ✕ on a row: it folds away while the change runs, and opens back if the change fails (M3).
  function removeRow(moment: LibraryMoment, change: (moment: LibraryMoment) => Promise<boolean>) {
    setFocusNext('undo'); rows.close(moment)
    void change(moment).then(done => { if (!done) rows.cancel(moment) })
  }
  async function undoRemoveVisit() {
    if (!removedVisit) return
    if (await library.run({ kind: 'restore-visit', reference: removedVisit.moment, jumpedAt: removedVisit.jumpedAt }, 'Back in History.')) setRemovedVisit(null)
  }
  function changePreferences(value: LibraryPreferences) {
    if (!snapshot) return
    if (value.retentionDays < snapshot.preferences.retentionDays) setConfirmation({ kind: 'retention', preferences: value })
    else void library.run({ kind: 'preferences', value }, value.captureHistory ? `Local history enabled.${accountsOpen ? ' Cloud sync was not changed.' : ''}` : 'History paused. Existing records were not deleted.')
  }
  // Import (H4): reads the file Export makes, then adds only what this browser lacks.
  async function importFile(file: File) {
    setLocalNotice(''); setRemoved(null); setRemovedVisit(null)
    if (!snapshot) return
    // J1: the feedback line takes focus now and reads out the result when it lands.
    setFocusNext('feedback')
    if (file.size > BACKUP_MAX_BYTES) { setLocalNotice('That file is too large to be a My Moments export.'); return }
    let text: string
    try { text = await file.text() } catch { setLocalNotice('Couldn’t read that file. Try again.'); return }
    const backup = parseMomentsBackup(text)
    if (!backup) { setLocalNotice('That file isn’t a My Moments export.'); return }
    if (!backup.saves.length && !backup.history.length) { setLocalNotice('That export has no moments to add.'); return }
    const before = counts(snapshot)
    const historyOff = !snapshot.preferences.captureHistory
    const at = now()
    const old = historyOff ? 0 : backup.history.filter(h => h.at + snapshot.preferences.retentionDays * DAY <= at).length
    void library.run({ kind: 'import-backup', saves: backup.saves, history: backup.history }, next => {
      const after = counts(next)
      const added = Math.max(0, after.saves - before.saves) + Math.max(0, after.visits - before.visits)
      const skipped = Math.max(0, backup.saves.length + (historyOff ? 0 : backup.history.length - old) - added)
      return [`Added ${added} ${added === 1 ? 'moment' : 'moments'}.`,
        skipped ? `Skipped ${skipped} you already have.` : '',
        old ? `${old} watched ${old === 1 ? 'moment is' : 'moments are'} older than your history keeps.` : '',
        historyOff && backup.history.length ? 'History is off, so watched moments were not added.' : ''].filter(Boolean).join(' ')
    })
  }
  useEffect(() => {
    if (!restore || library.busy) return
    setRestore(null)
    const back = snapshot?.moments.find(moment => moment.savedAt !== undefined && sameSource(moment, restore))
    if (back && back.note !== restore.note) void library.run({ kind: 'edit', id: back.id, note: restore.note }, 'Back in Saved, with its note.')
  }, [restore, library.busy, library.run, snapshot])
  const syncing = snapshot?.historySync?.state === 'on'
  // An account's view says so even where nobody can make one (F15).
  const linked = !!snapshot && bookmarksState !== 'not_linked'
  const undoable = (removed && !preview) || removedVisit
  // Undo arrives with the message and plays its exit before it goes (M3).
  const [undoShown, undoLeaving] = useExitPresence(!!undoable)
  const message = localNotice || library.notice
  // Saves kept on this device from before an account was linked: under Saved, in both layouts.
  const deviceSection = deviceSaves ? <section className="pl-stack pl-device-saves" aria-labelledby={`${id}-device-saves`}>
    {/* Inside the page's Saved section (an h3) it is one level down. */}
    {part === 'moments' ? <h4 id={`${id}-device-saves`}>Saved on this device</h4> : <h3 id={`${id}-device-saves`}>Saved on this device</h3>}
    <p className="pl-muted">{deviceSaves === 1 ? '1 bookmark' : `${deviceSaves} bookmarks`} saved without an account {deviceSaves === 1 ? 'is' : 'are'} kept on this device, not in your account.{bookmarksState === 'ready' ? ' Add them to your account to keep them on every device where you sign in.' : ''}</p>
    {bookmarksState === 'ready' && deviceSaves > 1 ? <div className="pl-row"><button type="button" className="pl-button" disabled={library.busy} onClick={() => setConfirmation({ kind: 'import' })}>Add all to account</button></div> : null}
    <ul className="pl-list">{deviceRows.rows.map(({ item: moment, key, arrived }) => <DeviceSaveItem key={key} arrived={arrived} moment={moment} busy={library.busy} analyticsOrigin={analyticsOrigin}
      onRemove={moment => setConfirmation({ kind: 'remove', moment })}
      onImport={bookmarksState === 'ready' ? moment => setConfirmation({ kind: 'import', moment }) : undefined}
      onOpenLink={openedLink} />)}</ul>
  </section> : null
  const storage = (snapshot: LibrarySnapshot) => <StorageSettings snapshot={snapshot} busy={library.busy} accountsOpen={accountsOpen} onExport={() => void exportAll()} onClear={() => setConfirmation({ kind: 'clear' })}
    onImport={file => void importFile(file)}
    onHistorySync={enabled => enabled
      ? void library.run({ kind: 'history-sync', enabled: true }, 'History sync is on. This browser’s history is joining your account.')
      : setConfirmation({ kind: 'sync-off' })}
    onChange={changePreferences} />
  // On the StreamPulse page the window around it is the page's <main> (#settings-content).
  const Root = part ? 'div' : 'main'
  const rootProps = part ? { 'data-library-part': part } : { id: 'settings-content', tabIndex: -1, 'aria-label': 'My Moments settings' }
  return <Root className="pl-library" {...rootProps}>
    {part === 'storage' ? null : <>
      <div className="pl-page-heading"><div><h2 ref={heading} tabIndex={-1}>{t('My Moments')}</h2>
        <p className="pl-muted">{accountsOpen ? 'Find your way back to the stream. Bookmarks are free. Without an account they stay on this device; with a free Pulse account they follow you to any device. Notes stay on this device. Watched history does too, unless you sync it to your account.' : linked ? ACCOUNT_INTRO : DEVICE_ONLY_INTRO}</p></div></div>

      {/* ★M1: the StreamPulse page lists Saved and History on one page, with no tabs. */}
      {part === 'moments' ? null : <div ref={tablist} className="pl-tabs" role="tablist" aria-label="My Moments views">{tabs.map((item, index) => <button type="button" key={item.id}
        ref={element => { tabButtons.current[index] = element }}
        role="tab" id={`${id}-tab-${item.id}`} aria-controls={`${id}-panel-${item.id}`} tabIndex={view === item.id ? 0 : -1}
        className="pl-tab" aria-selected={view === item.id} onClick={() => navigate(item.id)}
        onKeyDown={event => navigateFromTab(index, event)}>{item.label}</button>)}</div>}
    </>}

    {/* Each new message arrives; the live region itself stays put so it is read out. */}
    <div className="pl-feedback-row"><div ref={feedback} className="pl-feedback" role="status" aria-live="polite" aria-atomic="true" tabIndex={-1}>{message ? <span key={message} className="pl-feedback-text">{message}</span> : null}</div>
      {undoShown ? <button ref={undoButton} type="button" className="pl-button pl-undo" data-leaving={undoLeaving || undefined} {...(undoLeaving ? EXITING : {})}
        disabled={library.busy} onClick={undoLeaving ? undefined : () => { setFocusNext('feedback'); void (removedVisit ? undoRemoveVisit() : undoRemove()) }}>{t('Undo')}</button> : null}</div>
    {library.error && !modal ? <div role="alert" className="pl-warning"><p>{library.error}</p>
      {!snapshot ? <button type="button" className="pl-button" onClick={library.retry}>Try loading again</button> : <p className="pl-muted">Your last loaded data is still available. Retry the action when ready.</p>}</div> : null}
    {library.loading ? <section aria-busy="true" aria-label="Loading My Moments" className="pl-stack"><p role="status">Loading your moments…</p>
      {[0, 1, 2].map(n => <div className="pl-skeleton" aria-hidden="true" key={n}><i /><span /><span /></div>)}</section> : null}
    {snapshot ? <>
      {view === 'saved' || part === 'moments' ? <BookmarksNotice state={bookmarksState} onRetry={library.retry} accountsOpen={accountsOpen} deviceSection={deviceSaves > 0} /> : null}
      {snapshot.sync.kind === 'offline' ? <p className="pl-warning">You’re offline. Local saves still work. Cloud changes have not been backed up yet.</p> : null}
      {part === 'moments' ? <section ref={resultsPanel} className="pl-library-results pl-mm" aria-label="Saved and History">
        <MomentsCards snapshot={snapshot} clock={clock} busy={library.busy} contexts={contexts} presentations={presentations} looked={looked} analyticsOrigin={analyticsOrigin}
          accountListUnknown={accountListUnknown} deviceSaves={deviceSaves} deviceSection={deviceSection} syncing={syncing} startOnHistory={initialView === 'recent'}
          onShowMoments={onShowMoments} onOpenLink={openedLink} onSave={save} onEdit={setEditing} onNotice={setLocalNotice}
          onRemoveSave={moment => { setFocusNext('undo'); void removeFromPreview(moment, 'Removed from Saved.') }}
          // Synced History clears only as a whole: no one-visit remove.
          onRemoveVisit={syncing ? undefined : moment => { setFocusNext('undo'); void removeVisit(moment) }}
          onHistorySwitch={() => changePreferences({ ...snapshot.preferences, captureHistory: !snapshot.preferences.captureHistory })} />
      </section> : contentView ? <>
        {/* One panel for every view: useReplayEntrance fades each new list in (T2). */}
        <section ref={resultsPanel} className="pl-library-results" id={`${id}-panel-${view}`} role="tabpanel" aria-labelledby={`${id}-tab-${view}`} tabIndex={-1} aria-label={tabs.find(v => v.id === view)?.label}>
          {view === 'recent' ? <div className="pl-switch-row">
            <div><strong id={`${id}-history`}>{t('History')}</strong><span className="pl-muted pl-block" id={`${id}-history-help`}>{syncing ? 'Keeps the moments you watch, synced to your account.' : 'Keeps moments you play for 10 seconds, on this browser only.'}
              {' It also keeps which minutes of a VOD you watched, only here, so a recap can show what you missed.'}
              {!snapshot.preferences.captureHistory && population.length ? ' While off, what it kept stays until it expires.' : ''}</span></div>
            {/* History's only on/off switch (★H1): Storage & privacy keeps how long it is kept, and sync. */}
            <button type="button" role="switch" className="pl-switch" aria-checked={snapshot.preferences.captureHistory} aria-labelledby={`${id}-history`} aria-describedby={`${id}-history-help`}
              disabled={library.busy} onClick={() => changePreferences({ ...snapshot.preferences, captureHistory: !snapshot.preferences.captureHistory })} />
          </div> : null}

          {/* Filters exist to narrow a list. With nothing to narrow they are three
              controls that cannot change the outcome. */}
          {population.length ? <div className="pl-search-row">
            <label className="pl-field" htmlFor={`${id}-search`}>Search moments
              <input id={`${id}-search`} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Channel, title or your note" /></label>
            <label className="pl-field">{t('Channel')}<PulseThemedSelect ariaLabel={t('Channel')} fullWidth value={channel} onChange={setChannel} options={[{value:'',label:'All channels'}, ...[...new Set(population.map(m=>m.channel))].sort().map(value=>({value,label:value}))]} /></label>
            {/* Watched means kept in History, so the box shows only while a save counts as watched. On the filter row (F4). */}
            {view === 'saved' && (watchLater || population.some(m => hasRecent(m, clock))) ? <label className="pl-check"><input type="checkbox" checked={watchLater} onChange={e=>setWatchLater(e.target.checked)} />Hide ones I’ve watched</label> : null}
          </div> : null}
          {items.length ? <p ref={count} className="pl-muted pl-count" role="status" tabIndex={-1}>{items.length} {items.length === 1 ? 'moment' : 'moments'}{query.trim() ? ' matching your search' : ''}</p> : null}

          {rows.rows.length ? <ul className="pl-list">{rows.rows.flatMap(({ item: moment, key, fold, arrived }, index) => [
            days[index] ? <li className="pl-day" key={`day-${days[index]!.key}`}><h3>{days[index]!.label} <span>· {days[index]!.count}</span></h3></li> : null,
            <MomentListItem key={key} fold={fold} arrived={arrived} moment={moment} recent={view === 'recent'} busy={library.busy}
            personalWorkspace analyticsOrigin={analyticsOrigin}
            presentation={presentations?.[moment.id]} context={contexts?.[moment.id]}
            onSave={save} onEdit={setEditing} onPreview={moment => { setPreviewClosing(false); setPreview(moment); setRemoved(null); setRemovedVisit(null); onPreviewMoment?.(moment) }}
            // Synced History clears only as a whole: no one-visit remove.
            onRemove={view === 'saved' ? moment => removeRow(moment, moment => removeFromPreview(moment, 'Removed from Saved.')) : syncing ? undefined : moment => removeRow(moment, removeVisit)}
            onOpenLink={openedLink} />])}</ul>
            : view === 'saved' && !filtered && accountListUnknown ? null
            : <div className="pl-empty"><h3>{filtered ? 'No matching moments' : view === 'recent' ? snapshot.preferences.captureHistory ? 'Nothing yet' : 'History is off' : deviceSaves ? 'No account saves yet' : 'No saves yet'}</h3>
              <p>{filtered ? 'Try a channel name, a word from your note, or clear the filters.'
                : view === 'recent' ? snapshot.preferences.captureHistory ? 'Jump to a moment and watch it for 10 seconds.' : 'Turn it on to find streams you watched again.'
                  : 'Choose Save on a Pulse moment. No replay is needed.'}</p>
              {filtered ? <button type="button" className="pl-button" onClick={() => { setQuery(''); setChannel(''); setWatchLater(false); setFocusNext('count') }}>Clear filters</button> : null}</div>}

          {pages > 1 ? <nav className="pl-row pl-between" aria-label="Moment pages"><button type="button" className="pl-button" disabled={currentPage === 1} onClick={() => { setPage(currentPage - 1); setFocusNext('count') }}>Previous</button>
            <span>Page {currentPage} of {pages}</span><button type="button" className="pl-button" disabled={currentPage === pages} onClick={() => { setPage(currentPage + 1); setFocusNext('count') }}>Next</button></nav> : null}

          {view === 'saved' ? deviceSection : null}
        </section>
      </> : part === 'storage' ? storage(snapshot) : <div className="pl-library-results" id={`${id}-panel-storage`} role="tabpanel" aria-labelledby={`${id}-tab-storage`} tabIndex={-1} aria-label="Storage and privacy">
        {storage(snapshot)}
      </div>}
      {part === 'storage' ? null : <p className="pl-footnote">Links, notes and moment pictures only · no video downloads</p>}
    </> : null}
    {preview && previewMoment ? <MomentPreview key={preview.id} moment={previewMoment} context={previewContext}
      presentation={previewAnalysis ? { ...previewPresentation, analysisUrl: previewAnalysis } : previewPresentation} busy={library.busy} error={library.error}
      removed={!!removed} closing={previewClosing} onClose={closePreview} onSave={save} onRemove={moment => void removeFromPreview(moment)} onUndo={() => void undoRemove()}
      onOpenLink={() => openedLink(previewMoment)} /> : null}
    {editing && snapshot ? <MomentEditor personalWorkspace key={editing.id} moment={editing} collections={snapshot.collections} supporter={false} busy={library.busy} error={library.error}
      onClose={() => setEditing(null)} onCommit={note => library.run({ kind: 'edit', id: editing.id, note }, 'Note saved on this device.')} /> : null}
    {confirmation ? <LibraryDialog title={confirmation.kind === 'clear' ? 'Clear history?' : confirmation.kind === 'remove' ? 'Remove bookmark?' : confirmation.kind === 'sync-off' ? 'Stop syncing history?'
      : confirmation.kind === 'import' ? confirmation.moment ? 'Add to your account?' : `Add ${deviceSaves} bookmarks to your account?` : 'Shorten history?'} canClose={!library.busy} onClose={() => setConfirmation(null)}>
      <p>{confirmation.kind === 'import' ? `${confirmation.moment ? 'This bookmark is' : 'These bookmarks are'} added to your StreamPulse account, so ${confirmation.moment ? 'it follows' : 'they follow'} you to every device where you sign in. Notes stay on this device. The copy kept here is removed once your account has it.`
        : confirmation.kind === 'clear' ? (syncing ? 'This removes history here, in your account and in your other signed-in browsers. Manual bookmarks and notes stay.' : 'This removes history. Manual bookmarks and notes stay.')
        : confirmation.kind === 'remove' ? deviceMoments.some(m => m.id === confirmation.moment.id)
          ? 'This removes the bookmark and its note from this device. Your account is not changed.'
          : 'This removes the bookmark and its note. A separately remembered jump may still appear until history expires.'
          : confirmation.kind === 'sync-off' ? 'This deletes the copy in your account, for every browser signed in to it. History kept on this device stays here.'
            : `Older history may expire${syncing ? ' in every browser signed in to your account' : ''}. Bookmarks are unaffected. Export or save anything you want to keep before continuing.`}</p>
      {library.error ? <p className="pl-error" role="alert">{library.error}</p> : null}
      <div className="pl-row"><button type="button" className="pl-button" disabled={library.busy} onClick={() => setConfirmation(null)}>Keep as is</button>
        <button type="button" className={confirmation.kind === 'import' ? 'pl-button' : 'pl-button pl-danger'} disabled={library.busy} onClick={async () => {
          const command = confirmation.kind === 'clear' ? { kind: 'clear-history' as const }
            : confirmation.kind === 'remove' ? { kind: 'unsave' as const, id: confirmation.moment.id }
              : confirmation.kind === 'import' ? { kind: 'import-device-saves' as const, ...(confirmation.moment ? { id: confirmation.moment.id } : {}) }
                : confirmation.kind === 'sync-off' ? { kind: 'history-sync' as const, enabled: false }
                  : { kind: 'preferences' as const, value: confirmation.preferences }
          if (await library.run(command, confirmation.kind === 'clear' ? 'History cleared. Bookmarks were kept.' : confirmation.kind === 'import' ? 'Added to your account.'
            : confirmation.kind === 'sync-off' ? syncOffNotice : 'Change saved.')) setConfirmation(null)
        }}>{confirmation.kind === 'import' ? library.busy ? 'Adding…' : 'Add to account' : library.busy ? 'Saving…' : 'Confirm change'}</button></div>
    </LibraryDialog> : null}
  </Root>
}

/** Says the account's copy is gone only once the account confirmed it. */
export const syncOffNotice = (next: Pick<LibrarySnapshot, 'historySync'>) => next.historySync?.state === 'off' && next.historySync.deleting
  ? 'History sync is off on this device, which kept its history. Your account’s copy is not deleted yet.'
  : 'History sync is off. Your account’s copy was deleted; this device kept its history.'
function syncedLabel(at: number, now: number): string {
  const minutes = Math.round((now - at) / 60_000)
  if (minutes < 1) return 'Synced just now.'
  if (minutes < 60) return `Synced ${minutes} min ago.`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `Synced ${hours} h ago.` : `Synced ${Math.round(hours / 24)} days ago.`
}

/** The account half of history: the switch, what it shares, and how the last sync went. */
export function HistorySyncCard({ sync, busy, onChange, now = Date.now(), accountsOpen = TWITCH_SIGNIN_ENABLED }: { sync: HistorySyncView; busy: boolean; onChange: (enabled: boolean) => void; now?: number; accountsOpen?: boolean }) {
  // No account can be made with sign-in compiled off: Saved already says accounts are coming (F15).
  if (sync.state === 'unavailable' || (sync.state === 'signed_out' && !accountsOpen)) return null
  return <div className="pulse-sw-card">
    <p className="pulse-sw-ct">Sync with your account</p>
    {sync.state === 'signed_out'
      ? <div className="pulse-sw-row"><span className="pulse-sw-hint">Connect a free Pulse account to see this history in your other browsers. History kept while signed out stays on this device.</span>
        <a className="pulse-secondary-btn" href="#account">Connect account</a></div>
      : <SwitchRow label="Sync watched history to your account" checked={sync.state === 'on'} disabled={busy} onChange={onChange}
        hint="Every browser signed in to your account shows the same history, and browsers that sign in later remember watched moments too (each can turn that off above). Up to 1,000 recent moments, kept for the period above. Notes stay on each device."
        note={sync.state === 'on' ? <span className="pulse-sw-hint" role="status">{sync.failed ? 'The last sync did not finish. It retries on its own; history on this device is safe.'
          : sync.syncedAt ? syncedLabel(sync.syncedAt, now) : 'Waiting for the first sync.'}{sync.pending ? ` ${sync.pending === 1 ? '1 moment is' : `${sync.pending} moments are`} waiting to be sent.` : ''}</span>
          : sync.state === 'off' && sync.deleting ? <span className="pulse-sw-hint" role="status">Off on this device. StreamPulse has not confirmed deleting your account’s copy yet. This device asks again on its own while it is signed in.</span>
          : <span className="pulse-sw-hint">Off. Only this browser keeps its history, and removing the extension removes it. Turn sync on to keep it through a reinstall.</span>} />}
  </div>
}

type RetentionDays = '7' | '30' | '90'
const RETENTION = (['7', '30', '90'] as const).map(days => ({ value: days, label: `${days} days` }))

export function StorageSettings({ snapshot, busy, onChange, onExport, onClear, onImport, onHistorySync, exportLabel = 'Export', accountsOpen = TWITCH_SIGNIN_ENABLED }: {
  snapshot: LibrarySnapshot; busy: boolean; onChange: (value: LibraryPreferences) => void; onExport: () => void; onClear: () => void
  /** A file chosen to import; Import is offered only with this. */
  onImport?: (file: File) => void
  onHistorySync?: (enabled: boolean) => void
  accountsOpen?: boolean
  exportLabel?: string
}) {
  const id = useId(); const preferences = snapshot.preferences; const storage = snapshot.storage
  const picker = useRef<HTMLInputElement>(null)
  const full = storage.usedBytes >= storage.limitBytes
  const syncing = snapshot.historySync?.state === 'on'
  return <>
    {/* History's on/off switch is on My Moments' History tab only (★H1, 2 Dec); what it keeps is said here. */}
    <div className="pulse-sw-card">
      <p className="pulse-sw-ct">{t('My Moments history')}</p>
      {/* A select, as before: a shorter period asks to confirm, so it changes only on a pick or Enter, never on an arrow key. */}
      <div className="pulse-sw-field">
        {/* History off still trims what is kept to a shorter time, so the select stays; its label says History is off. */}
        <label htmlFor={`${id}-retention`}>Keep history for{preferences.captureHistory ? null : <> · <span className="pulse-settings-choice-name">History is off</span></>}</label>
        <PulseThemedSelect id={`${id}-retention`} ariaLabel={preferences.captureHistory ? 'Keep history for' : 'Keep history for, History is off'} value={String(preferences.retentionDays) as RetentionDays} disabled={busy}
          onChange={value => onChange({ ...preferences, retentionDays: Number(value) as 7 | 30 | 90 })} options={RETENTION} />
        <span className="pulse-sw-hint">Requires 10 seconds of visible playback within a known moment after a Pulse jump. Private browsing is excluded. Up to 1,000 recent entries.</span>
      </div>
      <div className="pulse-sw-row">
        <span className="pulse-sw-hint">Bookmarks do not expire with history. Turning history off stops new capture; it does not clear existing entries.{syncing ? ' While history syncs, how long it is kept applies to your whole account.' : ''}</span>
        <button type="button" className="pulse-secondary-btn" disabled={busy || !(snapshot.moments.some(m => m.jumpedAt !== undefined) || deviceHistory(snapshot))} onClick={onClear}>Clear history…</button>
      </div>
    </div>
    <div className="pulse-sw-card">
      <p className="pulse-sw-ct">On this device</p>
      <div className="pulse-sw-field">
        <label htmlFor={`${id}-usage`}>Moment data allowance · <span className="pulse-settings-choice-name">{(storage.usedBytes / 1048576).toFixed(2)} / {(storage.limitBytes / 1048576).toFixed(0)} MiB</span></label>
        <meter id={`${id}-usage`} min={0} max={storage.limitBytes} value={Math.min(storage.usedBytes, storage.limitBytes)} />
        {full ? <span className="pulse-save-failure">Storage limit reached. Remove bookmark items or clear eligible history before adding more. Existing items stay available.</span>
          : <span className="pulse-sw-hint">Links and notes count here. Moment pictures, when on, are kept apart: up to {PICTURE_LIMITS.count}, {PICTURE_LIMITS.bytes / 1048576} MiB.</span>}
        <span className="pulse-sw-hint">{storage.persistence === 'granted' ? 'Browser persistence granted. Uninstalling or losing this profile can still remove local data.' : 'Local persistence is not guaranteed. Export regularly; this device is not a backup.'}</span>
      </div>
      <details className="pulse-sw-more"><summary>Does the settings page have more storage?</summary><p>No. The panel and this settings page share the extension’s database. This larger page gives you more room to search and organize. Runtime saves do not grow the ZIP package.</p></details>
    </div>
    {snapshot.historySync && onHistorySync ? <HistorySyncCard sync={snapshot.historySync} busy={busy} onChange={onHistorySync} accountsOpen={accountsOpen} /> : null}
    <div className="pulse-sw-card">
      <p className="pulse-sw-ct">Backup</p>
      <div className="pulse-sw-row">
        <span>Save your moments and notes to a file, or load one from another browser.{onImport ? <span className="pulse-sw-hint">Import adds what’s new and skips moments you already have.</span> : null}</span>
        <span className="pulse-sw-buttons">
          <button type="button" className="pulse-secondary-btn" disabled={busy} onClick={onExport}>{busy ? 'Working…' : exportLabel}</button>
          {onImport ? <><button type="button" className="pulse-secondary-btn" disabled={busy} onClick={() => picker.current?.click()}>Import</button>
            <input ref={picker} type="file" accept=".json,application/json" hidden aria-label="Import a My Moments export"
              onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onImport(file) }} /></> : null}
        </span>
      </div>
    </div>
  </>
}
