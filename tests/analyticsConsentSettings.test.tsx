// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// Exercise the opted-in path in isolation while release diagnostics stay disabled.
vi.mock('../src/shared/diagnosticsBuild.ts', () => ({ EXTENSION_DIAGNOSTICS_INGEST_ENABLED: true }))

import { described, PageRows, switchNamed } from './helpers/pageRows.tsx'
import { DIAGNOSTICS_CONSENT_STORAGE } from '../src/shared/diagnosticsConsent.ts'

vi.mock('../src/shared/extensionAnalytics.ts', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/shared/extensionAnalytics.ts')>()),
  EXTENSION_ANALYTICS_INGEST_ENABLED: true,
}))
vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: vi.fn(async () => ({ ok: true })) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('analytics consent in open settings', () => {
  let root: Root
  let container: HTMLDivElement
  let local: Record<string, unknown>
  let listeners: Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>
  let sendMessage: ReturnType<typeof vi.fn>
  const key = 'pulse-analytics-consent-v1'
  const grant = { schemaVersion: 2, granted: true, updatedAt: 1 }

  beforeEach(() => {
    local = { [key]: grant }
    listeners = new Set()
    sendMessage = vi.fn(async (message: { type: string }) => message.type === 'PREPARE_ANALYTICS_CONSENT_GRANT'
      ? { ok: true, grantTicket: '00000000-0000-4000-8000-000000000001' }
      : { ok: true })
    vi.stubGlobal('chrome', {
      runtime: { id: 'test-ext', getManifest: () => ({ version: '0.2.6' }), sendMessage },
      storage: {
        local: {
          get: vi.fn(async (name: string) => ({ [name]: local[name] })),
          set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(local, items) }),
          remove: vi.fn(async (name: string) => { delete local[name] }),
        },
        sync: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
        session: { get: vi.fn(async () => ({})), remove: vi.fn(async () => {}) },
        onChanged: {
          addListener: (listener: typeof listeners extends Set<infer T> ? T : never) => listeners.add(listener),
          removeListener: (listener: typeof listeners extends Set<infer T> ? T : never) => listeners.delete(listener),
        },
      },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  const toggle = (): HTMLInputElement => switchNamed(container, 'Share anonymous product usage')

  function turnOffButton(): HTMLButtonElement {
    const button = [...container.querySelectorAll('button')].find(node => node.textContent === 'Turn off sharing')
    if (!button) throw new Error('Missing explicit turn-off control')
    return button
  }

  /** Holds the first consent read only: the Twitch follows row on the same page reads storage.local too. */
  function holdConsentRead(hold: (resolve: (value: Record<string, unknown>) => void) => void, storageKey = key): void {
    const read = vi.mocked(chrome.storage.local.get)
    const normal = read.getMockImplementation() as (name: string) => Promise<Record<string, unknown>>
    let held = false
    read.mockImplementation(((name: string) => {
      if (name !== storageKey || held) return normal(name)
      held = true
      return new Promise(hold)
    }) as never)
  }

  it('associates the sharing purpose, scope, processor and withdrawal limits with the control', async () => {
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    const description = described(toggle())
    expect(description).toMatch(/Pulse receives data without a reported error and when a panel rendering error is shown/)
    expect(description).toMatch(/aggregate counts to PostHog/)
    expect(description).toMatch(/stops new events from this browser/)
    expect(description).toMatch(/Events already sent to StreamPulse may still be added to totals sent to PostHog/)
    expect(description).toMatch(/event retention period is six months/)
    expect(description).toMatch(/monthly batches/)
    expect(description).toMatch(/up to about two additional months/)
    expect(description).toMatch(/about two weeks after deletion/)
  })

  it('reflects a withdrawal made in another context', async () => {
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    expect(toggle().checked).toBe(true)
    delete local[key]
    await act(async () => { for (const listener of listeners) listener({ [key]: { oldValue: grant } }, 'local') })
    expect(toggle().checked).toBe(false)
  })

  it('still shows an existing analytics grant if the unrelated cache count cannot load', async () => {
    vi.mocked(chrome.storage.session.get).mockRejectedValueOnce(new Error('cache unavailable'))
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    expect(toggle().checked).toBe(true)
    expect(container.textContent).toContain('Could not load privacy settings')
  })

  it('does not wait for a stalled cache count before displaying the analytics choice', async () => {
    let resumeCache!: (value: Record<string, unknown>) => void
    vi.mocked(chrome.storage.session.get).mockImplementationOnce(() => new Promise(resolve => { resumeCache = resolve }))
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    expect(toggle().checked).toBe(true)
    expect(toggle().disabled).toBe(false)
    await act(async () => { resumeCache({}) })
  })

  it('prepares a grant before the click and keeps the off switch disabled until ready', async () => {
    delete local[key]
    let finishPrepare!: (value: { ok: boolean; grantTicket: string }) => void
    sendMessage.mockImplementationOnce(() => new Promise(resolve => { finishPrepare = resolve }))
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    expect(toggle().checked).toBe(false)
    expect(toggle().disabled).toBe(true)
    expect(container.textContent).toContain('Preparing the sharing control')
    const grantTicket = '00000000-0000-4000-8000-000000000002'
    await act(async () => { finishPrepare({ ok: true, grantTicket }) })
    expect(toggle().disabled).toBe(false)
    await act(async () => { toggle().click() })
    expect(sendMessage).toHaveBeenCalledWith({ type: 'SET_ANALYTICS_CONSENT', granted: true, grantTicket })
    expect(toggle().checked).toBe(true)
  })

  it('allows the user to retry when preparing a grant fails', async () => {
    delete local[key]
    sendMessage.mockResolvedValueOnce({ ok: false })
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    expect(toggle().disabled).toBe(true)
    expect(container.textContent).toContain('Unable to prepare the sharing control')
    const retry = [...container.querySelectorAll('button')].find(node => node.textContent === 'Try again')
    if (!retry) throw new Error('Missing retry control')
    await act(async () => { retry.click() })
    expect(toggle().disabled).toBe(false)
  })

  it('allows an explicit withdrawal while a consent read is pending and ignores the stale result', async () => {
    let resumeRead!: (value: Record<string, unknown>) => void
    holdConsentRead(resolve => { resumeRead = resolve })
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    expect(toggle().disabled).toBe(true)
    expect(container.textContent).toContain('Checking your saved analytics choice')
    await act(async () => { turnOffButton().click() })
    expect(sendMessage).toHaveBeenCalledWith({ type: 'SET_ANALYTICS_CONSENT', granted: false })
    await act(async () => { resumeRead({ [key]: grant }) })
    expect(toggle().checked).toBe(false)
    expect(toggle().disabled).toBe(false)
  })

  it('shows an unavailable state and permits withdrawal if the analytics consent read fails', async () => {
    vi.mocked(chrome.storage.local.get).mockImplementation(async name => {
      if (name === key) throw new Error('consent read unavailable')
      return {}
    })
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    expect(toggle().disabled).toBe(true)
    expect(container.textContent).toContain('Unable to check your saved analytics choice')
    await act(async () => { turnOffButton().click() })
    expect(sendMessage).toHaveBeenCalledWith({ type: 'SET_ANALYTICS_CONSENT', granted: false })
    expect(toggle().checked).toBe(false)
    expect(toggle().disabled).toBe(false)
  })

  it('keeps the choice unavailable if forced withdrawal fails', async () => {
    vi.mocked(chrome.storage.local.get).mockImplementation(async name => {
      if (name === key) throw new Error('consent read unavailable')
      return {}
    })
    sendMessage.mockResolvedValueOnce({ ok: false })
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    await act(async () => { turnOffButton().click() })
    expect(toggle().disabled).toBe(true)
    expect(turnOffButton().disabled).toBe(false)
    expect(container.textContent).toContain('Unable to check your saved analytics choice')
    expect(container.textContent).toContain('Could not save analytics sharing')
  })

  it('does not remain stuck loading when withdrawal fails during an earlier read', async () => {
    let resumeRead!: (value: Record<string, unknown>) => void
    holdConsentRead(resolve => { resumeRead = resolve })
    sendMessage.mockResolvedValueOnce({ ok: false })
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    await act(async () => { turnOffButton().click() })
    await act(async () => { resumeRead({ [key]: grant }) })
    expect(toggle().disabled).toBe(true)
    expect(container.textContent).toContain('Unable to check your saved analytics choice')
    await act(async () => { turnOffButton().click() })
    expect(toggle().checked).toBe(false)
    expect(toggle().disabled).toBe(false)
  })

  it('does not restore a stale initial grant after a withdrawal', async () => {
    let resumeRead!: (value: Record<string, unknown>) => void
    holdConsentRead(resolve => { resumeRead = resolve })
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    delete local[key]
    await act(async () => { for (const listener of listeners) listener({ [key]: { oldValue: grant } }, 'local') })
    await act(async () => { resumeRead({ [key]: grant }) })
    expect(toggle().checked).toBe(false)
  })

  it('does not undo a newer withdrawal when an older save response fails', async () => {
    let rejectSave!: (error: Error) => void
    sendMessage.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectSave = reject }))
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    expect(toggle().checked).toBe(true)
    await act(async () => { toggle().click() })
    expect(toggle().disabled).toBe(true)
    delete local[key]
    await act(async () => { for (const listener of listeners) listener({ [key]: { oldValue: grant } }, 'local') })
    await act(async () => { rejectSave(new Error('response lost')) })
    expect(toggle().checked).toBe(false)
    expect(container.textContent).toContain('Could not save analytics sharing')
  })

  describe('crash diagnostics consent in open settings', () => {
    const diagKey = DIAGNOSTICS_CONSENT_STORAGE
    const diagGrant = { schemaVersion: 2, enabled: true, updatedAt: 1 }
    const diagToggle = (): HTMLInputElement => switchNamed(container, 'Share crash diagnostics')

    it('discloses crash retention and withdrawal before opt-in', async () => {
      await act(async () => { root.render(<PageRows sections={['privacy']} />) })
      expect(diagToggle().checked).toBe(false)
      const description = described(diagToggle())
      expect(description).toContain('Sentry, which stores them in the United States for 90 days')
      expect(description).toContain('Turning this off stops new reports')
      expect(described(toggle())).not.toContain('90 days')
    })

    it('reflects diagnostics consent grants and withdrawals made in another settings page', async () => {
      await act(async () => { root.render(<PageRows sections={['privacy']} />) })
      expect(diagToggle().checked).toBe(false)
      local[diagKey] = diagGrant
      await act(async () => { for (const listener of listeners) listener({ [diagKey]: { newValue: diagGrant } }, 'local') })
      expect(diagToggle().checked).toBe(true)
      delete local[diagKey]
      await act(async () => { for (const listener of listeners) listener({ [diagKey]: { oldValue: diagGrant } }, 'local') })
      expect(diagToggle().checked).toBe(false)
    })

    it('shows a saved diagnostics grant and allows withdrawal when the cache read fails', async () => {
      local[diagKey] = diagGrant
      vi.mocked(chrome.storage.session.get).mockRejectedValueOnce(new Error('cache unavailable'))
      await act(async () => { root.render(<PageRows sections={['privacy']} />) })
      expect(container.textContent).toContain('Could not load privacy settings')
      expect(diagToggle().checked).toBe(true)
      await act(async () => {
        diagToggle().click()
        await vi.waitFor(() => expect(chrome.storage.local.remove).toHaveBeenCalledWith(diagKey))
      })
      expect(diagToggle().checked).toBe(false)
      expect(local[diagKey]).toBeUndefined()
    })

    it('shows a saved diagnostics grant before a stalled cache read finishes', async () => {
      local[diagKey] = diagGrant
      let resumeCache!: (value: Record<string, unknown>) => void
      vi.mocked(chrome.storage.session.get).mockImplementationOnce(() => new Promise(resolve => { resumeCache = resolve }))
      await act(async () => { root.render(<PageRows sections={['privacy']} />) })
      expect(diagToggle().checked).toBe(true)
      await act(async () => { resumeCache({}) })
    })

    it('does not overwrite a newer diagnostics toggle when the initial load resolves with false', async () => {
      let resumeDiagnostics!: (value: Record<string, unknown>) => void
      holdConsentRead(resolve => { resumeDiagnostics = resolve }, diagKey)
      await act(async () => { root.render(<PageRows sections={['privacy']} />) })
      expect(diagToggle().checked).toBe(false)
      await act(async () => { diagToggle().click() })
      expect(diagToggle().checked).toBe(true)
      await act(async () => { resumeDiagnostics({}) })
      expect(diagToggle().checked).toBe(true)
    })

    it('does not undo a newer diagnostics withdrawal when an earlier save fails', async () => {
      let rejectSet!: (error: Error) => void
      vi.mocked(chrome.storage.local.set).mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectSet = reject }))
      await act(async () => { root.render(<PageRows sections={['privacy']} />) })
      expect(diagToggle().checked).toBe(false)
      await act(async () => { diagToggle().click() })
      expect(diagToggle().checked).toBe(true)
      delete local[diagKey]
      await act(async () => { for (const listener of listeners) listener({ [diagKey]: { oldValue: diagGrant } }, 'local') })
      expect(diagToggle().checked).toBe(false)
      await act(async () => { rejectSet(new Error('storage write failed')) })
      expect(diagToggle().checked).toBe(false)
    })
  })
})
