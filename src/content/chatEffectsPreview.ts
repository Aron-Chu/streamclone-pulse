import { readChatEffectPrefix } from '../shared/chatEffects.ts'
import { decorateLine, reducedMotion } from './chatEffectsDom.ts'

/**
 * C1, preview while you type (chat effects next-ideas board): a message in
 * Twitch's chat box that starts with an effect word shows, just above the box,
 * the line StreamPulse viewers would see if it were sent now. It plays the
 * effect once when typing pauses, and goes away on send, on Esc, on leaving
 * the box, or when the message no longer starts with a known word.
 *
 * It only reads the chat box (while the box has focus it watches the box's
 * text, because Twitch's editor changes it without input events): it never
 * writes to it, never stops a key, and keeps nothing. While the FX picker
 * (chatEffectsPicker.ts) is open, the picker shows the line instead. The preview is its own
 * node in a zero-height holder just
 * before the box, floating over the newest lines, so Twitch's layout never
 * moves; hidden, it is removed. No box found, no preview; effects still work.
 */

/** Twitch's chat editor (Slate) and its older textarea. */
export const EDITOR = '[data-a-target="chat-input"][contenteditable="true"], [data-test-selector="chat-input"][contenteditable="true"], textarea[data-a-target="chat-input"]'
/** The box around the editor; the preview sits just above it. */
export const BOX = '.chat-input__textarea'
/** Typing pauses this long before the effect plays. */
export const PREVIEW_PAUSE_MS = 450
/** The preview’s exit, as long as the panel’s own exits. */
export const PREVIEW_EXIT_MS = 140
/** Slate keeps a zero-width character in an empty line. */
const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g

function editorOf(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>(EDITOR) : null
}

/** The box's text as the effect words read it: no zero-width characters, no leading spaces. */
export function typed(editor: HTMLElement): string {
  const text = editor instanceof HTMLTextAreaElement ? editor.value : editor.textContent ?? ''
  return text.replace(ZERO_WIDTH, '').replace(/^\s+/, '')
}

/** Typing, coming back to the box, and a key let go (the older textarea is emptied on send without an event). */
const INPUTS = ['input', 'focusin', 'keyup'] as const

export class ChatEffectsPreview {
  private holder: HTMLElement | null = null
  private editor: HTMLElement | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  /** The text last drawn, so a change that leaves it as it was doesn't draw (or stop a play) again. */
  private shown: string | null = null
  /** The effect words that last played, so more typing doesn't play them again. */
  private played = ''
  /** The effect words Esc put away, until they change. */
  private dismissed = ''
  private motions = true
  private running = false
  /**
   * Watches the focused editor's text. Twitch's editor often changes it without
   * an input event (it handles the key itself, and empties the box on send), so
   * this is how the preview keeps up. Only the editor, only while it has focus.
   */
  private observer: MutationObserver | null = null
  private observed: HTMLElement | null = null
  /** While the FX picker is open it shows the line itself; the box's changes go to it instead. */
  private held: (() => void) | null = null

  private readonly onInput = (event: Event) => {
    const editor = editorOf(event.target)
    if (!editor) return
    this.watch(editor)
    this.show(editor)
  }

  /** Leaving the box puts the preview away; coming back shows it again, still. */
  private readonly onLeave = (event: Event) => {
    if (!editorOf(event.target)) return
    this.unwatch()
    this.hide()
  }

  /** Esc puts it away until the effect words change. Enter isn't read: a send empties the box, and that hides it. */
  private readonly onKey = (event: KeyboardEvent) => {
    const editor = editorOf(event.target)
    if (!editor || event.key !== 'Escape' || !this.holder) return
    this.dismissed = this.words(typed(editor))
    this.hide()
  }

  constructor(private readonly doc: Document) {}

  /** `motions` false is No motion: the preview shows what your chat shows, nothing moving. */
  start(motions = true): void {
    if (motions !== this.motions) this.hide()
    this.motions = motions
    if (this.running) return
    this.running = true
    for (const type of INPUTS) this.doc.addEventListener(type, this.onInput, true)
    this.doc.addEventListener('focusout', this.onLeave, true)
    this.doc.addEventListener('keydown', this.onKey, true)
  }

  stop(): void {
    this.running = false
    for (const type of INPUTS) this.doc.removeEventListener(type, this.onInput, true)
    this.doc.removeEventListener('focusout', this.onLeave, true)
    this.doc.removeEventListener('keydown', this.onKey, true)
    this.unwatch()
    this.hide(true)
    this.held = null
    this.played = ''
    this.dismissed = ''
  }

