import { effectName, nextPick, surprisePick, wordsOf, type Key, type Pick } from '../ui/chatEffectChoices.ts'
import { t } from '../ui/uiText.ts'
import { CHAT_EFFECT_FRAMES, CHAT_EFFECT_COLOURS, CHAT_EFFECT_MOTIONS, readChatEffectPrefix } from '../shared/chatEffects.ts'
import { decorateLine, reducedMotion, scramble, type ChatEffectPlay } from './chatEffectsDom.ts'
import { BOX, EDITOR, PREVIEW_EXIT_MS, typed, type ChatEffectsPreview } from './chatEffectsPreview.ts'

/**
 * D ★P2, the FX button (chat page board, Aron 9 Dec): one StreamPulse button in
 * Twitch's chat box, just left of its emote button, opens a picker with the
 * effect colours, motions and frames. The picker's line shows what StreamPulse viewers
 * would see, before anything is sent.
 *
 * ★B Preview first (FX picker board, Aron 11 Dec): the line comes first, then
 * three slots, Colour, Motion and Frame, each named with what is picked. The
 * colours are dots; the motions are tiles that play in turn, in the picked
 * colour, and the frames are tiles that play when pointed at (twenty at once
 * would never rest), so every choice shows what it does.
 *
 * Picking a chip writes the effect words at the start of the box, swaps them,
 * or takes them out (the same chip again). It writes through the editor's own
 * editing (a beforeinput the editor handles, or the browser's insertText), so
 * Twitch's editor keeps up and Ctrl+Z undoes it. It never sends: Enter in the
 * box sends, as always. It keeps nothing. No emote button found, no FX button.
 */

