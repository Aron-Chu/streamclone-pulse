import { describe, expect, it, vi } from 'vitest'
import { SupporterAccountCoordinator } from '../src/background/supporterAccount.ts'
import { SupporterPayFirstCoordinator } from '../src/background/supporterPayFirst.ts'
import { accountRequestDeadlineMs } from '../src/background/supporterAccountRuntime.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'

const now = Date.parse('2026-10-01T12:00:00Z')
const iso = (delta: number) => new Date(now + delta).toISOString()
const credentials = { accountId: '22222222-2222-4222-8222-222222222222', deviceId: '11111111-1111-4111-8111-111111111111', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), expiresAt: iso(86_400_000), refreshExpiresAt: iso(90 * 86_400_000) }
const attemptId = '33333333-3333-4333-8333-333333333333'
/**
 * Supporter is sold with Twitch sign-in only: by default a Twitch sign-in build
 * with a signed-in Twitch account. An installation account an older version
 * created keeps its portal and devices in either build.
 */
function fixture({ twitchSignIn = true, kind = 'twitch' }: { twitchSignIn?: boolean; kind?: 'twitch' | 'installation' } = {}) {
  const record = { kind: 'linked', ...credentials, ...(kind === 'installation' ? { installation: true } : { twitch: true }) }
  let account: unknown = record, key: unknown = null, journey: unknown = null, clock = now
  let membership = { schemaVersion: 1, accountId: credentials.accountId, accountKind: kind, environment: 'live', revision: 1, status: 'none', serverTime: iso(0), accessFrom: iso(-1000), accessUntil: iso(3_600_000), cacheUntil: iso(60_000), features: {}, checkoutEnabled: true } as Record<string, unknown>
  const request = vi.fn(async (_path: string, _body?: Record<string, unknown>, _bearer?: string): Promise<{status: number; body: unknown; retryAfterMs?: number}> => ({ status: 404, body: null }))
  const supporter = new SupporterAccountCoordinator({ read: async () => account, write: async value => { account = value }, readInstallationKey: async () => key, writeInstallationKey: async value => { key = value }, request: async (path, body, bearer) => path === '/v1/billing/supporter' ? { status: 200, body: membership } : request(path, body, bearer), now: () => clock })
  const open = vi.fn(async (_url: string) => {})
  const recreate = () => new SupporterPayFirstCoordinator({ account: supporter, request, read: async () => journey, write: async value => { journey = value }, open, now: () => clock, twitchSignIn })
  return { supporter, pay: recreate(), recreate, request, open, stored: () => journey, signInAgain: () => { account = record }, advance: (ms: number) => { clock += ms }, setMembership: (changes: Record<string, unknown>) => { membership = { ...membership, ...changes } } }
}
describe('audited Checkout recovery', () => {
  it('expires a disconnected account precaution at the server attempt deadline across worker restarts', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(600_000) } })
    await f.pay.billing('checkout')
    f.request.mockResolvedValueOnce({ status: 204, body: null })
    await f.supporter.run('disconnect')
    expect(await f.pay.billing('status')).toEqual({ state: 'reconnect_required' })
    f.advance(599_999)
    expect(await f.recreate().billing('status')).toEqual({ state: 'reconnect_required' })
    f.advance(1)
    expect(await f.recreate().billing('status')).toEqual({ state: 'idle' })
    expect(f.stored()).not.toHaveProperty('unresolvedAccounts')
    f.signInAgain()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/retry', expiresAt: iso(1_200_000) } })
    expect(await f.pay.billing('checkout')).toEqual({ state: 'waiting', attemptId })
  })
  it('keeps an unpaid open session reopenable while slowing automatic polling at thirty minutes', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(86_400_000) } })
    await f.pay.billing('checkout'); f.advance(5000)
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'open', expiresAt: iso(86_400_000) } })
    expect(await f.pay.billing('status')).toEqual({ state: 'waiting', attemptId })
    f.advance(30 * 60_000)
    expect(await f.recreate().hasPending()).toBe(false)
    // One late check when settings reads the status, then none for ten minutes.
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'open', expiresAt: iso(86_400_000) } })
    expect(await f.recreate().billing('status')).toEqual({ state: 'waiting', attemptId, automaticPolling: false })
    const checks = () => f.request.mock.calls.filter(([path]) => path === `/v1/billing/checkout/${attemptId}`).length
    const late = checks()
    f.advance(10 * 60_000 - 1)
    expect(await f.recreate().billing('status')).toEqual({ state: 'waiting', attemptId, automaticPolling: false })
    expect(checks()).toBe(late)
    expect(await f.pay.billing('resume')).toEqual({ state: 'waiting', attemptId })
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'unpaid' } })
    expect(await f.pay.billing('check')).toEqual({ state: 'expired' })
    expect(f.stored()).not.toHaveProperty('billing')
  })
  it.each([true, false])('still manages a known installation when new account creation is switched off (Twitch sign-in %s)', async twitchSignIn => {
    const f = fixture({ twitchSignIn, kind: 'installation' })
    f.setMembership({ status: 'active', installationAccountsEnabled: false })
    f.request.mockResolvedValueOnce({ status: 200, body: { url: 'https://billing.stripe.com/p/session/local' } })
    expect(await f.pay.billing('portal')).toEqual({ state: 'idle' })
    expect(f.request).toHaveBeenLastCalledWith('/v1/billing/portal', {}, credentials.token)
    expect(f.request.mock.calls.map(([path]) => path)).toEqual(['/v1/billing/portal'])
  })
  it('uses route-specific deadlines longer than Stripe session creation', () => {
    expect(accountRequestDeadlineMs('/v1/billing/checkout')).toBeGreaterThanOrEqual(35_000)
    expect(accountRequestDeadlineMs('/v1/billing/portal')).toBeGreaterThanOrEqual(35_000)
    expect(accountRequestDeadlineMs('/v1/billing/supporter')).toBeLessThan(accountRequestDeadlineMs('/v1/billing/checkout'))
  })
  it('resumes an unpaid provider URL past fifteen minutes until its server expiry', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(86_400_000) } })
    await f.pay.billing('checkout'); f.advance(16 * 60_000)
    expect(await f.pay.billing('resume')).toEqual({ state: 'waiting', attemptId })
    expect(f.open).toHaveBeenCalledTimes(2)
  })
  it('recovers a missing attempt only on explicit check and rePOSTs the same owned account', async () => {
    const f = fixture()
    f.request.mockRejectedValueOnce(new Error('lost checkout response'))
    await f.pay.billing('checkout'); f.advance(5000)
    await f.pay.billing('status')
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(86_400_000) } })
    expect(await f.pay.billing('check')).toEqual({ state: 'waiting', attemptId })
    expect(f.request).toHaveBeenLastCalledWith('/v1/billing/checkout', {}, credentials.token)
    expect(f.open).toHaveBeenCalledTimes(0)
  })
  it('recovers an owned attempt whose provider URL was lost, without navigating on the check', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 503, body: { attemptId, error: 'checkout_unavailable' } })
    expect(await f.pay.billing('checkout')).toEqual({ state: 'confirming', attemptId })
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/recovered', expiresAt: iso(86_400_000) } })
    expect(await f.pay.billing('check')).toEqual({ state: 'waiting', attemptId })
    expect(f.request).toHaveBeenLastCalledWith('/v1/billing/checkout', {}, credentials.token)
    expect(f.open).not.toHaveBeenCalled()
  })
  it('discards navigation and attempt identifiers after identity loss, retaining only hashed uncertainty', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(86_400_000) } })
    await f.pay.billing('checkout')
    f.request.mockResolvedValueOnce({ status: 204, body: null })
    await f.supporter.run('disconnect')
    expect(await f.pay.billing('status')).toEqual({ state: 'reconnect_required' })
    expect(JSON.stringify(f.stored())).not.toMatch(/checkout\.stripe|33333333|22222222/)
    expect(f.stored()).toMatchObject({ unresolvedAccounts: [{ hash: expect.stringMatching(/^[a-f0-9]{64}$/), until: now + 86_400_000 }] })
  })
  it('lists only owned installation devices, refuses current-device peer revocation and strictly scopes messages', async () => {
    const f = fixture({ twitchSignIn: false, kind: 'installation' })
    f.setMembership({ installationAccountsEnabled: true })
    const peer = '55555555-5555-4555-8555-555555555555'
    f.request.mockResolvedValueOnce({ status: 200, body: { currentDeviceId: credentials.deviceId, devices: [{ id: credentials.deviceId, label: 'This extension', createdAt: iso(-1000), expiresAt: iso(900_000) }, { id: peer, label: 'Chrome extension', createdAt: iso(-1000), expiresAt: iso(900_000) }] } })
    expect(await f.pay.devices('list')).toMatchObject({ state: 'ready', currentDeviceId: credentials.deviceId, devices: [{ id: credentials.deviceId }, { id: peer }] })
    f.request.mockResolvedValueOnce({ status: 204, body: null })
    expect(await f.pay.devices('revoke', peer)).toEqual({ state: 'revoked' })
    expect(f.request).toHaveBeenLastCalledWith('/v1/account/installations/devices/revoke', { deviceId: peer }, credentials.token)
    const requests = f.request.mock.calls.length
    expect(await f.pay.devices('revoke', credentials.deviceId)).toEqual({ state: 'error' })
    expect(f.request.mock.calls).toHaveLength(requests)
    expect(f.request.mock.calls.map(([path]) => path)).toEqual(['/v1/account/installations/devices', '/v1/account/installations/devices/revoke'])
    expect(MESSAGE_SENDER_SCOPE.SUPPORTER_DEVICES).toBe('extension-page')
    expect(parseBackgroundRequest({ type: 'SUPPORTER_DEVICES', action: 'list', token: credentials.token })).toBeNull()
    expect(parseBackgroundRequest({ type: 'SUPPORTER_DEVICES', action: 'revoke', deviceId: peer })).toEqual({ type: 'SUPPORTER_DEVICES', action: 'revoke', deviceId: peer })
    expect(parseBackgroundRequest({ type: 'SUPPORTER_RESTORE', action: 'check', email: 'injected@example.test' })).toBeNull()
  })
  it('does not clear unknown payment uncertainty merely because twenty-four hours passed', async () => {
    const f = fixture()
    f.request.mockRejectedValueOnce(new Error('lost checkout'))
    await f.pay.billing('checkout'); f.advance(86_400_001)
    expect(await f.pay.billing('checkout')).toMatchObject({ state: 'reconnect_required' })
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
  })
  it('clears the account marker after authoritative active proof when that account signs in again, and permits its later rejoin', async () => {
    const f = fixture()
    f.request.mockRejectedValueOnce(new Error('lost checkout'))
    await f.pay.billing('checkout')
    f.request.mockResolvedValueOnce({ status: 204, body: null }); await f.supporter.run('disconnect')
    expect(await f.pay.billing('status')).toEqual({ state: 'reconnect_required' })
    expect(f.stored()).toHaveProperty('unresolvedAccounts')
    f.signInAgain()
    f.setMembership({ status: 'active' })
    expect(await f.pay.billing('status')).toEqual({ state: 'active' })
    expect(f.stored()).not.toHaveProperty('unresolvedAccounts')
    f.setMembership({ status: 'expired' })
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/rejoin', expiresAt: iso(86_400_000) } })
    expect(await f.pay.billing('checkout')).toEqual({ state: 'waiting', attemptId })
  })
  it('uses owned expired proof to clear the barrier, rather than the local clock', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(86_400_000) } })
    await f.pay.billing('checkout'); f.advance(5000)
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'expired', expiresAt: iso(4000) } })
    expect(await f.pay.billing('check')).toEqual({ state: 'expired' })
    expect(JSON.stringify(f.stored())).not.toContain('checkout.stripe')
  })
  it('drops a refunded checkout on a late status read, without a click', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(86_400_000) } })
    await f.pay.billing('checkout')
    f.advance(31 * 60_000)
    f.setMembership({ status: 'expired' })
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'active', expiresAt: iso(86_400_000) } })
    expect(await f.recreate().billing('status')).toEqual({ state: 'idle' })
    expect(f.stored()).not.toHaveProperty('billing')
  })
  it('clears a completed owned checkout after its membership has ended, allowing a deliberate rejoin', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(86_400_000) } })
    await f.pay.billing('checkout')
    f.advance(31 * 60_000)
    f.setMembership({ status: 'expired' })
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'active', expiresAt: iso(86_400_000) } })
    expect(await f.pay.billing('check')).toEqual({ state: 'idle' })
    expect(f.stored()).not.toHaveProperty('billing')
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)

    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId: '55555555-5555-4555-8555-555555555555', url: 'https://checkout.stripe.com/c/pay/rejoin', expiresAt: iso(86_400_000) } })
    expect(await f.pay.billing('checkout')).toMatchObject({ state: 'waiting' })
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(2)
  })
  it.each([
    ['an open checkout', { attemptId, state: 'open' }, 'expired'],
    ['a pending checkout', { attemptId, state: 'pending' }, 'expired'],
    ['another checkout', { attemptId: '55555555-5555-4555-8555-555555555555', state: 'active' }, 'expired'],
    ['membership without a paid history', { attemptId, state: 'active' }, 'none'],
    ['membership pending settlement', { attemptId, state: 'active' }, 'pending'],
  ])('keeps the payment barrier for %s', async (_label, attempt, status) => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(86_400_000) } })
    await f.pay.billing('checkout'); f.advance(31 * 60_000)
    f.setMembership({ status })
    f.request.mockResolvedValueOnce({ status: 200, body: attempt })
    const result = await f.pay.billing('check')
    expect(['waiting', 'confirming', 'still_confirming']).toContain(result.state)
    expect(f.stored()).toHaveProperty('billing')
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
  })
  it('honors bounded Retry-After on explicit billing checks and repeated purchase clicks', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, url: 'https://checkout.stripe.com/c/pay/local', expiresAt: iso(86_400_000) } })
    await f.pay.billing('checkout'); f.advance(5000)
    f.request.mockResolvedValueOnce({ status: 429, body: {}, retryAfterMs: 60_000 })
    await f.pay.billing('check'); f.advance(5000); await f.pay.billing('check'); await f.pay.billing('checkout')
    expect(f.request.mock.calls.filter(([path]) => path === `/v1/billing/checkout/${attemptId}`)).toHaveLength(1)
    expect(f.request.mock.calls.filter(([path]) => path === '/v1/billing/checkout')).toHaveLength(1)
    f.advance(55_000); f.request.mockResolvedValueOnce({ status: 200, body: { attemptId, state: 'open', expiresAt: iso(86_400_000) } })
    expect(await f.pay.billing('check')).toMatchObject({ state: 'waiting' })
  })
})
