// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ACCOUNT_COPY, MEMBERSHIP_WAKE_DEBOUNCE_MS, MEMBERSHIP_WATCH_DELAYS_MS, MEMBERSHIP_WATCH_MS, SupporterJourney, accountReference, retryWaitCopy, type FramedSupporter } from '../src/options/SupporterJourney.tsx'
import type { SupporterAccountAction, SupporterAccountState, SupporterEntitlement, SupporterBillingState, SupporterRestoreState } from '../src/shared/supporterAccount.ts'
import type { TwitchSignInResponse, TwitchSignInStage } from '../src/shared/twitchSignIn.ts'
import type { SeenInChatLink } from '../src/options/SupporterChatBadgeControls.tsx'
import { CANONICAL_PORTAL_ORIGIN } from '../src/shared/portalLinks.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ACCOUNT_ID = '11111111-1111-4111-8111-1111111a1b2c'
const linked: SupporterAccountState = { state: 'linked', accountId: ACCOUNT_ID, expiresAt: new Date(Date.now() + 86_400_000).toISOString() }
/** Returning to the page after the wake debounce: the card re-reads billing and membership by itself. */
let wakeOffset = 0
const wakeLater = async () => {
  const now = performance.now.bind(performance)
  const offset = wakeOffset += MEMBERSHIP_WAKE_DEBOUNCE_MS
  const later = vi.spyOn(performance, 'now').mockImplementation(() => now() + offset)
  try { await act(async () => { window.dispatchEvent(new Event('focus')) }) } finally { later.mockRestore() }
}
const pendingLink = (overrides: Record<string, unknown> = {}) => ({ state: 'pending', code: 'ABCDE-12345', expiresAt: new Date(Date.now() + 600_000).toISOString(), retryAfterSeconds: 5, ...overrides }) as SupporterAccountState
const ready = (status: string, extra: Partial<Extract<SupporterEntitlement, { state: 'ready' }>> = {}): SupporterEntitlement =>
  ({ state: 'ready', status, supportPeriods: status === 'none' ? 0 : 2, features: [], checkoutEnabled: true, ...(extra.installationAccountsEnabled ? { accountKind: 'installation', restoreEligible: true } : {}), ...extra }) as SupporterEntitlement
/** A member's one Stripe door: a quiet link, never a filled button. */
const BILLING = 'Billing and receipts on Stripe ↗'
/** B (30 Nov): nothing on sale, a non-member gets no card; the Looks library says Supporter isn't on sale. */
const NOT_ON_SALE = "isn't on sale"

type Worker = {
  account: (action: SupporterAccountAction) => SupporterAccountState | Promise<SupporterAccountState> | Error
  entitlement: () => SupporterEntitlement | Promise<SupporterEntitlement> | Error
  billing?: (action: string) => SupporterBillingState | Promise<SupporterBillingState>
  restore?: (action: string, email?: string) => SupporterRestoreState | Promise<SupporterRestoreState>
  devices?: (action: string, deviceId?: string) => import('../src/shared/supporterAccount.ts').SupporterDevicesState
  twitch?: (message: { action: string; mode?: string; forceVerify?: boolean; confirm?: boolean }) => Omit<TwitchSignInResponse, 'type'> | Promise<Omit<TwitchSignInResponse, 'type'>>
  link?: (action: string) => { ok: boolean; login?: string; error?: string }
  /** My Moments in the worker: the snapshot and the one-time move ask. */
  moments?: (message: { action?: string; command?: { kind: string }; answer?: string }) => unknown
}

async function mount(worker: Worker, onEntitlement?: (value: SupporterEntitlement | null) => void, twitchStage: TwitchSignInStage = 'off', slots: { children?: React.ComponentProps<typeof SupporterJourney>['children']; publicCard?: (link: SeenInChatLink) => React.ReactNode; onSaleChange?: (onSale: boolean) => void; framed?: FramedSupporter; view?: 'looks' | 'account' } = {}) {
  const write = vi.fn()
  const listeners = new Set<(changes: Record<string, chrome.storage.StorageChange>) => void>()
  const sendMessage = vi.fn(async (message: { type: string; action?: string; email?: string; deviceId?: string; mode?: string; forceVerify?: boolean; confirm?: boolean; command?: { kind: string }; answer?: string }) => {
    if (message.type === 'MY_MOMENTS' && worker.moments) return worker.moments(message)
    if (message.type === 'SUPPORTER_ACCOUNT') {
      const account = await worker.account(message.action as SupporterAccountAction)
      if (account instanceof Error) throw account
      return { type: 'SUPPORTER_ACCOUNT', account }
    }
    if (message.type === 'SUPPORTER_ENTITLEMENT') {
      const entitlement = await worker.entitlement()
      if (entitlement instanceof Error) throw entitlement
      return { type: 'SUPPORTER_ENTITLEMENT', entitlement }
    }
    if (message.type === 'SUPPORTER_BILLING') return { type: 'SUPPORTER_BILLING', billing: (await worker.billing?.(message.action!)) ?? { state: 'fallback' } }
    if (message.type === 'SUPPORTER_RESTORE' && worker.restore) return { type: 'SUPPORTER_RESTORE', restore: await worker.restore(message.action!, message.email) }
    if (message.type === 'SUPPORTER_DEVICES' && worker.devices) return { type: 'SUPPORTER_DEVICES', devices: worker.devices(message.action!, message.deviceId) }
    if (message.type === 'SUPPORTER_TWITCH_LINK' && worker.link) return { type: 'SUPPORTER_TWITCH_LINK', ...worker.link(message.action!) }
    if (message.type === 'TWITCH_SIGN_IN' && worker.twitch) return { type: 'TWITCH_SIGN_IN', ...(await worker.twitch({ action: message.action!, mode: message.mode, forceVerify: message.forceVerify, confirm: message.confirm })) }
    return undefined
  })
  const create = vi.fn(async () => ({}))
  vi.stubGlobal('chrome', {
    runtime: { sendMessage },
    tabs: { create },
    storage: {
      local: { set: write, get: vi.fn(async () => ({})) },
      sync: { set: write, get: vi.fn(async () => ({})) },
      onChanged: {
        addListener: (listener: (changes: Record<string, chrome.storage.StorageChange>) => void) => listeners.add(listener),
        removeListener: (listener: (changes: Record<string, chrome.storage.StorageChange>) => void) => listeners.delete(listener),
      },
    },
  })
  vi.stubGlobal('fetch', write)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<SupporterJourney onEntitlement={onEntitlement} onSaleChange={slots.onSaleChange} twitchStage={twitchStage} publicCard={slots.publicCard} framed={slots.framed} view={slots.view}>{slots.children}</SupporterJourney>))
  const button = (name: string) => [...host.querySelectorAll('button')].find(element => element.textContent === name)
  return {
    host, sendMessage, create, write, listeners,
    text: () => host.textContent ?? '',
    state: () => host.querySelector('[data-journey-state]')?.getAttribute('data-journey-state'),
    link: () => host.querySelector<HTMLAnchorElement>('a[data-supporter-action="billing"]'),
    hrefs: () => [...host.querySelectorAll('a')].map(anchor => anchor.getAttribute('href') ?? ''),
    /** The journey's buttons. */
    buttons: () => [...host.querySelectorAll('button')].map(element => element.textContent ?? ''),
    /** B (30 Nov): no card is drawn; the journey stays, hidden, for its state. */
    noCard: () => host.querySelector('.pulse-supporter-card') === null && host.querySelector('[hidden][data-supporter-card="none"] [data-journey-state]') !== null,
    /** Which of offer A's four states the card is in. */
    offer: () => host.querySelector('[data-journey-state]')?.getAttribute('data-offer-state') ?? null,
    /** The filled buttons: at most one. */
    primaries: () => [...host.querySelectorAll('.pulse-journey-primary')].map(element => element.textContent ?? ''),
    click: async (name: string) => { const target = button(name); if (!target) throw new Error(`no button ${name}: ${[...host.querySelectorAll('button')].map(b => b.textContent)}`); await act(async () => target.click()) },
    change: async (changes: Record<string, chrome.storage.StorageChange>) => { await act(async () => { for (const listener of listeners) listener(changes) }) },
    calls: (type: string, action?: string) => sendMessage.mock.calls.filter(([message]) => message.type === type && (action === undefined || message.action === action)).length,
    cleanup: () => { act(() => root.unmount()); host.remove() },
  }
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); sessionStorage.clear() })

