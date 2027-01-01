import { button, icon, ICONS, make, PLAYER } from '../recapBest/tourDock.ts'
import { t } from '../uiText.ts'

const SHOWN_SECONDS = 12

const CSS = `
:host{position:absolute;inset:auto 0 84px 16px;z-index:40;display:flex;pointer-events:none}
*{box-sizing:border-box;margin:0}
.b{display:flex;align-items:center;gap:12px;max-width:calc(100% - 16px);padding:9px 8px 9px 18px;border-radius:26px;background:rgb(26 26 29/.86);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);box-shadow:0 12px 40px rgb(0 0 0/.35);color:#fff;font:500 13px/1.35 Inter,Roobert,"Helvetica Neue",Arial,sans-serif;pointer-events:auto;animation:in .42s cubic-bezier(.2,.9,.3,1);transition:opacity .28s,transform .28s}
.b[data-gone]{opacity:0;transform:translateY(10px);pointer-events:none}
@keyframes in{from{opacity:0;transform:translateY(16px)}}
strong{display:block;font-size:15px;font-weight:700;letter-spacing:-.01em}
p{color:#d9d9e0}
button{display:grid;place-items:center;flex:none;padding:0;border:0;border-radius:99px;background:none;color:inherit;font:inherit;cursor:pointer;transition:transform .16s,background .16s}
button:active{transform:scale(.95)}
button:focus-visible{outline:2px solid #fff;outline-offset:2px}
svg{width:12px;height:12px;fill:currentColor}
.g{display:flex;align-items:center;gap:8px;min-height:38px;padding:0 16px;background:#fff;color:#111;font-size:14px;font-weight:700;white-space:nowrap}
.x{width:32px;height:32px;margin-left:-6px}.x:hover{background:rgb(255 255 255/.14)}
@media(prefers-reduced-motion:reduce){.b,button{animation:none;transition:none}}
`

interface BarInput {
  title: string
  note: string
  go: string
  onGo: () => void
}

/** Catch up's one-time offer on Twitch's player, above its controls. Pointing at it or tabbing into it keeps it there. Returns how to take it away. */
export function showCatchUpBar(video: HTMLVideoElement, input: BarInput): () => void {
  const player = video.closest<HTMLElement>(PLAYER) ?? video.parentElement ?? document.body
  const host = make('div')
  host.setAttribute('data-pulse-catch-up', '')
  const root = host.attachShadow({ mode: typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__ ? 'closed' : 'open' })
  const style = make('style')
  style.textContent = CSS
  const title = make('strong')
  title.textContent = input.title
  const note = make('p')
  note.textContent = input.note
  const go = make('button', 'g', icon(ICONS.play), document.createTextNode(input.go))
  go.type = 'button'
  go.onclick = () => { leave(); input.onGo() }
  const words = make('div', '', title, note)
  words.setAttribute('role', 'status')
  const bar = make('div', 'b', words, go, button('x', t('Close'), ICONS.close, () => leave()))
  bar.setAttribute('role', 'region')
  bar.ariaLabel = t('Catch up')
  root.append(style, bar)
  // Twitch pauses on a click, goes full screen on two, and reads keys as shortcuts.
  for (const type of ['click', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'keydown', 'keyup', 'keypress', 'contextmenu']) host.addEventListener(type, event => event.stopPropagation())
  bar.onkeydown = event => { if (event.key === 'Escape') leave() }
  player.append(host)

  let left = SHOWN_SECONDS
  let going = 0
  const timer = window.setInterval(() => {
    if (document.hidden || bar.matches(':hover, :focus-within')) return
    if (--left <= 0) leave()
  }, 1000)
  function leave(): void {
    window.clearInterval(timer)
    bar.setAttribute('data-gone', '')
    going ||= window.setTimeout(() => host.remove(), 300)
  }
  return () => { window.clearInterval(timer); window.clearTimeout(going); host.remove() }
}
