import type { SupporterBillingState, SupporterRestoreState, SupporterDevicesState } from '../shared/supporterAccount.ts'
import type { TwitchSignInMode, TwitchStepUpResult } from '../shared/twitchSignIn.ts'
import type { SupporterAccountCoordinator } from './supporterAccount.ts'

export const PAY_FIRST_WATCH_MS = 30 * 60_000
const POLL_MS = 5_000
/**
 * After the fast watch ends, a status read (settings opening) still checks
 * now and then, so a settled or refunded checkout drops its card without a
 * click. Nothing keeps the worker awake for it.
 */
const LATE_POLL_MS = 10 * 60_000
const ATTEMPT_MAX_MS = 24 * 60 * 60_000
const RETRY_MAX_MS = 24 * 60 * 60_000
type Billing = { accountId: string; attemptId?: string; phase: 'waiting' | 'confirming'; until: number; watchUntil: number; nextPoll: number; url?: string; checkoutReceived?: true; notOpened?: true }
type UnresolvedAccount = { hash: string; until: number }
type PrivateJourney = { billing?: Billing; checkoutNotOpened?: string; billingRetryUntil?: number; unresolvedAccounts?: UnresolvedAccount[] }
type Result = { status: number; body: unknown; retryAfterMs?: number }
type BillingAction = 'status' | 'check' | 'checkout' | 'resume' | 'portal' | 'portal_confirm'
type Ports = {
  account: SupporterAccountCoordinator
  request: (path: string, body?: Record<string, unknown>, bearer?: string) => Promise<Result>
  read: () => Promise<unknown>
  write: (value: PrivateJourney | null) => Promise<void>
  open: (url: string) => Promise<void>
  changed?: () => Promise<void>
  now?: () => number
  /**
   * Sign in with Twitch builds: Checkout and the portal need a signed-in
   * account, and this coordinator never creates an installation account.
   */
  twitchSignIn?: boolean
  /** Fresh Twitch proof for a portal that answers 403 `recent_auth_required`. */
  stepUp?: (mode: TwitchSignInMode) => Promise<TwitchStepUpResult>
}
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const id = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value)
const secret = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
async function accountHash(accountId: string): Promise<string> { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`supporter-payment-account-v1:${accountId}`))), byte => byte.toString(16).padStart(2, '0')).join('') }
/** The answer a step-up-gated bearer route gives without a fresh Twitch check. */
const needsStepUp = (result: Result) => result.status === 403 && object(result.body).error === 'recent_auth_required'
const retryMs = (result: Result) => Math.max(POLL_MS, Math.min(RETRY_MAX_MS, Number.isFinite(result.retryAfterMs) ? result.retryAfterMs! : 60_000))

/** Provider navigation is performed by the worker only, never by a content page. */
export function validatedStripeUrl(value: unknown, action: 'checkout' | 'portal'): string | null {
  if (typeof value !== 'string' || value.length > 4096) return null
  try {
    const url = new URL(value)
    // Hosted Checkout's opaque fragment remains private and intact.
    if (url.protocol !== 'https:' || url.hostname !== (action === 'checkout' ? 'checkout.stripe.com' : 'billing.stripe.com') || url.username || url.password || url.port || action === 'portal' && url.hash) return null
    return url.href
  } catch { return null }
}

