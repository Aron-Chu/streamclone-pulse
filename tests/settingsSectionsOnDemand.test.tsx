// @vitest-environment jsdom
import { act, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingsHostSection } from '../src/shared/messages.ts'
import { SettingsHostShell } from '../src/options/SettingsHostShell.tsx'
import { lazySection, SectionLoading } from '../src/options/lazySection.tsx'
import { loadSection } from '../src/options/settingsSections.tsx'
import { resetSupporterAppearanceForTests } from '../src/ui/useSupporterAppearance.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The settings page loads a section's code the first time it is needed. A
 * section opens only once its code is in, so the page never shows a gap: the
 * open section stays until the next one can render whole.
 */
const cleanups: Array<() => void> = []

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

async function mount(element: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(element))
  cleanups.push(() => { act(() => root.unmount()); host.remove() })
  return host
}

const activeSection = (host: HTMLElement) => host.querySelector('.pulse-host')?.getAttribute('data-host-active-section')
const tab = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(button => button.textContent === label)!
/** The section's content (the window draws its own headings for its own sections). */
const shown = (host: HTMLElement) => host.querySelector('h2[data-section]')?.textContent

beforeEach(() => {
  resetSupporterAppearanceForTests()
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test-extension',
      getURL: (path: string) => path,
      getManifest: () => ({ version: '0.2.1' }),
      sendMessage: vi.fn(async (message: { type: string }) => message.type === 'SUPPORTER_APPEARANCE'
        ? { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 }
        : undefined),
    },
    storage: {
      sync: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      session: { get: vi.fn(async () => ({})), remove: vi.fn(async () => {}) },
      onChanged: { addListener() {}, removeListener() {} },
    },
  })
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
})

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.unstubAllGlobals()
  delete (window as { matchMedia?: unknown }).matchMedia
  document.body.replaceChildren()
})

describe('a section loaded on demand', () => {
  it('suspends until its code is in, then renders on the first try', async () => {
    const arrival = deferred()
    const importer = vi.fn(async () => { await arrival.promise; return ({ word }: { word: string }) => <p>{word}</p> })
    const piece = lazySection(importer)
    expect(piece.ready()).toBe(false)
    const host = await mount(<Suspense fallback={<span>waiting</span>}><piece.Component word="here" /></Suspense>)
    expect(host.textContent).toBe('waiting')
    await act(async () => { arrival.resolve(); await piece.load() })
    expect(host.textContent).toBe('here')
    expect(piece.ready()).toBe(true)
    // The import runs once, however often the code is asked for.
    await piece.load()
    expect(importer).toHaveBeenCalledTimes(1)
  })
})

describe('which sections load on demand', () => {
  it('loads Account & Supporter once; My Moments and the other sections come with the page', async () => {
    for (const section of ['moments', 'pulse', 'privacy', 'updates', 'developer'] as const) expect(loadSection(section)).toBeUndefined()
    const loading = loadSection('supporter')
    expect(loading).toBeInstanceOf(Promise)
    await loading
    expect(loadSection('supporter')).toBeUndefined()
  })
})

