// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Overlay } from '../src/ui/Overlay.tsx'
import { SectionBody } from '../src/ui/settingsWindow/sections.tsx'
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

/** `var(--pulse-ink-…, #hex)` → its variable's name, which follows the hex. */
const inkName = (value: string) => value.match(/--pulse-ink-[0-9a-f]+/)![0]
const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }

/** Glass only over a Supporter's drawn wallpaper; the plain panel is black for everyone (27 Dec). */
describe('glass only over a wallpaper', () => {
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

  it('a Glass choice saved by an earlier version changes nothing, on load or later', async () => {
    sync.panelGlass = true
    await renderPanel()
    expect(panel().hasAttribute('data-glass')).toBe(false)
    expect(panel().getAttribute('data-wallpaper')).toBeNull()
    await act(async () => { for (const listener of listeners) listener({ panelGlass: { newValue: true } }, 'sync') })
    expect(panel().hasAttribute('data-glass')).toBe(false)
  })

  it('the Settings window has no Solid · Glass choice, and shows Cards only when the page passes one', async () => {
    let cards: React.ReactNode
    function Panel() {
      const preferences = usePulsePreferences()
      return <SectionBody section="panel" preferences={preferences} openOnPage={() => {}} opening={false} parts={{ islandShade: cards }} />
    }
    await act(async () => { root.render(<Panel />) })
    expect(node.querySelector('[data-sw-row="cards"]')).toBeNull()
    expect([...node.querySelectorAll('[role="radio"]')].map(option => option.textContent)).not.toContain('Glass')
    cards = <i>shade</i>
    await act(async () => { root.render(<Panel key="again" />) })
    // It sits in the look card, between Accent and the panel title.
    const rows = [...node.querySelectorAll('[data-sw-row]')].map(row => row.getAttribute('data-sw-row'))
    expect(rows.indexOf('cards')).toBe(rows.indexOf('title') - 1)
  })

  it('keeps chart bucket hit targets stationary during panel entry', () => {
    const entry = shadowStyles.split('@keyframes pulse-view-enter-pulse {')[1]!.split('@keyframes')[0]!
    expect(entry).toContain('opacity')
    expect(entry).not.toMatch(/transform|translate/)
  })

  it('lights the Hub link in the header while it is pointed at or focused', () => {
    const css = shadowStyles.replace(/\s+/g, ' ')
    // The logo and name are the way to the Hub (24 Dec), lit while pointed at or focused.
    expect(css).not.toContain('.pulse-chart-hub')
    expect(css).toContain('.pulse-brand-link:is(:hover, :focus-visible) { background: rgb(139 92 246 / .24); }')
  })

  it('blurs the cards only over a wallpaper (passover ★G1), keeps the dark theme only, and goes solid with reduced transparency', () => {
    const css = shadowStyles.replace(/\s+/g, ' ')
    expect(css).toContain(':host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) { -webkit-backdrop-filter: blur(18px)')
    // The plain panel has no glass of its own, and no second look (tests/panelContrast.test.ts holds its colours).
    expect(css).not.toMatch(/dusk|data-away-glass/)
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-transparency: reduce)'))
    expect(reduced).toContain('.pulse-personal-panel[data-glass="wallpaper"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) { -webkit-backdrop-filter: none; backdrop-filter: none;')
    // The wallpaper's small grey is worked out for its frost, and it lifts the greys the panel really uses.
    expect(css).toContain(`.pulse-personal-panel[data-glass="wallpaper"] { ${inkName(theme.textMuted)}: #b9b9c8; }`)
    expect(css).toContain(`.pulse-personal-panel[data-glass="wallpaper"] .pulse-banner-copy > p { ${inkName(theme.textSecondary)}: #b9b9c8; }`)
    // Steady frost stays the wallpaper's own.
    expect(css).toContain('.pulse-personal-panel[data-frost="steady"]')
    expect(css).not.toContain('.pulse-personal-panel[data-wallpaper="shown"]')
  })
})
