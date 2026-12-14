import { CHAT_EFFECT_COLOURS, readChatEffectPrefix, type ChatEffectMotion } from '../shared/chatEffects.ts'
import { CHAT_LINE, locateChat, newestFirst, type ChatStyle } from './chatLines.ts'

/**
 * Chat effects, DOM side: a chat line whose message starts with a colour or
 * motion word (`gold:wave: hi`) shows the rest of the message in that colour,
 * and its letters move once. The looks board's rules: it plays once, about two
 * seconds; hovering the line plays it again; reduced motion shows the colour
 * only; nothing flashes; only chat text changes. The next-ideas board added
 * decode (letters scramble, then lock), whisper (grey italics, a look rather
 * than a movement), pulse, Chants (three or more identical messages in a row
 * get a violet rail and a ×N count) and the Colours only setting.
 *
 * Scoped exception to "we never mutate Twitch's DOM" (owner decision D3), the
 * same as the Supporter crests: this module only ADDS its own
 * `<span class="sp-fx">` copies and `data-sp-fx*` attributes. It never
 * removes, moves or edits Twitch's nodes, text, classes or inline styles, and
 * `undecorateEffects` restores the DOM exactly. Twitch's own text stays in the
 * page, visually hidden by an attribute rule, so screen readers and copying a
 * selection still get the message as typed; the copy beside it is
 * aria-hidden. Emotes stay Twitch's own pictures and only get an index
 * attribute, so they move in turn with the letters. Chants are attributes
 * only: the rail is a background on the line and the count an `::after` on
 * the message body, so neither adds a node or moves Twitch's layout.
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
/** More new lines than this in one callback play still, colour only: history arriving (recent messages, a reconnect) or a very fast chat. */
const LIVE_BURST = 10
/** More than this in one callback is history (Twitch's recent messages are often about 50), which ends a chant; a fast chat's smaller bursts still count toward one. */
const HISTORY_BURST = 30
/** A line Twitch keeps re-rendering is left as typed after this many tries. */
const MAX_REDOS = 3
/** 't' marks a neon line's message body, which carries the tube. */
const LINE_ATTRS = ['data-sp-fx', 'data-sp-fx-c', 'data-sp-fx-m', 'data-sp-fx-k', 'data-sp-fx-p', 'data-sp-fx-t']
/** Chants: a run's rail on each line ('f' first, 'm', 'l' last), and 'o' once the run is over. Its count sits on the newest line's message body. */
const CHANT_ATTRS = ['data-sp-fx-r', 'data-sp-fx-o', 'data-sp-fx-n']
/** This many identical messages in a row is a chant. */
export const CHANT_MIN = 3
/** decode: the symbols drawn over each letter until it locks. */
const GLYPHS = '#%&*+=?<>/\\|~^$@'

/** 'a' plays as it arrives; 's' is still (lines already on screen when the script starts). */
export type ChatEffectPlay = 'a' | 's'

/** Reduced motion gets what Colours only gets: no scramble and no chants (the stylesheet stops the rest). */
export function reducedMotion(doc: Document): boolean {
  return doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
}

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

/**
 * Adds the effect to one line. Returns true when the line carries one.
 * `motions` false is Colours only: colours and whisper, nothing that moves.
 */
