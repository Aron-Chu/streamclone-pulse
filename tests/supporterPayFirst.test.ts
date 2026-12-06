import { describe, expect, it, vi } from 'vitest'
import { SupporterAccountCoordinator } from '../src/background/supporterAccount.ts'
import { SupporterPayFirstCoordinator, validatedStripeUrl, PAY_FIRST_WATCH_MS } from '../src/background/supporterPayFirst.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'

const now = Date.parse('2026-10-01T12:00:00Z')
const iso = (delta: number) => new Date(now + delta).toISOString()
const credentials = { accountId: '22222222-2222-4222-8222-222222222222', deviceId: '11111111-1111-4111-8111-111111111111', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), expiresAt: iso(86_400_000), refreshExpiresAt: iso(90 * 86_400_000) }
const attemptId = '33333333-3333-4333-8333-333333333333'
type Kind = 'twitch' | 'installation' | 'email' | null
const record = (kind: Kind) => kind === null ? null : { kind: 'linked', ...credentials, ...(kind === 'installation' ? { installation: true } : kind === 'twitch' ? { twitch: true } : {}) }
/**
 * Supporter is sold with Twitch sign-in only. By default this is a Twitch
 * sign-in build with a signed-in Twitch account; `fixture(false, kind)` is a
 * build without it, holding `kind` of account (or none).
 */
function fixture(twitchSignIn = true, kind: Kind = twitchSignIn ? 'twitch' : null) {
  let account: unknown = record(kind), key: unknown = null, journey: unknown = null, clock = now, reads = 0, writes = 0
  let membership: Record<string, unknown> = { schemaVersion: 1, accountId: credentials.accountId, environment: 'live', revision: 1, status: 'none', serverTime: iso(0), accessFrom: iso(-1000), accessUntil: iso(3_600_000), cacheUntil: iso(60_000), features: {}, checkoutEnabled: true, ...(kind ? { accountKind: kind } : {}) }
  const request = vi.fn(async (_path: string, _body?: Record<string, unknown>, _bearer?: string): Promise<{status: number; body: unknown}> => ({ status: 404, body: null }))
  const identityChanged = vi.fn(async () => {})
  const supporter = new SupporterAccountCoordinator({ read: async () => account, write: async value => { account = value }, readInstallationKey: async () => key, writeInstallationKey: async value => { key = value }, request: async (path, body, bearer) => path === '/v1/billing/supporter' ? { status: 200, body: membership } : request(path, body, bearer), now: () => clock, identityChanged })
  const open = vi.fn(async (_url: string) => {})
  const recreate = () => new SupporterPayFirstCoordinator({ account: supporter, request, read: async () => { reads += 1; return journey }, write: async value => { writes += 1; journey = value }, open, now: () => clock, twitchSignIn })
  const pay = recreate()
  return { supporter, pay, recreate, request, open, identityChanged, io: () => ({ reads, writes }), stored: () => ({ account, key, journey }), advance: (ms: number) => { clock += ms }, setMembership: (changes: Record<string, unknown>) => { membership = { ...membership, ...changes } }, seed: (value: { account?: unknown; journey?: unknown }) => { if ('account' in value) account = value.account; if ('journey' in value) journey = value.journey } }
}

