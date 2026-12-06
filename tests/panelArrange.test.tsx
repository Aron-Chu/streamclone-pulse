// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as react from 'react'
import { act } from 'react'
import * as jsx from 'react/jsx-runtime'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOSTED_CHUNK_FILES, injectHostedChunk, type ChunkScripting } from '../src/background/injectChunk.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { normalizePanelLayout, PANEL_ISLANDS, type PanelLayout } from '../src/shared/storage.ts'
import { addIsland, canRemove, moveIsland, removeIsland, restoreIsland, shownIslands } from '../src/ui/panelArrangeModel.ts'
import { PanelArrange } from '../src/ui/PanelArrange.tsx'
import { arrangeCss, nowBeforeChart, usePanelArrange } from '../src/ui/usePanelArrange.tsx'
import { contentScriptModules } from './helpers/contentGraph.ts'

// The worker injects every on-request script through one helper (src/background/injectChunk.ts).
const injectPanelArrange = (scripting: ChunkScripting, sender: chrome.runtime.MessageSender) => injectHostedChunk(scripting, sender, 'ARRANGE_SCRIPT')
const PANEL_ARRANGE_SCRIPT_FILE = HOSTED_CHUNK_FILES.ARRANGE_SCRIPT

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: false })),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const all = new Set(PANEL_ISLANDS)
const DEFAULT: PanelLayout = { order: ['now', 'chart', 'moments', 'clips', 'streams'], removed: [] }

describe('saved panel layout', () => {
  it('starts in the default order with nothing removed', () => {
    expect(normalizePanelLayout(undefined)).toEqual(DEFAULT)
    expect(normalizePanelLayout('broken')).toEqual(DEFAULT)
    expect(normalizePanelLayout({ order: 'now' })).toEqual(DEFAULT)
  })

  it('drops unknown and repeated islands, and adds the ones an older layout lacks at the end', () => {
    expect(normalizePanelLayout({ order: ['clips', 'weather', 'clips', 'now', 7], removed: ['weather', 'moments', 'moments'] }))
      .toEqual({ order: ['clips', 'now', 'chart', 'moments', 'streams'], removed: ['moments'] })
  })

  it('never keeps Stream activity removed', () => {
    expect(normalizePanelLayout({ order: DEFAULT.order, removed: ['chart', 'now'] }).removed).toEqual(['now'])
  })
})

