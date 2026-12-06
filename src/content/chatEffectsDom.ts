import { CHAT_EFFECT_COLOURS, readChatEffectPrefix, type ChatEffectMotion } from '../shared/chatEffects.ts'
import { CHAT_LINE, locateChat, newestFirst, type ChatStyle } from './chatLines.ts'

/**
 * Chat effects, DOM side: a chat line whose message starts with a colour or
 * motion word (`gold:wave: hi`) shows the rest of the message in that colour,
 * and its letters move once. The looks board's rules: it plays once, about two
 * seconds; hovering the line plays it again; reduced motion shows the colour
 * only; nothing flashes; only chat text changes.
 *
 * Scoped exception to "we never mutate Twitch's DOM" (owner decision D3), the
 * same as the Supporter crests: this module only ADDS its own
 * `<span class="sp-fx">` copies and `data-sp-fx*` attributes. It never
 * removes, moves or edits Twitch's nodes, text, classes or inline styles, and
 * `undecorateEffects` restores the DOM exactly. Twitch's own text stays in the
 * page, visually hidden by an attribute rule, so screen readers and copying a
 * selection still get the message as typed; the copy beside it is
 * aria-hidden. Emotes stay Twitch's own pictures and only get an index
 * attribute, so they move in turn with the letters.
 *
 * It reads no layout (the static test bans layout reads and innerHTML in these
 * files) and sends nothing anywhere.
 */

/** The message body per style: Twitch and BTTV, then FFZ's own render; 7TV's. */
const BODY: Record<ChatStyle, string> = {
  native: '[data-a-target="chat-line-message-body"], .message',
  '7tv': '.seventv-chat-message-body-text',
}
/** Plain text runs inside the body. */
const TEXT: Record<ChatStyle, string> = {
  native: '.text-fragment',
  '7tv': '.text-token',
}
const EMOTE = 'img.chat-line__message--emote, img.chat-image, img.seventv-chat-emote, .emote-token img'
/** Twitch and 7TV mark removed messages; those never get an effect. */
const DELETED = '[class*="deleted"]'
/** More letters and emotes than this: colour only, so a long message never plays for long. */
export const MAX_MOVING = 120
/** Longer words may break mid-word, as Twitch breaks its own long words. */
const KEEP_WHOLE = 20
export const CHAT_EFFECTS_STYLE_ID = 'streampulse-chat-effects'
/** Lines handled synchronously per observer callback; the rest wait for the next task. */
const MAX_LINES_PER_CALLBACK = 300
/** More new lines than this in one callback is history arriving (recent messages, a reconnect), not live chat: colour only, still. */
const LIVE_BURST = 10
/** A line Twitch keeps re-rendering is left as typed after this many tries. */
const MAX_REDOS = 3
const LINE_ATTRS = ['data-sp-fx', 'data-sp-fx-c', 'data-sp-fx-m', 'data-sp-fx-k', 'data-sp-fx-p']

/** 'a' plays as it arrives; 's' is still (lines already on screen when the script starts). */
export type ChatEffectPlay = 'a' | 's'

type Segmenter = { segment(text: string): Iterable<{ segment: string }> }
type SegmenterClass = new (locale?: string, options?: { granularity: 'grapheme' }) => Segmenter
const SegmenterImpl = (Intl as unknown as { Segmenter?: SegmenterClass }).Segmenter
const segmenter: Segmenter | null = SegmenterImpl ? new SegmenterImpl(undefined, { granularity: 'grapheme' }) : null

/** User-perceived letters, so an emoji or an accented letter moves as one. */
function graphemes(text: string): string[] {
  return segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text)
}

/** The stagger shrinks for longer messages, so every message plays in about the same time. */
function speedBucket(moving: number): string {
  return moving <= 27 ? '1' : moving <= 45 ? '2' : moving <= 70 ? '3' : '4'
}

function spellOut(copy: Element, text: string, start: number): number {
  const doc = copy.ownerDocument
  let index = start
  for (const piece of text.split(/(\s+)/)) {
    if (!piece) continue
    if (/^\s+$/.test(piece)) {
      copy.append(doc.createTextNode(piece))
      continue
    }
    const letters = graphemes(piece)
    let holder: Element = copy
    if (letters.length <= KEEP_WHOLE) {
      holder = doc.createElement('span')
      holder.className = 'sp-fx-w'
      copy.append(holder)
    }
    for (const letter of letters) {
      const span = doc.createElement('span')
      span.className = 'sp-fx-l'
      span.setAttribute('data-sp-fx-i', String(Math.min(index++, MAX_MOVING)))
      span.textContent = letter
      holder.append(span)
    }
  }
  return index
}

