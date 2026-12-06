// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StreamRecapSection } from '../src/ui/StreamRecapSection.tsx'
import { PastVodsSection } from '../src/ui/PastVodsSection.tsx'
import { Overlay } from '../src/ui/Overlay.tsx'
import { SettingsWindow } from '../src/ui/settingsWindow/SettingsWindow.tsx'
import { EXIT_MS } from '../src/ui/useExitPresence.ts'
import type { OverlayMode } from '../src/shared/storage.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'
import type { ExtensionVodPulseResponse } from '../src/types/vodPulseTypes.ts'
import { vodPulseToChannelPayload } from '../src/vod/vodPulseToChannelPayload.ts'

// A connected tab: the health check answers, so the Settings window shows its
// sections (a tab that lost the extension shows only Reload page).
vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async (message: { type: string }) => (message.type === 'HEALTH' ? { type: 'HEALTH', ok: true } : { ok: false })),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// jsdom has no showModal() or close().
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})

const VOD_ID = '2903671992'
const VOD: TwitchPageContext = { kind: 'vod', login: null, vodId: VOD_ID }

function finishedVod(): ExtensionVodPulseResponse {
  const points = []
  for (let offset = 50; offset <= 7_730; offset += 60) points.push({ offsetSeconds: offset, chatPerMin: 40, emotesPerMin: 9, viewers: 9_000 })
  return {
    mode: 'vod',
    vodId: VOD_ID,
    provisional: false,
    channelLogin: 'jerma985',
    streamId: 'stream-jerma',
    coverageStatus: 'ready',
    startedAt: '2026-10-17T22:00:00.000Z',
    durationSeconds: 7_800,
    timeline: { bucketSeconds: 60, points },
  } as ExtensionVodPulseResponse
}

async function settle(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) await act(async () => { await Promise.resolve() })
}

