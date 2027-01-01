// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as react from 'react'
import { act } from 'react'
import * as jsx from 'react/jsx-runtime'
import { createPortal } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOSTED_CHUNK_FILES, injectHostedChunk, type ChunkScripting } from '../src/background/injectChunk.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import type { IslandTiles } from '../src/shared/islandsContract.ts'
import type { TopShelf } from '../src/shared/panelArrangeContract.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { normalizePanelLayout, OPTIONAL_ISLANDS, PANEL_ISLANDS, type PanelLayout } from '../src/shared/storage.ts'
import { addIsland, canRemove, moveIsland, removeIsland, restoreIsland, shownIslands } from '../src/ui/panelArrangeModel.ts'
import { PanelArrange } from '../src/ui/PanelArrange.tsx'
import { arrangeCss, nowBeforeChart, usePanelArrange } from '../src/ui/usePanelArrange.tsx'
import { EXIT_MS } from '../src/ui/useExitPresence.ts'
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
const DEFAULT: PanelLayout = { order: [...PANEL_ISLANDS], removed: [...OPTIONAL_ISLANDS] }
const EXTRAS = ['usual', 'range', 'last', 'rising', 'calendar'] as const

describe('saved panel layout', () => {
  it('starts in the default order with nothing removed', () => {
    expect(normalizePanelLayout(undefined)).toEqual(DEFAULT)
    expect(normalizePanelLayout('broken')).toEqual(DEFAULT)
    expect(normalizePanelLayout({ order: 'now' })).toEqual(DEFAULT)
  })

  it('drops unknown and repeated islands, and adds the ones an older layout lacks at the end', () => {
    expect(normalizePanelLayout({ order: ['clips', 'weather', 'clips', 'now', 7], removed: ['weather', 'moments', 'moments'] }))
      .toEqual({ order: ['follows', 'clips', 'now', 'chart', 'moments', 'streams', ...EXTRAS], removed: ['moments', ...EXTRAS] })
    // Following and Right now join above Stream activity, wherever it is, and keep Right now beside it.
    expect(normalizePanelLayout({ order: ['clips', 'now', 'chart', 'moments', 'streams'], removed: [] }).order.slice(0, 4)).toEqual(['clips', 'follows', 'now', 'chart'])
    expect(normalizePanelLayout({ order: ['follows', 'moments', 'chart', 'clips', 'streams'], removed: [] }).order.slice(0, 4)).toEqual(['follows', 'moments', 'now', 'chart'])
  })

  it('never keeps Stream activity removed', () => {
    expect(normalizePanelLayout({ order: DEFAULT.order, removed: ['chart', 'now'] }).removed).toEqual(['now'])
  })
})