/** Adds the effect to one line. Returns true when the line carries one. */
export function decorateLine(line: Element, style: ChatStyle, play: ChatEffectPlay): boolean {
  if (line.hasAttribute('data-sp-fx')) return true
  if (line.matches(DELETED) || line.querySelector(DELETED)) return false
  const body = line.querySelector(BODY[style])
  if (!body) return false
  const textSelector = TEXT[style]
  const parts = Array.from(body.querySelectorAll(`${textSelector}, ${EMOTE}`))
  const first = parts[0]
  if (!first || !first.matches(textSelector)) return false
  const lead = (first.textContent ?? '').replace(/^\s+/, '')
  const prefix = readChatEffectPrefix(lead)
  if (!prefix) return false
  // The prefix must open the message: a mention or link before it means it's mid-sentence.
  if (!(body.textContent ?? '').replace(/^\s+/, '').startsWith(lead.slice(0, prefix.length))) return false
  const rest = lead.slice(prefix.length)
  if (!rest.trim() && parts.length < 2) return false
  let moving = 0
  for (const part of parts) {
    if (!part.matches(textSelector)) { moving += 1; continue }
    // Only plain text runs are copied; anything nested (an extension's emote) leaves the line as typed.
    if (part.firstElementChild) return false
    moving += graphemes((part === first ? rest : part.textContent ?? '').replace(/\s+/g, '')).length
  }
  const colour = prefix.colour
  const motion: ChatEffectMotion | null = prefix.motion && moving <= MAX_MOVING ? prefix.motion : null
  if (!colour && !motion) return false
  const doc = line.ownerDocument
  let index = 0
  for (const part of parts) {
    if (!part.matches(textSelector)) {
      if (motion && motion !== 'shake') part.setAttribute('data-sp-fx-i', String(Math.min(index++, MAX_MOVING)))
      continue
    }
    const text = part === first ? rest : part.textContent ?? ''
    const copy = doc.createElement('span')
    copy.className = 'sp-fx'
    copy.setAttribute('aria-hidden', 'true')
    if (motion) index = spellOut(copy, text, index)
    else copy.textContent = text
    part.setAttribute('data-sp-fx-src', '')
    part.after(copy)
  }
  line.setAttribute('data-sp-fx', '')
  if (colour) line.setAttribute('data-sp-fx-c', colour)
  if (motion) {
    line.setAttribute('data-sp-fx-m', motion)
    line.setAttribute('data-sp-fx-k', speedBucket(index))
    line.setAttribute('data-sp-fx-p', play)
  }
  return true
}

/** Removes everything this module added under `root` (or on `root` itself). */
export function undecorateEffects(root: ParentNode): void {
  for (const copy of Array.from(root.querySelectorAll('.sp-fx'))) copy.remove()
  for (const element of Array.from(root.querySelectorAll('[data-sp-fx-src], [data-sp-fx-i]'))) {
    element.removeAttribute('data-sp-fx-src')
    element.removeAttribute('data-sp-fx-i')
  }
  const lines = Array.from(root.querySelectorAll('[data-sp-fx]'))
  if (root instanceof Element && root.hasAttribute('data-sp-fx')) lines.push(root)
  for (const line of lines) for (const name of LINE_ATTRS) line.removeAttribute(name)
}

/** [timing after the name, keyframes, whether emotes move too], from the looks board. */
const MOTION_CSS: Record<ChatEffectMotion, readonly [string, string, boolean]> = {
  wave: ['.8s ease-in-out calc(var(--sp-i)*45ms*var(--sp-k,1)) 2 both', '0%,100%{translate:0 0}25%{translate:0 -3px}75%{translate:0 2px}', true],
  bounce: ['.6s cubic-bezier(.3,.6,.4,1) calc(var(--sp-i)*40ms*var(--sp-k,1)) 1 both', '0%{translate:0 0}40%{translate:0 -6px}70%{translate:0 0}85%{translate:0 -1.5px}100%{translate:0 0}', true],
  shake: ['.26s linear calc(var(--sp-i)*6ms*var(--sp-k,1)) 4 both', '0%,100%{translate:0 0}25%{translate:-1px .5px}50%{translate:1px -.5px}75%{translate:-.5px -.5px}', false],
  slide: ['.5s cubic-bezier(.16,1,.3,1) calc(var(--sp-i)*22ms*var(--sp-k,1)) both', 'from{opacity:0;translate:-8px 0}to{opacity:1;translate:0 0}', true],
}