describe('panel layout changes', () => {
  it('moves among the shown islands, leaving hidden ones where they were', () => {
    const layout: PanelLayout = { order: ['now', 'chart', 'moments', 'clips', 'streams'], removed: ['moments'] }
    const present = new Set(['now', 'chart', 'moments', 'streams'] as const)
    expect(shownIslands(layout, present)).toEqual(['now', 'chart', 'streams'])
    // Past streams to the top: Top moments (removed) and Top clips (not drawn) keep their places.
    expect(moveIsland(layout, present, 'streams', 0).order).toEqual(['streams', 'now', 'moments', 'clips', 'chart'])
    expect(moveIsland(layout, all, 'now', 9).order).toEqual(['chart', 'clips', 'moments', 'streams', 'now'])
    expect(moveIsland(layout, all, 'moments', 0)).toBe(layout)
  })

  it('removes anything but Stream activity, and Undo puts it back in its place', () => {
    expect(canRemove('chart')).toBe(false)
    expect(removeIsland(DEFAULT, 'chart')).toBe(DEFAULT)
    const removed = removeIsland(DEFAULT, 'moments')
    expect(removed).toEqual({ order: DEFAULT.order, removed: ['moments'] })
    expect(restoreIsland(removed, 'moments')).toEqual(DEFAULT)
  })

  it('adds an island just below Right now, or at the top when Right now is off too', () => {
    const layout: PanelLayout = { order: ['chart', 'now', 'moments', 'clips', 'streams'], removed: ['streams'] }
    expect(addIsland(layout, 'streams')).toEqual({ order: ['chart', 'now', 'streams', 'moments', 'clips'], removed: [] })
    expect(addIsland({ ...layout, removed: ['now', 'streams'] }, 'streams')).toEqual({ order: ['streams', 'chart', 'now', 'moments', 'clips'], removed: ['now'] })
  })

  it('keeps Right now beside Stream activity only while it comes straight before it among the kept islands', () => {
    expect(nowBeforeChart(DEFAULT)).toBe(true)
    expect(nowBeforeChart({ order: DEFAULT.order, removed: ['clips'] })).toBe(true)
    expect(nowBeforeChart({ order: ['clips', 'now', 'chart', 'moments', 'streams'], removed: [] })).toBe(true)
    // A removed island between them doesn't part them.
    expect(nowBeforeChart({ order: ['now', 'moments', 'chart', 'clips', 'streams'], removed: ['moments'] })).toBe(true)
    expect(nowBeforeChart({ order: ['now', 'moments', 'chart', 'clips', 'streams'], removed: [] })).toBe(false)
    expect(nowBeforeChart({ order: ['chart', 'now', 'moments', 'clips', 'streams'], removed: [] })).toBe(false)
    expect(nowBeforeChart({ order: DEFAULT.order, removed: ['now'] })).toBe(false)
  })

  it('draws the order as CSS, and only the removed islands go', () => {
    const css = arrangeCss({ order: ['clips', 'now', 'chart', 'moments', 'streams'], removed: ['moments'] })
    expect(css).toContain('.pulse-workspace[data-arranged]{reading-flow:flex-visual}')
    expect(css).toContain('.pulse-workspace[data-arranged]>.pulse-live-islands{display:contents}')
    expect(css).toContain('.pulse-workspace[data-arranged] .pulse-clips-section{order:1}')
    expect(css).toContain('.pulse-workspace[data-arranged] .pulse-now-island{order:2}')
    expect(css).toContain('.pulse-workspace[data-arranged] .pulse-moments-island{order:4;display:none!important}')
    expect(css.match(/display:none/g)).toHaveLength(1)
  })
})

describe('edit mode script', () => {
  it('injects the fixed script into the sender’s tab and frame, in the isolated world', async () => {
    const executeScript = vi.fn().mockResolvedValue([])
    expect(await injectPanelArrange({ executeScript }, { id: 'ext', frameId: 2, tab: { id: 7 } as chrome.tabs.Tab })).toBe(true)
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 7, frameIds: [2] }, world: 'ISOLATED', files: ['content/panel-arrange.js'] })
    expect(PANEL_ARRANGE_SCRIPT_FILE).toBe('content/panel-arrange.js')
    expect(await injectPanelArrange({ executeScript }, { id: 'ext' })).toBe(false)
  })

  it('takes no file, tab or frame from the caller', () => {
    expect(parseBackgroundRequest({ type: 'ARRANGE_SCRIPT' })).toEqual({ type: 'ARRANGE_SCRIPT' })
    expect(parseBackgroundRequest({ type: 'ARRANGE_SCRIPT', files: ['evil.js'] })).toBeNull()
    expect(MESSAGE_SENDER_SCOPE.ARRANGE_SCRIPT).toBe('twitch-any')
  })

  it('stays out of the content script, which reaches it only through the injected script', () => {
    const graph = contentScriptModules()
    expect(graph).toContain('src/ui/usePanelArrange.tsx')
    expect(graph.filter(file => ['src/ui/PanelArrange.tsx', 'src/content/panelArrange.ts'].includes(file))).toEqual([])
  })

  it('in a build, panel-arrange.js takes React from twitch.js', () => {
    const contentBundle = resolve(root, 'dist/content/twitch.js')
    if (!existsSync(contentBundle) || !existsSync(resolve(root, 'dist/content/panel-arrange.js'))) return
    const chunk = readFileSync(resolve(root, 'dist/content/panel-arrange.js'), 'utf8')
    expect(chunk).toContain('Drag to move. Done when finished.')
    expect(chunk).toContain('__pulseArrangeHost')
    expect(chunk.includes('react.transitional.element')).toBe(false)
    expect(readFileSync(contentBundle, 'utf8')).toContain('ARRANGE_SCRIPT')
  })
})

