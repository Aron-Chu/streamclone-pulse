// @vitest-environment jsdom
import { SETTINGS_WINDOW_CSS } from '../src/ui/settingsWindow/settingsWindowCss.ts'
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
    expect(html).toMatch(/^<dialog id="pulse-sw" class="pulse-sw-layer" aria-labelledby="[^"]+" tabindex="-1"><div class="pulse-sw" lang="en" data-sw-surface="twitch" data-overlay-settings-panel="true">/)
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

  it('uses the same Chorus paths and colors as the README and toolbar', () => {
    const brand = readFileSync(resolve(process.cwd(), 'docs/readme/chorus.svg'), 'utf8')
    const html = drawn(LIVE)
    expect(html).toContain('class="pulse-sw-mark" aria-hidden="true"')
    const css = SETTINGS_WINDOW_CSS.match(/\.pulse-sw-mark \{[^}]+/)![0]
    const paths = [...brand.matchAll(/\sd="([^"]+)"/g)]
    expect(paths).toHaveLength(2)
    for (const [, path] of paths) expect(css).toContain(path)
    for (const color of ['050608', '2dd4bf', 'd0ff54']) {
      expect(brand).toContain('#' + color)
      expect(css).toContain('%23' + color)
    }
  })

  it('opens on Panel: placement, the dock switch, accent, the panel title and Reset', () => {
    const html = drawn(LIVE)
    const page = html.slice(html.indexOf('role="tabpanel"'))
    expect(page).toContain('>Panel</h3>')
    expect(page).toContain('Where Pulse sits and how it looks.')
    for (const kind of ['data-kind="placement"', 'data-kind="accent"']) expect(page, kind).toContain(kind)
    for (const row of ['placement', 'dock', 'accent', 'glass', 'title', 'reset']) expect(page, row).toContain(`data-sw-row="${row}"`)
    expect(page).toContain(ROWS.dock.label)
    expect(page).toContain('>Reset look and layout</button>')
    // C1: Density is gone; everyone gets the Comfortable panel. (Islands, ★G1, borrows the same two-part picker.)
    expect(page).not.toContain('aria-label="Density"')
    expect(page).not.toMatch(/>(Compact|Comfortable)</)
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

  it('While you watch: live updates, the replay jump flag, While you were away and the chanting line', () => {
    const html = section('watch')
    for (const id of ['autoUpdate', 'vodPin', 'away', 'chant'] as const) {
      expect(html).toContain(ROWS[id].label)
      expect(html).toContain(ROWS[id].hint)
    }
    expect(html).toContain('data-sw-row="away"')
    expect(html).toContain('data-sw-row="chant"')
  })

  it('While you were away: on unless switched off, kept in sync storage', async () => {
    const store: Record<string, unknown> = {}
    const storage = { get: vi.fn(async (key: string) => ({ [key]: store[key] })), set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(store, items) }) }
    vi.stubGlobal('chrome', { storage: { sync: storage, local: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } } })
    const node = document.body.appendChild(document.createElement('div'))
    const root = createRoot(node)
    try {
      await act(async () => { root.render(<Section id="watch" />) })
      const toggle = node.querySelector<HTMLInputElement>('[data-sw-row="away"] input')!
      expect(toggle.checked).toBe(true)
      await act(async () => { toggle.click() })
      expect(store).toEqual({ awayLineEnabled: false })
    } finally {
      act(() => root.unmount())
      node.remove()
      vi.unstubAllGlobals()
    }
  })

  it('Chat’s chanting line (★H1): off stays off, and turning it on is kept in sync storage', async () => {
    const store: Record<string, unknown> = { chantLineEnabled: false }
    const storage = { get: vi.fn(async (key: string) => ({ [key]: store[key] })), set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(store, items) }) }
    vi.stubGlobal('chrome', { storage: { sync: storage, local: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } } })
    const node = document.body.appendChild(document.createElement('div'))
    const root = createRoot(node)
    try {
      await act(async () => { root.render(<Section id="watch" />) })
      const toggle = node.querySelector<HTMLInputElement>('[data-sw-row="chant"] input')!
      expect(toggle.checked).toBe(false)
      await act(async () => { toggle.click() })
      expect(store).toEqual({ chantLineEnabled: true })
    } finally {
      act(() => root.unmount())
      node.remove()
      vi.unstubAllGlobals()
    }
  })

  it('Privacy & data: Twitch follows shows only once connected, and Disconnect asks the worker', async () => {
    const local: Record<string, unknown> = {}
    const storage = { get: vi.fn(async (key: string) => ({ [key]: local[key] })), set: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', { storage: { sync: storage, local: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } } })
    const node = document.body.appendChild(document.createElement('div'))
    const root = createRoot(node)
    try {
      await act(async () => { root.render(<Section id="privacy" />) })
      expect(node.querySelector('[data-sw-row="follows"]')).toBeNull()
      act(() => root.unmount())
      local.twitchFollowsState = 'on'
      const again = createRoot(node)
      await act(async () => { again.render(<Section id="privacy" />) })
      const row = node.querySelector('[data-sw-row="follows"]')!
      expect(row.textContent).toBe('Twitch followsYour streamers shows your live follows. The token stays in this browser.Disconnect')
      await act(async () => { row.querySelector('button')!.click() })
      expect(sendBackgroundMessage).toHaveBeenCalledWith({ type: 'TWITCH_FOLLOWS', action: 'disconnect' })
      act(() => again.unmount())
      local.twitchFollowsState = 'ended'
      const ended = createRoot(node)
      await act(async () => { ended.render(<Section id="privacy" />) })
      expect(node.querySelector('[data-sw-row="follows"]')!.textContent).toContain('Twitch ended the connection. Reconnect from Your streamers.')
      act(() => ended.unmount())
    } finally {
      node.remove()
      vi.unstubAllGlobals()
    }
  })

  it('Chat: All, Colours only or Off, with the lesson folded under Show me how', async () => {
    // Drawn in the page, not on a server: the lesson's sample line is laid out in an effect.
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', { storage: { sync: storage, local: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } } })
    const node = document.body.appendChild(document.createElement('div'))
    const root = createRoot(node)
    try {
      await act(async () => { root.render(<Section id="chat" />) })
      expect(node.textContent).toContain(ROWS.chatEffects.label)
      const group = node.querySelector(`[role="radiogroup"][aria-label="${ROWS.chatEffects.label}"]`)!
      const options = () => [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
      expect(options().map(option => `${option.textContent}${option.getAttribute('aria-checked') === 'true' ? ' ✓' : ''}`)).toEqual(['All ✓', 'Colours only', 'Off'])
      await act(async () => { options()[1]!.click() })
      expect(storage.set).toHaveBeenLastCalledWith({ chatEffectsEnabled: 'colours' })
      expect(options()[1]!.getAttribute('aria-checked')).toBe('true')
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

  it('Updates & help: the version, four web links in a new tab and two page rows', () => {
    const html = section('updates')
    expect(html).toContain('data-sw-row="version"')
    expect(html).toContain('data-sw-row="feedback"')
    expect(searchRows('status')).toContain('serviceStatus')
    for (const [id, href] of [['help', HELP_LINKS.help], ['discord', COMMUNITY_LINKS.discord], ['serviceStatus', HELP_LINKS.status], ['github', 'https://github.com/Aron-Chu/streamclone-pulse']] as const) {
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
    expect(searchRows('GitHub')).toEqual(['github'])
    expect(searchRows('source code', true)).toEqual(['github'])
    expect(searchRows('repo')).toContain('github')
    expect(searchRows('guide')).toEqual(['grid'])
    expect(searchRows('Colour')).toContain('colours')
    expect(searchRows('vod')).toEqual(['vodPin'])
    // No Twitch sign-in in this build, so nothing answers to it.
    expect(searchRows('twitch login')).toEqual([])
    expect(searchRows('chart look')).toEqual(['colours'])
    expect(searchRows('chart')[0]).toBe('colours')
    expect(searchRows('chart')).not.toContain('reset')
    expect(searchRows('chart weight')).toEqual(['weight'])
    expect(searchRows('reset')).toEqual(['reset'])
    expect(searchRows('chat')[0]).toBe('chatEffects')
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

  it('a found setting still loading its saved value takes focus once it loads', async () => {
    await type('chat effects')
    expect([...node.querySelectorAll('.pulse-sw-hit span')].map(hit => hit.textContent)).toEqual([ROWS.chatEffects.label])
    await key(search(), 'Enter')
    expect(selected()).toBe('chat')
    // The saved choice (All when nothing is saved) takes it, not whichever option comes first.
    const control = node.querySelector<HTMLButtonElement>('[data-sw-row="chatEffects"] [role="radio"][aria-checked="true"]')!
    expect(control.textContent).toBe('All')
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

  it('on Firefox, closes on the frame’s Escape from this install’s own moz-extension origin only', async () => {
    await mount()
    const runtime = (globalThis as unknown as { chrome: { runtime: { getURL: (path: string) => string } } }).chrome.runtime
    runtime.getURL = (path: string) => `moz-extension://0d3b9c1e-5a7f-4c2e-9b1d-6e8f2a4c7b10/${path}`
    await click(node.querySelector('[data-sw-section="moments"]')!)
    const from = frame()!.contentWindow!
    const post = (init: MessageEventInit) => act(async () => { window.dispatchEvent(new MessageEvent('message', init)) })
    await post({ data: 'streampulse-window-frame-close', origin: 'moz-extension://11111111-2222-4333-8444-555555555555', source: from })
    expect(onClose).not.toHaveBeenCalled()
    await post({ data: 'streampulse-window-frame-close', origin: 'moz-extension://0d3b9c1e-5a7f-4c2e-9b1d-6e8f2a4c7b10', source: from })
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
  const FRAMES = ['window-frame/index.html', 'window-frame/supporter.html', 'window-frame/in-chat.html']
  const manifest = (resources = FRAMES) => ({ version: '0.2.2', web_accessible_resources: [{ resources, matches: ['https://www.twitch.tv/*'], use_dynamic_url: true }] })

  async function mount(props: { supporter?: boolean; member?: boolean } = {}, resources = FRAMES) {
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => manifest(resources), getURL: (path: string) => `chrome-extension://dynamic/${path}` },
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
    expect(tabs.map(tab => tab.getAttribute('data-sw-section'))).toEqual(['supporter', 'in-chat', 'panel', 'chart', 'watch', 'chat', 'privacy', 'updates', 'moments'])
    expect(tabs[0]!.textContent).toBe('Supporter')
    const mark = tabs[0]!.querySelector('svg.pulse-crest')!
    expect(mark.getAttribute('viewBox')).toBe('0 0 64 64')
    expect([...mark.querySelectorAll('path')].map(p => p.getAttribute('fill'))).toEqual(['#2dd4bf', '#d0ff54'])
    expect(tabs[2]!.className).toContain('pulse-sw-nav-gap')
    expect(tabs[8]!.className).toContain('pulse-sw-nav-gap')
    expect(tabs[0]!.className).not.toContain('pulse-sw-nav-gap')
    expect(tabs[1]!.className).not.toContain('pulse-sw-nav-gap')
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

describe('In chat beside Supporter (board widgets-clip round 2, 7A)', () => {
  let node: HTMLDivElement
  let root: Root
  let onClose: ReturnType<typeof vi.fn>

  async function mount(resources = ['window-frame/index.html', 'window-frame/supporter.html', 'window-frame/in-chat.html']) {
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.2', web_accessible_resources: [{ resources, matches: ['https://www.twitch.tv/*'], use_dynamic_url: true }] }), getURL: (path: string) => `chrome-extension://dynamic/${path}` },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    onClose = vi.fn()
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
    await act(async () => { root.render(<SettingsWindow open onClose={onClose} channel={LIVE} member />) })
  }
  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })

  const tab = () => node.querySelector<HTMLButtonElement>('[role="tab"][data-sw-section="in-chat"]')
  const frame = () => node.querySelector<HTMLIFrameElement>('[role="tabpanel"] iframe.pulse-sw-frame')

  it('follows Your look in the same group, tagged New, and opens our framed In chat page', async () => {
    await mount()
    expect(tab()!.querySelector('small')!.textContent!.trim()).toBe('New')
    expect(tab()!.textContent).toBe('In chat New')
    await act(async () => tab()!.click())
    expect(tab()!.getAttribute('aria-selected')).toBe('true')
    expect(frame()!.getAttribute('src')).toBe('chrome-extension://dynamic/window-frame/in-chat.html')
    expect(frame()!.title).toBe('In chat')
    expect(frame()!.hasAttribute('allow')).toBe(false)
    expect(node.querySelector('[role="tabpanel"]')!.getAttribute('aria-label')).toBe('In chat')
    expect(node.querySelector('[role="tabpanel"]')!.hasAttribute('data-sw-framed')).toBe(true)
    // Your look and In chat are separate frames, never one frame sent to another address.
    const inChat = frame()
    await act(async () => node.querySelector<HTMLButtonElement>('[role="tab"][data-sw-section="supporter"]')!.click())
    expect(frame()!.getAttribute('src')).toBe('chrome-extension://dynamic/window-frame/supporter.html')
    expect(frame()!.title).toBe('Your look')
    expect(frame()).not.toBe(inChat)
  })

  it('closes on the In chat frame’s Escape, and only from that frame', async () => {
    await mount()
    await act(async () => tab()!.click())
    const from = frame()!.contentWindow!
    const post = (init: MessageEventInit) => act(async () => { window.dispatchEvent(new MessageEvent('message', init)) })
    await post({ data: 'streampulse-window-frame-close', origin: 'https://www.twitch.tv', source: from })
    await post({ data: 'streampulse-window-frame-close', origin: 'chrome-extension://test', source: window })
    expect(onClose).not.toHaveBeenCalled()
    await post({ data: 'streampulse-window-frame-close', origin: 'chrome-extension://test', source: from })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('is absent from a build that does not list its page', async () => {
    await mount(['window-frame/index.html', 'window-frame/supporter.html'])
    expect(tab()).toBeNull()
    expect([...node.querySelectorAll('[role="tab"]')][1]!.getAttribute('data-sw-section')).toBe('panel')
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

  it('follows the panel when the page moves it at the same size, with no resize to hear', async () => {
    // Twitch's chat column moves the panel by its inline style, often a frame after a resize.
    panel.getBoundingClientRect = () => ({ left: 300, top: 50, width: 340, height: 700, right: 640, bottom: 750, x: 300, y: 50, toJSON: () => ({}) })
    await act(async () => { panel.style.left = '300px' })
    expect(node.querySelector<HTMLElement>('.pulse-sw-spot')).toBeNull()
    expect(node.querySelector('#pulse-sw')!.hasAttribute('data-sw-side')).toBe(false)
    // No room for 600 px on either side of it in jsdom's 1024 px: centred, 820 wide.
    expect(node.querySelector<HTMLElement>('#pulse-sw > .pulse-sw')!.style.left).toBe('102px')
  })

  it('sits centred, with no hole, when the panel is not drawn', async () => {
    panel.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) })
    await act(async () => { window.dispatchEvent(new Event('resize')) })
    expect(node.querySelector('.pulse-sw-spot')).toBeNull()
    expect(node.querySelector('#pulse-sw')!.hasAttribute('data-sw-side')).toBe(false)
    expect(node.querySelector('.pulse-sw-onpanel')).toBeNull()
  })
})
