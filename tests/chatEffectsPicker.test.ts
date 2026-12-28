// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextPick } from '../src/ui/chatEffectChoices.ts'
import { ChatEffectsPicker } from '../src/content/chatEffectsPicker.ts'
import { ChatEffectsPreview } from '../src/content/chatEffectsPreview.ts'

/** Slate keeps this in an empty line. */
const EMPTY = String.fromCharCode(0xfeff)

/**
 * Twitch's chat box as the signed-out page draws it: the Slate editor, and the
 * icon row (Cheer, then the emote button) at its right.
 */
function mountBox(emote = true): HTMLElement {
  document.body.innerHTML = '<div class="chat-list">newest line</div><div class="chat-input"><div class="chat-input__textarea">'
    + '<div class="chat-wysiwyg-input-box"><div style="padding-inline:10px 65px"><div data-a-target="chat-input" contenteditable="true" class="chat-wysiwyg-input__editor" role="textbox"><p></p></div></div></div>'
    + `<div class="icons"><div class="row"><div class="bits"><button data-a-target="bits-button" aria-label="Cheer"></button></div>${emote ? '<div class="emote"><button data-a-target="emote-picker-button" aria-label="Emote picker"></button></div>' : ''}</div></div>`
    + '</div></div>'
  const editor = document.querySelector<HTMLElement>('[data-a-target="chat-input"]')!
  editor.firstElementChild!.textContent = EMPTY
  return editor
}

const text = (editor: HTMLElement) => (editor.textContent ?? '').replace(/﻿/g, '')
function setText(editor: HTMLElement, value: string): void {
  editor.firstElementChild!.textContent = value || EMPTY
}

/**
 * Slate, as far as this needs it: it takes a beforeinput, makes the change to
 * the range the event names (jsdom has no getTargetRanges, so the selection
 * the picker set, which is the same range), and cancels the browser's edit.
 */
function actLikeSlate(editor: HTMLElement): InputEvent[] {
  const seen: InputEvent[] = []
  editor.addEventListener('beforeinput', event => {
    seen.push(event)
    event.preventDefault()
    const range = document.getSelection()!.getRangeAt(0)
    const node = editor.firstElementChild!.firstChild as Text
    const at = (container: Node, offset: number) => container === node ? offset : container.contains(node) ? 0 : node.length
    const from = at(range.startContainer, range.startOffset)
    const to = at(range.endContainer, range.endOffset)
    const next = node.data.slice(0, from) + (event.data ?? '') + node.data.slice(to)
    setText(editor, next.replace(/﻿/g, ''))
  })
  return seen
}

