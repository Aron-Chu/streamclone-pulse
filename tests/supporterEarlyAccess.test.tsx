// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'

// Early access is on in builds and off in unit tests; this file turns it on.
vi.mock('../src/shared/supporterEarlyAccess.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/shared/supporterEarlyAccess.ts')>()
  return { ...actual, SUPPORTER_EARLY_ACCESS: true, supporterEarlyAccess: (entitlement: SupporterEntitlement | null | undefined, on = true) => actual.supporterEarlyAccess(entitlement, on) }
})

const { supporterAppearanceReply, EARLY_ACCESS_VALID_MS } = await import('../src/background/supporterAppearance.ts')
const { supporterEarlyAccess, earlyLookOf, SUPPORTER_EARLY_FINISH_KEY } = await import('../src/shared/supporterEarlyAccess.ts')
const { SupporterCosmeticControls } = await import('../src/options/SupporterCosmeticControls.tsx')
const { SupporterAccountSection } = await import('../src/options/SupporterAccountSection.tsx')
const { STAGE_LEAD } = await import('../src/options/SupporterCard.tsx')
const { EARLY_ACCESS_LINE, PICK_YOUR_LOOK } = await import('../src/ui/supporterOffer.ts')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FEATURES = ['supporter.banner.v1', 'supporter.finish.v1']
const member: SupporterEntitlement = { state: 'ready', status: 'active', supportPeriods: 13, features: FEATURES, validForMs: 45_000, checkoutEnabled: false, cosmetics: { enabled: true, finish: 'etched' } }
const guest = (checkoutEnabled: boolean): SupporterEntitlement => ({ state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled })
// The Paint row went on 10 Dec (★P1): the paint is read from the studio.
const paintShown = (host: HTMLElement) => host.querySelector('[data-preview-finish]')?.getAttribute('data-preview-finish')
const paint = { wave: 'aurora', sheen: 'glint' } as const

const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.unstubAllGlobals() })

describe('who gets early access', () => {
  it('is everyone who is not a member, until the server opens checkout to them', () => {
    expect(supporterEarlyAccess({ state: 'not_linked' })).toBe(true)
    expect(supporterEarlyAccess(guest(false))).toBe(true)
    expect(supporterEarlyAccess({ state: 'unavailable', reason: 'not_deployed' })).toBe(true)
    // Checkout open ends it, even on a build that still has the switch on.
    expect(supporterEarlyAccess(guest(true))).toBe(false)
    // Members keep their own looks; a pending read decides nothing.
    expect(supporterEarlyAccess(member)).toBe(false)
    expect(supporterEarlyAccess(null)).toBe(false)
    // The switch off is the paid release.
    expect(supporterEarlyAccess(guest(false), false)).toBe(false)
  })

  it('counts a look as equipped only once one was saved, Default paint included', () => {
    expect(earlyLookOf({})).toEqual({ finish: null, equipped: false })
    expect(earlyLookOf({ [SUPPORTER_EARLY_FINISH_KEY]: undefined })).toEqual({ finish: null, equipped: false })
    expect(earlyLookOf({ [SUPPORTER_EARLY_FINISH_KEY]: 'none' })).toEqual({ finish: null, equipped: true })
    expect(earlyLookOf({ [SUPPORTER_EARLY_FINISH_KEY]: 'halo' })).toEqual({ finish: 'halo', equipped: true })
    expect(earlyLookOf({ [SUPPORTER_EARLY_FINISH_KEY]: 'gold' })).toEqual({ finish: null, equipped: false })
  })
})

