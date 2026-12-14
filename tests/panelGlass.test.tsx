// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Overlay } from '../src/ui/Overlay.tsx'
import { getPanelGlass, PANEL_GLASS_KEY, setPanelGlass } from '../src/shared/storage.ts'
import { SectionBody } from '../src/ui/settingsWindow/sections.tsx'
import { ROWS } from '../src/ui/settingsWindow/settingsIndex.ts'
import { shadowStyles, theme } from '../src/ui/theme.ts'
import { usePulsePreferences } from '../src/ui/usePulsePreferences.ts'
import liveReady from './e2e/fixtures/api/pulse-live-ready.json'
import coverageActive from './e2e/fixtures/api/coverage-active.json'
import type { ExtensionCoverageTierResponse, PulsePayload } from '../src/shared/messages.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: false })),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }

/** Glass for everyone (★G1): Solid · Glass, glass on Dusk, a Supporter's drawn backdrop untouched. */
describe('free glass on Dusk', () => {
  let node: HTMLDivElement
  let root: Root
  let sync: Record<string, unknown>
  let listeners: Array<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>

  beforeEach(() => {
    sync = { overlayPlacement: 'sidebar', sidebarTab: 'pulse' }
    listeners = []
    const area = (store: () => Record<string, unknown>) => ({
      get: vi.fn(async (keys?: string | string[] | null) => {
        if (keys == null) return { ...store() }
        const list = Array.isArray(keys) ? keys : [keys]
        return Object.fromEntries(list.filter(key => key in store()).map(key => [key, store()[key]]))
      }),
      set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(store(), items) }),
    })
    const empty: Record<string, unknown> = {}
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.3.1' }), getURL: (path: string) => path },
      storage: {
        sync: area(() => sync),
        local: area(() => empty),
        session: area(() => empty),
        onChanged: { addListener: vi.fn(listener => { listeners.push(listener) }), removeListener: vi.fn() },
      },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })

  async function renderPanel(): Promise<void> {
    await act(async () => {
      root.render(
        <Overlay
          login="fixturechan"
          context={CHANNEL}
          payload={liveReady as unknown as PulsePayload}
          coverageTier={coverageActive as ExtensionCoverageTierResponse}
          pageIsLive
          effectivePlacement="sidebar"
          overlayMode="expanded"
          sidebarPart="body"
          sidebarTab="pulse"
          sessionOpenedAtMs={1}
        />,
      )
    })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
  }
  const panel = () => node.querySelector<HTMLElement>('.pulse-personal-panel')!

  it('is off until chosen, and saved in sync storage as true or false', async () => {
    await expect(getPanelGlass()).resolves.toBe(false)
    await setPanelGlass(true)
    expect(sync[PANEL_GLASS_KEY]).toBe(true)
    await expect(getPanelGlass()).resolves.toBe(true)
    await setPanelGlass(false)
    expect(sync[PANEL_GLASS_KEY]).toBe(false)
  })

  it('the panel stays solid by default', async () => {
    await renderPanel()
    expect(panel().hasAttribute('data-glass')).toBe(false)
  })

  it('chosen, the panel turns glass without a wallpaper, and follows a change from the Settings window', async () => {
    sync[PANEL_GLASS_KEY] = true
    await renderPanel()
    expect(panel().getAttribute('data-glass')).toBe('dusk')
    // No Supporter wallpaper is drawn for a free reader: the glass sits on Dusk alone.
    expect(panel().getAttribute('data-wallpaper')).toBeNull()
    await act(async () => { for (const listener of listeners) listener({ [PANEL_GLASS_KEY]: { newValue: false } }, 'sync') })
    expect(panel().hasAttribute('data-glass')).toBe(false)
    await act(async () => { for (const listener of listeners) listener({ [PANEL_GLASS_KEY]: { newValue: true } }, 'sync') })
    expect(panel().getAttribute('data-glass')).toBe('dusk')
    // A local-area change of the same name is not the setting.
    await act(async () => { for (const listener of listeners) listener({ [PANEL_GLASS_KEY]: { newValue: false } }, 'local') })
    expect(panel().getAttribute('data-glass')).toBe('dusk')
  })

  it('the Settings window offers Islands: Solid or Glass, next to Accent', async () => {
    function Panel() {
      const preferences = usePulsePreferences()
      return <SectionBody section="panel" preferences={preferences} openOnPage={() => {}} opening={false} />
    }
    await act(async () => { root.render(<Panel />) })
    const group = node.querySelector(`[data-sw-row="glass"] [role="radiogroup"][aria-label="${ROWS.glass.label}"]`)!
    const options = () => [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    expect(options().map(option => `${option.textContent}${option.getAttribute('aria-checked') === 'true' ? ' ✓' : ''}`)).toEqual(['Solid ✓', 'Glass'])
    await act(async () => { options()[1]!.click() })
    expect(sync[PANEL_GLASS_KEY]).toBe(true)
    expect(options()[1]!.getAttribute('aria-checked')).toBe('true')
    // It sits in the look card, between Accent and the panel title.
    const rows = [...node.querySelectorAll('[data-sw-row]')].map(row => row.getAttribute('data-sw-row'))
    expect(rows.indexOf('glass')).toBe(rows.indexOf('title') - 1)
    // Reset look and layout puts it back to Solid, and its Undo brings the glass back.
    const reset = [...node.querySelectorAll<HTMLButtonElement>('[data-sw-row="reset"] button')].find(button => button.textContent === ROWS.reset.label)!
    await act(async () => { reset.click(); await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(sync[PANEL_GLASS_KEY]).toBe(false)
    const undo = node.querySelector<HTMLButtonElement>('.pulse-settings-undo')!
    await act(async () => { undo.click(); await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(sync[PANEL_GLASS_KEY]).toBe(true)
  })

  it('keeps chart bucket hit targets stationary during panel entry', () => {
    const entry = shadowStyles.split('@keyframes pulse-view-enter-pulse {')[1]!.split('@keyframes')[0]!
    expect(entry).toContain('opacity')
    expect(entry).not.toMatch(/transform|translate/)
  })

  it('matches the selected accent and uses Twitch purple by default', () => {
    const css = shadowStyles.replace(/\s+/g, ' ')
    const link = css.match(/\.pulse-chart-hub \{[^}]+\}/)?.[0]
    expect(link).toContain('background: var(--pulse-user-accent, #7c3aed);')
    expect(link).toContain('color: var(--pulse-user-on-accent, #fff);')
    expect(link).toContain('min-height: 34px;')
    expect(css).toContain(`.pulse-chart-hub::after { color: inherit;`)
    expect(css).toContain(`.pulse-chart-hub:focus-visible { outline: 2px solid ${theme.accentSoft};`)
  })

  it('blurs the cards only over a wallpaper (passover ★G1), keeps the dark theme only, and goes solid with reduced transparency', () => {
    const css = shadowStyles.replace(/\s+/g, ' ')
    expect(css).toContain(':host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) { -webkit-backdrop-filter: blur(18px)')
    // Dusk has no background detail to blur.
    expect(css).not.toContain('.pulse-personal-panel[data-glass] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) { -webkit-backdrop-filter: blur')
    expect(css).not.toContain('.pulse-personal-panel[data-glass="dusk"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) { -webkit-backdrop-filter: blur')
    // The first-run tip is an island too, solid without glass, so it reads over a wallpaper (wallpaper rehaul, 11 Dec).
    expect(css).toContain('.pulse-personal-panel .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, [data-pulse-first-run]) { background: #0d0d12 !important;')
    expect(theme.bgCanvas).toContain('#0b0b0f')
    expect(css).toContain('background: #0d0d12 !important; border: 1px solid #25252f !important;')
    const dusk = css.split('}').filter(rule => rule.includes('[data-glass="dusk"]'))
    expect(dusk).toHaveLength(3)
    expect(dusk[2]).toContain('prefers-reduced-transparency: reduce')
    expect(dusk[2]).toContain('background: #18181b !important')
    expect(dusk[0]).toContain('prefers-reduced-transparency: no-preference')
    expect(dusk[0]).toContain('#38383c')
    expect(dusk[1]).toContain('rgb(24 24 27 / .84)')
    expect(dusk.join('')).not.toMatch(/#7c3aed|backdrop-filter/)
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-transparency: reduce)'))
    expect(reduced).toContain('.pulse-personal-panel[data-glass="wallpaper"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) { -webkit-backdrop-filter: none; backdrop-filter: none;')
    // The lifted small grey is worked out for the wallpaper frost; Dusk keeps the panel's own grey.
    expect(css).toContain('.pulse-personal-panel[data-glass="wallpaper"] { --pulse-ink-9090a5: #b9b9c8; }')
    expect(css).not.toContain('.pulse-personal-panel[data-glass] { --pulse-ink-9090a5')
    // Steady frost stays the wallpaper's own.
    expect(css).toContain('.pulse-personal-panel[data-frost="steady"]')
    expect(css).not.toContain('.pulse-personal-panel[data-wallpaper="shown"]')
  })
})
