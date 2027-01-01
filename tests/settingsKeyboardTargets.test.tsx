// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChoicePicker } from '../src/ui/ChoicePicker.tsx'
import { injectHostStyles } from '../src/options/hostStyles.ts'
import { StreamPulsePage } from '../src/options/settingsPage.tsx'
import { shadowStyles } from '../src/ui/theme.ts'
import { setOverlayPlacement, setThemePreference } from '../src/shared/storage.ts'
import { SETTINGS_WINDOW_CSS } from '../src/ui/settingsWindow/settingsWindowCss.ts'
import { resetSupporterAppearanceForTests } from '../src/ui/useSupporterAppearance.ts'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async ({ type }: { type: string }) => {
    if (type === 'HEALTH') return { type: 'HEALTH', ok: true }
    if (type === 'GET_UPDATE_CHECK_CAPABILITY') return { type: 'UPDATE_CHECK_CAPABILITY', supported: false, managedBy: 'development' }
    return { ok: true }
  }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const cleanups: Array<() => void> = []

async function mount(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(node))
  for (let k = 0; k < 4; k++) await act(async () => { await Promise.resolve() })
  cleanups.push(() => { act(() => root.unmount()); host.remove() })
  return host
}

beforeEach(() => {
  resetSupporterAppearanceForTests()
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test-extension',
      getURL: (path: string) => path,
      getManifest: () => ({ version: '0.2.8' }),
      sendMessage: vi.fn(async (message: { type: string }) => message.type === 'SUPPORTER_APPEARANCE'
        ? { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 }
        : undefined),
      onMessage: { addListener() {}, removeListener() {} },
    },
    storage: {
      sync: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      session: { get: vi.fn(async () => ({})), remove: vi.fn(async () => {}) },
      onChanged: { addListener() {}, removeListener() {} },
    },
  })
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
})

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.unstubAllGlobals()
  delete (window as { matchMedia?: unknown }).matchMedia
  document.body.replaceChildren()
})

const OPTIONS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma' },
] as const

function Picker({ onChange }: { onChange: (next: string) => void }) {
  const [value, setValue] = useState<'a' | 'b' | 'c'>('a')
  return <ChoicePicker kind="density" groupLabel="Test" options={OPTIONS} value={value}
    onChange={next => { setValue(next); onChange(next) }} />
}

const press = (target: Element, key: string) => act(async () => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
})

