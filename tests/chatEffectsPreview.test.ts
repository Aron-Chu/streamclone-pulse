// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chatRoomCss } from '../src/content/chatEffectsDom.ts'
import { ChatEffectsPreview, PREVIEW_EXIT_MS, PREVIEW_PAUSE_MS } from '../src/content/chatEffectsPreview.ts'

/** Slate keeps this in an empty line. */
const EMPTY = String.fromCharCode(0xfeff)

/** Twitch's chat box as the signed-out page draws it: the Slate editor inside `.chat-input__textarea`. */
function mountBox(inBox = true): HTMLElement {
  const editor = '<div data-a-target="chat-input" data-test-selector="chat-input" contenteditable="true" class="chat-wysiwyg-input__editor" role="textbox"><p></p></div>'
  document.body.innerHTML = `<div class="chat-list">newest line</div><div class="chat-input">${inBox ? `<div class="chat-input__textarea">${editor}</div>` : editor}</div>`
  const box = document.querySelector<HTMLElement>('[data-a-target="chat-input"]')!
  box.firstElementChild!.textContent = EMPTY
  return box
}

function type(editor: HTMLElement, text: string): void {
  if (editor instanceof HTMLTextAreaElement) editor.value = text
  else editor.firstElementChild!.textContent = text || EMPTY
  editor.dispatchEvent(new InputEvent('input', { bubbles: true }))
}

/** A key pressed and let go; returns the keydown. */
function press(editor: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  editor.dispatchEvent(event)
  editor.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true, ...init }))
  return event
}

/** Twitch changing the box itself (a send, or its editor handling the key): no input event. */
function twitchSets(editor: HTMLElement, text: string): void {
  editor.firstElementChild!.textContent = text || EMPTY
}

/** Lets the box watcher see what changed. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

/** The preview on show; one fading out on its way away doesn't count. */
const holder = () => [...document.querySelectorAll('.sp-fx-pv-at')].find((h) => !h.firstElementChild?.classList.contains('sp-fx-pv-out')) ?? null
const line = () => holder()?.querySelector('.sp-fx-pv-ln') ?? null
const leaving = () => document.querySelector('.sp-fx-pv-at > .sp-fx-pv-out')

let preview: ChatEffectsPreview

beforeEach(() => {
  vi.useFakeTimers()
  preview = new ChatEffectsPreview(document)
  preview.start()
})