describe('pay-first settings', () => {
  it.each(['active', 'pending'] as const)('asks before disconnecting a %s installation and preserves it when canceled', async status => {
    const view = await mount({ account: () => linked, entitlement: () => ready(status, { accountKind: 'installation', installationAccountsEnabled: true }), billing: () => ({ state: status === 'pending' ? 'waiting' : 'idle' }) })
    try {
      await view.click('Sign out')
      expect(view.calls('SUPPORTER_ACCOUNT', 'disconnect')).toBe(0)
      expect(view.text()).toContain('does not cancel your subscription')
      // A key-only connection never synced My Moments, so nothing is removed.
      expect(view.text()).toContain('Your bookmarks, notes and watched history stay in this browser.')
      expect(view.text()).not.toContain('This removes the watched history')
      await view.click('Stay signed in')
      expect(view.calls('SUPPORTER_ACCOUNT', 'disconnect')).toBe(0)
      expect(view.buttons()).not.toContain('Confirm sign out')
      await view.click('Sign out')
      await view.click('Confirm sign out')
      expect(view.calls('SUPPORTER_ACCOUNT', 'disconnect')).toBe(1)
    } finally { view.cleanup() }
  })
  it('keeps an unpaid checkout primary and offers a manual status check when automatic polling has paused', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { installationAccountsEnabled: true }), billing: () => ({ state: 'waiting', automaticPolling: false }) })
    try {
      expect(view.host.querySelector('.pulse-journey-primary')?.textContent).toBe('Return to Stripe checkout')
      expect(view.text()).toContain('Automatic checks have paused')
      await view.click('Check payment status')
      expect(view.calls('SUPPORTER_BILLING', 'check')).toBe(1)
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })
  it('checks pending installation payments through the worker without opening website cookie billing', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('pending', { accountKind: 'installation', installationAccountsEnabled: true }), billing: () => ({ state: 'idle' }) })
    try {
      expect(view.link()).toBeNull()
      await view.click('Check payment status')
      expect(view.calls('SUPPORTER_BILLING', 'check')).toBe(1)
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })
  it.each(['ineligible', 'conflict', 'expired', 'error'] as const)('never reads a worker restore, so a stale %s result cannot cover membership management', async result => {
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { accountKind: 'installation', installationAccountsEnabled: true, restoreEligible: false }), restore: () => ({ state: result }), billing: () => ({ state: 'idle' }) })
    try {
      expect(view.calls('SUPPORTER_RESTORE')).toBe(0)
      expect(view.state()).toBe('active')
      expect(view.primaries()).toEqual([])
      await view.click(BILLING)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(1)
    } finally { view.cleanup() }
  })
  it.each([
    ['unavailable', { state: 'unavailable', reason: 'temporarily_unavailable' }],
    ['error', { state: 'error' }],
    ['not_linked', { state: 'not_linked' }],
    ['none', ready('none', { installationAccountsEnabled: true })],
    ['expired', ready('expired', { installationAccountsEnabled: true })],
    ['review', ready('review', { installationAccountsEnabled: true })],
  ] as Array<[string, SupporterEntitlement]>)('refreshes a %s UI projection after worker payment confirmation without another checkout', async (_name, initial) => {
    let membership = initial
    const onEntitlement = vi.fn()
    const view = await mount({ account: () => linked, entitlement: () => membership, billing: () => ({ state: 'active' }) }, onEntitlement)
    try {
      expect(view.state()).toBe('membership-loading')
      expect(view.host.querySelectorAll('.pulse-journey-primary')).toHaveLength(1)
      expect(view.host.querySelector('.pulse-journey-primary')?.textContent).toBe('Check again')
      expect(view.text()).toContain('Check your current membership before starting another payment')
      expect(view.text()).not.toContain('Supporter active')
      expect(view.text()).not.toContain('Your Supporter finishes are unlocked')
      expect(view.buttons()).not.toContain('Rejoin')
      expect(view.buttons()).not.toContain('Become a Supporter')
      expect(view.buttons()).not.toContain(BILLING)
      expect(onEntitlement.mock.calls.some(([value]) => value?.state === 'ready' && (value.status === 'active' || value.status === 'grace'))).toBe(false)
      membership = ready('active', { installationAccountsEnabled: true })
      await view.click('Check again')
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(2)
      expect(view.calls('SUPPORTER_BILLING', 'status')).toBe(2)
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(0)
      expect(view.create).not.toHaveBeenCalled()
      expect(view.state()).toBe('active')
      expect(view.primaries()).toEqual([])
      expect(view.buttons()).toContain(BILLING)
      expect(onEntitlement).toHaveBeenLastCalledWith(membership)
    } finally { view.cleanup() }
  })
  it('keeps read-only recovery when a confirmed worker payment cannot refresh the UI entitlement', async () => {
    const onEntitlement = vi.fn()
    const view = await mount({ account: () => linked, entitlement: () => ({ state: 'error' }), billing: () => ({ state: 'active' }) }, onEntitlement)
    try {
      await view.click('Check again')
      expect(view.state()).toBe('membership-loading')
      expect(view.host.querySelectorAll('.pulse-journey-primary')).toHaveLength(1)
      expect(view.host.querySelector('.pulse-journey-primary')?.textContent).toBe('Check again')
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(2)
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(0)
      // A failed read is not a membership: paid controls get null and pause.
      expect(onEntitlement).toHaveBeenLastCalledWith(null)
      expect(view.text()).not.toContain('Supporter active')
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })
  it.each([
    ['active', BILLING, 0],
    ['grace', 'Fix payment ↗', 1],
  ] as const)('keeps verified %s membership management above worker payment confirmation', async (status, label, filled) => {
    const view = await mount({ account: () => linked, entitlement: () => ready(status, { installationAccountsEnabled: true }), billing: () => ({ state: 'active' }) })
    try {
      expect(view.state()).toBe(status)
      expect(view.primaries()).toEqual(filled ? [label] : [])
      await view.click(label)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(1)
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })
  it.each(['none', 'expired'] as const)('keeps an expired Checkout session read-only when the %s membership cannot open Checkout', async status => {
    for (const checkoutEnabled of [false, undefined]) {
      const view = await mount({ account: () => linked, entitlement: () => ready(status, { installationAccountsEnabled: true, checkoutEnabled }), billing: () => ({ state: 'expired' }) })
      try {
        expect(view.state()).toBe('checkout-closed')
        expect(view.offer()).toBe('not-on-sale')
        expect(view.primaries()).toEqual([])
        // A paid (ended) membership keeps the card for its withdraw link; a new visitor gets none.
        expect(view.noCard()).toBe(status === 'none')
        expect(view.text()).not.toContain(NOT_ON_SALE)
        expect(view.host.querySelector('[data-offer-price]')).toBeNull()
        expect(view.buttons()).not.toContain('Start checkout again')
        expect(view.buttons()).not.toContain('Rejoin')
        expect(view.buttons()).not.toContain('Check again')
        expect(view.buttons()).not.toContain('Try the looks')
        await wakeLater()
        expect(view.calls('SUPPORTER_ENTITLEMENT')).toBeGreaterThan(1)
        expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
        expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(0)
        expect(view.create).not.toHaveBeenCalled()
      } finally { view.cleanup() }
    }
  })
  it.each(['none', 'expired'] as const)('allows one fresh Checkout after confirmed session expiry when the %s membership can open Checkout', async status => {
    let billing: SupporterBillingState = { state: 'expired' }
    // On sale needs Twitch sign-in in the build and a Twitch account.
    const view = await mount({ account: () => linked, entitlement: () => ready(status, { accountKind: 'twitch', checkoutEnabled: true }), billing: action => action === 'checkout' ? (billing = { state: 'confirming' }) : billing }, undefined, 'public')
    try {
      expect(view.state()).toBe('checkout-expired')
      expect(view.host.querySelectorAll('.pulse-journey-primary')).toHaveLength(1)
      expect(view.host.querySelector('.pulse-journey-primary')?.textContent).toBe('Start checkout again')
      await view.click('Start checkout again')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(1)
      expect(view.state()).toBe('payment-pending')
      expect(view.host.querySelector('.pulse-journey-primary')?.textContent).toBe('Check payment status')
      expect(view.text()).toContain('Do not pay again')
      expect(view.buttons()).not.toContain('Start checkout again')
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })
  it.each([
    ['waiting', 'stripe-open', 'Return to Stripe checkout', 'resume'],
    ['confirming', 'payment-pending', 'Check payment status', 'check'],
    ['still_confirming', 'still-confirming', 'Check payment status', 'check'],
    ['reconnect_required', 'previous-payment-unresolved', 'Contact support', 'support'],
    ['review', 'review', 'Contact support', 'support'],
    ['closed', 'checkout-closed', null, 'none'],
    ['unavailable', 'billing-unavailable', 'Try again', 'read'],
    ['error', 'billing-unavailable', 'Try again', 'read'],
  ] as const)('keeps the %s action above an ended installation membership', async (billingState, journeyState, label, action) => {
    // Closed sign-ups have no action at all (B, 30 Nov): only the withdraw link of a paid membership.
    for (const checkoutEnabled of [true, false]) {
      const view = await mount({ account: () => linked, entitlement: () => ready('expired', { installationAccountsEnabled: true, checkoutEnabled }), billing: () => ({ state: billingState }) })
      try {
        expect(view.state()).toBe(journeyState)
        expect(view.primaries()).toEqual(label === null ? [] : [label])
        if (label === null) expect(view.host.querySelectorAll('.pulse-journey button')).toHaveLength(0)
        expect(view.buttons()).not.toContain('Rejoin')
        expect(view.buttons()).not.toContain(BILLING)
        expect(view.text()).not.toContain('US$3.99')
        if (billingState === 'confirming' || billingState === 'still_confirming' || billingState === 'review') expect(view.text()).toContain('Do not pay again')
        if (action === 'support') {
          expect(view.host.querySelector<HTMLAnchorElement>('a.pulse-journey-primary')?.href).toBe('https://streampulse.stream/support')
        } else if (label !== null) {
          await view.click(label)
          if (action === 'resume' || action === 'check') expect(view.calls('SUPPORTER_BILLING', action)).toBe(1)
          if (action === 'read') expect(view.calls('SUPPORTER_ENTITLEMENT')).toBeGreaterThan(1)
        }
        expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
        expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(0)
        expect(view.calls('SUPPORTER_ACCOUNT', 'start')).toBe(0)
        expect(view.create).not.toHaveBeenCalled()
      } finally { view.cleanup() }
    }
  })
  it.each(['confirming', 'review'] as const)('keeps payment %s recovery above installation membership review', async billingState => {
    const view = await mount({ account: () => linked, entitlement: () => ready('review', { installationAccountsEnabled: true }), billing: () => ({ state: billingState }) })
    try {
      expect(view.host.querySelectorAll('.pulse-journey-primary')).toHaveLength(1)
      expect(view.host.querySelector('.pulse-journey-primary')?.textContent).toBe(billingState === 'review' ? 'Contact support' : 'Check payment status')
      expect(view.text()).toContain('Do not pay again')
      expect(view.buttons()).not.toContain('Manage on Stripe ↗')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })
  it.each([
    ['active', true, 'confirming', BILLING, 'portal', 0, 'off'],
    ['grace', true, 'still_confirming', 'Fix payment ↗', 'portal', 1, 'off'],
    ['expired', true, 'idle', BILLING, 'portal', 0, 'off'],
    // An installation account is never on sale, even with Twitch sign-in in the build: receipts only.
    ['expired', true, 'idle', BILLING, 'portal', 0, 'public'],
    ['review', true, 'fallback', 'Manage on Stripe ↗', 'portal', 1, 'off'],
  ] as const)('keeps the ordinary %s installation action with Checkout %s and billing %s', async (status, checkoutEnabled, billingState, label, action, filled, stage) => {
    const view = await mount({ account: () => linked, entitlement: () => ready(status, { installationAccountsEnabled: true, checkoutEnabled }), billing: () => ({ state: billingState }) }, undefined, stage)
    try {
      expect(view.state()).toBe(status)
      expect(view.primaries()).toEqual(filled ? [label] : [])
      await view.click(label)
      expect(view.calls('SUPPORTER_BILLING', action)).toBe(1)
      if (billingState === 'fallback') expect(view.create).toHaveBeenCalledWith({ url: 'https://streampulse.stream/account/billing' })
      else expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })
  // On sale needs a Twitch account: an installation account never is, with or without Twitch sign-in in the build.
  it.each(['none', 'expired'] as const)('never offers Checkout to a %s installation account, even when the server allows it', async status => {
    const billings: SupporterBillingState[] = [{ state: 'idle' }, { state: 'expired' }, { state: 'checkout_not_opened' }, { state: 'try_later', retryAt: Date.now() - 1_000 }]
    for (const stage of ['off', 'public'] as const) for (const billing of billings) {
      const view = await mount({ account: () => linked, entitlement: () => ready(status, { accountKind: 'installation', installationAccountsEnabled: true, checkoutEnabled: true }), billing: () => billing }, undefined, stage)
      try {
        for (const buy of ['Become a Supporter', 'Rejoin', 'Start checkout again', 'Continue to checkout']) expect(view.buttons()).not.toContain(buy)
        expect(view.host.querySelector('[data-offer-price]')).toBeNull()
        if (billing.state === 'expired' || billing.state === 'idle' && status === 'none') expect(view.offer()).toBe('not-on-sale')
        const retry = [...view.host.querySelectorAll<HTMLButtonElement>('.pulse-journey-primary')].find(button => button.textContent === 'Try again')
        // Disabled buttons stay focusable and say so; a press does nothing.
        if (billing.state === 'try_later') expect(retry?.getAttribute('aria-disabled')).toBe('true')
        if (retry) await act(async () => retry.click())
        expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
        expect(view.calls('SUPPORTER_BILLING', 'connect')).toBe(0)
      } finally { view.cleanup() }
    }
  })
  it('offers no Rejoin on an ended installation membership while sales are closed, and keeps receipts one link away', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('expired', { installationAccountsEnabled: true, checkoutEnabled: false }), billing: () => ({ state: 'idle' }) })
    try {
      expect(view.state()).toBe('expired')
      expect(view.primaries()).toEqual([])
      expect(view.buttons()).not.toContain('Rejoin')
      expect(view.buttons()).not.toContain('Become a Supporter')
      expect(view.host.querySelector('[data-offer-price]')).toBeNull()
      expect(view.text()).toContain('Your look is kept for when you come back.')
      await view.click(BILLING)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(1)
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })
  it('requires explicit confirmation to revoke another connected extension and never offers peer revoke for this browser', async () => {
    const peer = '55555555-5555-4555-8555-555555555555'
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { accountKind: 'installation', installationAccountsEnabled: true }), devices: action => action === 'revoke' ? { state: 'revoked' } : { state: 'ready', currentDeviceId: ACCOUNT_ID, devices: [{ id: ACCOUNT_ID, label: 'Chrome extension', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 900_000).toISOString() }, { id: peer, label: 'Chrome extension', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 900_000).toISOString() }] } })
    try {
      const details = view.host.querySelector<HTMLDetailsElement>('.pulse-journey-devices:not([data-tester-bridge])')!
      await act(async () => { details.open = true; details.dispatchEvent(new Event('toggle')) })
      expect(view.buttons().filter(name => name === 'Revoke connection')).toHaveLength(1)
      await view.click('Revoke connection')
      expect(view.calls('SUPPORTER_DEVICES', 'revoke')).toBe(0)
      await view.click('Confirm revoke')
      expect(view.sendMessage).toHaveBeenCalledWith({ type: 'SUPPORTER_DEVICES', action: 'revoke', deviceId: peer })
      expect(view.text()).toContain('connection was revoked')
    } finally { view.cleanup() }
  })
  it('explains an unexpected sign-out without offering a payment or an email restore', async () => {
    const view = await mount({ account: () => ({ state: 'relink_required' }), entitlement: () => ({ state: 'not_linked' }), billing: () => ({ state: 'idle' }) })
    try {
      expect(view.text()).toContain('This extension was disconnected from your StreamPulse account.')
      expect(view.offer()).toBe('not-on-sale')
      expect(view.primaries()).toEqual([])
      // The card stays only to say why: no pitch, no try-on button.
      expect(view.text()).not.toContain(NOT_ON_SALE)
      expect(view.buttons()).not.toContain('Try the looks')
      expect(view.buttons()).not.toContain('Become a Supporter')
      expect(view.buttons()).not.toContain('Restore with Stripe email')
      expect(view.buttons()).not.toContain('Use a StreamPulse website account')
      expect(view.buttons()).not.toContain('Start a new membership')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.calls('SUPPORTER_RESTORE')).toBe(0)
    } finally { view.cleanup() }
  })
  it.each<[string, string, number]>([
    ['active', BILLING, 0],
    ['grace', 'Fix payment ↗', 1],
    ['expired', BILLING, 0],
    ['review', 'Manage on Stripe ↗', 1],
  ])('never sends a known installation to an unrelated website cookie account when billing capability is off: %s', async (status, label, filled) => {
    const view = await mount({ account: () => linked, entitlement: () => ready(status, { accountKind: 'installation', installationAccountsEnabled: false }), billing: () => ({ state: 'idle' }) })
    try {
      expect(view.host.querySelector('a[data-supporter-action="billing"]')).toBeNull()
      // A member keeps the member card, and nothing says sign-ups are unavailable.
      expect(view.text()).not.toContain('sign-ups are temporarily unavailable')
      expect(view.primaries()).toEqual(filled ? [label] : [])
      await view.click(label)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(1)
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })
  it('checks a lost payment explicitly through the worker, never through an email restore', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { accountKind: 'installation', installationAccountsEnabled: true, restoreEligible: true }), billing: () => ({ state: 'still_confirming' }), restore: () => ({ state: 'pending', expiresAt: new Date(Date.now() + 900_000).toISOString(), comparisonCode: 'A3B4C5' }) })
    try {
      await view.click('Check payment status')
      expect(view.calls('SUPPORTER_BILLING', 'check')).toBe(1)
      await view.change({ pulseAccountRevision: { newValue: 'restore' } })
      expect(view.text()).not.toContain('A3B4C5')
      expect(view.calls('SUPPORTER_RESTORE')).toBe(0)
    } finally { view.cleanup() }
  })
  it('does not disguise an unrelated outage as an existing payment status', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none'), billing: () => ({ state: 'unavailable' }) })
    try { expect(view.buttons()).not.toContain('Check payment status'); expect(view.buttons()).toContain('Try again') } finally { view.cleanup() }
  })
  it('offers safe support for a payment under review instead of another payment', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { installationAccountsEnabled: true }), billing: () => ({ state: 'review' }) })
    try {
      const help = view.host.querySelector<HTMLAnchorElement>('a.pulse-journey-primary')!
      expect(help.textContent).toBe('Contact support')
      expect(help.href).toBe('https://streampulse.stream/support')
      expect(view.buttons()).not.toContain('Become a Supporter')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })
  it('opens payment through the worker for a signed-in account and waits without a second purchase action', async () => {
    let membership: SupporterEntitlement = ready('none', { accountKind: 'twitch' })
    let billing: SupporterBillingState = { state: 'idle' }
    const view = await mount({ account: () => linked, entitlement: () => membership, billing: action => {
      if (action === 'checkout') billing = { state: 'waiting', attemptId: 'safe-local-attempt' }
      return billing
    } }, undefined, 'public')
    try {
      expect(view.offer()).toBe('on-sale-signed-in')
      await view.click('Become a Supporter')
      expect(view.state()).toBe('stripe-open')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(1)
      expect(view.calls('SUPPORTER_ACCOUNT', 'start')).toBe(0)
      expect(view.create).not.toHaveBeenCalled()
      expect(view.buttons()).toContain('Return to Stripe checkout')
      expect(view.buttons()).not.toContain('Become a Supporter')
      billing = { state: 'confirming' }
      await view.change({ pulseSupporterRevision: { newValue: 'pending' } })
      expect(view.state()).toBe('payment-pending')
      expect(view.text()).toContain('Do not pay again')
      expect(view.buttons()).not.toContain('Return to Stripe checkout')
      membership = ready('active', { accountKind: 'twitch' }); billing = { state: 'idle' }
      await view.change({ pulseSupporterRevision: { newValue: 'active' } })
      expect(view.state()).toBe('active')
      expect(view.text()).toContain("You're a Supporter")
    } finally { view.cleanup() }
  })
  it('does not render an offer when a worker wait survives a settings reload', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { installationAccountsEnabled: true }), billing: () => ({ state: 'still_confirming' }) })
    try {
      expect(view.state()).toBe('still-confirming')
      expect(view.buttons()).not.toContain('Become a Supporter')
      expect(view.buttons()).toContain('Check payment status')
    } finally { view.cleanup() }
  })
  it('uses bearer Portal management through the worker for installation-capable accounts', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { installationAccountsEnabled: true }), billing: () => ({ state: 'idle' }) })
    try {
      expect(view.primaries()).toEqual([])
      await view.click(BILLING)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(1)
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })
  it.each(['idle', 'closed'] as const)('re-reads closed sign-ups on return, with one primary action: %s', async billing => {
    let membership = ready('none', { accountKind: 'twitch', checkoutEnabled: false })
    let currentBilling: SupporterBillingState = { state: billing }
    const studio = <div className="pulse-supporter-studio"><input aria-label="Afterglow" type="radio" name="look" defaultChecked /></div>
    const view = await mount({ account: () => linked, entitlement: () => membership, billing: () => currentBilling }, undefined, 'public', { children: studio })
    try {
      expect(view.state()).toBe('checkout-closed')
      expect(view.offer()).toBe('not-on-sale')
      expect(view.primaries()).toEqual([])
      expect(view.text()).not.toContain('US$3.99')
      // No card and no button: the Looks library below says Supporter isn't on sale.
      expect(view.noCard()).toBe(true)
      expect(view.buttons()).not.toContain('Try the looks')
      await wakeLater()
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBeGreaterThan(1)
      expect(view.calls('SUPPORTER_ACCOUNT', 'start')).toBe(0)
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.create).not.toHaveBeenCalled()
      expect(view.write).not.toHaveBeenCalled()
      expect(view.noCard()).toBe(true)
      membership = ready('none', { accountKind: 'twitch', checkoutEnabled: true })
      currentBilling = { state: 'idle' }
      await wakeLater()
      expect(view.state()).toBe('offer')
      expect(view.offer()).toBe('on-sale-signed-in')
      expect(view.primaries()).toEqual(['Become a Supporter'])
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })
  // The Restore-with-email door was removed: Twitch sign-in is the only way back.
  it('offers no email restore in any state; Twitch sign-in is the way back', async () => {
    for (const stage of ['off', 'public'] as const) {
      for (const account of [{ state: 'signed_out' }, { state: 'relink_required' }, linked] as SupporterAccountState[]) {
        const view = await mount({ account: () => account, entitlement: () => account.state === 'linked' ? ready('none', { accountKind: 'installation', installationAccountsEnabled: true, restoreEligible: true }) : { state: 'not_linked' }, billing: () => ({ state: 'idle' }), restore: () => ({ state: 'idle' }) }, undefined, stage)
        try {
          expect(view.host.querySelector('input[type="email"]')).toBeNull()
          expect(view.buttons()).not.toContain('Restore with Stripe email')
          expect(view.text()).not.toMatch(/restore link|email you used at checkout|Stripe email/i)
          expect(view.calls('SUPPORTER_RESTORE')).toBe(0)
          expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
        } finally { view.cleanup() }
      }
    }
  })
})

