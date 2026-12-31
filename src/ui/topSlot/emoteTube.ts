/**
 * ★A Float, the emote tube at the top of the live panel (content/top-slot.js).
 * Emotes chat just used pop in at a free spot on the right, one per name per
 * second, at one of three depths set by that second's count. Nearer ones are
 * bigger, brighter and drift faster; each bobs on its own slow wave. Drift and
 * bob scale with how fast chat is going, so at rest nothing moves: the frame
 * loop runs only while floats move, and ends 4 s after the last emote.
 *
 * The 5 newest floats and a spike's leader show chat's own picture, so an
 * animated emote plays; the rest show one still frame drawn into a canvas, so
 * the tube never plays more than 6 pictures. At rest, all are still frames.
 */

export type TubeEmote = { name: string; src?: string; n: number }
/** A still row: the emotes by count, and what the row is (shown at its right). */
export type TubeStill = { rows: TubeEmote[]; label: string; unit: string; key: string; spike?: boolean }

const MAX_FLOATS = 12
const GAP = 8
const HEIGHT = 34
/** Every float is drawn 28 px tall and scaled to its depth. */
const BASE = 28
const MIN_SPEED = 14
const MAX_SPEED = 46
const QUIET_SECONDS = 4
const PLAYING = 5
/** Per depth, near to far: scale (28, 24, 20 px), share of the drift speed, opacity, and bob in px. */
const SIZE = [1, 24 / 28, 20 / 28]
const SPEED = [1, 0.88, 0.76]
const FADE = [1, 0.92, 0.72]
const BOB = [1.5, 2.5, 3.5]

/** Depth from uses in a second: 5 or more is near (28 px), 2 to 4 middle (24), one far (20). */
export const depthOf = (n: number): number => (n >= 5 ? 0 : n >= 2 ? 1 : 2)

/** Drift speed in px/s: 14 plus 3 per chat line a second, at most 46. */
export const driftSpeed = (linesPerSecond: number): number => Math.min(MAX_SPEED, MIN_SPEED + 3 * Math.max(0, linesPerSecond))

// The pictures the tube has drawn, newest last; at most 40.
const pictures = new Map<string, HTMLImageElement>()
function picture(src: string): HTMLImageElement {
  let img = pictures.get(src)
  if (img) pictures.delete(src)
  else {
    img = new Image()
    img.decoding = 'async'
    img.src = src
  }
  pictures.set(src, img)
  if (pictures.size > 40) pictures.delete(pictures.keys().next().value!)
  return img
}

/** One still frame of `src` at `h` px tall; `drawn` gets its width once it is known. */
export function stillFrame(src: string, h: number, tip: string, drawn: (w: number) => void = () => undefined): HTMLCanvasElement {
  const img = picture(src)
  const canvas = document.createElement('canvas')
  if (tip) canvas.dataset.tip = tip
  const paint = (): void => {
    const ratio = img.naturalWidth && img.naturalHeight ? Math.min(3, Math.max(0.5, img.naturalWidth / img.naturalHeight)) : 1
    const w = Math.round(h * ratio)
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    try { canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height) } catch { /* a picture that will not draw stays blank */ }
    drawn(w)
  }
  if (img.complete && img.naturalWidth) paint()
  else {
    // Square until the picture loads, not a canvas's own 300 × 150.
    canvas.style.width = canvas.style.height = `${h}px`
    drawn(h)
    img.addEventListener('load', paint, { once: true })
  }
  return canvas
}

/** `cx`, `cy`: the centre; `w`: width at 28 px; `p`, `ph`: the bob's period and phase. */
type Float = { el: HTMLElement; still: HTMLCanvasElement; src: string; name: string; n: number; d: number; lead: boolean; playing: boolean; cx: number; cy: number; w: number; p: number; ph: number }

