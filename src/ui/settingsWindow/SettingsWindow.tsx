import { t, uiLanguage } from '../uiText.ts'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { EXTENSION_RECONNECT_MESSAGE } from '../../shared/backgroundResponse.ts'
import { STATUS_URL } from '../../shared/siteUrls.ts'
import { viewerSamplingState } from '../../shared/viewerSamplingStatus.ts'
import { BUTTON_RESULT_MS } from '../buttonSet.ts'
import { useSettingsHostOpener } from '../OpenAllSettingsButton.tsx'
import type { PulsePanelSurfaceState } from '../pulsePanelLayout.ts'
import { usePulseHealth } from '../usePulseHealth.ts'
import { usePulsePreferences } from '../usePulsePreferences.ts'
import { GLIDE_ID } from '../motion/curves.ts'
import { placeWindow, type Box, type Placement } from './placement.ts'
import { CLOSE, DONE, FIND, Icon, ON, OUT, REDO, SectionBody, usePanelUndo, type PageParts } from './sections.tsx'
import { ACCOUNT_PAGE, ROWS, SECTIONS, searchRows, type RowId, type SectionId, type SettingsRow } from './settingsIndex.ts'
import { SETTINGS_WINDOW_CSS } from './settingsWindowCss.ts'
import { WINDOW_FRAME_CLOSE, WINDOW_FRAME_DOCUMENT, WINDOW_FRAME_SUPPORTER_DOCUMENT, windowFrameAvailable, windowFrameHash } from '../../windowFrame/frameProtocol.ts'
import { besidePanelHash, clearPanelTryOn, panelTryOnFrom, type PanelTryOn } from '../../shared/panelTryOn.ts'
import { useChatPage } from '../ChatPageSlot.tsx'
import { CrestIcon } from '../CrestIcon.tsx'

/**
 * The panel's Settings window (board settings-window, ★B): one window over
 * Twitch, opened from the bar's gear. It fills the room beside the panel, as
 * tall as it (bigger Settings, ★ Wide, 30 Dec; src/ui/settingsWindow/placement.ts),
 * or sits centred when there is no room. On Panel, Chart and Supporter the dim
 * lifts off the panel, which shows each change, and wears the look being tried
 * in Supporter until the window closes (panelTryOn.ts). It replaces Quick settings and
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
 * What has no tab here stays a ↗ row.
 *
 * The StreamPulse page (options/index.html) shows the same window as the page
 * itself (SettingsPage, page mode): no dialog and no ✕, the section follows the
 * address, and the ↗ rows work in place through parts the page builds
 * (PageParts), so page-only code never ships in this chunk. Its sidebar adds
 * the page's own sections (Supporter, My Moments, Account, Developer), whose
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

/** How long a row found by search stays lit. */
const FOUND_MS = 1_200
/** What search puts focus on in the row it found: the row itself when it is a link, else its control (a radio group's chosen card). */
const CONTROL = 'a[href], input:not([disabled]), select:not([disabled]), [tabindex="0"], button:not([disabled], [tabindex="-1"])'
/** How far an element is drawn off its spot by `translate` right now (a glide or an arrival), in px. */
function shiftOf(el: Element | null | undefined): [number, number] {
  const [x = 0, y = 0] = el ? getComputedStyle(el).translate.split(' ').map(part => parseFloat(part) || 0) : []
  return [x, y]
}

/**
 * Mounts the window the first time it opens and keeps it, closed, after that,
 * so a second opening waits on nothing.
 */
export function SettingsWindow({ open, onClose, channel, anchor, allMoments, supporter, member, onTryLook }: {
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
  /** The panel wears the look being tried in Supporter; null takes it off again. Left out where no wallpaper draws (Twitch's light theme). */
  onTryLook?: (look: PanelTryOn | null) => void
}) {
  const [seen, setSeen] = useState(open)
  if (open && !seen) setSeen(true)
  return seen ? <Window open={open} onClose={onClose} channel={channel} anchor={anchor} allMoments={allMoments} supporter={supporter} member={member} onTryLook={onTryLook} /> : null
}