describe('Twitch sign-in off (stage A): signed out', () => {
  it('draws no card, no price and no button, and starts nothing', async () => {
    const view = await mount({ account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }) })
    try {
      expect(view.state()).toBe('signed-out')
      // A build without Twitch sign-in is never on sale: no price, no button.
      expect(view.offer()).toBe('not-on-sale')
      expect(view.noCard()).toBe(true)
      expect(view.primaries()).toEqual([])
      expect(view.host.querySelector('[data-offer-price]')).toBeNull()
      expect(view.host.querySelector('[data-offer-terms]')).toBeNull()
      expect(view.buttons()).not.toContain('Try the looks')
      expect(view.text()).not.toMatch(/no account|saves a key|stripe email/i)
      // No card (B, 30 Nov): it names nobody, and the Account card does not either.
      expect(card(view.host).gone()).toBe(true)
      expect(card(view.host).who()).toBeNull()
      expect(view.host.querySelector('[data-row="account"]')).toBeNull()
      expect(view.host.querySelector('[data-row="sign-in"]')).toBeNull()
      expect(view.text()).not.toContain('Not connected')
      // With nothing to put in it, the Account box is not drawn (round 2); the page's footer links Privacy.
      expect([...view.host.querySelectorAll('h3')].map(heading => heading.textContent)).not.toContain('Account')
      expect(view.host.querySelector('.pulse-account-card, .pulse-supporter-policies')).toBeNull()
      // Account outcomes come from actions in the box, which stays to announce them.
      expect(view.host.querySelector('[data-account-notice]')).toBeNull()
      // "Isn't on sale yet" is the Looks library's to say, not the journey's.
      expect(view.text()).not.toContain(NOT_ON_SALE)
      // The invited-tester link lives under Developer; buyers never see it.
      expect(view.host.querySelector('details[data-tester-bridge]')).toBeNull()
      expect(view.buttons()).not.toContain('Connect tester account')
      for (const gone of ['Become a Supporter', 'Connect this extension', 'Restore my Supporter', 'Restore with Stripe email', 'Use a StreamPulse website account', 'Continue with Twitch']) expect(view.buttons()).not.toContain(gone)
      expect(view.host.querySelector('.pulse-journey')?.textContent).not.toMatch(/website account/i)
      // Nothing asks the worker to buy, restore, or sign in with Twitch.
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.calls('SUPPORTER_BILLING', 'connect')).toBe(0)
      expect(view.calls('SUPPORTER_RESTORE')).toBe(0)
      expect(view.calls('TWITCH_SIGN_IN')).toBe(0)
      expect(view.calls('SUPPORTER_ACCOUNT', 'start')).toBe(0)
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })

  it('never starts the tester device link, and shows one started under Developer without its secrets', async () => {
    const view = await mount({ account: () => pendingLink({ pollingSecret: 'c'.repeat(64), unknownField: 'leak' }), entitlement: () => ({ state: 'not_linked' }) })
    try {
      expect(view.host.querySelector('details[data-tester-bridge]')).toBeNull()
      expect(view.buttons()).not.toContain('Connect tester account')
      expect(view.calls('SUPPORTER_ACCOUNT', 'start')).toBe(0)
      // Only the human code shows, and no billing continuation.
      expect(view.create).not.toHaveBeenCalled()
      expect(view.state()).toBe('link-pending')
      expect(view.text()).toContain('Finish on streampulse.stream')
      expect(view.text()).toContain('ABCDE-12345')
      expect(view.host.innerHTML).not.toContain('c'.repeat(64))
      expect(view.host.innerHTML).not.toContain('leak')
      expect(view.host.querySelector<HTMLAnchorElement>('a.pulse-journey-primary')?.href).toBe('https://streampulse.stream/account/link-device#code=ABCDE12345')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.write).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })

  it('in the framed window, sends Cancel to the StreamPulse page, which started the link (supporter-door 2A)', async () => {
    const openPage = vi.fn()
    const view = await mount({ account: () => pendingLink(), entitlement: () => ({ state: 'not_linked' }) }, undefined, 'off', { framed: { openPage } })
    try {
      expect(view.state()).toBe('link-pending')
      expect(view.buttons()).not.toContain('Cancel')
      await view.click('Cancel on the StreamPulse page')
      expect(openPage).toHaveBeenCalledTimes(1)
      expect(view.calls('SUPPORTER_ACCOUNT', 'cancel')).toBe(0)
      expect(view.text()).toContain('ABCDE-12345')
    } finally { view.cleanup() }
  })

  it('polls the worker for approval at its interval, also while hidden, and stops on unmount', async () => {
    vi.useFakeTimers()
    const view = await mount({ account: action => action === 'cancel' ? { state: 'signed_out' } : pendingLink(), entitlement: () => ({ state: 'not_linked' }) })
    let unmounted = false
    try {
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      await act(async () => { await vi.advanceTimersByTimeAsync(4_999) })
      expect(view.calls('SUPPORTER_ACCOUNT', 'poll')).toBe(0)
      await act(async () => { await vi.advanceTimersByTimeAsync(1) })
      // The website tab has focus while the user approves; the worker owns the schedule.
      expect(view.calls('SUPPORTER_ACCOUNT', 'poll')).toBe(1)
      hidden.mockReturnValue(false)
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      expect(view.calls('SUPPORTER_ACCOUNT', 'poll')).toBe(2)
      hidden.mockRestore()
      await view.click('Cancel')
      expect(view.sendMessage).toHaveBeenLastCalledWith({ type: 'SUPPORTER_ACCOUNT', action: 'cancel' })
      expect(view.text()).not.toContain('ABCDE-12345')
      view.cleanup(); unmounted = true
      const count = view.sendMessage.mock.calls.length
      await vi.advanceTimersByTimeAsync(60_000)
      expect(view.sendMessage).toHaveBeenCalledTimes(count)
    } finally { if (!unmounted) view.cleanup() }
  })

  it('sends a Twitch account to website checkout when the server names no account kind, and turns Supporter on without a manual refresh', async () => {
    vi.useFakeTimers()
    let account: SupporterAccountState = { state: 'signed_out' }
    let membership: SupporterEntitlement = { state: 'not_linked' }
    const view = await mount({ account: () => account, entitlement: () => membership, twitch: () => ({ status: { enabled: true, available: true, silentEligible: false, profile: null }, account }) }, undefined, 'tester')
    try {
      expect(view.state()).toBe('signed-out')
      // Continue with Twitch finished in the worker, which signals the account revision.
      account = { ...linked, twitch: true } as SupporterAccountState
      membership = ready('none')
      await view.change({ pulseAccountRevision: { newValue: 'linked' } })
      expect(view.state()).toBe('offer')
      await act(async () => view.link()!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
      expect(view.state()).toBe('purchase-continuing')
      expect(view.text()).toContain('Complete your purchase on streampulse.stream')
      expect(view.link()?.href).toBe('https://streampulse.stream/account/billing')
      expect(accountRow(view.host)).toContain('Signed in with Twitch')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      // payment pending, then confirmed: the card follows on its own backoff.
      membership = ready('pending')
      await act(async () => { await vi.advanceTimersByTimeAsync(MEMBERSHIP_WATCH_DELAYS_MS[0]) })
      expect(view.state()).toBe('payment-pending')
      expect(view.text()).toContain("Don't pay again")
      membership = ready('active', { accessUntil: '2026-11-01T12:00:00Z', features: ['supporter.banner.v1', 'supporter.finish.v1'] })
      await act(async () => { await vi.advanceTimersByTimeAsync(MEMBERSHIP_WATCH_DELAYS_MS[1] + 10) })
      expect(view.state()).toBe('active')
      expect(view.text()).toContain("You're a Supporter")
      const settled = view.calls('SUPPORTER_ENTITLEMENT')
      await act(async () => { await vi.advanceTimersByTimeAsync(MEMBERSHIP_WATCH_MS) })
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(settled)
    } finally { view.cleanup() }
  })

  it('bounds its membership watch and leaves recovery to focus', async () => {
    vi.useFakeTimers()
    const view = await mount({ account: () => linked, entitlement: () => ready('pending') })
    try {
      expect(view.state()).toBe('payment-pending')
      await act(async () => { await vi.advanceTimersByTimeAsync(MEMBERSHIP_WATCH_MS + 60_000) })
      const bounded = view.calls('SUPPORTER_ENTITLEMENT')
      expect(bounded).toBeLessThanOrEqual(2 + Math.ceil(MEMBERSHIP_WATCH_MS / 30_000) + MEMBERSHIP_WATCH_DELAYS_MS.length)
      await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60_000) })
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(bounded)
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(bounded + 1)
    } finally { view.cleanup() }
  })
})

describe('membership states', () => {
  const BILLING_HREF = 'https://streampulse.stream/account/billing'
  // On sale needs the server's open checkout, Twitch sign-in in the build and a
  // Twitch account. The connected tester here is not one, so nothing is on sale.
  it.each<[string, SupporterEntitlement, TwitchSignInStage, string, string | null, number]>([
    ['checkout-closed', ready('none'), 'tester', '', null, 0],
    ['checkout-closed', ready('none'), 'off', '', null, 0],
    ['checkout-closed', ready('none', { checkoutEnabled: false }), 'tester', '', null, 0],
    ['active', ready('active', { accessUntil: '2026-11-01T12:00:00Z' }), 'off', BILLING, BILLING_HREF, 0],
    ['grace', ready('grace', { accessUntil: '2026-10-19T12:00:00Z' }), 'off', 'Fix payment ↗', BILLING_HREF, 1],
    ['expired', ready('expired'), 'tester', BILLING, BILLING_HREF, 0],
    ['expired', ready('expired'), 'off', BILLING, BILLING_HREF, 0],
    ['expired', ready('expired', { checkoutEnabled: false }), 'tester', BILLING, BILLING_HREF, 0],
    ['payment-pending', ready('pending'), 'off', 'View payment status', BILLING_HREF, 1],
    ['review', ready('review'), 'off', 'Review membership ↗', BILLING_HREF, 1],
  ])('renders %s (%#) with one truthful action', async (state, entitlement, stage, label, href, filled) => {
    const view = await mount({ account: () => linked, entitlement: () => entitlement }, undefined, stage)
    try {
      expect(view.state()).toBe(state)
      expect(view.link()?.href ?? null).toBe(href)
      if (label) expect(view.link()?.textContent).toBe(label)
      // At most one filled button; a member and a closed sale have none.
      expect(view.primaries()).toHaveLength(filled)
      if (state === 'checkout-closed') {
        expect(view.offer()).toBe('not-on-sale')
        expect(view.noCard()).toBe(true)
        expect(view.text()).not.toContain('US$3.99')
        expect(view.hrefs()).not.toContain(BILLING_HREF)
      }
      if (state === 'grace') {
        const date = new Date('2026-10-19T12:00:00Z').toLocaleDateString([], { month: 'short', day: 'numeric' })
        expect(view.text()).toContain(`stays on until ${date}`)
        expect(view.text()).not.toMatch(/7-day|seven days/)
        // A failed payment needs an action, so grace is its own offer state with one filled button.
        expect(view.offer()).toBe('grace')
      }
      if (state === 'active') {
        expect(view.offer()).toBe('member')
        expect(view.text()).not.toContain('US$3.99')
        expect(card(view.host).sub()).toBe('Supporter for 2 months')
      }
      // A connected tester always names the account and can sign out.
      expect(view.text()).toContain(accountReference(ACCOUNT_ID))
      expect(accountRow(view.host)).toContain('Connected to this extension')
      expect(view.buttons()).toContain('Sign out')
      expect(view.text()).not.toContain('badge is active')
    } finally { view.cleanup() }
  })

  it.each<[SupporterEntitlement | Error, string]>([
    [{ state: 'unavailable', reason: 'not_deployed' }, "isn't available yet"],
    [{ state: 'unavailable', reason: 'temporarily_unavailable' }, "briefly unavailable"],
    [{ state: 'unavailable', reason: 'environment_mismatch' }, "isn't available in this version"],
    [{ state: 'error' }, "We couldn't check your Supporter status"],
    [new Error('worker gone'), "We couldn't check your Supporter status"],
  ])('treats an unknown membership as unknown for a signed-in Twitch account, never as an offer: %s', async (entitlement, copy) => {
    const account = ({ ...linked, twitch: true }) as SupporterAccountState
    const view = await mount({ account: () => account, entitlement: () => entitlement, twitch: () => ({ status: { enabled: true, available: true, silentEligible: false, profile: null }, account }) }, undefined, 'public')
    try {
      expect(view.state()).toBe('membership-unknown')
      expect(view.text()).toContain(copy)
      expect(view.text()).toContain("Your free tools still work.")
      expect(view.link()).toBeNull()
      expect(view.text()).not.toContain('Become a Supporter')
      expect(view.text()).not.toContain("US$3.99 a month")
      expect(view.buttons()).toContain('Check again')
      expect(view.host.querySelectorAll('.pulse-journey-primary')).toHaveLength(1)
      expect(view.host.querySelector('.pulse-journey-primary')?.textContent).toBe('Check again')
    } finally { view.cleanup() }
  })

  // Where nothing can be bought (here a build without Twitch sign-in), an
  // unknown membership is the not-on-sale card: nothing to retry, nothing to buy.
  it.each<SupporterEntitlement | Error>([
    { state: 'unavailable', reason: 'not_deployed' },
    { state: 'unavailable', reason: 'temporarily_unavailable' },
    { state: 'unavailable', reason: 'environment_mismatch' },
    { state: 'error' },
    new Error('worker gone'),
  ])('draws no card for an unknown membership where nothing can be bought: %s', async entitlement => {
    const view = await mount({ account: () => linked, entitlement: () => entitlement })
    try {
      expect(view.state()).toBe('membership-unknown')
      expect(view.offer()).toBe('not-on-sale')
      expect(view.noCard()).toBe(true)
      expect(view.primaries()).toEqual([])
      expect(view.buttons()).not.toContain('Try the looks')
      expect(view.buttons()).not.toContain('Check again')
      expect(view.link()).toBeNull()
      expect(view.text()).not.toContain('US$3.99 a month')
    } finally { view.cleanup() }
  })

  it('re-reads from Check again', async () => {
    let entitlement: SupporterEntitlement = { state: 'error' }
    const account = ({ ...linked, twitch: true }) as SupporterAccountState
    const view = await mount({ account: () => account, entitlement: () => entitlement, twitch: () => ({ status: { enabled: true, available: true, silentEligible: false, profile: null }, account }) }, undefined, 'public')
    try {
      entitlement = ready('active', { accountKind: 'twitch' })
      await view.click('Check again')
      expect(view.state()).toBe('active')
    } finally { view.cleanup() }
  })
})

describe('connection states', () => {
  it('shows a pending revocation with only a retry', async () => {
    const view = await mount({ account: () => ({ state: 'error', revocationPending: true }), entitlement: () => ({ state: 'not_linked' }) })
    try {
      expect(view.buttons()).toEqual(['Retry sign out'])
      await view.click('Retry sign out')
      expect(view.sendMessage).toHaveBeenLastCalledWith({ type: 'SUPPORTER_ACCOUNT', action: 'disconnect' })
    } finally { view.cleanup() }
  })

  it('reports an unconfirmed disconnect instead of claiming it worked', async () => {
    const view = await mount({ account: action => action === 'disconnect' ? { state: 'error' } : linked, entitlement: () => ready('none') })
    try {
      await view.click('Sign out')
      // Sign out always asks first, and says what it removes.
      expect(view.calls('SUPPORTER_ACCOUNT', 'disconnect')).toBe(0)
      expect(view.text()).toContain('This removes the watched history and notes saved here while signed in. Saves made without an account stay.')
      await view.click('Confirm sign out')
      expect(view.text()).toContain('the server could not confirm it')
    } finally { view.cleanup() }
  })

  it('keeps a connection waiting on renewal distinct from a missing or unreachable service', async () => {
    const waiting = await mount({ account: () => ({ state: 'unavailable', reason: 'temporarily_unavailable', linked: true }), entitlement: () => ({ state: 'unavailable', reason: 'temporarily_unavailable' }) })
    try {
      expect(waiting.text()).toContain('still signed in')
      expect(waiting.buttons()).toEqual(['Check again', 'Sign out'])
      expect(waiting.host.querySelectorAll('.pulse-journey-primary')).toHaveLength(1)
    } finally { waiting.cleanup(); vi.unstubAllGlobals() }

    const missing = await mount({ account: () => ({ state: 'unavailable', reason: 'not_deployed' }), entitlement: () => ({ state: 'unavailable', reason: 'not_deployed' }) })
    try {
      // Linking that is not deployed is never offered: no card at all.
      expect(missing.state()).toBe('not-deployed')
      expect(missing.offer()).toBe('not-on-sale')
      expect(missing.noCard()).toBe(true)
      expect(missing.buttons()).toEqual([])
      expect(missing.link()).toBeNull()
    } finally { missing.cleanup(); vi.unstubAllGlobals() }

    const down = await mount({ account: () => ({ state: 'unavailable', reason: 'temporarily_unavailable' }), entitlement: () => ({ state: 'not_linked' }) })
    try {
      // Signed out, there is nothing to retry here: no card, and the Account
      // card says the connection is unavailable.
      expect(down.state()).toBe('account-unavailable')
      expect(down.offer()).toBe('not-on-sale')
      expect(down.noCard()).toBe(true)
      expect(down.buttons()).toEqual([])
      expect(down.primaries()).toEqual([])
      expect(accountRow(down.host)).toContain('Connection status unavailable')
      expect(down.text()).not.toContain('Become a Supporter')
    } finally { down.cleanup() }
  })

  it('explains a connection that vanished without the user asking, but not a deliberate disconnect', async () => {
    let account: SupporterAccountState = linked
    const view = await mount({ account: () => account, entitlement: () => ready('active') })
    try {
      // Revoked on the website: the worker's next read is simply signed out.
      account = { state: 'signed_out' }
      await view.change({ pulseAccountRevision: { newValue: 'revoked' } })
      expect(view.text()).toContain('was disconnected from your StreamPulse account')
      expect(view.buttons()).not.toContain('Restore my Supporter')
      expect(view.host.querySelector('details[data-tester-bridge]')).toBeNull()
      await view.change({ pulseAccountRevision: { newValue: 'again' } })
      expect(view.text()).toContain('was disconnected from your StreamPulse account')
    } finally { view.cleanup() }

    let mine: SupporterAccountState = linked
    const own = await mount({ account: action => action === 'disconnect' ? (mine = { state: 'signed_out' }) : mine, entitlement: () => ready('none') })
    try {
      await own.click('Sign out')
      await own.click('Confirm sign out')
      await own.change({ pulseAccountRevision: { newValue: 'disconnected' } })
      expect(own.text()).not.toContain('was disconnected from your StreamPulse account')
    } finally { own.cleanup() }
  })

  it.each([
    ['denied', 'declined'],
    ['expired', 'expired before it was approved'],
    ['relink_required', 'was disconnected from your StreamPulse account'],
  ] as const)('explains a %s request and names where a tester starts again', async (state, copy) => {
    const view = await mount({ account: () => ({ state }), entitlement: () => ({ state: 'not_linked' }) })
    try {
      expect(view.text()).toContain(copy)
      // The button lives under Developer; the notice says so instead of offering it here.
      expect(view.text().includes('Start again under Developer.')).toBe(state !== 'relink_required')
      expect(view.buttons()).not.toContain('Connect tester account')
      expect(view.buttons()).not.toContain('Become a Supporter')
    } finally { view.cleanup() }
  })
})

/**
 * The Account card closes the page, far below the card footer, so the outcome
 * of an action taken there is reported there: in a live region that exists
 * before the action, never only in the footer's status a screen away.
 */
