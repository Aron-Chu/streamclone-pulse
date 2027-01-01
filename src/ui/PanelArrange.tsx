import { t } from './uiText.ts'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PanelArrangeProps, TopShelf } from '../shared/panelArrangeContract.ts'
import type { PanelIsland, PanelLayout } from '../shared/storage.ts'
import { FOLLOWS_BUILD } from '../shared/twitchFollows.ts'
import { BAR_ROOM } from './keepPressedInPlace.ts'
import { EASE_EXPO as EXPO, EASE_LAND as SETTLE, EASE_OUT as SOFT, easeExpo, tween } from './motion/curves.ts'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'
import { EXIT_MS } from './useExitPresence.ts'
import { addIsland, canRemove, ISLAND_ABOUT, ISLAND_BRIEF, ISLAND_CLASS, ISLAND_KIND, ISLAND_KINDS, ISLAND_NAME, moveIsland, removeIsland, restoreIsland, shownIslands, withShownOrder } from './panelArrangeModel.ts'

/**
 * W1 hold to move: the live panel's edit mode, in content/panel-arrange.js.
 * The islands stay where React draws them; their order is CSS `order`
 * (src/ui/usePanelArrange.tsx), so a move never remounts anything. Edit mode adds
 * a remove button and Move up / Move down to each island, the drag, the bar's
 * Add to panel / Reset / Done, the Undo pill and the Add to panel sheet (★1B: the
 * cards at their real size, then the top's widgets, drawn there by
 * content/top-slot.js). Add leaves the sheet open, so one visit can add several.
 *
 * Motion is the board's: the others slide in 200 ms (expo), a drop settles in
 * 220 ms with a small overshoot, the rest finish within 240 ms, and reduced
 * motion makes each one instant.
 */

const IDS = Object.keys(ISLAND_CLASS) as PanelIsland[]
const EDIT_ONLY = '.pulse-ar-bar, .pulse-ar-ctl, .pulse-ar-pill, .pulse-ar-sheet'
const ISLAND_SELECTOR = IDS.map(id => `.${ISLAND_CLASS[id]}`).join()

const icon = (path: ReactNode): ReactNode => (
  <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{path}</svg>
)
const CLOSE = icon(<path d="M4 4l8 8M12 4l-8 8" />)
const PLUS = icon(<path d="M8 3v10M3 8h10" />)
const MINUS = icon(<path d="M4 8h8" />)
const UP = icon(<path d="M4 10l4-4 4 4" />)
const DOWN = icon(<path d="M4 6l4 4 4-4" />)
const RESET = icon(<path d="M3 8a5 5 0 1 0 1.5-3.5M3 2.5v2.5h2.5" />)
function findIslands(workspace: Element | null): Map<PanelIsland, HTMLElement> {
  const found = new Map<PanelIsland, HTMLElement>()
  for (const id of IDS) {
    const el = workspace?.querySelector<HTMLElement>(`.${ISLAND_CLASS[id]}:not(.pulse-ar-ghost)`)
    if (el) found.set(id, el)
  }
  return found
}

const sameIslands = (a: Map<PanelIsland, HTMLElement>, b: Map<PanelIsland, HTMLElement>): boolean =>
  a.size === b.size && [...a].every(([id, el]) => b.get(id) === el)

/** A still copy of an island: no ids, nothing to focus, canvases painted. */
function stillCopy(island: HTMLElement): HTMLElement {
  const copy = island.cloneNode(true) as HTMLElement
  copy.removeAttribute('id')
  for (const el of copy.querySelectorAll('[id]')) el.removeAttribute('id')
  copy.setAttribute('aria-hidden', 'true')
  copy.inert = true
  const from = island.querySelectorAll('canvas')
  copy.querySelectorAll('canvas').forEach((to, k) => {
    const source = from[k]
    if (!source || !source.width || !source.height) return
    to.width = source.width
    to.height = source.height
    try { to.getContext('2d')?.drawImage(source, 0, 0) } catch { /* a canvas we can't read stays blank */ }
  })
  return copy
}