describe('panel motion: the Settings window and leaving', () => {
  let node: HTMLDivElement
  let root: Root

  beforeEach(() => {
    // As if the worker had already injected content/recap.js.
    globalThis.__pulseRecap = { StreamRecapSection, PastVodsSection }
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.2' }), getURL: (path: string) => path },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    globalThis.__pulseSettingsWindow = SettingsWindow
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    delete globalThis.__pulseSettingsWindow
    delete globalThis.__pulseSettingsWindowHost
    delete globalThis.__pulseRecap
    delete globalThis.__pulseRecapHost
    vi.unstubAllGlobals()
  })

  async function open(overlayMode: OverlayMode = 'expanded', onOverlayModeChange?: (mode: OverlayMode) => void): Promise<void> {
    const vodPulse = finishedVod()
    const payload = vodPulseToChannelPayload(vodPulse, 'jerma985')
    await act(async () => {
      root.render(
        <Overlay
          login="jerma985"
          context={VOD}
          payload={payload}
          vodPulse={vodPulse}
          vodPulseLoading={false}
          effectivePlacement="right"
          overlayMode={overlayMode}
          sidebarPart="full"
          sessionOpenedAtMs={1}
          onOverlayModeChange={onOverlayModeChange}
        />,
      )
    })
    await settle()
  }

  const gear = () => node.querySelector<HTMLButtonElement>('button[data-pulse-settings-entry="bottom-bar"]')!
  // The window is drawn through a portal, outside the panel's own node.
  const shown = () => document.querySelector<HTMLDialogElement>('#pulse-sw[open]')
  const dialog = () => document.querySelector<HTMLDialogElement>('#pulse-sw')!
  /** A whole press: down, then the click, on the same element. */
  const press = (target: EventTarget) => act(async () => {
    target.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
  })

  it('the Settings window opens over the same chart, and Esc closes it', async () => {
    await open()
    const chart = node.querySelector('[data-chart-surface]')
    expect(chart).not.toBeNull()

    await act(async () => { gear().click() })
    expect(shown()).not.toBeNull()
    expect(gear().getAttribute('aria-expanded')).toBe('true')
    expect(gear().getAttribute('aria-controls')).toBe('pulse-sw')
    expect(node.querySelector('[data-chart-surface]')).toBe(chart)
    expect(chart!.closest<HTMLElement>('.pulse-workspace')!.style.display).toBe('')

    // Esc fires the dialog's cancel: Pulse closes it and keeps the window for the next opening.
    await act(async () => { dialog().dispatchEvent(new Event('cancel', { cancelable: true })) })
    expect(shown()).toBeNull()
    expect(document.querySelector('#pulse-sw')).not.toBeNull()
    expect(gear().getAttribute('aria-expanded')).toBe('false')
    expect(gear().hasAttribute('aria-controls')).toBe(false)
    expect(node.querySelector('[data-chart-surface]')).toBe(chart)
  })

  it('a press on the dimmed page closes the window; a press inside it does not', async () => {
    await open()
    // The window is modal, so it needs no outside-press listeners on Twitch's page.
    const added = vi.spyOn(document, 'addEventListener')
    await act(async () => { gear().click() })
    expect(added.mock.calls.filter(([type, , options]) => (type === 'pointerdown' || type === 'keydown') && options === true)).toEqual([])

    await press(document.querySelector('#pulse-sw [data-sw-section="chart"]')!)
    expect(shown()).not.toBeNull()
    // A press that starts inside and ends on the backdrop is a drag, not a click outside.
    await act(async () => {
      document.querySelector('#pulse-sw [data-sw-section="chart"]')!.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
      dialog().dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    })
    expect(shown()).not.toBeNull()

    await press(dialog())
    expect(shown()).toBeNull()
    expect(gear().getAttribute('aria-expanded')).toBe('false')
  })

  it('keys pressed in the window never reach Twitch’s page; keys on the page still do', async () => {
    const heard: string[] = []
    const listen = (event: KeyboardEvent) => { heard.push(event.key) }
    window.addEventListener('keydown', listen)
    const key = (target: EventTarget, value: string) => act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true })) })
    try {
      await open()
      await act(async () => { gear().click() })
      const search = document.querySelector<HTMLInputElement>('#pulse-sw input[aria-label="Search settings"]')!
      // Twitch's player keys: f, m, k, t and /.
      for (const value of ['f', 'm', 'k', 't', '/']) await key(search, value)
      await key(document.querySelector('#pulse-sw [role="tab"][aria-selected="true"]')!, 'ArrowDown')
      expect(heard).toEqual([])
      // The window still hears them: the arrow moved to Chart.
      expect(document.querySelector('#pulse-sw [role="tab"][aria-selected="true"]')!.getAttribute('data-sw-section')).toBe('chart')

      await key(document.body, 'f')
      expect(heard).toEqual(['f'])

      // Closed, the window holds no keys back.
      await act(async () => { dialog().dispatchEvent(new Event('cancel', { cancelable: true })) })
      await key(document.body, 'm')
      expect(heard).toEqual(['f', 'm'])
    } finally {
      window.removeEventListener('keydown', listen)
    }
  })

  it('the window closes when the panel goes away, so it never comes back open', async () => {
    await open()
    await act(async () => { gear().click() })
    expect(shown()).not.toBeNull()
    await open('mini')
    expect(shown()).toBeNull()
    await open('expanded')
    expect(shown()).toBeNull()
    expect(gear().getAttribute('aria-expanded')).toBe('false')
  })

  it('Hide plays the exit before the mode changes, out of the way meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const changed = vi.fn()
      await open('expanded', changed)
      await act(async () => { node.querySelector<HTMLButtonElement>('button[title="Hide overlay"]')!.click() })
      const shell = node.querySelector<HTMLElement>('section.pulse-shell')!
      expect(shell.classList.contains('pulse-exit')).toBe(true)
      expect(shell.getAttribute('aria-hidden')).toBe('true')
      expect(shell.hasAttribute('inert')).toBe(true)
      expect(changed).not.toHaveBeenCalled()

      await act(async () => { vi.advanceTimersByTime(EXIT_MS) })
      await settle()
      expect(changed).toHaveBeenCalledExactlyOnceWith('collapsed')
      // Until the new mode arrives, the old shell stays gone rather than flashing back.
      expect(node.querySelector('section.pulse-shell')!.classList.contains('pulse-exit')).toBe(true)

      await open('collapsed', changed)
      const pill = node.querySelector<HTMLElement>('section.pulse-shell')!
      expect(pill.classList.contains('mode-collapsed')).toBe(true)
      expect(pill.classList.contains('pulse-exit')).toBe(false)
      expect(pill.hasAttribute('inert')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})
