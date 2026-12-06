import { useEffect, useLayoutEffect, useReducer, useRef, type RefObject } from 'react'
import { prefersReducedMotion } from '../motion/useReducedMotion.ts'

/** The arrive length in ms, theme.ts's --pulse-motion-data. Exits use EXIT_MS (useExitPresence.ts). */
export const MOTION_DATA_MS = 180

/** Reduced motion: nothing new moves, and whatever leaves goes at once. */
export { prefersReducedMotion }

/**
 * Each view switch brings the list in again (T2) on the same panel element, so
 * the live count inside it stays put and is still read out. Restarting the
 * stylesheet's own animation keeps its tokens, and reduced motion, in the CSS.
 */
export function useReplayEntrance(panel: RefObject<HTMLElement>, view: string) {
  const shownView = useRef(view)
  useLayoutEffect(() => {
    const element = panel.current
    if (shownView.current === view) return
    shownView.current = view
    if (!element) return
    element.style.animation = 'none'
    void element.offsetWidth
    element.style.animation = ''
  }, [panel, view])
}

/** How a row is moving: folding away, opening fresh after Undo, or opening back from part way. */
export type Fold = 'closing' | 'opening' | 'reopening'
export interface FoldRow<T> {
  item: T
  /** React key: a row that comes back under a new id keeps the row it had. */
  key: string
  fold: Fold | null
  /** Arrived after the list was first drawn, so it plays its own entrance; the rest came in with the panel. */
  arrived: boolean
}

interface Folded<T> { item: T; left: boolean; done: boolean; timer?: number }
interface Opening { kind: 'opening' | 'reopening'; timer?: number }

/**
 * A list whose removed rows fold away instead of vanishing (M3). `close` starts
 * the fold when ✕ is pressed; the row stays in place, closing, until the fold has
 * run and the data has dropped it. `cancel` opens it back if the change failed.
 * A row that comes back (Undo) while still folding reverses from where it is;
 * one that comes back after opens fresh. `same` matches a row that returns
 * under a new id. Changing `scope` (another view) starts over.
 */
export function useFoldingRows<T>(items: readonly T[], idOf: (item: T) => string, same: (a: T, b: T) => boolean, scope: string) {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const store = useRef<{ scope: string; first: Set<string> | null; folded: Map<string, Folded<T>>; opening: Map<string, Opening>; alias: Map<string, string>; order: string[] } | null>(null)
  if (!store.current || store.current.scope !== scope) {
    store.current?.folded.forEach(entry => window.clearTimeout(entry.timer))
    store.current?.opening.forEach(entry => window.clearTimeout(entry.timer))
    store.current = { scope, first: null, folded: new Map(), opening: new Map(), alias: new Map(), order: [] }
  }
  const s = store.current
  const keyOf = (item: T) => s.alias.get(idOf(item)) ?? idOf(item)
  const present = new Set<string>()
  const rows: FoldRow<T>[] = items.map(item => {
    const id = idOf(item)
    let key = keyOf(item)
    // A row back under a new id (an account save after Undo) takes over the row it had.
    if (!s.folded.has(key)) for (const [old, entry] of s.folded) {
      if (entry.left && !present.has(old) && same(entry.item, item)) { key = old; s.alias.set(id, old); break }
    }
    present.add(key)
    const entry = s.folded.get(key)
    if (entry?.left) {
      // Back while folding: the same row opens from where it is. Back after: it opens fresh.
      window.clearTimeout(entry.timer); s.folded.delete(key)
      s.opening.set(key, { kind: entry.done ? 'opening' : 'reopening' })
      s.first?.add(key)
    }
    return { item, key, fold: entry && !entry.left ? 'closing' as const : s.opening.get(key)?.kind ?? null, arrived: false }
  })
  s.first ??= new Set(present)
  rows.forEach(row => { row.arrived = !s.first!.has(row.key) })
  for (const [id, key] of s.alias) if (!present.has(key) && !s.folded.has(key)) s.alias.delete(id)
  // Folding rows the data has dropped stay where they were drawn until the fold has run.
  s.order.forEach((key, index) => {
    const entry = s.folded.get(key)
    if (!entry || present.has(key)) return
    entry.left = true
    if (entry.done) return
    let at = 0
    for (let i = index - 1; i >= 0; i--) { const found = rows.findIndex(row => row.key === s.order[i]); if (found >= 0) { at = found + 1; break } }
    rows.splice(at, 0, { item: entry.item, key, fold: 'closing', arrived: !s.first!.has(key) })
  })
  s.order = rows.map(row => row.key)
  // Timers start after the commit, so a render that is thrown away leaves none behind.
  useEffect(() => {
    s.folded.forEach(entry => {
      if (entry.done || entry.timer !== undefined) return
      entry.timer = window.setTimeout(() => { entry.done = true; redraw() }, MOTION_DATA_MS)
    })
    s.opening.forEach((entry, key) => {
      if (entry.timer !== undefined) return
      entry.timer = window.setTimeout(() => { if (s.opening.get(key) === entry) s.opening.delete(key); redraw() }, MOTION_DATA_MS)
    })
  })
  useEffect(() => () => {
    store.current?.folded.forEach(entry => window.clearTimeout(entry.timer))
    store.current?.opening.forEach(entry => window.clearTimeout(entry.timer))
  }, [])
  return {
    rows,
    /** ✕ pressed: the row starts folding now, while the change runs. */
    close(item: T) {
      if (prefersReducedMotion()) return
      const key = keyOf(item)
      window.clearTimeout(s.opening.get(key)?.timer); s.opening.delete(key)
      s.folded.set(key, { item, left: false, done: false }); redraw()
    },
    /** The change failed: the row opens back from wherever the fold has got to. */
    cancel(item: T) {
      const key = keyOf(item)
      const entry = s.folded.get(key)
      if (!entry) return
      window.clearTimeout(entry.timer); s.folded.delete(key)
      if (!entry.left) s.opening.set(key, { kind: 'reopening' })
      redraw()
    },
  }
}

/**
 * The tab bar's one underline (its ::after) sits under the selected tab and
 * slides there by transform. Tabs differ in width, so the selected tab is
 * measured once per change, and again only if the bar itself resizes.
 */
export function useTabIndicator(bar: RefObject<HTMLElement>, tabs: RefObject<readonly (HTMLElement | null)[]>, selected: number) {
  useLayoutEffect(() => {
    const list = bar.current
    if (!list) return
    const place = () => {
      const tab = tabs.current?.[selected]
      if (!tab) return
      list.style.setProperty('--pl-tab-x', `${tab.offsetLeft}px`)
      list.style.setProperty('--pl-tab-y', `${tab.offsetTop + tab.offsetHeight - 2}px`)
      list.style.setProperty('--pl-tab-w', String(tab.offsetWidth))
    }
    place()
    // The first placement must not slide in from the corner.
    if (!list.dataset.indicator) { void list.offsetWidth; list.dataset.indicator = 'ready' }
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(place)
    observer.observe(list)
    return () => observer.disconnect()
  }, [bar, tabs, selected])
}