describe('what Twitch tabs are told during early access', () => {
  it('lends the perks with this profile’s paint, marked early, with no crest', async () => {
    const readPaint = vi.fn().mockResolvedValue(paint)
    for (const entitlement of [{ state: 'not_linked' } as const, guest(false), { ...member, status: 'expired' } as SupporterEntitlement]) {
      expect(await supporterAppearanceReply(entitlement, readPaint, async () => 'halo')).toStrictEqual({ type: 'SUPPORTER_APPEARANCE', finish: 'halo', validForMs: EARLY_ACCESS_VALID_MS, paint, perks: true, early: true })
    }
    expect(await supporterAppearanceReply(guest(false), readPaint, async () => null)).toStrictEqual({ type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: EARLY_ACCESS_VALID_MS, paint, perks: true, early: true })
  })

  it('leaves members and an open checkout as they were', async () => {
    const readEarly = vi.fn().mockResolvedValue('halo')
    expect(await supporterAppearanceReply(member, async () => paint, readEarly)).toStrictEqual({ type: 'SUPPORTER_APPEARANCE', finish: 'etched', validForMs: 45_000, tenure: '12m', paint, perks: true })
    expect(await supporterAppearanceReply(guest(true), async () => paint, readEarly)).toStrictEqual({ type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 })
    expect(readEarly).not.toHaveBeenCalled()
  })

  // Aron, 9 Dec: signed in, a failed read made the looks vanish from Twitch.
  it('lends the looks through a failed read, unless the last answer was a membership', async () => {
    const early = { type: 'SUPPORTER_APPEARANCE', finish: 'halo', validForMs: EARLY_ACCESS_VALID_MS, paint, perks: true, early: true }
    for (const failed of [{ state: 'error' } as const, { state: 'unavailable', reason: 'temporarily_unavailable' } as const]) {
      expect(await supporterAppearanceReply(failed, async () => paint, async () => 'halo')).toStrictEqual(early)
      // A member's failed read keeps what it last verified, as before.
      expect(await supporterAppearanceReply(failed, async () => paint, async () => 'halo', undefined, true)).toStrictEqual({ type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0, unverified: true })
    }
    // The paid release (switch off) is unchanged.
    expect(await supporterAppearanceReply({ state: 'error' }, async () => paint, async () => 'halo', false)).toStrictEqual({ type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0, unverified: true })
  })
})

type Message = { type: string }
function stubChrome(initial: Record<string, unknown> = {}) {
  // Like chrome.storage: a key never set is absent from a read.
  const sync: Record<string, unknown> = { ...initial }
  const listeners = new Set<(changes: Record<string, { newValue: unknown }>, area: string) => void>()
  const set = vi.fn(async (items: Record<string, unknown>) => {
    Object.assign(sync, items)
    for (const listener of listeners) listener(Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { newValue }])), 'sync')
  })
  const send = vi.fn(async (message: Message) => message.type === 'SUPPORTER_COSMETICS' ? { type: message.type, ok: true } : { type: 'SUPPORTER_FINISH_INTENT', finish: null })
  vi.stubGlobal('chrome', { runtime: { id: 'test-extension', sendMessage: send }, storage: {
    sync: { get: async (keys: string | string[]) => Object.fromEntries([keys].flat().filter(key => key in sync).map(key => [key, sync[key]])), set },
    local: { get: async () => ({}), set: async () => undefined, remove: async () => undefined },
    onChanged: { addListener: (listener: never) => listeners.add(listener), removeListener: (listener: never) => listeners.delete(listener) },
  } })
  return { sync, set, send }
}

async function mountControls(entitlement: SupporterEntitlement, initial?: Record<string, unknown>, onSale = false) {
  const store = stubChrome(initial)
  // The card draws the stage; here it only records the call to action and the early flag.
  const card = (stage: { cta?: ReactNode; early?: boolean }) => <div data-early={stage.early ? '' : undefined}>{stage.cta}</div>
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  cleanups.push(() => { act(() => root.unmount()); host.remove() })
  await act(async () => root.render(<SupporterCosmeticControls entitlement={entitlement} onSale={onSale} tenure="new" card={card} />))
  const button = (name: string) => [...host.querySelectorAll('button')].find(item => item.textContent === name)
  return { ...store, host, button, press: async (name: string) => { await act(async () => button(name)!.click()) },
    serverWrites: () => store.send.mock.calls.filter(([message]) => message.type === 'SUPPORTER_COSMETICS' || message.type === 'SUPPORTER_FINISH_INTENT') }
}

