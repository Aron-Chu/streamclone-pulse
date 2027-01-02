const FLIGHT_MS = 560
/** The words over the picture go first, so the picture leaves bare and nothing blinks off under it. */
const LEAD_MS = 90
/** The player that never shows the picture (no frame, a failed load): the words come back after this long. */
const WAIT_MS = 500
/** Gentler than the page's own ease on purpose: over this distance that one is most of the way in three frames. */
const ease = (t: number) => 1 - (1 - t) ** 3
const radiusOf = (el: Element | null) => (el ? parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 : 0)

/**
 * Carries a picture from where it is to the player that opens on the same picture, so "Watch it" reads as one picture
 * that moves and not as a page that jumps.
 *
 * The page scrolls to the player during the flight, so the landing place is read on every frame. There is one picture
 * at a time: the one in `box` is gone while its copy flies, and the player's waits (`data-landing` on its box, styled
 * in sp-session-player-v2.css) until the copy lands on it. The copy takes no clicks, is hidden from screen readers and
 * always takes itself away; a scroll by hand or a resize ends it at once. Returns the way to end it early.
 *
 * `look` is the picture to carry when the one on show is another (the header's, while the pointer looks around it).
 */
export function flyPicture(
  picture: HTMLElement | null,
  box: HTMLElement | null,
  findTarget: () => HTMLElement | null,
  look: Partial<CSSStyleDeclaration> = {},
): () => void {
  if (!picture || !box || typeof requestAnimationFrame !== 'function') return () => {}
  const seen = box.getBoundingClientRect()
  if (!seen.width || !seen.height || seen.bottom <= 0 || seen.top >= window.innerHeight) return () => {}

  const gone: { el: Element; pseudoElement?: string; by: Animation }[] = []
  const hide = (el: Element | null, duration: number, pseudoElement?: string) => {
    if (typeof el?.animate === 'function') gone.push({ el, pseudoElement, by: el.animate({ opacity: [1, 0] }, { duration, fill: 'forwards', pseudoElement }) })
  }
  for (const el of Array.from(box.children)) if (el !== picture) hide(el, LEAD_MS)
  hide(box, LEAD_MS, '::after')

  let raf = 0
  let landing: HTMLElement | null = null
  let flight: { copy: HTMLElement; began: number; from: DOMRect; side: [number, number]; radius: [number, number] } | null = null
  // the first frame, not the press: the page draws the player in between, and the words only start to go then
  let asked: number | null = null
  const end = () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('wheel', end)
    window.removeEventListener('touchmove', end)
    window.removeEventListener('resize', end)
    landing?.removeAttribute('data-landing')
    landing = null
    for (const { el, pseudoElement, by } of gone.splice(0)) {
      by.cancel()
      if (flight) el.animate({ opacity: [0, 1] }, { duration: 180, easing: 'ease-out', pseudoElement })
    }
    flight?.copy.remove()
  }
  const take = (now: number, player: Element | null) => {
    const from = picture.getBoundingClientRect()
    const clip = box.getBoundingClientRect()
    const copy = picture.cloneNode(false) as HTMLElement
    copy.removeAttribute('class')
    copy.setAttribute('aria-hidden', 'true')
    copy.dataset.flyingPicture = ''
    Object.assign(copy.style, look, {
      position: 'fixed', zIndex: '40', top: '0', left: '0', width: `${from.width}px`, height: `${from.height}px`,
      transformOrigin: '0 0', pointerEvents: 'none', willChange: 'transform',
    })
    document.body.appendChild(copy)
    hide(picture, 0)
    return {
      copy, began: now, from,
      side: [Math.max(0, clip.left - from.left), Math.max(0, from.right - clip.right)] as [number, number],
      radius: [radiusOf(box.parentElement), radiusOf(player)] as [number, number],
    }
  }
  const step = (now: number) => {
    asked ??= now
    const target = findTarget()
    const to = target?.getBoundingClientRect()
    if (!target || !to?.width) {
      if (flight || now - asked > WAIT_MS) return end()
      raf = requestAnimationFrame(step)
      return
    }
    if (landing !== target.parentElement) {
      landing?.removeAttribute('data-landing')
      landing = target.parentElement
      landing?.setAttribute('data-landing', '')
    }
    if (!flight && now - asked < LEAD_MS) {
      raf = requestAnimationFrame(step)
      return
    }
    flight ??= take(now, landing)
    const { copy, began, from, side, radius } = flight
    const t = Math.min(1, (now - began) / FLIGHT_MS)
    if (t >= 1) return end()
    const k = ease(t)
    // The player starts below the window and scrolls up: aim at where it comes to rest, not past it and back.
    const inView = Math.min(to.top, window.innerHeight - to.height)
    const top = inView + (to.top - inView) * k ** 6
    const scale = 1 + (to.width / from.width - 1) * k
    copy.style.transform = `translate(${from.left + (to.left - from.left) * k}px, ${from.top + (top - from.top) * k}px) scale(${scale})`
    // the corners are drawn before the scale, so they are divided by it
    copy.style.clipPath = `inset(0 ${side[1] * (1 - k)}px 0 ${side[0] * (1 - k)}px round ${(radius[0] + (radius[1] - radius[0]) * k) / scale}px)`
    raf = requestAnimationFrame(step)
  }
  window.addEventListener('wheel', end, { passive: true })
  window.addEventListener('touchmove', end, { passive: true })
  window.addEventListener('resize', end)
  raf = requestAnimationFrame(step)
  return end
}
