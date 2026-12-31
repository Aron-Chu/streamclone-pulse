// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The switch-on build. supporterJourney.test.tsx covers the default build's website link.
vi.mock('../src/shared/accountSelfService.ts', () => ({
  ACCOUNT_SELF_SERVICE_ENABLED: true,
  ACCOUNT_DELETE_PHRASE: 'delete my account',
}))

import { ACCOUNT_COPY, SupporterJourney, deleteOutcomeCopy, exportOutcomeCopy, saveAccountExport } from '../src/options/SupporterJourney.tsx'
import type { SupporterAccountState, SupporterEntitlement } from '../src/shared/supporterAccount.ts'
import type { TwitchAccountDeleteResult, TwitchAccountExportResult, TwitchSignInResponse, TwitchSignInStage } from '../src/shared/twitchSignIn.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ACCOUNT_ID = '11111111-1111-4111-8111-1111111a1b2c'
const linked: SupporterAccountState = { state: 'linked', accountId: ACCOUNT_ID, expiresAt: new Date(Date.now() + 86_400_000).toISOString() }
const PROFILE = { displayName: 'PulseViewer' }
const DOC = { schemaVersion: 1, account: { id: ACCOUNT_ID }, bookmarks: [{ id: 'b1', label: 'clutch' }] }
const FILE = /^streampulse-account-\d{4}-\d{2}-\d{2}\.json$/
const member = (accountKind = 'twitch'): SupporterEntitlement => ({ state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled: false, accountKind }) as SupporterEntitlement

type Answer<T> = T | Error | { result: T; exportData?: unknown; retryAfterSeconds?: number; inferred?: true }
type Script = { export?: Array<Answer<TwitchAccountExportResult>>; delete?: Array<Answer<TwitchAccountDeleteResult>>; profile?: typeof PROFILE | null; accountKind?: string; account?: SupporterAccountState }

