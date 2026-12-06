import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { EXTENSION_RECONNECT_MESSAGE } from '../../shared/backgroundResponse.ts'
import { STATUS_URL } from '../../shared/siteUrls.ts'
import { summarizeViewerSampling } from '../../shared/viewerSamplingStatus.ts'
import { BUTTON_RESULT_MS } from '../buttonSet.ts'
import { useSettingsHostOpener } from '../OpenAllSettingsButton.tsx'
import type { PulsePanelSurfaceState } from '../pulsePanelLayout.ts'
import { usePulseHealth } from '../usePulseHealth.ts'
import { usePulsePreferences } from '../usePulsePreferences.ts'
import { theme } from '../theme.ts'
import { placeWindow, type Box, type Placement } from './placement.ts'
import { CLOSE, DONE, FIND, Icon, ON, OUT, REDO, SectionBody, usePanelUndo, type PageParts } from './sections.tsx'
import { ROWS, SECTIONS, searchRows, type RowId, type SectionId, type SettingsRow } from './settingsIndex.ts'
import { SETTINGS_WINDOW_CSS } from './settingsWindowCss.ts'
import { WINDOW_FRAME_CLOSE, WINDOW_FRAME_DOCUMENT, WINDOW_FRAME_SUPPORTER_DOCUMENT, windowFrameAvailable, windowFrameHash } from '../../windowFrame/frameProtocol.ts'
import { CrestIcon } from '../CrestIcon.tsx'

/**
 * The panel's Settings window (board settings-window, ★B): one window over
 * Twitch, opened from the bar's gear. It sits 820 wide beside the panel, as
 * tall as it (board settings-roomy, ★1B; src/ui/settingsWindow/placement.ts),
 * or centred when there is no room. On Panel and Chart the dim lifts off the
 * panel and a violet ring goes round it, brightening once per change (★2A). It replaces Quick settings and
 * ships in content/settings-window.js (src/content/settingsWindow.ts), never
 * in content/twitch.js; the worker injects it when the pointer or focus first
 * reaches the gear, or a Settings button in the panel is pressed
 * (src/ui/settingsWindowLoader.ts). It shares React and the
 * bridge with the content script (src/shared/settingsWindowContract.ts).
 *
 * A native modal <dialog> in Pulse's own shadow root, filling the viewport as
 * the layer that holds the dim (with the panel's hole) and the window: it
 * sits in the browser's top layer while open, so the panel's clip and blur never cut it, Twitch's
 * page is inert behind it, and focus stays inside: the dialog itself takes
 * focus (tabIndex -1, never in Tab order) when a press lands on blank space,
 * so focus never falls to Twitch's page. Key presses stay in the window, so
 * typing never reaches Twitch's player keys. Rows marked ↗ open the
 * StreamPulse page: anything that signs in, shares, syncs, moves a file, or
 * touches data only that page can reach. The window never reads or shows a
 * credential. My Moments is a tab of its own (board settings-roomy, A-lite):
 * our own page framed in the window (src/windowFrame/), where Twitch's page
 * can't read it; a build that can't frame it (Firefox) links the page instead.
 * Supporter is the first tab, framed the same way (board supporter-door ★2A),
 * where the panel header's chip and the toolbar popup's row open the window;
 * Account & sign-in stays a ↗ row.
 *
 * The StreamPulse page (options/index.html) shows the same window as the page
 * itself (SettingsPage, page mode): no dialog and no ✕, the section follows the
 * address, and the ↗ rows work in place through parts the page builds
 * (PageParts), so page-only code never ships in this chunk. Its sidebar adds
 * the page's own sections (Account & sign-in, My Moments, Developer), whose
 * components bring their own heading.
 */

/** The Twitch channel the panel is open on, from data the overlay already holds. */
export interface SettingsWindowChannel {
  login: string
  displayName?: string | null
  isLive: boolean
  surface: PulsePanelSurfaceState
}