export function decorateLine(line: Element, style: ChatStyle, play: ChatEffectPlay, motions = true): boolean {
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
  // whisper is a look, not a movement: any length, Colours only keeps it, and its grey replaces a colour.
  const whisper = prefix.motion === 'whisper'
  const colour = whisper ? null : prefix.colour
  const motion: ChatEffectMotion | null = whisper || (prefix.motion && motions && moving <= MAX_MOVING) ? prefix.motion : null
  // Colours only still hides a motion word, as reduced motion does, so `wave: hi` reads "hi".
  if (!colour && !motion && (motions || !prefix.motion)) return false
  const spelled = motion && !whisper
  const doc = line.ownerDocument
  let index = 0
  for (const part of parts) {
    if (!part.matches(textSelector)) {
      if (motion && MOTION_CSS[motion as CssMotion]?.[2]) part.setAttribute('data-sp-fx-i', String(Math.min(index++, MAX_MOVING)))
      continue
    }
    const text = part === first ? rest : part.textContent ?? ''
    const copy = doc.createElement('span')
    copy.className = 'sp-fx'
    copy.setAttribute('aria-hidden', 'true')
    if (spelled) index = spellOut(copy, text, index)
    else copy.textContent = text
    part.setAttribute('data-sp-fx-src', '')
    part.after(copy)
  }
  line.setAttribute('data-sp-fx', '')
  if (colour) line.setAttribute('data-sp-fx-c', colour)
  if (colour === 'neon') body.setAttribute('data-sp-fx-t', '')
  if (motion) {
    line.setAttribute('data-sp-fx-m', motion)
    line.setAttribute('data-sp-fx-k', speedBucket(index))
    line.setAttribute('data-sp-fx-p', play)
    if (motion === 'decode' && play === 'a') scramble(line)
  } else if (colour === 'neon' && motions) line.setAttribute('data-sp-fx-p', play)
  return true
}

const scrambles = new WeakMap<Element, ReturnType<typeof setInterval>>()

/**
 * decode: each letter keeps its place and width while a symbol is drawn over
 * it, about 18 times a second, then the letters lock in from left to right;
 * all are plain by 540 ms. Only attributes on this module's own letters change.
 */
export function scramble(line: Element): void {
  if (reducedMotion(line.ownerDocument)) return
  clearInterval(scrambles.get(line))
  const letters = Array.from(line.querySelectorAll('.sp-fx-l'))
  const step = 380 / Math.max(letters.length - 1, 1)
  const start = Date.now()
  const tick = () => {
    const elapsed = Date.now() - start
    letters.forEach((letter, i) => {
      if (elapsed > 540 || elapsed >= 140 + i * step) letter.removeAttribute('data-sp-fx-g')
      else letter.setAttribute('data-sp-fx-g', GLYPHS[Math.floor(Math.random() * GLYPHS.length)])
    })
    if (elapsed > 540) clearInterval(timer)
  }
  const timer = setInterval(tick, 55)
  scrambles.set(line, timer)
  tick()
}

/** Removes everything this module added under `root` (or on `root` itself); `chants` false keeps a line's chant marks. */
export function undecorateEffects(root: ParentNode, chants = true): void {
  for (const copy of Array.from(root.querySelectorAll('.sp-fx'))) copy.remove()
  for (const element of Array.from(root.querySelectorAll('[data-sp-fx-src], [data-sp-fx-i]'))) {
    element.removeAttribute('data-sp-fx-src')
    element.removeAttribute('data-sp-fx-i')
  }
  const names = chants ? [...LINE_ATTRS, ...CHANT_ATTRS] : LINE_ATTRS
  const marked = Array.from(root.querySelectorAll(names.map(name => `[${name}]`).join()))
  if (root instanceof Element) marked.push(root)
  for (const element of marked) for (const name of names) element.removeAttribute(name)
}

type CssMotion = Exclude<ChatEffectMotion, 'decode' | 'whisper'>

/**
 * [timing after the name, keyframes, whether emotes move too, when each
 * letter's shine follows its motion: start (s) and step per letter (ms)],
 * from the looks and next-ideas boards; the shine is the neon board's ★A3.
 */
