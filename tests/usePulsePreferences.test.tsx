// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePulsePreferences } from '../src/ui/usePulsePreferences.ts'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: true })),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Probe({ id, inline = false, keepLoadError }: { id: string; inline?: boolean; keepLoadError?: boolean }) {
  const preferences = usePulsePreferences(inline, keepLoadError ?? inline)
  return (
    <div data-probe={id} data-accent={preferences.accent} data-status={preferences.status}>
      <button type="button" onClick={() => void preferences.setAccent('volt')}>Use Volt</button>
    </div>
  )
}

describe('shared Pulse preferences', () => {
  let root: Root | null = null
  let container: HTMLDivElement | null = null
  let syncStore: Record<string, unknown>
  let storageListeners: Set<(changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void>
  let rejectWrites: boolean
  let rejectReads: boolean

  beforeEach(() => {
    syncStore = {}
    storageListeners = new Set()
    rejectWrites = false
    rejectReads = false
    vi.stubGlobal('chrome', {
      runtime: { id: 'test-extension' },
      storage: {
        sync: {
          get: vi.fn(async (keys: string | string[] | Record<string, unknown> | null) => {
            if (rejectReads) throw new Error('read failed')
            if (keys === null) return { ...syncStore }
            const list = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys)
            return Object.fromEntries(list.map(key => [key, syncStore[key]]))
          }),
          set: vi.fn(async (items: Record<string, unknown>) => {
            if (rejectWrites) throw new Error('write failed')
            Object.assign(syncStore, items)
          }),
        },
        onChanged: {
          addListener: vi.fn((listener: (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void) => { storageListeners.add(listener) }),
          removeListener: vi.fn((listener: (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void) => { storageListeners.delete(listener) }),
        },
      },
    })
  })

  afterEach(() => {
    act(() => root?.unmount())
    root = null
    container?.remove()
    container = null
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  async function renderProbes(): Promise<void> {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root?.render(<><Probe id="overlay" /><Probe id="options" /></>)
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  it('synchronizes storage changes across mounted settings surfaces', async () => {
    await renderProbes()
    expect(container?.querySelector('[data-probe="overlay"]')?.getAttribute('data-accent')).toBe('aurora')
    expect(container?.querySelector('[data-probe="options"]')?.getAttribute('data-accent')).toBe('aurora')

    syncStore.themePreference = 'volt'
    await act(async () => {
      for (const listener of storageListeners) {
        listener({ themePreference: { oldValue: 'aurora', newValue: 'volt' } }, 'sync')
      }
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(container?.querySelector('[data-probe="overlay"]')?.getAttribute('data-accent')).toBe('volt')
    expect(container?.querySelector('[data-probe="options"]')?.getAttribute('data-accent')).toBe('volt')
    // The panel stays violet; the reader's accent paints only the active tab and the Hub button.
    expect(document.documentElement.style.getPropertyValue('--pulse-accent')).toBe('#8b5cf6')
    expect(document.documentElement.style.getPropertyValue('--pulse-user-accent')).toBe('#ea580c')
  })

  it('rolls an optimistic preference change back when persistence fails', async () => {
    await renderProbes()
    rejectWrites = true
    const button = container?.querySelector<HTMLButtonElement>('[data-probe="overlay"] button')
    await act(async () => {
      button?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    const probe = container?.querySelector('[data-probe="overlay"]')
    expect(probe?.getAttribute('data-accent')).toBe('aurora')
    expect(probe?.getAttribute('data-status')).toBe('Could not save')
  })

  it('Reset look and layout puts the live panel’s islands back too', async () => {
    const localSet = vi.fn(async () => undefined)
    ;(chrome.storage as unknown as { local: unknown }).local = { get: vi.fn(async () => ({})), set: localSet }
    let reset: (() => Promise<boolean>) | null = null
    function ResetProbe() {
      const preferences = usePulsePreferences(true)
      reset = preferences.resetAppearanceAndLayout
      return null
    }
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root?.render(<ResetProbe />) })
    let saved = false
    await act(async () => { saved = await reset!() })
    expect(saved).toBe(true)
    // The Add sheet's extras (★I2-I6) go back to off.
    const extras = ['usual', 'range', 'last', 'rising', 'calendar']
    expect(localSet).toHaveBeenCalledWith({ panelLayout: { order: ['follows', 'now', 'chart', 'moments', 'clips', 'streams', ...extras], removed: extras } })
  })

  it('keeps a load failure on screen in full settings until a later load works, and lets it fade in quick settings', async () => {
    vi.useFakeTimers()
    rejectReads = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root?.render(<><Probe id="quick" /><Probe id="full" inline /><Probe id="page" keepLoadError /></>)
      await vi.advanceTimersByTimeAsync(0)
    })
    const status = (id: string) => container?.querySelector(`[data-probe="${id}"]`)?.getAttribute('data-status')
    expect(status('quick')).toBe('Could not load settings')
    expect(status('full')).toBe('Could not load settings')
    expect(status('page')).toBe('Could not load settings')

    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(status('quick')).toBe('')
    // Like Privacy's load error: it does not clear by itself.
    expect(status('full')).toBe('Could not load settings')
    // The StreamPulse page draws the Settings window, and keeps it too.
    expect(status('page')).toBe('Could not load settings')

    // A later read that works clears it.
    rejectReads = false
    await act(async () => {
      for (const listener of storageListeners) listener({ themePreference: { newValue: 'volt' } }, 'sync')
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(status('full')).toBe('')
    expect(status('page')).toBe('')
  })
})