describe('notices beside the action that caused them', () => {
  const sections = (host: HTMLElement) => {
    const account = host.querySelector<HTMLElement>('.pulse-account-card')!
    return {
      account,
      accountStatus: () => account.querySelector<HTMLElement>('[role="status"][data-account-notice]'),
      footer: () => host.querySelector<HTMLElement>('.pulse-journey-status')!.textContent ?? '',
    }
  }
  const DISCONNECT_UNCONFIRMED = 'the server could not confirm it'
  const MANAGE_FAILED = 'Could not open subscription management'

  it.each([
    ['returns an error', () => ({ state: 'error' }) as SupporterAccountState, DISCONNECT_UNCONFIRMED],
    ['throws', () => new Error('worker gone'), 'Sign out could not be confirmed'],
  ] as const)('reports a disconnect that %s in the Account card, not the card footer', async (_name, failure, copy) => {
    const view = await mount({ account: action => action === 'disconnect' ? failure() : linked, entitlement: () => ready('active', { accountKind: 'installation', installationAccountsEnabled: true }), billing: () => ({ state: 'idle' }) })
    try {
      const page = sections(view.host)
      // The live region is there, empty, before anything happens.
      expect(page.accountStatus()?.textContent).toBe('')
      await view.click('Sign out')
      await view.click('Confirm sign out')
      expect(view.calls('SUPPORTER_ACCOUNT', 'disconnect')).toBe(1)
      expect(page.accountStatus()?.textContent).toContain(copy)
      expect(page.footer()).not.toContain(copy)
    } finally { view.cleanup() }
  })

  it('reports a failed billing link in the card footer, with no second Stripe door in the Account card', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { installationAccountsEnabled: true }), billing: action => action === 'portal' ? { state: 'error' } : { state: 'idle' } })
    try {
      const page = sections(view.host)
      expect([...page.account.querySelectorAll('button, a')].map(control => control.textContent)).not.toContain('Manage subscription ↗')
      await view.click(BILLING)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(1)
      expect(page.footer()).toContain(MANAGE_FAILED)
      expect(page.accountStatus()?.textContent).toBe('')
      expect(view.state()).toBe('active')
      expect(view.calls('SUPPORTER_ACCOUNT', 'disconnect')).toBe(0)
    } finally { view.cleanup() }
  })

  it('keeps the billing link enabled and focused while it opens, ignores a second press, and reports the failure beside it', async () => {
    let answer: (billing: SupporterBillingState) => void = () => undefined
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { installationAccountsEnabled: true }), billing: action => action === 'portal' ? new Promise<SupporterBillingState>(resolve => { answer = resolve }) : { state: 'idle' } })
    try {
      const page = sections(view.host)
      const manage = [...view.host.querySelectorAll<HTMLButtonElement>('.pulse-journey button')].find(button => button.textContent === BILLING)!
      manage.focus()
      await act(async () => manage.click())
      // While the request is open: still enabled (a disabled button drops focus), marked busy, and a second press does nothing.
      expect(manage.disabled).toBe(false)
      expect(manage.getAttribute('aria-busy')).toBe('true')
      expect(document.activeElement).toBe(manage)
      await act(async () => manage.click())
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(1)
      await act(async () => answer({ state: 'error' }))
      expect(manage.hasAttribute('aria-busy')).toBe(false)
      expect(document.activeElement).toBe(manage)
      // The failure is stated in the card that holds the button.
      expect(page.footer()).toContain(MANAGE_FAILED)
      expect(manage.closest('section')).toBe(view.host.querySelector('.pulse-journey-status')?.closest('section'))
      expect(page.accountStatus()?.textContent).toBe('')
    } finally { view.cleanup() }
  })

  it('reports a peer revoke in the Account card that lists the connections', async () => {
    const peer = '55555555-5555-4555-8555-555555555555'
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { accountKind: 'installation', installationAccountsEnabled: true }), devices: action => action === 'revoke' ? { state: 'error' } : { state: 'ready', currentDeviceId: ACCOUNT_ID, devices: [{ id: ACCOUNT_ID, label: 'Chrome extension', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 900_000).toISOString() }, { id: peer, label: 'Chrome extension', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 900_000).toISOString() }] } })
    try {
      const page = sections(view.host)
      const details = view.host.querySelector<HTMLDetailsElement>('.pulse-journey-devices:not([data-tester-bridge])')!
      await act(async () => { details.open = true; details.dispatchEvent(new Event('toggle')) })
      await view.click('Revoke connection')
      await view.click('Confirm revoke')
      expect(page.accountStatus()?.textContent).toContain('Could not revoke that connection')
      expect(page.footer()).not.toContain('Could not revoke')
    } finally { view.cleanup() }
  })

  it('keeps a retry from the footer’s pending revocation in the footer', async () => {
    const view = await mount({ account: () => ({ state: 'error', revocationPending: true }), entitlement: () => ({ state: 'not_linked' }) })
    try {
      const page = sections(view.host)
      await view.click('Retry sign out')
      expect(page.footer()).toContain(DISCONNECT_UNCONFIRMED)
      expect(page.accountStatus()?.textContent).toBe('')
    } finally { view.cleanup() }
  })
})

describe('the card makes no pitch', () => {
  // B (30 Nov): no pill, no "Make Pulse yours", no pitch. Nothing on sale, no card at all.
  it('draws no card for someone with no membership while nothing is on sale', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none'), billing: () => ({ state: 'idle' }) })
    try {
      expect(card(view.host).gone()).toBe(true)
      expect(view.text()).not.toMatch(/Make Pulse yours|emote rain|Supporters keep them|Try the looks/)
    } finally { view.cleanup() }
  })

  it('keeps an ended membership\'s card to its own words, with no pitch', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('expired'), billing: () => ({ state: 'idle' }) })
    try {
      const yours = card(view.host)
      expect(yours.root.dataset.supporterCard).toBe('offer')
      expect(yours.root.querySelector('h4, .pulse-supporter-card-perks')).toBeNull()
      expect(view.text()).toContain('Supporter ended')
      expect(view.text()).not.toMatch(/Make Pulse yours|emote rain|Supporters keep them/)
      // The header is the real look at panel width, marked as a sample.
      expect(yours.sample()).toBe(true)
      expect(yours.title().textContent).toBe('StreamPulse')
      expect(yours.root.querySelector('.pulse-supporter-card-title span')?.textContent).toBe('Live for 2 h 14 min')
      expect(yours.who()).toBeNull()
    } finally { view.cleanup() }
  })

  it('shows no pitch to a member', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { features: PERKS, cosmetics: HALO }) })
    try {
      const yours = card(view.host)
      expect(yours.root.dataset.supporterCard).toBe('member')
      expect(yours.root.querySelector('h4, .pulse-supporter-card-perks')).toBeNull()
      // A member's header is their own look: no Sample tag (round 2).
      expect(yours.sample()).toBe(false)
      expect(view.text()).not.toContain('US$3.99')
    } finally { view.cleanup() }
  })

  it('draws no line of light and no Replay in the card header', async () => {
    // Aron, 9 Dec: the light on the card "looks tacky", so the header shows the title alone.
    const view = await mount({ account: () => linked, entitlement: () => ready('expired') })
    try {
      const root = card(view.host).root
      expect(root.querySelector('.pulse-supporter-card-banner .pulse-supporter-card-title')).not.toBeNull()
      expect(root.querySelector('.pulse-banner-art, [data-afterglow-replay]')).toBeNull()
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })
})

describe('the price comes before the button that buys it, the terms after', () => {
  // Reading and Tab order follow the DOM: the price is heard before the button,
  // and its terms, once and small, right after it.
  const SIGNED_OUT_TERMS = 'Continue with Twitch, then pay on Stripe. Renews monthly until you cancel; you keep it to the end of the paid month. Tax shown before you pay.'
  const signedInTerms = (who: string) => `${who} Pay on Stripe. Renews monthly until you cancel; you keep it to the end of the paid month. Tax shown before you pay.`
  const twitch = (profile: { displayName: string } | null, account: SupporterAccountState) => () => ({ status: { enabled: true, available: true, silentEligible: false, profile }, account })
  it.each<[string, SupporterAccountState, SupporterEntitlement, TwitchSignInStage, { displayName: string } | null, string | null, string, string]>([
    // A signed-out browser is only on sale where the server says so for it; mocked here.
    ['signed-out', { state: 'signed_out' }, ready('none'), 'public', null, 'on-sale-signed-out', 'Continue with Twitch', SIGNED_OUT_TERMS],
    ['offer', { ...linked, twitch: true } as SupporterAccountState, ready('none', { accountKind: 'twitch' }), 'public', { displayName: 'PulseViewer' }, 'on-sale-signed-in', 'Become a Supporter', signedInTerms('Signed in as PulseViewer.')],
    // A Twitch account whose server names no account kind checks out on the website.
    ['offer', { ...linked, twitch: true } as SupporterAccountState, ready('none'), 'tester', null, 'on-sale-signed-in', 'Continue to checkout', signedInTerms('Signed in with Twitch.')],
    // An ended membership rejoins under one name, through the worker or the website.
    ['expired', { ...linked, twitch: true } as SupporterAccountState, ready('expired', { accountKind: 'twitch' }), 'public', null, null, 'Rejoin', signedInTerms('Signed in with Twitch.')],
    ['expired', { ...linked, twitch: true } as SupporterAccountState, ready('expired'), 'tester', null, null, 'Rejoin', signedInTerms('Signed in with Twitch.')],
  ])('in the %s state (%#)', async (state, account, entitlement, stage, profile, offer, label, fine) => {
    const view = await mount({ account: () => account, entitlement: () => entitlement, twitch: twitch(profile, account) }, undefined, stage)
    try {
      expect(view.state()).toBe(state)
      if (offer) expect(view.offer()).toBe(offer)
      const price = view.host.querySelector<HTMLElement>('[data-offer-price]')!
      expect(price.textContent).toBe('US$3.99 a month')
      expect(view.primaries()).toEqual([label])
      const primary = view.host.querySelector<HTMLElement>('.pulse-journey-primary')!
      const terms = view.host.querySelector<HTMLElement>('[data-offer-terms]')!
      expect(terms.textContent).toBe(fine)
      expect(price.compareDocumentPosition(primary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(primary.compareDocumentPosition(terms) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      // The price and its terms appear once.
      expect(view.text().split('US$3.99')).toHaveLength(2)
      expect(view.text().match(/enews monthly/g)).toHaveLength(1)
      expect(view.text()).not.toMatch(/no account|saves a key|stripe email/i)
    } finally { view.cleanup() }
  })
})

describe('Your look follows the card', () => {
  // Your look offers its choice for when Supporter starts on exactly this answer.
  it.each<[string, SupporterAccountState, SupporterEntitlement, TwitchSignInStage, boolean]>([
    ['a Twitch account with checkout open', { ...linked, twitch: true } as SupporterAccountState, ready('none', { accountKind: 'twitch' }), 'public', true],
    ['an email account with checkout open', linked, ready('none', { accountKind: 'email' }), 'tester', false],
    ['a Twitch account in a build without Twitch sign-in', { ...linked, twitch: true } as SupporterAccountState, ready('none', { accountKind: 'twitch' }), 'off', false],
    ['a Twitch account with checkout closed', { ...linked, twitch: true } as SupporterAccountState, ready('none', { accountKind: 'twitch', checkoutEnabled: false }), 'public', false],
  ])('reports on sale for %s only when the card is', async (_name, account, entitlement, stage, onSale) => {
    const onSaleChange = vi.fn()
    const view = await mount({ account: () => account, entitlement: () => entitlement, twitch: () => ({ status: { enabled: stage !== 'off', available: true, silentEligible: false, profile: null }, account }) }, undefined, stage, { onSaleChange })
    try {
      expect(view.offer()).toBe(onSale ? 'on-sale-signed-in' : 'not-on-sale')
      expect(onSaleChange).toHaveBeenLastCalledWith(onSale)
    } finally { view.cleanup() }
  })
})

describe('Your card is a headed section', () => {
  // Pressing H from the page's h2 must stop at the card, before its header,
  // status and action, not skip to "Your look" below it.
  it.each<[string, () => SupporterAccountState, () => SupporterEntitlement, string[], string, string | null]>([
    ['expired', () => linked, () => ready('expired'), ['H3 Your Supporter card'], 'Supporter ended', null],
    ['grace', () => linked, () => ready('grace', { accessUntil: '2026-10-19T12:00:00Z' }), ['H3 Your Supporter card'], "Your last payment didn't go through.", 'Fix payment ↗'],
  ])('in the %s state', async (_state, account, entitlement, expected, line, action) => {
    const view = await mount({ account, entitlement })
    try {
      const section = view.host.querySelector<HTMLElement>('section.pulse-supporter-card')!
      const headings = [...section.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')]
      expect(headings.map(heading => `${heading.tagName} ${heading.textContent}`)).toEqual(expected)
      const [heading] = headings
      expect(section.getAttribute('aria-labelledby')).toBe(heading.id)
      expect(heading.id).not.toBe('')
      expect(document.getElementById(heading.id)).toBe(heading)
      const status = section.querySelector('.pulse-journey-status')!
      expect(status.textContent).toContain(line)
      const primary = section.querySelector<HTMLElement>('.pulse-journey-primary')
      expect(primary?.textContent ?? null).toBe(action)
      // Everything the card has follows its heading.
      for (const after of [section.querySelector('.pulse-supporter-card-banner'), section.querySelector('.pulse-supporter-card-who'), status, primary].filter((node): node is Element => node !== null)) {
        expect(heading.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      }
    } finally { view.cleanup() }
  })
})

const PERKS = ['supporter.banner.v1', 'supporter.finish.v1']
const HALO = { enabled: true, finish: 'halo' } as const
function card(host: HTMLElement) {
  const found = host.querySelector<HTMLElement>('.pulse-supporter-card')
  const root = found!
  return {
    root,
    /** A member's row: avatar, name, crest and tenure. */
    who: () => found?.querySelector<HTMLElement>('.pulse-supporter-card-who') ?? null,
    name: () => root.querySelector<HTMLElement>('.pulse-supporter-card-who strong')!,
    sub: () => root.querySelector('.pulse-supporter-card-who > div > span')?.textContent ?? '',
    avatar: () => root.querySelector('.pulse-supporter-card-avatar')?.getAttribute('data-identity'),
    sample: () => root.querySelector('.pulse-supporter-card-sample') !== null,
    /** B (30 Nov): with nothing on sale a non-member gets no card at all. */
    gone: () => found === null && host.querySelector('[data-supporter-card="none"]') !== null,
    /** The header's title, which wears a member's paint. */
    title: () => root.querySelector<HTMLElement>('.pulse-supporter-card-title strong')!,
  }
}
const accountRow = (host: HTMLElement) => host.querySelector('[data-row="account"] dd, [data-row="signed-in"] dd')?.textContent ?? ''
/** Signed in with Twitch: the name the row shows. */
const signedInAs = (host: HTMLElement) => host.querySelector('[data-row="signed-in"] strong')?.textContent ?? null

describe('Your card while the account is unknown', () => {
  it('claims neither an account nor sign-out before the account reply, then names the account', async () => {
    let answer!: (value: SupporterAccountState) => void
    const reply = new Promise<SupporterAccountState>(resolve => { answer = resolve })
    const view = await mount({ account: () => reply, entitlement: () => ready('active', { features: PERKS, cosmetics: HALO }) })
    try {
      const yours = card(view.host)
      expect(view.state()).toBe('loading')
      // The membership can arrive first: a member is "You", never an account not yet read.
      expect(yours.name().textContent).toBe('You')
      expect(yours.avatar()).toBe('unknown')
      expect(yours.name().querySelector('.pulse-paint')).toBeNull()
      expect(accountRow(view.host)).toContain('Checking the connection…')
      expect(view.text()).not.toContain('Not signed in')
      expect(view.text()).not.toContain('Free tools work without')
      expect(view.buttons()).not.toContain('Sign out')
      await act(async () => answer(linked))
      expect(yours.name().textContent).toBe('You')
      expect(yours.avatar()).toBe('pulse')
      // The paint is on the header title, never on the name.
      expect(yours.title().getAttribute('data-finish')).toBe('halo')
      expect(yours.name().querySelector('.pulse-paint')).toBeNull()
      expect(accountRow(view.host)).toContain(`Connected to this extension · ${accountReference(ACCOUNT_ID)}`)
    } finally { view.cleanup() }
  })

  it('names nobody when the account read fails but membership is active', async () => {
    const view = await mount({ account: () => new Error('worker asleep'), entitlement: () => ready('active', { features: PERKS, cosmetics: HALO }) })
    try {
      const yours = card(view.host)
      expect(view.state()).toBe('account-unavailable')
      expect(yours.name().textContent).toBe('You')
      expect(yours.avatar()).toBe('unknown')
      expect(yours.name().querySelector('.pulse-paint')).toBeNull()
      expect(accountRow(view.host)).toContain('Connection status unavailable')
      expect(view.text()).not.toContain('Not signed in')
    } finally { view.cleanup() }
  })

  it('keeps a member on the retry when the account service fails, never "not on sale"', async () => {
    const view = await mount({ account: () => ({ state: 'error' }), entitlement: () => ready('active', { features: PERKS, cosmetics: HALO }) })
    try {
      expect(view.state()).toBe('account-unavailable')
      expect(view.offer()).not.toBe('not-on-sale')
      expect(view.text()).toContain('Account service unavailable')
      expect(view.primaries()).toEqual(['Check again'])
      expect(view.text()).not.toContain("isn't on sale")
      expect(accountRow(view.host)).toContain('Connection status unavailable')
    } finally { view.cleanup() }
  })

  it.each<[string, SupporterAccountState]>([
    ['an account error', { state: 'error' }],
    ['a pending revocation', { state: 'error', revocationPending: true }],
    ['an unreachable account service', { state: 'unavailable', reason: 'temporarily_unavailable' }],
  ])('stays neutral for %s: no member row and no pitch', async (_label, account) => {
    const view = await mount({ account: () => account, entitlement: () => ({ state: 'not_linked' }) })
    try {
      const yours = card(view.host)
      expect(yours.who()).toBeNull()
      // Nothing on sale and nothing to retry: no card; a pending revocation keeps its retry.
      const revoking = account.state === 'error' && account.revocationPending === true
      expect(yours.gone()).toBe(!revoking)
      if (revoking) expect(yours.sample()).toBe(true)
      expect(view.host.querySelector('[data-offer-price]')).toBeNull()
      expect(accountRow(view.host)).toContain('Connection status unavailable')
      expect(view.text()).not.toContain('Not signed in')
    } finally { view.cleanup() }
  })

  it.each<SupporterAccountState>([
    { state: 'signed_out' },
    { state: 'denied' },
    { state: 'expired' },
    { state: 'relink_required' },
    { state: 'unavailable', reason: 'not_deployed' },
  ])('makes no pitch, and shows no account row, when the account state is known: %o', async account => {
    const view = await mount({ account: () => account, entitlement: () => ({ state: 'not_linked' }) })
    try {
      const yours = card(view.host)
      expect(yours.who()).toBeNull()
      // No card, unless it says why this browser was signed out.
      expect(yours.gone()).toBe(account.state === 'signed_out' || account.state === 'unavailable')
      expect(view.text()).not.toMatch(/isn't on sale|Make Pulse yours/)
      expect(view.buttons()).not.toContain('Try the looks')
      expect(view.host.querySelector('[data-row="account"]')).toBeNull()
    } finally { view.cleanup() }
  })
})

describe('Your card states only the membership it knows', () => {
  it.each(['still_confirming', 'reconnect_required'] as const)(
    'keeps payment recovery ahead of the local trial (%s)', async state => {
      const account = { ...linked, twitch: true } as SupporterAccountState
      const view = await mount({
        account: () => account, entitlement: () => ({ state: 'unavailable', reason: 'not_deployed' }),
        billing: () => ({ state }),
      }, undefined, 'public', {
        children: (render, offerTrial) => <>{render({ trial: true })}{offerTrial ? <button>Try local looks</button> : null}</>,
      })
      try {
        expect(view.buttons()).not.toContain('Try local looks')
        expect(view.text()).toContain('Do not pay again')
        expect(view.buttons()).toContain('Check payment status')
        if (state === 'reconnect_required') expect(view.text()).toContain('Contact support')
      } finally { view.cleanup() }
    },
  )

  it.each(['not_deployed', 'temporarily_unavailable'] as const)(
    'keeps Twitch sign-in independent of billing availability (%s)', async reason => {
      const account = { ...linked, twitch: true } as SupporterAccountState
      const view = await mount({ account: () => account, entitlement: () => ({ state: 'unavailable', reason }) }, undefined, 'public', {
        children: (render, offerTrial) => <>{render({ trial: true })}{offerTrial ? <button>Try local looks</button> : null}</>,
      })
      try {
        expect(view.state()).toBe('membership-unknown')
        expect(view.text().includes('Supporter status unavailable')).toBe(reason === 'temporarily_unavailable')
        expect(view.text()).not.toContain('Become a Supporter')
        expect(view.text()).toContain('Signed in with Twitch')
        expect(view.buttons().includes('Try local looks')).toBe(reason === 'not_deployed')
      } finally { view.cleanup() }
    },
  )

  it('says it is checking, not "not a Supporter yet", while a linked account waits for the membership read', async () => {
    let answer!: (value: SupporterEntitlement) => void
    const reply = new Promise<SupporterEntitlement>(resolve => { answer = resolve })
    const view = await mount({ account: () => linked, entitlement: () => reply })
    try {
      const yours = card(view.host)
      expect(view.state()).toBe('membership-loading')
      expect(yours.who()).toBeNull()
      expect(yours.gone()).toBe(false)
      expect(view.text()).not.toContain('not a Supporter yet')
      await act(async () => answer(ready('active', { supportPeriods: 7, features: PERKS, cosmetics: HALO })))
      expect(yours.root.dataset.supporterCard).toBe('member')
      expect(yours.sub()).toBe('Supporter for 7 months')
      expect(yours.sample()).toBe(false)
    } finally { view.cleanup() }
  })

  it('treats a linked account still reported as not linked as checking', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ({ state: 'not_linked' }) })
    try {
      expect(view.state()).toBe('membership-loading')
      expect(card(view.host).who()).toBeNull()
      expect(card(view.host).gone()).toBe(false)
    } finally { view.cleanup() }
  })

  it.each<[string, SupporterEntitlement | Error]>([
    ['an error', { state: 'error' }],
    ['a temporarily unavailable service', { state: 'unavailable', reason: 'temporarily_unavailable' }],
    ['Supporter not deployed', { state: 'unavailable', reason: 'not_deployed' }],
    ['a thrown read', new Error('worker gone')],
  ])('claims no membership after %s, matching the footer', async (_label, entitlement) => {
    const view = await mount({ account: () => linked, entitlement: () => entitlement })
    try {
      const yours = card(view.host)
      expect(view.state()).toBe('membership-unknown')
      expect(yours.who()).toBeNull()
      // Nothing can be bought in this build, so there is no card to claim anything.
      expect(yours.gone()).toBe(true)
      expect(view.text()).not.toContain('not a Supporter yet')
    } finally { view.cleanup() }
  })

  it('claims nothing about membership before the account answers', async () => {
    const view = await mount({ account: () => new Promise<SupporterAccountState>(() => {}), entitlement: () => new Promise<SupporterEntitlement>(() => {}) })
    try {
      const yours = card(view.host)
      expect(yours.who()).toBeNull()
      expect(yours.gone()).toBe(false)
      expect(view.text()).not.toMatch(/not a Supporter yet|Not signed in|Free tools work without/)
    } finally { view.cleanup() }
  })

  it('shows neither the pitch nor a member row for a membership under review', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('review', { supportPeriods: 13, features: PERKS, cosmetics: HALO }) })
    try {
      const yours = card(view.host)
      expect(view.state()).toBe('review')
      expect(yours.who()).toBeNull()
      expect(yours.gone()).toBe(false)
      expect(view.text()).toContain('Membership needs review')
    } finally { view.cleanup() }
  })

  it.each<[string, SupporterEntitlement, boolean]>([
    ['pending', ready('pending', { supportPeriods: 0 }), false],
    ['none', ready('none'), true],
    ['expired', ready('expired'), false],
  ])('states a known %s membership as the server reports it', async (_status, entitlement, gone) => {
    const view = await mount({ account: () => linked, entitlement: () => entitlement })
    try {
      const yours = card(view.host)
      expect(yours.who()).toBeNull()
      expect(yours.gone()).toBe(gone)
      if (!gone) expect(yours.sample()).toBe(true)
    } finally { view.cleanup() }
  })

  it.each<[number, string]>([[0, 'New Supporter'], [1, 'Supporter for 1 month'], [9, 'Supporter for 9 months']])('names a member\'s tenure in months: %i', async (months, line) => {
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { supportPeriods: months, features: PERKS, cosmetics: HALO }) })
    try {
      const yours = card(view.host)
      expect(yours.sub()).toBe(line)
      // One monochrome crest, the same at every tenure.
      expect(yours.who()?.querySelectorAll('.pulse-supporter-card-crest')).toHaveLength(1)
      expect(yours.name().textContent).toBe('You')
    } finally { view.cleanup() }
  })
})