describe('historical checkout reconciliation', () => {
  it.each(['created', 'failed'] as const)('offers an honest retry after an owned %s read without a checkout URL', async state => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 503, body: { error: 'billing_unavailable', attemptId, expiresAt: iso(23 * 3_600_000) } })
      .mockResolvedValueOnce({ status: 200, body: { attemptId, state } })
    expect(await f.pay.billing('checkout')).toEqual({ state: 'checkout_not_opened' })
    expect(f.open).not.toHaveBeenCalled()
    expect(Boolean((f.stored().journey as { billing?: unknown }).billing)).toBe(state === 'created')
    expect(await f.recreate().billing('status')).toEqual({ state: 'checkout_not_opened' })
    const next = state === 'created' ? attemptId : '55555555-5555-4555-8555-555555555555'
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId: next, url: 'https://checkout.stripe.com/c/pay/retry', expiresAt: iso(23 * 3_600_000) } })
    expect(await f.pay.billing('checkout')).toEqual({ state: 'waiting', attemptId: next })
    expect(f.open).toHaveBeenCalledTimes(1)
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(2)
  })
  it.each(['open', 'pending'] as const)('keeps confirming when the owned %s session exists even without its URL', async state => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 503, body: { error: 'billing_unavailable', attemptId } })
      .mockResolvedValueOnce({ status: 200, body: { attemptId, state } })
    expect(await f.pay.billing('checkout')).toMatchObject({ state: 'confirming', attemptId })
    expect(f.stored().journey).toHaveProperty('billing')
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
  })
  it('never claims nothing was charged after this browser received a URL', async () => {
    const f = fixture()
    f.seed({ journey: { billing: {
      accountId: credentials.accountId, attemptId, phase: 'waiting', until: now + 3_600_000,
      watchUntil: now + 60_000, nextPoll: now, url: 'https://checkout.stripe.com/c/pay/received',
    } } })
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'failed' } })
    expect(await f.pay.billing('check')).toEqual({ state: 'expired' })
    expect(f.stored().journey).not.toHaveProperty('billing')
  })
  it('keeps a bounded late cadence and blocks another payment when the old attempt is unresolved', async () => {
    const f = fixture()
    f.seed({ journey: { billing: {
      accountId: credentials.accountId, attemptId, phase: 'confirming', until: now - 86_400_000,
      watchUntil: now - 86_400_000, nextPoll: now, url: 'https://checkout.stripe.com/c/pay/unresolved',
    } } })
    f.setMembership({ status: 'expired' })
    f.request.mockResolvedValue({ status: 200, body: { attemptId, state: 'pending' } })
    expect(await f.pay.billing('status')).toMatchObject({ state: 'still_confirming' })
    await f.pay.billing('checkout'); await f.pay.billing('status')
    expect(f.request).toHaveBeenCalledTimes(1)
    expect(f.stored().journey).toHaveProperty('billing')
    f.advance(10 * 60_000)
    await f.pay.billing('status')
    expect(f.request).toHaveBeenCalledTimes(2)
    expect(f.request.mock.calls.every(([path]) => path === `/v1/billing/checkout/${attemptId}`)).toBe(true)
  })
  // An installation account an older version created still settles its own
  // earlier attempt, in a build with or without Twitch sign-in.
  it.each([
    ['status', true], ['check', true], ['status', false], ['check', false],
  ] as const)('clears a weeks-old completed attempt on %s with an ended membership (Twitch sign-in %s)', async (action, twitchSignIn) => {
    const f = fixture(twitchSignIn, 'installation')
    f.seed({ journey: { billing: {
      accountId: credentials.accountId, attemptId, phase: 'confirming',
      until: now - 17 * 86_400_000, watchUntil: now - 18 * 86_400_000,
      nextPoll: now - 60_000, url: 'https://checkout.stripe.com/c/pay/historical',
    } } })
    f.setMembership({ status: 'expired', accessUntil: undefined })
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'active', expiresAt: iso(-17 * 86_400_000) } })
    expect(await f.recreate().billing(action)).toEqual({ state: 'idle' })
    expect(f.stored().journey).not.toHaveProperty('billing')
    expect(f.request.mock.calls.map(([path]) => path)).toEqual([`/v1/billing/checkout/${attemptId}`])
  })
})

