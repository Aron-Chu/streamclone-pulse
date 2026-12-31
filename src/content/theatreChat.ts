import { storedTheatreChat, THEATRE_CHAT_KEY, type TheatreChat } from '../shared/liveExtras.ts'

/**
 * Entry of `content/theatre-chat.js`: see-through chat over the video in
 * Twitch's theatre mode (Aron's pick of 30 Dec). Off until someone picks Glass
 * or Clear in Settings > Chat; content/glass.js asks the worker for it then and
 * hands it the panel's two shadow roots.
 *
 * Only styles: the video takes the whole window, and Twitch's own chat column,
 * with the Chat and Pulse tabs in it, sits on top. Twitch's page is marked only
 * while theatre mode shows chat beside the video, so every other layout, and
 * full screen, stays Twitch's.
 */
const PAGE_MARK = 'data-pulse-theatre'
const HOST_MARK = 'data-over'
/** On Pulse, Twitch's lines and notices would show through the panel. */
const TAB_MARK = 'data-pulse-theatre-tab'
/** Twitch's chat column is 340 px; anything narrower is folded away. */
const OPEN_WIDTH = 300
const CHECK_MS = 700

const on = `html[${PAGE_MARK}]`
const glass = `html[${PAGE_MARK}="glass"]`
const clear = `html[${PAGE_MARK}="clear"]`
const column = '.right-column--theatre'

const PAGE_CSS = `
${on} .persistent-player--theatre,${on} .persistent-player--theatre :is(.tw-aspect,.video-player,.video-player__container,video){width:100%!important}
${on} .persistent-player--theatre .video-player__overlay{right:364px!important;width:auto!important}
${on} ${column}{z-index:3000!important}
${on} ${column} :is(.channel-root__right-column,.channel-root__right-column>*,.chat-shell,.video-chat,.stream-chat,.chat-room,.chat-room__content,.stream-chat-header,.video-chat__header,.chat-input){background:none!important}
${on} ${column} :is(.stream-chat-header,.video-chat__header){border-color:rgb(255 255 255/.1)!important;box-shadow:none!important}
${on} ${column} :is(.vod-message,.chat-line__message,.seventv-message) :is(.text-fragment,.video-chat__message){color:#fff!important}
${on} ${column}{border:0!important}
${on} ${column} :is(.stream-chat-header,.video-chat__header) :is(h2,h4,h5,p){visibility:hidden}
html[${TAB_MARK}] ${column} :is(.chat-room__content>:not(.chat-input),.chat-input>:not(:last-child),.video-chat__message-list-wrapper){visibility:hidden!important}
${glass} ${column}{top:12px!important;right:12px!important;bottom:12px!important;height:auto!important;border-radius:22px;overflow:hidden;background:rgb(14 14 16/.42)!important;-webkit-backdrop-filter:blur(26px) saturate(1.8) brightness(.5);backdrop-filter:blur(26px) saturate(1.8) brightness(.5);box-shadow:0 18px 60px rgb(0 0 0/.4);animation:pulse-over .36s cubic-bezier(.2,.8,.2,1)}
${clear} ${column}:before{content:"";position:absolute;inset:0 0 0 -160px;background:linear-gradient(90deg,transparent,rgb(0 0 0/.62) 55%,rgb(0 0 0/.72));pointer-events:none}
${clear} ${column}>*{position:relative}
${clear} ${column} :is(.vod-message,.chat-line__message,.seventv-message){text-shadow:0 0 2px #000,0 1px 3px #000,0 0 10px rgb(0 0 0/.7)}
@keyframes pulse-over{from{opacity:0;transform:translateX(16px)}}
@media(prefers-reduced-motion:reduce){${glass} ${column}{animation:none}}
`

