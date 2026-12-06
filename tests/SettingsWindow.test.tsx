// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import { EXTENSION_RECONNECT_MESSAGE } from '../src/shared/backgroundResponse.ts'
import { COMMUNITY_LINKS, HELP_LINKS } from '../src/shared/portalLinks.ts'
import { SettingsWindow, type SettingsWindowChannel } from '../src/ui/settingsWindow/SettingsWindow.tsx'
import { SectionBody } from '../src/ui/settingsWindow/sections.tsx'
import { ROWS, SECTIONS, searchRows, type SectionId } from '../src/ui/settingsWindow/settingsIndex.ts'
import { usePulsePreferences } from '../src/ui/usePulsePreferences.ts'

// A connected tab by default: the health check answers.
vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async (message: { type: string }) => (message.type === 'HEALTH' ? { type: 'HEALTH', ok: true } : { ok: false })),
}))
// One test stands in an orphaned tab's health answer; the rest use the real hook.
const healthStub = vi.hoisted(() => ({ value: null as null | { health: null; checking: boolean; refresh: () => Promise<void>; error: string | null } }))
vi.mock('../src/ui/usePulseHealth.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/usePulseHealth.ts')>()
  return { ...actual, usePulseHealth: () => healthStub.value ?? actual.usePulseHealth() }
})
afterEach(() => { healthStub.value = null })
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// jsdom has no showModal() or close().
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})

const LIVE: SettingsWindowChannel = { login: 'xqc', displayName: 'xQc', isLive: true, surface: 'live_tracked' }

/** The window as first drawn; the stylesheet in front of it is left out. */
const drawn = (channel?: SettingsWindowChannel) => {
  const html = renderToStaticMarkup(<SettingsWindow open onClose={() => {}} channel={channel} />)
  return html.slice(html.indexOf('<dialog'))
}

function Section({ id }: { id: SectionId }) {
  const preferences = usePulsePreferences()
  return <SectionBody section={id} preferences={preferences} openOnPage={() => {}} opening={false} />
}
const section = (id: SectionId) => renderToStaticMarkup(<Section id={id} />)