describe('equipping during early access', () => {
  it('starts a first visit on the board’s look and equips it in this profile, never on the server', async () => {
    const view = await mountControls({ state: 'not_linked' })
    expect(view.button(PICK_YOUR_LOOK)).toBeDefined()
    expect(view.host.querySelector('[data-early]')).not.toBeNull()
    // No lock, no Trying line: equipping is real now.
    expect(view.host.querySelector('.pulse-supporter-lock-note, .pulse-supporter-trying')).toBeNull()
    expect(paintShown(view.host)).toBe('glass')
    await view.press('Equip look')
    expect(view.serverWrites()).toHaveLength(0)
    expect(view.sync[SUPPORTER_EARLY_FINISH_KEY]).toBe('glass')
    expect(view.sync.pulseWallpaper).toMatchObject({ key: 'swirl', scrim: 78 })
    expect(view.button('Equip look')).toBeUndefined()
    expect(view.host.querySelector('.pulse-supporter-save-status')?.textContent).toMatch(/^Equipped: /)
  })

  it('records Default paint as equipped, so the next visit opens on the look worn', async () => {
    const first = await mountControls(guest(false))
    // Quiet is the look with Default paint.
    await act(async () => first.host.querySelector<HTMLInputElement>('input[value="look-Quiet"]')!.click())
    await first.press('Equip look')
    expect(first.sync[SUPPORTER_EARLY_FINISH_KEY]).toBe('none')
    expect(first.serverWrites()).toHaveLength(0)
    const again = await mountControls(guest(false), { ...first.sync })
    expect(again.button('Equip look')).toBeUndefined()
    expect(again.host.querySelector<HTMLInputElement>('input[value="look-Quiet"]')!.checked).toBe(true)
    expect(paintShown(again.host)).toBe('default')
  })

  it('opens on a saved paint, and a paint changed in another window follows', async () => {
    const view = await mountControls(guest(false), { [SUPPORTER_EARLY_FINISH_KEY]: 'halo' })
    expect(paintShown(view.host)).toBe('halo')
    expect(view.button('Equip look')).toBeUndefined()
    await act(async () => { await chrome.storage.sync.set({ [SUPPORTER_EARLY_FINISH_KEY]: 'etched' }) })
    expect(paintShown(view.host)).toBe('etched')
  })

  it('ends where checkout is open: the try-on and its choice come back', async () => {
    const view = await mountControls(guest(true), {}, true)
    expect(view.button(PICK_YOUR_LOOK)).toBeUndefined()
    expect(view.button('Equip look')).toBeUndefined()
    expect(view.host.querySelector('.pulse-supporter-lock-note')).not.toBeNull()
  })

  // Aron, 9 Dec: "just remove it, it looks bad". Early access draws no header light, so its row goes; a member keeps it.
  // Looks is one page since the wallpaper rehaul (11 Dec): its parts are named, not tabs.
  it('leaves out Header style during early access', async () => {
    const partsOf = (host: HTMLElement) => [...host.querySelectorAll('.pulse-supporter-look-label, .pulse-supporter-seg-row > legend')].map(item => item.textContent)
    const early = await mountControls({ state: 'not_linked' })
    // The one tab list is the wallpaper grid's family filter (Browsing ★A, 22 Dec).
    expect(early.host.querySelector('[role="tab"]:not(.pulse-wallpaper-tab)')).toBeNull()
    expect(partsOf(early.host)).toEqual(['Your looks', 'Wallpaper', 'Motion', 'Islands'])
    const paid = await mountControls(member)
    expect(partsOf(paid.host)).toEqual(partsOf(early.host))
    expect(early.host.querySelector('.pulse-supporter-backdrop')).toBeNull()
    expect(paid.host.querySelector('.pulse-supporter-backdrop')).not.toBeNull()
  })

  it('leaves a member’s Equip look on the server', async () => {
    const view = await mountControls(member)
    expect(view.button(PICK_YOUR_LOOK)).toBeUndefined()
    // Bloom is Halo; the member wears Etched.
    await act(async () => view.host.querySelector<HTMLInputElement>('input[value="look-Bloom"]')!.click())
    await view.press('Equip look')
    expect(view.send.mock.calls.filter(([message]) => message.type === 'SUPPORTER_COSMETICS')).toHaveLength(1)
    expect(SUPPORTER_EARLY_FINISH_KEY in view.sync).toBe(false)
  })
})

