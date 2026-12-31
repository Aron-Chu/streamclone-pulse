// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'
import type { SupporterLook } from '../src/shared/supporterLook.ts'

// Early access is on in builds and off in unit tests; this file turns it on.
vi.mock('../src/shared/supporterEarlyAccess.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/shared/supporterEarlyAccess.ts')>()
  return { ...actual, SUPPORTER_EARLY_ACCESS: true, supporterEarlyAccess: (entitlement: SupporterEntitlement | null | undefined, on = true) => actual.supporterEarlyAccess(entitlement, on) }
})

const { supporterAppearanceReply, EARLY_ACCESS_VALID_MS } = await import('../src/background/supporterAppearance.ts')
const { supporterEarlyAccess, earlyLookOf, SUPPORTER_EARLY_FINISH_KEY } = await import('../src/shared/supporterEarlyAccess.ts')
const { SupporterCosmeticControls, TRYING_HERE_ONLY } = await import('../src/options/SupporterCosmeticControls.tsx')
const { SupporterAccountSection } = await import('../src/options/SupporterAccountSection.tsx')
const { STAGE_LEAD } = await import('../src/options/SupporterCard.tsx')
const { EARLY_ACCESS_LINE } = await import('../src/ui/supporterOffer.ts')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FEATURES = ['supporter.banner.v1', 'supporter.finish.v1']
const member: SupporterEntitlement = { state: 'ready', status: 'active', supportPeriods: 13, features: FEATURES, validForMs: 45_000, checkoutEnabled: false, cosmetics: { enabled: true, finish: 'etched' } }
const guest = (checkoutEnabled: boolean): SupporterEntitlement => ({ state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled })
// The title colour being tried, read from the studio.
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
  // The card draws the offer; here it only records the early flag.
  const card = (stage: { early?: boolean }) => <div data-early={stage.early ? '' : undefined} />
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  cleanups.push(() => { act(() => root.unmount()); host.remove() })
  await act(async () => root.render(<SupporterCosmeticControls entitlement={entitlement} onSale={onSale} tenure="new" card={card} />))
  const button = (name: string) => [...host.querySelectorAll('button')].find(item => item.textContent === name)
  return { ...store, host, button, press: async (name: string) => { await act(async () => button(name)!.click()) },
    pick: async (selector: string) => { await act(async () => host.querySelector<HTMLElement>(selector)!.click()) },
    serverWrites: () => store.send.mock.calls.filter(([message]) => message.type === 'SUPPORTER_COSMETICS' || message.type === 'SUPPORTER_FINISH_INTENT') }
}

