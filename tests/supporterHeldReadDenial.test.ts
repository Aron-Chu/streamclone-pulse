import { afterEach, describe, expect, it, vi } from 'vitest'
import { HoldingSupporterAccount } from '../src/background/supporterHeldRead.ts'

const now = Date.parse('2026-11-23T12:00:00Z')
const iso = (seconds: number) => new Date(now + seconds * 1000).toISOString()
type Who = { accountId: string; deviceId: string; token: string; refreshToken: string }
const X: Who = { accountId: '22222222-2222-4222-8222-222222222222', deviceId: '11111111-1111-4111-8111-111111111111', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64) }
const Y: Who = { accountId: '55555555-5555-4555-8555-555555555555', deviceId: '66666666-6666-4666-8666-666666666666', token: 'c'.repeat(64), refreshToken: 'd'.repeat(64) }
const pair = (who: Who) => ({ state: 'approved', ...who, expiresAt: iso(10_000), refreshExpiresAt: iso(90_000) })
const stored = (who: Who, extra: Record<string, unknown> = {}) => ({ kind: 'linked', ...pair(who), ...extra })
const PERKS = ['supporter.banner.v1', 'supporter.finish.v1']
const NOT_LINKED = { state: 'not_linked' }

/** X is a Supporter with perks; Y is not. */
function membership(who: Who, kind: string) {
  const member = who === X
  return {
    schemaVersion: 1, accountId: who.accountId, environment: 'live', revision: 3, status: member ? 'active' : 'none',
    serverTime: iso(0), accessFrom: iso(-100), accessUntil: iso(3600), cacheUntil: iso(900), supportPeriods: member ? 1 : 0,
    features: member ? Object.fromEntries(PERKS.map(feature => [feature, true])) : {}, cosmetics: { enabled: false, finish: 'glass' },
    checkoutEnabled: true, accountKind: kind,
  }
}

/** The real worker coordinator over a stored identity, with every server answer a fixture. */
function worker(initial: unknown, kind = 'twitch', Coordinator: typeof HoldingSupporterAccount = HoldingSupporterAccount) {
  let value = initial
  let clock = now
  const revoked = new Set<string>()
  const waiting: Array<() => void> = []
  const reads: string[] = []
  const request = vi.fn(async (path: string, body?: Record<string, unknown>, bearer?: string): Promise<{ status: number; body: unknown }> => {
    if (path === '/v1/billing/supporter') {
      reads.push(bearer === X.token ? 'X' : bearer === Y.token ? 'Y' : '?')
      if (!bearer || revoked.has(bearer)) return { status: 401, body: { error: 'unauthorized' } }
      return { status: 200, body: membership(bearer === X.token ? X : Y, kind) }
    }
    if (path === '/v1/account/devices/disconnect') return { status: 204, body: null }
    // A slow request holding the account queue, as a portal or Checkout request can.
    if (path === '/v1/billing/cosmetics') { await new Promise<void>(resolve => waiting.push(resolve)); return { status: 200, body } }
    throw new Error(`unexpected request ${path}`)
  })
  const account = new Coordinator({ read: async () => value, write: async next => { value = next }, request, now: () => clock })
  return {
    account, reads, stored: () => value, store: (next: unknown) => { value = next },
    revoke: (token: string) => revoked.add(token),
    slowPending: () => waiting.length,
    release: () => { for (const resolve of waiting.splice(0)) resolve() },
    advance: (ms: number) => { clock += ms },
  }
}

/** X's perks are read once, then held: a held read answers them without a request. */
async function holdingX(w: ReturnType<typeof worker>) {
  expect(await w.account.entitlement()).toMatchObject({ state: 'ready', status: 'active', features: PERKS })
  expect(await w.account.heldEntitlement()).toMatchObject({ state: 'ready', features: PERKS })
  expect(w.reads).toEqual(['X'])
}

afterEach(() => { vi.resetModules() })