const over = (kind: string) => `:host([${HOST_MARK}="${kind}"])`
const any = `:host([${HOST_MARK}])`
const cards = ':is(.pulse-section-card,.pulse-clips-section,.pulse-personal-banner,.pulse-state-text,[data-pulse-first-run])'
/** Said four times over: these stand above the panel's own look, wallpaper and Stream light rules, which carry !important. */
const four = '.pulse-shell.pulse-shell.pulse-shell.pulse-shell'
const PANEL_CSS = `
${any} :is(${four},.pulse-root.pulse-root){background:none!important;box-shadow:none!important}
${any} :is(.pulse-wallpaper,.pulse-field){display:none!important}
${any} .pulse-personal-panel{--pulse-chart-bg:transparent;--pulse-ink-929293:rgb(255 255 255/.82);--pulse-ink-a3a3a4:rgb(255 255 255/.82)}
${over('glass')} ${four} ${cards}{background:rgb(255 255 255/.075)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
${over('clear')} ${four} ${cards}{background:rgb(14 14 16/.66)!important;-webkit-backdrop-filter:blur(18px) saturate(1.5)!important;backdrop-filter:blur(18px) saturate(1.5)!important}
${over('glass')} .pulse-sidebar-tabs.pulse-sidebar-tabs{background:rgb(255 255 255/.1)!important}
${over('clear')} .pulse-sidebar-tabs.pulse-sidebar-tabs{background:rgb(14 14 16/.66)!important}
`

let picked: TheatreChat = 'beside'
let shown: TheatreChat = 'beside'
let roots: ShadowRoot[] = []
let timer = 0
const style = (css: string, id: string): HTMLStyleElement => Object.assign(document.createElement('style'), { textContent: css, id })

function check(): void {
  const chat = document.querySelector<HTMLElement>(column)
  const box = chat?.getBoundingClientRect()
  // Beside the video, not under it: a narrow window stacks them.
  const beside = box && box.width >= OPEN_WIDTH && box.height > innerHeight * .8 && !document.fullscreenElement
  const next = beside && document.querySelector('.persistent-player--theatre') ? picked : 'beside'
  const [, panel] = roots.map(root => root.host.getBoundingClientRect())
  // The floating panel keeps its own look; its host has no size.
  const pulse = next !== 'beside' && panel !== undefined && panel.height > innerHeight * .4 && Math.abs(panel.right - box!.right) < 40
  document.documentElement.toggleAttribute(TAB_MARK, pulse)
  for (const root of roots) {
    const host = root.host as HTMLElement
    if (next === 'beside') host.removeAttribute(HOST_MARK)
    else if (host.getAttribute(HOST_MARK) !== next) {
      if (!root.getElementById('pulse-over-css')) root.append(style(PANEL_CSS, 'pulse-over-css'))
      host.setAttribute(HOST_MARK, next)
    }
  }
  if (next === shown) return
  shown = next
  if (next === 'beside') document.documentElement.removeAttribute(PAGE_MARK)
  else {
    if (!document.getElementById('pulse-over-page')) document.head.append(style(PAGE_CSS, 'pulse-over-page'))
    document.documentElement.setAttribute(PAGE_MARK, next)
  }
  // Twitch works out its player and chat sizes on a resize.
  dispatchEvent(new Event('resize'))
}

/** Alt+T and Twitch's own button change the layout a moment after the press. */
const soon = (): void => { setTimeout(check, 60); setTimeout(check, 400) }

function wear(value: unknown): void {
  picked = storedTheatreChat(value)
  const wanted = picked !== 'beside'
  if (wanted && !timer) {
    timer = window.setInterval(check, CHECK_MS)
    addEventListener('click', soon, true)
    addEventListener('keyup', soon, true)
    document.addEventListener('fullscreenchange', check)
  } else if (!wanted && timer) {
    clearInterval(timer)
    timer = 0
    removeEventListener('click', soon, true)
    removeEventListener('keyup', soon, true)
    document.removeEventListener('fullscreenchange', check)
  }
  check()
}

// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseTheatreChat !== 'function') {
  globalThis.__pulseTheatreChat = next => { roots = next; check() }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes[THEATRE_CHAT_KEY]) wear(changes[THEATRE_CHAT_KEY].newValue)
  })
  void chrome.storage.sync.get(THEATRE_CHAT_KEY).then(items => wear(items[THEATRE_CHAT_KEY]), () => undefined)
}