describe('hold to move', () => {
  let host: HTMLDivElement
  let reactRoot: Root
  let shell: HTMLElement

  function Panel({ enabled = true }: { enabled?: boolean }) {
    const [el, setEl] = react.useState<HTMLElement | null>(null)
    const arrange = usePanelArrange(el, enabled)
    return (
      <section ref={setEl} className="pulse-shell">
        <div className="pulse-workspace" data-arranged={arrange.attr}>
          <section className="pulse-section-card pulse-moments-island"><h3>Top moments</h3><button type="button">Sort</button></section>
        </div>
        <button type="button" className="pulse-bar-arrange" onClick={arrange.open}>Arrange</button>
        <span data-testid="state">{String(arrange.attr)}</span>
        {arrange.view}
      </section>
    )
  }

  const press = (target: Element, type: string, x = 10, y = 10): void => {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })
    Object.defineProperty(event, 'isPrimary', { value: true })
    target.dispatchEvent(event)
  }

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.mocked(sendBackgroundMessage).mockReset()
    vi.mocked(sendBackgroundMessage).mockImplementation(async () => ({ type: 'ARRANGE_SCRIPT', ok: false }) as never)
    globalThis.chrome = { storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) } } } as unknown as typeof chrome
    host = document.createElement('div')
    document.body.append(host)
    reactRoot = createRoot(host)
    await act(async () => reactRoot.render(<Panel />))
    shell = host.querySelector('.pulse-shell')!
  })

  afterEach(() => {
    act(() => reactRoot.unmount())
    host.remove()
    vi.useRealTimers()
    delete globalThis.__pulseArrangeHost
    delete globalThis.__pulseArrange
  })

  it('a 450 ms hold on an island presses it in, hands React over and asks for edit mode', async () => {
    const island = shell.querySelector('.pulse-moments-island')!
    press(island.querySelector('h3')!, 'pointerdown')
    expect(island.classList.contains('pulse-ar-press')).toBe(true)
    await act(async () => { vi.advanceTimersByTime(449) })
    expect(sendBackgroundMessage).toHaveBeenCalledTimes(1) // asked for early, on the press
    await act(async () => { vi.advanceTimersByTime(1) })
    expect(island.classList.contains('pulse-ar-press')).toBe(false)
    expect(globalThis.__pulseArrangeHost?.react).toBe(react)
    expect(globalThis.__pulseArrangeHost?.jsx).toBe(jsx)
    expect(sendBackgroundMessage).toHaveBeenCalledWith({ type: 'ARRANGE_SCRIPT' })
  })

  it('lets go when the pointer moves more than 6 px first, since that is a scroll', async () => {
    const island = shell.querySelector('.pulse-moments-island')!
    const open = vi.fn(() => null)
    globalThis.__pulseArrange = open
    press(island, 'pointerdown', 10, 10)
    press(island, 'pointermove', 10, 17)
    expect(island.classList.contains('pulse-ar-press')).toBe(false)
    await act(async () => { vi.advanceTimersByTime(600) })
    expect(open).not.toHaveBeenCalled()
  })

  it('leaves buttons in an island their own clicks', async () => {
    const open = vi.fn(() => null)
    globalThis.__pulseArrange = open
    press(shell.querySelector('.pulse-moments-island button')!, 'pointerdown')
    await act(async () => { vi.advanceTimersByTime(600) })
    expect(open).not.toHaveBeenCalled()
    expect(shell.querySelector('.pulse-ar-press')).toBeNull()
  })

  it('a hold the panel stops showing mid-way never opens edit mode, and lets go of the window', async () => {
    const open = vi.fn(() => null)
    globalThis.__pulseArrange = open
    const removed = vi.spyOn(window, 'removeEventListener')
    const island = shell.querySelector('.pulse-moments-island')!
    press(island.querySelector('h3')!, 'pointerdown')
    await act(async () => { vi.advanceTimersByTime(200) })
    await act(async () => reactRoot.render(<Panel enabled={false} />))
    await act(async () => { vi.advanceTimersByTime(600) })
    expect(open).not.toHaveBeenCalled()
    expect(island.classList.contains('pulse-ar-press')).toBe(false)
    for (const type of ['pointermove', 'pointerup', 'pointercancel']) expect(removed.mock.calls.some(([name]) => name === type)).toBe(true)
    expect(shell.querySelector('[data-testid="state"]')?.textContent).toBe('undefined')
    removed.mockRestore()
  })

  it('edit mode closes when the live islands go, so coming back never reopens it', async () => {
    globalThis.__pulseArrange = vi.fn(() => null)
    await act(async () => reactRoot.render(<Panel key="again" />))
    shell = host.querySelector('.pulse-shell')!
    await act(async () => { (shell.querySelector('.pulse-bar-arrange') as HTMLButtonElement).click() })
    await act(async () => { await Promise.resolve() })
    expect(shell.querySelector('[data-testid="state"]')?.textContent).toBe('edit')
    await act(async () => reactRoot.render(<Panel key="again" enabled={false} />))
    await act(async () => reactRoot.render(<Panel key="again" />))
    expect(shell.querySelector('[data-testid="state"]')?.textContent).toBe('undefined')
  })

  it('follows a layout another tab saves, and ignores the echo of its own writes', async () => {
    const listeners = new Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>()
    globalThis.chrome = {
      storage: {
        local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) },
        onChanged: { addListener: vi.fn(l => { listeners.add(l) }), removeListener: vi.fn(l => { listeners.delete(l) }) },
      },
    } as unknown as typeof chrome
    const views: Array<{ layout: PanelLayout; onLayout: (next: PanelLayout) => void }> = []
    globalThis.__pulseArrange = vi.fn((props: { layout: PanelLayout; onLayout: (next: PanelLayout) => void }) => { views.push(props); return null }) as never
    await act(async () => reactRoot.render(<Panel key="tabs" />))
    shell = host.querySelector('.pulse-shell')!
    const state = () => shell.querySelector('[data-testid="state"]')?.textContent
    const emit = async (value: unknown, area = 'local') => {
      await act(async () => { for (const l of listeners) l({ panelLayout: { newValue: value } }, area) })
    }
    expect(listeners.size).toBe(1)
    // Another tab removes Top clips: this panel follows.
    await emit({ order: DEFAULT.order, removed: ['clips'] })
    expect(state()).toBe('')
    // Other areas and keys are not the layout.
    await emit({ order: DEFAULT.order, removed: [] }, 'sync')
    expect(state()).toBe('')
    // This tab's own two quick edits: the first one's echo arriving late never undoes the second.
    await act(async () => { (shell.querySelector('.pulse-bar-arrange') as HTMLButtonElement).click() })
    await act(async () => { await Promise.resolve() })
    const first: PanelLayout = { order: ['chart', 'now', 'moments', 'clips', 'streams'], removed: ['clips'] }
    const second: PanelLayout = { order: ['chart', 'moments', 'now', 'clips', 'streams'], removed: ['clips'] }
    await act(async () => { views.at(-1)!.onLayout(first) })
    await act(async () => { views.at(-1)!.onLayout(second) })
    await emit(first)
    expect(views.at(-1)!.layout).toEqual(second)
    await emit(second)
    expect(views.at(-1)!.layout).toEqual(second)
    // A later change from elsewhere still lands.
    await emit(DEFAULT)
    expect(views.at(-1)!.layout).toEqual(DEFAULT)
    act(() => reactRoot.unmount())
    expect(listeners.size).toBe(0)
    reactRoot = createRoot(host)
  })

  it('skips saving a layout the same as the stored one, so no own-write record is left to swallow a later change', async () => {
    const listeners = new Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>()
    const set = vi.fn(async () => undefined)
    globalThis.chrome = {
      runtime: { id: 'test-extension' },
      storage: {
        local: { get: vi.fn(async () => ({})), set },
        onChanged: { addListener: vi.fn(l => { listeners.add(l) }), removeListener: vi.fn(l => { listeners.delete(l) }) },
      },
    } as unknown as typeof chrome
    const views: Array<{ layout: PanelLayout; onLayout: (next: PanelLayout, only?: 'draw' | 'save') => void }> = []
    globalThis.__pulseArrange = vi.fn((props: (typeof views)[number]) => { views.push(props); return null }) as never
    await act(async () => reactRoot.render(<Panel key="same" />))
    shell = host.querySelector('.pulse-shell')!
    const emit = async (value: unknown) => {
      await act(async () => { for (const l of listeners) l({ panelLayout: { newValue: value } }, 'local') })
    }
    await act(async () => { (shell.querySelector('.pulse-bar-arrange') as HTMLButtonElement).click() })
    await act(async () => { await Promise.resolve() })
    // Stored is the default: saving it again (or a draw) writes nothing.
    await act(async () => { views.at(-1)!.onLayout({ order: [...DEFAULT.order], removed: [] }) })
    await act(async () => { views.at(-1)!.onLayout(DEFAULT, 'save') })
    expect(set).not.toHaveBeenCalled()
    // Another tab removes Top clips, then puts it back: this panel follows both, nothing swallowed.
    const removed: PanelLayout = { order: DEFAULT.order, removed: ['clips'] }
    await emit(removed)
    expect(views.at(-1)!.layout).toEqual(removed)
    await emit(DEFAULT)
    expect(views.at(-1)!.layout).toEqual(DEFAULT)
    // A real change still saves, once; its save-only half (a removal at the press) draws nothing.
    await act(async () => { views.at(-1)!.onLayout(removed, 'save') })
    expect(set).toHaveBeenCalledTimes(1)
    expect(views.at(-1)!.layout).toEqual(DEFAULT)
    await act(async () => { views.at(-1)!.onLayout(removed, 'draw') })
    await act(async () => { views.at(-1)!.onLayout(removed) })
    expect(set).toHaveBeenCalledTimes(1)
    expect(views.at(-1)!.layout).toEqual(removed)
  })

  it('opens edit mode from the Arrange button, with no grab', async () => {
    const open = vi.fn((_props: unknown) => null)
    globalThis.__pulseArrange = open
    await act(async () => reactRoot.render(<Panel key="again" />))
    shell = host.querySelector('.pulse-shell')!
    await act(async () => { (shell.querySelector('.pulse-bar-arrange') as HTMLButtonElement).click() })
    await act(async () => { await Promise.resolve() })
    expect(shell.querySelector('[data-testid="state"]')?.textContent).toBe('edit')
    expect(open).toHaveBeenCalled()
    expect(open.mock.calls.at(-1)?.[0]).toMatchObject({ grab: null, layout: DEFAULT })
    expect(shell.querySelector('.pulse-workspace')?.getAttribute('data-arranged')).toBe('edit')
  })
})