/** One serialized worker owns waits and explicit recovery across settings restarts. */
export class SupporterPayFirstCoordinator {
  private queue: Promise<unknown> = Promise.resolve()
  private now: () => number
  constructor(private ports: Ports) { this.now = ports.now ?? Date.now }
  private serialize<T>(operation: () => Promise<T>, error: T): Promise<T> {
    const task = this.queue.then(operation).catch(() => error)
    this.queue = task
    return task
  }
  private async read(): Promise<PrivateJourney> {
    // Restore fields an older version kept are not read, so the next write drops them.
    const raw = object(await this.ports.read()), b = object(raw.billing)
    const value: PrivateJourney = {}
    if (id(b.accountId) && (b.attemptId === undefined || id(b.attemptId)) && (b.phase === 'waiting' || b.phase === 'confirming') && typeof b.until === 'number' && Number.isFinite(b.until) && typeof b.nextPoll === 'number' && Number.isFinite(b.nextPoll)) value.billing = { ...b, watchUntil: typeof b.watchUntil === 'number' && Number.isFinite(b.watchUntil) ? b.watchUntil : Math.min(b.until, this.now() + PAY_FIRST_WATCH_MS), url: validatedStripeUrl(b.url, 'checkout') ?? undefined } as Billing
    if (Array.isArray(raw.unresolvedAccounts)) {
      // Upgrade old unbounded hashes once; reconcile persists these deadlines.
      const entries = raw.unresolvedAccounts.map(item => secret(item) ? { hash: item, until: this.now() + ATTEMPT_MAX_MS } : object(item))
      value.unresolvedAccounts = entries.filter((item): item is UnresolvedAccount => secret(item.hash) && typeof item.until === 'number' && Number.isFinite(item.until) && item.until > this.now() && item.until <= this.now() + ATTEMPT_MAX_MS).map(item => ({ hash: item.hash, until: item.until }))
      if (!value.unresolvedAccounts.length) delete value.unresolvedAccounts
    }
    if (typeof raw.billingRetryUntil === 'number' && Number.isFinite(raw.billingRetryUntil) && raw.billingRetryUntil > this.now() && raw.billingRetryUntil <= this.now() + RETRY_MAX_MS) value.billingRetryUntil = raw.billingRetryUntil
    if (id(raw.checkoutNotOpened)) value.checkoutNotOpened = raw.checkoutNotOpened
    if (value.billing) {
      if (value.billing.url || value.billing.phase === 'waiting' || b.checkoutReceived === true) value.billing.checkoutReceived = true
      else delete value.billing.checkoutReceived
      if (b.notOpened !== true || value.billing.checkoutReceived) delete value.billing.notOpened
    }
    return value
  }
  /** Called after a worker-owned identity mutation, before its public revision signal. */
  async reconcileIdentity(): Promise<void> {
    const value = await this.read()
    const current = await this.ports.account.localAccountId()
    if (value.checkoutNotOpened !== current) delete value.checkoutNotOpened
    if (value.billing && value.billing.accountId !== current) {
      const hash = await accountHash(value.billing.accountId)
      value.unresolvedAccounts = [...(value.unresolvedAccounts ?? []).filter(item => item.hash !== hash), { hash, until: value.billing.until }]
      // Disconnect does not prove failure. Bound this non-authorizing purchase
      // precaution by the attempt deadline instead of permanently locking out.
      delete value.billing
    }
    await this.ports.write(value)
  }
  async hasPending(): Promise<boolean> {
    const value = await this.read(), current = await this.ports.account.localAccountId()
    return Boolean(value.billing && value.billing.accountId === current && Math.min(value.billing.until, value.billing.watchUntil) > this.now())
  }
  billing(action: BillingAction): Promise<SupporterBillingState> {
    return this.serialize(() => this.performBilling(action), { state: 'unavailable' })
  }
  /**
   * Restore with email is retired: Supporter is bought and kept with Twitch
   * sign-in. Every restore message gets this answer, with no storage or
   * network access, so it can never create or adopt an account.
   */
  async restore(): Promise<SupporterRestoreState> { return { state: 'fallback' } }
  devices(action: 'list' | 'revoke', deviceId?: string, cursor?: string): Promise<SupporterDevicesState> {
    return this.serialize(async (): Promise<SupporterDevicesState> => {
      const current = await this.identity()
      if (!current) return { state: 'unavailable' }
      const capability = await this.ports.account.entitlement()
      if (capability.state !== 'ready' || capability.accountKind !== 'installation' || capability.installationAccountsEnabled !== true) return { state: 'unavailable' }
      if (action === 'revoke') {
        if (!id(deviceId) || deviceId === await this.ports.account.localDeviceId()) return { state: 'error' }
        const result = await this.ports.account.withCredential(token => this.ports.request('/v1/account/installations/devices/revoke', { deviceId }, token), current)
        return { state: result.status === 204 ? 'revoked' : 'error' }
      }
      if (cursor !== undefined && !id(cursor)) return { state: 'error' }
      const result = await this.ports.account.withCredential(token => this.ports.request(`/v1/account/installations/devices${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, undefined, token), current)
      const body = object(result.body)
      if (result.status !== 200 || !id(body.currentDeviceId) || !Array.isArray(body.devices) || body.devices.length > 50 || body.nextCursor !== undefined && !id(body.nextCursor)) return { state: 'error' }
      const devices = body.devices.map(item => {
        const value = object(item)
        if (!id(value.id) || typeof value.label !== 'string' || value.label.length > 80 || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) || typeof value.expiresAt !== 'string' || !Number.isFinite(Date.parse(value.expiresAt)) || value.revokedAt !== undefined && (typeof value.revokedAt !== 'string' || !Number.isFinite(Date.parse(value.revokedAt)))) return null
        return { id: value.id, label: value.label, createdAt: value.createdAt, expiresAt: value.expiresAt, ...(typeof value.revokedAt === 'string' ? { revokedAt: value.revokedAt } : {}) }
      })
      if (devices.some(item => !item)) return { state: 'error' }
      return { state: 'ready', devices: devices.filter(item => item !== null), currentDeviceId: body.currentDeviceId, ...(typeof body.nextCursor === 'string' ? { nextCursor: body.nextCursor } : {}) }
    }, { state: 'unavailable' })
  }
  async tick(): Promise<void> { await this.billing('status') }
  /**
   * Runs on every worker start and is safe to repeat: a checkout record an
   * older version kept may still hold a Restore with email wait and its
   * secrets. Reading drops them; this writes the record back only when there
   * was something to drop.
   */
  retireRestoreLeftovers(): Promise<void> {
    return this.serialize(async () => {
      const raw = object(await this.ports.read())
      if (['restore', 'restoreStart', 'restoreResult', 'restoreRetryUntil'].some(key => key in raw)) await this.ports.write(await this.read())
    }, undefined)
  }
  private async identity(): Promise<string | null> {
    const state = await this.ports.account.run('status')
    return state.state === 'linked' ? state.accountId : null
  }
  /**
   * Supporter is sold with Twitch sign-in only: only a signed-in account that
   * is not an installation may create or reopen a Checkout session. Otherwise
   * a leftover attempt is only read.
   */
  private async mayCreateCheckout(): Promise<boolean> {
    return this.ports.twitchSignIn === true && !await this.ports.account.isInstallationIdentity()
  }
  private async performBilling(action: BillingAction): Promise<SupporterBillingState> {
    await this.reconcileIdentity()
    const value = await this.read()
    // Inside a server Retry-After window nothing is sent: a pending payment
    // stays pending, and a new Checkout or portal request waits it out.
    if (value.billingRetryUntil && value.billingRetryUntil > this.now()) {
      if (value.billing) { if (action !== 'status') return { state: 'still_confirming', ...(value.billing.attemptId ? { attemptId: value.billing.attemptId } : {}) } }
      else if (action !== 'status' || !value.unresolvedAccounts?.length) return { state: 'try_later', retryAt: value.billingRetryUntil }
    }
    const portal = action === 'portal' || action === 'portal_confirm'
    if (value.billing) {
      if (await this.identity() !== value.billing.accountId) { await this.reconcileIdentity(); return { state: 'reconnect_required' } }
      if (action === 'resume' && value.billing.phase === 'waiting' && value.billing.url && value.billing.until > this.now() && await this.mayCreateCheckout()) {
        await this.ports.open(value.billing.url)
        return { state: 'waiting', ...(value.billing.attemptId ? { attemptId: value.billing.attemptId } : {}) }
      }
      if (!portal) {
        if (action === 'checkout' && value.billing.notOpened) return await this.mayCreateCheckout() ? this.createOrRecoverCheckout(value, value.billing.accountId, true) : { state: 'closed' }
        if (action === 'check' && !value.billing.url && await this.mayCreateCheckout()) {
          const recovered = await this.createOrRecoverCheckout(value, value.billing.accountId, false)
          // A named expired/pending result also has an owned read that may
          // establish terminal proof. An explicit recovery never loops POSTs.
          return recovered.state !== 'waiting' && value.billing?.attemptId && (recovered.state === 'confirming' || recovered.state === 'still_confirming') ? this.pollBilling(value, true) : recovered
        }
        return this.pollBilling(value, action === 'check')
      }
    }
    if ((action === 'status' || action === 'check') && value.checkoutNotOpened && !value.billing && !value.unresolvedAccounts?.length) return { state: 'checkout_not_opened' }
    if (action === 'status' && !value.unresolvedAccounts?.length) return { state: 'idle' }
    if (action === 'resume') return { state: value.unresolvedAccounts?.length ? 'reconnect_required' : 'idle' }
    if (value.unresolvedAccounts?.length) {
      const current = await this.identity()
      if (!current) return { state: 'reconnect_required' }
      const membership = await this.ports.account.entitlement()
      if (membership.state === 'ready' && (membership.status === 'active' || membership.status === 'grace')) {
        // Verified access resolves this account's earlier uncertain payment;
        // unrelated old-account fingerprints remain untouched.
        const currentHash = await accountHash(current)
        if (value.unresolvedAccounts.some(item => item.hash === currentHash)) await this.resolveBilling(value, current)
        if (!portal) return { state: 'active' }
      } else {
        const currentHash = await accountHash(current)
        if (action !== 'check' || !value.unresolvedAccounts.some(item => item.hash === currentHash)) return { state: 'reconnect_required' }
        // Recovering the attempt means asking for its Checkout session again.
        // Without that, the earlier payment stays unknown until its deadline.
        if (!await this.mayCreateCheckout()) return { state: 'still_confirming' }
        value.billing = { accountId: current, phase: 'confirming', until: this.now() + ATTEMPT_MAX_MS, watchUntil: this.now() + PAY_FIRST_WATCH_MS, nextPoll: this.now() }
        await this.ports.write(value)
        return this.createOrRecoverCheckout(value, current, false)
      }
    }
    if (action === 'status' || action === 'check') return { state: 'idle' }
    if (this.ports.twitchSignIn) {
      const signedIn = await this.signedInBilling(action, value)
      if (signedIn) return signedIn
    } else if (action === 'portal_confirm') return { state: 'unavailable' }
    // No Twitch sign-in, or an installation account: Supporter is not sold.
    // Nothing here creates an account or a Checkout session (a leftover
    // attempt above was only read): Checkout is closed, and only an account
    // this browser already holds can open its portal.
    if (!portal) return { state: 'closed' }
    const accountId = await this.identity()
    if (!accountId) return { state: 'unavailable' }
    const capability = await this.ports.account.entitlement()
    if (capability.state !== 'ready') return { state: 'unavailable' }
    // An email account keeps its fresh-signin website journey.
    if (capability.accountKind === 'email') return { state: 'fallback' }
    if (capability.accountKind === undefined && capability.installationAccountsEnabled !== true && !await this.ports.account.isInstallationIdentity()) return { state: 'fallback' }
    if (capability.accountKind !== 'installation') return { state: 'unavailable' }
    const result = await this.ports.account.withCredential(token => this.ports.request('/v1/billing/portal', {}, token), accountId)
    if (result.status === 429) { value.billingRetryUntil = this.now() + retryMs(result); await this.ports.write(value); return { state: 'try_later', retryAt: value.billingRetryUntil } }
    const url = result.status === 200 ? validatedStripeUrl(object(result.body).url, 'portal') : null
    if (!url) return { state: result.status === 404 || result.status === 503 ? 'unavailable' : 'error' }
    if (await this.identity() !== accountId) return { state: 'error' }
    await this.ports.open(url)
    return { state: 'idle' }
  }
  /**
   * Checkout and the portal for a signed-in account (Sign in with Twitch
   * builds). Nothing here creates an account. Returns null only for an
   * installation account, which keeps only its portal.
   */
  private async signedInBilling(action: 'checkout' | 'resume' | 'portal' | 'portal_confirm', value: PrivateJourney): Promise<SupporterBillingState | null> {
    if (action === 'resume') return { state: 'idle' }
    const account = await this.ports.account.run('status')
    if (account.state !== 'linked') return { state: account.state === 'unavailable' && account.linked ? 'unavailable' : 'sign_in_required' }
    const capability = await this.ports.account.entitlement()
    if (capability.state !== 'ready') return { state: 'unavailable' }
    if (capability.accountKind === 'installation') return null
    if (action === 'portal' || action === 'portal_confirm') return this.openSignedInPortal(account.accountId, action === 'portal_confirm' ? 'interactive' : 'silent')
    if (capability.status === 'active' || capability.status === 'grace') return { state: 'active' }
    if (capability.status === 'review') return { state: 'review' }
    if (capability.status === 'pending') return { state: 'confirming' }
    if (!capability.checkoutEnabled || !await this.mayCreateCheckout()) return { state: 'closed' }
    value.billing = { accountId: account.accountId, phase: 'confirming', until: this.now() + ATTEMPT_MAX_MS, watchUntil: this.now() + PAY_FIRST_WATCH_MS, nextPoll: this.now() + POLL_MS }
    await this.ports.write(value)
    return this.createOrRecoverCheckout(value, account.accountId, true)
  }
  /**
   * Opens Stripe's portal for the signed-in account only. A portal that asks
   * for a recent Twitch check gets one silent attempt (or, from a click, the
   * Twitch window) and one retry. It never loops, and never opens the portal
   * after a check that named a different Twitch account.
   */
  private async openSignedInPortal(accountId: string, mode: TwitchSignInMode): Promise<SupporterBillingState> {
    const portal = () => this.ports.account.withCredential(token => this.ports.request('/v1/billing/portal', {}, token), accountId)
    let result = await portal()
    if (needsStepUp(result)) {
      const proof: TwitchStepUpResult = this.ports.stepUp ? await this.ports.stepUp(mode) : { ok: false, error: 'unavailable' }
      if (!proof.ok) {
        if (proof.error === 'identity_mismatch') return { state: 'wrong_account' }
        if (proof.error === 'sign_in_required') return { state: 'sign_in_required' }
        // A silent check that cannot finish, or a closed window: a click can try again.
        if (mode === 'silent' || proof.error === 'cancelled' || proof.error === 'interaction_required' || proof.error === 'busy') return { state: 'step_up_required' }
        return { state: proof.error === 'network' || proof.error === 'unavailable' || proof.error === 'try_later' ? 'unavailable' : 'error' }
      }
      if (await this.identity() !== accountId) return { state: 'error' }
      result = await portal()
      if (needsStepUp(result)) return { state: 'step_up_required' }
    }
    const body = object(result.body)
    // An invited tester's email account without a Twitch identity keeps the website path.
    if (result.status === 403 && body.error === 'browser_sign_in_required') return { state: 'fallback' }
    if (result.status === 429) { const value = await this.read(); value.billingRetryUntil = this.now() + retryMs(result); await this.ports.write(value); return { state: 'try_later', retryAt: value.billingRetryUntil } }
    const url = result.status === 200 ? validatedStripeUrl(body.url, 'portal') : null
    if (!url) return { state: result.status === 404 || result.status === 503 ? 'unavailable' : 'error' }
    if (await this.identity() !== accountId) return { state: 'error' }
    await this.ports.open(url)
    return { state: 'idle' }
  }
  private async resolveBilling(value: PrivateJourney, accountId: string): Promise<void> {
    delete value.checkoutNotOpened
    delete value.billing
    const hash = await accountHash(accountId)
    value.unresolvedAccounts = value.unresolvedAccounts?.filter(item => item.hash !== hash)
    if (!value.unresolvedAccounts?.length) delete value.unresolvedAccounts
    await this.ports.write(value)
  }
  private async createOrRecoverCheckout(value: PrivateJourney, accountId: string, navigate: boolean): Promise<SupporterBillingState> {
    // The only Checkout POST. Callers check first; this keeps it true for any later caller.
    if (!await this.mayCreateCheckout()) return { state: 'closed' }
    if (value.billing?.notOpened) { delete value.billing.notOpened; await this.ports.write(value) }
    let result: Result
    try { result = await this.ports.account.withCredential(token => this.ports.request('/v1/billing/checkout', {}, token), accountId) }
    catch { return { state: 'confirming' } }
    if (await this.ports.account.localAccountId() !== accountId) { await this.reconcileIdentity(); return { state: 'reconnect_required' } }
    const body = object(result.body), pending = value.billing!
    if (id(body.attemptId)) pending.attemptId = body.attemptId
    this.updateExpiry(pending, body)
    await this.ports.write(value)
    if (result.status === 403 && body.error === 'checkout_disabled') {
      // During explicit recovery, closure cannot prove an earlier lost payment
      // absent. Keep its barrier until an owned terminal attempt is observed.
      if (!navigate) return { state: 'still_confirming' }
      await this.resolveBilling(value, accountId); return { state: 'closed' }
    }
    if (result.status === 409 && body.error === 'subscription_exists') {
      const membership = await this.ports.account.entitlement()
      if (membership.state === 'ready' && (membership.status === 'active' || membership.status === 'grace')) { await this.resolveBilling(value, accountId); return { state: 'active' } }
      return { state: 'confirming' }
    }
    if (result.status === 409 && id(body.attemptId) && (body.error === 'checkout_pending' || body.error === 'checkout_expired')) return { state: 'confirming', attemptId: body.attemptId }
    if (navigate && result.status === 403 && body.error === 'browser_sign_in_required') {
      // An invited tester's email account without a Twitch identity: no
      // attempt exists, so the website's own sign-in and checkout take over.
      await this.resolveBilling(value, accountId); return { state: 'fallback' }
    }
    if (navigate && (result.status === 403 || result.status === 409) && body.error === 'checkout_not_available') { await this.resolveBilling(value, accountId); return { state: 'closed' } }
    if (result.status !== 200 && result.status !== 201) {
      if (result.status === 429) { value.billingRetryUntil = this.now() + retryMs(result); pending.nextPoll = value.billingRetryUntil; await this.ports.write(value) }
      if (navigate && (result.status === 400 || result.status === 403 || result.status === 429)) { await this.resolveBilling(value, accountId); return result.status === 429 ? { state: 'try_later', retryAt: value.billingRetryUntil! } : { state: 'error' } }
      return pending.attemptId ? this.pollBilling(value, true) : { state: 'confirming' }
    }
    const url = validatedStripeUrl(body.url, 'checkout')
    if (!id(body.attemptId) || !url || typeof body.expiresAt !== 'string' || !Number.isFinite(Date.parse(body.expiresAt))) return { state: 'still_confirming', ...(pending.attemptId ? { attemptId: pending.attemptId } : {}) }
    pending.attemptId = body.attemptId; pending.phase = 'waiting'; pending.url = url; pending.checkoutReceived = true
    delete pending.notOpened
    delete value.checkoutNotOpened
    await this.ports.write(value)
    if (navigate) await this.ports.open(url)
    return { state: 'waiting', attemptId: body.attemptId }
  }
  private updateExpiry(pending: Billing, body: Record<string, unknown>): void {
    const deadline = typeof body.expiresAt === 'string' ? Date.parse(body.expiresAt) : NaN
    // Session lifetime bounds navigation and disconnected-account precautions.
    // Automatic polling has its own shorter lifetime.
    if (Number.isFinite(deadline) && deadline <= this.now() + ATTEMPT_MAX_MS) pending.until = deadline
  }
  private async pollBilling(value: PrivateJourney, explicit = false): Promise<SupporterBillingState> {
    const pending = value.billing!
    let ownedCompletedAttempt = false
    const projection = (): SupporterBillingState => pending.notOpened && !pending.url && !pending.checkoutReceived ? { state: 'checkout_not_opened' } : ({ state: this.now() >= pending.until || !pending.attemptId || this.now() >= pending.watchUntil && pending.phase === 'confirming' ? 'still_confirming' : pending.phase, ...(pending.attemptId ? { attemptId: pending.attemptId } : {}), ...(this.now() >= pending.watchUntil ? { automaticPolling: false } : {}) })
    const late = !explicit && pending.watchUntil <= this.now()
    // Even a weeks-old local deadline says nothing about the server outcome.
    // Settings reads reconcile at the bounded late cadence; no timer is kept
    // alive after the fast watch ends.
    if (value.billingRetryUntil && value.billingRetryUntil > this.now() || !explicit && pending.nextPoll > this.now()) return projection()
    pending.nextPoll = this.now() + (late ? LATE_POLL_MS : POLL_MS)
    await this.ports.write(value)
    if (pending.attemptId) {
      const result = await this.ports.account.withCredential(token => this.ports.request(`/v1/billing/checkout/${pending.attemptId}`, undefined, token), pending.accountId)
      const body = object(result.body)
      if (result.status === 429) { value.billingRetryUntil = this.now() + retryMs(result); pending.nextPoll = value.billingRetryUntil; await this.ports.write(value); return projection() }
      if (result.status === 200 && body.attemptId === pending.attemptId) {
        this.updateExpiry(pending, body)
        const neverOpened = !pending.url && !pending.checkoutReceived && pending.phase !== 'waiting'
        if (body.state === 'failed') {
          await this.resolveBilling(value, pending.accountId)
          if (neverOpened) { value.checkoutNotOpened = pending.accountId; await this.ports.write(value) }
          return { state: neverOpened ? 'checkout_not_opened' : 'expired' }
        }
        if (body.state === 'created' && neverOpened) pending.notOpened = true
        else delete pending.notOpened
        if (body.state === 'expired' || body.state === 'unpaid' || body.state === 'review') { await this.resolveBilling(value, pending.accountId); return { state: body.state === 'review' ? 'review' : 'expired' } }
        // `active` is an owned, historical completion of this exact attempt,
        // not evidence that the subscription is still active today.
        ownedCompletedAttempt = body.state === 'active'
        if (body.state === 'paid' || body.state === 'active' || body.state === 'complete' || body.state === 'completed' || body.state === 'pending') pending.phase = 'confirming'
      }
    }
    const membership = await this.ports.account.entitlement()
    if (membership.state === 'ready' && (membership.status === 'active' || membership.status === 'grace' || membership.status === 'review')) {
      await this.resolveBilling(value, pending.accountId)
      await this.ports.changed?.().catch(() => undefined)
      return { state: membership.status === 'review' ? 'review' : 'active' }
    }
    // An authoritative completed attempt plus a fresh ended entitlement ends
    // this attempt's local double-payment precaution. Neither an expired
    // entitlement alone nor a different/pending attempt is sufficient. A new
    // payment still requires an explicit click and the server's subscription
    // and unresolved-attempt checks.
    if (ownedCompletedAttempt && membership.state === 'ready' && membership.status === 'expired' && await this.ports.account.localAccountId() === pending.accountId) {
      await this.resolveBilling(value, pending.accountId)
      await this.ports.changed?.().catch(() => undefined)
      return { state: 'idle' }
    }
    await this.ports.write(value)
    return projection()
  }
}
