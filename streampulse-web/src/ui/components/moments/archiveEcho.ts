/**
 * Chat replay from counts (the archive card's Play chat; board round 2's echo).
 * Loaded on the first press, never before, as its own chunk.
 *
 * Measured, per minute: messages (the line rate) and emote uses (what the lines
 * carry). Drawn, not measured: how emotes split across lines, line lengths and the
 * name-colour pills. Faces follow the peak minute's top 3 emotes, a use outside
 * them is a grey disc. No chat text and no names exist anywhere in this file.
 */

export interface EchoMinute { chat: number; uses: number }
export interface EchoEmote { name: string; src: string | null; share: number }
export interface EchoClock { t: number; from: number; to: number; speed: number; playing: boolean; stopAt: number | null }
export interface EchoView { destroy(): void; seek(t: number): void; play(): void; readonly clock: EchoClock }

// Twitch's default name colours, lightened the way its dark theme does.
const PILLS = ['#ff5c5c', '#6b8cff', '#3fbf5a', '#e46a5a', '#ff9a6b', '#a8d65a', '#ff7a45', '#4cc38a', '#e8b84a', '#e0904f', '#73b9be', '#52a8ff', '#ff86c3', '#b07bff', '#41f0a0']
// About 20 lines a second is as fast as an eye can follow; above that, one line in every N is drawn and the canvas says so.
const NICE = [1, 2, 3, 4, 5, 10, 20, 50, 100]
const everyFor = (perMin: number, minutesPerSecond: number) => {
  const minimum = Math.max(1, Math.ceil(perMin * minutesPerSecond / 20))
  return NICE.find(n => n >= minimum) ?? minimum
}

function poisson(lambda: number, random: () => number): number {
  let k = 0, p = Math.exp(-lambda), sum = p
  const u = random()
  while (u > sum && k < 12) { k += 1; p *= lambda / k; sum += p }
  return k
}
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

type Part = { x: number; emote?: number; other?: true; gap?: number }
type Line = { pill: { color: string; width: number }; rows: Part[][]; height: number }

/**
 * Draws chat into the canvas: `minutes[0]` is the first minute of the range,
 * `from` its offset from the peak. With `still`, one frame for the clock's time
 * and no motion (reduced motion: Show chat).
 */