/** A section beyond the window's own: the StreamPulse page's. */
export type PageSectionId = 'supporter' | 'moments' | 'account' | 'developer'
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
/** Over Twitch, My Moments' and Account's tabs: after the window's own sections, as the page's are. */
const MOMENTS_TAB = { id: 'moments', name: 'My Moments' } as const
const ACCOUNT_TAB = { id: 'account', name: 'Account' } as const
const PAGE_LINKS = [{ id: 'supporter', name: 'Supporter' } as const, MOMENTS_TAB, ...(ACCOUNT_PAGE ? [ACCOUNT_TAB] : [])]

function Window({ open, onClose, channel, anchor, page, allMoments, supporter, member, onTryLook }: {
  open: boolean; onClose: () => void; channel?: SettingsWindowChannel; anchor?: HTMLElement | null; page?: PageFrame; allMoments?: boolean
  supporter?: boolean; member?: boolean; onTryLook?: (look: PanelTryOn | null) => void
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
  // Supporter's tab, first over Twitch (board supporter-door ★2A), and Account's, last: our own page, framed the same way.
  const [supporterDocument] = useState(() => {
    if (page || !windowFrameAvailable(WINDOW_FRAME_SUPPORTER_DOCUMENT)) return null
    try { return chrome.runtime.getURL(WINDOW_FRAME_SUPPORTER_DOCUMENT) } catch { return null }
  })
  const ownRef = useRef<HTMLIFrameElement>(null)
  // On the page the address decides the section; over Twitch the window does.
  const section: PageSection = page ? page.section : ownSection
  const setSection = (id: PageSection) => page ? page.onSection(id) : setOwnSection(id)
  const showingFrame = framed && section === 'moments'
  // Beside a panel that can wear a wallpaper, Supporter's page shows no sample of its own: the panel is the preview.
  const [windowName] = useState(() => Math.random().toString(36).slice(2, 10).padEnd(4, '0'))
  const [placed, setPlaced] = useState<Placement & { panel?: Box; radius?: string } | null>(null)
  const tryLook = supporterDocument && placed?.panel ? onTryLook : undefined
  const trying = open && section === 'supporter' && !!tryLook
  const ownFrame = section === 'supporter' ? supporterDocument && supporterDocument + (tryLook ? besidePanelHash(windowName) : '') : section === 'account' && supporterDocument ? `${supporterDocument}#account` : null
  // Settings > Chat, asked for as the window opens so it is there by the time it is picked. The page has its own.
  const chatPage = useChatPage(!page)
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
    if (!open || !(showingFrame || ownFrame)) return
    // Chrome names the frame's origin by the extension's id; Firefox by this install's own
    // moz-extension:// UUID. A tab left from before an update throws on getURL: the id still answers.
    let firefox: string | null = null
    try { firefox = chrome.runtime.getURL('').replace(/\/$/, '') } catch { /* the old tab's runtime is gone */ }
    const ours = (origin: string) => origin === `chrome-extension://${chrome.runtime.id}` || (!!firefox?.startsWith('moz-extension://') && origin === firefox)
    const onMessage = (event: MessageEvent) => {
      const from = (ownFrame ? ownRef : momentsRef).current?.contentWindow
      if (from && event.source === from && ours(event.origin) && event.data === WINDOW_FRAME_CLOSE) onCloseRef.current()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [open, showingFrame, ownFrame])

  // The panel wears what this window's Supporter page is trying, until the tab, the window or the panel goes.
  useEffect(() => {
    const changes = globalThis.chrome?.storage?.onChanged
    if (!trying || !tryLook || !changes) return
    const listener = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
      const look = panelTryOnFrom(items, area, windowName)
      if (look) tryLook(look)
    }
    changes.addListener(listener)
    return () => {
      changes.removeListener(listener)
      tryLook(null)
      void clearPanelTryOn().catch(() => undefined)
    }
  }, [trying, tryLook, windowName])

  // Beside the panel, measured while open: on resize and when the panel changes size.
  useLayoutEffect(() => {
    if (page || !open) return
    const owner = anchor?.getRootNode()
    const host = owner instanceof ShadowRoot ? owner.host : anchor
    const measure = () => {
      const rect = anchor?.isConnected ? anchor.getBoundingClientRect() : null
      // Gliding to a new spot, or arriving, the panel is drawn off it: measure where it lands.
      const [ax, ay] = shiftOf(anchor)
      const [hx, hy] = host === anchor ? [0, 0] : shiftOf(host)
      const panel = rect ? { left: rect.left - ax - hx, top: rect.top - ay - hy, width: rect.width, height: rect.height } : null
      const view = document.documentElement
      const at = placeWindow(panel, { width: view.clientWidth || window.innerWidth, height: view.clientHeight || window.innerHeight })
      const next = at.side && panel ? { ...at, panel, radius: getComputedStyle(anchor!).borderRadius } : at
      // Same place: no new render.
      setPlaced(prev => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    measure()
    window.addEventListener('resize', measure)
    // A scrolled page, or a scrolled box holding the panel, moves it without resizing it.
    // Other scrolls (Twitch's chat) don't hold the panel and are skipped.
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
    // The panel's host is moved by its inline style onto Twitch's chat column, often a frame
    // or more after a resize: a move at the same size reaches neither the resize nor the watch.
    const moves = host ? new MutationObserver(measure) : null
    if (host) moves?.observe(host, { attributes: true, attributeFilter: ['style'] })
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', onScroll, { capture: true })
      if (frame) cancelAnimationFrame(frame)
      watch?.disconnect()
      moves?.disconnect()
    }
  }, [open, page, anchor])
  // On Panel, Chart and Supporter the panel is lit: it shows each change.
  const lit = !!placed?.panel && (section === 'panel' || section === 'chart' || trying)
  const spotRef = useRef<HTMLDivElement>(null)
  const windowRef = useRef<HTMLDivElement>(null)
  // The panel gliding to a new spot (Panel > Where Pulse sits): its dim hole and this
  // window travel with it, on its clock, instead of jumping ahead of it.
  const lastPlaced = useRef(placed)
  useLayoutEffect(() => {
    const was = lastPlaced.current
    lastPlaced.current = placed
    if (!was || !placed) return
    const owner = anchor?.getRootNode()
    const host = owner instanceof ShadowRoot ? owner.host : null
    const glide = [anchor, host].flatMap(el => el?.getAnimations?.() ?? []).find(run => run.id === GLIDE_ID && run.playState === 'running')
    const effect = glide?.effect
    if (!glide || !(effect instanceof KeyframeEffect)) return
    // The same start time, not the same current time: a busy frame would hold a copied time
    // still while the panel's glide runs on, and leave these behind it. A glide still waiting
    // to start (the compositor starts it a frame or more later) is followed once it has.
    const follow = (el: HTMLElement | null, frames: Keyframe[]) => {
      const run = el?.animate(frames, effect.getTiming())
      if (!run) return
      const pin = () => { if (glide.startTime != null && run.playState !== 'finished') run.startTime = glide.startTime }
      if (glide.startTime != null) pin()
      else void glide.ready.then(pin, () => run.finish())
    }
    if (placed.panel) follow(spotRef.current, effect.getKeyframes())
    const dx = Math.round(was.box.left - placed.box.left)
    const dy = Math.round(was.box.top - placed.box.top)
    if (dx || dy) follow(windowRef.current, [{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }])
  }, [placed, anchor])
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
    // a switch or picker, disabled until its saved value loads, takes it then if it is still there.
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
  // keeps its sections (Supporter and My Moments work on this device),
  // and Test gives way to Reload page in the bar.
  const disconnected = connectionError === EXTENSION_RECONNECT_MESSAGE
  // The body and Test give way to Reload page: focus goes there, not nowhere.
  useEffect(() => {
    if (open && disconnected && !page) frame()?.querySelector<HTMLElement>('[data-sw-reload]')?.focus({ preventScroll: true })
  }, [open, disconnected, page])
  const name = channel?.displayName?.trim() || channel?.login || ''
  const surface = channel ? SURFACE_STATUS[channel.surface] : null
  const live = channel?.isLive && (channel.surface === 'live_tracked' || channel.surface === 'live_late')
  const sampling = reachable ? viewerSamplingState(health?.viewerSampling) : 'ok'
  // A manual test keeps the line as it was; the Test button shows the wait.
  const status: { tone: string; copy: ReactNode } = checking && !health && !connectionError
    ? { tone: 'wait', copy: 'Checking StreamPulse…' }
    : connectionError
      ? { tone: 'bad', copy: 'Extension disconnected' }
      : !reachable
        ? { tone: 'bad', copy: <b>{t('Can’t reach StreamPulse')}</b> }
        : live
          // Green only while updates run: paused is muted, as on the panel.
          ? { tone: preferences.autoUpdate ? 'ok' : 'idle', copy: <><b>{t('Stream live')}</b> · {t(preferences.autoUpdate ? 'updates on' : 'updates paused')}</> }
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
  // A picked result goes with the search. Where it named no row to land on, focus goes to its tab, not nowhere.
  const searched = useRef(false)
  useEffect(() => {
    const picked = searched.current && !searching
    searched.current = searching
    const root = pageRef.current?.getRootNode() as Document | ShadowRoot | undefined
    if (!picked || !root || (root.activeElement && root.activeElement !== document.body)) return
    frame()?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
  }, [searching])

  /** The tab a row without a section opens, when this window has it. */
  function tabFor(id: RowId) {
    const { section: own, opens }: SettingsRow = ROWS[id]
    return own ? undefined : tabs.find(item => item.id === (opens === 'moments-storage' ? 'moments' : opens))
  }

  /** Opens a row: its section with the row lit, its tab, or its place on the StreamPulse page. */
  function go(id: RowId) {
    const row: SettingsRow = ROWS[id]
    setQuery('')
    const tab = tabFor(id)
    if (tab) choose(tab.id)
    else if (row.section) setSection(row.section)
    else { if (row.opens) void openOnPage(row.opens); return }
    quietFind.current = false
    setFound(id)
  }

  /** Panel > Background > Wallpaper: the tile goes with its section, so focus moves to the pictures' tab. */
  const leaving = useRef(false)
  useEffect(() => {
    if (!leaving.current) return
    leaving.current = false
    frame()?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
  }, [section])
  function openWallpaper() {
    leaving.current = !!tabFor('wallpaper')
    go('wallpaper')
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
    } else if (event.key === 'Enter' && searching) {
      event.preventDefault()
      frame()?.querySelector<HTMLButtonElement>('.pulse-sw-hit')?.click()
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

  // Over Twitch, Supporter leads (★2A), and My Moments and Account follow the window's own sections, one plain list.
  const ownTabs = supporterDocument ? [{ id: 'supporter', name: member ? 'Your look' : 'Supporter' } as const] : []
  const tabs: ReadonlyArray<{ id: PageSection; name: string }> = page ? [...SECTIONS, ...page.tabs] : [...ownTabs, ...SECTIONS, ...(framed ? [MOMENTS_TAB] : []), ...(supporterDocument && ACCOUNT_PAGE ? [ACCOUNT_TAB] : [])]
  const term = query.trim().toLowerCase()
  const destination = searching && tabs.find(item => item.name.toLowerCase() === term || t(item.name).toLowerCase() === term || item.id === term)
  const tabName = t(tabs.find(item => item.id === section)?.name ?? '')
  // A section of the window's own (the page's sections bring their own heading).
  const current = SECTIONS.find(item => item.id === section)
  const sectionName = (id: SectionId | null) => SECTIONS.find(item => item.id === id)?.name ?? (page ? '' : 'StreamPulse page')
  // Where a search result goes: its section, its tab, or the StreamPulse page; a tab's own result needs no name.
  const hitPlace = (id: RowId) => { const tab = tabFor(id); return !tab ? sectionName(ROWS[id].section) : tab.id === id ? '' : tab.name }
  // What this window has no tab for opens on the StreamPulse page.
  const pageLinks = PAGE_LINKS.filter(link => !tabs.some(item => item.id === link.id))
  // The page is the window, so its title is the page's heading.
  const Title = page ? 'h1' : 'h2'
  const Heading = page ? 'h2' : 'h3'
  const Main = page ? 'main' : 'div'

  const inside = <>
      <header className="pulse-sw-bar">
        <span className="pulse-sw-mark" aria-hidden="true" />
        <Title className="pulse-sw-title" id={titleId}>{t('StreamPulse settings')}</Title>
        <div className="pulse-sw-status" data-settings-connection="true">
          <i className="pulse-settings-status-dot" data-tone={status.tone} aria-hidden="true" />
          <span id={statusId} role="status" data-api-status={checking ? 'checking' : reachable ? 'connected' : 'unreachable'} title={typeof status.copy === 'string' ? t(status.copy) : undefined}>
            {typeof status.copy === 'string' ? t(status.copy) : status.copy}{sampling !== 'ok' ? <> · {t(sampling === 'warming' ? 'viewer counts starting' : 'no viewer counts right now')}</> : null}
          </span>
          {!checking && !reachable && !connectionError ? (
            <a className="pulse-link-btn" href={STATUS_URL} target="_blank" rel="noopener noreferrer">{t('Status')}<span className="pulse-sw-sr"> {t('(opens in a new tab)')}</span><Icon d={OUT} /></a>
          ) : null}
        </div>
        {/* The same slot on the page, so a focused Test stays focused as Reload page. */}
        {disconnected ? page ? (
          <button type="button" className="pulse-quiet-btn" data-sw-reload="true" aria-describedby={statusId} onClick={() => window.location.reload()}>{t('Reload page')}</button>
        ) : null : (
          <button
            type="button"
            className="pulse-quiet-btn"
            aria-label={testPassed ? undefined : t('Test connection')}
            aria-busy={checking || undefined}
            onClick={() => {
              if (checking) return
              testAsked.current = true
              setTestPassed(false)
              void refresh(true)
            }}
          >
            {testPassed ? <><Icon d={DONE} />{t('Connected')}</> : <><Icon d={REDO} />{t('Test')}</>}
          </button>
        )}
        {page ? null : <button type="button" className="pulse-icon-btn" aria-label={t('Close settings')} title={t('Close')} onClick={onClose}><Icon d={CLOSE} /></button>}
      </header>

      {disconnected && !page ? (
        <div className="pulse-sw-gone">
          <p>{t('The extension was updated or reloaded. Reload this page to reconnect.')}</p>
          <button type="button" className="pulse-quiet-btn" data-sw-reload="true" aria-describedby={statusId} onClick={() => window.location.reload()}>{t('Reload page')}</button>
        </div>
      ) : (
        <div className="pulse-sw-body">
          <nav className="pulse-sw-side" aria-label={t('Settings sections')}>
            <div className="pulse-sw-find" role="search">
              <Icon d={FIND} />
              <input type="search" aria-label={t('Search settings')} placeholder={t('Search settings')} value={query} autoComplete="off" spellCheck={false}
                onChange={event => setQuery(event.target.value)} onKeyDown={onSearchKey} />
            </div>
            {searching ? (
              <div className="pulse-sw-tabs" role="group" aria-label={t('Search results')} onKeyDown={onHitKey}>
                {destination ? (
                  <button type="button" className="pulse-sw-nav pulse-sw-hit" onClick={() => { setQuery(''); choose(destination.id) }}>
                    <span>{t(destination.name)}</span>
                  </button>
                ) : null}
                {results.length || destination ? results.filter(id => !destination || id !== destination.id).map(id => (
                  <button key={id} type="button" className="pulse-sw-nav pulse-sw-hit" onClick={() => go(id)}>
                    <span>{t(ROWS[id].label)}</span>{hitPlace(id) ? <small>{t(hitPlace(id))}</small> : null}
                  </button>
                )) : <p className="pulse-sw-none" role="status">{t('No setting matches.')}</p>}
              </div>
            ) : <>
              <div className="pulse-sw-tabs" role="tablist" aria-orientation="vertical" aria-label={t('Settings sections')} onKeyDown={onTabKey}>
                {tabs.map(item => (
                  <button key={item.id} id={tabId(item.id)} type="button" role="tab" className="pulse-sw-nav" data-sw-section={item.id}
                    aria-selected={item.id === section} aria-controls={panelId} tabIndex={item.id === section ? 0 : -1}
                    onClick={() => choose(item.id)}>
                    {!page && item.id === 'supporter' ? <CrestIcon size={15} className="pulse-crest" /> : null}{t(item.name)}
                  </button>
                ))}
              </div>
              {pageLinks.length ? <>
                <hr className="pulse-sw-sep" />
                <p className="pulse-sw-grp">{t('On the StreamPulse page')}</p>
                {pageLinks.map(({ id, name }) => (
                  <button key={id} type="button" className="pulse-sw-nav" data-settings-host-cta={id} disabled={opening} onClick={() => void openOnPage(id)}>
                    {t(name)}<Icon d={OUT} />
                  </button>
                ))}
              </> : null}
            </>}
          </nav>
          <Main className="pulse-sw-main" id={page ? 'settings-content' : undefined} tabIndex={page ? -1 : undefined}>
            <div ref={pageRef} className="pulse-sw-page" id={panelId} role="tabpanel" tabIndex={-1} data-sw-framed={showingFrame || !!ownFrame || undefined}
              aria-labelledby={current ? `${ids}-heading` : undefined} aria-label={current ? undefined : tabName}>
              {current ? <>
                <div className="pulse-sw-head">
                  <div>
                    <Heading className="pulse-sw-h" id={`${ids}-heading`}>{t(current.name)}</Heading>
                    <p className="pulse-sw-intro">{t(page ? current.pageIntro ?? current.intro : current.intro)}</p>
                  </div>
                  {lit ? <span className="pulse-sw-onpanel">{t('Changes show on your panel')}<Icon d={ON} /></span> : null}
                </div>
                <SectionBody section={current.id} preferences={preferences} openOnPage={target => void openOnPage(target)} onWallpaper={openWallpaper} opening={opening} parts={page?.parts} ChatPage={chatPage} member={member} panelUndo={panelUndo}
                  momentsTab={framed} />
              </> : null}
              {showingFrame ? (
                <iframe ref={momentsRef} className="pulse-sw-frame" title={t('My Moments')} allow="clipboard-write"
                  src={frameDocument + windowFrameHash({ login: channel?.login ?? null, all: frameAll || !channel?.login })} />
              ) : null}
              {/* Keyed: Supporter and Account are one page, and a changed hash alone would not reload it. */}
              {open && ownFrame ? (
                <iframe key={section} ref={ownRef} className="pulse-sw-frame" title={tabName} src={ownFrame} />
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
      <div ref={frameRef} className="pulse-sw" lang={uiLanguage()} data-sw-surface="page" data-settings-workspace="true">{inside}</div>
    ) : (
      <dialog
        ref={dialogRef}
        id="pulse-sw"
        className="pulse-sw-layer"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-sw-side={placed?.panel ? placed.side ?? undefined : undefined}
      >
        {/* The dim, with a hole where the panel is; lit, the hole clears. */}
        {placed?.panel ? <div ref={spotRef} className="pulse-sw-spot" data-lit={lit || undefined}
          style={{ left: placed.panel.left, top: placed.panel.top, width: placed.panel.width, height: placed.panel.height, borderRadius: placed.radius }} /> : null}
        <div ref={windowRef} className="pulse-sw" lang={uiLanguage()} data-sw-surface="twitch" data-overlay-settings-panel="true" style={placed ? { inset: 'auto', margin: 0, ...placed.box } : undefined}>
          {inside}
        </div>
      </dialog>
    )}
  </>
}