describe('change signals and stale reads', () => {
  it('re-reads quietly on a projection signal and ignores unrelated storage changes', async () => {
    let entitlement: SupporterEntitlement = ready('none')
    const view = await mount({ account: () => linked, entitlement: () => entitlement })
    try {
      await view.change({ themePreference: { newValue: 'emerald' } })
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(1)
      entitlement = ready('active')
      await view.change({ pulseSupporterRevision: { newValue: 'changed' } })
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(2)
      expect(view.state()).toBe('active')
    } finally { view.cleanup() }
    expect(view.listeners.size).toBe(0)
  })

  it.each<[string, () => SupporterEntitlement | Error]>([
    ['a thrown read', () => new Error('offline')],
    ['an error', () => ({ state: 'error' })],
    ['a temporarily unavailable service', () => ({ state: 'unavailable', reason: 'temporarily_unavailable' })],
  ])('keeps the last confirmed status and look after %s on a quiet read, but never hands it to paid controls', async (_label, failure) => {
    let entitlement: SupporterEntitlement | Error = ready('active', { features: PERKS, cosmetics: HALO })
    const onEntitlement = vi.fn()
    const view = await mount({ account: () => linked, entitlement: () => entitlement }, onEntitlement)
    try {
      expect(onEntitlement).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'active' }))
      entitlement = failure()
      await view.change({ pulseSupporterRevision: { newValue: 'changed' } })
      expect(view.state()).toBe('membership-unknown')
      expect(view.host.querySelector('[data-journey-stale="true"]')).not.toBeNull()
      expect(onEntitlement).toHaveBeenLastCalledWith(null)
      // The card still wears the confirmed look: the painted title and the crest
      // stay, and a member's own header carries no Sample tag.
      const yours = card(view.host)
      expect(yours.root.dataset.supporterCard).toBe('member')
      expect(yours.sample()).toBe(false)
      expect(yours.title().getAttribute('data-finish')).toBe('halo')
      expect(yours.who()?.querySelector('.pulse-supporter-card-crest')).not.toBeNull()
      expect(yours.sub()).toBe('Supporter for 2 months')
    } finally { view.cleanup() }
  })

  it('tags no Supporter’s header as a sample, even when the server withholds the look', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { features: [] }) })
    try {
      const yours = card(view.host)
      expect(yours.sub()).toBe('Supporter for 2 months')
      expect(yours.sample()).toBe(false)
      expect(yours.title().classList.contains('pulse-paint')).toBe(false)
    } finally { view.cleanup() }
  })

  it.each(['pulseAccountRevision', 'backendUrl', 'localBackendOptIn'])('clears access at once when %s changes and drops the old response', async key => {
    const onEntitlement = vi.fn()
    let finishOld!: (value: SupporterEntitlement) => void
    let finishFresh!: (value: SupporterEntitlement) => void
    let mode: 'first' | 'slow' | 'fresh' = 'first'
    const view = await mount({
      account: () => linked,
      entitlement: () => mode === 'first' ? ready('active') : new Promise(resolve => { if (mode === 'slow') finishOld = resolve; else finishFresh = resolve }),
    }, onEntitlement)
    try {
      mode = 'slow'
      await view.change({ pulseSupporterRevision: { newValue: 'one' } })
      mode = 'fresh'
      await view.change({ [key]: { newValue: 'changed' } })
      // While the new server's answer is pending, the look studio is paused rather than shown the old access.
      expect(view.text()).not.toContain('Supporter active')
      expect(onEntitlement).toHaveBeenLastCalledWith(null)
      await act(async () => finishOld(ready('active')))
      expect(view.text()).not.toContain('Supporter active')
      expect(onEntitlement).toHaveBeenLastCalledWith(null)
      await act(async () => finishFresh({ state: 'not_linked' }))
      expect(onEntitlement).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'not_linked' }))
      expect(view.text()).not.toContain('Supporter active')
    } finally { view.cleanup() }
  })

  it('never writes storage or fetches directly; every message is a worker request', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('active') })
    try {
      expect(view.write).not.toHaveBeenCalled()
      for (const [message] of view.sendMessage.mock.calls) expect(JSON.stringify(message)).not.toMatch(/checkout|portal|subscribe|equip|token|secret/i)
    } finally { view.cleanup() }
  })
})

describe('journey continuity across a settings reload', () => {
  it('keeps a tester connection in progress across a reload, and forgets the journey once Supporter is active', async () => {
    // Started under Developer; the worker holds it.
    let account: SupporterAccountState = pendingLink()
    let membership: SupporterEntitlement = { state: 'not_linked' }
    const worker: Worker = { account: () => account, entitlement: () => membership }
    const first = await mount(worker)
    expect(first.state()).toBe('link-pending')
    first.cleanup()
    const reloaded = await mount(worker)
    try {
      expect(reloaded.host.querySelector<HTMLAnchorElement>('a.pulse-journey-primary')?.href).toBe('https://streampulse.stream/account/link-device#code=ABCDE12345')
      expect(JSON.stringify({ ...sessionStorage })).not.toContain('ABCDE')
      account = linked
      membership = ready('active')
      await reloaded.change({ pulseAccountRevision: { newValue: 'linked' } })
      expect(reloaded.state()).toBe('active')
      expect(card(reloaded.host).sub()).toBe('Supporter for 2 months')
      expect(sessionStorage.getItem('pulse.supporterJourneyIntent.v1')).toBeNull()
    } finally { reloaded.cleanup() }
  })
})

/**
 * Account journey spec (closeout 2026-10-08b) §2 E2 and §3: with Twitch
 * sign-in compiled on, the journey is Continue with Twitch → Become a
 * Supporter (worker Checkout for a signed-in account) → Manage subscription
 * (a recent Twitch check when the server asks) → Sign out.
 */