describe('without Twitch sign-in: no account is created and nothing is sold', () => {
  const membershipCases = [
    {},
    // The combination that used to open pay-first Checkout.
    { checkoutEnabled: true, installationAccountsEnabled: true, accountKind: 'installation' },
    { checkoutEnabled: true, installationAccountsEnabled: true, accountKind: 'twitch' },
    { checkoutEnabled: false },
  ]
  it.each([null, 'installation', 'email', 'twitch'] as const)('answers Checkout as closed for a %s account without a request, a tab or a credential write', async kind => {
    for (const changes of membershipCases) {
      const f = fixture(false, kind)
      f.setMembership(changes)
      const before = f.stored().account
      expect(await f.pay.billing('checkout')).toEqual({ state: 'closed' })
      expect(await f.pay.billing('checkout')).toEqual({ state: 'closed' })
      expect(f.request).not.toHaveBeenCalled()
      expect(f.open).not.toHaveBeenCalled()
      expect(f.stored().account).toEqual(before)
      expect(f.stored().key).toBeNull()
      expect(f.stored().journey).toEqual({})
      expect(f.identityChanged).not.toHaveBeenCalled()
    }
  })

  it.each([null, 'installation'] as const)('keeps status, check and resume local for a %s account', async kind => {
    const f = fixture(false, kind)
    for (const action of ['status', 'check', 'resume'] as const) expect(await f.pay.billing(action)).toEqual({ state: 'idle' })
    expect(f.request).not.toHaveBeenCalled()
    expect(f.open).not.toHaveBeenCalled()
    expect(f.stored().key).toBeNull()
  })

  it('answers the portal as unavailable while signed out, without creating an account', async () => {
    const f = fixture(false)
    expect(await f.pay.billing('portal')).toEqual({ state: 'unavailable' })
    expect(await f.pay.billing('portal_confirm')).toEqual({ state: 'unavailable' })
    expect(f.request).not.toHaveBeenCalled()
    expect(f.open).not.toHaveBeenCalled()
    expect(f.stored().account).toBeNull()
    expect(f.stored().key).toBeNull()
  })

  it('keeps an email account on its website journey for the portal', async () => {
    const f = fixture(false, 'email')
    expect(await f.pay.billing('portal')).toEqual({ state: 'fallback' })
    expect(f.request).not.toHaveBeenCalled()
    expect(f.open).not.toHaveBeenCalled()
  })

  it('opens the portal of an installation account this browser already holds, with its current bearer only', async () => {
    const f = fixture(false, 'installation')
    f.setMembership({ status: 'active' })
    f.request.mockResolvedValueOnce({ status: 200, body: { url: 'https://billing.stripe.com/p/session/local_fixture' } })
    expect(await f.pay.billing('portal')).toEqual({ state: 'idle' })
    expect(f.request).toHaveBeenCalledExactlyOnceWith('/v1/billing/portal', {}, credentials.token)
    expect(f.open).toHaveBeenCalledWith('https://billing.stripe.com/p/session/local_fixture')
    expect(f.stored().key).toBeNull()
  })
})

describe('retired entry points', () => {
  it.each([true, false])('answers every restore message as not available without reading, writing or sending anything (Twitch sign-in %s)', async twitchSignIn => {
    const f = fixture(twitchSignIn)
    const journey = { restore: { accountId: credentials.accountId, restoreId: '44444444-4444-4444-8444-444444444444', secret: 'c'.repeat(64), comparisonCode: 'A3B4C5', expiresAt: iso(600_000), nextPoll: now - 1, interval: 5000 } }
    f.seed({ journey })
    expect(await f.pay.restore()).toEqual({ state: 'fallback' })
    expect(f.io()).toEqual({ reads: 0, writes: 0 })
    expect(f.stored().journey).toBe(journey)
    expect(f.request).not.toHaveBeenCalled()
    expect(f.open).not.toHaveBeenCalled()
  })

  it('drops a restore wait an older version saved instead of polling it', async () => {
    const f = fixture(false, 'installation')
    f.seed({ journey: { restore: { accountId: credentials.accountId, restoreId: '44444444-4444-4444-8444-444444444444', secret: 'c'.repeat(64), comparisonCode: 'A3B4C5', expiresAt: iso(600_000), nextPoll: now - 1, interval: 5000 }, restoreStart: { accountId: credentials.accountId, key: 'd'.repeat(64), until: now + 600_000, nextRetry: now - 1 }, restoreResult: 'expired', restoreRetryUntil: now + 60_000 } })
    expect(await f.pay.hasPending()).toBe(false)
    await f.pay.tick()
    expect(f.stored().journey).toEqual({})
    expect(f.request).not.toHaveBeenCalled()
  })

  it('rejects the retired connection action at the message boundary and keeps the live shapes', () => {
    expect(parseBackgroundRequest({ type: 'SUPPORTER_BILLING', action: 'connect' })).toBeNull()
    for (const action of ['status', 'check', 'checkout', 'resume', 'portal', 'portal_confirm']) {
      expect(parseBackgroundRequest({ type: 'SUPPORTER_BILLING', action })).toEqual({ type: 'SUPPORTER_BILLING', action })
    }
    expect(MESSAGE_SENDER_SCOPE.SUPPORTER_BILLING).toBe('extension-page')
    for (const field of ['url', 'token', 'accountId', 'checkoutEnabled', 'installationAccountsEnabled']) {
      expect(parseBackgroundRequest({ type: 'SUPPORTER_BILLING', action: 'checkout', [field]: true })).toBeNull()
    }
  })
})