describe('the Settings window (board settings-window ★B)', () => {
  it('renders nothing until it is first opened', () => {
    expect(renderToStaticMarkup(<SettingsWindow open={false} onClose={() => {}} />)).toBe('')
  })

  it('is one dialog with a title bar, a sidebar of six sections and two ways to the StreamPulse page', () => {
    const html = drawn(LIVE)
    expect(html).toMatch(/^<dialog id="pulse-sw" class="pulse-sw-layer" aria-labelledby="[^"]+" tabindex="-1"><div class="pulse-sw" data-sw-surface="twitch" data-overlay-settings-panel="true">/)
    expect(html).toContain('>StreamPulse settings</h2>')
    expect(html).toContain('data-settings-connection="true"')
    expect(html).toContain('Test</button>')
    expect(html).toContain('aria-label="Close settings"')
    expect(html).toContain('aria-label="Search settings"')
    const tabs = [...html.matchAll(/data-sw-section="([a-z]+)"/g)].map(match => match[1])
    expect(tabs).toEqual(['panel', 'chart', 'watch', 'chat', 'privacy', 'updates'])
    expect(html).toContain('aria-selected="true" aria-controls=')
    expect(html).toContain('>On the StreamPulse page</p>')
    const pages = [...html.matchAll(/data-settings-host-cta="([a-z-]+)"/g)].map(match => match[1])
    expect(pages).toEqual(['supporter', 'moments'])
    expect(html).toContain('>Account &amp; Supporter<svg')
    expect(html).toContain('>My Moments<svg')
  })

  it('wears the StreamPulse Peak in its title bar, drawn as the toolbar icon and brand-peak.svg draw it', () => {
    const brand = readFileSync(resolve(process.cwd(), 'store/cws/source/brand-peak.svg'), 'utf8')
    const peak = brand.match(/\sd="([^"]+)"/)![1].replace(/\s+(?=[A-Za-z])/g, '')
    const mark = drawn(LIVE).match(/<span class="pulse-sw-mark" aria-hidden="true">(.*?)<\/span>/)![1]
    expect(mark).toContain('viewBox="0 0 64 64"')
    expect(mark).toContain('<rect width="64" height="64" rx="14"></rect>')
    expect(mark.match(/<path d="([^"]+)"/)![1]).toBe(peak)
  })

  it('opens on Panel: placement, the dock switch, accent, the panel title and Reset', () => {
    const html = drawn(LIVE)
    const page = html.slice(html.indexOf('role="tabpanel"'))
    expect(page).toContain('>Panel</h3>')
    expect(page).toContain('Where Pulse sits and how it looks.')
    for (const kind of ['data-kind="placement"', 'data-kind="accent"']) expect(page, kind).toContain(kind)
    for (const row of ['placement', 'dock', 'accent', 'title', 'reset']) expect(page, row).toContain(`data-sw-row="${row}"`)
    expect(page).toContain(ROWS.dock.label)
    expect(page).toContain('>Reset look and layout</button>')
    // C1: Density is gone; everyone gets the Comfortable panel.
    expect(page).not.toContain('data-kind="density"')
  })

  it('shows no Supporter ad and never states a price or a membership claim', () => {
    const html = drawn(LIVE)
    for (const forbidden of ['Pulse Supporter', 'Explore Supporter', 'Manage Supporter', 'pulse-supporter-stage', '<img', '4.99', '$', 'per month', '/month', 'Become a Supporter', 'Subscribe', 'Upgrade']) {
      expect(html, `window must not contain ${forbidden}`).not.toContain(forbidden)
    }
  })

  it('links out from Panel only to the status page, as a plain link', () => {
    for (const match of drawn(LIVE).matchAll(/<a [^>]*>/g)) {
      expect(match[0]).toBe('<a class="pulse-link-btn" href="https://streampulse.stream/status" target="_blank" rel="noopener noreferrer">')
    }
  })

  it('offers only Reload page once the tab has lost the extension', () => {
    healthStub.value = { health: null, checking: false, refresh: async () => {}, error: EXTENSION_RECONNECT_MESSAGE }
    const html = drawn(LIVE)
    expect(html).toContain('Extension disconnected')
    expect(html).toContain('The extension was updated or reloaded. Reload this page to reconnect.')
    // Focusing it also reads the status line ("Extension disconnected").
    const described = html.match(/<button type="button" class="pulse-quiet-btn" data-sw-reload="true" aria-describedby="([^"]+)">Reload page<\/button>/)
    expect(described).not.toBeNull()
    expect(html).toContain(`<span id="${described![1]}" role="status" data-api-status="unreachable"`)
    for (const gone of ['Test</button>', 'aria-label="Search settings"', 'data-sw-section', 'type="checkbox"', 'data-settings-host-cta', 'href=']) {
      expect(html, gone).not.toContain(gone)
    }
  })
})

describe('the Settings window when the tab loses the extension', () => {
  it('moves focus to Reload page, since the control the user pressed is gone', async () => {
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.2' }), getURL: (path: string) => path },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    // Connected first (the same stub throughout, so the hooks stay in order), then the tab is orphaned.
    healthStub.value = { health: { ok: true } as never, checking: false, refresh: async () => {}, error: null }
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    await act(async () => { root.render(<SettingsWindow open onClose={() => {}} channel={LIVE} />) })
    expect(node.querySelector('[data-sw-reload]')).toBeNull()
    expect(node.textContent).toContain('Stream live')
    healthStub.value = { health: null, checking: false, refresh: async () => {}, error: EXTENSION_RECONNECT_MESSAGE }
    await act(async () => { root.render(<SettingsWindow open onClose={() => {}} channel={{ ...LIVE }} />) })
    expect(document.activeElement).toBe(node.querySelector('[data-sw-reload]'))
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })
})

