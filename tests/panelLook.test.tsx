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

/** What is behind the panel: Plain for everyone, Stream light or a wallpaper by choice. One at a time, and the last pick wins. */
describe('the panel’s look', () => {
  let node: HTMLDivElement
  let root: Root
  let sync: Record<string, unknown>
  let supporter: boolean
  const onWallpaper = vi.fn()

  beforeEach(() => {
    sync = { overlayPlacement: 'sidebar' }
    supporter = false
    onWallpaper.mockClear()
    const area = (store: Record<string, unknown>) => ({
      get: vi.fn(async (keys?: string | string[] | null) => {
        if (keys == null) return { ...store }
        return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(key => key in store).map(key => [key, store[key]]))
      }),
      set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(store, items) }),
      remove: vi.fn(async (keys: string | string[]) => { for (const key of [keys].flat()) delete store[key] }),
    })
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test', getManifest: () => ({ version: '0.3.4' }), getURL: (path: string) => path,
        sendMessage: async (message: { type: string }) => message.type === 'SUPPORTER_APPEARANCE' ? { perks: supporter } : { ok: false },
      },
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
      return <SectionBody section="panel" preferences={preferences} openOnPage={() => {}} onWallpaper={onWallpaper} opening={false} />
    }
    await act(async () => { root.render(<Panel />) })
    await settle()
  }
  const choice = (label: string) => [...node.querySelectorAll<HTMLElement>('[data-sw-row="look"] [role="radio"]')].find(option => option.textContent === label)!
  const press = async (target: HTMLElement) => { await act(async () => { target.click() }); await settle() }

  it('is Plain until Stream light is picked, whatever else is stored', async () => {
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

  it('takes a wallpaper off when Plain is picked, and keeps it through a reset', async () => {
    await setPulseWallpaper({ ...DEFAULT_PULSE_WALLPAPER, key: 'aurora' })
    await setPanelLook(null)
    expect((sync.pulseWallpaper as { key: string | null }).key).toBe('aurora')
    await setPanelLook('floating')
    expect((sync.pulseWallpaper as { key: string | null }).key).toBeNull()
  })

  it('is picked in Settings, under Panel', async () => {
    await openPanelSettings()
    expect(choice('Plain').getAttribute('aria-checked')).toBe('true')
    await press(choice('Stream light'))
    expect(sync.panelLook).toBe('light')
    expect(choice('Stream light').getAttribute('aria-checked')).toBe('true')
  })

  it('shows Wallpaper as the one in use only while it is drawn, and Plain puts it away', async () => {
    sync.pulseWallpaper = { ...DEFAULT_PULSE_WALLPAPER, key: 'aurora' }
    await openPanelSettings()
    // Left from a membership that ended: the panel draws it black.
    expect(choice('Plain').getAttribute('aria-checked')).toBe('true')
    act(() => root.unmount())
    root = createRoot(node)
    supporter = true
    await openPanelSettings()
    expect(choice('Wallpaper').getAttribute('aria-checked')).toBe('true')
    await press(choice('Plain'))
    expect(choice('Plain').getAttribute('aria-checked')).toBe('true')
    expect((sync.pulseWallpaper as { key: string | null }).key).toBeNull()
  })

  it('opens the pictures on a press of Wallpaper, never on the way past it with the arrow keys', async () => {
    await openPanelSettings()
    const key = async (name: string) => { await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })) }); await settle() }
    choice('Plain').focus()
    await key('ArrowLeft')
    expect(document.activeElement).toBe(choice('Wallpaper'))
    expect(onWallpaper).not.toHaveBeenCalled()
    await key('ArrowLeft')
    expect(sync.panelLook).toBe('light')
    await press(choice('Wallpaper'))
    expect(onWallpaper).toHaveBeenCalledTimes(1)
    // Nothing is saved until a picture is picked.
    expect(sync.panelLook).toBe('light')
  })

  it('keeps Plain when it is pressed as the default, so a computer with less transparency still gets it', async () => {
    await openPanelSettings()
    expect(sync.panelLook ?? null).toBeNull()
    await press(choice('Plain'))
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
