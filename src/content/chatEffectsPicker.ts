import { CHAT_EFFECT_COLOURS, CHAT_EFFECT_MOTIONS, readChatEffectPrefix } from '../shared/chatEffects.ts'
import { decorateLine, reducedMotion, scramble, type ChatEffectPlay } from './chatEffectsDom.ts'
import { BOX, EDITOR, PREVIEW_EXIT_MS, typed, type ChatEffectsPreview } from './chatEffectsPreview.ts'

/**
 * D ★P2, the FX button (chat page board, Aron 9 Dec): one StreamPulse button in
 * Twitch's chat box, just left of its emote button, opens a picker with the
 * effect colours and motions. The picker's line shows what StreamPulse viewers
 * would see, before anything is sent.
 *
 * ★B Preview first (FX picker board, Aron 11 Dec): the line comes first, then
 * the colours as dots and the motions as tiles, each tile playing its own
 * motion in the picked colour, so every choice shows what it does.
 *
 * Picking a chip writes the effect words at the start of the box, swaps them,
 * or takes them out (the same chip again). It writes through the editor's own
 * editing (a beforeinput the editor handles, or the browser's insertText), so
 * Twitch's editor keeps up and Ctrl+Z undoes it. It never sends: Enter in the
 * box sends, as always. It keeps nothing. No emote button found, no FX button.
 */

const HINT = 'Puts the words at the start of your message. Nothing is sent until you press Enter.'
/** Twitch adds its chat box after the page; the button looks for it this often. */
export const PICKER_ATTACH_MS = 1_000
/** While the picker is open, its line moves again this often, so the motion is there to see. */
export const PICKER_REPLAY_MS = 2_400
/** The motion tiles play one after another, this far apart. */
export const PICKER_RIPPLE_MS = 160
const ZW = /[​-‍﻿]/

type Pick = { c: string | null; m: string | null }

/** The words for a colour and a motion: `gold:wave: `, or nothing. */
function wordsOf(p: Pick): string {
  return [p.c, p.m].filter(Boolean).map(w => `${w}:`).join('') + (p.c || p.m ? ' ' : '')
}

/** A line as chat draws it, by chat's own effect code. One plain string: the store checks forbid HTML built from values. */
function drawLine(doc: Document, tag: 'div' | 'span', text: string, play: ChatEffectPlay, motions: boolean): HTMLElement {
  const line = doc.createElement(tag)
  line.className = 'sp-fx-pv-ln'
  line.innerHTML = '<span data-a-target="chat-line-message-body"><span class="text-fragment"></span></span>'
  line.querySelector('.text-fragment')!.textContent = text
  decorateLine(line, 'native', play, motions)
  return line
}

/** A line's motion again (whisper's settle is left to finish); its phase swaps, as pointing at a chat line does. */
function again(line: Element | null | undefined): void {
  const motion = line?.getAttribute('data-sp-fx-m')
  if (!line || motion === 'whisper') return
  line.setAttribute('data-sp-fx-p', line.getAttribute('data-sp-fx-p') === 'a' ? 'b' : 'a')
  if (motion === 'decode') scramble(line)
}

/** A chip pressed: the same one again takes it out; whisper's grey replaces a colour, as in chat. */
export function nextPick(p: Pick, key: 'c' | 'm', value: string): Pick {
  const next = { ...p, [key]: p[key] === value ? null : value }
  if (key === 'c' && next.c && next.m === 'whisper') next.m = null
  if (key === 'm' && next.m === 'whisper') next.c = null
  return next
}

/** Where, in the box's own text, the `n`th character of what typed() reads is (zero-width and leading spaces skipped). */
function rawIndex(raw: string, n: number): number {
  let seen = 0
  for (let i = 0; i < raw.length; i++) {
    if (ZW.test(raw[i]) || (seen === 0 && !raw[i].trim())) continue
    if (seen++ === n) return i
  }
  return raw.length
}

