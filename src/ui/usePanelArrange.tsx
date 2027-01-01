import * as react from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as jsx from 'react/jsx-runtime'
import { createPortal, flushSync } from 'react-dom'
import type { IslandTiles } from '../shared/islandsContract.ts'
import type { PanelArrangeGrab, PanelArrangeView } from '../shared/panelArrangeContract.ts'
import { getPanelLayout, normalizePanelLayout, OPTIONAL_ISLANDS, PANEL_ISLANDS, PANEL_LAYOUT_KEY, setPanelLayout, type PanelLayout } from '../shared/storage.ts'
import { hostedChunkLoader } from './hostedChunk.ts'
import { FOLLOWS_BUILD } from '../shared/twitchFollows.ts'
import { ISLAND_CLASS, removeIsland } from './panelArrangeModel.ts'

const ISLAND_SELECTOR = PANEL_ISLANDS.map(id => `.${ISLAND_CLASS[id]}`).join()
/** A press that starts on one of these is its own: buttons, links, the chart and the scrolling rails keep their clicks. */
const OWN_PRESS = 'button,a,input,select,textarea,label,summary,svg,canvas,[tabindex],[role=slider],[contenteditable]'
/** W1: how long a hold takes to pick an island up, and how far it may drift first (further is a scroll). */
const HOLD_MS = 450
const SLOP_PX = 6

const DEFAULT_LAYOUT = normalizePanelLayout(null)
/** The same islands in the same order, and the same ones removed. */
const sameLayout = (a: PanelLayout, b: PanelLayout): boolean => a.order.join() === b.order.join() && [...a.removed].sort().join() === [...b.removed].sort().join()

/**
 * Edit mode, from content/panel-arrange.js (src/shared/panelArrangeContract.ts):
 * at once when the worker has already injected it, else after one ask.
 */
// Checked by shape: a page element named __pulseArrange can show through window's named access.
const registeredArrange = (): PanelArrangeView | undefined => typeof globalThis.__pulseArrange === 'function' ? globalThis.__pulseArrange : undefined
export const loadPanelArrange = hostedChunkLoader(
  'ARRANGE_SCRIPT',
  registeredArrange,
  () => { globalThis.__pulseArrangeHost ??= { react, jsx, dom: { createPortal } } },
)

/**
 * The arrangement as CSS: each island takes its place in the column (the
 * wrapper around the first three opens up so they can), whatever follows them
 * stays below them, and removed islands go. `reading-flow` keeps Tab and
 * screen readers in the order the viewer sees.
 */
export function arrangeCss(layout: PanelLayout): string {
  const ws = '.pulse-workspace[data-arranged]'
  return `${ws}{reading-flow:flex-visual}${ws}>.pulse-live-islands{display:contents}${ws}>.pulse-live-islands~*{order:99}`
    + layout.order.map((id, i) => `${ws} .${ISLAND_CLASS[id]}{order:${i + 1}${layout.removed.includes(id) ? ';display:none!important' : ''}}`).join('')
}

/** Right now is kept and comes straight before Stream activity among the kept islands. */
export function nowBeforeChart(layout: PanelLayout): boolean {
  const kept = layout.order.filter(id => !layout.removed.includes(id))
  const now = kept.indexOf('now')
  return now >= 0 && kept[now + 1] === 'chart'
}

/**
 * W1 hold to move, the part that ships in content/twitch.js: the saved layout
 * (kept on this computer), the 450 ms hold that picks an island up, and the
 * bar's Arrange button. Edit mode itself (src/ui/PanelArrange.tsx) loads on the
 * first hold or press. `enabled` is true while the live panel's islands are on
 * screen; the layout applies only then.
 */