afterEach(() => {
  preview.stop()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('chat effects: preview while you type', () => {
  it('shows the line still just above the box, then plays it once when typing pauses', () => {
    const editor = mountBox()
    const before = editor.outerHTML.replace(EMPTY, '')
    type(editor, 'gold:wave: hi')
    // Just before the box, so it floats over the newest lines and Twitch's layout doesn't move.
    expect(holder()?.nextElementSibling).toBe(document.querySelector('.chat-input__textarea'))
    const card = holder()!.firstElementChild!
    expect(card.getAttribute('aria-hidden')).toBe('true')
    expect(card.querySelector('.sp-fx-pv-k')?.textContent).toBe('StreamPulse preview')
    expect(line()?.getAttribute('data-sp-fx-c')).toBe('gold')
    expect(line()?.getAttribute('data-sp-fx-m')).toBe('wave')
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('s')
    expect(line()?.querySelector('.sp-fx')?.textContent).toBe('hi')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS - 1)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('s')
    vi.advanceTimersByTime(1)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('a')
    // More typing with the same words shows it still; it doesn't play again.
    type(editor, 'gold:wave: hi chat')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('s')
    expect(line()?.querySelector('.sp-fx')?.textContent).toBe('hi chat')
    // New words play again.
    type(editor, 'red:wave: hi chat')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('a')
    // It only reads the box: the editor is exactly as typed.
    type(editor, '')
    expect(editor.outerHTML.replace(EMPTY, '')).toBe(before)
  })

  it('says "your message" while only the effect words are typed, without using up the play', () => {
    const editor = mountBox()
    type(editor, 'gold:wave: ')
    expect(line()?.querySelector('.sp-fx-pv-ph')?.textContent).toBe('your message')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.hasAttribute('data-sp-fx')).toBe(false)
    type(editor, 'gold:wave: hi')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('a')
  })

  it('reads past the zero-width character Slate keeps, and leading spaces', () => {
    const editor = mountBox()
    type(editor, `${EMPTY}  cyan: hi`)
    expect(line()?.getAttribute('data-sp-fx-c')).toBe('cyan')
  })

  it('goes away for a plain message, words mid-sentence, or words removed', () => {
    const editor = mountBox()
    type(editor, 'hello gold: hi')
    expect(holder()).toBeNull()
    type(editor, 'gold: hi')
    expect(holder()).not.toBeNull()
    type(editor, 'gold hi')
    expect(holder()).toBeNull()
    // Only its fade-out is left; no play waits (the pause is longer than the fade).
    vi.advanceTimersByTime(PREVIEW_EXIT_MS)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('goes away on send, and Esc puts it away until the effect words change', async () => {
    const editor = mountBox()
    type(editor, 'red: hi')
    const esc = press(editor, 'Escape')
    expect(holder()).toBeNull()
    type(editor, 'red: hi there')
    expect(holder()).toBeNull()
    type(editor, 'red:shake: hi there')
    expect(holder()).not.toBeNull()
    // Shift+Enter is a new line, not a send.
    press(editor, 'Enter', { shiftKey: true })
    expect(holder()).not.toBeNull()
    // A send: Twitch empties the box itself.
    const enter = press(editor, 'Enter')
    twitchSets(editor, '')
    await settle()
    expect(holder()).toBeNull()
    // Never stops a key.
    expect(esc.defaultPrevented).toBe(false)
    expect(enter.defaultPrevented).toBe(false)
    // After a send, the same words show and play again, even ones that played and that Esc put away.
    type(editor, 'red:shake: next')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('a')
    press(editor, 'Escape')
    twitchSets(editor, '')
    await settle()
    type(editor, 'red:shake: again')
    expect(holder()).not.toBeNull()
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('s')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('a')
  })

  it('keeps up when Twitch changes the box without an input event', async () => {
    const editor = mountBox()
    editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    twitchSets(editor, 'gold:wave: hi')
    await settle()
    expect(line()?.getAttribute('data-sp-fx-c')).toBe('gold')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('a')
    // A change that leaves the text as it was doesn't stop the play.
    twitchSets(editor, 'gold:wave: hi')
    await settle()
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('a')
    twitchSets(editor, 'hi')
    await settle()
    expect(holder()).toBeNull()
  })

  it('Enter with the message still there (a name picked from Twitch\'s list) neither replays it nor brings back a dismissed preview', async () => {
    const editor = mountBox()
    type(editor, 'gold:wave: hi @fri')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    press(editor, 'Enter')
    twitchSets(editor, 'gold:wave: hi @friend ')
    await settle()
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('s')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('s')
    press(editor, 'Escape')
    press(editor, 'Enter')
    await settle()
    expect(holder()).toBeNull()
  })

  it('a message sent with the Send button lets the same words play next time, pasted or typed', () => {
    const editor = mountBox()
    type(editor, 'gold:wave: gg')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    // Send pressed: focus leaves, Twitch empties the box.
    editor.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    twitchSets(editor, '')
    editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    type(editor, 'gold:wave: gg')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('a')
  })

  it('goes away when you leave the box and comes back still', () => {
    const editor = mountBox()
    type(editor, 'gold:bounce: hi')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    editor.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(holder()).toBeNull()
    editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('s')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-p')).toBe('s')
  })

  it('shows nothing without Twitch\'s box, or for other fields', () => {
    const editor = mountBox(false)
    type(editor, 'gold:wave: hi')
    expect(holder()).toBeNull()
    document.body.innerHTML = '<div class="chat-input__textarea"><input type="search"></div>'
    const search = document.querySelector('input')!
    search.value = 'gold: hi'
    search.dispatchEvent(new InputEvent('input', { bubbles: true }))
    expect(holder()).toBeNull()
  })

  it('reads the older textarea box too', () => {
    document.body.innerHTML = '<div class="chat-input__textarea"><textarea data-a-target="chat-input"></textarea></div>'
    type(document.querySelector('textarea')!, 'violet: hi')
    expect(line()?.getAttribute('data-sp-fx-c')).toBe('violet')
  })

  it('Colours only shows the colour without the motion, as your chat does', () => {
    const editor = mountBox()
    type(editor, 'gold:wave: hi')
    expect(holder()).not.toBeNull()
    preview.start(false)
    // Switching puts away a preview drawn for the old setting.
    expect(holder()).toBeNull()
    type(editor, 'gold:wave: hi')
    vi.advanceTimersByTime(PREVIEW_PAUSE_MS)
    expect(line()?.getAttribute('data-sp-fx-c')).toBe('gold')
    expect(line()?.hasAttribute('data-sp-fx-m')).toBe(false)
  })

  it('fades out as it goes (140 ms), and goes at once under reduced motion', () => {
    const editor = mountBox()
    type(editor, 'gold: hi')
    type(editor, 'hi')
    expect(holder()).toBeNull()
    expect(leaving()).not.toBeNull()
    vi.advanceTimersByTime(PREVIEW_EXIT_MS)
    expect(leaving()).toBeNull()
    expect(document.querySelector('.sp-fx-pv-at')).toBeNull()

    const matchMedia = vi.fn(() => ({ matches: true }))
    vi.stubGlobal('matchMedia', matchMedia)
    try {
      type(editor, 'gold: hi')
      type(editor, 'hi')
      expect(document.querySelector('.sp-fx-pv-at')).toBeNull()
      expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('stop removes the preview and stops listening', () => {
    const editor = mountBox()
    type(editor, 'gold: hi')
    preview.stop()
    expect(holder()).toBeNull()
    type(editor, 'gold: hi again')
    expect(holder()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('has its styles in the chat\'s own sheet, with its motion off under reduced motion', () => {
    const css = chatRoomCss()
    expect(css).toContain('.sp-fx-pv{position:absolute')
    expect(css).toContain('html.tw-root--theme-light .sp-fx-pv{')
    // The chant count's pop stops too.
    expect(css).toContain('@media (prefers-reduced-motion:reduce){.sp-fx-pv,[data-sp-fx-n]::after{animation:none!important}.sp-fx-bt,.sp-fx-ch{transition:none}}')
  })
})
