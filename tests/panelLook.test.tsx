// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPanelLook } from '../src/shared/panelLook.ts'
import { DEFAULT_PULSE_WALLPAPER, setPanelLook, setPulseWallpaper } from '../src/shared/storage.ts'
import { SectionBody } from '../src/ui/settingsWindow/sections.tsx'
import { ROWS } from '../src/ui/settingsWindow/settingsIndex.ts'
import { usePulsePreferences } from '../src/ui/usePulsePreferences.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The panel's look (29 Dec): Floating glass for everyone, Stream light by choice; the last pick wins over a wallpaper. */
describe('the panel’s look', () => {
  let node: HTMLDivElement
  let root: Root
  let sync: Record<string, unknown>

  beforeEach(() => {
    sync = { overlayPlacement: 'sidebar' }
    const area = (store: Record<string, unknown>) => ({
      get: vi.fn(async (keys?: string | string[] | null) => {
        if (keys == null) return { ...store }
        return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(key => key in store).map(key => [key, store[key]]))
      }),
      set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(store, items) }),
      remove: vi.fn(async (keys: string | string[]) => { for (const key of [keys].flat()) delete store[key] }),
    })
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.3.4' }), getURL: (path: string) => path },
      storage: { sync: area(sync), local: area({}), session: area({}), onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })

  const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
  async function openPanelSettings(): Promise<void> {
    function Panel() {
      const preferences = usePulsePreferences()
      return <SectionBody section="panel" preferences={preferences} openOnPage={() => {}} opening={false} />
    }
    await act(async () => { root.render(<Panel />) })
    await settle()
  }
  const choice = (label: string) => [...node.querySelectorAll<HTMLElement>('[data-sw-row="look"] [role="radio"]')].find(option => option.textContent === label)!
  const press = async (target: HTMLElement) => { await act(async () => { target.click() }); await settle() }

  it('is Floating glass until Stream light is picked, whatever else is stored', async () => {
    expect(await getPanelLook()).toBe('floating')
    sync.panelLook = 'clear'
    expect(await getPanelLook()).toBe('floating')
    await setPanelLook('light')
    expect(await getPanelLook()).toBe('light')
  })

  it('lets the last pick win: a wallpaper takes Stream light off, and Stream light takes a wallpaper off', async () => {
    await setPanelLook('light')
    await setPulseWallpaper({ ...DEFAULT_PULSE_WALLPAPER, key: null })
    expect(await getPanelLook()).toBe('light')
    await setPulseWallpaper({ ...DEFAULT_PULSE_WALLPAPER, key: 'aurora' })
    expect(await getPanelLook()).toBe('floating')
    await setPanelLook('light')
    expect((sync.pulseWallpaper as { key: string | null }).key).toBeNull()
  })

  it('is picked in Settings, under Panel', async () => {
    await openPanelSettings()
    expect(choice('Floating glass').getAttribute('aria-checked')).toBe('true')
    await press(choice('Stream light'))
    expect(sync.panelLook).toBe('light')
    expect(choice('Stream light').getAttribute('aria-checked')).toBe('true')
  })

  it('keeps Floating glass when it is pressed as the default, so a computer with less transparency still gets it', async () => {
    await openPanelSettings()
    expect(sync.panelLook ?? null).toBeNull()
    await press(choice('Floating glass'))
    expect(sync.panelLook).toBe('floating')
  })

  it('comes off with Reset look and layout, and back with its Undo', async () => {
    sync.panelLook = 'light'
    await openPanelSettings()
    await press([...node.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === ROWS.reset.label)!)
    expect(await getPanelLook()).toBe('floating')
    await press(node.querySelector<HTMLButtonElement>('.pulse-settings-undo-pill button')!)
    expect(await getPanelLook()).toBe('light')
  })
})
