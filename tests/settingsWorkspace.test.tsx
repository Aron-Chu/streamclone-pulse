// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SettingsWorkspace } from '../src/ui/SettingsWorkspace.tsx'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import { PulseSettingsPanel } from '../src/ui/PulseSettingsPanel.tsx'
import {
  AUTO_UPDATE_LABEL,
  DENSITY_LABEL,
  DOCK_LABEL,
  LIVE_SETTINGS_TITLE,
  PLACEMENT_LABEL,
  VOD_JUMP_PIN_LABEL,
} from '../src/ui/settingLabels.ts'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async ({ type }) => {
    if (type === 'HEALTH') return { type: 'HEALTH', ok: true }
    if (type === 'GET_UPDATE_CHECK_CAPABILITY') return { type: 'UPDATE_CHECK_CAPABILITY', supported: false, managedBy: 'development' }
    return { ok: true }
  }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('SettingsWorkspace privacy and cache', () => {
  let root: Root | null = null
  let container: HTMLDivElement | null = null
  let syncStore: Record<string, unknown>
  let sessionStore: Record<string, unknown>
  let rejectWrites: boolean

  beforeEach(() => {
    syncStore = { themePreference: 'volt', keepLocalCache: true }
    sessionStore = { 'pulse:channel-a': {}, 'pulse:channel-b': {} }
    rejectWrites = false
    vi.stubGlobal('chrome', {
      runtime: { id: 'test-ext', getManifest: () => ({ version: '0.2.1' }) },
      storage: {
        sync: {
          get: vi.fn(async (keys: string | string[] | null) => {
            if (keys === null) return { ...syncStore }
            const list = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys)
            return Object.fromEntries(list.map(k => [k, syncStore[k]]))
          }),
          set: vi.fn(async (items: Record<string, unknown>) => {
            if (rejectWrites) throw new Error('write failed')
            Object.assign(syncStore, items)
          }),
        },
        local: {
          get: vi.fn(async () => ({})),
          set: vi.fn(async () => {}),
        },
        session: {
          get: vi.fn(async () => ({ ...sessionStore })),
          remove: vi.fn(async () => {}),
        },
        onChanged: {
          addListener: vi.fn(),
          removeListener: vi.fn(),
        },
      },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root?.unmount())
    root = null
    container?.remove()
    container = null
    vi.unstubAllGlobals()
  })

  it('does not offer a startup range override for full-stream charts', async () => {
    syncStore.defaultChartWindow = '60m'
    await act(async () => {
      root?.render(<SettingsWorkspace activeSection="pulse" />)
      await Promise.resolve()
    })
    expect(container?.textContent).toContain('Refresh live data automatically')
    expect(container?.textContent).not.toContain('Default chart range')
    expect(container?.querySelector('#settings-chart-window')).toBeNull()
    expect(syncStore.defaultChartWindow).toBe('60m')
  })

  it('gives each setting the name quick settings gives it', async () => {
    await act(async () => {
      root?.render(<SettingsWorkspace activeSection="pulse" />)
      await Promise.resolve()
    })
    const full = container?.textContent ?? ''
    const quick = renderToStaticMarkup(<PulseSettingsPanel />)
    for (const name of [LIVE_SETTINGS_TITLE, AUTO_UPDATE_LABEL, DOCK_LABEL, VOD_JUMP_PIN_LABEL, DENSITY_LABEL, PLACEMENT_LABEL]) {
      expect(full, name).toContain(name)
      expect(quick, name).toContain(name)
    }
    for (const old of ['Show VOD jumps on the chart', 'Overlay placement', 'Live data']) {
      expect(full, old).not.toContain(old)
      expect(quick, old).not.toContain(old)
    }
  })

  it('rolls back checkbox state and preserves cached count on write failure', async () => {
    await act(async () => {
      root?.render(<SettingsWorkspace activeSection="privacy" />)
      await Promise.resolve()
    })

    const input = container?.querySelector('input[type="checkbox"]') as HTMLInputElement
    expect(input.checked).toBe(true)
    expect(container?.textContent).toContain('2 cached channels')

    rejectWrites = true
    await act(async () => {
      input.click()
      await Promise.resolve()
    })

    // sync store should not have changed
    expect(syncStore.keepLocalCache).toBe(true)
    // state must roll back to true
    expect(input.checked).toBe(true)
    // cache entry count must be preserved (not set to 0)
    expect(container?.textContent).toContain('2 cached channels')
    // actionable error banner displayed
    expect(container?.textContent).toContain('Could not update cache preference. Changes were reverted.')

    // dismiss error
    const dismissBtn = container?.querySelector('.pulse-settings-error-banner button') as HTMLButtonElement
    expect(dismissBtn).toBeTruthy()
    await act(async () => {
      dismissBtn.click()
      await Promise.resolve()
    })
    expect(container?.querySelector('.pulse-settings-error-banner')).toBeNull()
  })

  it('shows preserved legacy-only channels in Settings and syncs or removes them on click', async () => {
    const mockedSend = vi.mocked(sendBackgroundMessage)
    let legacyUnconfirmed = ['legacyonlychan', 'unwantedchan']
    const defaultImpl = mockedSend.getMockImplementation()
    mockedSend.mockImplementation(async (message: { type: string; login?: string }) => {
      if (message.type === 'HEALTH') return { type: 'HEALTH', ok: true }
      if (message.type === 'GET_UPDATE_CHECK_CAPABILITY') return { type: 'UPDATE_CHECK_CAPABILITY', supported: false, managedBy: 'development' }
      if (message.type === 'LIST_WATCHLIST') {
        return {
          type: 'WATCHLIST',
          channels: ['confirmedchan', ...legacyUnconfirmed],
          sync: {
            overall: 'protected',
            channels: { confirmedchan: { state: 'protected' } },
            serverConfirmed: ['confirmedchan'],
            tombstones: [],
            legacyUnconfirmed: [...legacyUnconfirmed],
          },
        }
      }
      if (message.type === 'ADD_WATCHLIST' && message.login) {
        legacyUnconfirmed = legacyUnconfirmed.filter(item => item !== message.login)
        return {
          type: 'WATCHLIST',
          channels: ['confirmedchan', message.login, ...legacyUnconfirmed],
          sync: {
            overall: 'protected',
            channels: {
              confirmedchan: { state: 'protected' },
              [message.login]: { state: 'protected', operation: 'add' },
            },
            serverConfirmed: ['confirmedchan', message.login],
            tombstones: [],
            ...(legacyUnconfirmed.length > 0 ? { legacyUnconfirmed: [...legacyUnconfirmed] } : {}),
          },
        }
      }
      if (message.type === 'REMOVE_WATCHLIST' && message.login) {
        legacyUnconfirmed = legacyUnconfirmed.filter(item => item !== message.login)
        return {
          type: 'WATCHLIST',
          channels: ['confirmedchan', 'legacyonlychan', ...legacyUnconfirmed],
          sync: {
            overall: 'protected',
            channels: {
              confirmedchan: { state: 'protected' },
              legacyonlychan: { state: 'protected' },
            },
            serverConfirmed: ['confirmedchan', 'legacyonlychan'],
            tombstones: [],
            ...(legacyUnconfirmed.length > 0 ? { legacyUnconfirmed: [...legacyUnconfirmed] } : {}),
          },
        }
      }
      return { ok: true }
    })

    try {
      await act(async () => {
        root?.render(<SettingsWorkspace activeSection="pulse" />)
        await Promise.resolve()
        await Promise.resolve()
      })

      const reviewCard = container?.querySelector('[data-legacy-watchlist-review="true"]')
      expect(reviewCard).not.toBeNull()
      expect(container?.querySelector('[data-legacy-watchlist-channel="confirmedchan"]')).toBeNull()
      const legacyRow = container?.querySelector('[data-legacy-watchlist-channel="legacyonlychan"]')
      expect(legacyRow).not.toBeNull()

      const confirmBtn = Array.from(legacyRow?.querySelectorAll('button') ?? []).find(btn => btn.textContent?.includes('Confirm & sync')) as HTMLButtonElement | undefined
      expect(confirmBtn).toBeTruthy()
      await act(async () => {
        confirmBtn!.click()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(mockedSend).toHaveBeenCalledWith({ type: 'ADD_WATCHLIST', login: 'legacyonlychan' })
      expect(container?.querySelector('[data-legacy-watchlist-channel="legacyonlychan"]')).toBeNull()
      expect(reviewCard?.textContent).toContain('Confirmed and synced legacyonlychan')

      const unwantedRow = container?.querySelector('[data-legacy-watchlist-channel="unwantedchan"]')
      const removeBtn = Array.from(unwantedRow?.querySelectorAll('button') ?? []).find(btn => btn.textContent === 'Remove') as HTMLButtonElement | undefined
      expect(removeBtn).toBeTruthy()
      await act(async () => {
        removeBtn!.click()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(mockedSend).toHaveBeenCalledWith({ type: 'REMOVE_WATCHLIST', login: 'unwantedchan' })
      expect(container?.querySelector('[data-legacy-watchlist-channel="unwantedchan"]')).toBeNull()
      expect(container?.textContent).toContain('Removed unwantedchan')
    } finally {
      if (defaultImpl) mockedSend.mockImplementation(defaultImpl)
    }
  })

  it('hides the legacy watchlist review card when no unconfirmed legacy channels exist', async () => {
    await act(async () => {
      root?.render(<SettingsWorkspace activeSection="pulse" />)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(container?.querySelector('[data-legacy-watchlist-review="true"]')).toBeNull()
  })
})
