import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { prefersReducedMotion, REDUCED_MOTION_QUERY } from './useReducedMotion.ts'
import { EASE_EXPO, EASE_OUT } from './curves.ts'

/** Neon #4: how long a list takes to grow or shrink on "+N more" or "Show N more". */
export const FOLD_MS = 180

/**
 * Neon #4: a list that "+N more" or "Show N more" grows or shrinks eases its
 * height over FOLD_MS instead of jumping. Call `measure()` in the click, before
 * the state flips; the change of `open` then animates from that height to the
 * new one. A second click mid-way starts from where it is. Reduced motion, or a
 * browser with no Web Animations: it just jumps.
 */
export function useFoldHeight<T extends HTMLElement>(open: boolean): { ref: RefObject<T>; measure: () => void } {
  const ref = useRef<T>(null)
  const from = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const start = from.current
    from.current = null
    if (!el || start === null || typeof el.animate !== 'function' || prefersReducedMotion()) return
    const end = el.offsetHeight
    if (Math.abs(end - start) < 1) return
    const move = el.animate(
      [{ height: `${start}px`, overflow: 'hidden' }, { height: `${end}px`, overflow: 'hidden' }],
      { duration: FOLD_MS, easing: EASE_OUT },
    )
    return () => move.cancel()
  }, [open])
  const measure = (): void => { from.current = ref.current?.offsetHeight ?? null }
  return { ref, measure }
}

/** The panel's islands (G1 Frost), top first in document order. */
const ISLANDS = '.pulse-sky, .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run])'
/** M5: the wallpaper moves an eighth as far as the islands, never more than this. theme.ts makes the canvas this much taller. */
export const WALLPAPER_DEPTH_PX = 120

/**
 * M4 Islands rise: when the panel opens or a replay loads (`key` changes to a
 * new value), the islands in view rise 12 px and fade in, 40 ms apart, top
 * first, each in 240 ms. Nothing moves otherwise. Reduced motion: they're just there.
 * content/motion.js, once it is in, plays the fuller opening instead.
 */
export function useIslandsRise(shell: HTMLElement | null, key: string | null): void {
  useLayoutEffect(() => {
    if (!shell || !key || prefersReducedMotion()) return
    const view = shell.querySelector('.pulse-panel-body')?.getBoundingClientRect()
    // Top first on screen: the viewer may have put the islands in another order (W1, CSS order).
    const islands = [...shell.querySelectorAll<HTMLElement>(ISLANDS)]
      .map(island => ({ island, box: island.getBoundingClientRect() }))
      .filter(({ box }) => box.height > 0 && (!view || (box.bottom > view.top && box.top < view.bottom)))
      .sort((a, b) => a.box.top - b.box.top)
      .map(({ island }) => island)
    const moves = globalThis.__pulseMotion?.open?.(islands) ?? islands.map((island, index) => island.animate(
      [{ opacity: 0.3, translate: '0 12px' }, { opacity: 1, translate: '0 0' }],
      { duration: 240, delay: index * 40, easing: EASE_EXPO, fill: 'backwards' },
    ))
    return () => { for (const move of moves) move.cancel() }
  }, [shell, key])
}

/**
 * M5 Depth on scroll: the wallpaper scrolls at an eighth of the islands'
 * speed, 120 px at most, so the glass seems to float above it. It moves in the
 * scroll event, before the frost reads its place that frame (panelFrost.ts).
 * The canvas keeps its own layer while this runs (will-change, and 0px at the
 * top rather than no transform), so a scroll moves it without a repaint.
 * Reduced motion: the wallpaper stays still. The setting is read once and then
 * followed through its change event, not looked up on every scroll.
 */
export function useWallpaperDepth(shell: HTMLElement | null, canvas: HTMLCanvasElement | null): void {
  useEffect(() => {
    const body = shell?.querySelector<HTMLElement>('.pulse-panel-body')
    if (!body || !canvas) return
    const query = typeof window.matchMedia === 'function' ? window.matchMedia(REDUCED_MOTION_QUERY) : null
    const place = () => {
      const by = Math.min(WALLPAPER_DEPTH_PX, body.scrollTop / 8)
      canvas.style.transform = `translateY(${(-by).toFixed(1)}px)`
    }
    const onReduce = () => {
      const reduced = query?.matches
      canvas.style.willChange = reduced ? '' : 'transform'
      if (reduced) {
        body.removeEventListener('scroll', place)
        canvas.style.transform = ''
      } else {
        body.addEventListener('scroll', place, { passive: true })
        place()
      }
    }
    onReduce()
    query?.addEventListener?.('change', onReduce)
    return () => {
      body.removeEventListener('scroll', place)
      query?.removeEventListener?.('change', onReduce)
      canvas.style.transform = ''
      canvas.style.willChange = ''
    }
  }, [shell, canvas])
}
