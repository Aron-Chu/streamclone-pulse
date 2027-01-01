// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const wait = () => vi.advanceTimersByTimeAsync(800)
const mark = () => document.documentElement.getAttribute('data-pulse-theatre')
let changed: (changes: Record<string, { newValue?: unknown }>, area: string) => void
let width = 340
let host: HTMLElement

describe('see-through chat in theatre mode', () => {
  beforeAll(async () => {
    vi.useFakeTimers()
    vi.stubGlobal('chrome', { storage: {
      sync: { get: async () => ({ theatreChat: 'glass' }) },
      onChanged: { addListener: (listener: typeof changed) => { changed = listener } },
    } })
    document.body.innerHTML = '<div class="persistent-player"></div><div class="right-column--theatre"></div><div id="host"></div>'
    document.querySelector('.right-column--theatre')!.getBoundingClientRect = () => ({ width, height: innerHeight }) as DOMRect
    host = document.querySelector('#host')!
    await import('../src/content/theatreChat.ts')
    globalThis.__pulseTheatreChat!([document.createElement('div').attachShadow({ mode: 'open' }), host.attachShadow({ mode: 'open' })])
    await wait()
  })
  afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('leaves Twitch alone outside theatre mode', () => { expect([mark(), host.dataset.over]).toEqual([null, undefined]) })

  it('puts chat over the video in theatre mode, on the page and in the panel', async () => {
    document.querySelector('.persistent-player')!.className = 'persistent-player--theatre'
    await wait()
    expect([mark(), host.dataset.over]).toEqual(['glass', 'glass'])
    expect(host.shadowRoot!.querySelectorAll('style')).toHaveLength(1)
  })

  it('hides Twitch\u2019s chat only while the panel covers it', async () => {
    const covered = () => document.documentElement.hasAttribute('data-pulse-theatre-tab')
    expect(covered()).toBe(false)
    host.getBoundingClientRect = () => ({ height: innerHeight, right: 0 }) as DOMRect
    document.querySelector('.right-column--theatre')!.getBoundingClientRect = () => ({ width, height: innerHeight, right: 0 }) as DOMRect
    await wait(); expect(covered()).toBe(true)
    host.getBoundingClientRect = () => ({ height: 0, right: 0 }) as DOMRect
    await wait(); expect(covered()).toBe(false)
  })

  it('gives the layout back when chat is folded away', async () => {
    width = 0; await wait(); expect(mark()).toBeNull()
    width = 340; await wait(); expect(mark()).toBe('glass')
  })

  it('follows the setting, and goes away when it is turned off', async () => {
    changed({ theatreChat: { newValue: 'clear' } }, 'sync')
    expect([mark(), host.dataset.over]).toEqual(['clear', 'clear'])
    changed({ theatreChat: { newValue: undefined } }, 'sync')
    expect([mark(), host.dataset.over]).toEqual([null, undefined])
    await wait(); expect(mark()).toBeNull()
  })
})
