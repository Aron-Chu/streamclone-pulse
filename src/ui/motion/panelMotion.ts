import { useEffect, useLayoutEffect } from 'react'
import { prefersReducedMotion, REDUCED_MOTION_QUERY } from './useReducedMotion.ts'
import { EASE_EXPO } from './curves.ts'

/** The panel's islands (G1 Frost), top first in document order. */
const ISLANDS = '.pulse-sky, .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner)'
/** M5: the wallpaper moves an eighth as far as the islands, never more than this. theme.ts makes the canvas this much taller. */
export const WALLPAPER_DEPTH_PX = 120

/**
 * M4 Islands rise: when the panel opens or a replay loads (`key` changes to a
 * new value), the islands in view rise 12 px and fade in, 40 ms apart, top
 * first, each in 240 ms. Nothing moves otherwise. Reduced motion: they're just there.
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
    const moves = islands.map((island, index) => island.animate(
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
    let reduced = query?.matches ?? false
    const place = () => {
      const by = reduced ? 0 : Math.min(WALLPAPER_DEPTH_PX, body.scrollTop / 8)
      canvas.style.willChange = reduced ? '' : 'transform'
      canvas.style.transform = reduced ? '' : `translateY(${(-by).toFixed(1)}px)`
    }
    const onReduce = () => { reduced = query!.matches; place() }
    place()
    body.addEventListener('scroll', place, { passive: true })
    query?.addEventListener?.('change', onReduce)
    return () => {
      body.removeEventListener('scroll', place)
      query?.removeEventListener?.('change', onReduce)
      canvas.style.transform = ''
      canvas.style.willChange = ''
    }
  }, [shell, canvas])
}