/**
 * The chunk's one stylesheet. Two copies of each motion's keyframes ('a' and
 * 'b'), so swapping a line's phase restarts its animation without a layout read.
 */
export function chatEffectsCss(): string {
  const letter = '.sp-fx-l'
  const emote = 'img[data-sp-fx-i]'
  let css = '[data-sp-fx-src]{position:absolute!important;width:1px!important;height:1px!important;margin:-1px!important;padding:0!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important}'
    + '.sp-fx{-webkit-user-select:none;user-select:none}'
    + '.sp-fx-w{display:inline-block;white-space:nowrap}'
    + '.sp-fx-l{display:inline-block;white-space:pre}'
  for (const [name, [dark, light]] of Object.entries(CHAT_EFFECT_COLOURS)) {
    css += `[data-sp-fx-c="${name}"] .sp-fx{color:${dark}}html.tw-root--theme-light [data-sp-fx-c="${name}"] .sp-fx{color:${light}}`
  }
  css += 'html:not(.tw-root--theme-light) [data-sp-fx-c="glow"] .sp-fx{text-shadow:0 0 8px rgba(251,191,36,.42),0 0 2px rgba(251,191,36,.3)}'
  for (const [motion, [timing, frames, emotes]] of Object.entries(MOTION_CSS)) {
    for (const phase of ['a', 'b']) {
      const on = `[data-sp-fx-p="${phase}"][data-sp-fx-m="${motion}"] `
      css += `${on}${letter}${emotes ? `,${on}${emote}` : ''}{animation:sp-fx-${motion}-${phase} ${timing}}@keyframes sp-fx-${motion}-${phase}{${frames}}`
    }
  }
  for (let i = 0; i <= MAX_MOVING; i++) css += `[data-sp-fx-i="${i}"]{--sp-i:${i}}`
  css += '[data-sp-fx-k="2"]{--sp-k:.6}[data-sp-fx-k="3"]{--sp-k:.38}[data-sp-fx-k="4"]{--sp-k:.25}'
  css += `@media (prefers-reduced-motion:reduce){${letter},${emote}{animation:none!important}}`
  return css
}

/**
 * One MutationObserver on the located message container (childList, no
 * subtree), as the crests use: new lines are decorated in the observer's
 * microtask, before the browser paints them. Each decorated line also gets a
 * small observer on its own message body (and on the line's classes), so a
 * message a moderator removes, or text Twitch re-renders, goes back to exactly
 * what Twitch shows.
 */
export class ChatEffectsDecorator {
  private container: Element | null = null
  private style: ChatStyle | null = null
  private observer: MutationObserver | null = null
  private processed = new WeakSet<Element>()
  private watchers = new WeakMap<Element, MutationObserver>()
  private redos = new WeakMap<Element, number>()
  private backlog: Element[] = []
  private backlogTimer: ReturnType<typeof setTimeout> | null = null
  private watchTimer: ReturnType<typeof setInterval> | null = null
  private styleElement: HTMLStyleElement | null = null
  private hovered: Element | null = null
  private running = false

  constructor(private doc: Document) {}

  get active(): boolean { return this.running }

  start(): void {
    if (this.running) return
    this.running = true
    if (!this.styleElement) {
      const element = this.doc.createElement('style')
      element.id = CHAT_EFFECTS_STYLE_ID
      element.textContent = chatEffectsCss()
      ;(this.doc.head ?? this.doc.documentElement).append(element)
      this.styleElement = element
    }
    this.attach()
    // Re-find the container after SPA navigation or a 7TV/FFZ swap: one
    // querySelector every 2 s, and nothing at all while the tab is hidden.
    this.watchTimer = setInterval(() => { if (!this.doc.hidden) this.attach() }, 2_000)
  }

  /** Disconnects and removes every copy, attribute and the stylesheet. */
  stop(): void {
    this.running = false
    this.observer?.disconnect()
    this.observer = null
    this.container?.removeEventListener('mouseover', this.onOver)
    this.container?.removeEventListener('mouseleave', this.onLeave)
    if (this.watchTimer !== null) clearInterval(this.watchTimer)
    if (this.backlogTimer !== null) clearTimeout(this.backlogTimer)
    this.watchTimer = null
    this.backlogTimer = null
    this.backlog = []
    for (const line of Array.from(this.doc.querySelectorAll('[data-sp-fx]'))) {
      this.watchers.get(line)?.disconnect()
      this.watchers.delete(line)
    }
    this.container = null
    this.style = null
    this.hovered = null
    this.processed = new WeakSet()
    this.styleElement?.remove()
    this.styleElement = null
    undecorateEffects(this.doc)
  }