const MOTION_CSS: Record<CssMotion, readonly [string, string, boolean, readonly [number, number]]> = {
  wave: ['.8s ease-in-out calc(var(--sp-i)*45ms*var(--sp-k,1)) 2 both', '0%,100%{translate:0 0}25%{translate:0 -3px}75%{translate:0 2px}', true, [1.45, 45]],
  bounce: ['.6s cubic-bezier(.3,.6,.4,1) calc(var(--sp-i)*40ms*var(--sp-k,1)) 1 both', '0%{translate:0 0}40%{translate:0 -6px}70%{translate:0 0}85%{translate:0 -1.5px}100%{translate:0 0}', true, [0.45, 40]],
  shake: ['.26s linear calc(var(--sp-i)*6ms*var(--sp-k,1)) 4 both', '0%,100%{translate:0 0}25%{translate:-1px .5px}50%{translate:1px -.5px}75%{translate:-.5px -.5px}', false, [0.9, 20]],
  slide: ['.5s cubic-bezier(.16,1,.3,1) calc(var(--sp-i)*22ms*var(--sp-k,1)) both', 'from{opacity:0;translate:-8px 0}to{opacity:1;translate:0 0}', true, [0.35, 22]],
  // Every letter at the same instant: a strong beat, then a softer one.
  pulse: ['.8s cubic-bezier(.3,.7,.4,1) 2 both', '0%,30%,62%,100%{scale:1}15%{scale:1.14}45%{scale:1.07}', true, [1.4, 25]],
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
  // neon: a tube round the whole message (its text and emotes) and tube-white letters strike on, a light runs along it once, then it rests lit. Light chat: a darker tube and run, no glow.
  const neon = '[data-sp-fx-t]'
  css += `${neon}{--sp-nt:0 0 2px #fff,0 0 7px #ff4fd8,0 0 16px #ff4fd899;--sp-nl:inset 0 0 0 1.5px #ff7ae2,0 0 9px #ff4fd873,inset 0 0 9px #ff4fd838;--sp-nr:inset 0 0 0 1.5px #ff7ae2b3,0 0 6px #ff4fd84d,inset 0 0 6px #ff4fd826;padding:1px 6px;margin:0 -2px;border-radius:7px;-webkit-box-decoration-break:clone;box-decoration-break:clone;text-shadow:var(--sp-nt);background:linear-gradient(100deg,#0000 30%,var(--sp-ns,#ffffff52) 50%,#0000 70%) 160% 0/240% 100% no-repeat,#ff4fd80f;box-shadow:var(--sp-nr)}`
    + `html.tw-root--theme-light ${neon}{--sp-nt:none;--sp-ns:#db27773d;--sp-nl:inset 0 0 0 1.5px #db2777;--sp-nr:inset 0 0 0 1.5px #db2777b3}`
  // Each letter lights up once as its motion ends, so a shine follows the motion along the line; softer on light chat.
  css += 'html.tw-root--theme-light [data-sp-fx]{--sp-sb:1.3}'
  for (const phase of ['a', 'b']) {
    css += `[data-sp-fx-p="${phase}"] ${neon}{animation:sp-fx-ns-${phase} .9s linear both,sp-fx-nr-${phase} 1.1s cubic-bezier(.4,0,.2,1) .9s both,sp-fx-nd-${phase} .8s ease 2.1s forwards}`
      + `@keyframes sp-fx-ns-${phase}{0%,14%{opacity:.3;box-shadow:none;text-shadow:none}8%,26%,40%,to{opacity:1;box-shadow:var(--sp-nl);text-shadow:var(--sp-nt)}31%{opacity:.6}}@keyframes sp-fx-nr-${phase}{to{background-position:-60% 0,0 0}}@keyframes sp-fx-nd-${phase}{from{box-shadow:var(--sp-nl)}to{box-shadow:var(--sp-nr)}}`
      + `@keyframes sp-fx-sh-${phase}{45%{filter:brightness(var(--sp-sb,1.75)) drop-shadow(0 0 3px currentColor)}}`
  }
  for (const [motion, [timing, frames, emotes, [at, step]]] of Object.entries(MOTION_CSS)) {
    for (const phase of ['a', 'b']) {
      const on = `[data-sp-fx-p="${phase}"][data-sp-fx-m="${motion}"] `
      const move = `sp-fx-${motion}-${phase} ${timing}`
      css += `${on}${letter}{animation:${move},sp-fx-sh-${phase} .55s ease calc(${at}s + var(--sp-i)*${step}ms*var(--sp-k,1)) both}${emotes ? `${on}${emote}{animation:${move}}` : ''}@keyframes sp-fx-${motion}-${phase}{${frames}}`
    }
  }
  for (let i = 0; i <= MAX_MOVING; i++) css += `[data-sp-fx-i="${i}"]{--sp-i:${i}}`
  css += '[data-sp-fx-k="2"]{--sp-k:.6}[data-sp-fx-k="3"]{--sp-k:.38}[data-sp-fx-k="4"]{--sp-k:.25}'
  css += `[data-sp-fx-m="pulse"] :is(${letter},${emote}){transform-origin:50% 65%}`
  // decode: the letter's own glyph is see-through while a symbol is drawn over its place.
  css += `${letter}[data-sp-fx-g]{-webkit-text-fill-color:transparent;position:relative}${letter}[data-sp-fx-g]::after{content:attr(data-sp-fx-g);position:absolute;left:50%;top:0;translate:-50% 0;-webkit-text-fill-color:currentColor}`
  // whisper: italic, then after 2.6 s a quieter grey that still passes 4.5:1; pointing at the line brings it back.
  const whisper = '[data-sp-fx-m="whisper"]'
  css += `${whisper}{--sp-w:#d6d6dd;--sp-wq:#8b8b96}html.tw-root--theme-light ${whisper}{--sp-w:#2f2f35;--sp-wq:#666670}`
    + `${whisper} .sp-fx{font-style:italic;color:var(--sp-w)}[data-sp-fx-p="s"]${whisper} .sp-fx{color:var(--sp-wq)}${whisper}:hover .sp-fx{animation:none!important;color:var(--sp-w)}`
  for (const phase of ['a', 'b']) css += `[data-sp-fx-p="${phase}"]${whisper} .sp-fx{animation:sp-fx-whisper-${phase} .7s ease 2.6s both}@keyframes sp-fx-whisper-${phase}{to{color:var(--sp-wq)}}`
  css += `@media (prefers-reduced-motion:reduce){${letter},${emote},${neon}{animation:none!important}}`
  return css
}