/** The box text from `from` to `to` of what typed() reads, as a range over its text nodes. */
function rangeIn(editor: HTMLElement, from: number, to: number): Range {
  const doc = editor.ownerDocument
  const walk = doc.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let node = walk.nextNode(); node; node = walk.nextNode()) nodes.push(node as Text)
  const raw = nodes.map(n => n.data).join('')
  const range = doc.createRange()
  range.selectNodeContents(editor)
  range.collapse(true)
  const set = (at: number, end: boolean) => {
    let i = rawIndex(raw, at)
    for (const node of nodes) {
      if (i < node.length || node === nodes[nodes.length - 1]) {
        if (end) range.setEnd(node, Math.min(i, node.length))
        else range.setStart(node, Math.min(i, node.length))
        return
      }
      i -= node.length
    }
  }
  set(from, false)
  set(to, true)
  return range
}

/** The caret after the last character in the box. */
function caretEnd(editor: HTMLElement): void {
  if (editor instanceof HTMLTextAreaElement) return editor.setSelectionRange(editor.value.length, editor.value.length)
  const selection = editor.ownerDocument.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(rangeIn(editor, Infinity, Infinity))
}

export class ChatEffectsPicker {
  private wrap: HTMLElement | null = null
  private btn: HTMLButtonElement | null = null
  private holder: HTMLElement | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private replay: ReturnType<typeof setInterval> | null = null
  /** The line's text as last drawn: Twitch redrawing its box with the same text leaves the line playing. */
  private shown = ''
  /** The colour (and Colours only) the motion tiles were last drawn in. */
  private tint = ''
  private motions = true

  private readonly onDown = (event: PointerEvent) => {
    const path = event.composedPath()
    // Picking keeps the caret in the box.
    if ((this.wrap && path.includes(this.wrap)) || (this.holder && path.includes(this.holder))) {
      if ((event.target as Element).closest?.('button')) event.preventDefault()
      return
    }
    if (this.holder) this.close()
  }