const SURFACE_STATUS: Record<PulsePanelSurfaceState, { tone: 'ok' | 'wait' | 'idle' | 'bad'; copy: (name: string) => string }> = {
  live_tracked: { tone: 'ok', copy: () => 'Pulse is charting this stream live.' },
  live_late: { tone: 'ok', copy: () => 'Pulse joined partway through. Charting from here on.' },
  live_untracked: { tone: 'wait', copy: () => 'Pulse isn’t charting this stream right now.' },
  offline_recap: { tone: 'ok', copy: () => 'Stream ended. The replay recap is ready.' },
  offline_empty: { tone: 'idle', copy: name => `${name} is offline. Nothing to chart right now.` },
  unsupported: { tone: 'wait', copy: name => `${name} is outside the channels Pulse covers.` },
  identity_mismatch: { tone: 'wait', copy: () => 'The stream just changed. Pulse is catching up.' },
  loading: { tone: 'wait', copy: () => 'Getting Pulse ready…' },
  error: { tone: 'bad', copy: () => 'Pulse data isn’t loading right now.' },
}

/** The brand mark: the StreamPulse Peak as the toolbar icon and the site draw it (brand-peak.svg), drawn here so nothing is fetched. */
const MARK = 'M6 49H14L18.5 33L23 46L28.5 20L32 5L35.5 20L41 46L45.5 33L50 49H58'

/** How long a row found by search stays lit. */
const FOUND_MS = 1_200
/** What search puts focus on in the row it found: the row itself when it is a link, else its control (a radio group's chosen card). */
const CONTROL = 'a[href], input:not([disabled]), [tabindex="0"], button:not([disabled], [tabindex="-1"])'

/**
 * Mounts the window the first time it opens and keeps it, closed, after that,
 * so a second opening waits on nothing.
 */
export function SettingsWindow({ open, onClose, channel, anchor, allMoments, supporter, member }: {
  open: boolean
  onClose: () => void
  channel?: SettingsWindowChannel
  /** The panel: the window sits beside it and lights it. */
  anchor?: HTMLElement | null
  /** Opens on My Moments listing every channel: the panel's All channels. */
  allMoments?: boolean
  /** Opens on Supporter: the panel header's chip or the toolbar popup's row (board supporter-door). */
  supporter?: boolean
  /** A Supporter: their tab reads Your look. */
  member?: boolean
}) {
  const [seen, setSeen] = useState(open)
  if (open && !seen) setSeen(true)
  return seen ? <Window open={open} onClose={onClose} channel={channel} anchor={anchor} allMoments={allMoments} supporter={supporter} member={member} /> : null
}

/** A section only the StreamPulse page has. */
export type PageSectionId = 'supporter' | 'moments' | 'developer'
export type PageSection = SectionId | PageSectionId

/** What the StreamPulse page hands the window it shows. */
export interface PageFrame {
  section: PageSection
  /** The page's own sections, after the window's, in sidebar order. */
  tabs: ReadonlyArray<{ id: PageSectionId; name: string }>
  onSection: (section: PageSection) => void
  parts: PageParts
  /** The section's page-side content: a page-only section's component, or nothing. */
  children?: ReactNode
  /** Under the section, in the same scroll: the page's banner and footer. */
  after?: ReactNode
  /**
   * A row to light, from an address that names a place in a section. A new
   * object each time, so the same address lands again. `focus` moves focus to
   * it too: not when the page opens there, where it would ring the whole page.
   */
  land?: { row: RowId; focus: boolean } | null
}

/** The StreamPulse page's settings: the same window, as the page. */
export function SettingsPage(page: PageFrame) {
  return <Window open onClose={noop} page={page} />
}
const noop = () => {}
/** Over Twitch, My Moments' tab: after the window's own sections, as the page's are. */
const MOMENTS_TAB = { id: 'moments', name: 'My Moments' } as const