/**
 * The chat's own extras, beside chatEffectsCss(): Chants and the preview above
 * the chat box. Kept apart so the settings lesson, which draws one sample
 * line, doesn't carry them.
 */
export function chatRoomCss(): string {
  // Chants: a 2 px violet rail down the run, drawn as a background so nothing moves; ×N on the newest line.
  return '[data-sp-fx-r]{--sp-r:#a78bfa;background-image:linear-gradient(var(--sp-r),var(--sp-r))!important;background-repeat:no-repeat!important;background-size:2px 100%!important;background-position:9px 0!important}'
    + '[data-sp-fx-r="f"]{background-size:2px calc(100% - 7px)!important;background-position:9px 7px!important}[data-sp-fx-r="l"]{background-size:2px calc(100% - 7px)!important}'
    + '[data-sp-fx-o]{--sp-r:#a78bfa4d}html.tw-root--theme-light [data-sp-fx-r]{--sp-r:#7c3aed}html.tw-root--theme-light [data-sp-fx-o]{--sp-r:#7c3aed4d}'
    + '[data-sp-fx-n]::after{content:"×" attr(data-sp-fx-n);display:inline-grid;place-items:center;box-sizing:border-box;height:18px;min-width:26px;padding:0 6px;margin-left:8px;border-radius:5px;background:#a78bfa29;color:#c4b5fd;font-size:11.5px;font-weight:700;font-style:normal;font-variant-numeric:tabular-nums;line-height:1;vertical-align:1px;animation:sp-fx-pop .16s ease-out}@keyframes sp-fx-pop{from{transform:scale(1.2)}}'
    + 'html.tw-root--theme-light [data-sp-fx-n]::after{background:#7c3aed1f;color:#6d28d9}[data-sp-fx-o] [data-sp-fx-n]::after{background:#ffffff0f;color:#adadb8}html.tw-root--theme-light [data-sp-fx-o] [data-sp-fx-n]::after{background:#0000000d;color:#53535f}'
    // Preview while you type (chatEffectsPreview.ts): a card floating just above the chat box, over the newest lines, so nothing moves.
    + '.sp-fx-pv-at{position:relative;height:0;z-index:1}'
    + '.sp-fx-pv{position:absolute;left:0;right:0;bottom:6px;padding:7px 0 5px;border-radius:8px;background:#1f1f23;box-shadow:inset 0 0 0 1px #34343b,0 6px 18px #00000073;pointer-events:none;animation:sp-fx-pv .18s ease-out}@keyframes sp-fx-pv{from{opacity:0;transform:translateY(4px)}}.sp-fx-pv-out{animation:sp-fx-pv-o .14s ease-in forwards}@keyframes sp-fx-pv-o{to{opacity:0;transform:translateY(2px)}}'
    + '.sp-fx-pv::before{content:"";position:absolute;left:0;right:0;bottom:100%;height:22px;background:linear-gradient(#18181b00,#18181b)}'
    + '.sp-fx-pv-k{margin:0;padding:0 10px;color:#c4b5fd;font-size:11.5px;line-height:16px;font-weight:600}'
    + '.sp-fx-pv-ln{padding:2px 10px;font-size:14px;line-height:22px;color:var(--color-text-base);overflow-wrap:anywhere}.sp-fx-pv-ph{color:#8b8b96;font-style:italic}'
    + 'html.tw-root--theme-light .sp-fx-pv{background:#f7f7f8;box-shadow:inset 0 0 0 1px #dcdce1,0 6px 18px #0000001f}html.tw-root--theme-light .sp-fx-pv::before{background:linear-gradient(#fff0,#fff)}html.tw-root--theme-light .sp-fx-pv-k{color:#6d28d9}html.tw-root--theme-light .sp-fx-pv-ph{color:#666670}'
    // The FX button (chatEffectsPicker.ts): one of Twitch's 32 px round icon buttons, just left of its emote button; the text keeps clear of it.
    // It and its picker take their colours from these, so the light theme is one rule. None may share a name with a
    // motion's (--sp-i, --sp-k): the picker's line sits inside it, and a colour there made the motions' timing invalid.
    + '.sp-fx-bt-at,.sp-fx-pk{--sp-n:#c4b5fd;--sp-m:#8b8b96;--sp-l:#a1a1b2;--sp-b:#3f3f50;--sp-f:#ffffff0a;--sp-x:#fafafc;--sp-q:#ddd6fe;--sp-g:#18181b;--sp-e:#2c2c33}'
    + 'html.tw-root--theme-light .sp-fx-bt-at,html.tw-root--theme-light .sp-fx-pk{--sp-n:#6d28d9;--sp-m:#666670;--sp-l:#53535f;--sp-b:#dcdce1;--sp-f:#0000000a;--sp-x:#18181b;--sp-q:#6d28d9;--sp-g:#fff;--sp-e:#e4e4e7}'
    + '.sp-fx-bt-at{display:inline-block;vertical-align:top}.sp-fx-bt{display:inline-grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:50%;background:none;color:var(--sp-n);cursor:pointer;transition:background-color .12s}'
    + '.sp-fx-bt:hover,.sp-fx-bt[aria-expanded="true"]{background:#8b5cf633}.sp-fx-bt:focus-visible,.sp-fx-ch:focus-visible{outline:2px solid #8b5cf6;outline-offset:1px}'
    + '.chat-input__textarea:has(.sp-fx-bt) .chat-wysiwyg-input-box>div{padding-inline-end:var(--sp-fx-pad,97px)!important}'
    // Its picker: the preview's card, taking clicks, with the colour and motion chips of the settings lesson.
    + '.sp-fx-pk{display:grid;gap:10px;padding:10px;pointer-events:auto}.sp-fx-pk p{display:flex;gap:6px;margin:0;color:var(--sp-m);font-size:11.5px;line-height:1.4}.sp-fx-pk-h b{color:var(--sp-n);font-weight:600}.sp-fx-pk-h span{margin-left:auto}'
    // ★B Preview first: each part's title with what is picked, the colours as dots, the motions as tiles that play.
    + '.sp-fx-pk-r{display:grid;gap:6px;color:var(--sp-l);font-size:11.5px;font-weight:600}.sp-fx-pk-r>span:first-child{display:flex;align-items:baseline;gap:6px}.sp-fx-pk-r em{font-style:normal;color:var(--sp-q);font-weight:700}'
    + '.sp-fx-pk-r>span+span{display:flex;flex-wrap:wrap;gap:8px}.sp-fx-pk-r+.sp-fx-pk-r>span+span{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}'
    + '.sp-fx-ch{display:inline-flex;align-items:center;gap:5px;min-height:24px;padding:0 8px;border:1px solid var(--sp-b);border-radius:999px;background:var(--sp-f);color:var(--sp-l);font:inherit;line-height:1;cursor:pointer;transition:background-color .12s,border-color .12s,color .12s}'
    + '.sp-fx-ch:hover{border-color:#8b5cf680;color:var(--sp-x)}.sp-fx-ch[aria-pressed="true"]{background:#8b5cf62e;border-color:#8b5cf699;color:var(--sp-q)}.sp-fx-ch i{width:14px;height:14px;border-radius:50%}'
    + '.sp-fx-ch[data-k="c"]{justify-content:center;width:26px;height:26px;min-height:0;padding:0;border:0;background:none;box-shadow:inset 0 0 0 1px var(--sp-b)}.sp-fx-ch[data-k="c"]:hover{box-shadow:inset 0 0 0 1px #8b5cf680}.sp-fx-ch[data-k="c"][aria-pressed="true"]{background:#8b5cf62e;box-shadow:inset 0 0 0 2px #a78bfa}'
    + '.sp-fx-ch[data-v="neon"] i{box-shadow:0 0 0 1.5px #ff7ae2,0 0 6px #ff4fd8}html.tw-root--theme-light .sp-fx-ch[data-v="neon"] i{box-shadow:0 0 0 1.5px #db2777}'
    + '.sp-fx-ch[data-k="m"]{display:grid;justify-items:center;gap:1px;min-height:48px;padding:6px 2px 4px;border-radius:8px;font-size:10.5px}.sp-fx-ch .sp-fx-pv-ln{font-weight:700}'
    + '.sp-fx-pk-l{padding:8px 10px;border-radius:8px;background:var(--sp-g);box-shadow:inset 0 0 0 1px var(--sp-e)}.sp-fx-pk .sp-fx-pv-ln{padding:0}.sp-fx-pk-n{color:var(--sp-n);font-weight:700}'
    + '@media (prefers-reduced-motion:reduce){.sp-fx-pv,[data-sp-fx-n]::after{animation:none!important}.sp-fx-bt,.sp-fx-ch{transition:none}}'
}