  private readonly onKey = (event: KeyboardEvent) => {
    if (!this.holder) return
    const inBox = (event.target as Element).closest?.(EDITOR)
    // Esc closes the picker only (not a reply Twitch has open too) and goes back to the box; Enter in the box sends (Twitch's), and the picker steps aside.
    if (event.key === 'Escape' && (inBox || this.holder.contains(event.target as Node) || this.wrap?.contains(event.target as Node))) {
      event.stopPropagation()
      this.close(true)
    }
    else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && inBox) this.close()
  }

  constructor(private readonly doc: Document, private readonly preview: ChatEffectsPreview) {}

  start(motions = true): void {
    this.motions = motions
    if (this.timer !== null) return void this.sync('s')
    this.attach()
    this.timer = setInterval(() => this.attach(), PICKER_ATTACH_MS)
    this.doc.addEventListener('pointerdown', this.onDown, true)
    this.doc.addEventListener('keydown', this.onKey, true)
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    this.doc.removeEventListener('pointerdown', this.onDown, true)
    this.doc.removeEventListener('keydown', this.onKey, true)
    this.close(false, true)
    this.wrap?.closest<HTMLElement>(BOX)?.style.removeProperty('--sp-fx-pad')
    this.wrap?.remove()
    this.wrap = this.btn = null
  }

  /** The FX button, just before Twitch's emote button; again whenever Twitch draws its chat box anew. */
  private attach(): void {
    const emote = this.doc.querySelector(`${BOX} [data-a-target="emote-picker-button"]`)
    const slot = emote?.parentElement
    if (!slot) return
    if (!this.wrap) {
      this.wrap = this.doc.createElement('div')
      this.wrap.className = 'sp-fx-bt-at'
      // One plain string: the store checks forbid HTML built from values.
      this.wrap.innerHTML = '<button type="button" class="sp-fx-bt" title="Chat effects (StreamPulse)" aria-label="Chat effects (StreamPulse)" aria-haspopup="dialog" aria-expanded="false"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13 7.6 4h.8L12 13"/><path d="M5.4 9.8h5.2"/><path d="M3 16.5c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0"/></svg></button>'
      this.btn = this.wrap.firstElementChild as HTMLButtonElement
      this.btn.addEventListener('click', event => this.holder ? this.close(true) : this.open(event.detail === 0))
    }
    const area = slot.closest<HTMLElement>(BOX)
    if (this.wrap.nextElementSibling === slot && area?.style.getPropertyValue('--sp-fx-pad')) return
    if (this.wrap.nextElementSibling !== slot) {
      this.close()
      slot.before(this.wrap)
    }
    // Twitch keeps the text clear of its own buttons; this keeps it clear of this one too (measured once, when shown).
    const pad = area ? Math.ceil(area.getBoundingClientRect().right - this.wrap.getBoundingClientRect().left) : 0
    if (pad > 0) area!.style.setProperty('--sp-fx-pad', `${pad}px`)
  }

  private editor(): HTMLElement | null {
    return this.wrap?.closest(BOX)?.querySelector<HTMLElement>(EDITOR) ?? null
  }

  private open(byKey: boolean): void {
    const box = this.wrap?.closest(BOX)
    if (!box || !this.btn) return
    this.preview.hold(true, () => this.sync('s'))
    this.holder = this.doc.createElement('div')
    this.holder.className = 'sp-fx-pv-at'
    // The frame is one plain string (the store checks forbid HTML built from values); the chips and the hint go in as elements and text.
    // The line first, then Colour and Motion, each title with what is picked.
    this.holder.innerHTML = '<div class="sp-fx-pv sp-fx-pk" role="dialog" aria-label="Chat effects"><p class="sp-fx-pk-h"><b>Chat effects</b><span>StreamPulse · Esc closes</span></p>'
      + '<div class="sp-fx-pk-l"></div>'
      + '<div class="sp-fx-pk-r" role="group" aria-label="Colour"><span aria-hidden="true">Colour<em></em></span><span></span></div>'
      + '<div class="sp-fx-pk-r" role="group" aria-label="Motion"><span aria-hidden="true">Motion<em></em></span><span></span></div>'
      + '<p class="sp-fx-pk-t"></p></div>'
    const card = this.holder.firstElementChild as HTMLElement
    card.lastElementChild!.textContent = HINT
    // The dots in this theme's colours (set as styles, not in the HTML, so a page's CSP has no say).
    const light = this.doc.documentElement.classList.contains('tw-root--theme-light') ? 1 : 0
    const rows = card.querySelectorAll('.sp-fx-pk-r span + span')
    const fill = (row: Element, key: 'c' | 'm', values: readonly string[]) => {
      for (const v of values) {
        const chip = this.doc.createElement('button')
        chip.type = 'button'
        chip.className = 'sp-fx-ch'
        chip.dataset.k = key
        chip.dataset.v = v
        chip.setAttribute('aria-pressed', 'false')
        chip.setAttribute('aria-label', v)
        // A colour is its dot (named on pointing at it); a motion is a tile with its sample line (drawn in sync()) over its name.
        if (key === 'c') {
          chip.title = v
          const dot = this.doc.createElement('i')
          dot.style.background = CHAT_EFFECT_COLOURS[v as keyof typeof CHAT_EFFECT_COLOURS][light]
          chip.append(dot)
        } else {
          const name = this.doc.createElement('span')
          name.textContent = v
          chip.append(this.doc.createElement('span'), name)
        }
        row.append(chip)
      }
    }
    fill(rows[0], 'c', Object.keys(CHAT_EFFECT_COLOURS))
    fill(rows[1], 'm', CHAT_EFFECT_MOTIONS)
    card.addEventListener('click', event => {
      const chip = (event.target as Element).closest<HTMLElement>('.sp-fx-ch')
      if (chip) this.pick(chip.dataset.k as 'c' | 'm', chip.dataset.v!)
    })
    box.before(this.holder)
    this.btn.setAttribute('aria-expanded', 'true')
    this.shown = this.tint = ''
    this.sync('a')
    // The line and the tiles move again, so the motions are there to see; nothing replays while the tab is hidden.
    if (!reducedMotion(this.doc)) this.replay = setInterval(() => this.doc.hidden || (again(card.querySelector('.sp-fx-pk-l [data-sp-fx-m]')), this.ripple()), PICKER_REPLAY_MS)
    if (byKey) card.querySelector<HTMLElement>('.sp-fx-ch[aria-pressed="true"], .sp-fx-ch')?.focus()
  }

  /** Esc goes back to the box, caret at the end. */
  close(back = false, now = false): void {
    const holder = this.holder
    if (!holder) return
    this.holder = null
    if (this.replay !== null) clearInterval(this.replay)
    this.replay = null
    this.btn?.setAttribute('aria-expanded', 'false')
    this.preview.hold(false)
    const card = holder.firstElementChild
    if (now || !card || reducedMotion(this.doc)) holder.remove()
    else {
      card.classList.add('sp-fx-pv-out')
      setTimeout(() => holder.remove(), PREVIEW_EXIT_MS)
    }
    const editor = back ? this.editor() : null
    if (!editor) return
    editor.focus()
    caretEnd(editor)
  }

  private current(): Pick & { text: string; length: number } {
    const editor = this.editor()
    const text = editor ? typed(editor) : ''
    const prefix = readChatEffectPrefix(text)
    return { text, c: prefix?.colour ?? null, m: prefix?.motion ?? null, length: prefix?.length ?? 0 }
  }

  /** The chips and the line, from what the box says now. */
  private sync(play: 'a' | 's'): void {
    const card = this.holder?.firstElementChild
    if (!card) return
    const now = this.current()
    for (const chip of Array.from(card.querySelectorAll<HTMLElement>('.sp-fx-ch'))) {
      chip.setAttribute('aria-pressed', String(now[chip.dataset.k as 'c' | 'm'] === chip.dataset.v))
    }
    const titles = card.querySelectorAll('.sp-fx-pk-r em')
    titles[0].textContent = now.c ?? 'none'
    titles[1].textContent = now.m ?? 'none'
    // Each motion tile plays its motion in the picked colour (whisper's grey takes none, as in chat); drawn again only when that changes.
    const tint = `${now.c}${this.motions}`
    if (tint !== this.tint) {
      this.tint = tint
      for (const tile of Array.from(card.querySelectorAll<HTMLElement>('[data-k="m"]'))) {
        const m = tile.dataset.v!
        tile.firstElementChild!.replaceWith(drawLine(this.doc, 'span', `${wordsOf({ c: m === 'whisper' ? null : now.c, m })}GG`, 'a', this.motions))
      }
      this.ripple()
    }
    // Only the words typed so far: the effect plays on a sample, as on the board.
    const sample = wordsOf(now) + (now.text.slice(now.length).trim() || 'GG')
    if (play === 's' && sample === this.shown) return
    this.shown = sample
    const line = drawLine(this.doc, 'div', sample, play, this.motions)
    const you = this.doc.createElement('span')
    you.className = 'sp-fx-pk-n'
    you.textContent = 'you'
    line.prepend(you, ': ')
    card.querySelector('.sp-fx-pk-l')!.replaceChildren(line)
  }

  /** The motion tiles play again one after another, as on the board. */
  private ripple(): void {
    if (reducedMotion(this.doc)) return
    this.holder?.querySelectorAll('[data-k="m"] [data-sp-fx-m]').forEach((line, n) => setTimeout(() => again(line), n * PICKER_RIPPLE_MS))
  }

  /** Writes the new words over the old ones at the start of the box. */
  private pick(key: 'c' | 'm', value: string): void {
    const editor = this.editor()
    if (!editor) return
    const now = this.current()
    const words = wordsOf(nextPick(now, key, value))
    // A chip reached by keyboard keeps the focus; a click left it in the box.
    const back = this.holder?.contains(this.doc.activeElement) ? this.doc.activeElement as HTMLElement : null
    editor.focus()
    if (editor instanceof HTMLTextAreaElement) {
      const raw = editor.value
      editor.setSelectionRange(rawIndex(raw, 0), rawIndex(raw, now.length))
      this.doc.execCommand(words ? 'insertText' : 'delete', false, words)
    } else {
      const range = rangeIn(editor, 0, now.length)
      const selection = this.doc.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      // Slate (Twitch's editor) makes the change itself from a beforeinput naming the range, so its own text keeps up
      // (the browser's execCommand fires none). Anything that doesn't take it, the browser edits.
      const event = new InputEvent('beforeinput', {
        inputType: words ? 'insertText' : 'deleteByCut',
        data: words || null,
        bubbles: true,
        cancelable: true,
        targetRanges: [new StaticRange(range)],
      })
      if (editor.dispatchEvent(event)) this.doc.execCommand(words ? 'insertText' : 'delete', false, words)
    }
    back?.focus()
    setTimeout(() => {
      const took = wordsOf(this.current()) === words
      // The box didn't take it: say what to type instead (and the usual words again once one does).
      const hint = this.holder?.querySelector('.sp-fx-pk-t')
      if (hint) hint.textContent = took || !words ? HINT : `Type ${words.trim()} at the start of your message.`
      if (took && this.doc.activeElement === editor) caretEnd(editor)
      this.sync('a')
    }, 0)
  }
}