  /** The FX picker opening (`onText` hears the box change meanwhile) or closing (the preview comes back if it applies). */
  hold(on: boolean, onText?: () => void): void {
    this.held = on ? onText ?? (() => {}) : null
    if (on) this.hide()
    else if (this.observed?.isConnected) this.show(this.observed)
  }

  private watch(editor: HTMLElement): void {
    if (editor === this.observed) return
    this.unwatch()
    // A textarea's value isn't in the page; it has its input events.
    if (editor instanceof HTMLTextAreaElement) return
    this.observer ??= new MutationObserver(() => {
      const watched = this.observed
      if (watched?.isConnected) this.show(watched)
    })
    this.observer.observe(editor, { childList: true, characterData: true, subtree: true })
    this.observed = editor
  }

  private unwatch(): void {
    this.observer?.disconnect()
    this.observed = null
  }

  private words(text: string): string {
    const prefix = readChatEffectPrefix(text)
    return prefix ? `${prefix.colour ?? ''}:${prefix.motion ?? ''}:${prefix.frame ?? ''}` : ''
  }

  private show(editor: HTMLElement): void {
    if (this.held) return this.held()
    const text = typed(editor)
    const box = editor.closest(BOX)
    // Nothing changed for the preview: the same text, still in place (the same keystroke can arrive as several events).
    if (this.holder && editor === this.editor && text === this.shown && this.holder.nextElementSibling === box) return
    const words = this.words(text)
    if (words !== this.dismissed) this.dismissed = ''
    if (!words || this.dismissed || !box) {
      // No words (a send empties the box): the next message plays again.
      if (!words) this.played = ''
      return this.hide()
    }
    this.editor = editor
    if (!this.holder) {
      this.holder = this.doc.createElement('div')
      this.holder.className = 'sp-fx-pv-at'
      const preview = this.doc.createElement('div')
      preview.className = 'sp-fx-pv sp-fx-pv-in'
      preview.setAttribute('aria-hidden', 'true')
      const kicker = this.doc.createElement('p')
      kicker.className = 'sp-fx-pv-k'
      kicker.textContent = 'StreamPulse preview'
      preview.append(kicker)
      this.holder.append(preview)
    }
    if (this.holder.nextElementSibling !== box) box.before(this.holder)
    this.shown = text
    this.draw(text, 's')
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    if (words === this.played) return
    this.timer = setTimeout(() => {
      this.timer = null
      const now = this.editor
      if (!now?.isConnected) return
      const latest = typed(now)
      if (this.words(latest) !== words) return
      this.shown = latest
      // Only a message plays: "your message" alone doesn't use up the play.
      if (this.draw(latest, 'a')) this.played = words
    }, PREVIEW_PAUSE_MS)
  }

  /**
   * The line as chat draws it, decorated by the same code, or "your message"
   * while only the words are typed. True when a message was drawn.
   */
  private draw(text: string, play: 'a' | 's'): boolean {
    const preview = this.holder?.firstElementChild
    if (!preview) return false
    const doc = this.doc
    const line = doc.createElement('div')
    line.className = 'sp-fx-pv-ln'
    const body = doc.createElement('span')
    body.setAttribute('data-a-target', 'chat-line-message-body')
    const prefix = readChatEffectPrefix(text)
    const message = !prefix || text.slice(prefix.length).trim() !== ''
    const span = doc.createElement('span')
    span.className = message ? 'text-fragment' : 'sp-fx-pv-ph'
    span.textContent = message ? text : 'your message'
    body.append(span)
    line.append(body)
    // Not decorated (a very long message with only a motion) is what viewers see too: the message as typed.
    if (message) decorateLine(line, 'native', play, this.motions)
    preview.querySelector('.sp-fx-pv-ln')?.remove()
    preview.append(line)
    return message
  }

  private hide(now = false): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    const holder = this.holder
    this.holder = null
    this.editor = null
    this.shown = null
    // It leaves as it came (a fade and a 2 px drop, 140 ms); at once under reduced motion,
    // or when the feature stops. A preview shown meanwhile is a new holder, so the two cross-fade.
    const card = holder?.firstElementChild
    if (now || !holder?.isConnected || !card || reducedMotion(this.doc)) return holder?.remove()
    card.classList.add('sp-fx-pv-out')
    setTimeout(() => holder.remove(), PREVIEW_EXIT_MS)
  }
}