/** Twitch refuses the same message twice in 30 s, so chat tools add an invisible character to a repeat; chants ignore them. */
const INVISIBLE = /[\u034f\u180e\u200b-\u200d\u2060\u{e0000}-\u{e007f}]/gu

/** What a chant compares: the message as typed, any case and spacing, plus its emotes. Empty for a removed message. */
export function chantKey(line: Element, style: ChatStyle): string {
  const body = line.querySelector(BODY[style])
  if (!body || line.matches(DELETED) || line.querySelector(DELETED)) return ''
  let key = body.textContent ?? ''
  for (const emote of Array.from(body.querySelectorAll(EMOTE))) key += ` #${emote.getAttribute('alt') ?? ''}`
  return key.replace(INVISIBLE, '').toLowerCase().replace(/\s+/g, ' ').trim()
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
  /** false is Colours only. */
  private motions = true
  /** The run of identical live messages that ends at the newest line. */
  private chant: { key: string; lines: Element[]; count: number } | null = null

  constructor(private doc: Document) {}

  get active(): boolean { return this.running }

  /** `motions` false is Colours only; switching between All and Colours only starts over on the chat as it is. */
  start(motions = true): void {
    if (this.running && motions === this.motions) return
    if (this.running) this.stop()
    this.motions = motions
    this.running = true
    if (!this.styleElement) {
      const element = this.doc.createElement('style')
      element.id = CHAT_EFFECTS_STYLE_ID
      element.textContent = chatEffectsCss() + chatRoomCss()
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
    this.chant = null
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
    const motions = this.motions
    this.stop()
    this.start(motions)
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

  /** Pointing at a line that moves (or a neon one) plays it again: its phase swaps, which restarts the animation. */
  private onOver = (event: Event): void => {
    const target = event.target
    const line = target instanceof Element ? target.closest('[data-sp-fx-p]') : null
    if (line === this.hovered) return
    this.hovered = line
    if (!line) return
    line.setAttribute('data-sp-fx-p', line.getAttribute('data-sp-fx-p') === 'a' ? 'b' : 'a')
    if (line.getAttribute('data-sp-fx-m') === 'decode') scramble(line)
  }

  /** Leaving the chat (for the box or the video) lets the same line play again on the way back. */
  private onLeave = (): void => { this.hovered = null }

  private onMutations(records: MutationRecord[]): void {
    const added: Element[] = []
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) if (node.nodeType === 1) added.push(node as Element)
    }
    this.queue(added, added.length > LIVE_BURST ? 's' : 'a', added.length <= HISTORY_BURST)
  }

  /** `live` lines count toward a chant; lines already on screen and history never do. */
  private queue(nodes: Element[], play: ChatEffectPlay, live = false): void {
    if (!live) this.endChant()
    const now = nodes.slice(0, MAX_LINES_PER_CALLBACK)
    for (const node of now) this.process(node, play, live)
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

  private process(node: Element, play: ChatEffectPlay, live = false): void {
    const style = this.style
    if (!style) return
    const selector = CHAT_LINE[style]
    const line = node.matches(selector) ? node : node.querySelector(selector)
    if (!line || this.processed.has(line)) return
    this.processed.add(line)
    // Read before the effect adds its copy; Colours only and reduced motion have no chants.
    const key = live && this.motions && !reducedMotion(this.doc) ? chantKey(line, style) : ''
    if (decorateLine(line, style, play, this.motions)) this.watch(line, style)
    if (live) this.addToChant(line, style, key)
  }

  /**
   * Chants: three or more identical live messages in a row get a violet rail
   * and a count on the newest line. A different message ends the run, which
   * stays marked, dimmed. Only attributes are added; nothing is read from
   * layout and nothing is sent.
   */
  private addToChant(line: Element, style: ChatStyle, key: string): void {
    const run = this.chant
    if (!key || !run || key !== run.key) {
      this.endChant()
      this.chant = key ? { key, lines: [line], count: 1 } : null
      return
    }
    const previous = run.lines[run.lines.length - 1]
    // Twitch drops lines that scroll far away; a long chant forgets them too.
    if (run.lines.length >= MAX_LINES_PER_CALLBACK) run.lines = run.lines.filter(each => each.isConnected)
    run.lines.push(line)
    const count = ++run.count
    if (count < CHANT_MIN) return
    if (count === CHANT_MIN) run.lines.forEach((each, i) => each.setAttribute('data-sp-fx-r', i ? 'm' : 'f'))
    else previous.setAttribute('data-sp-fx-r', 'm')
    line.setAttribute('data-sp-fx-r', 'l')
    previous.querySelector('[data-sp-fx-n]')?.removeAttribute('data-sp-fx-n')
    line.querySelector(BODY[style])?.setAttribute('data-sp-fx-n', String(count))
  }

  private endChant(): void {
    const run = this.chant
    this.chant = null
    if (run && run.count >= CHANT_MIN) for (const line of run.lines) if (line.isConnected) line.setAttribute('data-sp-fx-o', '')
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
      undecorateEffects(line, false)
      const redos = (this.redos.get(line) ?? 0) + 1
      this.redos.set(line, redos)
      if (!this.running || !line.isConnected || redos > MAX_REDOS) return
      if (decorateLine(line, style, play, this.motions)) this.watch(line, style)
    })
    observer.observe(body, { childList: true, subtree: true, characterData: true })
    // Only class: this module never sets one on Twitch's nodes, so its own changes never come back here.
    observer.observe(line, { attributes: true, attributeFilter: ['class'], subtree: true })
    this.watchers.set(line, observer)
  }
}
