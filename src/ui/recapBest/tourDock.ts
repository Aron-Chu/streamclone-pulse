import { t } from '../uiText.ts'
import { fill } from './bestMoments.ts'

/**
 * The bar on Twitch's player while a tour plays: which moment, how far, and
 * previous, play and next. Plain DOM in its own shadow root, so Twitch's
 * styles and shortcuts and ours never meet. It steps aside with the pointer,
 * like Twitch's own controls, and sits above them.
 */
export interface DockView {
  index: number
  progress: number
  playing: boolean
  done: boolean
  time: string
  figure: { value: string; note: string; name?: string; image?: string }
  problem: string
}

export interface Dock {
  show: (view: DockView) => void
  remove: () => void
}

interface DockInput {
  title: string
  count: number
  onPrevious: () => void
  onNext: () => void
  onToggle: () => void
  /** Back to where the viewer was, once it is over; back to the stream (`live`), the whole time. */
  onBack?: { text: string; run: () => void; live?: boolean }
  onClose: () => void
}

export const PLAYER = '[data-a-target="video-player"], .video-player, .video-player__container'
const IDLE_MS = 4_000

export const ICONS = {
  previous: 'M2 2h2v12H2zM14 2v12L5 8z',
  next: 'M12 2h2v12h-2zM2 2v12l9-6z',
  play: 'M3 1.5v13L14 8z',
  pause: 'M3 2h4v12H3zM9 2h4v12H9z',
  close: 'M3.4 2 2 3.4 6.6 8 2 12.6 3.4 14 8 9.4l4.6 4.6 1.4-1.4L9.4 8 14 3.4 12.6 2 8 6.6z',
}

const CSS = `
:host{position:absolute;inset:auto 0 72px;z-index:40;display:flex;justify-content:center;pointer-events:none;container-type:inline-size}
*{box-sizing:border-box;min-width:0;margin:0}
.d{width:min(560px,calc(100% - 24px));padding:10px 14px 12px;border-radius:22px;background:rgb(26 26 29/.86);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);color:#fff;font:500 13px/1.35 Inter,Roobert,"Helvetica Neue",Arial,sans-serif;pointer-events:auto;box-shadow:0 12px 40px rgb(0 0 0/.35);animation:in .32s cubic-bezier(.2,.9,.3,1);transition:opacity .24s,transform .24s}
.d[data-aside]:not(:focus-within){opacity:0;transform:translateY(8px);pointer-events:none}
@keyframes in{from{opacity:0;transform:translateY(16px)}}
.s{display:flex;align-items:center;gap:4px}
.s i{flex:1;height:4px;border-radius:9px;background:rgb(255 255 255/.27);overflow:hidden}
.s b{display:block;height:100%;background:#fff;border-radius:9px;transform-origin:0 50%;transform:scaleX(0);transition:transform .25s linear}
.r{display:flex;align-items:center;gap:8px;margin-top:4px}
.w{margin-right:auto;display:flex;align-items:center;gap:10px}
.w img{height:32px;max-width:58px;object-fit:contain;flex:none}
.w p,.w strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.w strong{font-size:16px;font-weight:700;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.w p{color:#d9d9e0}
button{font:inherit;color:inherit;border:0;cursor:pointer;flex:none;display:grid;place-items:center;border-radius:99px;transition:transform .16s,background .16s}
button:active{transform:scale(.94)}
button:focus-visible{outline:2px solid #fff;outline-offset:2px}
button:disabled{opacity:.4;cursor:default}
svg{width:17px;height:17px;fill:currentColor}
.k{width:44px;height:44px;background:rgb(255 255 255/.11)}
.k:hover:not(:disabled){background:rgb(255 255 255/.2)}
.k.p{background:#fff;color:#111}
.x{width:32px;height:32px;background:none;margin:-4px -8px -4px 4px}.x svg{width:12px;height:12px}.x:hover{background:rgb(255 255 255/.14)}
.t{min-height:44px;padding:0 16px;background:rgb(255 255 255/.11);font-weight:700;white-space:nowrap}
.t.p{background:#fff;color:#111}.t.p~.p,.r:has(.t.p) .k.p{background:rgb(255 255 255/.11);color:#fff}
[hidden]{display:none!important}
.l{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@container (max-width:420px){.w img{display:none}.k{width:40px;height:40px}.w strong{font-size:14px}.t{padding:0 12px}.r:has(.t.p) .k:not(.p){display:none}}
@media(prefers-reduced-motion:reduce){.d,.d *{animation:none!important;transition:none!important}}
`