describe('choice groups are radio groups', () => {
  it('leave a choice that opens its own place alone while arrows pass over it or away from it', async () => {
    const options = [{ value: 'a', label: 'Plain' }, { value: 'b', label: 'Light' }, { value: 'c', label: 'Wallpaper', opens: true as const }]
    const changed = vi.fn()
    const draw = (value: string) => <ChoicePicker kind="density" groupLabel="Test" options={options} value={value} onChange={changed} />
    // A wallpaper is on: an arrow only moves the focus, and Enter or a click picks.
    const on = await mount(draw('c'))
    const radios = [...on.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    radios[2].focus()
    await press(radios[2], 'ArrowLeft')
    expect(document.activeElement).toBe(radios[1])
    expect(changed).not.toHaveBeenCalled()
    await act(async () => { radios[1].click() })
    expect(changed.mock.calls).toEqual([['b']])
    // Plain is on: an arrow onto Wallpaper does not open the pictures.
    changed.mockClear()
    const off = await mount(draw('b'))
    const others = [...off.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    others[1].focus()
    await press(others[1], 'ArrowRight')
    expect(document.activeElement).toBe(others[2])
    expect(changed).not.toHaveBeenCalled()
  })

  it('have one tab stop on the chosen option, and arrows, Home and End move and choose', async () => {
    const changes: string[] = []
    const host = await mount(<Picker onChange={next => changes.push(next)} />)
    const group = host.querySelector('[role="radiogroup"]')!
    expect(group.getAttribute('aria-label')).toBe('Test')
    const radios = () => [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    const state = () => radios().map(radio => `${radio.textContent}:${radio.getAttribute('aria-checked')}:${radio.tabIndex}`)
    expect(state()).toEqual(['Alpha:true:0', 'Beta:false:-1', 'Gamma:false:-1'])

    radios()[0].focus()
    await press(radios()[0], 'ArrowRight')
    expect(state()).toEqual(['Alpha:false:-1', 'Beta:true:0', 'Gamma:false:-1'])
    expect(document.activeElement).toBe(radios()[1])

    await press(radios()[1], 'End')
    expect(document.activeElement?.textContent).toBe('Gamma')
    // Arrows wrap at either end.
    await press(radios()[2], 'ArrowDown')
    expect(document.activeElement?.textContent).toBe('Alpha')
    await press(radios()[0], 'ArrowUp')
    expect(document.activeElement?.textContent).toBe('Gamma')
    await press(radios()[2], 'Home')
    expect(document.activeElement?.textContent).toBe('Alpha')
    await press(radios()[0], 'ArrowLeft')
    expect(changes).toEqual(['b', 'c', 'a', 'c', 'a', 'c'])
    expect(state()).toEqual(['Alpha:false:-1', 'Beta:false:-1', 'Gamma:true:0'])

    // Other keys are left alone.
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    await act(async () => { radios()[2].dispatchEvent(tab) })
    expect(tab.defaultPrevented).toBe(false)
    expect(changes).toHaveLength(6)
  })
})

describe('settings page keyboard and targets', () => {
  const tabs = (host: Element) => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
  const chosen = (host: Element) => tabs(host).find(tab => tab.getAttribute('aria-selected') === 'true')!

  it('moves between sections as a tab list, with one tab stop, and names the panel by the section heading', async () => {
    window.history.replaceState(null, '', '/options/index.html#pulse')
    const host = await mount(<StreamPulsePage />)
    // Opening the page does not steal focus.
    expect(document.activeElement).toBe(document.body)
    expect(chosen(host).textContent).toBe('Panel')
    chosen(host).focus()
    for (let k = 0; k < 4; k++) await press(document.activeElement!, 'ArrowDown')
    expect(document.activeElement).toBe(chosen(host))
    expect(chosen(host).textContent).toBe('Privacy & data')
    expect(tabs(host).map(tab => tab.tabIndex).filter(index => index === 0)).toHaveLength(1)
    expect(window.location.hash).toBe('#privacy')
    const panel = host.querySelector('[role="tabpanel"]')!
    const heading = document.getElementById(panel.getAttribute('aria-labelledby') ?? '')!
    expect(heading.tagName).toBe('H2')
    expect(heading.textContent).toBe('Privacy & data')
    await press(document.activeElement!, 'End')
    expect(chosen(host).textContent).toBe('My Moments')
    expect(panel.getAttribute('aria-label')).toBe('My Moments')
    await press(document.activeElement!, 'Home')
    expect(chosen(host).textContent).toBe('Panel')
  })

  it('shows the installed version once, in Updates & help', async () => {
    window.history.replaceState(null, '', '/options/index.html#pulse')
    const host = await mount(<StreamPulsePage />)
    expect(host.textContent).not.toContain('0.2.8')
    await act(async () => { tabs(host).find(tab => tab.textContent === 'Updates & help')!.click() })
    for (let k = 0; k < 4; k++) await act(async () => { await Promise.resolve() })
    expect(host.querySelector('[data-sw-row="version"] strong')?.textContent).toBe('StreamPulse 0.2.8')
    expect(host.textContent?.match(/0\.2\.8/g)).toHaveLength(1) // the version card; every release is on the site
    expect(host.querySelector('[data-sw-row="whatsNew"] .pulse-changelog-version')).toBeNull()
  })

  it('lands #moments-storage on My Moments history, under the list in My Moments, taking focus only when the address changes after load', async () => {
    const flush = async () => { for (let k = 0; k < 4; k++) await act(async () => { await Promise.resolve() }) }
    // Opened at the address: the row is lit, and focus stays where the browser put it.
    window.history.replaceState(null, '', '/options/index.html#moments-storage')
    const opened = await mount(<StreamPulsePage />)
    await flush()
    expect(window.location.hash).toBe('#moments-storage')
    expect(opened.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('My Moments')
    expect(opened.querySelector('[data-sw-row="history"]')?.hasAttribute('data-found')).toBe(true)
    expect(opened.querySelector('[role="tabpanel"]')!.contains(document.activeElement)).toBe(false)
    for (const cleanup of cleanups.splice(0)) cleanup()

    // Reached from another section: the row is lit and focus moves into it.
    window.history.replaceState(null, '', '/options/index.html#pulse')
    const host = await mount(<StreamPulsePage />)
    expect(host.querySelector('[data-sw-row="history"]')).toBeNull()
    await act(async () => {
      window.history.pushState(null, '', '/options/index.html#moments-storage')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await flush()
    expect(window.location.hash).toBe('#moments-storage')
    const row = host.querySelector('[data-sw-row="history"]')!
    expect(row.hasAttribute('data-found')).toBe(true)
    expect(host.querySelector('[role="tabpanel"]')!.contains(document.activeElement)).toBe(true)
  })
})

/** Split a selector list on its top-level commas, leaving `:is(a, b)` whole. */
function splitSelectors(head: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of head) {
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (char === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  parts.push(current.trim())
  return parts
}

/** The declarations of every rule whose selector list contains `selector`, inside or outside media queries. */
function rulesFor(css: string, selector: string): string[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, head]) => splitSelectors(head).includes(selector))
    .map(([, , body]) => body)
}

/** The settings-page stylesheet as the options page injects it. */
function readHostStyles(): string {
  injectHostStyles()
  return document.getElementById('streampulse-settings-host-styles')?.textContent ?? ''
}

describe('settings page stylesheet', () => {
  let hostStyles = ''
  beforeEach(() => {
    hostStyles = readHostStyles()
    expect(hostStyles.length).toBeGreaterThan(0)
  })

  it('keeps the three Placement cards side by side at every width', () => {
    // The choice cards are styled in theme.ts, which the panel, the window and the page all get.
    expect(rulesFor(shadowStyles, '.pulse-settings-choice-grid[data-kind="placement"]').join('')).toMatch(/grid-template-columns:\s*repeat\(3/)
    // F1: each card carries a drawing of the page, so no sheet stacks the three at phone width.
    for (const css of [hostStyles, SETTINGS_WINDOW_CSS]) expect(rulesFor(css, '.pulse-settings-choice-grid[data-kind="placement"]')).toEqual([])
    // The old label selector, which outranked the media query, is gone.
    expect(shadowStyles + hostStyles + SETTINGS_WINDOW_CSS).not.toContain('[aria-label="Placement"]')
  })

  it('gives footer links 24 px targets, and disabled link buttons a disabled look', () => {
    expect(rulesFor(hostStyles, '.pulse-host-footer a').join('')).toMatch(/min-height:\s*24px/)
    const disabled = rulesFor(hostStyles, '.pulse-host .pulse-link-btn:disabled').join('')
    expect(disabled).toMatch(/cursor:\s*not-allowed/)
    expect(disabled).toMatch(/opacity:\s*0\.45/)
    // Text buttons such as Clear keep their look; an invisible layer gives them 24 px.
    expect(rulesFor(hostStyles, '.pulse-host .pulse-link-btn').join('')).toMatch(/position:\s*relative/)
    const target = rulesFor(hostStyles, '.pulse-host .pulse-link-btn::before').join('')
    expect(target).toMatch(/height:\s*max\(100%, 24px\)/)
    expect(target).toMatch(/width:\s*max\(100%, 24px\)/)
    expect(target).not.toMatch(/background|border|color/)
  })

  it('shows the focus ring on the chosen density, after the rule that outlines it as chosen', () => {
    const hostStyles = shadowStyles + readHostStyles()
    const active = hostStyles.indexOf('.pulse-settings-choice-grid[data-kind="density"] .pulse-settings-choice-card-active')
    const focus = hostStyles.indexOf('.pulse-settings-choice-grid[data-kind="density"] button:focus-visible')
    expect(active).toBeGreaterThan(-1)
    expect(focus).toBeGreaterThan(active)
    expect(rulesFor(hostStyles, '.pulse-settings-choice-grid[data-kind="density"] button:focus-visible').join('')).toMatch(/outline-offset:\s*2px/)
  })

  it('reads the section intro at 14 px, between the hints and the section heading', () => {
    expect(rulesFor(SETTINGS_WINDOW_CSS, '.pulse-sw .pulse-sw-intro').join('')).toMatch(/font-size:\s*14px/)
    expect(SETTINGS_WINDOW_CSS).toContain('.pulse-sw :is(.pulse-sw-hint, .pulse-sw-card .pulse-settings-hint) { font-size: 13px; }')
    expect(rulesFor(SETTINGS_WINDOW_CSS, '.pulse-sw .pulse-sw-h').join('')).toMatch(/font-size:\s*28px/)
  })

  it('puts the skip link on the strong accent, which white text reads on at 4.5:1', () => {
    expect(rulesFor(hostStyles, '.pulse-settings-skip-link').join('')).toMatch(/background:\s*var\(--pulse-accent-strong, #fff\)/)
  })

  it('sets setting names at 14 px semibold and hints at 13 px, with sentence-case card titles', () => {
    expect(rulesFor(hostStyles, '.pulse-host .pulse-settings-label').join('')).toMatch(/font-size:\s*14px;\s*font-weight:\s*600/)
    expect(rulesFor(hostStyles, '.pulse-host .pulse-settings-hint').join('')).toMatch(/font-size:\s*13px/)
    const titles = rulesFor(hostStyles, '.pulse-host [data-pulse-section-heading] :is(h2, h3)').join('')
    expect(titles).toMatch(/letter-spacing:\s*0 !important/)
    expect(titles).toMatch(/text-transform:\s*none !important/)
  })

  it('draws the save tick in 240 ms, whole under reduced motion, and puts a failure on its own line', () => {
    // The page's rows say nothing when a change saves, as in the window; the tick's rules live in the window sheet.
    const css = SETTINGS_WINDOW_CSS
    expect(rulesFor(css, '.pulse-save-status:is([data-save-state="saved"], [data-save-state="leaving"]) .pulse-save-tick path').join('')).toMatch(/stroke-dashoffset var\(--pulse-motion-draw\)/)
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(rulesFor(reduced, '.pulse-save-status .pulse-save-tick path').join('')).toMatch(/transition:\s*none/)
    expect(rulesFor(css, '.pulse-save-failure').join('')).toMatch(/flex:\s*1 0 100%/)
    // Moved last only inside a row; under a field it stays where it is, right below the field.
    expect(rulesFor(css, '.pulse-save-failure').join('')).not.toMatch(/order:/)
    expect(rulesFor(css, '.pulse-settings-toggle-row > .pulse-save-failure').join('')).toMatch(/order:\s*1/)
    expect(rulesFor(css, '.pulse-settings-toggle-row:has(> .pulse-save-failure)').join('')).toMatch(/flex-wrap:\s*wrap/)
  })
})

describe('storage writes after an extension reload', () => {
  it('reject instead of resolving, so no control can claim it saved', async () => {
    ;(chrome.runtime as { id?: string }).id = undefined
    await expect(setThemePreference('volt')).rejects.toThrow('Extension context invalidated')
    await expect(setOverlayPlacement('right')).rejects.toThrow('Extension context invalidated')
    expect(chrome.storage.sync.set).not.toHaveBeenCalled()
  })
})