describe('Continue with Twitch (tester and public stages)', () => {
  const PROFILE = { displayName: 'PulseViewer' }
  const twitchStatus = (overrides: Partial<TwitchSignInResponse['status']> = {}) => ({ enabled: true, available: true, silentEligible: false, profile: null, ...overrides })
  const twitchAccount = (status: string, extra: Partial<Extract<SupporterEntitlement, { state: 'ready' }>> = {}) => ready(status, { accountKind: 'twitch', ...extra })

  it.each([true, false])('puts sign-in, failures and the linked identity in the Account card (framed %s)', async compact => {
    let attempts = 0
    const view = await mount({
      account: () => attempts >= 2 ? linked : { state: 'signed_out' },
      entitlement: () => attempts >= 2 ? twitchAccount('none') : { state: 'not_linked' },
      twitch: message => {
        if (message.action === 'sign_in') attempts++
        return attempts >= 2
          ? { status: twitchStatus({ profile: PROFILE }), account: linked, outcome: 'signed_in' }
          : { status: twitchStatus(), account: { state: 'signed_out' }, outcome: 'cancelled' }
      },
    }, undefined, 'public', compact ? { framed: { openPage: vi.fn() } } : {})
    try {
      const first = () => view.host.querySelector('.pulse-account-card')!
      expect(view.host.querySelector('.pulse-supporter-column [data-row]')).toBeNull()
      expect(first().querySelector('[data-twitch-signin]')).toBeTruthy()
      await view.click('Continue with Twitch')
      expect(first().textContent).toContain('Sign-in was cancelled')
      await view.click('Continue with Twitch')
      expect(signedInAs(view.host)).toBe('PulseViewer')
      expect(first().querySelector('[data-row="signed-in"]')?.textContent).toContain('Signed in with Twitch.')
      expect(view.host.querySelectorAll('[data-twitch-signin]')).toHaveLength(0)
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })

  it('offers a single Twitch sign-in in compact settings, with a retry after cancellation', async () => {
    const view = await mount({
      account: () => ({ state: 'signed_out' }),
      entitlement: () => ({ state: 'not_linked' }),
      twitch: message => ({ status: twitchStatus(), account: { state: 'signed_out' }, ...(message.action === 'sign_in' ? { outcome: 'cancelled' as const } : {}) }),
    }, undefined, 'public', { framed: { openPage: vi.fn() } })
    try {
      expect(view.host.querySelectorAll('[data-twitch-signin]')).toHaveLength(1)
      await view.click('Continue with Twitch')
      expect(view.sendMessage).toHaveBeenCalledWith({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive' })
      expect(view.text()).toContain('Sign-in was cancelled')
      expect(view.buttons()).toContain('Continue with Twitch')
      expect(view.buttons()).not.toContain('Become a Supporter')
      expect(view.host.querySelector('[data-row="account"]')).toBeNull()
    } finally { view.cleanup() }
  })

  it.each(['tester', 'public'] as const)('signs out to Continue with Twitch, with no device link (%s)', async stage => {
    const view = await mount({ account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }), twitch: () => ({ status: twitchStatus(), account: { state: 'signed_out' } }) }, undefined, stage)
    try {
      expect(view.state()).toBe('signed-out')
      // Not on sale: no card, and sign-in is the Account card's row.
      expect(view.offer()).toBe('not-on-sale')
      expect(view.noCard()).toBe(true)
      expect(view.primaries()).toEqual([])
      const button = view.host.querySelector<HTMLButtonElement>('[data-row="sign-in"] button[data-twitch-signin]')!
      expect(button.textContent).toBe('Continue with Twitch')
      expect(button.getAttribute('aria-disabled')).toBeNull()
      expect(view.host.querySelectorAll('button[data-twitch-signin]')).toHaveLength(1)
      expect(view.text()).not.toContain('Sign in with Twitch')
      expect(view.text().includes('Twitch sign-in is open to invited testers right now.')).toBe(stage === 'tester')
      // The invited-tester link lives under Developer, not on the page buyers see.
      expect(view.host.querySelector('details[data-tester-bridge]')).toBeNull()
      expect(view.buttons()).not.toContain('Connect tester account')
      for (const gone of ['Become a Supporter', 'Restore my Supporter', 'Restore with Stripe email', 'Use a StreamPulse website account']) expect(view.buttons()).not.toContain(gone)
      // Reinstall and new browsers come back through the same Twitch account.
      expect(view.host.querySelector('[data-row="new-browser"]')?.textContent).toContain('Continue with Twitch with the same Twitch account.')
      expect(view.host.querySelector('[data-row="lost-twitch"]')?.textContent).toContain("Billing changes don't move Supporter to another Twitch account.")
      // A signed-out page never asks the worker for Checkout, a restore, or a silent sign-in it was not offered.
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.calls('SUPPORTER_RESTORE')).toBe(0)
      expect(view.sendMessage.mock.calls.some(([message]) => message.type === 'TWITCH_SIGN_IN' && message.mode === 'silent')).toBe(false)
    } finally { view.cleanup() }
  })

  it('signs in through the worker and names the Twitch account for display only', async () => {
    let account: SupporterAccountState = { state: 'signed_out' }
    let membership: SupporterEntitlement = { state: 'not_linked' }
    const view = await mount({
      account: () => account,
      entitlement: () => membership,
      twitch: message => {
        if (message.action === 'sign_in') { account = linked; membership = twitchAccount('none', { checkoutEnabled: false }); return { status: twitchStatus({ profile: PROFILE }), account, outcome: 'signed_in' } }
        return { status: twitchStatus({ profile: account.state === 'linked' ? PROFILE : null }), account }
      },
    }, undefined, 'public')
    try {
      await view.click('Continue with Twitch')
      expect(view.sendMessage).toHaveBeenCalledWith({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive' })
      // The Account card names the account; the card's member row is for members.
      expect(signedInAs(view.host)).toBe('PulseViewer')
      expect(card(view.host).who()).toBeNull()
      // Closed sign-ups: truthful, and no purchase.
      expect(view.state()).toBe('checkout-closed')
      expect(view.noCard()).toBe(true)
      expect(view.buttons()).not.toContain('Become a Supporter')
      expect(view.buttons()).toContain('Sign out')
      expect(view.buttons()).toContain('Not you?')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.write).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })

  it('shows the signed-in Twitch name and Not you when the account has no membership', async () => {
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('none', { checkoutEnabled: false }), twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      expect(signedInAs(view.host)).toBe('PulseViewer')
      // Who, the switch and Sign out share the one row, in the Account card and nowhere else.
      const row = view.host.querySelector('.pulse-account-card [data-row="signed-in"]')!
      expect(row.querySelector('small')?.textContent).toBe('Signed in with Twitch.')
      expect([...row.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Not you?', 'Sign out'])
      expect(view.host.querySelector('[data-row="account"]')).toBeNull()
      expect(view.buttons().filter(name => name === 'Sign out')).toHaveLength(1)
      expect(view.buttons()).not.toContain('Use a different Twitch account')
    } finally { view.cleanup() }
  })

  const moments = (deviceSaves: number, extra: { saves?: number; historySync?: string; ask?: boolean; otherAccountSeen?: boolean } = {}) => {
    const sent: string[] = []
    const handler = (message: { action?: string; command?: { kind: string }; answer?: string }) => {
      sent.push(message.action === 'mutate' ? `mutate:${message.command!.kind}` : `${message.action}${message.answer ? `:${message.answer}` : ''}`)
      if (message.action === 'first-sign-in') return { type: 'MY_MOMENTS_FIRST_SIGN_IN', ask: !message.answer && (extra.ask ?? true), otherAccountSeen: extra.otherAccountSeen ?? false }
      return { type: 'MY_MOMENTS', snapshot: { scope: `https://api.streampulse.stream|account:${ACCOUNT_ID}`, production: true, bookmarksState: 'ready', bookmarksAvailable: true, localNotes: {},
        moments: Array.from({ length: extra.saves ?? 0 }, (_, i) => ({ id: `bk-${i}`, savedAt: 1 })), collections: [], membership: 'free',
        deviceBookmarks: Array.from({ length: deviceSaves }, (_, i) => ({ id: `local:${i}` })), deviceHistory: 84,
        historySync: { state: extra.historySync ?? 'off' } } }
    }
    return { sent, handler }
  }

  it('asks once, above the Supporter card, to move this browser’s saves after a Twitch sign-in', async () => {
    const worker = moments(12)
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('none', { checkoutEnabled: false }), moments: worker.handler, twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      const move = view.host.querySelector('[data-first-sign-in-move]')!
      expect(move.querySelector('h3')?.textContent).toBe('Move this browser’s 12 saves to your account?')
      expect(move.textContent).toContain('Signed in with Twitch as PulseViewer')
      // First in the section, before the Supporter card.
      expect(move.compareDocumentPosition(view.host.querySelector('[data-journey-state]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(worker.sent).not.toContain('mutate:import-device-saves')
      await view.click('Not now')
      expect(worker.sent).toContain('first-sign-in:later')
      expect(worker.sent).not.toContain('mutate:import-device-saves')
      expect(view.host.querySelector('[data-first-sign-in-move]')).toBeNull()
      expect(view.text()).toContain('Saves stay on this browser. You can add them from My Moments.')
    } finally { view.cleanup() }
  })

  it('announces the save decision while the linked account can try local looks', async () => {
    const worker = moments(12)
    const account = { ...linked, twitch: true } as SupporterAccountState
    const view = await mount({
      account: () => account, entitlement: () => ({ state: 'unavailable', reason: 'not_deployed' }),
      moments: worker.handler, twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account }),
    }, undefined, 'public', {
      children: (render, offerTrial) => <>{render({ trial: true })}{offerTrial ? <button>Try local looks</button> : null}</>,
    })
    try {
      await view.click('Not now')
      expect(view.buttons()).toContain('Try local looks')
      const notice = view.host.querySelector('[role="status"] .pulse-journey-notice')
      expect(notice?.textContent).toContain('Saves stay on this browser')
      expect(document.activeElement).toBe(notice)
    } finally { view.cleanup() }
  })

  it('never asks again for the same account', async () => {
    const worker = moments(12, { ask: false })
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('none', { checkoutEnabled: false }), moments: worker.handler, twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      expect(worker.sent).toContain('first-sign-in')
      expect(view.host.querySelector('[data-first-sign-in-move]')).toBeNull()
    } finally { view.cleanup() }
  })

  it('relink_required keeps device saves', async () => {
    const worker = moments(12)
    const view = await mount({ account: () => ({ state: 'relink_required' }), entitlement: () => ({ state: 'not_linked' }), moments: worker.handler, twitch: () => ({ status: twitchStatus(), account: { state: 'relink_required' } }) }, undefined, 'public')
    try {
      expect(view.host.querySelector('[data-first-sign-in-move]')).toBeNull()
      expect(worker.sent.filter(sent => sent.startsWith('mutate'))).toEqual([])
      expect(worker.sent).not.toContain('first-sign-in')
    } finally { view.cleanup() }
  })

  it('names the account once, and leaves saves, history and notes to My Moments', async () => {
    const worker = moments(0, { saves: 12, historySync: 'on' })
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('none', { checkoutEnabled: false }), moments: worker.handler, twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      const rows = [...view.host.querySelectorAll('.pulse-account-card .pulse-supporter-account-rows > dl > [data-row]')].map(row => row.getAttribute('data-row'))
      expect(rows[0]).toBe('signed-in')
      for (const gone of ['account', 'saves', 'watched-history', 'notes']) expect(rows).not.toContain(gone)
      expect(view.text().split('PulseViewer')).toHaveLength(2)
      // No device saves: nothing to ask.
      expect(view.host.querySelector('[data-first-sign-in-move]')).toBeNull()
    } finally { view.cleanup() }
  })

  it('Not you says synced history stays in the account and notes saved here are removed', async () => {
    const worker = moments(0, { saves: 12, historySync: 'on' })
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('none', { checkoutEnabled: false }), moments: worker.handler, twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      await view.click('Not you?')
      const confirm = view.host.querySelector('[data-not-you-confirm]')!
      expect(confirm.textContent).toContain('Then this browser forgets PulseViewer’s saves and history. Saves and synced history stay in the account. Notes saved here while signed in are removed.')
    } finally { view.cleanup() }
  })

  it.each<[string, SupporterEntitlement]>([
    ['billing is off', { state: 'unavailable', reason: 'not_deployed' }],
    ['the membership read fails', { state: 'error' }],
    ['the account has no membership', twitchAccount('none', { checkoutEnabled: false })],
  ])('stays a Twitch sign-in after a browser restart drops the display name, when %s', async (_label, membership) => {
    const view = await mount({ account: () => ({ ...linked, twitch: true }), entitlement: () => membership, twitch: () => ({ status: twitchStatus(), account: { ...linked, twitch: true } }) }, undefined, 'public')
    try {
      expect(card(view.host).who()).toBeNull()
      expect(accountRow(view.host)).toContain('Signed in with Twitch')
      expect(accountRow(view.host)).not.toContain('Connected to this extension')
      expect(view.text()).not.toContain('invited tester')
      expect(view.buttons()).toContain('Sign out')
    } finally { view.cleanup() }
  })

  it('asks who is signed in before membership, and names no account kind until the worker answers', async () => {
    let answer!: (value: Omit<TwitchSignInResponse, 'type'>) => void
    const status = new Promise<Omit<TwitchSignInResponse, 'type'>>(resolve => { answer = resolve })
    const view = await mount({ account: () => linked, entitlement: () => new Promise<SupporterEntitlement>(() => {}), twitch: () => status }, undefined, 'public')
    try {
      const order = view.sendMessage.mock.calls.map(([message]) => message.type === 'SUPPORTER_BILLING' ? null : `${message.type}:${message.action ?? ''}`).filter(Boolean)
      expect(order.slice(0, 3)).toEqual(['SUPPORTER_ACCOUNT:status', 'TWITCH_SIGN_IN:status', 'SUPPORTER_ENTITLEMENT:'])
      // A slow membership read never shows a Twitch sign-in as an invited tester's connection.
      expect(card(view.host).who()).toBeNull()
      expect(accountRow(view.host)).toContain('Checking the connection…')
      expect(view.text()).not.toContain('invited tester')
      await act(async () => answer({ status: twitchStatus({ profile: PROFILE }), account: linked }))
      expect(signedInAs(view.host)).toBe('PulseViewer')
    } finally { view.cleanup() }
  })

  it('tries silent sign-in once, only when the worker says this is a true first install', async () => {
    const silent: string[] = []
    const eligible = await mount({ account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }), twitch: message => {
      if (message.action === 'sign_in') silent.push(String(message.mode))
      return { status: twitchStatus({ silentEligible: message.action === 'status' && silent.length === 0 }), account: { state: 'signed_out' }, ...(message.action === 'sign_in' ? { outcome: 'interaction_required' as const } : {}) }
    } }, undefined, 'public')
    try {
      expect(silent).toEqual(['silent'])
      // A silent attempt that cannot finish leaves the button and explains nothing.
      expect(eligible.text()).not.toContain('Select Continue with Twitch')
      expect(eligible.host.querySelector('button[data-twitch-signin]')).not.toBeNull()
    } finally { eligible.cleanup() }
    // After Sign out or a server revoke the worker reports not eligible: no silent attempt.
    const after = await mount({ account: () => ({ state: 'relink_required' }), entitlement: () => ({ state: 'not_linked' }), twitch: message => {
      if (message.action === 'sign_in') silent.push(String(message.mode))
      return { status: twitchStatus({ silentEligible: false }), account: { state: 'relink_required' } }
    } }, undefined, 'public')
    try {
      expect(silent).toEqual(['silent'])
      expect(after.text()).toContain('You were signed out on this browser. Continue with Twitch to sign in again.')
    } finally { after.cleanup() }
  })

  // The Your look controls read `onEntitlement`: null means "Checking Supporter
  // status…". A sign-in that did not finish must hand them the worker's answer.
  it.each(['tester', 'public'] as const)('re-reads membership after a silent first-install attempt that cannot finish (%s)', async stage => {
    const seen: (SupporterEntitlement | null)[] = []
    let attempted = false
    const view = await mount({ account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }), twitch: message => {
      if (message.action === 'sign_in') attempted = true
      return { status: twitchStatus({ silentEligible: !attempted }), account: { state: 'signed_out' }, ...(message.action === 'sign_in' ? { outcome: 'interaction_required' as const } : {}) }
    } }, value => seen.push(value), stage)
    try {
      expect(attempted).toBe(true)
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(2)
      expect(seen.at(-1)).toEqual({ state: 'not_linked' })
    } finally { view.cleanup() }
  })

  it.each<[TwitchSignInStage, TwitchSignInResponse['outcome'] | 'unreachable']>([
    ['tester', 'pilot_only'],
    ['tester', 'unreachable'],
    ['public', 'token_invalid'],
    ['public', 'cancelled'],
  ])('re-reads membership after a Continue with Twitch that does not sign in (%s, %s)', async (stage, outcome) => {
    const seen: (SupporterEntitlement | null)[] = []
    const view = await mount({ account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }), twitch: message => {
      if (message.action === 'sign_in' && outcome === 'unreachable') throw new Error('worker unavailable')
      return { status: twitchStatus(), account: { state: 'signed_out' }, ...(message.action === 'sign_in' ? { outcome: outcome as TwitchSignInResponse['outcome'] } : {}) }
    } }, value => seen.push(value), stage)
    try {
      expect(seen.at(-1)).toEqual({ state: 'not_linked' })
      const before = view.calls('SUPPORTER_ENTITLEMENT')
      await view.click('Continue with Twitch')
      expect(view.state()).toBe('signed-out')
      // A failed sign-in that never reached the worker changed nothing to re-read.
      expect(view.host.querySelector('[data-account-notice]')?.textContent).toBeTruthy()
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(outcome === 'unreachable' ? before : before + 1)
      expect(seen.at(-1)).toEqual({ state: 'not_linked' })
    } finally { view.cleanup() }
  })

  it.each<[string, string]>([
    ['pilot_only', 'Twitch sign-in is open to invited testers right now.'],
    ['link_required', 'This Twitch account isn’t linked to a StreamPulse account yet. Invited testers can connect with a one-time code under Developer instead.'],
    ['identity_in_use', 'We never combine accounts.'],
  ])('explains %s with tester copy and creates nothing', async (outcome, copy) => {
    const view = await mount({ account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }), twitch: message => ({ status: twitchStatus(), account: { state: 'signed_out' }, ...(message.action === 'sign_in' ? { outcome: outcome as TwitchSignInResponse['outcome'] } : {}) }) }, undefined, 'tester')
    try {
      await view.click('Continue with Twitch')
      expect(view.host.querySelector('.pulse-journey-notice')?.textContent).toContain(copy)
      expect(view.state()).toBe('signed-out')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })

  it('shows only the button after a server revoke', async () => {
    const view = await mount({ account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }), twitch: message => ({ status: twitchStatus(), account: { state: 'signed_out' }, ...(message.action === 'sign_in' ? { outcome: 'revoked' as const } : {}) }) }, undefined, 'public')
    try {
      await view.click('Continue with Twitch')
      expect(view.host.querySelector('.pulse-journey-notice')).toBeNull()
      expect(view.host.querySelector('button[data-twitch-signin]')?.textContent).toBe('Continue with Twitch')
    } finally { view.cleanup() }
  })

  it('becomes a Supporter through worker Checkout, gated on a signed-in account', async () => {
    let billing: SupporterBillingState = { state: 'idle' }
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('none'), billing: action => action === 'checkout' ? (billing = { state: 'waiting', attemptId: 'safe-local-attempt' }) : billing, twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      expect(view.state()).toBe('offer')
      expect(view.offer()).toBe('on-sale-signed-in')
      // The fine line names the account the purchase goes to.
      expect(view.host.querySelector('[data-offer-terms]')?.textContent).toBe('Signed in as PulseViewer. Pay on Stripe. Renews monthly until you cancel; you keep it to the end of the paid month. Tax shown before you pay.')
      await view.click('Become a Supporter')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(1)
      expect(view.calls('SUPPORTER_ACCOUNT', 'start')).toBe(0)
      expect(view.state()).toBe('stripe-open')
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })

  it('sends an invited tester signed in with Twitch whose account the server refuses for bearer Checkout to the website, without a second payment', async () => {
    const account = { ...linked, twitch: true } as SupporterAccountState
    const view = await mount({ account: () => account, entitlement: () => ready('none', { accountKind: 'email' }), billing: action => action === 'checkout' ? { state: 'fallback' } : { state: 'idle' }, twitch: () => ({ status: twitchStatus(), account }) }, undefined, 'tester')
    try {
      await view.click('Become a Supporter')
      expect(view.create).toHaveBeenCalledExactlyOnceWith({ url: 'https://streampulse.stream/account/billing' })
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(1)
    } finally { view.cleanup() }
  })

  // Only a Twitch account is ever on sale: an email account without Twitch reads not on sale.
  it('never offers a purchase to an email account that is not signed in with Twitch', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { accountKind: 'email' }), twitch: () => ({ status: twitchStatus(), account: linked }) }, undefined, 'tester')
    try {
      expect(view.offer()).toBe('not-on-sale')
      expect(view.noCard()).toBe(true)
      expect(view.primaries()).toEqual([])
      expect(view.buttons()).not.toContain('Become a Supporter')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })

  it('asks "Confirm it’s you" when the portal needs a recent Twitch check, and opens nothing until the click succeeds', async () => {
    let gate = true
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('active', { features: PERKS }), billing: action => {
      if (action === 'portal') return { state: 'step_up_required' }
      if (action === 'portal_confirm') { const answer: SupporterBillingState = gate ? { state: 'step_up_required' } : { state: 'idle' }; gate = false; return answer }
      return { state: 'idle' }
    }, twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      expect(view.primaries()).toEqual([])
      await view.click(BILLING)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(1)
      expect(view.state()).toBe('confirm-identity')
      expect(view.text()).toContain(ACCOUNT_COPY.confirmHeading)
      expect(view.text()).toContain('For your security, managing your subscription needs a Twitch check from the last 10 minutes.')
      // A cancelled window keeps the question; a confirmed one closes it.
      await view.click('Continue with Twitch')
      expect(view.calls('SUPPORTER_BILLING', 'portal_confirm')).toBe(1)
      expect(view.state()).toBe('confirm-identity')
      await view.click('Continue with Twitch')
      expect(view.calls('SUPPORTER_BILLING', 'portal_confirm')).toBe(2)
      expect(view.state()).toBe('active')
      // The worker opens Stripe; the page never opens a provider URL itself.
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })

  it('says calmly when Checkout is paused by a 429, names the wait, and never retries on its own', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(Date.parse('2026-10-09T18:00:00Z'))
    const retryAt = Date.now() + 9 * 60_000
    let billing: SupporterBillingState = { state: 'idle' }
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('none'), billing: action => action === 'checkout' ? (billing = { state: 'try_later', retryAt }) : billing, twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      await view.click('Become a Supporter')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(1)
      expect(view.state()).toBe('try-later')
      expect(view.text()).toContain('Checkout is paused for a moment')
      expect(view.text()).toContain('This attempt started nothing and charged nothing.')
      expect(view.text()).toContain(`Try again after ${retryWaitCopy(retryAt).at} (about 9 minutes).`)
      const again = view.host.querySelector<HTMLButtonElement>('.pulse-journey-primary')!
      expect(again.textContent).toBe(`Try again after ${retryWaitCopy(retryAt).at}`)
      expect(again.getAttribute('aria-disabled')).toBe('true')
      // The page waits silently: no billing request while the window runs.
      const before = view.sendMessage.mock.calls.filter(([message]) => message.type === 'SUPPORTER_BILLING').length
      await act(async () => { await vi.advanceTimersByTimeAsync(9 * 60_000 + 1_000) })
      expect(view.sendMessage.mock.calls.filter(([message]) => message.type === 'SUPPORTER_BILLING')).toHaveLength(before)
      // Then one click may try again.
      const ready = view.host.querySelector<HTMLButtonElement>('.pulse-journey-primary')!
      expect(ready.textContent).toBe('Try again')
      expect(ready.disabled).toBe(false)
    } finally { view.cleanup(); vi.useRealTimers() }
  })

  it('names the wait when the billing link is paused by a 429', async () => {
    const retryAt = Date.now() + 2 * 60 * 60_000
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('active', { features: PERKS }), billing: action => action === 'portal' ? { state: 'try_later', retryAt } : { state: 'idle' }, twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      await view.click(BILLING)
      expect(view.calls('SUPPORTER_BILLING', 'portal')).toBe(1)
      expect(view.text()).toContain(`Subscription management was opened too many times in a short while, so it is paused for this account. Your membership is unchanged. Try again after ${retryWaitCopy(retryAt).at} (about 2 hours).`)
      expect(view.text()).not.toContain('Could not open subscription management')
      expect(view.create).not.toHaveBeenCalled()
      expect(view.state()).toBe('active')
    } finally { view.cleanup() }
  })

  it('names a different Twitch account in the check and never opens the portal', async () => {
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('active'), billing: action => action === 'portal' ? { state: 'wrong_account' } : { state: 'idle' }, twitch: () => ({ status: twitchStatus(), account: linked }) }, undefined, 'public')
    try {
      await view.click(BILLING)
      expect(view.text()).toContain('This subscription belongs to a different Twitch account. Sign out, then Continue with Twitch with the account you subscribed with.')
      expect(view.create).not.toHaveBeenCalled()
      expect(view.state()).toBe('active')
    } finally { view.cleanup() }
  })

  it('chooses another Twitch account through a forced Twitch window', async () => {
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('none', { checkoutEnabled: false }), twitch: message => ({ status: twitchStatus({ profile: PROFILE }), account: linked, ...(message.action === 'sign_in' ? { outcome: 'signed_in' as const } : {}) }) }, undefined, 'public')
    try {
      await view.click('Not you?')
      // One confirm first: the next person on this browser must not see this account's saves.
      const confirm = view.host.querySelector('[data-not-you-confirm]')!
      expect(confirm.getAttribute('role')).toBe('group')
      expect(confirm.textContent).toContain('Sign out PulseViewer on this browser?')
      expect(confirm.textContent).toContain('Changes not yet sent are sent first.')
      // History sync is not known to be on: history and notes saved here go.
      expect(confirm.textContent).toContain('Then this browser forgets PulseViewer’s saves. They stay in the account. Watched history and notes saved here while signed in are removed.')
      expect(confirm.textContent).not.toContain('saves and history. They stay in the account.')
      expect(document.activeElement?.textContent).toBe('Sign out PulseViewer on this browser?')
      expect(view.sendMessage.mock.calls.some(([message]) => message.forceVerify)).toBe(false)
      await view.click('Keep PulseViewer')
      expect(view.host.querySelector('[data-not-you-confirm]')).toBeNull()
      expect(document.activeElement?.textContent).toBe('Not you?')
      await view.click('Not you?')
      await view.click('Sign out and switch')
      expect(view.sendMessage).toHaveBeenCalledWith({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive', forceVerify: true })
    } finally { view.cleanup() }
  })

  it('gets Supporter back after a reinstall by signing in with the same Twitch account (mocked worker)', async () => {
    // A fresh install: no credential. The same Twitch identity returns the same account and membership.
    let account: SupporterAccountState = { state: 'signed_out' }
    let membership: SupporterEntitlement = { state: 'not_linked' }
    const view = await mount({ account: () => account, entitlement: () => membership, twitch: message => {
      if (message.action === 'sign_in') { account = linked; membership = twitchAccount('active', { supportPeriods: 4, features: PERKS }) }
      return { status: twitchStatus({ profile: account.state === 'linked' ? PROFILE : null }), account, ...(message.action === 'sign_in' ? { outcome: 'signed_in' as const } : {}) }
    } }, undefined, 'public')
    try {
      expect(view.state()).toBe('signed-out')
      await view.click('Continue with Twitch')
      expect(view.state()).toBe('active')
      expect(card(view.host).sub()).toBe('Supporter for 4 months')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      expect(view.calls('SUPPORTER_RESTORE')).toBe(0)
    } finally { view.cleanup() }
  })

  it('asks in the Account card, moves focus there and back, and tells a failure there', async () => {
    const view = await mount({ account: action => action === 'disconnect' ? { state: 'error' } : linked, entitlement: () => twitchAccount('active'), twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public')
    try {
      const box = () => view.host.querySelector<HTMLElement>('.pulse-account-card')!
      await view.click('Sign out')
      const ask = view.host.querySelector('[aria-label="Confirm sign out"]')!
      expect(box().contains(ask)).toBe(true)
      expect(ask.contains(document.activeElement)).toBe(true)
      expect(view.calls('SUPPORTER_ACCOUNT', 'disconnect')).toBe(0)
      await view.click('Stay signed in')
      expect(document.activeElement?.textContent).toBe('Sign out')
      expect(view.host.querySelector('[aria-label="Confirm sign out"]')).toBeNull()
      await view.click('Sign out')
      const status = box().querySelector('[data-account-notice]')!
      await view.click('Confirm sign out')
      // The same live region, so the outcome is announced where it was asked.
      expect(box().contains(status)).toBe(true)
      expect(status.textContent).toContain('the server could not confirm it')
      expect(view.host.querySelector('.pulse-journey-status')?.textContent ?? '').not.toContain('the server could not confirm it')
    } finally { view.cleanup() }
  })

  it('opens the StreamPulse page from the frame over Twitch to sign out or switch, and never signs out there', async () => {
    const openPage = vi.fn()
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('none', { checkoutEnabled: false }), twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public', { framed: { openPage } as never })
    try {
      const row = view.host.querySelector('[data-row="on-page"]')!
      expect(row.textContent).toContain('Sign out or switch account')
      for (const gone of ['Sign out', 'Not you?', 'Sign out everywhere']) expect(view.buttons()).not.toContain(gone)
      await act(async () => row.querySelector('button')!.click())
      expect(openPage).toHaveBeenCalledTimes(1)
      expect(view.host.querySelector('[aria-label="Confirm sign out"]')).toBeNull()
      expect(view.calls('SUPPORTER_ACCOUNT', 'disconnect')).toBe(0)
    } finally { view.cleanup() }
  })

  it('explains on Account a sign-in that ended while Supporter was open', async () => {
    let account: SupporterAccountState = linked
    const worker: Worker = { account: () => account, entitlement: () => (account === linked ? twitchAccount('active') : { state: 'not_linked' }), twitch: () => ({ status: twitchStatus(), account }) }
    const supporter = await mount(worker, undefined, 'public', { view: 'looks' })
    // Refused elsewhere; the worker keeps no reason.
    account = { state: 'relink_required' }
    await supporter.change({ pulseAccountRevision: { newValue: 'next' } })
    expect(supporter.text()).toContain('You were signed out on this browser. Sign in again under Account.')
    account = { state: 'signed_out' }
    supporter.cleanup()
    const page = await mount(worker, undefined, 'public', { view: 'account' })
    try { expect(page.text()).toContain('You were signed out on this browser. Continue with Twitch to sign in again.') } finally { page.cleanup() }
  })

  it.each(['looks', 'account'] as const)('draws only its own half in the %s place', async half => {
    const view = await mount({ account: () => linked, entitlement: () => twitchAccount('active', { features: PERKS }), twitch: () => ({ status: twitchStatus({ profile: PROFILE }), account: linked }) }, undefined, 'public', { view: half, children: <p data-look="" /> })
    try {
      expect(view.host.querySelector('[data-look]') !== null).toBe(half === 'looks')
      expect(view.host.querySelector('[data-supporter-card]') !== null).toBe(half === 'looks')
      expect(view.host.querySelector('.pulse-account-card') !== null).toBe(half === 'account')
      expect(view.buttons().includes('Sign out')).toBe(half === 'account')
    } finally { view.cleanup() }
  })

  it('leads the Account place with the sign-in even while the card on Supporter offers it', async () => {
    const view = await mount({ account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }), twitch: () => ({ status: twitchStatus(), account: { state: 'signed_out' } }) }, undefined, 'public', { view: 'account' })
    try { expect(view.host.querySelectorAll('.pulse-account-card [data-row="sign-in"] button[data-twitch-signin]')).toHaveLength(1) } finally { view.cleanup() }
  })

  it('signs out with a confirmation while Supporter is active', async () => {
    let account: SupporterAccountState = linked
    const view = await mount({ account: action => action === 'disconnect' ? (account = { state: 'signed_out' }) : account, entitlement: () => twitchAccount('active'), twitch: () => ({ status: twitchStatus(), account }) }, undefined, 'public')
    try {
      await view.click('Sign out')
      expect(view.text()).toContain('Continue with Twitch with the same Twitch account to see it here again.')
      await view.click('Confirm sign out')
      expect(view.calls('SUPPORTER_ACCOUNT', 'disconnect')).toBe(1)
      expect(view.state()).toBe('signed-out')
      expect(view.text()).not.toContain('You were signed out on this browser')
    } finally { view.cleanup() }
  })
})