describe('Escape in edit mode', () => {
  // In a closed shadow root, like the store build: the page can't see into the panel.
  let page: HTMLDivElement
  let shell: HTMLElement
  let chat: HTMLTextAreaElement
  let view: Root
  const onDone = vi.fn()
  const escape = (target: EventTarget): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true })
    target.dispatchEvent(event)
    return event
  }

  beforeEach(async () => {
    onDone.mockReset()
    page = document.createElement('div')
    chat = document.createElement('textarea')
    const host = document.createElement('div')
    page.append(chat, host)
    document.body.append(page)
    const shadow = host.attachShadow({ mode: 'closed' })
    shell = document.createElement('section')
    shell.className = 'pulse-shell'
    shell.innerHTML = '<div class="pulse-workspace"><section class="pulse-section-card pulse-moments-island"><h3>Top moments</h3></section></div><div class="pulse-action-bar"></div>'
    const mount = document.createElement('div')
    shadow.append(shell, mount)
    view = createRoot(mount)
    await act(async () => view.render(<PanelArrange shell={shell} layout={DEFAULT} onLayout={vi.fn()} onDone={onDone} grab={null} />))
    // Let the opening focus land before each test moves it.
    await act(async () => { await new Promise(done => setTimeout(done, 50)) })
  })

  afterEach(() => {
    act(() => view.unmount())
    page.remove()
  })

  it('leaves an Escape in Twitch chat to Twitch', () => {
    chat.focus()
    const event = escape(chat)
    expect(onDone).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('still ends editing on an Escape from inside the panel', () => {
    const doneButton = shell.querySelector<HTMLButtonElement>('.pulse-ar-done')!
    doneButton.focus()
    const event = escape(doneButton)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('and on an Escape with nothing focused, as after a hold', () => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    escape(document.body)
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})