export function startEcho(canvas: HTMLCanvasElement, minutes: readonly EchoMinute[], emotes: readonly EchoEmote[], options: {
  from: number; start: number; stopAt: number; speed: number; still: boolean; seed: number; onTime?: (t: number, playing: boolean) => void
}): EchoView {
  const ctx = canvas.getContext('2d')
  // The theme's colours, read where the canvas sits: a canvas can't take var().
  const theme = getComputedStyle(canvas)
  const token = (name: string, fallback: string) => theme.getPropertyValue(name).trim() || fallback
  const ink = token('--fma-text', '#fafafa'), subInk = token('--fma-sub', '#a1a1aa'), ground = token('--fma-bg', '#09090b')
  const clock: EchoClock = { t: options.start, from: options.from, to: options.from + minutes.length - 1, speed: options.speed, playing: !options.still, stopAt: options.stopAt }
  const lineH = 20, em = 16, pad = 10
  let width = 1, height = 1, lines: Line[] = [], offset = 0, acc = 0, every = 1, raf = 0, last = 0
  const images = emotes.map(emote => {
    if (!emote.src) return null
    const image = new Image()
    image.decoding = 'async'
    image.src = emote.src
    return image
  })
  const minuteAt = (t: number) => minutes[Math.max(0, Math.min(minutes.length - 1, Math.round(t) - options.from))]!
  // Messages a minute at time t: each minute eases in from the one before over its first quarter, then holds
  // a level chosen so the minute's total is still exactly its measured count.
  const rateAt = (t: number) => {
    const k = Math.max(0, Math.min(minutes.length - 1, Math.round(t) - options.from))
    const now = minutes[k]!.chat
    if (k === 0) return now
    const before = minutes[k - 1]!.chat
    const u = t - options.from - k + 0.5
    let f = 0.25
    if (now < before) f = Math.min(f, now / before)
    const level = (now - f * before / 2) / (1 - f / 2)
    return u < f ? before + (level - before) * u / f : level
  }
  const pickEmote = (random: () => number): number | null => {
    let x = random()
    for (let index = 0; index < emotes.length; index += 1) { x -= emotes[index]!.share; if (x <= 0) return index }
    // A use outside the top 3: drawn as a grey disc.
    return null
  }
  const makeLine = (minute: EchoMinute, random: () => number): Line => {
    const perLine = minute.uses / Math.max(1, minute.chat)
    const mean = Math.max(1, Math.min(6, 0.8 + perLine * 1.4))
    const carries = Math.min(0.95, perLine / mean)
    const pill = { color: PILLS[Math.floor(random() * PILLS.length)]!, width: 26 + Math.floor(random() * 40) }
    const parts: Omit<Part, 'x'>[] = []
    if (random() < carries) {
      if (random() < 0.3) parts.push({ gap: 14 + random() * 50 })
      const emote = pickEmote(random)
      const count = 1 + poisson(mean - 1, random)
      for (let index = 0; index < count; index += 1) parts.push(emote == null ? { other: true } : { emote })
    } else {
      const segments = 1 + Math.floor(random() * 4)
      for (let index = 0; index < segments; index += 1) parts.push({ gap: 12 + random() * 58 })
    }
    const rows: Part[][] = [[]]
    let x = pad + pill.width + 8
    for (const part of parts) {
      const w = part.gap == null ? em + 3 : part.gap + 5
      if (x + w > width - pad && rows.at(-1)!.length) { rows.push([]); x = pad + 10 }
      rows.at(-1)!.push({ ...part, x })
      x += w
    }
    return { pill, rows, height: rows.length * lineH }
  }
  const draw = () => {
    if (!ctx) return
    ctx.clearRect(0, 0, width, height)
    let y = height - pad + offset
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      const line = lines[index]!
      y -= line.height
      if (y + line.height < 0) { lines.splice(0, index); break }
      const mid = (row: number) => y + row * lineH + lineH / 2
      ctx.globalAlpha = 0.85
      ctx.fillStyle = line.pill.color
      ctx.beginPath(); ctx.roundRect(pad, mid(0) - 4, line.pill.width, 8, 4); ctx.fill()
      ctx.globalAlpha = 1
      line.rows.forEach((row, r) => {
        for (const part of row) {
          const image = part.emote != null ? images[part.emote] : null
          if (image?.complete && image.naturalWidth) ctx.drawImage(image, part.x, mid(r) - em / 2, em, em)
          else if (part.gap == null) { ctx.globalAlpha = 0.12; ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(part.x + em / 2, mid(r), em * 0.36, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1 }
          else { ctx.globalAlpha = 0.13; ctx.fillStyle = ink; ctx.beginPath(); ctx.roundRect(part.x, mid(r) - 4, part.gap, 8, 4); ctx.fill(); ctx.globalAlpha = 1 }
        }
      })
    }
    if (every > 1) {
      const text = `1 in ${every} lines shown`
      ctx.font = '600 12px Inter, system-ui, sans-serif'
      const boxW = ctx.measureText(text).width + 16, boxX = width - pad - boxW
      ctx.globalAlpha = 0.86; ctx.fillStyle = ground; ctx.beginPath(); ctx.roundRect(boxX, 8, boxW, 20, 10); ctx.fill(); ctx.globalAlpha = 1
      ctx.fillStyle = subInk; ctx.textBaseline = 'middle'; ctx.fillText(text, boxX + 8, 18.5)
    }
  }
  // A chat column is never empty: start from a full still frame, then let new lines arrive.
  const fillStill = () => {
    const random = seeded(Math.round((clock.t + 40) * 997) + options.seed)
    const minute = minuteAt(clock.t)
    lines = []; offset = 0; every = everyFor(minute.chat, clock.speed)
    let filled = 0
    while (filled < height + lineH) { const line = makeLine(minute, random); lines.unshift(line); filled += line.height }
    draw()
  }
  const size = () => {
    const box = canvas.getBoundingClientRect()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    width = Math.max(1, Math.round(box.width)); height = Math.max(1, Math.round(box.height))
    canvas.width = width * dpr; canvas.height = height * dpr
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - (last || now)) / 1000)
    last = now
    if (document.hidden || !clock.playing) return
    const previous = clock.t
    clock.t += dt * clock.speed
    if (clock.stopAt != null && clock.t >= clock.stopAt) { clock.t = clock.stopAt; clock.playing = false }
    const minute = minuteAt(clock.t)
    every = everyFor(minute.chat, clock.speed)
    acc += rateAt(clock.t) * (clock.t - previous) / every
    let spawn = Math.floor(acc); acc -= spawn
    spawn = Math.min(spawn, Math.ceil(height / lineH) + 2)
    for (let index = 0; index < spawn; index += 1) { const line = makeLine(minute, Math.random); lines.push(line); offset += line.height }
    offset = Math.min(height, offset * Math.exp(-dt * 16))
    draw()
    options.onTime?.(clock.t, clock.playing)
  }
  const resize = new ResizeObserver(() => { size(); fillStill() })
  resize.observe(canvas)
  size()
  Promise.all(images.map(image => image?.decode().catch(() => undefined))).then(() => { if (!raf && options.still) fillStill() })
  fillStill()
  options.onTime?.(clock.t, clock.playing)
  if (!options.still) raf = requestAnimationFrame(frame)
  return {
    clock,
    destroy() { cancelAnimationFrame(raf); raf = 0; resize.disconnect() },
    seek(t: number) {
      clock.t = Math.max(clock.from, Math.min(clock.to, t))
      clock.stopAt = Math.min(clock.to, clock.t + 6)
      fillStill()
      options.onTime?.(clock.t, clock.playing)
    },
    play() {
      if (options.still) return
      clock.playing = true
      if (!raf) { last = 0; raf = requestAnimationFrame(frame) }
    },
  }
}