describe('the Add sheet extras (★I2-I6)', () => {
  it('are the five islands after the panel\'s own, and start off the panel', () => {
    expect(OPTIONAL_ISLANDS).toEqual(EXTRAS)
    expect(PANEL_ISLANDS.slice(0, 5)).toEqual(['follows', 'now', 'chart', 'moments', 'clips'])
    expect(normalizePanelLayout(undefined).removed).toEqual(EXTRAS)
  })

  it('stay where a saved layout put them, and an older layout without them gets them removed', () => {
    const added = normalizePanelLayout({ order: ['follows', 'now', 'usual', 'chart', 'moments', 'clips', 'streams', 'range', 'last', 'rising', 'calendar'], removed: ['range', 'last', 'rising', 'calendar'] })
    expect(added.order.slice(0, 3)).toEqual(['follows', 'now', 'usual'])
    expect(added.removed).toEqual(['range', 'last', 'rising', 'calendar'])
    const older = normalizePanelLayout({ order: ['chart', 'now', 'moments', 'clips', 'streams'], removed: ['clips'] })
    expect(older.order).toEqual(['follows', 'chart', 'now', 'moments', 'clips', 'streams', ...EXTRAS])
    expect(older.removed).toEqual(['clips', ...EXTRAS])
  })

  it('adding one puts it just below Stream activity, like any island (★2B)', () => {
    expect(addIsland(DEFAULT, 'rising').order.slice(0, 4)).toEqual(['follows', 'now', 'chart', 'rising'])
    expect(addIsland(DEFAULT, 'rising').removed).toEqual(['usual', 'range', 'last', 'calendar'])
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
    expect(removed).toEqual({ order: DEFAULT.order, removed: [...EXTRAS, 'moments'] })
    expect(restoreIsland(removed, 'moments')).toEqual(DEFAULT)
  })

  it('adds an island just below Stream activity, so the chart never moves down (★2B); Right now goes back on top', () => {
    const layout: PanelLayout = { order: ['now', 'chart', 'moments', 'clips', 'streams'], removed: ['streams'] }
    expect(addIsland(layout, 'streams')).toEqual({ order: ['now', 'chart', 'streams', 'moments', 'clips'], removed: [] })
    // Wherever the chart is, and whether or not Right now is on.
    const moved: PanelLayout = { order: ['moments', 'now', 'clips', 'chart', 'streams'], removed: ['now', 'streams'] }
    expect(addIsland(moved, 'streams')).toEqual({ order: ['moments', 'now', 'clips', 'chart', 'streams'], removed: ['now'] })
    expect(addIsland({ ...layout, removed: ['now', 'streams'] }, 'now')).toEqual({ order: ['now', 'chart', 'moments', 'clips', 'streams'], removed: ['streams'] })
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
        <span data-testid="extras">{arrange.extras.join()}</span>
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
    const extras = () => shell.querySelector('[data-testid="extras"]')?.textContent
    expect(extras()).toBe('')
    // Another tab removes Top clips: this panel follows.
    await emit({ order: DEFAULT.order, removed: ['clips', ...EXTRAS] })
    expect(state()).toBe('')
    expect(extras()).toBe('')
    // Other areas and keys are not the layout.
    await emit({ order: DEFAULT.order, removed: [] }, 'sync')
    expect(state()).toBe('')
    expect(extras()).toBe('')
    // Another tab adds Versus usual and Stream calendar: this panel draws them, in the saved order.
    await emit({ order: DEFAULT.order, removed: ['range', 'last', 'rising'] })
    expect(extras()).toBe('usual,calendar')
    // This tab's own two quick edits: the first one's echo arriving late never undoes the second.
    await act(async () => { (shell.querySelector('.pulse-bar-arrange') as HTMLButtonElement).click() })
    await act(async () => { await Promise.resolve() })
    const first: PanelLayout = { order: ['chart', 'now', 'moments', 'clips', 'streams', ...EXTRAS], removed: ['clips', ...EXTRAS] }
    const second: PanelLayout = { order: ['chart', 'moments', 'now', 'clips', 'streams', ...EXTRAS], removed: ['clips', ...EXTRAS] }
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
    await act(async () => { views.at(-1)!.onLayout({ order: [...DEFAULT.order], removed: [...EXTRAS] }) })
    await act(async () => { views.at(-1)!.onLayout(DEFAULT, 'save') })
    expect(set).not.toHaveBeenCalled()
    // Another tab removes Top clips, then puts it back: this panel follows both, nothing swallowed.
    const removed: PanelLayout = { order: DEFAULT.order, removed: ['clips', ...EXTRAS] }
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

  it('Done gives focus back to Arrange once edit mode is off the panel, even when a frame comes first', async () => {
    const view = vi.fn((_props: { onDone: (refocus: boolean) => void }) => null)
    globalThis.__pulseArrange = view as never
    // A busy tab can run the next frame before React has drawn the change. Arrange is hidden in edit mode, so it takes no focus then.
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => { frame(0); return 0 })
    try {
      await act(async () => reactRoot.render(<Panel key="again" />))
      shell = host.querySelector('.pulse-shell')!
      const arrange = shell.querySelector<HTMLButtonElement>('.pulse-bar-arrange')!
      await act(async () => { arrange.click() })
      const seen: (string | null | undefined)[] = []
      arrange.addEventListener('focus', () => seen.push(shell.querySelector('[data-testid="state"]')?.textContent))
      await act(async () => { view.mock.calls.at(-1)![0].onDone(true) })
      expect(seen).toEqual(['undefined'])
      expect(document.activeElement).toBe(arrange)
    } finally { vi.unstubAllGlobals() }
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

  /** Done's fade (EXIT_MS) runs out. */
  const fadeOut = () => act(async () => { await new Promise(done => setTimeout(done, EXIT_MS + 20)) })

  it('still ends editing on an Escape from inside the panel', async () => {
    const doneButton = shell.querySelector<HTMLButtonElement>('.pulse-ar-done')!
    doneButton.focus()
    const event = escape(doneButton)
    expect(event.defaultPrevented).toBe(true)
    await fadeOut()
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('and on an Escape with nothing focused, as after a hold', async () => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    escape(document.body)
    await fadeOut()
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('fades the bar and controls out (EXIT_MS) before edit mode ends, and a second Escape meanwhile does nothing more', async () => {
    shell.querySelector<HTMLButtonElement>('.pulse-ar-done')!.focus()
    escape(shell.querySelector('.pulse-ar-done')!)
    const bar = shell.querySelector('.pulse-ar-bar')!
    expect(bar.classList.contains('pulse-exit')).toBe(true)
    expect(bar.hasAttribute('inert')).toBe(true)
    expect(onDone).not.toHaveBeenCalled()
    escape(document.body)
    await fadeOut()
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('ends edit mode at once under reduced motion', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    try {
      ;(document.activeElement as HTMLElement | null)?.blur()
      escape(document.body)
      expect(onDone).toHaveBeenCalledTimes(1)
      expect(shell.querySelector('.pulse-ar-bar')?.classList.contains('pulse-exit')).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('the Add to panel sheet (★1B)', () => {
  let page: HTMLDivElement
  let shell: HTMLElement
  let shadow: ShadowRoot
  let view: Root
  const onLayout = vi.fn()
  const onTiles = vi.fn<(tiles: IslandTiles | null) => void>()
  const draw = (layout: PanelLayout) => act(async () => view.render(<PanelArrange shell={shell} layout={layout} defaults={DEFAULT} onLayout={onLayout} onTiles={onTiles} onDone={vi.fn()} grab={null} />))
  const wait = (ms: number) => act(async () => { await new Promise(done => setTimeout(done, ms)) })
  const sheet = () => shell.querySelector<HTMLElement>('[role="dialog"]')
  const tab = (from: Element, shiftKey = false) => from.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }))
  /** What the top hands over and draws: content/top-slot.js puts its gallery on the shelf. */
  let shelves: (TopShelf | null)[] = []

  beforeEach(() => {
    // Reduced motion: no slide to wait for, and jsdom has no Web Animations.
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    onLayout.mockReset()
    onTiles.mockReset()
    shelves = []
    page = document.createElement('div')
    const host = document.createElement('div')
    page.append(host)
    document.body.append(page)
    shadow = host.attachShadow({ mode: 'open' })
    shell = document.createElement('section')
    shell.className = 'pulse-shell'
    shell.innerHTML = '<button class="pulse-top-chg">Change top</button><div class="pulse-workspace"><section class="pulse-chart-island"><h3>Stream activity</h3></section><section class="pulse-moments-island"><h3>Top moments</h3></section></div><div class="pulse-action-bar"></div>'
    shell.addEventListener('pulse-ar-strip', event => {
      const shelf = (event as CustomEvent<TopShelf | null>).detail
      shelves.push(shelf)
      if (shelf) shelf.el.innerHTML = '<button>Wide</button><button tabindex="-1">Small</button><button>Emote tube</button>'
    })
    const mount = document.createElement('div')
    shadow.append(shell, mount)
    view = createRoot(mount)
  })

  afterEach(() => {
    act(() => view.unmount())
    page.remove()
    vi.unstubAllGlobals()
  })

  it('opens at Top strip when the top asks, also before it had loaded, and gets the top its shelf until it closes', async () => {
    // Asked while edit mode was still loading: only the mark on the panel is left.
    shell.setAttribute('data-ar-open', '')
    await draw({ order: DEFAULT.order, removed: [...EXTRAS] })
    await wait(80)
    expect(shell.hasAttribute('data-ar-open')).toBe(false)
    expect(sheet()!.getAttribute('aria-label')).toBe('Add to panel')
    // Its title is the first heading in it, an h2 over Top strip's h3. The cards are pictures, so their headings are not read out.
    expect([...sheet()!.querySelectorAll('h2, h3')].filter(head => !head.closest('[aria-hidden="true"]')).map(head => [head.tagName, head.textContent])).toEqual([['H2', 'Add to panel'], ['H3', 'Top strip 2 small or 1 wide']])
    // Asked for by the top, it opens on Top strip alone.
    expect(sheet()!.querySelector('.pulse-ar-chips [aria-pressed="true"]')!.textContent).toBe('Top strip')
    expect([...sheet()!.querySelectorAll<HTMLElement>('.pulse-ar-card')].every(card => card.hidden)).toBe(true)
    expect(shelves).toHaveLength(1)
    expect(shelves[0]!.el).toBe(sheet()!.querySelector('.pulse-ar-strip'))
    expect(shelves[0]!.portal).toBe(createPortal)
    // It opens on the top's widgets: focus is on the first one Tab reaches.
    expect(shadow.activeElement?.textContent).toBe('Wide')
    await act(async () => sheet()!.querySelector<HTMLElement>('.pulse-ar-close')!.click())
    expect(sheet()).toBeNull()
    expect(shelves.at(-1)).toBeNull()

    // Asked again with edit mode open: the top's Change top gets focus back when it closes.
    shell.querySelector<HTMLElement>('.pulse-top-chg')!.focus()
    await act(async () => {
      shell.setAttribute('data-ar-open', '')
      shell.dispatchEvent(new Event('pulse-ar-open'))
    })
    await wait(80)
    expect(sheet()).not.toBeNull()
    expect(shadow.activeElement?.textContent).toBe('Wide')
    await act(async () => sheet()!.querySelector<HTMLElement>('.pulse-ar-close')!.click())
    expect(shadow.activeElement).toBe(shell.querySelector('.pulse-top-chg'))
    // Without the mark, the event alone opens nothing.
    await act(async () => shell.dispatchEvent(new Event('pulse-ar-open')))
    expect(sheet()).toBeNull()
  })

  it('opens on every card from the bar\'s Add to panel: a box for each live tile, a picture for a removed island; Add puts it under the chart and stays open', async () => {
    const layout: PanelLayout = { order: DEFAULT.order, removed: [...EXTRAS, 'moments'] }
    await draw(layout)
    await wait(30)
    const addWidget = shell.querySelector<HTMLElement>('.pulse-ar-add-widget')!
    addWidget.focus()
    await act(async () => addWidget.click())
    await wait(80)
    expect([addWidget.textContent, addWidget.getAttribute('aria-label'), addWidget.getAttribute('aria-expanded')]).toEqual(['Add to panel', 'Add to panel', 'true'])
    const cards = [...sheet()!.querySelectorAll<HTMLElement>('.pulse-ar-card')]
    // Only what can be added; Will it last? only on battery power.
    const names = (list: HTMLElement[]) => list.map(card => card.querySelector('.pulse-ar-add')!.getAttribute('aria-label'))
    expect(names(cards)).toEqual(['Add Top moments', 'Add Versus usual', 'Add Chat range', 'Add Rising emotes', 'Add Stream calendar'])
    // An island that is drawn but off the panel shows a still copy of itself; the extras' boxes go to content/islands.js.
    expect(cards.filter(card => card.querySelector('.pulse-ar-copy'))).toEqual([cards[0]])
    const given = onTiles.mock.lastCall![0]!
    expect(given.portal).toBe(createPortal)
    expect(given.boxes.map(([id, box]) => [id, box === sheet()!.querySelector(`.pulse-ar-prev[data-k="${id}"]`), box.getAttribute('aria-hidden')]))
      .toEqual([['usual', true, 'true'], ['range', true, 'true'], ['rising', true, 'true'], ['calendar', true, 'true']])
    // One short line under each card; the rest is its button's hover text.
    expect(cards[1].querySelector<HTMLElement>('.pulse-ar-add')!.title).toContain("this channel's usual")
    expect(cards[1].querySelector('span')!.textContent).toBe('This stream against earlier ones')
    // The card in it is a picture: nothing in it can be pressed or reached by Tab.
    expect(cards.every(card => card.querySelector('.pulse-ar-prev')!.hasAttribute('inert'))).toBe(true)
    expect(shadow.activeElement).toBe(sheet()!.querySelector('[aria-label="Add Top moments"]'))
    // Tab stays in the sheet, around the top's widgets too (they are another tree's portal); a radio left out of Tab is skipped.
    const last = [...sheet()!.querySelectorAll<HTMLElement>('button:not([tabindex="-1"])')].at(-1)!
    expect(last.textContent).toBe('Emote tube')
    last.focus()
    tab(last)
    expect(shadow.activeElement).toBe(sheet()!.querySelector('.pulse-ar-close'))
    tab(shadow.activeElement!, true)
    expect(shadow.activeElement).toBe(last)
    // The filters show one kind each.
    const chip = (name: string) => act(async () => [...sheet()!.querySelectorAll<HTMLElement>('.pulse-ar-chips button')].find(el => el.textContent === name)!.click())
    expect([...sheet()!.querySelectorAll('.pulse-ar-chips button')].map(el => el.textContent)).toEqual(['All', 'Numbers', 'Chat', 'Emotes', 'Streams', 'Top strip'])
    await chip('Chat')
    expect(names(cards.filter(card => !card.hidden))).toEqual(['Add Top moments', 'Add Chat range'])
    expect(sheet()!.querySelector<HTMLElement>('.pulse-ar-top')!.hidden).toBe(true)
    await chip('All')

    // Add puts the card on and leaves the sheet open; pressed again it comes off.
    const press = () => act(async () => cards[0].querySelector<HTMLElement>('.pulse-ar-add')!.click())
    await press()
    await wait(60)
    const next = addIsland(layout, 'moments')
    expect(onLayout).toHaveBeenLastCalledWith(next, undefined)
    expect(next.order.slice(0, 4)).toEqual(['follows', 'now', 'chart', 'moments'])
    expect(shell.querySelector('.pulse-ar-live')!.textContent).toBe('Top moments added below Stream activity')
    await draw(next)
    expect(names([cards[0]])).toEqual(['Added Top moments'])
    expect(cards[0].querySelector('.pulse-ar-copy')).not.toBeNull()
    await press()
    expect(onLayout.mock.lastCall![0].removed).toContain('moments')
    await draw(onLayout.mock.lastCall![0])
    expect(names([cards[0]])).toEqual(['Add Top moments'])
    // Closed, the tiles stop, and what opened it gets focus back.
    await act(async () => sheet()!.querySelector<HTMLElement>('.pulse-ar-close')!.click())
    expect(onTiles).toHaveBeenLastCalledWith(null)
    expect(shadow.activeElement).toBe(addWidget)
  })
})
