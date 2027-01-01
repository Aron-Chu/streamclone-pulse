// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOSTED_CHUNK_FILES } from '../src/background/injectChunk.ts'
import { CHAT_EFFECT_COLOURS, CHAT_EFFECT_MOTIONS, type ChatEffectsMode } from '../src/shared/chatEffects.ts'
import { FRAME_FAMILIES } from '../src/shared/chatFrameFamilies.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { ChatPage } from '../src/ui/ChatPage.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Settings > Chat: one page to make a message on (Aron's pick, 26 Dec). */
let node: HTMLDivElement
let root: Root
const show = (mode: ChatEffectsMode = 'all') => act(async () => { root.render(<ChatPage mode={mode}><div id="row" /></ChatPage>) })
beforeEach(() => { node = document.body.appendChild(document.createElement('div')); root = createRoot(node) })
afterEach(() => { act(() => root.unmount()); node.remove(); vi.unstubAllGlobals() })

const field = () => node.querySelector<HTMLInputElement>('#pulse-cp-text')!
const tab = (name: string) => [...node.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(button => button.querySelector('span')!.textContent === name)!
const tiles = () => [...node.querySelectorAll<HTMLButtonElement>('.pulse-cp-tile')]
const press = (button: HTMLElement) => act(async () => button.click())
const yours = () => node.querySelector('.pulse-cp-chat')!.lastElementChild!

describe('Settings > Chat', () => {
  it('has the sample chat and the words to type on top, the row, then the parts', async () => {
    await show()
    expect(field().value).toBe('gold:wave:sign: ')
    expect(field().readOnly).toBe(true)
    expect(node.querySelectorAll('.pulse-cp-chat .pulse-cp-line')).toHaveLength(3)
    expect(yours().hasAttribute('data-sp-fx-p')).toBe(true)
    const order = [node.querySelector('[data-chat-page]')!, node.querySelector('#row')!, node.querySelector('.pulse-cp-make')!]
    for (const [index, el] of order.slice(1).entries()) expect(order[index]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows every frame in its family, every motion and every colour, each a named choice', async () => {
    await show()
    expect(tab('Frame').getAttribute('aria-selected')).toBe('true')
    expect(tiles().map(tile => tile.dataset.v)).toEqual(FRAME_FAMILIES.flatMap(([, list]) => list.map(([word]) => word)))
    expect(tiles()).toHaveLength(20)
    expect([...node.querySelectorAll('.pulse-cp-family > p')].map(p => p.textContent)).toEqual(FRAME_FAMILIES.map(([name]) => name))
    for (const tile of tiles()) {
      expect(tile.getAttribute('aria-label')).toBe(tile.querySelector('b')!.textContent)
      expect(tile.getAttribute('aria-description')).toMatch(/\.$/)
    }
    await press(tab('Motion'))
    expect(tiles().map(tile => tile.dataset.v)).toEqual([...CHAT_EFFECT_MOTIONS])
    await press(tab('Colour'))
    expect(tiles().map(tile => tile.dataset.v)).toEqual(Object.keys(CHAT_EFFECT_COLOURS))
  })

  it('a pick goes into your line and the words; None empties that part only', async () => {
    await show()
    await press(tiles().find(tile => tile.dataset.v !== 'sign')!)
    const word = node.querySelector<HTMLElement>('.pulse-cp-tile[aria-checked="true"]')!.dataset.v
    expect(field().value).toBe(`gold:wave:${word}: `)
    await press(node.querySelector<HTMLButtonElement>('.pulse-cp-about [role="radio"]')!)
    expect(field().value).toBe('gold:wave: ')
    expect(tab('Frame').querySelector('b')!.textContent).toBe('None')
  })

  it('moves and picks with the arrow keys, with one tab stop in each group', async () => {
    await show()
    await press(tab('Colour'))
    const stops = () => [...node.querySelectorAll<HTMLElement>('[role="radio"]')].filter(button => button.tabIndex === 0)
    expect(stops().map(button => button.dataset.v)).toEqual(['gold'])
    const colours = Object.keys(CHAT_EFFECT_COLOURS)
    await act(async () => { stops()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
    const next = colours[(colours.indexOf('gold') + 1) % colours.length]
    expect(field().value.startsWith(`${next}:`)).toBe(true)
    expect(stops().map(button => button.dataset.v)).toEqual([next])
    expect((document.activeElement as HTMLElement).dataset.v).toBe(next)
  })

  it('Surprise me changes the message', async () => {
    await show()
    const before = field().value
    await press([...node.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Surprise me')!)
    expect(field().value).not.toBe(before)
    expect(field().value).toMatch(/^\w+:\w+:\w+: $/)
  })

  it('copies the words, and selects them when it can’t', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await show()
    const copy = () => node.querySelector<HTMLButtonElement>('.pulse-cp-type button')!
    for (const [part, word] of [['Colour', 'cyan'], ['Motion', 'scroll'], ['Frame', 'crt']]) {
      await press(tab(part))
      await press(tiles().find(tile => tile.dataset.v === word)!)
    }
    expect(yours().querySelector('.sp-fx')?.textContent).toBe('GG')
    expect(copy().textContent).toBe('Copy prefix')
    await press(copy())
    expect(writeText).toHaveBeenCalledWith('cyan:scroll:crt: ')
    expect(copy().textContent).toBe('Copied')
    writeText.mockRejectedValueOnce(new Error('blocked'))
    await press(copy())
    expect(copy().textContent).toBe('Press Ctrl+C')
    expect(document.activeElement).toBe(field())
    expect(field().value.slice(field().selectionStart!, field().selectionEnd!)).toBe('cyan:scroll:crt: ')
    for (const part of ['Colour', 'Motion', 'Frame']) {
      await press(tab(part))
      await press(node.querySelector<HTMLButtonElement>('.pulse-cp-about [role="radio"]')!)
    }
    expect(field().value).toBe('')
    expect(copy().disabled).toBe(true)
    await press(copy())
    expect(writeText).toHaveBeenCalledTimes(2)
  })

  it('the sample follows the setting: Off shows messages as typed, No motion says so', async () => {
    await show('off')
    expect(yours().textContent).toBe('you: gold:wave:sign: GG')
    expect(yours().hasAttribute('data-sp-fx-p')).toBe(false)
    for (const part of ['Frame', 'Motion']) {
      await press(tab(part))
      tiles()[0].focus()
      expect(node.querySelector('[data-sp-fx-p]')).toBeNull()
    }
    await show('colours')
    expect(yours().textContent).not.toBe('you: gold:wave:sign: GG')
    expect(node.querySelector('.pulse-cp-about p')!.textContent).toBe('Motion is off for you, so nothing moves here.')
  })

  it('comes with the Settings window, in its own script', () => {
    expect(HOSTED_CHUNK_FILES.CHAT_PAGE_SCRIPT).toBe('content/chat-page.js')
    expect(HOSTED_CHUNK_FILES).not.toHaveProperty('CLIP_PAL_SCRIPT')
    expect(parseBackgroundRequest({ type: 'CHAT_PAGE_SCRIPT' })).toEqual({ type: 'CHAT_PAGE_SCRIPT' })
    expect(parseBackgroundRequest({ type: 'CLIP_PAL_SCRIPT' })).toBeNull()
  })
})
