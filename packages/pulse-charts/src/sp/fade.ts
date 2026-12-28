/**
 * Settle fade (hub keepers board, 4A): when a settle changes the bar step, the
 * new bar layer fades in over SP_FADE_MS while a snapshot of the old one fades
 * out, then the snapshot goes. Whole layers only, opacity only; nothing per bar
 * and nothing per zoom frame. Reduced motion, or no Web Animations (jsdom),
 * swaps at once. A new gesture cuts a running fade short (stopFade).
 */

export const SP_FADE_MS = 160

export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export interface SpFade {
  old: Element
  anims: Animation[]
}

export const canFade = (): boolean =>
  typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function' && !prefersReducedMotion()

/**
 * A detached copy of the bar layer as it stands (null when it holds no bars).
 * The copy's classes and data hooks are renamed so bar queries and per-frame
 * writes never see it: rect.spc-bar → spc-bar-o, g.spc-lane-bars → spc-lane-bars-o,
 * path.spc-barline → spc-barline-o; data-lane, data-lane-fit and data-bar-count go.
 */
export function snapshotBars(layer: Element | null): SVGGElement | null {
  if (!layer || !layer.querySelector('.spc-bar, .spc-barline')) return null
  const old = layer.cloneNode(true) as SVGGElement
  old.setAttribute('class', 'spc-barlayer spc-fade-old')
  old.setAttribute('aria-hidden', 'true')
  const swap = (sel: string, from: string, to: string) =>
    old.querySelectorAll(sel).forEach(el => el.setAttribute('class', (el.getAttribute('class') ?? '').replace(from, to)))
  swap('.spc-bar', 'spc-bar', 'spc-bar-o')
  swap('.spc-lane-bars', 'spc-lane-bars', 'spc-lane-bars-o')
  swap('.spc-barline', 'spc-barline', 'spc-barline-o')
  old.querySelectorAll('[data-lane], [data-lane-fit], [data-bar-count]').forEach(el => {
    el.removeAttribute('data-lane')
    el.removeAttribute('data-lane-fit')
    el.removeAttribute('data-bar-count')
  })
  return old
}

/** Puts `old` just under `layer` and cross-fades the two. */
export function startFade(layer: Element, old: Element): SpFade {
  layer.before(old)
  const timing = { duration: SP_FADE_MS, easing: 'linear' }
  const out = old.animate([{ opacity: 1 }, { opacity: 0 }], { ...timing, fill: 'forwards' })
  const fadeIn = layer.animate([{ opacity: 0 }, { opacity: 1 }], timing)
  out.onfinish = () => old.remove()
  return { old, anims: [out, fadeIn] }
}

/** Ends a fade at once: the new layer shows fully and the snapshot goes. */
export function stopFade(f: SpFade | null): void {
  if (!f) return
  for (const a of f.anims) {
    a.onfinish = null
    a.cancel()
  }
  f.old.remove()
}
