// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TwitchSignInStage } from '../src/shared/twitchSignIn.ts'

// The build's Twitch sign-in stage, which the settings shell's row reads.
const signIn = vi.hoisted(() => ({ stage: 'public' as TwitchSignInStage }))
vi.mock('../src/shared/twitchSignIn.ts', async original => ({
  ...(await original<typeof import('../src/shared/twitchSignIn.ts')>()),
  get TWITCH_SIGNIN_STAGE() { return signIn.stage },
}))

const { SettingsHostShell } = await import('../src/options/SettingsHostShell.tsx')
const { SupporterBanner } = await import('../src/options/SupporterCrownBanner.tsx')
const { resetSupporterAppearanceForTests } = await import('../src/ui/useSupporterAppearance.ts')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The full-settings Supporter ad: nothing while sales are closed or unknown,
 * and one quiet still row once the server confirms they are open to a Twitch
 * account in a build with Twitch sign-in.
 */
const NON_SUPPORTER = { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 }
const SUPPORTER = { type: 'SUPPORTER_APPEARANCE', finish: 'halo', validForMs: 60_000, tenure: '12m', paint: { wave: 'chrome', sheen: 'glint' }, perks: true }
const OPEN = { state: 'ready', status: 'none', checkoutEnabled: true, accountKind: 'twitch' }
const CLOSED = { state: 'ready', status: 'none', checkoutEnabled: false }

let stored: Record<string, unknown> = {}
const raf = vi.fn(() => 1)

type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void

function stubExtension(appearance: unknown, entitlement?: () => unknown) {
  const listeners = new Set<Listener>()
  const sendMessage = vi.fn((message: { type: string }) => {
    if (message.type === 'SUPPORTER_APPEARANCE') return Promise.resolve(appearance)
    if (message.type === 'SUPPORTER_ENTITLEMENT' && entitlement) {
      const value = entitlement()
      return Promise.resolve(value === undefined ? undefined : { type: 'SUPPORTER_ENTITLEMENT', entitlement: value })
    }
    return Promise.resolve(undefined)
  })
  vi.stubGlobal('chrome', {
    runtime: { id: 'test-extension', getURL: (path: string) => path, sendMessage },
    storage: {
      sync: { get: vi.fn(async (key: string) => (key in stored ? { [key]: stored[key] } : {})), set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(stored, items) }) },
      onChanged: { addListener: (listener: Listener) => listeners.add(listener), removeListener: (listener: Listener) => listeners.delete(listener) },
    },
  })
  const signal = async (key: string, area = 'local') => {
    await act(async () => { for (const listener of listeners) listener({ [key]: { newValue: 'next', oldValue: 'prev' } }, area) })
    await settle()
  }
  const sent = (type: string) => sendMessage.mock.calls.filter(([message]) => message.type === type).length
  return { signal, sent, listeners }
}

async function settle() {
  for (let k = 0; k < 4; k++) await act(async () => { await Promise.resolve() })
}

const roots: Array<() => void> = []

async function mount(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(node))
  await settle()
  const row = () => host.querySelector<HTMLButtonElement>('[data-settings-host-banner="supporter"]')
  let done = false
  const unmount = () => { if (done) return; done = true; act(() => root.unmount()); host.remove() }
  roots.push(unmount)
  return { host, row, unmount }
}

beforeEach(() => {
  resetSupporterAppearanceForTests()
  signIn.stage = 'public'
  stored = {}
  raf.mockClear()
  vi.stubGlobal('requestAnimationFrame', raf)
})