function Window({ open, onClose, channel, anchor, page, allMoments, supporter, member }: {
  open: boolean; onClose: () => void; channel?: SettingsWindowChannel; anchor?: HTMLElement | null; page?: PageFrame; allMoments?: boolean
  supporter?: boolean; member?: boolean
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  /** The window's outer element: the dialog over Twitch, the frame on the page. */
  const frame = () => dialogRef.current ?? frameRef.current
  const pageRef = useRef<HTMLDivElement>(null)
  const preferences = usePulsePreferences(false, !!page)
  // "Could not save" / "Could not load settings"; a plain "Saved" never shows here.
  const saveError = preferences.status && preferences.status !== 'Saved' ? preferences.status : ''
  const { health, checking, refresh, error: connectionError } = usePulseHealth()
  const { error: openError, opening, open: openOnPage } = useSettingsHostOpener()
  // Over Twitch, My Moments is a tab when this build lets Twitch's tabs frame its page.
  // Its address is read once: after an update the old tab's chrome.runtime throws, and
  // this window draws outside the panel's error boundary.
  const [frameDocument] = useState(() => {
    if (page || !windowFrameAvailable()) return null
    try { return chrome.runtime.getURL(WINDOW_FRAME_DOCUMENT) } catch { return null }
  })
  const framed = frameDocument !== null
  const [ownSection, setOwnSection] = useState<PageSection>('panel')
  // The framed My Moments opens on the window's channel, or on every channel from the panel's All channels.
  const [frameAll, setFrameAll] = useState(false)
  const momentsRef = useRef<HTMLIFrameElement>(null)
  // Supporter's tab, first over Twitch (board supporter-door ★2A): our own page, framed the same way.
  const [supporterDocument] = useState(() => {
    if (page || !windowFrameAvailable(WINDOW_FRAME_SUPPORTER_DOCUMENT)) return null
    try { return chrome.runtime.getURL(WINDOW_FRAME_SUPPORTER_DOCUMENT) } catch { return null }
  })
  const supporterRef = useRef<HTMLIFrameElement>(null)
  // On the page the address decides the section; over Twitch the window does.
  const section: PageSection = page ? page.section : ownSection
  const setSection = (id: PageSection) => page ? page.onSection(id) : setOwnSection(id)
  const showingFrame = framed && section === 'moments'
  const showingSupporter = supporterDocument !== null && section === 'supporter'
  const [query, setQuery] = useState('')
  // Panel's Undo lives here, not in the section, so a section switch keeps it.
  const panelUndo = usePanelUndo()
  const [found, setFound] = useState<RowId | null>(null)
  // A row lit by the page's address on opening keeps focus where it is.
  const quietFind = useRef(false)
  const land = page?.land
  useEffect(() => {
    if (!land) return
    quietFind.current = !land.focus
    setFound(land.row)
  }, [land])
  const ids = useId()
  const tabId = (id: PageSection) => `${ids}-tab-${id}`
  const panelId = `${ids}-panel`
  const titleId = `${ids}-title`
  const statusId = `${ids}-status`

  // Each opening starts on Panel with an empty search (board: "From the gear, on Panel"),
  // on My Moments from the panel's All channels, or on Supporter from its chip or the popup's row.
  const [wasOpen, setWasOpen] = useState(false)
  if (!page && open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setOwnSection(supporter && supporterDocument ? 'supporter' : allMoments && framed ? 'moments' : 'panel')
      setFrameAll(!!allMoments)
      setQuery('')
      setFound(null)
    }
  }

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const openRef = useRef(open)
  openRef.current = open

  // open ⇄ showModal()/close(). Each opening after the first tests the connection again.
  const opened = useRef(false)
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) {
        try {
          dialog.showModal()
        } catch {
          // Not in the document (the panel went away mid-open): nothing to show.
          onCloseRef.current()
          return
        }
      }
      if (opened.current) void refresh()
      opened.current = true
      dialog.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
      return
    }
    if (!dialog.open) return
    const root = dialog.getRootNode() as ShadowRoot | Document
    dialog.close()
    // The browser puts focus back where it was, the gear when it opened the window; when that is gone, the gear.
    if (!root.activeElement) root.querySelector<HTMLElement>('.pulse-bar-gear')?.focus({ preventScroll: true })
  }, [open, refresh])

  // Esc, a click on the dimmed page, and keys that must stay in the window.
  useEffect(() => {
    const dialog = dialogRef.current
    const root = dialog?.getRootNode()
    if (!dialog || !root) return
    const close = () => { if (openRef.current) onCloseRef.current() }
    function onCancel(event: Event) {
      event.preventDefault()
      close()
    }
    // A press that starts and ends on the backdrop (the dialog itself, outside its content) closes it.
    let downOnBackdrop = false
    const onDown = (event: PointerEvent) => { downOnBackdrop = event.target === dialog }
    const onClick = (event: MouseEvent) => {
      if (downOnBackdrop && event.target === dialog) close()
      downOnBackdrop = false
    }
    // Keys stop at Pulse's shadow root, after React has handled them, so Twitch's page
    // (its player keys f, m, k, t, /) never hears a key pressed in the window.
    function keep(event: Event) {
      if (dialog!.open && event.composedPath().includes(dialog!)) event.stopPropagation()
    }
    dialog.addEventListener('cancel', onCancel)
    dialog.addEventListener('close', close)
    dialog.addEventListener('pointerdown', onDown)
    dialog.addEventListener('click', onClick)
    for (const type of ['keydown', 'keyup', 'keypress'] as const) root.addEventListener(type, keep)
    // A window whose host stopped drawing (Pulse hid under it) can't be seen or used, yet an
    // open modal would still keep Twitch's page from being pressed: close it natively, and
    // its close event tells Pulse.
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(([entry]) => {
      if (dialog.open && entry && entry.contentRect.width === 0 && entry.contentRect.height === 0) dialog.close()
    })
    watch?.observe(dialog)
    return () => {
      dialog.removeEventListener('cancel', onCancel)
      dialog.removeEventListener('close', close)
      dialog.removeEventListener('pointerdown', onDown)
      dialog.removeEventListener('click', onClick)
      for (const type of ['keydown', 'keyup', 'keypress'] as const) root.removeEventListener(type, keep)
      watch?.disconnect()
    }
  }, [])

  // A framed tab's one message: Escape inside it closes the window (the dialog never hears a
  // key pressed in the frame). Only from the frame showing, at the extension's own origin.
  useEffect(() => {
    if (!open || !(showingFrame || showingSupporter)) return
    const ours = `chrome-extension://${chrome.runtime.id}`
    const onMessage = (event: MessageEvent) => {
      const from = (showingSupporter ? supporterRef : momentsRef).current?.contentWindow
      if (from && event.source === from && event.origin === ours && event.data === WINDOW_FRAME_CLOSE) onCloseRef.current()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [open, showingFrame, showingSupporter])

  // ★1B: beside the panel, measured while open: on resize and when the panel changes size.
  const [placed, setPlaced] = useState<Placement & { panel?: Box; radius?: string } | null>(null)
  useLayoutEffect(() => {
    if (page || !open) return
    const measure = () => {
      const panel = anchor?.isConnected ? anchor.getBoundingClientRect() : null
      const view = document.documentElement
      const at = placeWindow(panel, { width: view.clientWidth || window.innerWidth, height: view.clientHeight || window.innerHeight })
      const next = at.side && panel ? { ...at, panel: { left: panel.left, top: panel.top, width: panel.width, height: panel.height }, radius: getComputedStyle(anchor!).borderRadius } : at
      // Same place: no new render.
      setPlaced(prev => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    measure()
    window.addEventListener('resize', measure)
    // A scrolled page, or a scrolled box holding the panel, moves it without resizing it.
    // Other scrolls (Twitch's chat) don't hold the panel and are skipped.
    const owner = anchor?.getRootNode()
    const host = owner instanceof ShadowRoot ? owner.host : anchor
    let frame = 0
    const onScroll = (event: Event) => {
      const target = event.target
      if (frame || !(target === document || (host && target instanceof Node && target.contains(host)))) return
      frame = requestAnimationFrame(() => { frame = 0; measure() })
    }
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    // The page's own width too: a narrower page moves the panel without resizing it, and an
    // emulated viewport (DevTools, tests) changes it without a resize event.
    const watch = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    watch?.observe(document.documentElement)
    if (anchor) watch?.observe(anchor)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', onScroll, { capture: true })
      if (frame) cancelAnimationFrame(frame)
      watch?.disconnect()
    }
  }, [open, page, anchor])
  // ★2A: on Panel and Chart the panel is lit, and each change brightens its ring once.
  const lit = !!placed?.panel && (section === 'panel' || section === 'chart')
  const spotRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const body = pageRef.current
    if (!lit || !body) return
    // Only a change the viewer just made: a card that finishes loading picked stays quiet.
    // A native change event only ever comes from the viewer, however long they took.
    let touched = 0
    let rung = 0
    const touch = () => { touched = performance.now() }
    const ring = (theirs = false) => {
      const spot = spotRef.current
      const now = performance.now()
      if (!spot?.animate || (!theirs && now - touched > 1_500) || now - rung < 120 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      rung = now
      spot.animate([{ offset: 0.5, outlineColor: theme.accentSoft }], { duration: 240, easing: 'ease-out' })
    }
    // A picked card (aria-checked) or a changed switch, colour or field.
    const picks = typeof MutationObserver === 'undefined' ? null : new MutationObserver(records => {
      if (records.some(record => (record.target as Element).getAttribute('aria-checked') === 'true')) ring()
    })
    picks?.observe(body, { attributes: true, attributeFilter: ['aria-checked'], subtree: true })
    body.addEventListener('pointerdown', touch)
    body.addEventListener('keydown', touch)
    const changed = () => ring(true)
    body.addEventListener('change', changed)
    return () => {
      picks?.disconnect()
      body.removeEventListener('pointerdown', touch)
      body.removeEventListener('keydown', touch)
      body.removeEventListener('change', changed)
    }
  }, [lit])

  // Another section starts at its top.
  useLayoutEffect(() => { pageRef.current?.scrollTo?.(0, 0) }, [section])

  // A row found by search stays lit for a moment.
  useEffect(() => {
    if (!found) return
    const row = pageRef.current?.querySelector<HTMLElement>(`[data-sw-row="${found}"]`)
    // Another section now: the hit is spent, so coming back never pulls focus out of the tabs.
    if (!row) { setFound(null); return }
    row.dataset.found = ''
    row.scrollIntoView?.({ block: 'nearest' })
    const control = () => row.matches(CONTROL) ? row : row.querySelector<HTMLElement>(CONTROL)
    const target = control()
    // A row whose control is still loading (or has none) gives focus to the page around it;
    // a switch, disabled until its saved value loads, takes it then if it is still there.
    let loaded: MutationObserver | undefined
    if (!quietFind.current) {
      (target ?? pageRef.current)?.focus({ preventScroll: true })
      if (!target && typeof MutationObserver === 'function') {
        loaded = new MutationObserver(() => {
          const ready = control()
          if (!ready) return
          loaded!.disconnect()
          if ((row.getRootNode() as Document | ShadowRoot).activeElement === pageRef.current) ready.focus({ preventScroll: true })
        })
        loaded.observe(row, { attributes: true, attributeFilter: ['disabled'], childList: true, subtree: true })
      }
    }
    const timer = window.setTimeout(() => { delete row.dataset.found; setFound(null) }, FOUND_MS)
    return () => { window.clearTimeout(timer); loaded?.disconnect(); delete row.dataset.found }
  }, [found, section])

  const reachable = health?.ok === true
  // An orphaned tab (the extension updated or reloaded): every row here goes
  // through the dead connection, so a reload is all the window offers. The page
  // keeps its sections (Account & sign-in and My Moments work on this device),
  // and Test gives way to Reload page in the bar.
  const disconnected = connectionError === EXTENSION_RECONNECT_MESSAGE
  // The body and Test give way to Reload page: focus goes there, not nowhere.
  useEffect(() => {
    if (open && disconnected && !page) frame()?.querySelector<HTMLElement>('[data-sw-reload]')?.focus({ preventScroll: true })
  }, [open, disconnected, page])
  const name = channel?.displayName?.trim() || channel?.login || ''
  const surface = channel ? SURFACE_STATUS[channel.surface] : null
  const live = channel?.isLive && (channel.surface === 'live_tracked' || channel.surface === 'live_late')
  const sampling = reachable ? summarizeViewerSampling(health?.viewerSampling).state : 'ok'
  // A manual test keeps the line as it was; the Test button shows the wait.
  const status: { tone: string; copy: ReactNode } = checking && !health && !connectionError
    ? { tone: 'wait', copy: 'Checking StreamPulse…' }
    : connectionError
      ? { tone: 'bad', copy: 'Extension disconnected' }
      : !reachable
        ? { tone: 'bad', copy: <b>Can’t reach StreamPulse</b> }
        : live
          // Green only while updates run: paused is muted, as on the panel.
          ? { tone: preferences.autoUpdate ? 'ok' : 'idle', copy: <><b>Stream live</b> · {preferences.autoUpdate ? 'updates on' : 'updates paused'}</> }
          : surface
            ? { tone: surface.tone, copy: surface.copy(name) }
            : { tone: 'ok', copy: 'Connected to StreamPulse' }

  // Test: busy while it runs, then "Connected" with a tick for a moment when it passes.
  const testAsked = useRef(false)
  const [testPassed, setTestPassed] = useState(false)
  useEffect(() => {
    if (checking || !testAsked.current) return
    testAsked.current = false
    setTestPassed(reachable)
  }, [checking, reachable])
  useEffect(() => {
    if (!testPassed) return
    const timer = window.setTimeout(() => setTestPassed(false), BUTTON_RESULT_MS)
    return () => window.clearTimeout(timer)
  }, [testPassed])

  const results = searchRows(query, !!page)
  const searching = query.trim() !== ''

  /** Opens a row: its section with the row lit, or its page when it has no section. */
  function go(id: RowId) {
    const row: SettingsRow = ROWS[id]
    setQuery('')
    if (!row.section) {
      // On the page, Account & sign-in and My Moments are its own sections.
      if (page) { if (row.opens === 'supporter' || row.opens === 'moments') setSection(row.opens) }
      else if (framed && row.opens === 'moments') choose('moments')
      else if (row.opens) void openOnPage(row.opens)
      return
    }
    setSection(row.section)
    quietFind.current = false
    setFound(id)
  }

  /** A sidebar section. My Moments opens on the window's channel; picked again, it stays as it is. */
  function choose(id: PageSection) {
    if (id === 'moments' && section !== 'moments') setFrameAll(false)
    setSection(id)
  }

  function onSearchKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && query) {
      // The first Esc empties the search; the next closes the window.
      event.preventDefault()
      setQuery('')
    } else if (event.key === 'Enter' && results[0]) {
      event.preventDefault()
      go(results[0])
    } else if (event.key === 'ArrowDown' && searching) {
      event.preventDefault()
      frame()?.querySelector<HTMLElement>('.pulse-sw-hit')?.focus()
    }
  }

  // The sidebar's sections: arrow keys move and open (a vertical tab list), Home and End jump.
  function onTabKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const at = tabs.findIndex(item => item.id === section)
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : step ? (at + step + tabs.length) % tabs.length : -1
    if (next < 0) return
    event.preventDefault()
    const id = tabs[next]!.id
    choose(id)
    ;(event.currentTarget.querySelector<HTMLElement>(`[data-sw-section="${id}"]`))?.focus()
  }

  // Search results: arrow keys move between them; Up from the first goes back to the field.
  function onHitKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    const hits = [...event.currentTarget.querySelectorAll<HTMLElement>('.pulse-sw-hit')]
    const at = hits.indexOf(event.target as HTMLElement)
    event.preventDefault()
    if (at + step < 0) return frame()?.querySelector<HTMLInputElement>('.pulse-sw-find input')?.focus()
    hits[Math.min(hits.length - 1, at + step)]?.focus()
  }

  // Over Twitch, Supporter leads (★2A) and My Moments follows the window's own sections, a hairline before each group.
  const supporterTab = supporterDocument ? [{ id: 'supporter', name: member ? 'Your look' : 'Supporter' } as const] : []
  const tabs: ReadonlyArray<{ id: PageSection; name: string }> = page ? [...SECTIONS, ...page.tabs] : [...supporterTab, ...SECTIONS, ...(framed ? [MOMENTS_TAB] : [])]
  const gaps = page ? [SECTIONS.length] : [supporterTab.length || -1, supporterTab.length + SECTIONS.length]
  // A section of the window's own (the page's sections bring their own heading).
  const current = SECTIONS.find(item => item.id === section)
  const sectionName = (id: SectionId | null) => SECTIONS.find(item => item.id === id)?.name ?? (page ? '' : 'StreamPulse page')
  // Where a search result goes: its section, or the StreamPulse page; My Moments' own tab needs no name.
  const hitPlace = (id: RowId) => framed && id === 'moments' ? '' : sectionName(ROWS[id].section)
  const pageLinks: ReadonlyArray<'account' | 'moments'> = framed ? ['account'] : ['account', 'moments']
  // The page is the window, so its title is the page's heading.
  const Title = page ? 'h1' : 'h2'
  const Heading = page ? 'h2' : 'h3'
  const Main = page ? 'main' : 'div'

  const inside = <>
      <header className="pulse-sw-bar">
        <span className="pulse-sw-mark" aria-hidden="true"><svg viewBox="0 0 64 64" focusable="false"><rect width="64" height="64" rx="14" /><path d={MARK} /></svg></span>
        <Title className="pulse-sw-title" id={titleId}>StreamPulse settings</Title>
        <div className="pulse-sw-status" data-settings-connection="true">
          <i className="pulse-settings-status-dot" data-tone={status.tone} aria-hidden="true" />
          <span id={statusId} role="status" data-api-status={checking ? 'checking' : reachable ? 'connected' : 'unreachable'} title={typeof status.copy === 'string' ? status.copy : undefined}>
            {status.copy}{sampling !== 'ok' ? <> · {sampling === 'warming' ? 'viewer counts starting' : 'no viewer counts right now'}</> : null}
          </span>
          {!checking && !reachable && !connectionError ? (
            <a className="pulse-link-btn" href={STATUS_URL} target="_blank" rel="noopener noreferrer">Status<span className="pulse-sw-sr"> (opens in a new tab)</span><Icon d={OUT} /></a>
          ) : null}
        </div>
        {/* The same slot on the page, so a focused Test stays focused as Reload page. */}
        {disconnected ? page ? (
          <button type="button" className="pulse-quiet-btn" data-sw-reload="true" aria-describedby={statusId} onClick={() => window.location.reload()}>Reload page</button>
        ) : null : (
          <button
            type="button"
            className="pulse-quiet-btn"
            aria-label={testPassed ? undefined : 'Test connection'}
            aria-busy={checking || undefined}
            onClick={() => {
              if (checking) return
              testAsked.current = true
              setTestPassed(false)
              void refresh(true)
            }}
          >
            {testPassed ? <><Icon d={DONE} />Connected</> : <><Icon d={REDO} />Test</>}
          </button>
        )}
        {page ? null : <button type="button" className="pulse-icon-btn" aria-label="Close settings" title="Close" onClick={onClose}><Icon d={CLOSE} /></button>}
      </header>

      {disconnected && !page ? (
        <div className="pulse-sw-gone">
          <p>The extension was updated or reloaded. Reload this page to reconnect.</p>
          <button type="button" className="pulse-quiet-btn" data-sw-reload="true" aria-describedby={statusId} onClick={() => window.location.reload()}>Reload page</button>
        </div>
      ) : (
        <div className="pulse-sw-body">
          <nav className="pulse-sw-side" aria-label="Settings sections">
            <div className="pulse-sw-find" role="search">
              <Icon d={FIND} />
              <input type="search" aria-label="Search settings" placeholder="Search settings" value={query} autoComplete="off" spellCheck={false}
                onChange={event => setQuery(event.target.value)} onKeyDown={onSearchKey} />
            </div>
            {searching ? (
              <div className="pulse-sw-tabs" role="group" aria-label="Search results" onKeyDown={onHitKey}>
                {results.length ? results.map(id => (
                  <button key={id} type="button" className="pulse-sw-nav pulse-sw-hit" onClick={() => go(id)}>
                    <span>{ROWS[id].label}</span>{hitPlace(id) ? <small>{hitPlace(id)}</small> : null}
                  </button>
                )) : <p className="pulse-sw-none" role="status">No setting matches.</p>}
              </div>
            ) : <>
              <div className="pulse-sw-tabs" role="tablist" aria-orientation="vertical" aria-label="Settings sections" onKeyDown={onTabKey}>
                {tabs.map((item, index) => (
                  <button key={item.id} id={tabId(item.id)} type="button" role="tab" className={gaps.includes(index) ? 'pulse-sw-nav pulse-sw-nav-gap' : 'pulse-sw-nav'} data-sw-section={item.id}
                    aria-selected={item.id === section} aria-controls={panelId} tabIndex={item.id === section ? 0 : -1}
                    onClick={() => choose(item.id)}>
                    {!page && item.id === 'supporter' ? <CrestIcon size={15} className="pulse-crest" /> : null}{item.name}
                  </button>
                ))}
              </div>
              {page ? null : <>
                <hr className="pulse-sw-sep" />
                <p className="pulse-sw-grp">On the StreamPulse page</p>
                {pageLinks.map(id => (
                  <button key={id} type="button" className="pulse-sw-nav" data-settings-host-cta={ROWS[id].opens} disabled={opening} onClick={() => void openOnPage(ROWS[id].opens)}>
                    {ROWS[id].label}<Icon d={OUT} />
                  </button>
                ))}
              </>}
            </>}
          </nav>
          <Main className="pulse-sw-main" id={page ? 'settings-content' : undefined} tabIndex={page ? -1 : undefined}>
            <div ref={pageRef} className="pulse-sw-page" id={panelId} role="tabpanel" tabIndex={-1} data-sw-framed={showingFrame || showingSupporter || undefined}
              aria-labelledby={current ? `${ids}-heading` : undefined} aria-label={current ? undefined : tabs.find(item => item.id === section)?.name}>
              {current ? <>
                <div className="pulse-sw-head">
                  <div>
                    <Heading className="pulse-sw-h" id={`${ids}-heading`}>{current.name}</Heading>
                    <p className="pulse-sw-intro">{page ? current.pageIntro ?? current.intro : current.intro}</p>
                  </div>
                  {lit ? <span className="pulse-sw-onpanel">Changes show on your panel<Icon d={ON} /></span> : null}
                </div>
                <SectionBody section={current.id} preferences={preferences} openOnPage={target => void openOnPage(target)} opening={opening} parts={page?.parts} panelUndo={panelUndo}
                  openMoments={framed ? () => choose('moments') : undefined} />
              </> : null}
              {showingFrame ? (
                <iframe ref={momentsRef} className="pulse-sw-frame" title="My Moments" allow="clipboard-write"
                  src={frameDocument + windowFrameHash({ login: channel?.login ?? null, all: frameAll || !channel?.login })} />
              ) : null}
              {showingSupporter ? (
                <iframe ref={supporterRef} className="pulse-sw-frame" title={member ? 'Your look' : 'Supporter'} src={supporterDocument ?? undefined} />
              ) : null}
              {page?.children}
              {page?.after}
            </div>
            {/* Failures only: a switch or a picked card already shows its change. */}
            {saveError || connectionError || openError ? (
              <p className="pulse-sw-note" role={openError ? 'alert' : 'status'}>{openError ?? connectionError ?? saveError}</p>
            ) : null}
          </Main>
        </div>
      )}
  </>

  return <>
    <style>{SETTINGS_WINDOW_CSS}</style>
    {page ? (
      <div ref={frameRef} className="pulse-sw" data-sw-surface="page" data-settings-workspace="true">{inside}</div>
    ) : (
      <dialog
        ref={dialogRef}
        id="pulse-sw"
        className="pulse-sw-layer"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-sw-side={placed?.panel ? placed.side ?? undefined : undefined}
      >
        {/* The dim, with a hole where the panel is; lit, the hole clears and rings the panel. */}
        {placed?.panel ? <div ref={spotRef} className="pulse-sw-spot" data-lit={lit || undefined}
          style={{ left: placed.panel.left, top: placed.panel.top, width: placed.panel.width, height: placed.panel.height, borderRadius: placed.radius }} /> : null}
        <div className="pulse-sw" data-sw-surface="twitch" data-overlay-settings-panel="true" style={placed ? { inset: 'auto', margin: 0, ...placed.box } : undefined}>
          {inside}
        </div>
      </dialog>
    )}
  </>
}
