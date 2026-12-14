// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COPY_BY_HAND, ChatEffectsDemo, SAMPLE_NAME, chatEffectText, renderSampleLine } from '../src/options/ChatEffectsDemo.tsx'
import { CHAT_EFFECT_COLOURS, CHAT_EFFECT_MOTIONS, parseChatEffect, type ChatEffectColour } from '../src/shared/chatEffects.ts'
import { BUTTON_RESULT_MS } from '../src/ui/buttonSet.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('chat effects tutorial: chip to prefix to line', () => {
  it('writes the colour, then the motion, then the message', () => {
    expect(chatEffectText('gold', 'wave')).toBe('gold:wave: GG')
    expect(chatEffectText('cyan', null)).toBe('cyan: GG')
    expect(chatEffectText(null, 'shake')).toBe('shake: GG')
    expect(chatEffectText(null, null)).toBe('GG')
  })

  it('every chip pair parses back to the same effect and draws it with the real code', () => {
    for (const colour of Object.keys(CHAT_EFFECT_COLOURS) as ChatEffectColour[]) {
      for (const motion of CHAT_EFFECT_MOTIONS) {
        const text = chatEffectText(colour, motion)
        expect(parseChatEffect(text)).toEqual({ colour, motion, body: 'GG' })
        const line = renderSampleLine(document, text, 'a')
        // whisper's grey replaces a colour.
        expect(line.getAttribute('data-sp-fx-c')).toBe(motion === 'whisper' ? null : colour)
        expect(line.getAttribute('data-sp-fx-m')).toBe(motion)
        expect(line.getAttribute('data-sp-fx-p')).toBe('a')
        expect(line.querySelector('.sp-fx')?.textContent).toBe('GG')
        // Twitch's own text stays as typed, for screen readers and copying.
        expect(line.querySelector('[data-sp-fx-src]')?.textContent).toBe(text)
      }
    }
  })

  it('a plain message stays as typed', () => {
    const line = renderSampleLine(document, 'GG', 'a')
    expect(line.hasAttribute('data-sp-fx')).toBe(false)
    expect(line.textContent).toBe(`${SAMPLE_NAME}: GG`)
  })
})

describe('ChatEffectsDemo', () => {
  let root: Root | null = null
  let container: HTMLDivElement | null = null
  let syncStore: Record<string, unknown>
  let writeText: ReturnType<typeof vi.fn>

  beforeEach(() => {
    syncStore = {}
    vi.stubGlobal('chrome', {
      storage: {
        sync: { get: vi.fn(async (key: string) => ({ [key]: syncStore[key] })) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    })
    writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root?.unmount())
    root = null
    container?.remove()
    container = null
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  async function render() {
    await act(async () => { root!.render(<ChatEffectsDemo />) })
    const el = container!
    return {
      field: () => el.querySelector<HTMLInputElement>('#settings-chat-effects-type')!,
      line: () => el.querySelector('[data-chat-effects-sample] .pulse-fx-line')!,
      chip: (name: string) => Array.from(el.querySelectorAll<HTMLButtonElement>('.pulse-fx-chip')).find(b => b.textContent === name)!,
      copy: () => el.querySelector<HTMLButtonElement>('.pulse-fx-copy')!,
      note: () => el.querySelector('[data-chat-effects-note]')?.textContent ?? null,
      plain: () => el.querySelector('.pulse-fx-plain-line')?.textContent,
    }
  }

  it('starts on gold:wave: GG, still, with one chip per colour and motion', async () => {
    const ui = await render()
    expect(container!.querySelectorAll('.pulse-fx-chip')).toHaveLength(Object.keys(CHAT_EFFECT_COLOURS).length + CHAT_EFFECT_MOTIONS.length)
    expect(ui.field().value).toBe('gold:wave: GG')
    expect(ui.line().getAttribute('data-sp-fx-p')).toBe('s')
    expect(ui.plain()).toBe(`${SAMPLE_NAME}: gold:wave: GG`)
    expect(ui.note()).toBeNull()
    expect(document.getElementById('streampulse-chat-effects')?.textContent).toContain('sp-fx-wave-a')
  })

  it('picking chips updates Type this and plays the sample line once', async () => {
    const ui = await render()
    await act(async () => { ui.chip('red').click() })
    expect(ui.chip('red').getAttribute('aria-pressed')).toBe('true')
    expect(ui.chip('gold').getAttribute('aria-pressed')).toBe('false')
    expect(ui.field().value).toBe('red:wave: GG')
    expect(ui.line().getAttribute('data-sp-fx-c')).toBe('red')
    expect(ui.line().getAttribute('data-sp-fx-p')).toBe('a')
    await act(async () => { ui.chip('bounce').click() })
    expect(ui.field().value).toBe('red:bounce: GG')
    expect(ui.line().getAttribute('data-sp-fx-m')).toBe('bounce')
    // Picking a chosen chip again clears it.
    await act(async () => { ui.chip('bounce').click() })
    expect(ui.field().value).toBe('red: GG')
    expect(ui.line().hasAttribute('data-sp-fx-m')).toBe(false)
    expect(ui.plain()).toBe(`${SAMPLE_NAME}: red: GG`)
  })

  it('Copy puts the typed text on the clipboard and shows Copied for a moment', async () => {
    vi.useFakeTimers()
    const ui = await render()
    await act(async () => { ui.chip('cyan').click() })
    await act(async () => { ui.copy().click() })
    expect(writeText).toHaveBeenCalledWith('cyan:wave: GG')
    expect(ui.copy().textContent).toBe('Copied')
    await act(async () => { vi.advanceTimersByTime(BUTTON_RESULT_MS) })
    expect(ui.copy().textContent).toBe('Copy')
  })

  it('selects the text and says to press Ctrl+C when the clipboard refuses', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'))
    const ui = await render()
    await act(async () => { ui.copy().click() })
    expect(ui.copy().textContent).toBe(COPY_BY_HAND)
    expect(COPY_BY_HAND).toBe('Press Ctrl+C (⌘C on Mac) to copy')
    expect(document.activeElement).toBe(ui.field())
    expect([ui.field().selectionStart, ui.field().selectionEnd]).toEqual([0, 'gold:wave: GG'.length])
    // A new pick clears the hint.
    await act(async () => { ui.chip('red').click() })
    expect(ui.copy().textContent).toBe('Copy')
  })

  it('gives each colour chip a dot in its effect colour', async () => {
    await render()
    const dots = Array.from(document.querySelectorAll<HTMLElement>('[aria-label="Colour"] .pulse-fx-chip-dot'))
    expect(dots).toHaveLength(Object.keys(CHAT_EFFECT_COLOURS).length)
    expect(document.querySelectorAll('[aria-label="Motion"] .pulse-fx-chip-dot')).toHaveLength(0)
  })

  it('still shows the demo when effects are off, with one line saying so', async () => {
    syncStore.chatEffectsEnabled = false
    const ui = await render()
    expect(ui.note()).toBe('Effects are off in your chat, so you see messages as typed.')
    expect(ui.line().getAttribute('data-sp-fx-c')).toBe('gold')
  })

  it('says colour only under reduced motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), addEventListener: () => {}, removeEventListener: () => {} }))
    const ui = await render()
    expect(ui.note()).toBe('Reduced motion is on, so you see the colour only.')
  })
})