describe('the Settings window’s sections', () => {
  it('Chart: colours, style and weight, three switches, today’s look by default', () => {
    const html = section('chart')
    for (const label of ['aria-label="Chart colours"', 'aria-label="Chart style"', 'aria-label="Line weight"', 'Today', 'Cash', 'Signal', 'Colorblind', 'Mono', 'Custom', 'Areas', 'Bars', 'Lines + bars', 'Thin', 'Bold', 'Dim after the pointer', 'Live game line', 'Guide lines']) {
      expect(html, label).toContain(label)
    }
    // Custom's pickers show only once Custom is picked; Reset lives on Panel.
    expect(html).not.toContain('type="color"')
    expect(html).not.toContain('Back to today’s look')
  })

  it('While you watch: live updates and the replay jump flag', () => {
    const html = section('watch')
    for (const id of ['autoUpdate', 'vodPin'] as const) {
      expect(html).toContain(ROWS[id].label)
      expect(html).toContain(ROWS[id].hint)
    }
  })

  it('Chat: the effects switch with its lesson folded under Show me how', async () => {
    // Drawn in the page, not on a server: the lesson's sample line is laid out in an effect.
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', { storage: { sync: storage, local: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } } })
    const node = document.body.appendChild(document.createElement('div'))
    const root = createRoot(node)
    try {
      await act(async () => { root.render(<Section id="chat" />) })
      expect(node.textContent).toContain(ROWS.chatEffects.label)
      const lesson = node.querySelector('details.pulse-settings-fx-disclosure[data-chat-effects-tutorial-slot]')!
      expect(lesson.hasAttribute('open')).toBe(false)
      expect(lesson.querySelector('summary')!.textContent).toContain('Show me how')
      expect(lesson.querySelector('[data-chat-effects-sample] .pulse-fx-line')).not.toBeNull()
    } finally {
      act(() => root.unmount())
      node.remove()
      vi.unstubAllGlobals()
    }
  })

  it('Privacy & data: Moment pictures here, the rest on the StreamPulse page', () => {
    const html = section('privacy')
    expect(html).toContain(ROWS.momentPictures.hint)
    expect(html).toContain('>On the StreamPulse page</p>')
    expect(html).toContain('data-sw-row="keptData" data-settings-host-cta="privacy"')
    expect(html).toContain('data-sw-row="history" data-settings-host-cta="moments-storage"')
  })

  it('Updates & help: the version, three web links in a new tab and two page rows', () => {
    const html = section('updates')
    expect(html).toContain('data-sw-row="version"')
    for (const [id, href] of [['help', HELP_LINKS.help], ['discord', COMMUNITY_LINKS.discord], ['feedback', COMMUNITY_LINKS.feedback]] as const) {
      expect(html, id).toContain(`<a class="pulse-sw-row" data-sw-row="${id}" href="${href}" target="_blank" rel="noopener noreferrer" aria-labelledby=`)
    }
    expect(html).toContain('data-sw-row="inTheWorks" data-settings-host-cta="updates"')
    expect(html).toContain('data-sw-row="releaseNotes" data-settings-host-cta="updates"')
  })
})

describe('Settings search', () => {
  it('matches every word against labels, hints and hidden terms, in the window’s order', () => {
    expect(searchRows('')).toEqual([])
    expect(searchRows('   ')).toEqual([])
    expect(searchRows('guide')).toEqual(['grid'])
    expect(searchRows('Colour')).toContain('colours')
    expect(searchRows('vod')).toEqual(['vodPin'])
    // No Twitch sign-in in this build, so nothing answers to it.
    expect(searchRows('twitch login')).toEqual([])
    expect(searchRows('chart look')).toEqual(['reset'])
    expect(searchRows('zzz')).toEqual([])
  })

  it('names a section for every row, or opens a page for those without one', () => {
    const ids = new Set(SECTIONS.map(item => item.id))
    for (const [id, row] of Object.entries(ROWS)) {
      if (row.section) expect(ids.has(row.section), id).toBe(true)
      else expect('opens' in row && row.opens, id).toBeTruthy()
    }
  })
})