const HINT = 'Adds a prefix. Press Enter in chat to send.'
/** Twitch adds its chat box after the page; the button looks for it this often. */
export const PICKER_ATTACH_MS = 1_000
/** While the picker is open, its line moves again this often, so the motion is there to see. */
export const PICKER_REPLAY_MS = 2_400
/** The motion tiles play one after another, this far apart. */
export const PICKER_RIPPLE_MS = 160
const ZW = /[​-‍﻿]/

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
  if (!line || motion === 'whisper' || !line.hasAttribute('data-sp-fx-p')) return
  line.setAttribute('data-sp-fx-p', line.getAttribute('data-sp-fx-p') === 'a' ? 'b' : 'a')
  if (motion === 'decode') scramble(line)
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
  private size?: ResizeObserver
  private timer: ReturnType<typeof setInterval> | null = null
  private replay: ReturnType<typeof setInterval> | null = null
  /** The line's text as last drawn: Twitch redrawing its box with the same text leaves the line playing. */
  private shown = ''
  /** The colour (and No motion) the tiles were last drawn in. */
  private tint = ''
  private motions = true
  /** Which slot's choices show: colour, motion or frame. */
  private at = 2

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
    const changed = motions !== this.motions
    this.motions = motions
    if (this.timer !== null) {
      if (changed && this.holder) {
        this.shown = ''
        this.sync('s')
        this.loop(this.holder)
      }
      return
    }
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
      this.wrap.innerHTML = '<button type="button" class="sp-fx-bt" aria-haspopup="dialog" aria-expanded="false"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13 7.6 4h.8L12 13"/><path d="M5.4 9.8h5.2"/><path d="M3 16.5c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0"/></svg></button>'
      this.btn = this.wrap.firstElementChild as HTMLButtonElement
      this.btn.addEventListener('click', event => this.holder ? this.close(true) : this.open(event.detail === 0))
    }
    const name = t('Chat effects (StreamPulse)')
    if (this.btn!.title !== name) {
      this.btn!.ariaLabel = this.btn!.title = name
      if (this.holder) this.close(true, true)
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
    // The line first, then the three slots, each with what is picked, and the choices of one slot at a time.
    this.holder.innerHTML = '<div class="sp-fx-pv sp-fx-pk" role="dialog"><p class="sp-fx-pk-h"><b></b><button type="button" data-f="close">×</button></p>'
      + '<div class="sp-fx-pk-l"></div><div class="sp-fx-sl" role="tablist"></div>'
      + '<div class="sp-fx-ft"><button type="button" data-f="mix"></button><button type="button" data-f="clear"></button></div>'
      + '<p class="sp-fx-pk-t"></p></div>'
    const card = this.holder.firstElementChild as HTMLElement
    const tabs = card.querySelector('.sp-fx-sl')!
    const foot = card.querySelector('.sp-fx-ft')!
    const heading = t('Chat effects')
    card.setAttribute('aria-label', heading)
    card.querySelector('b')!.textContent = heading
    card.querySelector('button')!.setAttribute('aria-label', t('Close'))
    tabs.setAttribute('aria-label', t('Parts of your message'))
    for (const [i, label] of ['Colour', 'Motion', 'Frame'].entries()) {
      const tab = this.doc.createElement('button')
      tab.type = 'button'
      tab.role = 'tab'
      tab.dataset.s = String(i)
      tab.append(this.doc.createElement('span'), this.doc.createElement('em'))
      tab.firstElementChild!.textContent = t(label)
      tabs.append(tab)
      const row = this.doc.createElement('div')
      row.className = 'sp-fx-pk-r'
      row.role = 'tabpanel'
      row.setAttribute('aria-label', t(label))
      row.append(this.doc.createElement('span'))
      foot.before(row)
    }
    foot.firstElementChild!.textContent = t('Surprise me')
    foot.lastElementChild!.textContent = t('Clear')
    card.lastElementChild!.textContent = t(HINT)
    // The dots in this theme's colours (set as styles, not in the HTML, so a page's CSP has no say).
    const light = this.doc.documentElement.classList.contains('tw-root--theme-light') ? 1 : 0
    const rows = card.querySelectorAll('.sp-fx-pk-r > span')
    const fill = (row: Element, key: Key, values: readonly string[]) => {
      for (const v of values) {
        const chip = this.doc.createElement('button')
        chip.type = 'button'
        chip.className = 'sp-fx-ch'
        chip.dataset.k = key
        chip.dataset.v = v
        chip.setAttribute('aria-pressed', 'false')
        const label = effectName(v)
        chip.setAttribute('aria-label', label)
        chip.title = `${label} (${v}:)`
        // A colour is its dot (named on pointing at it); a motion or a frame is a tile with its sample line (drawn in sync()) over its name.
        if (key === 'c') {
          const dot = this.doc.createElement('i')
          dot.style.background = CHAT_EFFECT_COLOURS[v as keyof typeof CHAT_EFFECT_COLOURS][light]
          chip.append(dot)
        } else {
          const name = this.doc.createElement('span')
          name.textContent = label
          chip.append(this.doc.createElement('span'), name)
          if (key === 'a') for (const type of ['pointerenter', 'focus']) chip.addEventListener(type, () => again(chip.firstElementChild))
        }
        row.append(chip)
      }
    }
    fill(rows[0], 'c', Object.keys(CHAT_EFFECT_COLOURS))
    fill(rows[1], 'm', CHAT_EFFECT_MOTIONS)
    fill(rows[2], 'a', CHAT_EFFECT_FRAMES)
    this.slot(card, this.at)
    card.addEventListener('click', event => {
      const chip = (event.target as Element).closest<HTMLElement>('.sp-fx-ch')
      if (chip) this.pick(chip.dataset.k as Key, chip.dataset.v!)
      const tab = (event.target as Element).closest<HTMLElement>('[data-s]')
      if (tab) this.slot(card, Number(tab.dataset.s))
      const foot = (event.target as Element).closest<HTMLElement>('[data-f]')?.dataset.f
      if (foot === 'close') this.close(true)
      if (foot === 'clear') this.write({ c: null, m: null, a: null })
      if (foot === 'mix') this.write(surprisePick(this.current()))
    })
    // Left and right move between the three slots, as in any tab list.
    card.querySelector('.sp-fx-sl')!.addEventListener('keydown', event => {
      const step = { ArrowLeft: 2, ArrowRight: 1 }[(event as KeyboardEvent).key]
      if (!step) return
      event.preventDefault()
      this.slot(card, (this.at + step) % 3)
      card.querySelector<HTMLElement>(`[data-s="${this.at}"]`)?.focus()
    })
    card.addEventListener('keydown', event => {
      const target = event.target as HTMLElement
      if (!event.key.startsWith('Arrow') || !target.matches('.sp-fx-ch')) return
      const chips = [...target.parentElement!.children] as HTMLElement[]
      const columns = getComputedStyle(target.parentElement!).gridTemplateColumns.split(' ').length
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key]
      if (!step) return
      event.preventDefault()
      chips[(chips.indexOf(target) + step + chips.length) % chips.length].focus()
    })
    box.before(this.holder)
    this.doc.defaultView?.addEventListener('resize', this.fit)
    this.fit()
    if (typeof ResizeObserver !== 'undefined') {
      this.size = new ResizeObserver(this.fit)
      this.size.observe(box)
    }
    this.btn.setAttribute('aria-expanded', 'true')
    this.shown = this.tint = ''
    this.sync('a')
    // The line and the tiles move again, so the motions are there to see; nothing replays while the tab is hidden.
    this.loop(card)
    if (byKey) {
      const row = card.querySelector('.sp-fx-pk-r:not([hidden])')
      ;(row?.querySelector<HTMLElement>('.sp-fx-ch[aria-pressed="true"]') ?? row?.querySelector<HTMLElement>('.sp-fx-ch'))?.focus()
    }
  }

  /** Recheck available space on open, viewport resize or a change in the editor’s height. */
  private fit = () => {
    if (!this.holder) return
    const top = this.holder.getBoundingClientRect().top
    // Zoom can shrink the viewport before Chrome delivers resize. Keep the editor inset meanwhile.
    const below = Math.max(0, (this.doc.defaultView?.innerHeight ?? top) - top)
    this.holder.style.setProperty('--sp-room', `min(${Math.max(0, top - 12)}px,100dvh - ${below + 12}px)`)
  }

  private loop(card: Element): void {
    if (this.replay !== null) clearInterval(this.replay)
    this.replay = !this.motions || reducedMotion(this.doc) ? null : setInterval(() => this.doc.hidden || (again(card.querySelector('.sp-fx-pk-l [data-sp-fx-p]')), this.ripple()), PICKER_REPLAY_MS)
  }

  /** Esc goes back to the box, caret at the end. */
  close(back = false, now = false): void {
    const holder = this.holder
    if (!holder) return
    this.holder = null
    this.size?.disconnect()
    this.size = undefined
    this.doc.defaultView?.removeEventListener('resize', this.fit)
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
    return { text, c: prefix?.colour ?? null, m: prefix?.motion ?? null, a: prefix?.frame ?? null, length: prefix?.length ?? 0 }
  }

  /** The chips and the line, from what the box says now. */
  private sync(play: 'a' | 's'): void {
    const card = this.holder?.firstElementChild
    if (!card) return
    const now = this.current()
    for (const chip of Array.from(card.querySelectorAll<HTMLElement>('.sp-fx-ch'))) {
      chip.setAttribute('aria-pressed', String(now[chip.dataset.k as Key] === chip.dataset.v))
    }
    const titles = card.querySelectorAll('.sp-fx-sl em')
    ;[now.c, now.m, now.a].forEach((v, n) => { titles[n].textContent = v ? effectName(v) : t('None') })
    // Each tile plays its motion or frame in the picked colour (whisper's grey takes none, as in chat); drawn again only when that changes.
    const tint = `${now.c}${this.motions}`
    if (tint !== this.tint) {
      this.tint = tint
      for (const tile of Array.from(card.querySelectorAll<HTMLElement>('[data-k="m"], [data-k="a"]'))) {
        const framed = tile.dataset.k === 'a'
        const m = framed ? null : tile.dataset.v!
        tile.firstElementChild!.replaceWith(drawLine(this.doc, 'span', `${wordsOf({ c: m === 'whisper' ? null : now.c, m, a: framed ? tile.dataset.v! : null })}GG`, framed ? 's' : 'a', this.motions))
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
    you.textContent = t('you')
    line.prepend(you, ': ')
    card.querySelector('.sp-fx-pk-l')!.replaceChildren(line)
  }

  /** The motion tiles, while they show, play again one after another, as on the board. */
  private ripple(): void {
    if (!this.motions || reducedMotion(this.doc)) return
    this.holder?.querySelectorAll('.sp-fx-pk-r:not([hidden]) [data-k="m"] [data-sp-fx-p]').forEach((line, n) => setTimeout(() => again(line), n * PICKER_RIPPLE_MS))
  }

  /** Shows one slot's choices. */
  private slot(card: Element, at: number): void {
    this.at = at
    card.querySelectorAll('.sp-fx-pk-r').forEach((row, n) => { (row as HTMLElement).hidden = n !== at })
    card.querySelectorAll<HTMLElement>('[data-s]').forEach((tab, n) => { tab.setAttribute('aria-selected', String(n === at)); tab.tabIndex = n === at ? 0 : -1 })
    this.ripple()
    // The next turn is a full one away, so the tiles just shown finish.
    if (this.replay !== null) this.loop(card)
  }

  private pick(key: Key, value: string): void { this.write(nextPick(this.current(), key, value)) }

  /** Writes the new words over the old ones at the start of the box. */
  private write(next: Pick): void {
    const editor = this.editor()
    if (!editor) return
    const now = this.current()
    const words = wordsOf(next)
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
      if (hint) hint.textContent = took || !words ? t(HINT) : t('Type {prefix} at the start of your message.').replace('{prefix}', words.trim())
      if (took && this.doc.activeElement === editor) caretEnd(editor)
      this.sync('a')
    }, 0)
  }
}
