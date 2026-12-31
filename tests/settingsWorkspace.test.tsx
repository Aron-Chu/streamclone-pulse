// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import { SettingsWindow } from '../src/ui/settingsWindow/SettingsWindow.tsx'
import { SectionBody } from '../src/ui/settingsWindow/sections.tsx'
import { ROWS, SECTIONS } from '../src/ui/settingsWindow/settingsIndex.ts'
import { SAVE_FAILED } from '../src/ui/SaveStatus.tsx'
import { usePulsePreferences } from '../src/ui/usePulsePreferences.ts'
import { DEFAULT_THEME_PREFERENCE } from '../src/shared/storage.ts'
import {
  AUTO_UPDATE_LABEL,
  DENSITY_LABEL,
  DOCK_LABEL,
  LIVE_SETTINGS_TITLE,
  PLACEMENT_LABEL,
  VOD_JUMP_PIN_LABEL,
} from '../src/ui/settingLabels.ts'
import { described, PageRows, switchNamed } from './helpers/pageRows.tsx'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async ({ type }) => {
    if (type === 'HEALTH') return { type: 'HEALTH', ok: true }
    if (type === 'GET_UPDATE_CHECK_CAPABILITY') return { type: 'UPDATE_CHECK_CAPABILITY', supported: false, managedBy: 'development' }
    return { ok: true }
  }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The StreamPulse page's rows (board settings-window, Phase 2): the window's
 * sections, with the page's own rows (kept pictures, the channel cache,
 * sharing, every release note) in place of the ↗ rows.
 */