export function usePanelArrange(shell: HTMLElement | null, enabled: boolean) {
  const [layout, setLayout] = useState(DEFAULT_LAYOUT)
  const [editing, setEditing] = useState(false)
  const [retry, setRetry] = useState<PanelLayout>()
  const [tiles, setTiles] = useState<IslandTiles | null>(null)
  const confirmed = useRef(DEFAULT_LAYOUT)
  const revision = useRef(0)
  // A view is a function, so it goes in through a function both times: React calls the outer one.
  const [View, setView] = useState<PanelArrangeView | undefined>(registeredArrange)
  const grab = useRef<PanelArrangeGrab | null>(null)
  // Layouts this tab wrote and has not yet seen come back from storage.
  const ownWrites = useRef<string[]>([])
  // The layout storage holds, as far as this tab knows (null: not read yet).
  const stored = useRef<string | null>(null)
  useEffect(() => {
    let live = true
    getPanelLayout().then(next => {
      if (!live || stored.current !== null) return
      stored.current = JSON.stringify(confirmed.current = normalizePanelLayout(next))
      setLayout(next)
    }, () => undefined)
    // Another tab's change (or Settings' reset) reaches this panel, so its next edit never overwrites it.
    const changed = globalThis.chrome?.storage?.onChanged
    if (!changed?.addListener) return () => { live = false }
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      const change = changes[PANEL_LAYOUT_KEY]
      if (area !== 'local' || !change) return
      const next = normalizePanelLayout(change.newValue)
      const value = JSON.stringify(confirmed.current = next)
      const mine = ownWrites.current.indexOf(value)
      if (mine >= 0) {
        ownWrites.current.splice(0, mine + 1)
        return
      }
      revision.current++
      stored.current = value
      setRetry(undefined)
      setLayout(next)
    }
    changed.addListener(listener)
    return () => {
      live = false
      changed.removeListener(listener)
    }
  }, [])
  // Edit mode belongs to the live islands: when they go (the stream ends, a replay), it closes.
  useEffect(() => { if (!enabled) setEditing(false) }, [enabled])
  const open = (from: PanelArrangeGrab | null): void => {
    grab.current = from
    setEditing(true)
    void loadPanelArrange().then(view => (view ? setView(() => view) : setEditing(false)))
  }
  const openTop = useCallback(() => open(null), [])
  useEffect(() => {
    // On the panel, not the workspace: the workspace is drawn anew when the panel changes place.
    const panel = enabled && !editing ? shell : null
    if (!panel) return
    // The hold in progress, so the cleanup can let go of it: its timer and window listeners.
    let release: (() => void) | null = null
    const down = (press: PointerEvent): void => {
      const target = press.target as Element
      const island = target.closest(ISLAND_SELECTOR)
      const own = target.closest(OWN_PRESS)
      if (press.button || !press.isPrimary || !island?.closest('.pulse-workspace') || (own && island.contains(own))) return
      void loadPanelArrange()
      release?.()
      const held: PanelArrangeGrab = { id: PANEL_ISLANDS.find(id => island.classList.contains(ISLAND_CLASS[id]))!, x: press.clientX, y: press.clientY, up: false }
      let fired = false
      const end = (): void => {
        clearTimeout(timer)
        island.classList.remove('pulse-ar-press')
        held.up = true
        removeEventListener('pointermove', move)
        removeEventListener('pointerup', end)
        removeEventListener('pointercancel', end)
        if (release === end) release = null
      }
      const move = (event: PointerEvent): void => {
        held.x = event.clientX
        held.y = event.clientY
        if (!fired && Math.hypot(held.x - press.clientX, held.y - press.clientY) > SLOP_PX) end()
      }
      const timer = setTimeout(() => {
        fired = true
        // Edit mode owns the pointer from here (it follows `held` until the pointer is up).
        release = null
        island.classList.remove('pulse-ar-press')
        open(held)
      }, HOLD_MS)
      // Pressed in slightly while held, so the viewer knows something is coming.
      island.classList.add('pulse-ar-press')
      addEventListener('pointermove', move)
      addEventListener('pointerup', end)
      addEventListener('pointercancel', end)
      release = end
    }
    panel.addEventListener('pointerdown', down)
    return () => {
      panel.removeEventListener('pointerdown', down)
      // A hold not yet 450 ms old ends with the effect (the islands went, or edit mode opened another way).
      release?.()
    }
  }, [shell, enabled, editing])
  const save = (next: PanelLayout): void => {
    const written = JSON.stringify(normalizePanelLayout(next))
    // The same layout as stored: Chrome sends no change for it, so its own-write record would
    // linger and could swallow another tab's identical change later. Neither is made.
    if (written === stored.current) return
    const at = ++revision.current
    setRetry(undefined)
    stored.current = written
    ownWrites.current = [...ownWrites.current.slice(-7), written]
    void setPanelLayout(next).then(() => {
      if (at === revision.current) confirmed.current = next
    }, () => {
      ownWrites.current = ownWrites.current.filter(entry => entry !== written)
      if (at !== revision.current) return
      stored.current = JSON.stringify(confirmed.current)
      grab.current = null
      setLayout(confirmed.current)
      setRetry(next)
      setEditing(true)
    })
  }
  const on = enabled && editing && !!View
  const arranged = enabled && (editing || !sameLayout(layout, DEFAULT_LAYOUT))
  return {
    /** Right now sits straight before Stream activity in the saved order: floating below keeps them in one row (theme.ts). */
    pair: arranged && !on && nowBeforeChart(layout),
    /** Removed islands, while the layout applies. */
    removed: arranged ? layout.removed : [],
    /** The Add sheet's extras on the panel (★I2-I6), drawn from content/islands.js. */
    extras: arranged ? OPTIONAL_ISLANDS.filter(id => !layout.removed.includes(id)) : [],
    /** The Add sheet's tiles while it is open, drawn by the same script. */
    tiles,
    /** Following, from the same script, in a build that can connect Twitch. */
    follows: FOLLOWS_BUILD && enabled && !layout.removed.includes('follows'),
    /** Takes Following off the panel ("Not now"); the Add sheet puts it back. */
    hideFollows: () => {
      const next = removeIsland(layout, 'follows')
      setLayout(next)
      save(next)
    },
    arranging: on,
    /** Edit mode was opened by holding an island, not by a button or the top. */
    held: on && grab.current != null,
    /** The workspace's data-arranged: set while the layout applies, `edit` in edit mode. */
    attr: arranged ? (on ? 'edit' : '') : undefined,
    css: arranged ? arrangeCss(layout) : '',
    open: enabled ? openTop : undefined,
    view: on && shell ? (
      <View
        // Remount on rejection to cancel an in-progress exit or Done animation.
        key={retry ? revision.current : 0}
        retry={retry}
        shell={shell}
        layout={layout}
        defaults={DEFAULT_LAYOUT}
        grab={grab.current}
        onTiles={setTiles}
        onLayout={(next, only) => {
          if (only !== 'save') setLayout(next)
          if (only === 'draw') return
          save(next)
        }}
        onDone={refocus => {
          // Drawn at once: the Arrange button is hidden in edit mode, and takes focus only after it.
          flushSync(() => {
            setRetry(undefined)
            setEditing(false)
          })
          if (refocus) shell.querySelector<HTMLElement>('.pulse-bar-arrange')?.focus()
        }}
      />
    ) : null,
  }
}