/** The Account card with a worker that answers Download and Delete from `script`, in turn (the last repeats). */
async function mount(script: Script = {}, stage: TwitchSignInStage = 'public') {
  let account: SupporterAccountState = script.account ?? linked
  let membership: SupporterEntitlement = account.state === 'linked' ? member(script.accountKind) : { state: 'not_linked' }
  const next = <T,>(queue: Array<Answer<T>> | undefined, fallback: T): Answer<T> => !queue?.length ? fallback : queue.length > 1 ? queue.shift()! : queue[0]!
  const status = () => ({ enabled: true, available: true, silentEligible: false, profile: account.state === 'linked' ? script.profile === undefined ? PROFILE : script.profile : null })
  const sendMessage = vi.fn(async (message: { type: string; action?: string; confirm?: unknown }) => {
    if (message.type === 'SUPPORTER_ACCOUNT') return { type: 'SUPPORTER_ACCOUNT', account }
    if (message.type === 'SUPPORTER_ENTITLEMENT') return { type: 'SUPPORTER_ENTITLEMENT', entitlement: membership }
    if (message.type === 'SUPPORTER_BILLING') return { type: 'SUPPORTER_BILLING', billing: { state: 'fallback' } }
    if (message.type !== 'TWITCH_SIGN_IN') return undefined
    if (message.action === 'export_account') {
      const answer = next(script.export, 'exported')
      if (answer instanceof Error) throw answer
      const { result, exportData, retryAfterSeconds } = typeof answer === 'string' ? { result: answer, exportData: answer === 'exported' ? DOC : undefined, retryAfterSeconds: undefined } : answer
      return { type: 'TWITCH_SIGN_IN', status: status(), account, accountExport: result, ...(exportData ? { exportData } : {}), ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}) } satisfies TwitchSignInResponse
    }
    if (message.action === 'delete_account' || message.action === 'delete_account_check') {
      const answer = next(script.delete, 'deleted')
      if (answer instanceof Error) throw answer
      const { result, retryAfterSeconds, inferred } = typeof answer === 'string' ? { result: answer, retryAfterSeconds: undefined, inferred: undefined } : answer
      if (result === 'deleted') { account = { state: 'signed_out' }; membership = { state: 'not_linked' } }
      return {
        type: 'TWITCH_SIGN_IN', status: status(), account, accountDelete: result,
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}), ...(inferred ? { accountDeleteInferred: inferred } : {}),
      } satisfies TwitchSignInResponse
    }
    return { type: 'TWITCH_SIGN_IN', status: status(), account }
  })
  const create = vi.fn(async () => ({}))
  vi.stubGlobal('chrome', {
    runtime: { sendMessage },
    tabs: { create },
    storage: {
      local: { set: vi.fn(), get: vi.fn(async () => ({})) },
      sync: { set: vi.fn(), get: vi.fn(async () => ({})) },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  })
  vi.stubGlobal('fetch', vi.fn())
  const objectUrl = vi.fn(() => 'blob:test-export')
  vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: objectUrl, revokeObjectURL: vi.fn() }))
  const saved: string[] = []
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { if (this.download) saved.push(this.download) })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<SupporterJourney twitchStage={stage} />))
  const all = () => [...host.querySelectorAll('button')]
  const button = (name: string) => all().find(element => element.textContent === name)
  return {
    host, sendMessage, create, objectUrl, saved,
    text: () => host.textContent ?? '',
    row: () => host.querySelector('[data-row="your-data"]'),
    panel: (name: string) => host.querySelector(`[data-your-data="${name}"]`),
    notice: () => host.querySelector('[data-account-notice]')?.textContent ?? '',
    button,
    buttons: () => all().map(element => element.textContent ?? ''),
    phrase: () => host.querySelector<HTMLInputElement>('[data-your-data="delete"] input'),
    click: async (name: string) => { const target = button(name); if (!target) throw new Error(`no button ${name}: ${all().map(b => b.textContent)}`); await act(async () => target.click()) },
    type: async (value: string) => {
      const input = host.querySelector<HTMLInputElement>('[data-your-data="delete"] input')!
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => { setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
    },
    /** The messages that ask the worker to download or delete. */
    dataCalls: () => sendMessage.mock.calls.map(([message]) => message).filter(message => message.type === 'TWITCH_SIGN_IN' && /export|delete/.test(message.action ?? '')),
    cleanup: () => { clickSpy.mockRestore(); act(() => root.unmount()); host.remove() },
  }
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Your data in the extension (build switch on)', () => {
  it('offers Download and Delete on a Twitch sign-in, in place of the website link', async () => {
    const view = await mount()
    try {
      const row = view.row()!
      expect(row.querySelector('dt')?.textContent).toBe('Your data')
      expect(row.textContent).toContain(ACCOUNT_COPY.yourDataRow)
      expect(row.textContent).toContain(ACCOUNT_COPY.yourDataTwitchHint)
      expect([...row.querySelectorAll('button')].map(b => b.textContent)).toEqual([ACCOUNT_COPY.download, ACCOUNT_COPY.deleteOpen])
      expect(row.querySelector('a')).toBeNull()
      expect(row.querySelector('button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('false')
      // Nothing is asked of the worker until a click.
      expect(view.dataCalls()).toEqual([])
    } finally { view.cleanup() }
  })

  it('is not offered signed out, to an invited tester, or with Twitch sign-in off', async () => {
    const cases: Array<[string, Script, TwitchSignInStage]> = [
      ['signed out', { account: { state: 'signed_out' } }, 'public'],
      ['invited tester', { accountKind: 'email', profile: null }, 'tester'],
      ['Twitch sign-in off', {}, 'off'],
    ]
    for (const [name, script, stage] of cases) {
      const view = await mount(script, stage)
      try {
        expect(view.buttons(), name).not.toContain(ACCOUNT_COPY.download)
        expect(view.buttons(), name).not.toContain(ACCOUNT_COPY.deleteOpen)
        expect(view.dataCalls(), name).toEqual([])
      } finally { view.cleanup() }
    }
  })

  describe('Download', () => {
    it('saves the document as a dated file and says so', async () => {
      const view = await mount()
      try {
        await view.click(ACCOUNT_COPY.download)
        expect(view.dataCalls()).toEqual([{ type: 'TWITCH_SIGN_IN', action: 'export_account' }])
        expect(view.saved).toHaveLength(1)
        expect(view.saved[0]).toMatch(FILE)
        expect(view.objectUrl).toHaveBeenCalledTimes(1)
        expect(view.notice()).toBe(ACCOUNT_COPY.downloaded(view.saved[0]!))
        expect(view.row()?.textContent).toContain(ACCOUNT_COPY.yourDataRow)
        expect(view.create).not.toHaveBeenCalled()
      } finally { view.cleanup() }
    })

    it('asks for a click when a Twitch check is needed, then retries once; Not now sends nothing', async () => {
      const view = await mount({ export: ['step_up_required', 'step_up_required', 'exported'] })
      try {
        await view.click(ACCOUNT_COPY.download)
        const confirm = view.panel('confirm-identity')!
        expect(confirm.getAttribute('role')).toBe('group')
        expect(confirm.textContent).toContain(ACCOUNT_COPY.confirmHeading)
        expect(confirm.textContent).toContain(ACCOUNT_COPY.confirmDownloadBody)
        expect(view.saved).toEqual([])
        await view.click('Not now')
        expect(view.panel('confirm-identity')).toBeNull()
        expect(view.dataCalls()).toHaveLength(1)
        await view.click(ACCOUNT_COPY.download)
        await view.click(ACCOUNT_COPY.continueWithTwitch)
        expect(view.dataCalls()).toEqual([
          { type: 'TWITCH_SIGN_IN', action: 'export_account' },
          { type: 'TWITCH_SIGN_IN', action: 'export_account' },
          { type: 'TWITCH_SIGN_IN', action: 'export_account', confirm: true },
        ])
        expect(view.saved).toHaveLength(1)
        expect(view.panel('confirm-identity')).toBeNull()
      } finally { view.cleanup() }
    })

    it.each(['too_large', 'browser_sign_in_required', 'not_available'] as const)('hands the job to the website on %s', async answer => {
      const view = await mount({ export: [answer] })
      try {
        await view.click(ACCOUNT_COPY.download)
        expect(view.notice()).toBe(exportOutcomeCopy(answer))
        expect(view.saved).toEqual([])
        // The row goes back to the website Account page link.
        expect(view.row()?.querySelector('a')?.getAttribute('target')).toBe('_blank')
        expect(view.buttons()).not.toContain(ACCOUNT_COPY.download)
      } finally { view.cleanup() }
    })

    it.each(['try_later', 'failed', 'unavailable', 'wrong_account', 'busy'] as const)('says so and keeps the row on %s', async answer => {
      const view = await mount({ export: [answer] })
      try {
        await view.click(ACCOUNT_COPY.download)
        expect(view.notice()).toBe(exportOutcomeCopy(answer))
        expect(view.notice()).not.toBe('')
        expect(view.saved).toEqual([])
        expect(view.buttons()).toContain(ACCOUNT_COPY.download)
      } finally { view.cleanup() }
    })

    it('names the wait the server sent', async () => {
      const view = await mount({ export: [{ result: 'try_later', retryAfterSeconds: 1_200 }] })
      try {
        await view.click(ACCOUNT_COPY.download)
        expect(view.notice()).toMatch(/^Too many attempts\. Try again after .+ \(about 20 minutes\)\.$/)
      } finally { view.cleanup() }
    })

    it('never saves an "exported" answer with no document', async () => {
      const view = await mount({ export: [{ result: 'exported' }] })
      try {
        await view.click(ACCOUNT_COPY.download)
        expect(view.saved).toEqual([])
        expect(view.notice()).toBe(exportOutcomeCopy('unavailable'))
      } finally { view.cleanup() }
    })

    it('reports an unreachable worker', async () => {
      const view = await mount({ export: [new Error('worker gone')] })
      try {
        await view.click(ACCOUNT_COPY.download)
        expect(view.notice()).toBe('The download couldn’t be made. Reload this page, then try again.')
        expect(view.saved).toEqual([])
      } finally { view.cleanup() }
    })
  })

  describe('Delete', () => {
    it('asks first, needs the typed phrase, and Keep account sends nothing', async () => {
      const view = await mount()
      try {
        await view.click(ACCOUNT_COPY.deleteOpen)
        const panel = view.panel('delete')!
        expect(panel.getAttribute('role')).toBe('group')
        expect(panel.getAttribute('aria-label')).toBe(ACCOUNT_COPY.deleteHeading)
        expect(panel.textContent).toContain(ACCOUNT_COPY.deleteBody)
        expect(panel.textContent).toContain(ACCOUNT_COPY.deleteStays)
        expect(panel.textContent).toContain(ACCOUNT_COPY.deleteTwitch)
        expect(view.row()?.querySelector('button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true')
        // The phrase field is labelled and takes focus.
        const input = view.phrase()!
        expect(input.closest('label')?.textContent).toContain('Type delete my account to confirm')
        expect(document.activeElement).toBe(input)
        const confirm = () => view.button(ACCOUNT_COPY.deleteConfirm)!
        // aria-disabled, like the card's other actions: it stays focusable and a click does nothing.
        expect(confirm().getAttribute('aria-disabled')).toBe('true')
        await view.click(ACCOUNT_COPY.deleteConfirm)
        expect(view.dataCalls()).toEqual([])
        // An outline danger button: the card keeps its one filled button.
        expect(confirm().className).toContain('pulse-account-danger')
        expect(confirm().className).not.toContain('pulse-journey-primary')
        await view.type('delete my accoun')
        expect(confirm().getAttribute('aria-disabled')).toBe('true')
        await view.type('  Delete My Account ')
        expect(confirm().getAttribute('aria-disabled')).toBeNull()
        await view.click(ACCOUNT_COPY.deleteKeep)
        expect(view.panel('delete')).toBeNull()
        expect(document.activeElement?.textContent).toBe(ACCOUNT_COPY.deleteOpen)
        expect(view.dataCalls()).toEqual([])
        // Reopened, the field starts empty again.
        await view.click(ACCOUNT_COPY.deleteOpen)
        expect(view.phrase()?.value).toBe('')
        expect(view.dataCalls()).toEqual([])
      } finally { view.cleanup() }
    })

    it('deletes with the phrase, then shows this browser signed out', async () => {
      const view = await mount()
      try {
        await view.click(ACCOUNT_COPY.deleteOpen)
        await view.type('delete my account')
        await view.click(ACCOUNT_COPY.deleteConfirm)
        expect(view.dataCalls()).toEqual([{ type: 'TWITCH_SIGN_IN', action: 'delete_account', confirm: 'delete my account' }])
        expect(view.notice()).toBe(ACCOUNT_COPY.deleted)
        expect(view.host.querySelector('[data-row="account"], [data-row="signed-in"]')).toBeNull()
        expect(view.row()).toBeNull()
        expect(view.panel('delete')).toBeNull()
        expect(view.buttons()).not.toContain('Sign out')
        expect(view.host.querySelector('button[data-twitch-signin]')?.textContent).toBe('Continue with Twitch')
        // Nothing silent follows a delete.
        expect(view.sendMessage.mock.calls.some(([message]) => (message as { mode?: string }).mode === 'silent')).toBe(false)
      } finally { view.cleanup() }
    })

    it('says a delete read off a refused sign-in only looks done', async () => {
      const view = await mount({ delete: [{ result: 'deleted', inferred: true }] })
      try {
        await view.click(ACCOUNT_COPY.deleteOpen)
        await view.type('delete my account')
        await view.click(ACCOUNT_COPY.deleteConfirm)
        expect(view.notice()).toBe(ACCOUNT_COPY.deletedInferred)
        expect(view.notice()).not.toContain('Account deleted')
        expect(view.host.querySelector('button[data-twitch-signin]')?.textContent).toBe('Continue with Twitch')
      } finally { view.cleanup() }
    })

    it.each([
      ['billing_pending', /^Billing is still settling\. Try again after .+ \(about 2 minutes\)\. Nothing was deleted\.$/],
      ['try_later', /^Too many attempts\. Try again after .+ \(about 2 minutes\)\. Nothing was deleted\.$/],
    ] as const)('names the wait the server sent on %s', async (result, copy) => {
      const view = await mount({ delete: [{ result, retryAfterSeconds: 90 }] })
      try {
        await view.click(ACCOUNT_COPY.deleteOpen)
        await view.type('delete my account')
        await view.click(ACCOUNT_COPY.deleteConfirm)
        expect(view.notice()).toMatch(copy)
      } finally { view.cleanup() }
    })

    it('Enter in the field deletes only once the phrase matches', async () => {
      const view = await mount()
      try {
        await view.click(ACCOUNT_COPY.deleteOpen)
        const enter = async () => { await act(async () => { view.phrase()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) }) }
        await view.type('delete')
        await enter()
        expect(view.dataCalls()).toEqual([])
        await view.type('delete my account')
        await enter()
        expect(view.dataCalls()).toHaveLength(1)
        expect(view.notice()).toBe(ACCOUNT_COPY.deleted)
      } finally { view.cleanup() }
    })

    it.each(['subscription_active', 'billing_pending', 'cancelled', 'step_up_failed', 'wrong_account', 'kept', 'try_later', 'failed', 'unavailable'] as const)('keeps the account and says so on %s', async answer => {
      const view = await mount({ delete: [answer] })
      try {
        await view.click(ACCOUNT_COPY.deleteOpen)
        await view.type('delete my account')
        await view.click(ACCOUNT_COPY.deleteConfirm)
        expect(view.notice()).toBe(deleteOutcomeCopy(answer))
        expect(view.notice()).not.toContain('Account deleted')
        expect(view.host.querySelector('[data-row="signed-in"] strong')?.textContent).toBe('PulseViewer')
        expect(view.panel('delete')).toBeNull()
        expect(view.buttons()).toContain(ACCOUNT_COPY.deleteOpen)
      } finally { view.cleanup() }
    })

    it('hands delete to the website when the extension cannot do it', async () => {
      const view = await mount({ delete: ['not_available'] })
      try {
        await view.click(ACCOUNT_COPY.deleteOpen)
        await view.type('delete my account')
        await view.click(ACCOUNT_COPY.deleteConfirm)
        expect(view.notice()).toBe(deleteOutcomeCopy('not_available'))
        expect(view.row()?.querySelector('a')).not.toBeNull()
        expect(view.buttons()).not.toContain(ACCOUNT_COPY.deleteOpen)
      } finally { view.cleanup() }
    })

    it('when the answer was lost, says so and Check again asks once more', async () => {
      const view = await mount({ delete: ['unknown', 'deleted'] })
      try {
        await view.click(ACCOUNT_COPY.deleteOpen)
        await view.type('delete my account')
        await view.click(ACCOUNT_COPY.deleteConfirm)
        expect(view.notice()).toBe(ACCOUNT_COPY.deleteUnknown)
        expect(view.panel('unknown')).not.toBeNull()
        await view.click(ACCOUNT_COPY.checkAgain)
        expect(view.dataCalls()).toEqual([
          { type: 'TWITCH_SIGN_IN', action: 'delete_account', confirm: 'delete my account' },
          { type: 'TWITCH_SIGN_IN', action: 'delete_account_check' },
        ])
        expect(view.notice()).toBe(ACCOUNT_COPY.deleted)
        expect(view.panel('unknown')).toBeNull()
        expect(view.host.querySelector('[data-row="account"], [data-row="signed-in"]')).toBeNull()
      } finally { view.cleanup() }
    })

    it('reports an unreachable worker without claiming either way', async () => {
      const view = await mount({ delete: [new Error('worker gone')] })
      try {
        await view.click(ACCOUNT_COPY.deleteOpen)
        await view.type('delete my account')
        await view.click(ACCOUNT_COPY.deleteConfirm)
        expect(view.notice()).toBe('The delete couldn’t be confirmed. Reload this page, then check whether you’re still signed in.')
        expect(view.host.querySelector('[data-row="signed-in"] strong')?.textContent).toBe('PulseViewer')
      } finally { view.cleanup() }
    })
  })
})

describe('saveAccountExport', () => {
  it('saves indented JSON under the local date and frees the URL a minute later', async () => {
    vi.useFakeTimers()
    const createObjectURL = vi.fn((_: Blob) => 'blob:test-export')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL, revokeObjectURL }))
    const clicked: Array<{ href: string; download: string; attached: boolean }> = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicked.push({ href: this.getAttribute('href') ?? '', download: this.download, attached: this.isConnected }) })
    const name = saveAccountExport(DOC, new Date(2026, 0, 5, 23, 30))
    expect(name).toBe('streampulse-account-2026-01-05.json')
    expect(clicked).toEqual([{ href: 'blob:test-export', download: name, attached: true }])
    expect(document.querySelector('a[download]')).toBeNull()
    const blob = createObjectURL.mock.calls[0]![0]
    expect(blob.type).toBe('application/json')
    expect(await blob.text()).toBe(JSON.stringify(DOC, null, 2))
    vi.advanceTimersByTime(59_999)
    expect(revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-export')
  })
})
