// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HoldingSupporterAccount } from '../src/background/supporterHeldRead.ts'
import { supporterAppearanceReply } from '../src/background/supporterAppearance.ts'
import { SupporterBanner } from '../src/options/SupporterCrownBanner.tsx'
import { SupporterJourney } from '../src/options/SupporterJourney.tsx'
import { SUPPORTER_REVISION_KEY, type SupporterAccountAction } from '../src/shared/supporterAccount.ts'
import { DEFAULT_SUPPORTER_PAINT } from '../src/shared/supporterPaint.ts'
import { resetSupporterAppearanceForTests } from '../src/ui/useSupporterAppearance.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const now = Date.now()
const iso = (ms: number) => new Date(now + ms).toISOString()
const DAY = 86_400_000
const creds = { kind: 'linked', state: 'approved', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), deviceId: '11111111-1111-4111-8111-111111111111', accountId: '22222222-2222-4222-8222-222222222222', expiresAt: iso(DAY), refreshExpiresAt: iso(30 * DAY), twitch: true }

type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void

/**
 * The real worker coordinator behind a page, with a server whose answer moves
 * on every read (accessUntil steps forward), so every read the page starts is
 * a change the worker signals.
 */
function worker() {
  const listeners = new Set<Listener>()
  let reads = 0
  let signals = 0
  const request = vi.fn(async (path: string) => {
    if (path !== '/v1/billing/supporter') throw new Error(`unexpected request ${path}`)
    reads++
    return { status: 200, body: { schemaVersion: 1, accountId: creds.accountId, environment: 'live', revision: 4, status: 'none', serverTime: iso(0), accessFrom: iso(-DAY), accessUntil: iso(20 * DAY + reads * 1000), cacheUntil: iso(900_000), supportPeriods: 0, features: {}, cosmetics: { enabled: false, finish: 'glass' }, checkoutEnabled: true, accountKind: 'twitch' } }
  })
  const account = new HoldingSupporterAccount({
    read: async () => creds,
    write: async () => {},
    request,
    // As chrome.storage does: the signal reaches open pages after the write, as its own task.
    projectionChanged: async () => { signals++; setTimeout(() => { for (const listener of listeners) listener({ [SUPPORTER_REVISION_KEY]: { newValue: String(signals) } }, 'local') }, 0) },
  })
  // The service worker's two membership handlers.
  const sendMessage = vi.fn(async (message: { type: string; action?: string; held?: true }) => {
    if (message.type === 'SUPPORTER_ENTITLEMENT') return { type: 'SUPPORTER_ENTITLEMENT', entitlement: message.held ? await account.heldEntitlement() : await account.entitlement() }
    if (message.type === 'SUPPORTER_APPEARANCE') return supporterAppearanceReply(message.held ? await account.heldEntitlement() : await account.cachedEntitlement(), async () => DEFAULT_SUPPORTER_PAINT)
    if (message.type === 'SUPPORTER_ACCOUNT') return { type: 'SUPPORTER_ACCOUNT', account: await account.run(message.action as SupporterAccountAction) }
    if (message.type === 'SUPPORTER_BILLING') return { type: 'SUPPORTER_BILLING', billing: { state: 'idle' } }
    return undefined
  })
  const area = () => ({ get: vi.fn(async () => ({})), set: vi.fn(async () => {}) })
  vi.stubGlobal('chrome', {
    runtime: { id: 'test-extension', getURL: (path: string) => path, sendMessage },
    tabs: { create: vi.fn() },
    storage: { local: area(), sync: area(), onChanged: { addListener: (listener: Listener) => listeners.add(listener), removeListener: (listener: Listener) => listeners.delete(listener) } },
  })
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('no network in this test') }))
  return { account, reads: () => reads, signals: () => signals }
}

/** Let reads, signals and their answers run their course (a looping page would keep reading). */
async function settle() {
  for (let round = 0; round < 30; round++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

async function open(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(node))
  await settle()
  return { host, close: () => { act(() => root.unmount()); host.remove() } }
}

afterEach(() => { vi.unstubAllGlobals(); resetSupporterAppearanceForTests(); document.body.replaceChildren() })

describe('pages answering the worker change signal', () => {
  it.each<[string, () => React.ReactNode, string]>([
    ['the Full settings row', () => <SupporterBanner onOpen={() => {}} twitchStage="public" />, '[data-settings-host-banner="supporter"]'],
    ['the Supporter card', () => <SupporterJourney twitchStage="public" />, '[data-offer-state="on-sale-signed-in"]'],
  ])('make one network read per page open for %s, even when every read changes the answer', async (_name, page, onSale) => {
    const w = worker()
    // A Twitch tab's appearance check has already read membership once.
    await w.account.cachedEntitlement()
    expect(w.reads()).toBe(1)

    const first = await open(page())
    expect(first.host.querySelector(onSale)).not.toBeNull()
    // The page's read changed the answer, so the worker signalled; the page
    // answered from the read it holds instead of reading again.
    expect(w.signals()).toBeGreaterThanOrEqual(1)
    expect(w.reads()).toBe(2)
    first.close()

    const second = await open(page())
    expect(second.host.querySelector(onSale)).not.toBeNull()
    expect(w.reads()).toBe(3)

    // A deliberate refresh (a badge change here) drops the held read, so the
    // open page reads once more, and then stops.
    await act(async () => { await w.account.invalidateEntitlement() })
    await settle()
    expect(w.reads()).toBe(4)
    second.close()
  })
})