describe('the held membership read is only ever the stored account\'s', () => {
  it('answers not linked after a sign-out', async () => {
    const w = worker(stored(X, { twitch: true }))
    await holdingX(w)
    expect(await w.account.run('disconnect')).toEqual({ state: 'signed_out' })
    expect(await w.account.heldEntitlement()).toEqual(NOT_LINKED)
    expect(w.reads).toEqual(['X'])
  })

  it('answers not linked after Sign out everywhere', async () => {
    const w = worker(stored(X, { twitch: true }))
    await holdingX(w)
    expect(await w.account.forgetSignedOutEverywhere(X.accountId)).toEqual({ state: 'signed_out' })
    expect(await w.account.heldEntitlement()).toEqual(NOT_LINKED)
  })

  it('answers not linked once a read meets a revoked token (401)', async () => {
    const w = worker(stored(X, { twitch: true }))
    await holdingX(w)
    w.revoke(X.token)
    // A Twitch tab's own scheduled read meets the 401.
    expect(await w.account.entitlement()).toEqual(NOT_LINKED)
    expect(w.stored()).toEqual({ kind: 'relink_required' })
    expect(await w.account.heldEntitlement()).toEqual(NOT_LINKED)
    expect(w.reads).toEqual(['X', 'X'])
  })

  it.each([
    ['another Twitch account', stored(X, { twitch: true }), 'twitch'],
    ['a Twitch account replacing an installation identity', stored(X, { installation: true }), 'installation'],
  ])('answers not linked while switching to %s, then only that account\'s own membership', async (_name, initial, kind) => {
    const w = worker(initial, kind)
    await holdingX(w)
    expect(await w.account.run('disconnect')).toEqual({ state: 'signed_out' })
    expect(await w.account.heldEntitlement()).toEqual(NOT_LINKED)
    expect(await w.account.adopt(pair(Y), w.account.identityGeneration, 'twitch')).toMatchObject({ adopted: true, account: { state: 'linked', accountId: Y.accountId, twitch: true } })
    // Y's own answer, read with Y's credential; nothing of X's perks.
    expect(await w.account.heldEntitlement()).toMatchObject({ state: 'ready', status: 'none', features: [] })
    expect(w.reads).toEqual(['X', 'Y'])
  })

  it('answers not linked from a restarted worker (fresh modules) left mid sign-out', async () => {
    const w = worker(stored(X, { twitch: true }))
    await holdingX(w)
    // The worker stops after writing the sign-out tombstone, before its revocation finished.
    w.store({ kind: 'revoking', token: X.token })
    vi.resetModules()
    const fresh = await import('../src/background/supporterHeldRead.ts')
    expect(fresh.HoldingSupporterAccount).not.toBe(HoldingSupporterAccount)
    const restarted = worker(w.stored(), 'twitch', fresh.HoldingSupporterAccount)
    expect(await restarted.account.heldEntitlement()).toEqual(NOT_LINKED)
    expect(restarted.reads).toEqual([])
  })

  it('never answers with the held perks while a sign-out waits behind a slow request', async () => {
    const w = worker(stored(X, { twitch: true }))
    await holdingX(w)
    // A slow request holds the account queue; the user clicks Sign out behind it.
    const slow = w.account.saveCosmetics({ enabled: true, finish: 'halo' })
    await vi.waitFor(() => expect(w.slowPending()).toBe(1))
    const signOut = w.account.run('disconnect')
    // A synced paint change makes a Twitch tab ask for the held read meanwhile.
    const held = w.account.heldEntitlement()
    expect(await Promise.race([held, new Promise(resolve => setTimeout(() => resolve('waiting'), 20))])).toBe('waiting')
    w.release()
    expect(await slow).toBe(false)
    expect(await signOut).toEqual({ state: 'signed_out' })
    expect(await held).toEqual(NOT_LINKED)
    expect(w.reads).toEqual(['X'])
  })
})

describe('the held membership read ages like the worker cache', () => {
  it('holds perks for 40 s, an answer without perks for the server window (at most 15 min), and drops either for a pre-purchase choice', async () => {
    const w = worker(stored(X, { twitch: true }))
    await holdingX(w)
    w.advance(39_000)
    expect(await w.account.heldEntitlement()).toMatchObject({ features: PERKS, validForMs: 21_000 })
    expect(w.reads).toEqual(['X'])
    w.advance(2_000)
    expect(await w.account.heldEntitlement()).toMatchObject({ features: PERKS })
    expect(w.reads).toEqual(['X', 'X'])

    // A pre-purchase choice drops the held read, so the next answer reads once.
    await w.account.setFinishIntent('halo')
    expect(await w.account.heldEntitlement()).toMatchObject({ features: PERKS })
    expect(w.reads).toEqual(['X', 'X', 'X'])

    const none = worker(stored(Y, { twitch: true }))
    expect(await none.account.entitlement()).toMatchObject({ state: 'ready', status: 'none', features: [] })
    none.advance(899_000)
    expect(await none.account.heldEntitlement()).toMatchObject({ status: 'none' })
    expect(none.reads).toEqual(['Y'])
    none.advance(2_000)
    expect(await none.account.heldEntitlement()).toMatchObject({ status: 'none' })
    expect(none.reads).toEqual(['Y', 'Y'])
  })
})