afterEach(() => {
  for (const unmount of roots.splice(0)) unmount()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('full-settings Supporter ad', () => {
  it.each<[string, unknown, TwitchSignInStage, boolean]>([
    // A browser that cannot ask yet, or is not signed in, is never advertised to.
    ['no answer', undefined, 'public', false],
    ['not signed in', { state: 'not_linked' }, 'public', false],
    ['sales closed', CLOSED, 'public', false],
    ['open, without Twitch sign-in in the build', OPEN, 'off', false],
    // As on the card, only a Twitch account is ever on sale.
    ['open, an installation account', { ...OPEN, accountKind: 'installation' }, 'public', false],
    ['open, an email account', { ...OPEN, accountKind: 'email' }, 'public', false],
    ['open, an account the server names no kind for', { state: 'ready', status: 'none', checkoutEnabled: true }, 'public', false],
    ['open, tester build', OPEN, 'tester', true],
    ['open, public build', OPEN, 'public', true],
  ])('draws nothing unless sales are confirmed open with Twitch sign-in: %s', async (_name, entitlement, stage, shown) => {
    const extension = stubExtension(NON_SUPPORTER, () => entitlement)
    const onOpen = vi.fn()
    const view = await mount(<SupporterBanner onOpen={onOpen} twitchStage={stage} />)
    expect(view.row() !== null).toBe(shown)
    // A build without Twitch sign-in never asks whether sales are open.
    if (stage === 'off') expect(extension.sent('SUPPORTER_ENTITLEMENT')).toBe(0)
    if (!shown) {
      expect(view.host.textContent).toBe('')
      return
    }
    expect(view.row()!.textContent).toBe('Pulse SupporterUS$4.99 a month→')
    view.row()!.click()
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('is one quiet still row: the crest in the accent, no pictures, no motion', async () => {
    stubExtension(NON_SUPPORTER, () => OPEN)
    const view = await mount(<SupporterBanner onOpen={() => {}} />)
    const row = view.row()!
    expect(row.tagName).toBe('BUTTON')
    expect(row.className).toBe('pulse-settings-supporter-row')
    expect(row.querySelector('svg.pulse-supporter-card-crest')?.getAttribute('aria-hidden')).toBe('true')
    // Original art only: no emote images or third-party pictures, and no pile.
    expect(row.querySelectorAll('img')).toHaveLength(0)
    expect(view.host.querySelector('.pulse-supporter-pile')).toBeNull()
    expect(row.textContent).not.toMatch(/·|\/mo|benefits|coming/)
    expect(raf).not.toHaveBeenCalled()
  })

  it('shows the row when the worker signals sales opened, and removes it when they close or the account goes', async () => {
    let entitlement: unknown = CLOSED
    const extension = stubExtension(NON_SUPPORTER, () => entitlement)
    const view = await mount(<SupporterBanner onOpen={() => {}} />)
    expect(view.row()).toBeNull()
    entitlement = OPEN
    // A synced revision is another device's; this browser's worker signals locally.
    await extension.signal('pulseSupporterRevision', 'sync')
    expect(view.row()).toBeNull()
    await extension.signal('pulseSupporterRevision')
    expect(view.row()).not.toBeNull()
    entitlement = { state: 'not_linked' }
    await extension.signal('pulseAccountRevision')
    expect(view.row()).toBeNull()
  })

  it('removes the row when a later worker read throws synchronously', async () => {
    const extension = stubExtension(NON_SUPPORTER, () => OPEN)
    const sendMessage = chrome.runtime.sendMessage as unknown as ReturnType<typeof vi.fn>
    const view = await mount(<SupporterBanner onOpen={() => {}} />)
    expect(view.row()).not.toBeNull()
    const answer = sendMessage.getMockImplementation()!
    sendMessage.mockImplementation((message: { type: string }) => {
      if (message.type === 'SUPPORTER_ENTITLEMENT') throw new Error('worker unavailable')
      return answer(message)
    })
    await extension.signal('pulseSupporterRevision')
    // A failed read is not an answer, so it is never open.
    expect(view.row()).toBeNull()
  })

  it('advertises nothing to a Supporter, and reports their perks to the page', async () => {
    stubExtension(SUPPORTER, () => ({ ...OPEN, status: 'active' }))
    const onPerks = vi.fn()
    const view = await mount(<SupporterBanner onOpen={() => {}} onPerks={onPerks} />)
    expect(onPerks).toHaveBeenLastCalledWith(true)
    expect(view.row()).toBeNull()
  })

  it('reports no answer, and draws nothing, until a verified membership reply', async () => {
    stubExtension({ type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0, unverified: true }, () => OPEN)
    const waiting = vi.fn()
    const view = await mount(<SupporterBanner onOpen={() => {}} onPerks={waiting} />)
    // A failed or renewal-paused account read is not an answer either.
    expect(waiting).toHaveBeenCalled()
    expect(waiting.mock.calls.every(([perks]) => perks === undefined)).toBe(true)
    expect(view.row()).toBeNull()
  })

  it('never reads an emote stored by the dropped signature perk', async () => {
    stubExtension(NON_SUPPORTER, () => OPEN)
    stored = { supporterSignatureEmote: 'PartyParrot' }
    const view = await mount(<SupporterBanner onOpen={() => {}} />)
    expect(view.row()).not.toBeNull()
    expect((chrome.storage.sync.get as ReturnType<typeof vi.fn>).mock.calls.flat()).not.toContain('supporterSignatureEmote')
    expect(stored).toEqual({ supporterSignatureEmote: 'PartyParrot' })
  })

  it('sits under the section’s last card, never above the title, and stays off Supporter and My Moments', async () => {
    try {
      for (const [hash, shown] of [['#pulse', true], ['#supporter', false], ['#moments', false]] as const) {
        resetSupporterAppearanceForTests()
        window.location.hash = hash
        stubExtension(NON_SUPPORTER, () => OPEN)
        const view = await mount(<SettingsHostShell>{section => <section data-probe={section}><h2>Section</h2></section>}</SettingsHostShell>)
        const row = view.row()
        expect(row !== null, hash).toBe(shown)
        if (row) {
          const probe = view.host.querySelector('[data-probe]')!
          expect(probe.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
          expect(row.nextElementSibling?.tagName).toBe('FOOTER')
        }
        view.unmount()
      }
    } finally { window.location.hash = '' }
  })

  it('shares the ad’s membership check with the settings it frames', async () => {
    // My Moments is a working page with no ad, so the check is shared from Pulse on Twitch.
    window.location.hash = '#pulse'
    try {
      for (const [appearance, perks] of [[NON_SUPPORTER, 'false'], [SUPPORTER, 'true']] as const) {
        for (const stage of ['off', 'public'] as const) {
          resetSupporterAppearanceForTests()
          signIn.stage = stage
          const extension = stubExtension(appearance, () => CLOSED)
          const view = await mount(<SettingsHostShell>{(section, supporterPerks) => <span data-probe={`${section}:${supporterPerks}`} />}</SettingsHostShell>)
          expect(view.host.querySelector('[data-probe]')?.getAttribute('data-probe')).toBe(`pulse:${perks}`)
          expect(view.row()).toBeNull()
          expect(extension.sent('SUPPORTER_APPEARANCE')).toBe(1)
          view.unmount()
        }
      }
    } finally { window.location.hash = '' }
  })
})