  /** Start over on the chat as it is now (after an orphaned copy removed itself). */
  restart(): void {
    if (!this.running) return
    this.stop()
    this.start()
  }

  /** Attach to the best container if it changed. */
  attach(): void {
    if (!this.running) return
    const found = locateChat(this.doc)
    if (found?.container === this.container) return
    this.observer?.disconnect()
    this.observer = null
    this.container?.removeEventListener('mouseover', this.onOver)
    this.container?.removeEventListener('mouseleave', this.onLeave)
    this.hovered = null
    // Lines still waiting from the old container are not this chat's: they go, with their timer.
    if (this.backlogTimer !== null) clearTimeout(this.backlogTimer)
    this.backlogTimer = null
    this.backlog = []
    this.container = found?.container ?? null
    this.style = found?.style ?? null
    if (!found) return
    this.observer = new MutationObserver(records => this.onMutations(records))
    this.observer.observe(found.container, { childList: true })
    found.container.addEventListener('mouseover', this.onOver)
    found.container.addEventListener('mouseleave', this.onLeave)
    // Lines already on screen show their colour and stay still.
    this.queue(newestFirst(found.container), 's')
  }

  /** Pointing at a line that moves plays it again: its phase swaps, which restarts the animation. */
  private onOver = (event: Event): void => {
    const target = event.target
    const line = target instanceof Element ? target.closest('[data-sp-fx-m]') : null
    if (line === this.hovered) return
    this.hovered = line
    if (line) line.setAttribute('data-sp-fx-p', line.getAttribute('data-sp-fx-p') === 'a' ? 'b' : 'a')
  }

  /** Leaving the chat (for the box or the video) lets the same line play again on the way back. */
  private onLeave = (): void => { this.hovered = null }

  private onMutations(records: MutationRecord[]): void {
    const added: Element[] = []
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) if (node.nodeType === 1) added.push(node as Element)
    }
    this.queue(added, added.length > LIVE_BURST ? 's' : 'a')
  }

  private queue(nodes: Element[], play: ChatEffectPlay): void {
    const now = nodes.slice(0, MAX_LINES_PER_CALLBACK)
    for (const node of now) this.process(node, play)
    if (nodes.length > now.length) {
      this.backlog.push(...nodes.slice(now.length))
      this.drainLater()
    }
  }

  /** Backlog lines are history above the fold: still. */
  private drainLater(): void {
    if (this.backlogTimer !== null) return
    this.backlogTimer = setTimeout(() => {
      this.backlogTimer = null
      const slice = this.backlog.splice(0, MAX_LINES_PER_CALLBACK)
      for (const node of slice) if (node.isConnected) this.process(node, 's')
      if (this.backlog.length) this.drainLater()
    }, 0)
  }

  private process(node: Element, play: ChatEffectPlay): void {
    const style = this.style
    if (!style) return
    const selector = CHAT_LINE[style]
    const line = node.matches(selector) ? node : node.querySelector(selector)
    if (!line || this.processed.has(line)) return
    this.processed.add(line)
    if (decorateLine(line, style, play)) this.watch(line, style)
  }

  private watch(line: Element, style: ChatStyle): void {
    const body = line.querySelector(BODY[style])
    if (!body) return
    const observer = new MutationObserver(records => {
      // A class change counts only when it marks the message removed (how Twitch and 7TV mark some deletions); hover and other class changes leave the line as it is.
      if (records.every(record => record.type === 'attributes') && !(line.matches(DELETED) || line.querySelector(DELETED))) return
      observer.disconnect()
      this.watchers.delete(line)
      // Only a line that was playing plays again; one whose phase an older copy of this script removed stays still.
      const phase = line.getAttribute('data-sp-fx-p')
      const play: ChatEffectPlay = phase === 'a' || phase === 'b' ? 'a' : 's'
      undecorateEffects(line)
      const redos = (this.redos.get(line) ?? 0) + 1
      this.redos.set(line, redos)
      if (!this.running || !line.isConnected || redos > MAX_REDOS) return
      if (decorateLine(line, style, play)) this.watch(line, style)
    })
    observer.observe(body, { childList: true, subtree: true, characterData: true })
    // Only class: this module never sets one on Twitch's nodes, so its own changes never come back here.
    observer.observe(line, { attributes: true, attributeFilter: ['class'], subtree: true })
    this.watchers.set(line, observer)
  }
}