/** The others slide from where they were to where they are now. */
function slide(before: Map<HTMLElement, DOMRect>, ms = 200): void {
  for (const [el, a] of before) {
    if (!el.isConnected) continue
    const b = el.getBoundingClientRect()
    const dx = a.left + a.width / 2 - (b.left + b.width / 2)
    const dy = a.top + a.height / 2 - (b.top + b.height / 2)
    for (const running of el.getAnimations?.() ?? []) if (running.id === 'pulse-ar-slide') running.cancel()
    if ((Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) || !b.height || prefersReducedMotion()) continue
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: ms, easing: EXPO, id: 'pulse-ar-slide' })
  }
}

const rects = (els: Iterable<HTMLElement>): Map<HTMLElement, DOMRect> => new Map([...els].map(el => [el, el.getBoundingClientRect()]))

interface Drag {
  id: PanelIsland
  el: HTMLElement
  ghost: HTMLElement
  /** The pointer's offset from the island's centre when it was picked up. */
  ox: number
  oy: number
  x: number
  y: number
  lx: number
  lt: number
  tilt: number
  until: number
  frame: number
  /** The shown islands in the order the drag has them now. */
  seq: PanelIsland[]
  stop: () => void
}

export function PanelArrange({ shell, layout, retry, defaults, onLayout, onTiles, onDone, grab }: PanelArrangeProps) {
  const workspace = shell.querySelector<HTMLElement>('.pulse-workspace')
  const bar = shell.querySelector<HTMLElement>('.pulse-action-bar')
  const body = shell.querySelector<HTMLElement>('.pulse-panel-body')
  const [islands, setIslands] = useState(() => findIslands(workspace))
  const [hint, setHint] = useState(true)
  // A removed island, or the layout Reset replaced (G3): the same Undo pill puts either back.
  const [undo, setUndo] = useState<PanelIsland | PanelLayout | null>(null)
  // The sheet, and the filter it opened on: Top strip from the top, All from the bar's Add to panel.
  const [sheet, setSheet] = useState<'' | 'strip' | 'cards'>('')
  const open = !!sheet
  const [kind, setKind] = useState('All')
  /** Added since the sheet opened: these stay in it, so a second press takes them off again. */
  const added = useRef(new Set<PanelIsland>())
  // Will it last? is offered only on battery power (src/ui/islands/Islands.tsx).
  const [onBattery, setOnBattery] = useState(false)
  const live = useRef<HTMLSpanElement>(null)
  const sheetEl = useRef<HTMLDivElement>(null)
  const stripEl = useRef<HTMLDivElement>(null)
  /** What had focus when the sheet opened; it gets it back. */
  const opener = useRef<HTMLElement | null>(null)
  const before = useRef<Map<HTMLElement, DOMRect> | null>(null)
  const grow = useRef<PanelIsland | null>(null)
  const exits = useRef(new Map<PanelIsland, Animation>())
  const after = useRef<(() => void) | null>(null)
  /** An extra just added, drawn once content/islands.js has loaded: it grows when it shows up. */
  const waiting = useRef<{ id: PanelIsland; then: (() => void) | null } | null>(null)
  const drag = useRef<Drag | null>(null)
  const sayTimer = useRef(0)
  /** Set while Done's fade runs: the timer that ends edit mode. */
  const quitting = useRef(0)
  useEffect(() => () => clearTimeout(quitting.current), [])
  // Event handlers outlive the render that made them, so they read these.
  const now = useRef({ layout, islands })
  now.current = { layout, islands }

  const present = new Set(islands.keys())
  const shown = shownIslands(layout, present)

  const say = (text: string): void => {
    const region = live.current
    if (!region) return
    region.textContent = ''
    clearTimeout(sayTimer.current)
    sayTimer.current = window.setTimeout(() => { region.textContent = text }, 30)
  }

  /** Draws and saves a new layout; the islands slide from where they are now. */
  const change = (next: PanelLayout, only?: 'draw'): void => {
    before.current = rects(now.current.islands.values())
    onLayout(next, only)
  }

  /** The layout with every island still shrinking out already gone: what is saved. */
  const leaving = (from: PanelLayout): PanelLayout => [...exits.current.keys()].reduce(removeIsland, from)

  const focusIn = (id: PanelIsland, prefer: 'up' | 'down' = 'down'): void => {
    const el = now.current.islands.get(id)
    const pick = el?.querySelector<HTMLButtonElement>(`.pulse-ar-${prefer}:not(:disabled)`)
      ?? el?.querySelector<HTMLButtonElement>('.pulse-ar-up:not(:disabled), .pulse-ar-down:not(:disabled)')
    pick?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    const was = before.current
    before.current = null
    for (const el of now.current.islands.values()) el.style.removeProperty('order')
    for (const [id, running] of exits.current) {
      if (!layout.removed.includes(id)) continue
      running.cancel()
      exits.current.delete(id)
    }
    if (was) slide(was)
    const growing = grow.current
    grow.current = null
    const then = after.current
    after.current = null
    waiting.current = growing && !now.current.islands.has(growing) ? { id: growing, then } : null
    if (waiting.current) return
    const grown = growing && now.current.islands.get(growing)
    if (grown && !prefersReducedMotion()) grown.animate([{ opacity: 0, scale: '.86' }, { opacity: 1, scale: '.965' }], { duration: 240, easing: SETTLE })
    then?.()
  }, [layout])

  useLayoutEffect(() => {
    const wait = waiting.current
    const el = wait && islands.get(wait.id)
    if (!wait || !el) return
    waiting.current = null
    if (!prefersReducedMotion()) el.animate([{ opacity: 0, scale: '.86' }, { opacity: 1, scale: '.965' }], { duration: 240, easing: SETTLE })
    wait.then?.()
  }, [islands])

  // The islands React draws, kept current; their content can't be pressed or
  // focused while editing, so a drag can start anywhere on an island.
  useEffect(() => {
    if (!workspace) return
    const quiet = new Set<Element>()
    const mark = (): void => {
      setIslands(prev => {
        const next = findIslands(workspace)
        return sameIslands(prev, next) ? prev : next
      })
      for (const el of findIslands(workspace).values()) {
        for (const kid of el.children) {
          if (kid.classList.contains('pulse-ar-ctl') || kid.hasAttribute('inert')) continue
          kid.setAttribute('inert', '')
          quiet.add(kid)
        }
      }
    }
    mark()
    const watch = new MutationObserver(mark)
    watch.observe(workspace, { childList: true, subtree: true })
    return () => {
      watch.disconnect()
      for (const kid of quiet) kid.removeAttribute('inert')
    }
  }, [workspace])

  const place = (d: Drag): void => {
    if (!workspace) return
    const box = workspace.getBoundingClientRect()
    d.ghost.style.left = `${(d.x - d.ox - box.left - workspace.clientLeft - d.ghost.offsetWidth / 2).toFixed(1)}px`
    d.ghost.style.top = `${(d.y - d.oy - box.top - workspace.clientTop - d.ghost.offsetHeight / 2).toFixed(1)}px`
  }

  const reorder = (d: Drag): void => {
    if (performance.now() < d.until) return
    const { layout: current, islands: els } = now.current
    for (const other of d.seq) {
      if (other === d.id) continue
      const el = els.get(other)
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (d.y < r.top || d.y > r.bottom) continue
      const next = d.seq.filter(id => id !== d.id)
      next.splice(next.indexOf(other) + (d.y < r.top + r.height / 2 ? 0 : 1), 0, d.id)
      if (next.join() === d.seq.join()) return
      const was = rects(d.seq.map(id => els.get(id)!).filter(Boolean))
      const order = withShownOrder(current, shownIslands(current, new Set(els.keys())), next).order
      for (const id of next) els.get(id)?.style.setProperty('order', String(order.indexOf(id) + 1))
      d.seq = next
      slide(was)
      d.until = performance.now() + 140
      return
    }
  }

  const drop = (): void => {
    const d = drag.current
    if (!d) return
    drag.current = null
    d.stop()
    const finish = (): void => {
      d.ghost.remove()
      d.el.classList.remove('pulse-ar-slot')
      const { layout: current, islands: els } = now.current
      const shownNow = shownIslands(current, new Set(els.keys()))
      const next = withShownOrder(current, shownNow, d.seq)
      if (next.order.join() !== current.order.join()) change(next)
      else for (const el of els.values()) el.style.removeProperty('order')
      say(`${ISLAND_NAME[d.id]} dropped at ${d.seq.indexOf(d.id) + 1} of ${d.seq.length}`)
    }
    if (prefersReducedMotion() || !workspace) return finish()
    const box = workspace.getBoundingClientRect()
    const r = d.el.getBoundingClientRect()
    const cx = parseFloat(d.ghost.style.left) + d.ghost.offsetWidth / 2
    const cy = parseFloat(d.ghost.style.top) + d.ghost.offsetHeight / 2
    const tx = r.left + r.width / 2 - box.left - workspace.clientLeft
    const ty = r.top + r.height / 2 - box.top - workspace.clientTop
    d.ghost.animate(
      [{ translate: '0 0', scale: '1.04', rotate: `${d.tilt}deg` }, { translate: `${tx - cx}px ${ty - cy}px`, scale: '.965', rotate: '0deg' }],
      { duration: 220, easing: SETTLE, fill: 'forwards' },
    ).finished.then(finish, finish)
  }

  const startDrag = (id: PanelIsland, x: number, y: number): void => {
    const el = now.current.islands.get(id)
    if (!el || !workspace || drag.current) return
    const r = el.getBoundingClientRect()
    const ghost = stillCopy(el)
    ghost.classList.add('pulse-ar-ghost')
    ghost.classList.remove('pulse-ar-press', 'pulse-ar-slot')
    ghost.style.width = `${el.offsetWidth}px`
    ghost.style.height = `${el.offsetHeight}px`
    // Freeze the decorative layer while the viewer is dragging. stop() also
    // runs on pointer cancellation and unmount.
    const wallpaper = shell.querySelector('canvas.pulse-wallpaper:not([data-motion])')
    wallpaper?.setAttribute('data-dragging', '')
    workspace.append(ghost)
    el.classList.add('pulse-ar-slot')
    setHint(false)
    const move = (event: PointerEvent): void => {
      d.x = event.clientX
      d.y = event.clientY
      place(d)
      const t = performance.now()
      const vx = (d.x - d.lx) / Math.max(8, t - d.lt)
      d.lx = d.x
      d.lt = t
      const aim = prefersReducedMotion() ? 0 : Math.max(-3, Math.min(3, vx * 5))
      d.tilt += (aim - d.tilt) * 0.3
      ghost.style.rotate = `${d.tilt.toFixed(2)}deg`
      reorder(d)
    }
    const hold = (event: TouchEvent): void => event.preventDefault()
    const d: Drag = {
      id, el, ghost,
      ox: x - (r.left + r.width / 2),
      oy: y - (r.top + r.height / 2),
      x, y, lx: x, lt: performance.now(), tilt: 0, until: 0, frame: 0,
      seq: shownIslands(now.current.layout, new Set(now.current.islands.keys())),
      stop: () => {
        wallpaper?.removeAttribute('data-dragging')
        removeEventListener('pointermove', move)
        removeEventListener('pointerup', drop)
        removeEventListener('pointercancel', drop)
        workspace.removeEventListener('touchmove', hold)
        cancelAnimationFrame(d.frame)
      },
    }
    drag.current = d
    place(d)
    if (!prefersReducedMotion()) ghost.animate([{ scale: '.965' }, { scale: '1.04' }], { duration: 180, easing: EXPO })
    addEventListener('pointermove', move)
    addEventListener('pointerup', drop)
    addEventListener('pointercancel', drop)
    workspace.addEventListener('touchmove', hold, { passive: false })
    // Near the panel's top or bottom edge the panel scrolls under the drag.
    const edge = (): void => {
      if (body) {
        const box = body.getBoundingClientRect()
        const low = box.bottom - BAR_ROOM - 40
        const v = d.y < box.top + 40 ? -(box.top + 40 - d.y) / 40 * 9 : d.y > low ? (d.y - low) / 40 * 9 : 0
        if (v) {
          body.scrollTop += Math.max(-12, Math.min(12, v))
          place(d)
          reorder(d)
        }
      }
      d.frame = requestAnimationFrame(edge)
    }
    d.frame = requestAnimationFrame(edge)
    say(`Picked up ${ISLAND_NAME[id]}`)
  }

  const done = (): void => {
    // A second Done or Escape while the edit controls fade out does nothing more.
    if (quitting.current) return
    // An island still shrinking out goes now: its removal was saved at the press, and is drawn here too.
    if (exits.current.size) {
      const kept = leaving(now.current.layout)
      for (const running of exits.current.values()) running.cancel()
      exits.current.clear()
      onLayout(kept)
    }
    const root = shell.getRootNode() as Document | ShadowRoot
    const active = root.activeElement
    const refocus = !active || !shell.contains(active) || !!active.closest(EDIT_ONLY)
    // The bar, the island controls and the pill fade out (EXIT_MS) before edit mode ends; at once under reduced motion.
    const pieces = prefersReducedMotion() ? [] : [...root.querySelectorAll(EDIT_ONLY)]
    if (!pieces.length) return onDone(refocus)
    quitting.current = window.setTimeout(() => onDone(refocus), EXIT_MS)
    for (const el of pieces) {
      el.classList.add('pulse-exit')
      el.setAttribute('inert', '')
    }
  }

  // While the sheet is open, the panel behind its scrim is inert: nothing there can be focused or read.
  const behind = useRef<Element[]>([])
  const wake = (): void => {
    for (const el of behind.current) el.removeAttribute('inert')
    behind.current = []
  }

  const closeSheet = (refocus: boolean): void => {
    const el = sheetEl.current
    const end = (): void => {
      // Awake first, so what opened the sheet can take focus back.
      wake()
      setSheet('')
      const back = opener.current?.isConnected && shell.contains(opener.current) ? opener.current : bar?.querySelector<HTMLElement>('.pulse-ar-add-widget')
      if (refocus) back?.focus({ preventScroll: true })
    }
    if (!el || prefersReducedMotion()) return end()
    shell.querySelector('.pulse-ar-scrim')?.animate([{}, { opacity: 0 }], { duration: 220, fill: 'forwards' })
    el.animate([{ translate: '0 0' }, { translate: '0 102%' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.then(end, end)
  }

  // Entering: say so, show the hint for 3 s, and take over a hold's drag.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    const id = grab?.id
    if (retry) requestAnimationFrame(() => shell.querySelector<HTMLElement>('.pulse-ar-undo')?.focus({ preventScroll: true }))
    else if (id && !grab.up) startDrag(id, grab.x, grab.y)
    else {
      say('Editing the panel. Drag islands, or use Move up and Move down. Done to finish.')
      if (!grab) requestAnimationFrame(() => workspace?.querySelector<HTMLButtonElement>('.pulse-ar-down:not(:disabled)')?.focus({ preventScroll: true }))
    }
    const hintTimer = setTimeout(() => setHint(false), 3000)
    return () => clearTimeout(hintTimer)
  }, [])

  // While editing: a press on an island picks it up, Escape closes the sheet or leaves.
  useEffect(() => {
    if (!workspace) return
    const down = (event: PointerEvent): void => {
      const target = event.target as Element
      const island = target.closest<HTMLElement>(ISLAND_SELECTOR)
      if (!island || event.button > 0 || drag.current || target.closest('button')) return
      const id = IDS.find(other => island.classList.contains(ISLAND_CLASS[other]))
      if (!id) return
      event.preventDefault()
      startDrag(id, event.clientX, event.clientY)
    }
    const menu = (event: Event): void => {
      if ((event.target as Element).closest(ISLAND_SELECTOR)) event.preventDefault()
    }
    workspace.addEventListener('pointerdown', down)
    workspace.addEventListener('contextmenu', menu)
    return () => {
      workspace.removeEventListener('pointerdown', down)
      workspace.removeEventListener('contextmenu', menu)
    }
  }, [workspace])

  useEffect(() => {
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || drag.current) return
      // Only an Escape meant for the panel: focus in it, or on nothing. Twitch's chat box and menus keep their own.
      // Asked of the panel's own root, which still answers when the page can't see into a closed shadow root.
      const mine = (shell.getRootNode() as Document | ShadowRoot).activeElement
      const page = document.activeElement
      if (!(mine && shell.contains(mine)) && page && page !== document.body && page !== document.documentElement) return
      event.preventDefault()
      if (open) closeSheet(true)
      else done()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  })

  // Leaving puts every island back the way React drew it.
  useEffect(() => () => {
    const d = drag.current
    drag.current = null
    if (d) {
      d.stop()
      d.ghost.remove()
      d.el.classList.remove('pulse-ar-slot')
    }
    for (const running of exits.current.values()) running.cancel()
    for (const el of now.current.islands.values()) el.style.removeProperty('order')
    clearTimeout(sayTimer.current)
  }, [])

  const move = (id: PanelIsland, by: -1 | 1): void => {
    const at = shown.indexOf(id)
    const to = at + by
    if (at < 0 || to < 0 || to >= shown.length) return
    // At the top or bottom, focus goes to the other arrow instead of falling to the page.
    after.current = () => focusIn(id, by < 0 ? 'up' : 'down')
    change(moveIsland(layout, present, id, to))
    say(`${ISLAND_NAME[id]} moved to ${to + 1} of ${shown.length}`)
  }

  const remove = (id: PanelIsland): void => {
    const el = islands.get(id)
    const finish = (shrunk: boolean): void => {
      after.current = () => shell.querySelector<HTMLElement>('.pulse-ar-undo')?.focus({ preventScroll: true })
      setUndo(id)
      if (shrunk) {
        // Saved at the press; drawn now. The save again only mends a move made while it shrank.
        change(removeIsland(now.current.layout, id), 'draw')
        onLayout(leaving(now.current.layout), 'save')
      } else change(removeIsland(now.current.layout, id))
      say(`${ISLAND_NAME[id]} removed. Undo puts it back.`)
    }
    if (!el || prefersReducedMotion()) return finish(false)
    const out = el.animate([{ opacity: 1, scale: '.965' }, { opacity: 0, scale: '.8' }], { duration: 180, easing: SOFT, fill: 'forwards' })
    exits.current.set(id, out)
    // Saved at the press, so Done pressed while it shrinks keeps the removal.
    onLayout(leaving(now.current.layout), 'save')
    out.finished.then(() => finish(true), () => exits.current.delete(id))
  }

  const putBack = (): void => {
    const id = undo
    if (!id) return
    setUndo(null)
    if (typeof id !== 'string') {
      after.current = () => shell.querySelector<HTMLElement>('.pulse-ar-reset')?.focus({ preventScroll: true })
      change(id)
      say('Layout restored')
      return
    }
    grow.current = id
    after.current = () => focusIn(id)
    change(restoreIsland(layout, id))
    say(`${ISLAND_NAME[id]} is back`)
  }

  const reset = (): void => {
    const was = leaving(now.current.layout)
    const changed = JSON.stringify(was) !== JSON.stringify(defaults)
    setUndo(changed ? was : null)
    for (const running of exits.current.values()) running.cancel()
    exits.current.clear()
    if (changed) after.current = () => shell.querySelector<HTMLElement>('.pulse-ar-undo')?.focus({ preventScroll: true })
    change(defaults)
    say(changed ? 'Panel reset. Undo puts your layout back.' : 'Panel reset')
  }

  /** The sheet's Add: the card grows on the panel behind it. Pressed again, it comes off. */
  const add = (id: PanelIsland): void => {
    setUndo(null)
    if (!now.current.layout.removed.includes(id)) {
      change(removeIsland(now.current.layout, id))
      say(`${ISLAND_NAME[id]} removed`)
      return
    }
    added.current.add(id)
    grow.current = id
    after.current = () => {
      const el = now.current.islands.get(id)
      if (!el || !body) return
      // Up in the part of the panel the sheet leaves open.
      const s0 = body.scrollTop
      const to = Math.max(0, Math.min(body.scrollHeight - body.clientHeight, s0 + el.getBoundingClientRect().top - body.getBoundingClientRect().top - 48))
      if (to !== s0) tween(240, easeExpo, k => { body.scrollTop = s0 + (to - s0) * k })
    }
    change(addIsland(now.current.layout, id))
    say(`${ISLAND_NAME[id]} added ${id === 'follows' || id === 'now' ? 'at the top' : `below ${ISLAND_NAME.chart}`}`)
  }

  const openSheet = (at: 'strip' | 'cards'): void => {
    opener.current = (shell.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null
    added.current.clear()
    boxes.current.clear()
    setKind(at === 'strip' ? 'Top strip' : 'All')
    setSheet(at)
    setHint(false)
    // Firefox can't read the battery, so there it is never offered.
    const read = (navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean }> }).getBattery
    read?.call(navigator).then(battery => setOnBattery(!battery.charging), () => setOnBattery(false))
  }

  // ★1B: the top asks for the sheet at Top strip (src/ui/topSlot/TopSlot.tsx), also before this script had loaded.
  useEffect(() => {
    const ask = (): void => {
      if (!shell.hasAttribute('data-ar-open')) return
      shell.removeAttribute('data-ar-open')
      openSheet('strip')
    }
    ask()
    shell.addEventListener('pulse-ar-open', ask)
    return () => shell.removeEventListener('pulse-ar-open', ask)
  }, [shell])

  useLayoutEffect(() => {
    if (!open) return
    for (const kid of shell.children) {
      if (kid === sheetEl.current || kid === live.current || kid.classList.contains('pulse-ar-scrim') || kid.hasAttribute('inert')) continue
      kid.setAttribute('inert', '')
      behind.current.push(kid)
    }
    return wake
  }, [open])

  useLayoutEffect(() => {
    const el = sheetEl.current
    const strip = stripEl.current
    if (!open || !el || !strip) return
    if (!prefersReducedMotion()) el.animate([{ translate: '0 102%' }, { translate: '0 0' }], { duration: 520, easing: EXPO })
    // ★1B: the top draws its widgets on the Top strip shelf while the sheet is open.
    const hand = (shelf: TopShelf | null): boolean => shell.dispatchEvent(new CustomEvent('pulse-ar-strip', { detail: shelf }))
    hand({ el: strip, portal: createPortal })
    const focus = setTimeout(() => {
      const widget = sheet === 'strip' ? strip.querySelector<HTMLElement>('button:not([tabindex="-1"])') : null
      ;(widget ?? el.querySelector<HTMLElement>('.pulse-ar-add') ?? el.querySelector<HTMLElement>('.pulse-ar-close'))?.focus({ preventScroll: true })
    }, 60)
    // The sheet keeps Tab inside it while it is open; listened for on the element, since the top's widgets are another tree's portal.
    const trap = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab') return
      const buttons = [...el.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"])')].filter(button => !button.closest('[inert], [hidden]'))
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      const active = (shell.getRootNode() as ShadowRoot).activeElement
      if (!first || !last) return
      if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    el.addEventListener('keydown', trap)
    return () => {
      clearTimeout(focus)
      el.removeEventListener('keydown', trap)
      hand(null)
    }
  }, [open])

  // A filter's rows come up in turn, and its button is in view.
  useLayoutEffect(() => {
    const chip = open && sheetEl.current!.querySelector<HTMLElement>('.pulse-ar-chips [aria-pressed="true"]')
    if (chip) chip.parentElement!.scrollLeft = chip.offsetLeft - (chip.parentElement!.clientWidth - chip.offsetWidth) / 2
    if (!open || prefersReducedMotion()) return
    ;[...sheetEl.current!.querySelectorAll<HTMLElement>('.pulse-ar-sheet-g > :not([hidden])')].slice(0, 4).forEach((row, i) =>
      row.animate([{ opacity: 0, translate: '0 22px' }, {}], { duration: 420, delay: i * 45, easing: EXPO, fill: 'backwards' }))
  }, [open, kind])

  /** An island that is drawn but off the panel shows a still copy of itself; any other box waits for its tile. */
  const picture = (id: PanelIsland) => (box: HTMLDivElement | null): void => {
    const source = now.current.islands.get(id)
    if (!source) {
      if (box) boxes.current.set(id, box)
      else boxes.current.delete(id)
      return
    }
    if (!box || box.firstChild) return
    const copy = stillCopy(source)
    copy.classList.add('pulse-ar-copy')
    box.append(copy)
  }

  const offered = (id: PanelIsland): boolean => id !== 'follows' || FOLLOWS_BUILD
  const cards = IDS.filter(id => offered(id) && (layout.removed.includes(id) || added.current.has(id)) && (id !== 'last' || onBattery))
  const chips = ['All', ...ISLAND_KINDS.filter(name => cards.some(id => ISLAND_KIND[id] === name)), 'Top strip']

  // 27 Dec: each extra's tile is the card with this stream's own figures, which content/islands.js draws while the sheet is open.
  // One added from here keeps its tile.
  const boxes = useRef(new Map<PanelIsland, HTMLElement>())
  const tiles = open ? cards.filter(id => !islands.has(id) || boxes.current.has(id)).join() : ''
  useLayoutEffect(() => {
    if (!tiles || !onTiles) return
    onTiles({ boxes: [...boxes.current], portal: createPortal })
    return () => onTiles(null)
  }, [tiles])

  return (
    <>
      {bar && createPortal(
        <div className="pulse-ar-bar">
          <button type="button" className="pulse-quiet-btn pulse-ar-add-widget" aria-label={t('Add to panel')} aria-haspopup="dialog" aria-expanded={open} onClick={() => openSheet('cards')}>{PLUS}<span className="pulse-ar-label">Add<span className="pulse-ar-more"> to panel</span></span></button>
          <button type="button" className="pulse-quiet-btn pulse-ar-reset" onClick={reset}>{RESET}Reset</button>
          <button type="button" className="pulse-primary-btn pulse-ar-done" onClick={done}>{t('Done')}</button>
        </div>,
        bar,
      )}
      {shown.map((id, at) => {
        const el = islands.get(id)
        if (!el) return null
        const name = t(ISLAND_NAME[id])
        return createPortal(
          <div className="pulse-ar-ctl" style={{ '--pulse-ar-i': at } as CSSProperties}>
            {canRemove(id) && (
              <button type="button" className="pulse-ar-rm" aria-label={`Remove ${name}`} onClick={() => remove(id)}>{MINUS}</button>
            )}
            <span className="pulse-ar-mv">
              <button type="button" className="pulse-ar-up" aria-label={`Move ${name} up`} disabled={at === 0} onClick={() => move(id, -1)}>{UP}</button>
              <button type="button" className="pulse-ar-down" aria-label={`Move ${name} down`} disabled={at === shown.length - 1} onClick={() => move(id, 1)}>{DOWN}</button>
            </span>
          </div>,
          el,
          id,
        )
      })}
      {createPortal(
        <>
          <div className="pulse-ar-pill" role={retry ? 'alert' : undefined} data-on={hint || undo || retry ? 'true' : undefined} aria-hidden={hint && !undo && !retry ? 'true' : undefined}>
            {retry
              ? <>{t('Layout didn’t save')}<button type="button" className="pulse-ar-undo" onClick={() => onLayout(retry)}>{t('Retry')}</button></>
              : undo
              ? <>{typeof undo === 'string' ? `${ISLAND_NAME[undo]} removed` : 'Panel reset'}<button type="button" className="pulse-ar-undo" onClick={putBack}>{t('Undo')}</button></>
              : 'Drag to move. Done when finished.'}
          </div>
          <span ref={live} className="pulse-ar-live" aria-live="polite" />
          {open && (
            <>
              <div className="pulse-ar-scrim" onClick={() => closeSheet(true)} />
              <div ref={sheetEl} className="pulse-ar-sheet" role="dialog" aria-modal="true" aria-label={t('Add to panel')}>
                <div className="pulse-ar-sheet-h">
                  <h2>{t('Add to panel')}</h2>
                  <button type="button" className="pulse-ar-close" aria-label={t('Close')} onClick={() => closeSheet(true)}>{CLOSE}</button>
                </div>
                <div className="pulse-ar-chips" role="group" aria-label={t('Show')}>
                  {chips.map(name => <button key={name} type="button" data-k={name} aria-pressed={kind === name} onClick={() => { setKind(name); stripEl.current!.parentElement!.parentElement!.scrollTop = 0 }}>{t(name)}</button>)}
                </div>
                <div className="pulse-ar-sheet-g">
                  {cards.map(id => {
                    const word = t(layout.removed.includes(id) ? 'Add' : 'Added')
                    return (
                      <div key={id} className="pulse-ar-card" hidden={kind !== 'All' && kind !== ISLAND_KIND[id]}>
                        {/* The card itself, as it will look on the panel: a picture here, so nothing in it can be pressed. */}
                        <div className="pulse-ar-prev" data-k={id} aria-hidden="true" ref={picture(id)} {...{ inert: '' }} />
                        <span>{t(ISLAND_BRIEF[id])}</span>
                        <button type="button" className="pulse-ar-add" data-on={word === t('Added') || undefined} title={t(ISLAND_ABOUT[id])} aria-label={`${word} ${t(ISLAND_NAME[id])}`} onClick={() => add(id)}>{word}</button>
                      </div>
                    )
                  })}
                  {!cards.length && <p className="pulse-ar-none" hidden={kind !== 'All'}>{t('Every card is on the panel.')}</p>}
                  <div className="pulse-ar-top" hidden={kind !== 'All' && kind !== 'Top strip'}>
                    <h3 className="pulse-ar-shelf">{t('Top strip')} <span>2 small or 1 wide</span></h3>
                    <div ref={stripEl} className="pulse-ar-strip" />
                  </div>
                </div>
              </div>
            </>
          )}
        </>,
        shell,
      )}
    </>
  )
}