describe('the StreamPulse page rows', () => {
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

  async function show(...sections: Parameters<typeof PageRows>[0]['sections']) {
    await act(async () => {
      root?.render(<PageRows sections={sections} />)
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    return container!
  }
  const CACHE = 'Cache recently viewed channel data'

  it('does not offer a startup range override for full-stream charts', async () => {
    syncStore.defaultChartWindow = '60m'
    const page = await show('watch', 'chart')
    expect(page.textContent).toContain('Refresh live data automatically')
    expect(page.textContent).not.toContain('Default chart range')
    expect(page.querySelector('#settings-chart-window')).toBeNull()
    expect(syncStore.defaultChartWindow).toBe('60m')
  })

  it('gives each setting the name the Settings window gives it', async () => {
    const page = await show(...SECTIONS.map(item => item.id))
    const full = page.textContent ?? ''
    // The window shows one section at a time: its frame, then every section's rows.
    function EverySection() {
      const preferences = usePulsePreferences()
      return <>{SECTIONS.map(item => <SectionBody key={item.id} section={item.id} preferences={preferences} openOnPage={() => {}} opening={false} />)}</>
    }
    const quick = renderToStaticMarkup(<><SettingsWindow open onClose={() => {}} /><EverySection /></>)
    // C1 (30 Nov): no Density anywhere.
    expect(page.querySelector('[role="radiogroup"][aria-label="Density"]')).toBeNull()
    expect(full).not.toContain(DENSITY_LABEL)
    for (const name of [LIVE_SETTINGS_TITLE, AUTO_UPDATE_LABEL, DOCK_LABEL, VOD_JUMP_PIN_LABEL, PLACEMENT_LABEL]) {
      // The section's name is the window's heading, not a row.
      if (name === LIVE_SETTINGS_TITLE) continue
      // "Where Pulse sits" titles the placement card; "Placement" names its choices.
      if (name === PLACEMENT_LABEL) expect(page.querySelector(`[role="radiogroup"][aria-label="${name}"]`), name).not.toBeNull()
      else expect(full, name).toContain(name)
      expect(quick, name).toContain(name)
    }
    for (const old of ['Show VOD jumps on the chart', 'Overlay placement', 'Live data']) {
      expect(full, old).not.toContain(old)
      expect(quick, old).not.toContain(old)
    }
  })

  it('rolls back the cache switch and keeps the cached count when its write fails', async () => {
    const page = await show('privacy')
    const input = switchNamed(page, CACHE)
    expect(input.checked).toBe(true)
    expect(page.textContent).toContain('2 cached channels')

    rejectWrites = true
    await act(async () => {
      input.click()
      await Promise.resolve()
    })
    expect(syncStore.keepLocalCache).toBe(true)
    expect(input.checked).toBe(true)
    expect(page.textContent).toContain('2 cached channels')
    // The failure shows in the switch's own row, not in a page banner.
    const row = input.closest('.pulse-sw-row')!
    const failure = row.querySelector('.pulse-save-failure')
    expect(failure?.textContent).toBe(SAVE_FAILED)
    expect(failure?.getAttribute('role')).toBe('alert')
    expect(page.querySelector('.pulse-settings-error-banner')).toBeNull()

    // The next change that saves clears it.
    rejectWrites = false
    await act(async () => {
      input.click()
      await Promise.resolve()
    })
    expect(syncStore.keepLocalCache).toBe(false)
    expect(row.querySelector('.pulse-save-failure')).toBeNull()
  })

  it('saves a change without a Saved line, as the window does: the switch shows it', async () => {
    const page = await show('watch')
    const vodPin = switchNamed(page, VOD_JUMP_PIN_LABEL)
    const before = vodPin.checked
    await act(async () => {
      vodPin.click()
      await Promise.resolve()
    })
    expect(vodPin.checked).toBe(!before)
    expect(chrome.storage.sync.set).toHaveBeenCalled()
    expect(page.querySelector('[data-save-state="saved"]')).toBeNull()
    expect(page.textContent).not.toContain('Saved')
  })

  it('says the save failed and puts the switch back when the extension context is gone', async () => {
    const page = await show('privacy')
    const input = switchNamed(page, CACHE)
    expect(input.checked).toBe(true)
    // An extension reload orphans an open tab: chrome.runtime.id disappears and nothing can be saved.
    ;(chrome.runtime as { id?: string }).id = undefined
    await act(async () => {
      input.click()
      await Promise.resolve()
    })
    expect(input.checked).toBe(true)
    expect(syncStore.keepLocalCache).toBe(true)
    expect(chrome.storage.sync.set).not.toHaveBeenCalled()
    expect(input.closest('.pulse-sw-row')?.querySelector('.pulse-save-failure')?.textContent).toBe(SAVE_FAILED)
  })

  it('reports a setting that could not load as a status on its own line, like the section load errors', async () => {
    const get = chrome.storage.sync.get as unknown as ReturnType<typeof vi.fn>
    const read = get.getMockImplementation()!
    get.mockImplementation(async (keys: string | string[] | null) => {
      if (keys === 'vodJumpChartPinEnabled' || (Array.isArray(keys) && keys.includes('vodJumpChartPinEnabled'))) throw new Error('read failed')
      return read(keys)
    })
    const page = await show('watch')
    const vodPin = switchNamed(page, VOD_JUMP_PIN_LABEL)
    expect(vodPin.disabled).toBe(true)
    const row = vodPin.closest('.pulse-sw-row')!
    const message = row.querySelector('.pulse-save-failure')
    expect(message?.textContent).toBe('Could not load this setting')
    expect(message?.getAttribute('role')).toBe('status')
    // Alerts are kept for saves that failed.
    expect(row.querySelector('[role="alert"]')).toBeNull()
  })

  it('Reset look and layout shows an Undo pill that puts the look back', async () => {
    syncStore.themePreference = 'volt'
    const page = await show('panel')
    const reset = [...page.querySelectorAll('button')].find(b => b.textContent?.trim() === ROWS.reset.label)!
    expect(page.querySelector('.pulse-settings-undo-pill')).toBeNull()
    await act(async () => { reset.click(); await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(syncStore.themePreference).toBe(DEFAULT_THEME_PREFERENCE)
    const pill = page.querySelector('.pulse-settings-undo-pill')!
    expect(pill.textContent).toContain('Look and layout reset')
    await act(async () => { pill.querySelector<HTMLButtonElement>('button')!.click(); await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(syncStore.themePreference).toBe('volt')
    expect(page.querySelector('.pulse-settings-undo-pill')).toBeNull()
  })

  it('lays out Panel as the window does: language, where Pulse sits, then the look, then Reset, with no sample beside it', async () => {
    const page = await show('panel', 'chat')
    const panel = page.querySelector('[data-page-rows="panel"]')!
    const cards = panel.querySelectorAll(':scope > .pulse-sw-card')
    expect(cards).toHaveLength(6)
    expect(cards[0]!.getAttribute('data-sw-row')).toBe('language')
    const language = cards[0]!.querySelector<HTMLButtonElement>('[role="combobox"]')!
    expect(language.getAttribute('aria-label')).toContain(ROWS.language.label)
    expect(language.textContent).toContain('Browser default')
    // Where Pulse sits: the three placements, then the chat-closed switch in the same card.
    expect(cards[1]!.querySelector('.pulse-sw-ct')?.textContent).toBe(ROWS.placement.label)
    expect(cards[1]!.querySelectorAll('[role="radiogroup"][aria-label="Placement"] .pulse-placement-mini')).toHaveLength(3)
    expect(switchNamed(cards[1]!, DOCK_LABEL)).not.toBeNull()
    // The look, drawn; then the accents, each with its name; then the panel title field. No Density (C1).
    expect([...cards[2]!.querySelectorAll('[role="radio"] strong')].map(name => name.textContent)).toEqual(['Floating glass', 'Stream light'])
    expect(cards[2]!.querySelectorAll('.pulse-look-mini')).toHaveLength(2)
    expect([...cards[3]!.querySelectorAll('[role="radio"]')].map(choice => choice.textContent)).toEqual(['Calm', 'Lively', 'Still'])
    expect(cards[4]!.querySelector('[role="radiogroup"][aria-label="Accent"] [aria-checked="true"] strong')?.textContent).toBe('Volt')
    expect(panel.querySelector('[role="radiogroup"][aria-label="Density"]')).toBeNull()
    expect(cards[5]!.querySelector('[data-panel-title-row] label')?.textContent).toBe('Panel title')
    // Reset closes the section.
    expect(panel.lastElementChild?.querySelector('button')?.textContent?.trim()).toBe(ROWS.reset.label)
    // No sample panel and no "?" help links (board: one window, no sample).
    expect(page.querySelector('.pulse-settings-preview, .pulse-settings-sample-tag, a.pulse-settings-helpq')).toBeNull()
    // Chat: one page. Your message on top, then chat effects (All · No motion · Off), then the parts to pick.
    const chat = page.querySelector('[data-page-rows="chat"]')!
    const effects = chat.querySelector(`[role="radiogroup"][aria-label="${ROWS.chatEffects.label}"]`)!
    expect([...effects.querySelectorAll('[role="radio"]')].map(option => option.textContent)).toEqual(['All', 'No motion', 'Off'])
    const sample = chat.querySelector('[data-chat-page]')!
    const make = chat.querySelector('.pulse-cp-make')!
    expect(sample.compareDocumentPosition(effects) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(effects.compareDocumentPosition(make) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect([...make.querySelectorAll('[role="tab"] span')].map(tab => tab.textContent)).toEqual(['Colour', 'Motion', 'Frame'])
    expect(chat.querySelector('details')).toBeNull()
    // Moment pictures lives in Privacy & data only.
    expect(page.textContent).not.toContain(ROWS.momentPictures.label)
  })

  it('uses the plain copy for each Panel and While you watch setting', async () => {
    const page = await show('panel', 'watch')
    const text = page.textContent ?? ''
    for (const copy of ['A flag where you jumped in a replay.', 'Keeps the chart and viewer count current.', 'Keep Pulse visible when chat closes', 'Inside chat', 'Floating right', 'Floating below']) {
      expect(text, copy).toContain(copy)
    }
    for (const old of ['Dock when chat is closed', 'Sidebar', 'Right dock', 'Bottom dock', 'Keep playback seeking enabled', 'Auto-update live activity', 'Appearance & placement']) {
      expect(text, old).not.toContain(old)
    }
    // Placement names carry no sublines.
    expect(page.querySelector('.pulse-settings-choice-card small')).toBeNull()
  })

  it('keeps Moment pictures in Privacy & data, once, in the words the Settings window uses', async () => {
    const page = await show('privacy')
    const pictures = switchNamed(page, ROWS.momentPictures.label)
    expect(described(pictures)).toBe('Frames for Top moments, saves and History. Kept on this device.')
    expect(ROWS.momentPictures.hint).toBe('Frames for Top moments, saves and History. Kept on this device.')
  })

  it('drops the repeated Privacy and Terms links from Privacy & Data', async () => {
    const page = await show('privacy')
    expect(page.querySelector('.pulse-settings-policy-links')).toBeNull()
    expect(page.textContent).not.toContain('Read the privacy policy')
    expect(page.textContent).not.toContain('Terms of use')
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
        root?.render(<PageRows sections={['panel']} />)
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
      root?.render(<PageRows sections={['panel']} />)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(container?.querySelector('[data-legacy-watchlist-review="true"]')).toBeNull()
  })

  it('keeps a legacy-only channel under Saved channels to confirm with Try again on HTTP 409, persists across reopen, and clears on retry success', async () => {
    const mockedSend = vi.mocked(sendBackgroundMessage)
    const defaultImpl = mockedSend.getMockImplementation()
    let legacyState: 'pending' | 'cap' | 'protected' = 'pending'
    mockedSend.mockImplementation(async (message: { type: string; login?: string }) => {
      if (message.type === 'HEALTH') return { type: 'HEALTH', ok: true }
      if (message.type === 'GET_UPDATE_CHECK_CAPABILITY') return { type: 'UPDATE_CHECK_CAPABILITY', supported: false, managedBy: 'development' }
      if (message.type === 'LIST_WATCHLIST') {
        return {
          type: 'WATCHLIST',
          channels: ['confirmedchan', 'legacyonlychan'],
          sync: {
            overall: legacyState === 'cap' ? 'cap' : 'protected',
            channels: {
              confirmedchan: { state: 'protected' },
              ...(legacyState === 'cap' ? { legacyonlychan: { state: 'cap', operation: 'add', status: 409, message: 'protect_cap_reached' } } : {}),
              ...(legacyState === 'protected' ? { legacyonlychan: { state: 'protected', operation: 'add' } } : {}),
            },
            serverConfirmed: legacyState === 'protected' ? ['confirmedchan', 'legacyonlychan'] : ['confirmedchan'],
            tombstones: [],
            ...(legacyState === 'protected' ? {} : { legacyUnconfirmed: ['legacyonlychan'] }),
          },
        }
      }
      if (message.type === 'ADD_WATCHLIST' && message.login === 'legacyonlychan') {
        if (legacyState === 'pending') {
          legacyState = 'cap'
          return {
            type: 'WATCHLIST',
            channels: ['confirmedchan', 'legacyonlychan'],
            sync: {
              overall: 'cap',
              channels: {
                confirmedchan: { state: 'protected' },
                legacyonlychan: { state: 'cap', operation: 'add', status: 409, message: 'protect_cap_reached' },
              },
              serverConfirmed: ['confirmedchan'],
              tombstones: [],
              legacyUnconfirmed: ['legacyonlychan'],
            },
          }
        }
        legacyState = 'protected'
        return {
          type: 'WATCHLIST',
          channels: ['confirmedchan', 'legacyonlychan'],
          sync: {
            overall: 'protected',
            channels: {
              confirmedchan: { state: 'protected' },
              legacyonlychan: { state: 'protected', operation: 'add' },
            },
            serverConfirmed: ['confirmedchan', 'legacyonlychan'],
            tombstones: [],
          },
        }
      }
      return { ok: true }
    })

    try {
      await act(async () => {
        root?.render(<PageRows sections={['panel']} />)
        await Promise.resolve()
        await Promise.resolve()
      })

      const row1 = container?.querySelector('[data-legacy-watchlist-channel="legacyonlychan"]')
      expect(row1).not.toBeNull()
      const confirmBtn = Array.from(row1?.querySelectorAll('button') ?? []).find(btn => btn.textContent === 'Confirm & sync') as HTMLButtonElement | undefined
      expect(confirmBtn).toBeTruthy()

      // First click returns 409 (cap): row remains visible with limit explanation and Try again button.
      await act(async () => {
        confirmBtn!.click()
        await Promise.resolve()
        await Promise.resolve()
      })
      const rowAfterCap = container?.querySelector('[data-legacy-watchlist-channel="legacyonlychan"]')
      expect(rowAfterCap).not.toBeNull()
      expect(rowAfterCap?.textContent).toContain('Watchlist is full. Free a slot, then try again.')
      expect(Array.from(rowAfterCap?.querySelectorAll('button') ?? []).some(btn => btn.textContent === 'Try again')).toBe(true)

      // Reopen Settings: persisted cap state still shows the limit explanation and Try again button.
      await act(async () => {
        root?.unmount()
      })
      root = createRoot(container!)
      await act(async () => {
        root?.render(<PageRows sections={['panel']} />)
        await Promise.resolve()
        await Promise.resolve()
      })
      const reopenedRow = container?.querySelector('[data-legacy-watchlist-channel="legacyonlychan"]')
      expect(reopenedRow).not.toBeNull()
      expect(reopenedRow?.textContent).toContain('Watchlist is full. Free a slot, then try again.')
      const tryAgainBtn = Array.from(reopenedRow?.querySelectorAll('button') ?? []).find(btn => btn.textContent === 'Try again') as HTMLButtonElement | undefined
      expect(tryAgainBtn).toBeTruthy()

      // Click Try again after freeing a slot: shows success message and removes the row.
      await act(async () => {
        tryAgainBtn!.click()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(container?.querySelector('[data-legacy-watchlist-channel="legacyonlychan"]')).toBeNull()
      expect(container?.textContent).toContain('Confirmed and synced legacyonlychan')
    } finally {
      if (defaultImpl) mockedSend.mockImplementation(defaultImpl)
    }
  })
})