export const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Node[]): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children)
  return node
}
const SVG = 'http://www.w3.org/2000/svg'
export function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('aria-hidden', 'true')
  const shape = document.createElementNS(SVG, 'path')
  shape.setAttribute('d', path)
  svg.append(shape)
  return svg
}
export function button(className: string, label: string, path: string, run: () => void): HTMLButtonElement {
  const node = make('button', className, icon(path))
  node.type = 'button'
  node.ariaLabel = node.title = label
  node.onclick = run
  return node
}

export function createDock(video: HTMLVideoElement, input: DockInput): Dock {
  const player = video.closest<HTMLElement>(PLAYER) ?? video.parentElement ?? document.body
  const host = make('div')
  host.setAttribute('data-pulse-tour', '')
  const root = host.attachShadow({ mode: typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__ ? 'closed' : 'open' })
  const style = make('style')
  style.textContent = CSS

  const bars = Array.from({ length: input.count }, () => make('b'))
  const close = button('x', t('Close'), ICONS.close, input.onClose)
  const image = make('img')
  image.alt = ''
  const title = make('strong')
  const note = make('p')
  const words = make('div', '', title, note)
  const previous = button('k', t('Previous moment'), ICONS.previous, input.onPrevious)
  const play = button('k p', t('Play'), ICONS.play, input.onToggle)
  const next = button('k', t('Next moment'), ICONS.next, input.onNext)
  const back = make('button', input.onBack?.live ? 't p' : 't')
  back.type = 'button'
  back.hidden = true
  if (input.onBack) {
    back.textContent = input.onBack.text
    back.onclick = input.onBack.run
  }
  const live = make('div', 'l')
  live.setAttribute('role', 'status')
  const dock = make('div', 'd',
    make('div', 's', ...bars.map(bar => make('i', '', bar)), close),
    make('div', 'r', make('div', 'w', image, words), ...(input.onBack?.live ? [previous, play, next, back] : [back, previous, play, next])),
    live)
  dock.setAttribute('role', 'region')
  dock.ariaLabel = input.title
  root.append(style, dock)

  // Twitch pauses on a click, goes full screen on two, and reads keys as shortcuts.
  const own = ['click', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'keydown', 'keyup', 'keypress', 'contextmenu']
  for (const type of own) host.addEventListener(type, event => event.stopPropagation())
  dock.onkeydown = event => { if (event.key === 'Escape') input.onClose() }

  let idle: number | undefined
  let playing = false
  const wake = (): void => {
    dock.removeAttribute('data-aside')
    window.clearTimeout(idle)
    idle = window.setTimeout(() => { if (playing && !dock.matches(':hover')) dock.setAttribute('data-aside', '') }, IDLE_MS)
  }
  player.addEventListener('pointermove', wake)
  player.append(host)
  wake()

  let shown = ''
  return {
    show(view) {
      bars.forEach((bar, index) => { bar.style.transform = `scaleX(${view.done || index < view.index ? 1 : index === view.index ? view.progress : 0})` })
      const key = [view.index, view.playing, view.done, view.problem, view.figure.image].join('|')
      if (key === shown) return
      shown = key
      playing = view.playing
      image.hidden = view.done || !view.figure.image
      if (view.figure.image && image.src !== view.figure.image) image.src = view.figure.image
      const label = view.playing ? t('Pause') : view.done ? t('Watch again') : t('Play')
      play.replaceChildren(icon(view.playing ? ICONS.pause : ICONS.play))
      play.ariaLabel = play.title = label
      title.textContent = view.done ? t('That was all of them') : [view.time, [view.figure.name, view.figure.value].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
      note.textContent = view.done ? (input.onBack?.live ? t('Going back to live') : input.title) : view.problem || `${fill('{n} of {count}', { n: view.index + 1, count: input.count })} · ${view.figure.note}`
      back.hidden = !input.onBack || !(view.done || input.onBack.live)
      previous.hidden = next.hidden = view.done
      previous.disabled = view.index === 0
      next.disabled = view.index === input.count - 1
      const said = `${title.textContent}. ${note.textContent}`
      if (live.textContent !== said) live.textContent = said
      wake()
    },
    remove() {
      window.clearTimeout(idle)
      player.removeEventListener('pointermove', wake)
      host.remove()
    },
  }
}