describe('the Supporter page during early access', () => {
  it('says every look is free, drops the Supporter-only line and offers Pick your look', async () => {
    const sendMessage = vi.fn().mockImplementation((message: { type: string }) =>
      message.type === 'SUPPORTER_ENTITLEMENT'
        ? Promise.resolve({ type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'not_linked' } })
        : message.type === 'SUPPORTER_ACCOUNT' ? Promise.resolve({ type: 'SUPPORTER_ACCOUNT', account: { state: 'signed_out' } }) : Promise.resolve(undefined))
    const write = vi.fn()
    vi.stubGlobal('chrome', { storage: { local: { set: write }, sync: { set: write } }, runtime: { sendMessage } })
    vi.stubGlobal('fetch', write)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove() })
    await act(async () => root.render(<SupporterAccountSection />))
    const banner = host.querySelector<HTMLElement>('.pulse-supporter-card')!
    expect(banner.querySelector('.pulse-supporter-stage-lead')?.textContent).toBe(STAGE_LEAD.earlyBody)
    expect(STAGE_LEAD.earlyBody).toBe('Wallpapers behind the panel, a painted header, and emote rain when chat spikes.')
    expect(banner.querySelector('.pulse-supporter-stage-status')?.textContent).toBe(EARLY_ACCESS_LINE)
    expect(EARLY_ACCESS_LINE).toBe("Every look is free during early access. Supporter becomes paid later, and you'll hear it here first.")
    expect(host.textContent).not.toContain('Supporters keep them on Twitch')
    expect(host.textContent).not.toContain("isn't on sale")
    const primary = [...host.querySelectorAll<HTMLButtonElement>('.pulse-supporter-settings :is(.pulse-primary-btn, .pulse-journey-primary)')]
    expect(primary.map(item => item.textContent)).toEqual([PICK_YOUR_LOOK])
    // Opening the page saves nothing and asks the server for no change.
    expect(write).not.toHaveBeenCalled()
    expect(sendMessage.mock.calls.map(([message]) => message.type)).not.toContain('SUPPORTER_COSMETICS')
  })

  // Aron, 9 Dec: signed in with a failing Supporter read, the page went back to "isn't on sale yet" and every look was paused.
  it('keeps every look open when the Supporter read fails', async () => {
    const sendMessage = vi.fn().mockImplementation((message: { type: string }) =>
      message.type === 'SUPPORTER_ENTITLEMENT'
        ? Promise.resolve({ type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'error' } })
        : message.type === 'SUPPORTER_ACCOUNT' ? Promise.resolve({ type: 'SUPPORTER_ACCOUNT', account: { state: 'signed_out' } }) : Promise.resolve(undefined))
    const write = vi.fn()
    vi.stubGlobal('chrome', { storage: { local: { set: write, get: async () => ({}) }, sync: { set: write, get: async () => ({}) } }, runtime: { sendMessage } })
    vi.stubGlobal('fetch', write)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove() })
    await act(async () => root.render(<SupporterAccountSection />))
    expect(host.querySelector('.pulse-supporter-card .pulse-supporter-stage-status')?.textContent).toBe(EARLY_ACCESS_LINE)
    expect(host.textContent).not.toContain("isn't on sale")
    expect(host.querySelectorAll('fieldset[disabled]')).toHaveLength(0)
    expect(host.querySelectorAll('input[name="supporter-wallpaper"]').length).toBeGreaterThan(0)
  })
})