export function createTube(tube: HTMLElement, track: HTMLElement, reduced: () => boolean) {
  let floats: Float[] = []
  let v = 0
  let target = 0
  let raf = 0
  let last = 0
  let clock = 0
  let idle = 0
  // Bumped when the floats are cleared, so a late arrival from before never lands.
  let gen = 0
  let hover = false
  let onScreen = true
  let row = false
  // The first load's row, at rest: a picture that loads late lays it out again.
  let packed = false
  const width = (): number => track.clientWidth || 300
  /** Width on screen, at the float's depth. */
  const seen = (f: Float): number => f.w * SIZE[f.d]
  const running = (): boolean => (v > 0 || target > 0) && !hover && onScreen && !document.hidden && !row

  /** Positioned with `translate`, so a pop-in or nudge (`scale`) grows the emote in place. */
  function place(f: Float): void {
    const y = f.cy + BOB[f.d] * Math.min(1, v / MIN_SPEED) * Math.sin(clock * 2 * Math.PI / f.p + f.ph)
    f.el.style.translate = `${(f.cx - f.w / 2).toFixed(1)}px ${(y - BASE / 2).toFixed(1)}px`
  }

  function depth(f: Float, d: number): void {
    const s = f.el.style
    f.d = d
    s.scale = `${SIZE[d]}`
    s.opacity = `${FADE[d]}`
    s.zIndex = `${3 - d}`
  }

  /** A centre line that keeps the float and its bob inside the tube. */
  function band(d: number, want = 0): number {
    const lo = BASE / 2 * SIZE[d] + BOB[d] + 0.5
    return Math.max(lo, Math.min(HEIGHT - lo, want || lo + Math.random() * (HEIGHT - 2 * lo)))
  }

  /** Chat's own picture, so an animated emote plays, or the still frame. */
  function art(f: Float, play: boolean): void {
    if (f.playing === play) return
    f.playing = play
    let pic: HTMLElement = f.still
    if (play) {
      const img = new Image()
      img.alt = ''
      img.decoding = 'async'
      img.style.height = `${BASE}px`
      img.style.width = `${f.w}px`
      img.src = f.src
      pic = img
    }
    f.el.replaceChildren(pic)
  }
  /** The newest spike leader and the 5 newest other floats play; the rest are still frames. Nothing plays on a hidden tab or off screen. */
  function limitArt(): void {
    if (document.hidden || !onScreen) return allStill()
    const lead = floats.filter(f => f.lead).pop()
    const newest = floats.filter(f => !f.lead).slice(-PLAYING)
    for (const f of floats) art(f, f === lead || newest.includes(f))
  }
  const allStill = (): void => { for (const f of floats) art(f, false) }

  /** The first load's row: left to right from 8 px, dropping any that no longer fit. */
  function pack(): void {
    let x = 8
    floats = floats.filter(f => {
      f.cx = x + seen(f) / 2
      x += seen(f) + GAP
      place(f)
      return f.cx + seen(f) / 2 <= width() - 8 || (f.el.remove(), false)
    })
  }

  /** A spot clear of every float, between `lo` and `hi` of the width; if there is none, past the last one. */
  function freeSpot(f: Float, lo: number, hi: number): number {
    const w = seen(f)
    const clear = (cx: number): boolean => floats.every(o => Math.abs(o.cx - cx) >= (seen(o) + w) / 2 + 6)
    for (let i = 0; i < 10; i++) {
      const cx = width() * (lo + Math.random() * (hi - lo))
      if (clear(cx)) return cx
    }
    return floats.reduce((x, o) => Math.max(x, o.cx + (seen(o) + w) / 2 + 6), width() * hi)
  }

  /** A new float; `at` places it quietly at rest (the first load's row). */
  function add(emote: TubeEmote, lead: boolean, at?: number, d = lead ? 0 : depthOf(emote.n)): void {
    if (!emote.src) return
    const el = document.createElement('span')
    el.className = lead ? 'pulse-tube-fl pulse-tube-lead' : 'pulse-tube-fl'
    el.dataset.tip = `${emote.name} · ${emote.n}`
    const f: Float = { el, still: null!, src: emote.src, name: emote.name, n: emote.n, d, lead, playing: false, cx: 0, cy: 0, w: BASE, p: 2.4 + Math.random() * 1.2, ph: Math.random() * 7 }
    // Its real width once the picture loads: the playing picture takes it too, and the float stays centred.
    f.still = stillFrame(emote.src, BASE, '', w => {
      f.w = w
      const pic = f.el.firstElementChild as HTMLElement | null
      if (pic && pic !== f.still) pic.style.width = `${w}px`
      if (packed) pack()
      else place(f)
    })
    el.append(f.still)
    depth(f, d)
    f.cx = at ?? (lead ? freeSpot(f, 0.46, 0.62) : freeSpot(f, 0.58, 0.92))
    f.cy = band(d)
    track.append(el)
    floats.push(f)
    place(f)
    if (at != null) return
    limitArt()
    if (reduced() || f.cx - seen(f) / 2 > width()) return
    el.animate([{ scale: SIZE[d] / 2, opacity: 0 }, { scale: SIZE[d], opacity: FADE[d] }], { duration: 240, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' })
    if (lead) el.animate([{ boxShadow: '0 0 0 0 rgba(var(--pulse-accent-rgb, 255, 255, 255), .8)' }, { boxShadow: '0 0 0 9px rgba(var(--pulse-accent-rgb, 255, 255, 255), 0)' }], { duration: 240, easing: 'ease-out' })
  }

  function count(f: Float, n: number): void {
    f.n += n
    f.el.dataset.tip = `${f.name} · ${f.n}`
  }

  /** A repeat: the count grows, a nudge in place, and a count past a size step moves it nearer. */
  function bump(f: Float, n: number): void {
    count(f, n)
    const from = SIZE[f.d]
    const d = f.lead ? 0 : depthOf(f.n)
    if (d < f.d) {
      depth(f, d)
      f.cy = band(d, f.cy)
    }
    if (reduced()) return
    f.el.animate([{ scale: from }, { scale: SIZE[f.d] * 1.16, offset: 0.4 }, { scale: SIZE[f.d] }], { duration: 240, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' })
  }

  function frame(now: number): void {
    raf = 0
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)) || 0.016
    last = now
    // Eased toward the target speed (about a quarter second to settle).
    v += (target - v) * (1 - Math.exp(-dt / 0.06))
    if (target === 0 && v < 1) {
      v = 0
      allStill()
    }
    clock += dt
    for (const f of floats) {
      f.cx -= v * SPEED[f.d] * dt
      place(f)
    }
    floats = floats.filter(f => f.cx + seen(f) / 2 > -4 || (f.el.remove(), false))
    if (running()) raf = requestAnimationFrame(frame)
  }

  function kick(): void {
    if (raf || !running()) return
    // A fresh start: no catch-up for time the tube spent stopped.
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }

  /** Empty and at rest: what comes next starts from a standstill. */
  function clear(): void {
    gen++
    track.replaceChildren()
    floats = []
    row = packed = false
    v = target = 0
  }

  // A hidden tab or a tube scrolled away plays nothing; back in view, the newest play again while chat moves.
  const onVisible = (): void => {
    if (document.hidden || !onScreen || v > 0 || target > 0) limitArt()
    kick()
  }
  const enter = (): void => { hover = true }
  const leave = (): void => { hover = false; kick() }
  document.addEventListener('visibilitychange', onVisible)
  tube.addEventListener('pointerenter', enter)
  tube.addEventListener('pointerleave', leave)
  const watch = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; onVisible() })
    : null
  watch?.observe(tube)

  return {
    /** The names on show, for the tube's one screen-reader label. */
    names: (): string[] => row
      ? [...track.querySelectorAll<HTMLElement>('[data-tip]')].map(el => el.dataset.tip!.split(' · ')[0])
      : [...new Set(floats.filter(f => f.cx - seen(f) / 2 < width()).map(f => f.name))],
    moving: (): boolean => !row,
    /** At first load: the emotes of chat's last finished minute, at rest, most used nearest. */
    seed(rows: TubeEmote[]): void {
      clear()
      rows.slice(0, MAX_FLOATS).forEach((emote, i) => add(emote, false, 0, Math.min(2, i >> 1)))
      packed = true
      pack()
    },
    /** One closed second of chat: its emotes (most used first), chat's pace, and a spike that just began. */
    second(emotes: TubeEmote[], linesPerSecond: number, spike: boolean, leader?: TubeEmote): void {
      if (row) clear()
      // Pointing at it: nothing new comes in while you read, but the counts still add up.
      if (hover) {
        for (const emote of emotes) {
          const f = floats.find(o => o.name === emote.name)
          if (f) count(f, emote.n)
        }
        return
      }
      if (!emotes.length && !leader) {
        if (++idle >= QUIET_SECONDS) {
          target = 0
          // Floats still queued past the right edge never came in: drop them, so what stays is what arrived.
          floats = floats.filter(f => f.cx - seen(f) / 2 < width() - 6 || (f.el.remove(), false))
        }
      } else {
        idle = 0
        packed = false
        target = driftSpeed(linesPerSecond)
        limitArt()
        const jobs: (() => void)[] = []
        let list = emotes
        if (leader) {
          jobs.push(() => add(leader, true))
          list = list.filter(emote => emote.name !== leader.name)
        }
        const take = spike ? 3 : 2
        const near = (name: string): Float | undefined => floats.find(f => f.name === name && f.cx > width() * 0.55)
        for (const emote of list.slice(0, take)) jobs.push(() => {
          const f = near(emote.name)
          if (f) bump(f, emote.n)
          else if (floats.length < MAX_FLOATS) add(emote, false)
          else {
            const any = floats.filter(o => o.name === emote.name).pop()
            if (any) bump(any, emote.n)
          }
        })
        // Past the 2 (3) a second, a name already on the right still counts, with no nudge.
        for (const emote of list.slice(take)) {
          const f = near(emote.name)
          if (f) count(f, emote.n)
        }
        // Arrivals in one second are spread about 300 ms apart.
        const g = gen
        jobs.forEach((job, i) => {
          if (!i) job()
          else setTimeout(() => {
            if (g !== gen || !running()) return
            job()
            kick()
          }, i * 300 + Math.random() * 120)
        })
      }
      kick()
    },
    /** A still row in place of the floats. */
    still(data: TubeStill, fade: boolean): void {
      cancelAnimationFrame(raf)
      raf = 0
      clear()
      row = true
      const box = document.createElement('div')
      box.className = fade && !reduced() ? 'pulse-tube-row pulse-tube-in' : 'pulse-tube-row'
      const room = width() - 128
      let used = 0
      data.rows.forEach((emote, i) => {
        const h = i === 0 ? 28 : i < 3 ? 24 : 20
        if (!emote.src || used + h > room) return
        let counted = false
        box.append(stillFrame(emote.src, h, `${emote.name} · ${emote.n} ${data.unit}`, w => {
          if (!counted) used += w + GAP
          counted = true
        }))
      })
      const label = document.createElement('span')
      label.className = 'pulse-tube-rlab'
      label.textContent = data.label
      box.append(label)
      track.append(box)
    },
    stop(): void {
      cancelAnimationFrame(raf)
      raf = 0
      allStill()
    },
    destroy(): void {
      cancelAnimationFrame(raf)
      watch?.disconnect()
      document.removeEventListener('visibilitychange', onVisible)
      tube.removeEventListener('pointerenter', enter)
      tube.removeEventListener('pointerleave', leave)
      clear()
    },
  }
}

export type Tube = ReturnType<typeof createTube>