describe('Sign out everywhere (Twitch sign-in on)', () => {
  const PROFILE = { displayName: 'PulseViewer' }
  const twitchStatus = (overrides: Partial<TwitchSignInResponse['status']> = {}) => ({ enabled: true, available: true, silentEligible: false, profile: PROFILE, ...overrides })
  const twitchAccount = (status: string) => ready(status, { accountKind: 'twitch', checkoutEnabled: false })
  const everywhereCalls = (view: Awaited<ReturnType<typeof mount>>) => view.sendMessage.mock.calls.filter(([message]) => message.type === 'TWITCH_SIGN_IN' && message.action === 'sign_out_everywhere').map(([message]) => message)
  const accountNotice = (host: HTMLElement) => host.querySelector('[data-account-notice]')?.textContent ?? ''

  /** A signed-in Twitch account whose worker answers Sign out everywhere with `answers` in turn (the last repeats). */
  async function signedIn(stage: TwitchSignInStage, ...answers: Array<TwitchSignInResponse['everywhere'] | Error>) {
    let account: SupporterAccountState = linked
    let membership: SupporterEntitlement = twitchAccount('none')
    const view = await mount({
      account: () => account,
      entitlement: () => membership,
      twitch: message => {
        if (message.action !== 'sign_out_everywhere') return { status: twitchStatus({ profile: account.state === 'linked' ? PROFILE : null }), account }
        const answer = answers.length > 1 ? answers.shift()! : answers[0]!
        if (answer instanceof Error) throw answer
        if (answer === 'signed_out_everywhere') { account = { state: 'signed_out' }; membership = { state: 'not_linked' } }
        return { status: twitchStatus({ profile: account.state === 'linked' ? PROFILE : null }), account, everywhere: answer }
      },
    }, undefined, stage)
    return view
  }

  it('is not offered with Twitch sign-in off, even to a connected tester', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { accountKind: 'email' }) })
    try {
      expect(view.buttons()).toContain('Sign out')
      expect(view.buttons()).not.toContain('Sign out everywhere')
      expect(view.text()).not.toContain('Sign out everywhere')
    } finally { view.cleanup() }
  })

  it('is not offered to a connection that is not a Twitch sign-in, or where the Twitch window cannot open', async () => {
    const tester = await mount({ account: () => linked, entitlement: () => ready('none', { accountKind: 'email' }), twitch: () => ({ status: twitchStatus({ profile: null }), account: linked }) }, undefined, 'tester')
    try { expect(tester.buttons()).not.toContain('Sign out everywhere') } finally { tester.cleanup() }
    const noWindow = await mount({ account: () => linked, entitlement: () => twitchAccount('none'), twitch: () => ({ status: twitchStatus({ available: false }), account: linked }) }, undefined, 'public')
    try { expect(noWindow.buttons()).not.toContain('Sign out everywhere') } finally { noWindow.cleanup() }
  })

  it.each(['tester', 'public'] as const)('asks first, then signs out everywhere and shows this extension signed out (%s)', async stage => {
    const view = await signedIn(stage, 'signed_out_everywhere')
    try {
      expect(signedInAs(view.host)).toBe('PulseViewer')
      // Its own row, so the account row keeps room for its name and Sign out.
      expect(view.host.querySelector('[data-row="sign-out-everywhere"] button')?.textContent).toBe('Sign out everywhere')
      expect(view.host.querySelector('[data-row="signed-in"]')?.textContent).not.toContain('Sign out everywhere')
      await view.click('Sign out everywhere')
      // The first click only asks.
      expect(everywhereCalls(view)).toHaveLength(0)
      const ask = view.host.querySelector('[data-sign-out-everywhere="ask"]')!
      expect(ask.getAttribute('role')).toBe('group')
      expect(ask.textContent).toContain('signs out every extension connected to this account, including this one. Nothing is deleted from your account, and it does not cancel your subscription.')
      // Only this extension removes its copy; another browser only sees a 401 and keeps its copy hidden.
      expect(ask.textContent).toContain('This extension removes its signed-in watched history and notes. Other browsers keep theirs hidden until this account signs in there again.')
      expect(ask.textContent).not.toContain('Each extension removes')
      await view.click('Stay signed in')
      expect(view.host.querySelector('[data-sign-out-everywhere]')).toBeNull()
      expect(everywhereCalls(view)).toHaveLength(0)
      await view.click('Sign out everywhere')
      await view.click('Confirm sign out everywhere')
      expect(everywhereCalls(view)).toEqual([{ type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere' }])
      expect(accountNotice(view.host)).toContain('You’re signed out everywhere.')
      expect(accountNotice(view.host)).toContain('Nothing was deleted from your account, and your subscription is unchanged.')
      // Signed out here too, as a choice: not "You were signed out on this browser".
      expect(signedInAs(view.host)).toBeNull()
      expect(view.text()).not.toContain('You were signed out on this browser')
      expect(view.buttons()).not.toContain('Sign out')
      expect(view.buttons()).not.toContain('Sign out everywhere')
      expect(view.host.querySelector('button[data-twitch-signin]')?.textContent).toBe('Continue with Twitch')
      // Nothing silent follows: the page never asks for a silent sign-in it was not offered.
      expect(view.sendMessage.mock.calls.some(([message]) => message.type === 'TWITCH_SIGN_IN' && message.mode === 'silent')).toBe(false)
      expect(view.create).not.toHaveBeenCalled()
    } finally { view.cleanup() }
  })

  it('handles a needed Twitch check the way Manage subscription does: a click opens the window, then it retries once', async () => {
    const view = await signedIn('public', 'step_up_required', 'signed_out_everywhere')
    try {
      await view.click('Sign out everywhere')
      await view.click('Confirm sign out everywhere')
      const confirm = view.host.querySelector('[data-sign-out-everywhere="confirm-identity"]')!
      expect(confirm.textContent).toContain(ACCOUNT_COPY.confirmHeading)
      expect(confirm.textContent).toContain('For your security, signing out everywhere needs a Twitch check from the last 10 minutes. Nothing was signed out.')
      expect(signedInAs(view.host)).toBe('PulseViewer')
      await view.click('Continue with Twitch')
      expect(everywhereCalls(view)).toEqual([
        { type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere' },
        { type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere', confirm: true },
      ])
      expect(accountNotice(view.host)).toContain('You’re signed out everywhere.')
      expect(view.host.querySelector('[data-sign-out-everywhere]')).toBeNull()
    } finally { view.cleanup() }
  })

  it('"Not now" closes the Twitch check without a request', async () => {
    const view = await signedIn('public', 'step_up_required')
    try {
      await view.click('Sign out everywhere')
      await view.click('Confirm sign out everywhere')
      await view.click('Not now')
      expect(view.host.querySelector('[data-sign-out-everywhere]')).toBeNull()
      expect(everywhereCalls(view)).toHaveLength(1)
      expect(signedInAs(view.host)).toBe('PulseViewer')
    } finally { view.cleanup() }
  })

  it.each([
    ['not_available', 'Sign out everywhere isn’t available yet. Nothing was signed out. Sign out here still ends this extension’s access.'],
    ['wrong_account', 'Twitch confirmed a different Twitch account than the one signed in here. Nothing was signed out.'],
    ['try_later', 'Too many attempts. Wait a few minutes, then try again.'],
    ['failed', 'Sign out everywhere couldn’t be confirmed. Check your connection and try again.'],
    ['unavailable', 'Sign out everywhere couldn’t be confirmed. Account services are unavailable right now. Please try again later.'],
    ['step_up_failed', 'The Twitch check didn’t finish, so nothing was signed out. Try again.'],
    ['busy', 'A Twitch sign-in is already open. Finish or close it, then try again. Nothing was signed out.'],
    ['disabled', 'Sign out everywhere isn’t available yet. Nothing was signed out. Sign out here still ends this extension’s access.'],
  ] as const)('stays signed in and says so on %s', async (answer, message) => {
    const view = await signedIn('public', answer)
    try {
      await view.click('Sign out everywhere')
      await view.click('Confirm sign out everywhere')
      expect(accountNotice(view.host)).toBe(message)
      expect(signedInAs(view.host)).toBe('PulseViewer')
      expect(view.buttons()).toContain('Sign out')
      expect(view.buttons()).toContain('Sign out everywhere')
      expect(view.text()).not.toContain('signed out everywhere.')
    } finally { view.cleanup() }
  })

  it('reports an unreachable worker as unconfirmed', async () => {
    const view = await signedIn('public', new Error('worker gone'))
    try {
      await view.click('Sign out everywhere')
      await view.click('Confirm sign out everywhere')
      expect(accountNotice(view.host)).toBe('Sign out everywhere couldn’t be confirmed. Reload this page, then try again.')
      expect(signedInAs(view.host)).toBe('PulseViewer')
    } finally { view.cleanup() }
  })
})

describe('Your data: download or delete on the website', () => {
  const twitchStatus = { enabled: true, available: true, silentEligible: false, profile: { displayName: 'PulseViewer' } }
  const dataRow = (host: HTMLElement) => host.querySelector('[data-row="your-data"]')
  /** Nothing the row does may reach the worker: download and delete happen on the website only. */
  const dataMessages = (view: Awaited<ReturnType<typeof mount>>) => view.sendMessage.mock.calls
    .map(([message]) => JSON.stringify(message))
    .filter(message => /export|delete|erase|download/i.test(message))

  it.each(['tester', 'public'] as const)('links a Twitch sign-in to the website Account page, in a new tab (%s)', async stage => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { accountKind: 'twitch', checkoutEnabled: false }), twitch: () => ({ status: twitchStatus, account: linked }) }, undefined, stage)
    try {
      const row = dataRow(view.host)!
      expect(row.querySelector('dt')?.textContent).toBe('Your data')
      expect(row.textContent).toContain('Download or delete your account')
      expect(row.textContent).toContain(ACCOUNT_COPY.yourDataHint)
      const link = row.querySelector('a')!
      expect(link.getAttribute('href')).toBe(`${CANONICAL_PORTAL_ORIGIN}/account`)
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
      expect(link.textContent).toContain(ACCOUNT_COPY.openAccountPage)
      // A link, not a button: no second filled button, and the row is the last in the list.
      expect(row.querySelector('button')).toBeNull()
      expect(row.parentElement?.lastElementChild).toBe(row)
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      expect(dataMessages(view)).toEqual([])
    } finally { view.cleanup() }
  })

  it('is not offered signed out, to a key-only browser, an invited tester, or while the account is unknown', async () => {
    const cases: Array<[string, Parameters<typeof mount>[0], TwitchSignInStage]> = [
      ['signed out, Twitch sign-in on', { account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }), twitch: () => ({ status: { ...twitchStatus, profile: null }, account: { state: 'signed_out' } }) }, 'public'],
      ['Twitch account, Twitch sign-in off in this build', { account: () => linked, entitlement: () => ready('none', { accountKind: 'twitch' }) }, 'off'],
      ['key-only browser', { account: () => linked, entitlement: () => ready('none', { accountKind: 'installation' }) }, 'off'],
      ['invited tester, Twitch sign-in off', { account: () => linked, entitlement: () => ready('none', { accountKind: 'email' }) }, 'off'],
      ['invited tester, Twitch sign-in on', { account: () => linked, entitlement: () => ready('none', { accountKind: 'email' }), twitch: () => ({ status: { ...twitchStatus, profile: null }, account: linked }) }, 'tester'],
      ['account read failed', { account: () => new Error('worker gone'), entitlement: () => ({ state: 'unavailable' }) }, 'public'],
      ['account still checking', { account: () => new Promise<SupporterAccountState>(() => undefined), entitlement: () => ready('none', { accountKind: 'twitch' }) }, 'public'],
    ]
    for (const [name, worker, stage] of cases) {
      const view = await mount(worker, undefined, stage)
      try {
        expect(dataRow(view.host), name).toBeNull()
        expect(view.text(), name).not.toContain('Download or delete your account')
        expect(dataMessages(view), name).toEqual([])
      } finally { view.cleanup() }
    }
  })
})

