// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

/*
 * Account is a page of its own only in a build with Twitch sign-in (28 Dec).
 * This file runs such a build; the free one, with no Account tab, is what
 * every other Settings test runs.
 */
vi.mock('../src/shared/twitchSignIn.ts', async load => ({
  ...await load<typeof import('../src/shared/twitchSignIn.ts')>(), TWITCH_SIGNIN_STAGE: 'public', TWITCH_SIGNIN_ENABLED: true,
}))
vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async (message: { type: string }) => (message.type === 'HEALTH' ? { type: 'HEALTH', ok: true } : { ok: false })),
}))

const { SettingsHostShell } = await import('../src/options/SettingsHostShell.tsx')
const { SettingsWindow } = await import('../src/ui/settingsWindow/SettingsWindow.tsx')
const { searchRows } = await import('../src/ui/settingsWindow/settingsIndex.ts')
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})

const cleanups: Array<() => void> = []
afterEach(() => { cleanups.splice(0).forEach(run => run()); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })

async function mount(page: ReactNode, resources: string[] = []) {
  const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
  vi.stubGlobal('chrome', {
    runtime: { id: 'test', getManifest: () => ({ version: '0.3.4', web_accessible_resources: [{ resources, matches: ['https://www.twitch.tv/*'], use_dynamic_url: true }] }), getURL: (path: string) => `chrome-extension://dynamic/${path}` },
    storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  cleanups.push(() => { act(() => root.unmount()); node.remove() })
  await act(async () => { root.render(page) })
  return node
}
const sections = (node: Element) => [...node.querySelectorAll('[role="tab"]')].map(tab => tab.getAttribute('data-sw-section'))
const links = (node: Element) => [...node.querySelectorAll('[data-settings-host-cta]')].map(link => link.getAttribute('data-settings-host-cta'))

describe('Account as a page of its own', () => {
  it('is the page’s last tab, at #account', async () => {
    window.history.replaceState(null, '', '/options/index.html#account')
    const node = await mount(<SettingsHostShell>{section => <p data-section>{section}</p>}</SettingsHostShell>)
    expect(sections(node).slice(-3)).toEqual(['supporter', 'moments', 'account'])
    expect(node.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Account')
    expect(node.querySelector('[data-section]')?.textContent).toBe('account')
    expect(window.location.hash).toBe('#account')
  })

  it('is the window’s last tab over Twitch, framed on its own half, with nothing left for the StreamPulse page', async () => {
    const node = await mount(<SettingsWindow open onClose={() => {}} />, ['window-frame/index.html', 'window-frame/supporter.html'])
    expect(sections(node)).toEqual(['supporter', 'panel', 'chart', 'watch', 'chat', 'privacy', 'updates', 'moments', 'account'])
    expect(links(node)).toEqual([])
    const frame = () => node.querySelector<HTMLIFrameElement>('[role="tabpanel"] iframe.pulse-sw-frame')!
    const open = (id: string) => act(async () => { node.querySelector<HTMLElement>(`[data-sw-section="${id}"]`)!.click() })
    await open('supporter')
    const looks = frame()
    expect(looks.getAttribute('src')).toBe('chrome-extension://dynamic/window-frame/supporter.html')
    await open('account')
    expect(frame().getAttribute('src')).toBe('chrome-extension://dynamic/window-frame/supporter.html#account')
    expect(frame().title).toBe('Account')
    // A new frame, since the page reads its half once, as it loads.
    expect(frame()).not.toBe(looks)
  })

  it('opens on the StreamPulse page from a window that can’t frame it', async () => {
    const node = await mount(<SettingsWindow open onClose={() => {}} />)
    expect(links(node)).toEqual(['supporter', 'moments', 'account'])
  })

  it('gives keyboard focus to its tab when search opens it, as the picked result goes', async () => {
    window.history.replaceState(null, '', '/options/index.html#pulse')
    const node = await mount(<SettingsHostShell>{section => <p>{section}</p>}</SettingsHostShell>)
    const search = node.querySelector<HTMLInputElement>('input[type="search"]')!
    await act(async () => {
      search.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'twitch login')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const hit = node.querySelector<HTMLButtonElement>('.pulse-sw-hit')!
    await act(async () => { hit.focus(); hit.click() })
    expect(document.activeElement?.getAttribute('data-sw-section')).toBe('account')
  })

  it('answers a search for signing in', () => {
    expect(searchRows('twitch login')).toEqual(['account'])
    expect(searchRows('sign out')).toContain('account')
  })
})