describe('the settings page with sections loaded on demand', () => {
  function page(pending: Partial<Record<SettingsHostSection, Promise<void>>>) {
    const loadSection = vi.fn((section: SettingsHostSection) => pending[section])
    const element = (
      <SettingsHostShell loadSection={loadSection}>
        {section => <h2 data-section={section}>{section}</h2>}
      </SettingsHostShell>
    )
    return { loadSection, element }
  }

  it('keeps the open section until the next one’s code is in, then opens it in one step', async () => {
    window.history.replaceState(null, '', '/options/index.html#moments')
    const supporter = deferred()
    const { loadSection, element } = page({ supporter: supporter.promise })
    const host = await mount(element)
    await act(async () => { tab(host, 'Account & Supporter').click() })
    expect(loadSection).toHaveBeenCalledWith('supporter')
    expect(activeSection(host)).toBe('moments')
    expect(shown(host)).toBe('moments')
    expect(window.location.hash).toBe('#moments')
    // The section scrolls inside the window's panel, which starts the new one at its top.
    const panel = host.querySelector<HTMLElement>('[role="tabpanel"]')!
    panel.scrollTo = vi.fn() as unknown as typeof panel.scrollTo
    await act(async () => { supporter.resolve(); await supporter.promise })
    expect(activeSection(host)).toBe('supporter')
    expect(shown(host)).toBe('supporter')
    expect(window.location.hash).toBe('#supporter')
    expect(panel.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('opens the latest section asked for, not one whose code arrives later', async () => {
    window.history.replaceState(null, '', '/options/index.html#moments')
    const supporter = deferred()
    const { element } = page({ supporter: supporter.promise })
    const host = await mount(element)
    await act(async () => { tab(host, 'Account & Supporter').click() })
    await act(async () => { tab(host, 'Privacy & data').click() })
    expect(activeSection(host)).toBe('privacy')
    await act(async () => { supporter.resolve(); await supporter.promise })
    expect(activeSection(host)).toBe('privacy')
    expect(window.location.hash).toBe('#privacy')
  })

  it('starts loading a section when its tab is pointed at or focused', async () => {
    window.history.replaceState(null, '', '/options/index.html#moments')
    const { loadSection, element } = page({})
    const host = await mount(element)
    loadSection.mockClear()
    await act(async () => { tab(host, 'Account & Supporter').dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
    await act(async () => { tab(host, 'Panel').focus() })
    expect(loadSection.mock.calls.map(([section]) => section)).toEqual(['supporter', 'pulse'])
    // Neither opens a section.
    expect(activeSection(host)).toBe('moments')
  })

  it('starts loading Account & Supporter from links on the page; the Supporter banner draws nothing while sales are closed', async () => {
    window.history.replaceState(null, '', '/options/index.html#pulse')
    const loadSection = vi.fn((_section: SettingsHostSection) => undefined)
    const host = await mount(
      <SettingsHostShell loadSection={loadSection}>
        {section => <><h2 data-section>{section}</h2><a data-in-page href="#supporter">See Supporter</a></>}
      </SettingsHostShell>,
    )
    loadSection.mockClear()
    // Supporter is not on sale: no banner, so the tab and links on the page (My Moments' Connect account) are the ways in.
    expect(host.querySelector('[data-settings-host-banner="supporter"]')).toBeNull()
    await act(async () => { host.querySelector<HTMLAnchorElement>('a[data-in-page]')!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
    await act(async () => { host.querySelector<HTMLAnchorElement>('a[data-in-page]')!.focus() })
    // Pointing at something that opens no section starts nothing.
    await act(async () => { host.querySelector('h2[data-section]')!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
    expect(loadSection.mock.calls.map(([section]) => section)).toEqual(['supporter', 'supporter'])
    expect(activeSection(host)).toBe('pulse')
  })

  it('shows a small error in the section’s place when its code fails to load, and tries again on the next visit', async () => {
    window.history.replaceState(null, '', '/options/index.html#moments')
    const importer = vi.fn(() => Promise.reject(new Error('Failed to fetch dynamically imported module')))
    const supporterSection = lazySection(importer)
    const loadSection = (section: SettingsHostSection) => section === 'supporter' && !supporterSection.ready() ? supporterSection.load() : undefined
    const host = await mount(
      <SettingsHostShell loadSection={loadSection}>
        {section => section === 'supporter' ? <SectionLoading><supporterSection.Component /></SectionLoading> : <h2 data-section>{section}</h2>}
      </SettingsHostShell>,
    )
    const settle = () => new Promise(resolve => setTimeout(resolve, 0))
    await act(async () => { tab(host, 'Account & Supporter').click(); await settle() })
    expect(activeSection(host)).toBe('supporter')
    const error = host.querySelector('[role="status"][data-section-load-error]')!
    expect(error.textContent).toContain('Could not load this section.')
    expect([...error.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Reload'])
    // The tabs stay, and the other sections still open.
    expect([...host.querySelectorAll('[role="tab"]')].map(button => button.textContent)).toEqual(['Panel', 'Chart', 'While you watch', 'Chat', 'Privacy & data', 'Updates & help', 'Account & Supporter', 'My Moments'])
    await act(async () => { tab(host, 'Privacy & data').click(); await settle() })
    expect(shown(host)).toBe('privacy')
    // The failed import is not kept: the next visit asks for the code again.
    expect(importer).toHaveBeenCalledTimes(1)
    await act(async () => { tab(host, 'Account & Supporter').click(); await settle() })
    expect(importer).toHaveBeenCalledTimes(2)
    expect(host.querySelector('[data-section-load-error]')?.textContent).toContain('Could not load this section.')
  })
})