// Pay-first checkout without Twitch sign-in was removed: a build without
// Twitch sign-in is never on sale, so the old one-click tests went with it.
describe('Twitch sign-in off is never on sale', () => {


  it('calls a key-only connection a connected browser, not an account, while sales are closed', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { accountKind: 'installation', checkoutEnabled: false, installationAccountsEnabled: true }) })
    try {
      expect(view.state()).toBe('checkout-closed')
      expect(view.noCard()).toBe(true)
      expect(view.text()).not.toContain('Your account is connected.')
      // A key-only connection has no account to name, and no member row before it pays.
      expect(card(view.host).who()).toBeNull()
      expect(accountRow(view.host)).toContain('Connected to this extension')
      expect(accountRow(view.host)).toContain('Connection saved in this browser.')
      expect(view.text()).not.toContain('StreamPulse account ·')
    } finally { view.cleanup() }
  })

  it('pauses a previously open purchase after a failed quiet capability read', async () => {
    let membership: SupporterEntitlement | Error = ready('none', { accountKind: 'twitch', checkoutEnabled: true })
    const view = await mount({ account: () => linked, entitlement: () => membership }, undefined, 'public')
    try {
      expect(view.buttons()).toContain('Become a Supporter')
      membership = new Error('offline')
      await view.change({ pulseSupporterRevision: { newValue: 'changed' } })
      expect(view.state()).toBe('membership-unknown')
      expect(view.buttons()).not.toContain('Become a Supporter')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })

  it('does not offer a replacement checkout while capability is unknown', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ({ state: 'error' }), billing: () => ({ state: 'expired' }) })
    try {
      expect(view.buttons()).not.toContain('Start checkout again')
      expect(view.buttons()).toContain('Check again')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })

  it.each(['off', 'tester', 'public'] as const)('names nobody signed out, and offers sign-in only where Twitch sign-in is built: %s', async stage => {
    const view = await mount({ account: () => ({ state: 'signed_out' }), entitlement: () => ({ state: 'not_linked' }) }, undefined, stage)
    try {
      expect(card(view.host).who()).toBeNull()
      const signIn = view.host.querySelector('[data-row="sign-in"]')
      expect(signIn !== null).toBe(stage !== 'off')
      if (signIn) expect(signIn.textContent).toContain('Not signed in')
    } finally { view.cleanup() }
  })

  it('does not offer a new installation for ended identities', async () => {
    for (const state of ['expired', 'denied', 'relink_required'] as const) {
      const view = await mount({ account: () => ({ state }), entitlement: () => ({ state: 'not_linked' }) })
      try {
        expect(view.primaries()).toEqual([])
        expect(view.buttons()).not.toContain('Try the looks')
        expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
      } finally { view.cleanup() }
    }
  })
})

// Linking Twitch to a pay-first membership left with the pay-first path:
// Twitch sign-in is the only way in, so the journey hands Seen in chat no Link Twitch.
describe('Seen in chat gets no Link Twitch from the journey', () => {
  it.each(['off', 'tester'] as const)('offers no Link Twitch rows or panel: %s', async stage => {
    let offered: SeenInChatLink | null = null
    const view = await mount({ account: () => linked, entitlement: () => ready('active', { installationAccountsEnabled: true, restoreEligible: false, chatBadge: { available: false, state: 'off' } }) }, undefined, stage, {
      children: <section className="pulse-supporter-studio" data-testid="look">Your look</section>,
      publicCard: link => { offered = link; return <section data-testid="public">Seen in chat</section> },
    })
    try {
      expect(view.text()).not.toContain('Linked to this membership')
      expect(view.host.querySelector('[data-supporter-linked]')).toBeNull()
      expect(offered!.open).toBeNull()
      // Membership, then Your look, then Seen in chat.
      const look = view.host.querySelector('[data-testid="look"]')!
      const publicCard = view.host.querySelector('[data-testid="public"]')!
      expect(view.host.querySelector('[data-journey-state]')!.compareDocumentPosition(look) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(look.compareDocumentPosition(publicCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    } finally { view.cleanup() }
  })
})

describe('approved audit state and accessibility fixes', () => {
  it('uses the resolved membership-loading state in both the card line and block', async () => {
    const view = await mount({ account: () => linked, entitlement: () => ready('expired', { installationAccountsEnabled: true }), billing: () => ({ state: 'active' }) })
    try {
      expect(view.state()).toBe('membership-loading')
      // Checking claims neither the pitch nor a member row.
      expect(card(view.host).who()).toBeNull()
      expect(card(view.host).gone()).toBe(false)
      expect(view.text()).toContain('Checking Supporter status…')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })
  it('holds Rejoin back while a payment is pending, until the worker clears the completed ended attempt', async () => {
    let billing: SupporterBillingState = { state: 'still_confirming' }
    const view = await mount({ account: () => linked, entitlement: () => ready('expired', { accountKind: 'twitch' }), billing: () => billing }, undefined, 'public')
    try {
      expect(card(view.host).gone()).toBe(false)
      expect(card(view.host).who()).toBeNull()
      expect(view.buttons()).not.toContain('Rejoin')
      billing = { state: 'idle' }
      await view.click('Check payment status')
      expect(view.state()).toBe('expired')
      expect(view.text()).toContain('Supporter ended')
      expect(view.text()).not.toContain('Still confirming your payment')
      expect(view.buttons()).toContain('Rejoin')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(0)
    } finally { view.cleanup() }
  })
  it('keeps checkout focus while busy, blocks repeats, and announces preparation in the existing status area', async () => {
    let finish!: (state: SupporterBillingState) => void
    const pending = new Promise<SupporterBillingState>(resolve => { finish = resolve })
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { accountKind: 'twitch' }), billing: action => action === 'checkout' ? pending : { state: 'idle' } }, undefined, 'public')
    try {
      const button = [...view.host.querySelectorAll('button')].find(b => b.textContent === 'Become a Supporter')!
      const status = view.host.querySelector('.pulse-journey-status')!
      button.focus()
      await act(async () => { button.click() })
      expect(document.activeElement).toBe(button)
      expect(button.disabled).toBe(false)
      expect(button.getAttribute('aria-disabled')).toBe('true')
      expect(button.getAttribute('aria-busy')).toBe('true')
      expect([...view.host.querySelectorAll('button')].find(button => button.textContent === 'Sign out')?.hasAttribute('aria-busy')).toBe(false)
      expect(status.textContent).toContain('Preparing checkout…')
      await act(async () => { button.click() })
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(1)
      await act(async () => finish({ state: 'checkout_not_opened' }))
      expect(view.state()).toBe('checkout-not-opened')
      expect(view.text()).toContain("Checkout didn't open. Nothing was charged.")
      expect(view.text()).not.toContain('Do not pay again')
      expect(view.buttons()).toContain('Try again')
      expect(view.host.querySelector('.pulse-journey-status')).toBe(status)
      await view.click('Try again')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(2)
    } finally { view.cleanup() }
  })
  it.each(['none', 'expired'])('uses the resolved review state in the card over server status %s', async status => {
    const view = await mount({ account: () => linked, entitlement: () => ready(status, { installationAccountsEnabled: true }), billing: () => ({ state: 'review' }) })
    try {
      expect(view.state()).toBe('review')
      expect(card(view.host).who()).toBeNull()
      expect(card(view.host).gone()).toBe(false)
      expect(view.buttons()).not.toContain('Become a Supporter')
    } finally { view.cleanup() }
  })
  it.each(['check', 'resume'])('marks only the acting %s button busy without announcing checkout preparation', async action => {
    let finish!: (state: SupporterBillingState) => void
    const pending = new Promise<SupporterBillingState>(resolve => { finish = resolve })
    let payment: SupporterBillingState = { state: 'idle' }
    const view = await mount({ account: () => linked, entitlement: () => ready('none', { accountKind: 'twitch' }), billing: current => {
      if (current === 'checkout') payment = { state: 'waiting', automaticPolling: false }
      return current === action ? pending : payment
    } }, undefined, 'public')
    try {
      await view.click('Become a Supporter')
      const controls = [...view.host.querySelectorAll('button')]
      const check = controls.find(button => button.textContent === 'Check payment status')!
      const resume = controls.find(button => button.textContent === 'Return to Stripe checkout')!
      const acting = action === 'check' ? check : resume
      const blocked = action === 'check' ? resume : check
      acting.focus()
      await act(async () => acting.click())
      expect(document.activeElement).toBe(acting)
      expect(acting.getAttribute('aria-busy')).toBe('true')
      expect(blocked.hasAttribute('aria-busy')).toBe(false)
      expect(blocked.getAttribute('aria-disabled')).toBe('true')
      expect(view.host.querySelector('.pulse-journey-status')?.textContent).not.toContain('Preparing checkout…')
      await act(async () => acting.click())
      expect(view.calls('SUPPORTER_BILLING', action)).toBe(1)
      await act(async () => finish(payment))
      expect(acting.hasAttribute('aria-busy')).toBe(false)
    } finally { view.cleanup() }
  })
  it.each([true, false])('refreshes unavailable checkout before retrying when sales reopen: %s', async checkoutEnabled => {
    let entitlement: SupporterEntitlement = ready('none', { accountKind: 'twitch' })
    const view = await mount({ account: () => linked, entitlement: () => entitlement, billing: () => ({ state: 'checkout_not_opened' }) }, undefined, 'public')
    try {
      entitlement = { state: 'error' }
      await view.click('Try again')
      expect(view.state()).toBe('checkout-not-opened')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(1)
      const reads = view.calls('SUPPORTER_ENTITLEMENT')
      entitlement = ready('none', { accountKind: 'twitch', checkoutEnabled })
      await view.click('Try again')
      expect(view.calls('SUPPORTER_ENTITLEMENT')).toBe(reads + 1)
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(1)
      await view.click('Try again')
      expect(view.calls('SUPPORTER_BILLING', 'checkout')).toBe(checkoutEnabled ? 2 : 1)
    } finally { view.cleanup() }
  })
})