describe('the Settings window at work', () => {
  let node: HTMLDivElement
  let root: Root
  let onClose: ReturnType<typeof vi.fn>

  beforeEach(async () => {
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.2' }), getURL: (path: string) => path },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    onClose = vi.fn()
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
    await act(async () => { root.render(<SettingsWindow open onClose={onClose} channel={LIVE} />) })
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })

  const selected = () => node.querySelector('[role="tab"][aria-selected="true"]')!.getAttribute('data-sw-section')
  const key = (target: Element, value: string) => act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true })) })
  const search = () => node.querySelector<HTMLInputElement>('input[aria-label="Search settings"]')!
  async function type(value: string) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search(), value)
      search().dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('opens modal on Panel with the Panel tab focused', () => {
    expect(node.querySelector('#pulse-sw')!.hasAttribute('open')).toBe(true)
    expect(selected()).toBe('panel')
    expect(document.activeElement).toBe(node.querySelector('[data-sw-section="panel"]'))
  })

  it('moves between sections with the arrow keys, Home and End', async () => {
    const tab = () => node.querySelector('[role="tab"][aria-selected="true"]')!
    await key(tab(), 'ArrowDown')
    expect(selected()).toBe('chart')
    expect(node.querySelector('[role="tabpanel"] h3')!.textContent).toBe('Chart')
    await key(tab(), 'End')
    expect(selected()).toBe('updates')
    await key(tab(), 'ArrowDown')
    expect(selected()).toBe('panel')
    await key(tab(), 'ArrowUp')
    expect(selected()).toBe('updates')
    await key(tab(), 'Home')
    expect(selected()).toBe('panel')
    expect(document.activeElement).toBe(tab())
  })

  it('search lists matches; Enter opens the first one’s section with its row lit', async () => {
    await type('guide')
    expect(node.querySelector('[role="tablist"]')).toBeNull()
    expect([...node.querySelectorAll('.pulse-sw-hit span')].map(hit => hit.textContent)).toEqual(['Guide lines'])
    await key(search(), 'Enter')
    expect(search().value).toBe('')
    expect(selected()).toBe('chart')
    expect(node.querySelector('[data-sw-row="grid"]')!.hasAttribute('data-found')).toBe(true)
    expect(document.activeElement).toBe(node.querySelector('[data-sw-row="grid"] input'))
  })

  it('a hit spent on a section left behind never pulls focus out of the tabs later', async () => {
    await type('guide')
    await key(search(), 'Enter')
    expect(selected()).toBe('chart')
    const tab = () => node.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!
    act(() => tab().focus())
    await key(tab(), 'ArrowUp')
    await key(tab(), 'ArrowDown')
    expect(selected()).toBe('chart')
    expect(node.querySelector('[data-sw-row="grid"]')!.hasAttribute('data-found')).toBe(false)
    expect(document.activeElement).toBe(tab())
  })

  it('a found row with no control of its own gives focus to the page, never to nothing', async () => {
    await type('changelog')
    const hit = node.querySelector<HTMLButtonElement>('.pulse-sw-hit')!
    expect(hit.textContent).toContain('What’s new')
    act(() => hit.focus())
    await act(async () => { hit.click() })
    expect(selected()).toBe('updates')
    expect(document.activeElement).toBe(node.querySelector('[role="tabpanel"]'))
  })

  it('a found switch still loading its saved value takes focus once it loads', async () => {
    await type('chat effects')
    expect([...node.querySelectorAll('.pulse-sw-hit span')].map(hit => hit.textContent)).toEqual([ROWS.chatEffects.label])
    await key(search(), 'Enter')
    expect(selected()).toBe('chat')
    const control = node.querySelector<HTMLInputElement>('[data-sw-row="chatEffects"] input')!
    expect(control.disabled).toBe(false)
    expect(document.activeElement).toBe(control)
  })

  it('Panel’s Undo stays through a visit to another section', async () => {
    const reset = [...node.querySelectorAll<HTMLButtonElement>('[data-sw-row="reset"] button')].find(button => button.textContent === ROWS.reset.label)!
    await act(async () => { reset.click(); await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(node.querySelector('.pulse-settings-undo-pill')?.textContent).toContain('Look and layout reset')
    const tab = () => node.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!
    await key(tab(), 'ArrowDown')
    expect(selected()).toBe('chart')
    expect(node.querySelector('.pulse-settings-undo-pill')).toBeNull()
    await key(tab(), 'ArrowUp')
    expect(selected()).toBe('panel')
    expect(node.querySelector('.pulse-settings-undo-pill')?.textContent).toContain('Look and layout reset')
  })

  it('shows a live stream with updates paused in the muted tone, not green', async () => {
    const dot = () => node.querySelector('.pulse-settings-status-dot')!.getAttribute('data-tone')
    expect(node.textContent).toContain('updates on')
    expect(dot()).toBe('ok')
    const tab = () => node.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!
    await key(tab(), 'ArrowDown')
    await key(tab(), 'ArrowDown')
    expect(selected()).toBe('watch')
    // The background takes the change this once.
    vi.mocked(sendBackgroundMessage).mockImplementationOnce(async () => ({ ok: true }) as never)
    await act(async () => { node.querySelector<HTMLInputElement>('[data-sw-row="autoUpdate"] input')!.click(); await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(node.textContent).toContain('updates paused')
    expect(dot()).toBe('idle')
  })

  it('says so when nothing matches, and the first Esc empties the search without closing', async () => {
    await type('zzz')
    expect(node.textContent).toContain('No setting matches.')
    await key(search(), 'Escape')
    expect(search().value).toBe('')
    expect(node.querySelector('[role="tablist"]')).not.toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('the close button and the dialog’s cancel both ask Pulse to close it', async () => {
    await act(async () => { node.querySelector<HTMLButtonElement>('button[aria-label="Close settings"]')!.click() })
    expect(onClose).toHaveBeenCalledTimes(1)
    await act(async () => { node.querySelector('#pulse-sw')!.dispatchEvent(new Event('cancel', { cancelable: true })) })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('My Moments as a tab of the window (board settings-roomy, A-lite)', () => {
  let node: HTMLDivElement
  let root: Root
  let onClose: ReturnType<typeof vi.fn>
  const FRAMED = { version: '0.2.2', web_accessible_resources: [{ resources: ['window-frame/index.html'], matches: ['https://www.twitch.tv/*'], use_dynamic_url: true }] }

  async function mount(allMoments?: boolean) {
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => FRAMED, getURL: (path: string) => `chrome-extension://dynamic/${path}` },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    onClose = vi.fn()
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
    await act(async () => { root.render(<SettingsWindow open onClose={onClose} channel={LIVE} allMoments={allMoments} />) })
  }
  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })

  const selected = () => node.querySelector('[role="tab"][aria-selected="true"]')!.getAttribute('data-sw-section')
  const frame = () => node.querySelector<HTMLIFrameElement>('[role="tabpanel"] iframe.pulse-sw-frame')
  const click = (target: Element) => act(async () => { (target as HTMLElement).click() })

  it('comes after the gap, and only Account & Supporter stays on the StreamPulse page', async () => {
    await mount()
    expect([...node.querySelectorAll('[role="tab"]')].map(tab => tab.getAttribute('data-sw-section'))).toEqual(['panel', 'chart', 'watch', 'chat', 'privacy', 'updates', 'moments'])
    expect(node.querySelector('[data-sw-section="moments"]')!.className).toContain('pulse-sw-nav-gap')
    expect([...node.querySelectorAll('[data-settings-host-cta]')].map(cta => cta.getAttribute('data-settings-host-cta'))).toEqual(['supporter'])
    expect(frame()).toBeNull()
  })

  it('fills the pane with our framed page, on the window’s channel', async () => {
    await mount()
    await click(node.querySelector('[data-sw-section="moments"]')!)
    expect(selected()).toBe('moments')
    expect(frame()!.getAttribute('src')).toBe('chrome-extension://dynamic/window-frame/index.html#this:xqc')
    expect(frame()!.getAttribute('allow')).toBe('clipboard-write')
    expect(frame()!.title).toBe('My Moments')
    expect(node.querySelector('[role="tabpanel"]')!.hasAttribute('data-sw-framed')).toBe(true)
    expect(node.querySelector('[role="tabpanel"]')!.getAttribute('aria-label')).toBe('My Moments')
    await click(node.querySelector('[data-sw-section="chat"]')!)
    expect(frame()).toBeNull()
    expect(node.querySelector('[role="tabpanel"]')!.hasAttribute('data-sw-framed')).toBe(false)
  })

  it('still draws after an extension update, when the old tab’s chrome.runtime throws', async () => {
    await mount()
    const runtime = (globalThis as unknown as { chrome: { runtime: { getURL: (path: string) => string } } }).chrome.runtime
    runtime.getURL = () => { throw new Error('Extension context invalidated.') }
    await click(node.querySelector('[data-sw-section="moments"]')!)
    expect(selected()).toBe('moments')
    expect(frame()!.getAttribute('src')).toBe('chrome-extension://dynamic/window-frame/index.html#this:xqc')
  })

  it('the panel’s All channels opens it on every channel; the gear opens on Panel again', async () => {
    await mount(true)
    expect(selected()).toBe('moments')
    expect(frame()!.getAttribute('src')).toBe('chrome-extension://dynamic/window-frame/index.html#all:xqc')
    await act(async () => { root.render(<SettingsWindow open={false} onClose={onClose} channel={LIVE} />) })
    await act(async () => { root.render(<SettingsWindow open onClose={onClose} channel={LIVE} />) })
    expect(selected()).toBe('panel')
  })

  it('closes on the frame’s Escape, and only for that frame at the extension’s origin', async () => {
    await mount()
    await click(node.querySelector('[data-sw-section="moments"]')!)
    const from = frame()!.contentWindow!
    const post = (init: MessageEventInit) => act(async () => { window.dispatchEvent(new MessageEvent('message', init)) })
    await post({ data: 'streampulse-window-frame-close', origin: 'https://www.twitch.tv', source: from })
    await post({ data: 'streampulse-window-frame-close', origin: 'chrome-extension://test', source: window })
    await post({ data: 'close', origin: 'chrome-extension://test', source: from })
    expect(onClose).not.toHaveBeenCalled()
    await post({ data: 'streampulse-window-frame-close', origin: 'chrome-extension://test', source: from })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('search finds it as a tab, and Privacy’s History row opens it', async () => {
    await mount()
    const search = node.querySelector<HTMLInputElement>('input[aria-label="Search settings"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'bookmarks')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const hit = [...node.querySelectorAll<HTMLButtonElement>('.pulse-sw-hit')].find(button => button.textContent?.startsWith('My Moments'))!
    expect(hit.querySelector('small')).toBeNull()
    await click(hit)
    expect(selected()).toBe('moments')
    await click(node.querySelector('[data-sw-section="privacy"]')!)
    const history = node.querySelector<HTMLButtonElement>('[data-sw-row="history"]')!
    expect(history.hasAttribute('data-settings-host-cta')).toBe(false)
    expect(history.textContent).toContain('in My Moments')
    await click(history)
    expect(selected()).toBe('moments')
  })
})

describe('Supporter as the window’s first tab (board supporter-door 2A, 3A)', () => {
  let node: HTMLDivElement
  let root: Root
  let onClose: ReturnType<typeof vi.fn>
  const BOTH = { version: '0.2.2', web_accessible_resources: [{ resources: ['window-frame/index.html', 'window-frame/supporter.html'], matches: ['https://www.twitch.tv/*'], use_dynamic_url: true }] }

  async function mount(props: { supporter?: boolean; member?: boolean } = {}) {
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => BOTH, getURL: (path: string) => `chrome-extension://dynamic/${path}` },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    onClose = vi.fn()
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
    await act(async () => { root.render(<SettingsWindow open onClose={onClose} channel={LIVE} {...props} />) })
  }
  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })

  const selected = () => node.querySelector('[role="tab"][aria-selected="true"]')!.getAttribute('data-sw-section')
  const frame = () => node.querySelector<HTMLIFrameElement>('[role="tabpanel"] iframe.pulse-sw-frame')

  it('comes first, before a gap, with the crest; the gear still opens on Panel', async () => {
    await mount()
    const tabs = [...node.querySelectorAll('[role="tab"]')]
    expect(tabs.map(tab => tab.getAttribute('data-sw-section'))).toEqual(['supporter', 'panel', 'chart', 'watch', 'chat', 'privacy', 'updates', 'moments'])
    expect(tabs[0]!.textContent).toBe('Supporter')
    expect(tabs[0]!.querySelector('svg.pulse-crest')).not.toBeNull()
    expect(tabs[1]!.className).toContain('pulse-sw-nav-gap')
    expect(tabs[7]!.className).toContain('pulse-sw-nav-gap')
    expect(tabs[0]!.className).not.toContain('pulse-sw-nav-gap')
    expect(selected()).toBe('panel')
    expect(frame()).toBeNull()
  })

  it('reads Your look for a Supporter', async () => {
    await mount({ member: true })
    expect(node.querySelector('[data-sw-section="supporter"]')!.textContent).toBe('Your look')
  })

  it('the chip or the popup opens it on our framed Supporter page; the gear opens on Panel again', async () => {
    await mount({ supporter: true })
    expect(selected()).toBe('supporter')
    expect(frame()!.getAttribute('src')).toBe('chrome-extension://dynamic/window-frame/supporter.html')
    expect(frame()!.title).toBe('Supporter')
    expect(frame()!.hasAttribute('allow')).toBe(false)
    expect(node.querySelector('[role="tabpanel"]')!.hasAttribute('data-sw-framed')).toBe(true)
    await act(async () => { root.render(<SettingsWindow open={false} onClose={onClose} channel={LIVE} />) })
    await act(async () => { root.render(<SettingsWindow open onClose={onClose} channel={LIVE} />) })
    expect(selected()).toBe('panel')
  })

  it('closes on the Supporter frame’s Escape, and only from that frame', async () => {
    await mount({ supporter: true })
    const from = frame()!.contentWindow!
    const post = (init: MessageEventInit) => act(async () => { window.dispatchEvent(new MessageEvent('message', init)) })
    await post({ data: 'streampulse-window-frame-close', origin: 'https://www.twitch.tv', source: from })
    await post({ data: 'streampulse-window-frame-close', origin: 'chrome-extension://test', source: window })
    expect(onClose).not.toHaveBeenCalled()
    await post({ data: 'streampulse-window-frame-close', origin: 'chrome-extension://test', source: from })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('beside the panel (board settings-roomy ★1B, ★2A)', () => {
  let node: HTMLDivElement
  let root: Root
  let panel: HTMLElement

  beforeEach(async () => {
    node = document.createElement('div')
    panel = document.createElement('section')
    document.body.append(node, panel)
    // jsdom's window is 1024 x 768; the panel stands in the chat column on the right.
    panel.getBoundingClientRect = () => ({ left: 684, top: 50, width: 340, height: 700, right: 1024, bottom: 750, x: 684, y: 50, toJSON: () => ({}) })
    root = createRoot(node)
    await act(async () => { root.render(<SettingsWindow open onClose={() => {}} channel={LIVE} anchor={panel} />) })
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    panel.remove()
  })

  it('sits beside the panel, with a hole in the dim where the panel is', () => {
    const win = node.querySelector<HTMLElement>('#pulse-sw > .pulse-sw')!
    expect(win.dataset.swSurface).toBe('twitch')
    expect([win.style.left, win.style.top, win.style.width, win.style.height]).toEqual(['16px', '62px', '656px', '676px'])
    expect(node.querySelector('#pulse-sw')!.getAttribute('data-sw-side')).toBe('left')
    const spot = node.querySelector<HTMLElement>('.pulse-sw-spot')!
    expect([spot.style.left, spot.style.top, spot.style.width, spot.style.height]).toEqual(['684px', '50px', '340px', '700px'])
  })

  it('lights the panel on Panel and Chart, and says changes show there; elsewhere it stays dimmed', async () => {
    const lit = () => node.querySelector('.pulse-sw-spot')!.hasAttribute('data-lit')
    const pill = () => node.querySelector('.pulse-sw-onpanel')?.textContent ?? null
    expect(lit()).toBe(true)
    expect(pill()).toBe('Changes show on your panel')
    await act(async () => { node.querySelector<HTMLButtonElement>('[data-sw-section="chart"]')!.click() })
    expect(lit()).toBe(true)
    await act(async () => { node.querySelector<HTMLButtonElement>('[data-sw-section="watch"]')!.click() })
    expect(lit()).toBe(false)
    expect(pill()).toBeNull()
  })

  it('rings the lit panel for a change the viewer makes, however slow, and not for a card that loads picked', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(10_000)
    const animate = vi.fn()
    const spot = node.querySelector<HTMLElement>('.pulse-sw-spot')!
    Object.defineProperty(spot, 'animate', { configurable: true, value: animate })
    const body = node.querySelector<HTMLElement>('.pulse-sw-page')!
    // A card that turns picked with no press or key just before: quiet.
    const card = document.createElement('button')
    body.append(card)
    await act(async () => { card.setAttribute('aria-checked', 'true') })
    expect(animate).not.toHaveBeenCalled()
    // A native change, long after the press (a colour picker): one ring.
    await act(async () => { body.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(animate).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })

  it('moves with the panel when the page scrolls it', async () => {
    panel.getBoundingClientRect = () => ({ left: 684, top: 20, width: 340, height: 700, right: 1024, bottom: 720, x: 684, y: 20, toJSON: () => ({}) })
    await act(async () => {
      document.dispatchEvent(new Event('scroll'))
      await new Promise(resolve => requestAnimationFrame(() => resolve(null)))
    })
    expect(node.querySelector<HTMLElement>('.pulse-sw-spot')!.style.top).toBe('20px')
  })

  it('sits centred, with no hole, when the panel is not drawn', async () => {
    panel.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) })
    await act(async () => { window.dispatchEvent(new Event('resize')) })
    expect(node.querySelector('.pulse-sw-spot')).toBeNull()
    expect(node.querySelector('#pulse-sw')!.hasAttribute('data-sw-side')).toBe(false)
    expect(node.querySelector('.pulse-sw-onpanel')).toBeNull()
  })
})