describe('worker-private Checkout journey for a signed-in account', () => {
  it('starts Checkout only on a click, opens the exact Stripe host, and never exposes secrets', async () => {
    const f = fixture()
    expect(await f.pay.billing('status')).toEqual({ state: 'idle' })
    expect(f.request).not.toHaveBeenCalled()
    f.request.mockImplementationOnce(async () => ({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/cs_test_local', expiresAt: iso(30 * 60_000) } }))
    const result = await f.pay.billing('checkout')
    expect(result).toEqual({ state: 'waiting', attemptId })
    expect(f.open).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_local')
    expect(f.request.mock.calls[0]).toEqual(['/v1/billing/checkout', {}, credentials.token])
    expect(JSON.stringify(result)).not.toMatch(/cs_test|aaaa|bbbb|installationKey/)
    await f.pay.billing('checkout')
    expect(f.open).toHaveBeenCalledTimes(1)
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
    expect(await f.pay.billing('resume')).toEqual({ state: 'waiting', attemptId })
    expect(f.open).toHaveBeenCalledTimes(2)
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
    expect(f.stored().key).toBeNull()
  })
  it('never starts Checkout for an installation account, even with Twitch sign-in on', async () => {
    const f = fixture(true, 'installation')
    f.setMembership({ installationAccountsEnabled: true })
    expect(await f.pay.billing('checkout')).toEqual({ state: 'closed' })
    expect(f.request).not.toHaveBeenCalled()
    expect(f.open).not.toHaveBeenCalled()
  })
  it('resumes persisted Checkout when the worker coordinator is reconstructed', async () => {
    const payment = fixture()
    payment.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/cs_test_local', expiresAt: iso(86_400_000) } })
    await payment.pay.billing('checkout')
    const restartedPayment = payment.recreate()
    expect(await restartedPayment.hasPending()).toBe(true)
    expect(await restartedPayment.billing('checkout')).toMatchObject({ state: 'waiting', attemptId })
    expect(payment.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
    payment.advance(5000); payment.setMembership({ status: 'active' })
    payment.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'active' } })
    expect(await restartedPayment.billing('status')).toEqual({ state: 'active' })
  })
  it('retains the uncertain payment barrier after credentials are revoked', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/cs_test_local', expiresAt: iso(86_400_000) } })
    await f.pay.billing('checkout')
    await expect(f.supporter.withCredential(async () => ({ status: 401 }))).rejects.toThrow('account_authorization_required')
    expect(await f.pay.billing('checkout')).toMatchObject({ state: 'reconnect_required' })
    expect(await f.pay.hasPending()).toBe(false)
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
  })
  it('manages a different signed-in account without discarding an earlier account payment barrier', async () => {
    const f = fixture()
    const earlier = '55555555-5555-4555-8555-555555555555'
    f.seed({ journey: { billing: { accountId: earlier, attemptId, phase: 'waiting', until: now + 86_400_000, watchUntil: now + 600_000, nextPoll: now, url: 'https://checkout.stripe.com/c/pay/cs_test_local' } } })
    f.setMembership({ status: 'active' })
    f.request.mockResolvedValueOnce({ status: 200, body: { url: 'https://billing.stripe.com/p/session/current' } })
    expect(await f.pay.billing('portal')).toEqual({ state: 'idle' })
    expect(f.open).toHaveBeenLastCalledWith('https://billing.stripe.com/p/session/current')
    expect(f.request).toHaveBeenLastCalledWith('/v1/billing/portal', {}, credentials.token)
    expect(await f.pay.billing('checkout')).toMatchObject({ state: 'active' })
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(0)
    expect(f.stored().journey).toMatchObject({ unresolvedAccounts: [{ hash: expect.stringMatching(/^[a-f0-9]{64}$/), until: now + 86_400_000 }] })
  })
  it.each(['https://checkout.stripe.com.evil.test/a', 'http://checkout.stripe.com/a', 'https://u:p@checkout.stripe.com/a', 'https://checkout.stripe.com:444/a', 'https://billing.stripe.com/a'])('refuses checkout URL %s', async url => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url } })
    expect(await f.pay.billing('checkout')).toEqual({ state: 'still_confirming', attemptId })
    expect(f.open).not.toHaveBeenCalled()
  })
  it('keeps uncertain POST bounded and persisted; never automatically POSTs checkout again', async () => {
    const f = fixture()
    f.request.mockRejectedValueOnce(new Error('lost response'))
    expect(await f.pay.billing('checkout')).toEqual({ state: 'confirming' })
    expect(await f.pay.hasPending()).toBe(true)
    f.advance(PAY_FIRST_WATCH_MS + 1)
    expect(await f.pay.billing('status')).toEqual({ state: 'still_confirming', automaticPolling: false })
    expect(await f.pay.hasPending()).toBe(false)
    expect(await f.pay.billing('checkout')).toEqual({ state: 'still_confirming', automaticPolling: false })
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
  })
  it('expired attempt permits a new deliberate attempt; pending is owned, throttled and never pays twice', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 409, body: { error: 'checkout_pending', attemptId } })
    expect(await f.pay.billing('checkout')).toEqual({ state: 'confirming', attemptId })
    expect(f.open).not.toHaveBeenCalled()
    f.advance(5000)
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'expired' } })
    expect(await f.pay.billing('status')).toEqual({ state: 'expired' })
    expect(f.request).toHaveBeenLastCalledWith(`/v1/billing/checkout/${attemptId}`, undefined, credentials.token)
  })
  it('clears an owned failed attempt and waits for a deliberate retry', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 409, body: { error: 'checkout_pending', attemptId } })
    await f.pay.billing('checkout'); f.advance(5000)
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'failed' } })
    expect(await f.pay.billing('status')).toEqual({ state: 'checkout_not_opened' })
    expect(await f.pay.billing('status')).toEqual({ state: 'checkout_not_opened' })
    expect(f.stored().journey).not.toHaveProperty('billing')
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
  })
  it('validates hosts for Portal separately', () => {
    expect(validatedStripeUrl('https://checkout.stripe.com/c/pay/cs_test_local#fidkdWxOYHwnPyd1blppbHNgWmR', 'checkout')).toBe('https://checkout.stripe.com/c/pay/cs_test_local#fidkdWxOYHwnPyd1blppbHNgWmR')
    expect(validatedStripeUrl('https://billing.stripe.com/p/session/test', 'portal')).toBe('https://billing.stripe.com/p/session/test')
    expect(validatedStripeUrl('https://checkout.stripe.com/c/pay/test', 'portal')).toBeNull()
    expect(validatedStripeUrl('https://billing.stripe.com/p/session/test#other', 'portal')).toBeNull()
  })
  it.each([{ checkoutEnabled: false }, { environment: 'sandbox' }])('keeps Checkout closed for %j', async changes => {
    const f = fixture(); f.setMembership(changes)
    const result = await f.pay.billing('checkout')
    expect(result.state).toBe(changes.environment ? 'unavailable' : 'closed')
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(0)
    expect(f.open).not.toHaveBeenCalled()
  })
  it('keeps both billing and restore extension-page-only and rejects authority injection', () => {
    expect(MESSAGE_SENDER_SCOPE.SUPPORTER_BILLING).toBe('extension-page')
    expect(MESSAGE_SENDER_SCOPE.SUPPORTER_RESTORE).toBe('extension-page')
    expect(parseBackgroundRequest({ type: 'SUPPORTER_BILLING', action: 'checkout' })).toEqual({ type: 'SUPPORTER_BILLING', action: 'checkout' })
    for (const action of ['status', 'start', 'check', 'cancel'] as const) expect(parseBackgroundRequest({ type: 'SUPPORTER_RESTORE', action })).toEqual({ type: 'SUPPORTER_RESTORE', action })
    for (const field of ['url', 'token', 'accountId', 'price', 'pollingSecret']) {
      expect(parseBackgroundRequest({ type: 'SUPPORTER_BILLING', action: 'checkout', [field]: 'injected' })).toBeNull()
      expect(parseBackgroundRequest({ type: 'SUPPORTER_RESTORE', action: 'start', [field]: 'injected' })).toBeNull()
    }
    // Restore with email is retired: no message carries an email any more.
    for (const action of ['status', 'start', 'check', 'cancel']) expect(parseBackgroundRequest({ type: 'SUPPORTER_RESTORE', action, email: 'payer@example.test' })).toBeNull()
  })
})