describe('equipping during early access', () => {
  it('starts a first visit on the start look and puts it on in this profile, never on the server', async () => {
    const view = await mountControls({ state: 'not_linked' })
    expect(view.host.querySelector('[data-early]')).not.toBeNull()
    // No trial to start and nothing that stays here only: putting it on is real now.
    expect(view.host.textContent).not.toMatch(/14 days/)
    expect(view.host.textContent).not.toContain(TRYING_HERE_ONLY)
    expect(paintShown(view.host)).toBe('glass')
    await view.press('Use on Twitch')
    expect(view.serverWrites()).toHaveLength(0)
    expect(view.sync[SUPPORTER_EARLY_FINISH_KEY]).toBe('glass')
    expect(view.sync.pulseWallpaper).toMatchObject({ key: 'swirl', scrim: 78 })
    expect(view.button('Use on Twitch')).toBeUndefined()
    expect(view.button('On Twitch now')).toBeDefined()
    expect(view.host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Your look is on your Twitch panel.')
  })

  it('records a plain title as chosen, so the next visit opens on the look worn', async () => {
    const first = await mountControls(guest(false))
    // A plain title and no picture.
    await first.pick('.pulse-supporter-fine-toggle')
    await first.pick('input[value="wallpaper-none"]')
    await first.pick('input[name="supporter-title-colour"][value="none"]')
    await first.press('Use on Twitch')
    expect(first.sync[SUPPORTER_EARLY_FINISH_KEY]).toBe('none')
    expect(first.serverWrites()).toHaveLength(0)
    const again = await mountControls(guest(false), { ...first.sync })
    expect(again.button('Use on Twitch')).toBeUndefined()
    expect(again.button('On Twitch now')).toBeDefined()
    expect(again.host.querySelector('.pulse-wallpaper-preview')?.hasAttribute('data-supporter-wallpaper')).toBe(false)
    expect(paintShown(again.host)).toBe('default')
  })

  it('opens on a saved paint, and a paint changed in another window follows', async () => {
    const view = await mountControls(guest(false), { [SUPPORTER_EARLY_FINISH_KEY]: 'halo' })
    expect(paintShown(view.host)).toBe('halo')
    expect(view.button('Use on Twitch')).toBeUndefined()
    await act(async () => { await chrome.storage.sync.set({ [SUPPORTER_EARLY_FINISH_KEY]: 'etched' }) })
    expect(paintShown(view.host)).toBe('etched')
  })

  it('ends where checkout is open: the try-on and its choice come back', async () => {
    const view = await mountControls(guest(true), {}, true)
    expect(view.button('Use on Twitch')).toBeUndefined()
    expect(view.host.querySelector('[data-supporter-perks="locked"]')).not.toBeNull()
    expect(view.host.textContent).toContain('Preview is free. Choose a look now and it applies when your Supporter membership starts.')
  })

  // Aron, 9 Dec: "just remove it, it looks bad". Early access draws no header light, so its row goes; a member keeps it.
  it('leaves out Header light during early access', async () => {
    const partsOf = (host: HTMLElement) => [...host.querySelectorAll('.pulse-supporter-look fieldset > legend')].map(item => item.firstChild?.textContent)
    const early = await mountControls({ state: 'not_linked' })
    await early.pick('.pulse-supporter-fine-toggle')
    // The one tab list is the wallpaper grid's family filter (Browsing ★A, 22 Dec).
    expect(early.host.querySelector('[role="tab"]:not(.pulse-wallpaper-tab)')).toBeNull()
    expect(partsOf(early.host)).toEqual(['Picture', 'Motion', 'Cards', 'Title colour'])
    const paid = await mountControls(member)
    await paid.pick('.pulse-supporter-fine-toggle')
    // This member wears no wallpaper, so has no cards to darken; early access is trying one on.
    expect(partsOf(paid.host)).toEqual(['Picture', 'Motion', 'Title colour'])
    expect(early.host.querySelector('.pulse-supporter-backdrop')).toBeNull()
    expect(paid.host.querySelector('.pulse-supporter-backdrop')).not.toBeNull()
  })

  it('leaves a member’s title colour on the server', async () => {
    const look: SupporterLook = { finish: 'halo', motion: 'still', backdrop: true, intensity: 30, style: 'afterglow', wallpaper: { key: 'terrazzo', seed: 1, scrim: 40 } }
    const view = await mountControls(member, { supporterLooks: [look] })
    // The saved look is Rose; the member wears Gold.
    await view.pick('input[value="look-Mosaic dome"]')
    await view.press('Use on Twitch')
    expect(view.send.mock.calls.filter(([message]) => message.type === 'SUPPORTER_COSMETICS')).toHaveLength(1)
    expect(SUPPORTER_EARLY_FINISH_KEY in view.sync).toBe(false)
  })
})

describe('the Supporter page during early access', () => {
  it('says every look is free, with one button that puts it on', async () => {
    const sendMessage = vi.fn().mockImplementation((message: { type: string }) =>
      message.type === 'SUPPORTER_ENTITLEMENT'
        ? Promise.resolve({ type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'not_linked' } })
        : message.type === 'SUPPORTER_ACCOUNT' ? Promise.resolve({ type: 'SUPPORTER_ACCOUNT', account: { state: 'signed_out' } }) : Promise.resolve(undefined))
    const write = vi.fn()
    vi.stubGlobal('chrome', { storage: { local: { set: write, get: async () => ({}) }, sync: { set: write, get: async () => ({}) } }, runtime: { sendMessage } })
    vi.stubGlobal('fetch', write)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove() })
    await act(async () => root.render(<SupporterAccountSection />))
    const banner = host.querySelector<HTMLElement>('.pulse-supporter-card')!
    expect(banner.querySelector('.pulse-supporter-stage-lead')?.textContent).toBe(`${STAGE_LEAD.body} ${EARLY_ACCESS_LINE}`)
    expect(STAGE_LEAD.body).toBe('Every number stays free. Supporter changes how it looks.')
    expect(banner.querySelector('.pulse-supporter-stage-status')?.textContent).toBe(EARLY_ACCESS_LINE)
    expect(EARLY_ACCESS_LINE).toBe("Every look is free during early access. Supporter becomes paid later, and you'll hear it here first.")
    expect(host.textContent).not.toMatch(/not on sale|14 days/i)
    const primary = [...host.querySelectorAll<HTMLButtonElement>('.pulse-supporter-settings :is(.pulse-primary-btn, .pulse-journey-primary)')]
    expect(primary.map(item => item.textContent)).toEqual(['Use on Twitch'])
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
    expect(host.textContent).not.toMatch(/not on sale/i)
    expect(host.querySelectorAll('fieldset[disabled]')).toHaveLength(0)
    expect(host.querySelectorAll('input[name="supporter-wallpaper"]').length).toBeGreaterThan(0)
  })
})