const fx = () => document.querySelector<HTMLButtonElement>('.sp-fx-bt')
/** A click with the mouse (a keyboard click has no count). */
const clickFx = () => fx()!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
const card = () => document.querySelector<HTMLElement>('.sp-fx-pk:not(.sp-fx-pv-out)')
const chip = (value: string) => card()!.querySelector<HTMLButtonElement>(`.sp-fx-ch[data-v="${value}"]`)!
const pressed = () => Array.from(card()!.querySelectorAll('.sp-fx-ch[aria-pressed="true"]')).map(c => c.getAttribute('data-v'))
const line = () => card()!.querySelector('.sp-fx-pk-l .sp-fx-pv-ln')!
/** The slot (Colour, Motion, Frame) of that name. */
const slot = (name: string) => Array.from(card()!.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(t => t.firstElementChild!.textContent === name)!
/** A motion tile's sample line. */
const tile = (value: string) => chip(value).firstElementChild!
const tilePhases = () => Array.from(card()!.querySelectorAll('[data-k="m"] > :first-child')).map(t => t.getAttribute('data-sp-fx-p'))
const picked = () => Array.from(card()!.querySelectorAll('.sp-fx-sl em')).map(e => e.textContent)

let preview: ChatEffectsPreview
let picker: ChatEffectsPicker

beforeEach(() => {
  vi.useFakeTimers()
  preview = new ChatEffectsPreview(document)
  picker = new ChatEffectsPicker(document, preview)
})

afterEach(() => {
  picker.stop()
  preview.stop()
  document.body.innerHTML = ''
  vi.useRealTimers()
  Reflect.deleteProperty(document, 'execCommand')
})

describe('nextPick', () => {
  it('sets, swaps and takes out a word; whisper and a colour or a frame replace each other, as in chat', () => {
    const none = { c: null, m: null, a: null }
    expect(nextPick(none, 'c', 'gold')).toEqual({ c: 'gold', m: null, a: null })
    expect(nextPick({ ...none, c: 'gold' }, 'c', 'red')).toEqual({ c: 'red', m: null, a: null })
    expect(nextPick({ c: 'gold', m: 'wave', a: 'sign' }, 'c', 'gold')).toEqual({ c: null, m: 'wave', a: 'sign' })
    expect(nextPick({ c: 'gold', m: 'wave', a: 'sign' }, 'm', 'whisper')).toEqual({ c: null, m: 'whisper', a: null })
    expect(nextPick({ ...none, m: 'whisper' }, 'c', 'cyan')).toEqual({ c: 'cyan', m: null, a: null })
    expect(nextPick({ ...none, m: 'whisper' }, 'a', 'fire')).toEqual({ c: null, m: null, a: 'fire' })
  })
})

describe('ChatEffectsPicker', () => {
  it('puts one FX button just before the emote button, and takes it away again on stop', () => {
    mountBox()
    picker.start()
    const button = fx()!
    expect(button.getAttribute('aria-label')).toBe('Chat effects (StreamPulse)')
    expect(button.getAttribute('aria-haspopup')).toBe('dialog')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(button.parentElement!.nextElementSibling!.className).toBe('emote')
    vi.advanceTimersByTime(3_000)
    expect(document.querySelectorAll('.sp-fx-bt')).toHaveLength(1)
    picker.stop()
    expect(fx()).toBeNull()
  })

  it('waits for Twitch to draw the box, and draws none without an emote button', () => {
    picker.start()
    expect(fx()).toBeNull()
    mountBox(false)
    vi.advanceTimersByTime(1_000)
    expect(fx()).toBeNull()
    mountBox()
    vi.advanceTimersByTime(1_000)
    expect(fx()).not.toBeNull()
  })

  it('opens a picker above the box with every colour, motion and frame, and a still line with a sample', () => {
    mountBox()
    picker.start()
    clickFx()
    expect(fx()!.getAttribute('aria-expanded')).toBe('true')
    const open = card()!
    expect(open.getAttribute('role')).toBe('dialog')
    expect(open.parentElement!.nextElementSibling!.className).toBe('chat-input__textarea')
    expect(Array.from(open.querySelectorAll('[data-k="c"]')).map(c => c.getAttribute('aria-label'))).toEqual(['Gold', 'Red', 'Green', 'Cyan', 'Violet', 'White', 'Glow', 'Neon'])
    expect(Array.from(open.querySelectorAll('[data-k="m"]')).map(c => c.lastChild!.textContent)).toEqual(['Wave', 'Bounce', 'Shake', 'Slide', 'Decode', 'Whisper', 'Pulse', 'Roll', 'Scroll'])
    expect(open.querySelectorAll('[data-k="a"]')).toHaveLength(20)
    expect(pressed()).toEqual([])
    expect(line().textContent).toBe('you: GG')
    expect(open.querySelector('.sp-fx-pk-t')!.textContent).toBe('Adds a prefix. Press Enter in chat to send.')
  })

  it('limits the open picker to the viewport even before zoom delivers its next resize event', () => {
    mountBox()
    picker.start()
    clickFx()
    const holder = card()!.parentElement!
    const top = window.innerHeight - 50
    const anchor = vi.spyOn(holder, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect)
    window.dispatchEvent(new Event('resize'))
    expect(holder.style.getPropertyValue('--sp-room')).toBe(`min(${top - 12}px,100dvh - 62px)`)
    anchor.mockReturnValue({ top: top - 30 } as DOMRect)
    window.dispatchEvent(new Event('resize'))
    expect(holder.style.getPropertyValue('--sp-room')).toBe(`min(${top - 42}px,100dvh - 92px)`)
    anchor.mockRestore()
  })

  it('writes the words at the start through the editor, swaps them, and takes them out; what was typed stays', () => {
    const editor = mountBox()
    const seen = actLikeSlate(editor)
    preview.start()
    picker.start()
    setText(editor, 'hi chat')
    clickFx()
    chip('gold').click()
    expect(text(editor)).toBe('gold: hi chat')
    expect(seen[0].inputType).toBe('insertText')
    vi.advanceTimersByTime(0)
    expect(pressed()).toEqual(['gold'])
    expect(line().getAttribute('data-sp-fx-c')).toBe('gold')
    chip('wave').click()
    expect(text(editor)).toBe('gold:wave: hi chat')
    vi.advanceTimersByTime(0)
    expect(line().getAttribute('data-sp-fx-m')).toBe('wave')
    expect(line().getAttribute('data-sp-fx-p')).toBe('a')
    chip('red').click()
    expect(text(editor)).toBe('red:wave: hi chat')
    chip('whisper').click()
    expect(text(editor)).toBe('whisper: hi chat')
    chip('whisper').click()
    expect(text(editor)).toBe('hi chat')
    expect(seen.at(-1)!.inputType).toBe('deleteByCut')
    vi.advanceTimersByTime(0)
    expect(pressed()).toEqual([])
  })

  it('in an empty box, leaves the words and a space for the message', () => {
    const editor = mountBox()
    actLikeSlate(editor)
    picker.start()
    clickFx()
    chip('cyan').click()
    chip('bounce').click()
    expect(text(editor)).toBe('cyan:bounce: ')
  })

  it('lets the browser edit a box that takes no beforeinput', () => {
    const editor = mountBox()
    const execCommand = vi.fn(() => true)
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true })
    picker.start()
    clickFx()
    chip('gold').click()
    expect(execCommand).toHaveBeenCalledWith('insertText', false, 'gold: ')
    expect(document.activeElement).toBe(editor)
  })

  it('says what to type when the box does not take the words, and the usual words once it does', () => {
    const editor = mountBox()
    let refuse = true
    editor.addEventListener('beforeinput', event => { if (refuse) { event.stopImmediatePropagation(); event.preventDefault() } })
    actLikeSlate(editor)
    picker.start()
    clickFx()
    chip('green').click()
    vi.advanceTimersByTime(0)
    const hint = () => card()!.querySelector('.sp-fx-pk-t')!.textContent
    expect(hint()).toBe('Type green: at the start of your message.')
    refuse = false
    chip('red').click()
    vi.advanceTimersByTime(0)
    expect(text(editor)).toBe('red: ')
    expect(hint()).toBe('Adds a prefix. Press Enter in chat to send.')
  })

  it('in the older plain chat box, swaps through insertText and takes the words out with delete', () => {
    document.body.innerHTML = '<div class="chat-input"><div class="chat-input__textarea"><textarea data-a-target="chat-input"></textarea>'
      + '<div><div class="emote"><button data-a-target="emote-picker-button" aria-label="Emote picker"></button></div></div></div></div>'
    const box = document.querySelector('textarea')!
    box.value = 'gold: hi'
    const execCommand = vi.fn(() => true)
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true })
    picker.start()
    clickFx()
    chip('red').click()
    expect(execCommand).toHaveBeenLastCalledWith('insertText', false, 'red: ')
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, 6])
    chip('gold').click()
    expect(execCommand).toHaveBeenLastCalledWith('delete', false, '')
  })

  it('holds the preview while open and brings it back on close', () => {
    const editor = mountBox()
    actLikeSlate(editor)
    preview.start()
    picker.start()
    editor.focus()
    setText(editor, 'gold: hi')
    editor.dispatchEvent(new InputEvent('input', { bubbles: true }))
    expect(document.querySelector('.sp-fx-pv:not(.sp-fx-pk):not(.sp-fx-pv-out)')).not.toBeNull()
    clickFx()
    expect(document.querySelector('.sp-fx-pv:not(.sp-fx-pk):not(.sp-fx-pv-out)')).toBeNull()
    expect(pressed()).toEqual(['gold'])
    // Esc is the picker's alone: Twitch's own Esc (a reply it has open) doesn't fire too.
    const twitchEsc = vi.fn()
    editor.addEventListener('keydown', twitchEsc)
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(card()).toBeNull()
    expect(twitchEsc).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(editor)
    expect(document.querySelector('.sp-fx-pv:not(.sp-fx-pk):not(.sp-fx-pv-out)')).not.toBeNull()
  })

  it('closes on Esc, on a send, on a click elsewhere and on its button; a click inside keeps it open', () => {
    const editor = mountBox()
    picker.start()
    const open = () => { clickFx(); expect(card()).not.toBeNull() }
    open()
    card()!.querySelector('.sp-fx-pk-l')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(card()).not.toBeNull()
    document.querySelector('.chat-list')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(card()).toBeNull()
    open()
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(card()).toBeNull()
    open()
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }))
    expect(card()).not.toBeNull()
    clickFx()
    expect(card()).toBeNull()
    expect(fx()!.getAttribute('aria-expanded')).toBe('false')
    vi.advanceTimersByTime(200)
    expect(document.querySelector('.sp-fx-pk')).toBeNull()
  })

  it('keeps the caret in the box when a chip is pressed', () => {
    mountBox()
    picker.start()
    clickFx()
    const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true })
    chip('gold').dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
  })

  it('opened from the keyboard, focus goes to the first chip on show and stays on chips while picking', () => {
    const editor = mountBox()
    actLikeSlate(editor)
    picker.start()
    fx()!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }))
    expect(document.activeElement).toBe(chip('sign'))
    slot('Colour').click()
    chip('gold').focus()
    chip('gold').click()
    expect(text(editor)).toBe('gold: ')
    expect(document.activeElement).toBe(chip('gold'))
  })

  it('shows colour without motion in No motion', () => {
    const editor = mountBox()
    actLikeSlate(editor)
    picker.start(false)
    clickFx()
    chip('gold').click()
    chip('wave').click()
    vi.advanceTimersByTime(0)
    expect(line().getAttribute('data-sp-fx-c')).toBe('gold')
    expect(line().hasAttribute('data-sp-fx-m')).toBe(false)
  })

  it('plays the line as it opens, keeps it playing when Twitch redraws the same text, and plays it again while open', async () => {
    const settle = async () => { for (let i = 0; i < 3; i++) await Promise.resolve() }
    const editor = mountBox()
    preview.start()
    picker.start()
    setText(editor, 'gold:bounce: ')
    editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    clickFx()
    const first = line()
    expect(first.getAttribute('data-sp-fx-m')).toBe('bounce')
    expect(first.getAttribute('data-sp-fx-p')).toBe('a')
    // The same text drawn again (Slate does this around a pick) doesn't stop the play.
    setText(editor, 'gold:bounce: ')
    await settle()
    expect(line()).toBe(first)
    vi.advanceTimersByTime(2_400)
    expect(line().getAttribute('data-sp-fx-p')).toBe('b')
    vi.advanceTimersByTime(2_400)
    expect(line().getAttribute('data-sp-fx-p')).toBe('a')
    // New words are drawn still while typing, and the next turn plays them.
    setText(editor, 'gold:bounce: hi')
    await settle()
    expect(line()).not.toBe(first)
    expect(line().getAttribute('data-sp-fx-p')).toBe('s')
    vi.advanceTimersByTime(2_400)
    expect(line().getAttribute('data-sp-fx-p')).toBe('a')
    // Closed: nothing plays any more.
    const last = line()
    clickFx()
    vi.advanceTimersByTime(4_800)
    expect(last.getAttribute('data-sp-fx-p')).toBe('a')
  })

  it('★B: the line comes first, then the colours as named dots and the motions as tiles, each slot with what is picked', () => {
    const editor = mountBox()
    actLikeSlate(editor)
    picker.start()
    clickFx()
    const open = card()!
    expect(Array.from(open.children).map(c => c.getAttribute('aria-label') ?? c.className)).toEqual(['sp-fx-pk-h', 'sp-fx-pk-l', 'Parts of your message', 'Colour', 'Motion', 'Frame', 'sp-fx-ft', 'sp-fx-pk-t'])
    expect(picked()).toEqual(['None', 'None', 'None'])
    // A dot has no words of its own: it is named for a screen reader and on pointing at it.
    expect(chip('gold').textContent).toBe('')
    expect(chip('gold').title).toBe('Gold (gold:)')
    expect(chip('wave').getAttribute('aria-label')).toBe('Wave')
    // Each tile plays its own motion on GG, drawn by chat's own code.
    expect(tile('wave').getAttribute('data-sp-fx-m')).toBe('wave')
    expect(tile('decode').getAttribute('data-sp-fx-m')).toBe('decode')
    expect(tile('wave').querySelector('.sp-fx')!.textContent).toBe('GG')
    expect(tile('wave').hasAttribute('data-sp-fx-c')).toBe(false)
    chip('gold').click()
    vi.advanceTimersByTime(0)
    expect(picked()).toEqual(['Gold', 'None', 'None'])
    // The tiles take the picked colour; whisper's grey takes none, as in chat.
    expect(tile('wave').getAttribute('data-sp-fx-c')).toBe('gold')
    expect(tile('pulse').getAttribute('data-sp-fx-c')).toBe('gold')
    expect(tile('whisper').hasAttribute('data-sp-fx-c')).toBe(false)
    expect(tile('whisper').getAttribute('data-sp-fx-m')).toBe('whisper')
    chip('bounce').click()
    vi.advanceTimersByTime(0)
    expect(picked()).toEqual(['Gold', 'Bounce', 'None'])
    expect(pressed()).toEqual(['gold', 'bounce'])
    expect(text(editor)).toBe('gold:bounce: ')
  })

  it('★B: every motion tile plays again, one after another, while the picker is open', () => {
    mountBox()
    picker.start()
    clickFx()
    // Only the slot on show plays: the motions wait until theirs is pressed.
    vi.advanceTimersByTime(1_500)
    expect(tilePhases()).toEqual(['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a'])
    slot('Motion').click()
    vi.advanceTimersByTime(0)
    expect(tilePhases()).toEqual(['b', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a'])
    // 160 ms apart; whisper's settle is left to finish.
    vi.advanceTimersByTime(1_280)
    expect(tilePhases()).toEqual(['b', 'b', 'b', 'b', 'b', 'a', 'b', 'b', 'b'])
    // The replay at 2.4 s (fake timers run a timer set inside another a millisecond later).
    vi.advanceTimersByTime(1_121)
    expect(tilePhases()[0]).toBe('a')
    vi.advanceTimersByTime(1_280)
    expect(tilePhases()).toEqual(['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a'])
  })

  it('shows one slot at a time: Frame first, the arrow keys move between them, and a frame is written last', () => {
    const editor = mountBox()
    actLikeSlate(editor)
    picker.start()
    fx()!.click()
    const rows = () => Array.from(card()!.querySelectorAll<HTMLElement>('.sp-fx-pk-r')).filter(row => !row.hidden).map(row => row.getAttribute('aria-label'))
    expect(rows()).toEqual(['Frame'])
    // Opened from the keyboard, the focus goes to a choice that shows.
    expect(document.activeElement).toBe(chip('sign'))
    // Frames rest until pointed at; twenty playing would never settle.
    vi.advanceTimersByTime(5_000)
    expect(tile('crt').getAttribute('data-sp-fx-p')).toBe('s')
    chip('crt').dispatchEvent(new Event('pointerenter'))
    expect(tile('crt').getAttribute('data-sp-fx-p')).toBe('a')
    slot('Frame').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(rows()).toEqual(['Colour'])
    expect(document.activeElement).toBe(slot('Colour'))
    expect(slot('Colour').getAttribute('aria-selected')).toBe('true')
    chip('fire').click()
    vi.advanceTimersByTime(0)
    chip('gold').click()
    vi.advanceTimersByTime(0)
    expect(text(editor)).toBe('gold:fire: ')
    expect(line().getAttribute('data-sp-fx-a')).toBe('fire')
    expect(picked()).toEqual(['Gold', 'None', 'Fire'])
    card()!.querySelector<HTMLButtonElement>('[data-f="mix"]')!.click()
    vi.advanceTimersByTime(0)
    expect(text(editor)).toMatch(/^\w+:\w+:\w+: $/)
    card()!.querySelector<HTMLButtonElement>('[data-f="clear"]')!.click()
    vi.advanceTimersByTime(0)
    expect(text(editor)).toBe('')
    expect(picked()).toEqual(['None', 'None', 'None'])
  })

  it('★B: under reduced motion the tiles are drawn but never played again; in No motion they do not move', () => {
    const view = document.defaultView!
    Object.defineProperty(view, 'matchMedia', { configurable: true, value: (query: string) => ({ matches: query.includes('reduce') }) })
    try {
      mountBox()
      picker.start()
      clickFx()
      vi.advanceTimersByTime(5_000)
      expect(tilePhases()).toEqual(['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a'])
    } finally {
      delete (view as { matchMedia?: unknown }).matchMedia
    }
    picker.stop()
    const editor = mountBox()
    actLikeSlate(editor)
    picker.start(false)
    clickFx()
    chip('gold').click()
    vi.advanceTimersByTime(0)
    expect(tile('wave').getAttribute('data-sp-fx-c')).toBe('gold')
    expect(tile('wave').hasAttribute('data-sp-fx-m')).toBe(false)
    // Whisper is a look, not a movement: No motion keeps it.
    expect(tile('whisper').getAttribute('data-sp-fx-m')).toBe('whisper')
  })
})
