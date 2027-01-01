// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi, onTestFinished } from 'vitest'
import { SupporterCosmeticControls, TRYING_HERE_ONLY } from '../src/options/SupporterCosmeticControls.tsx'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'
import type { SupporterLook } from '../src/shared/supporterLook.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// How Use on Twitch and the pre-purchase choice reach this profile's settings
// when a save fails partway, another window writes meanwhile, or membership
// cannot be confirmed.
const active: SupporterEntitlement = { state: 'ready', status: 'active', supportPeriods: 1, checkoutEnabled: false, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'glass' } }
const guest = (checkoutEnabled: boolean): SupporterEntitlement => ({ state: 'ready', status: 'none', features: [], supportPeriods: 0, checkoutEnabled })
const initialBanner = { mode: 'off', intensity: 35, title: 'Original' } as const
const initialPaint = { wave: 'smooth', sheen: 'sweep' } as const
// The title colour being tried, read from the studio.
const paintShown = (view: { host: HTMLElement }) => view.host.querySelector('[data-preview-finish]')?.getAttribute('data-preview-finish')
/** A saved look that differs from the worn one everywhere: Rose, Still, Afterglow at 30% and Mosaic dome. */
const TERRAZZO: SupporterLook = { finish: 'halo', motion: 'still', backdrop: true, intensity: 30, style: 'afterglow', wallpaper: { key: 'terrazzo', seed: 1, scrim: 40 } }
const withTerrazzo = { extra: { supporterLooks: [TERRAZZO] } }
const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.unstubAllGlobals() })

type Message = { type: string; finish?: string | null; look?: unknown }
/** `onSale`: the card's rule (checkout open to a Twitch account), which the studio follows. */
type Options = { server?: () => unknown; intent?: string; extra?: Record<string, unknown>; local?: Record<string, unknown>; failBannerRead?: boolean; onSale?: boolean }

function stubChrome(opts: Options = {}) {
  const state: Record<string, unknown> = { pulseBanner: initialBanner, supporterPaintStyle: initialPaint, ...opts.extra }
  const fail: { key?: string } = {}
  const listeners = new Set<(changes: Record<string, { newValue: unknown }>, area: string) => void>()
  const change = (items: Record<string, unknown>) => {
    Object.assign(state, items)
    for (const listener of listeners) listener(Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { newValue }])), 'sync')
  }
  const set = vi.fn(async (items: Record<string, unknown>) => {
    if (fail.key && fail.key in items) throw new Error('sync quota')
    change(items)
  })
  // This browser's own settings (Title colour follows the picture).
  const local: Record<string, unknown> = { ...opts.local }
  const changeLocal = (items: Record<string, unknown>, removed: string[] = []) => {
    Object.assign(local, items)
    for (const key of removed) delete local[key]
    const changes = { ...Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { newValue }])), ...Object.fromEntries(removed.map(key => [key, { newValue: undefined }])) }
    if (holding.on) { held.push(changes); return }
    for (const listener of listeners) listener(changes, 'local')
  }
  // Chrome tells pages about a change a little later: `holding` keeps those notices back until `release`.
  const holding = { on: false }
  const held: Array<Record<string, { newValue: unknown }>> = []
  const release = () => { holding.on = false; for (const changes of held.splice(0)) for (const listener of listeners) listener(changes, 'local') }
  let intent = opts.intent ?? null
  const send = vi.fn(async (message: Message) => {
    if (message.type === 'SUPPORTER_COSMETICS') return opts.server ? opts.server() : { type: message.type, ok: true }
    if (message.finish !== undefined) intent = message.finish
    return { type: 'SUPPORTER_FINISH_INTENT', finish: intent, ...(intent ? { setAt: Date.now() } : {}) }
  })
  vi.stubGlobal('chrome', { runtime: { id: 'test-extension', sendMessage: send }, storage: {
    sync: { get: async (key: string) => {
      if (opts.failBannerRead && key === 'pulseBanner') throw new Error('offline')
      return { [key]: state[key] }
    }, set },
    local: {
      get: async (keys: string | string[]) => Object.fromEntries([keys].flat().filter(key => key in local).map(key => [key, local[key]])),
      set: async (items: Record<string, unknown>) => changeLocal(items),
      remove: async (keys: string | string[]) => changeLocal({}, [keys].flat()),
    },
    onChanged: { addListener: (listener: never) => listeners.add(listener), removeListener: (listener: never) => listeners.delete(listener) },
  } })
  return { state, local, changeLocal, holding, release, fail, set, send, change, intent: () => intent }
}

async function mount(entitlement: SupporterEntitlement, opts: Options = {}) {
  const store = stubChrome(opts)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  cleanups.push(() => { act(() => root.unmount()); host.remove() })
  await act(async () => root.render(<SupporterCosmeticControls entitlement={entitlement} onSale={opts.onSale} tenure="new" />))
  const button = (name: string) => [...host.querySelectorAll('button')].find(item => item.textContent === name)
  return { ...store, host, button,
    click: async (selector: string) => {
      // A wallpaper hidden by the family tab that is open shows again under All (Browsing ★A, 22 Dec), as a person would do.
      if (/wallpaper-[a-z0-9]+"/.test(selector) && !host.querySelector(selector)) await act(async () => host.querySelector<HTMLElement>('[role="tab"][data-family="all"]')!.click())
      await act(async () => host.querySelector<HTMLElement>(selector)!.click())
    },
    /** Fine-tune holds the picture's own row, Motion, Cards, Title colour and Header light; it is closed until asked for. */
    fineTune: async () => { await act(async () => host.querySelector<HTMLButtonElement>('.pulse-supporter-fine-toggle')!.click()) },
    checked: (value: string) => host.querySelector<HTMLInputElement>(`input[value="${value}"]`)?.checked,
    wearing: () => host.querySelector<HTMLElement>('.pulse-wallpaper-preview'),
    press: async (name: string) => { await act(async () => button(name)!.click()) },
    notice: () => host.querySelector('.pulse-supporter-save-status')?.textContent,
    cosmeticsSaves: () => store.send.mock.calls.filter(([message]) => message.type === 'SUPPORTER_COSMETICS'),
  }
}

describe('the picture', () => {
  it('lets a Supporter try one in the preview, and keeps it in this profile on Use on Twitch', async () => {
    const view = await mount(active, { local: { pulseWallpaperPaintFollows: false } })
    await view.fineTune()
    expect(view.checked('wallpaper-none')).toBe(true)
    await view.click('input[value="wallpaper-aurora"]')
    expect(view.set).not.toHaveBeenCalled()
    expect(view.wearing()?.dataset.supporterWallpaper).toBe('aurora')
    await view.press('Shuffle')
    await view.press('Use on Twitch')
    // The title colour did not change, so the server is not asked.
    expect(view.cosmeticsSaves()).toHaveLength(0)
    expect(view.state.pulseWallpaper).toEqual({ key: 'aurora', seed: 19, scrim: 40 })
    expect(view.button('Use on Twitch')).toBeUndefined()
    expect(view.button('On Twitch now')).toBeDefined()
    expect(view.notice()).toBe('Your look is on your Twitch panel.')
    expect(view.checked('wallpaper-aurora')).toBe(true)
  })

  it('drops a picture being tried on Revert', async () => {
    const view = await mount(active, { extra: { pulseWallpaper: { key: 'planet', seed: 4, scrim: 70 } } })
    expect(view.checked('wallpaper-planet')).toBe(true)
    expect(view.wearing()?.dataset.supporterWallpaper).toBe('planet')
    await view.fineTune()
    await view.click('input[value="wallpaper-none"]')
    // None takes the picture off the preview: nothing is drawn behind the panel, never the tried-on one.
    expect(view.wearing()?.hasAttribute('data-supporter-wallpaper')).toBe(false)
    expect(view.wearing()?.querySelector('canvas.pulse-wallpaper-preview-art')).toBeNull()
    await view.press('Revert')
    expect(view.wearing()?.dataset.supporterWallpaper).toBe('planet')
    expect(view.wearing()?.querySelector('canvas.pulse-wallpaper-preview-art')).not.toBeNull()
    expect(view.set).not.toHaveBeenCalled()
  })

  it('lets everyone else try one in the preview, says it stays here, and saves nothing', async () => {
    const view = await mount(guest(false), { extra: { pulseWallpaper: { key: 'planet', seed: 4, scrim: 70 } } })
    // A wallpaper left from an ended membership is not worn or shown as chosen: the start look's Swirling stars is.
    expect(view.wearing()?.dataset.supporterWallpaper).toBe('swirl')
    expect(view.checked('wallpaper-planet')).not.toBe(true)
    await view.click('input[value="wallpaper-aurora"]')
    expect(view.wearing()?.dataset.supporterWallpaper).toBe('aurora')
    expect(view.host.querySelector('[data-supporter-preview]')?.getAttribute('data-supporter-preview')).toBe('trying')
    expect(view.button('Use on Twitch')).toBeUndefined()
    expect(view.set).not.toHaveBeenCalled()
    // One line says a try stays here, and nothing reaches this browser's Twitch panel (A1).
    expect(TRYING_HERE_ONLY).toBe("Only here. Your Twitch panel doesn't change.")
    expect([...view.host.querySelectorAll('.pulse-supporter-use [role="status"]')].map(line => line.textContent)).toEqual([TRYING_HERE_ONLY, ''])
    expect(view.local.pulseWallpaperTrial).toBeUndefined()
    // Every picture is open to try: no locks (27 Dec).
    expect(view.host.querySelectorAll('.pulse-wallpaper-grid .pulse-wallpaper-pic')).toHaveLength(25)
    expect(view.host.querySelector('.pulse-supporter-lock, .pulse-supporter-lock-note')).toBeNull()
  })

  it('beside the panel, hands each look to the panel with no sample of its own, and Use on Twitch still saves', async () => {
    window.location.hash = '#beside:abc123'
    onTestFinished(() => { window.location.hash = '' })
    const view = await mount(active, { local: { pulseWallpaperPaintFollows: false } })
    expect(view.wearing()).toBeNull()
    expect(view.local.pulseWallpaperTrial).toMatchObject({ owner: 'abc123', key: null })
    await view.click('input[value="wallpaper-aurora"]')
    expect(view.local.pulseWallpaperTrial).toMatchObject({ owner: 'abc123', key: 'aurora' })
    expect(view.set).not.toHaveBeenCalled()
    expect(view.host.querySelector('.pulse-supporter-use-bar b')?.textContent).toMatch(/\S/)
    await view.press('Use on Twitch')
    expect(view.state.pulseWallpaper).toMatchObject({ key: 'aurora' })
  })

  it('shades the preview\'s cards as the panel\'s, following Card darkness', async () => {
    const view = await mount(active, { extra: { pulseWallpaper: { key: 'aurora', seed: 1, scrim: 78 } } })
    expect(view.wearing()?.style.getPropertyValue('--pulse-scrim')).toBe('0.78')
    await view.fineTune()
    const range = view.host.querySelector<HTMLInputElement>('label.pulse-wallpaper-shade input[type="range"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(range, '90')
      range.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(view.wearing()?.style.getPropertyValue('--pulse-scrim')).toBe('0.9')
  })

  it('tries the title colour a picture looks best in, and Use on Twitch saves it; a colour picked by hand stays', async () => {
    const view = await mount(active)
    await view.click('input[value="wallpaper-planet"]')
    expect(paintShown(view)).toBe('etched')
    await view.press('Use on Twitch')
    expect(view.cosmeticsSaves()).toEqual([[{ type: 'SUPPORTER_COSMETICS', enabled: true, finish: 'etched' }]])
    expect(view.state.pulseWallpaper).toMatchObject({ key: 'planet' })
    // A picture that looks best with a plain title tries Plain.
    await view.click('input[value="wallpaper-milky"]')
    expect(paintShown(view)).toBe('default')
    // Rose picked by hand: the next picture leaves it.
    await view.fineTune()
    await view.click('input[name="supporter-title-colour"][value="halo"]')
    await view.click('input[value="wallpaper-planet"]')
    expect(paintShown(view)).toBe('halo')

    // The switch turned off in an earlier build still holds.
    const kept = await mount(active, { local: { pulseWallpaperPaintFollows: false } })
    await kept.click('input[value="wallpaper-planet"]')
    expect(paintShown(kept)).toBe('glass')
  })
})

describe('Use on Twitch', () => {
  it('keeps motion and header light retryable when the server saved the title colour but this profile could not', async () => {
    const view = await mount(active, withTerrazzo)
    view.fail.key = 'pulseBanner'
    await view.click('input[value="look-Mosaic dome"]')
    await view.press('Use on Twitch')
    expect(view.cosmeticsSaves()).toEqual([[{ type: 'SUPPORTER_COSMETICS', enabled: true, finish: 'halo' }]])
    // One write for both keys: nothing half-applied.
    expect(view.state.supporterPaintStyle).toEqual(initialPaint)
    expect(view.state.pulseBanner).toEqual(initialBanner)
    expect(view.state.pulseWallpaper).toBeUndefined()
    expect(view.notice()).toBe('Your title colour saved, but the rest of your look did not. Please try again.')
    expect(view.host.querySelector('.pulse-supporter-save-status')?.classList.contains('pulse-visually-hidden')).toBe(false)
    // Rose is worn now with the old Calm and no header light, so the saved look is not marked as on Twitch.
    expect(view.host.querySelector('[data-chip="equipped"]')).toBeNull()
    // The draft keeps the look's Still, 30% Afterglow and Mosaic dome to retry.
    expect(view.checked('look-Mosaic dome')).toBe(true)
    expect(view.button('Use on Twitch')).toBeDefined()
    await view.fineTune()
    expect(view.checked('motion-still')).toBe(true)
    view.fail.key = undefined
    await view.press('Use on Twitch')
    expect(view.cosmeticsSaves()).toHaveLength(1)
    expect(view.state.supporterPaintStyle).toEqual({ wave: 'smooth', sheen: 'none' })
    // The look wears Afterglow, which Still motion never stills.
    expect(view.state.pulseBanner).toEqual({ mode: 'afterglow', intensity: 30, title: 'Original' })
    expect(view.state.pulseWallpaper).toEqual({ key: 'terrazzo', seed: 1, scrim: 40 })
    expect(view.notice()).toBe('Your look is on your Twitch panel.')
    expect(view.host.querySelector('[data-chip="equipped"]')?.closest('label')?.querySelector('input')?.value).toBe('look-Mosaic dome')
    expect(view.button('On Twitch now')).toBeDefined()
  })

  it('keeps a failed motion-only save retryable instead of showing it as saved', async () => {
    const view = await mount(active)
    await view.fineTune()
    view.fail.key = 'supporterPaintStyle'
    await view.click('input[value="motion-still"]')
    await view.press('Use on Twitch')
    expect(view.state.supporterPaintStyle).toEqual(initialPaint)
    expect(view.notice()).toBe('Could not save. Please try again.')
    expect(view.button('Use on Twitch')).toBeDefined()
    expect(view.checked('motion-still')).toBe(true)
  })

  it('leaves this profile untouched when the server refuses a changed title colour', async () => {
    const view = await mount(active, { ...withTerrazzo, server: () => ({ type: 'SUPPORTER_COSMETICS', ok: false }) })
    await view.click('input[value="look-Mosaic dome"]')
    await view.press('Use on Twitch')
    expect(view.set).not.toHaveBeenCalled()
    expect(view.notice()).toContain('Could not save')
    expect(view.button('Use on Twitch')).toBeDefined()
  })

  it('keeps a panel title renamed in another window while the server saves', async () => {
    let finishServer!: (value: unknown) => void
    const view = await mount(active, { ...withTerrazzo, server: () => new Promise(resolve => { finishServer = resolve }) })
    await view.click('input[value="look-Mosaic dome"]')
    await view.press('Use on Twitch')
    await act(async () => view.change({ pulseBanner: { ...initialBanner, title: 'Renamed elsewhere' } }))
    await act(async () => finishServer({ type: 'SUPPORTER_COSMETICS', ok: true }))
    expect(view.state.pulseBanner).toEqual({ mode: 'afterglow', intensity: 30, title: 'Renamed elsewhere' })
  })

  it('preserves a saved Still header when changing motion after toggling the light twice', async () => {
    const pulseBanner = { mode: 'still', intensity: 45, title: 'Original' }
    const view = await mount(active, { extra: { pulseBanner } })
    await view.fineTune()
    const toggle = '.pulse-supporter-backdrop input[type="checkbox"]'
    await view.click(toggle)
    expect(view.host.querySelector('.pulse-supporter-intensity')).toBeNull()
    await view.click(toggle)
    await view.click('input[value="motion-drift"]')
    await view.press('Use on Twitch')
    expect(view.state.pulseBanner).toEqual(pulseBanner)
  })

  it('keeps an older wave and sheen, and reads a retired style as Afterglow', async () => {
    const legacy = { wave: 'ripple', sheen: 'glint' }
    const view = await mount(active, { extra: { supporterPaintStyle: legacy } })
    await view.fineTune()
    await view.click('.pulse-supporter-backdrop input[type="checkbox"]')
    await view.press('Use on Twitch')
    expect(view.state.supporterPaintStyle).toEqual(legacy)
    expect(view.state.pulseBanner).toEqual({ mode: 'afterglow', intensity: 35, title: 'Original' })
    // Emote rain, saved by a build before 8 Dec, now draws as Afterglow.
    const retired = await mount(active, { extra: { supporterPaintStyle: { wave: 'ripple', sheen: 'none' }, pulseBanner: { ...initialBanner, mode: 'rain' } } })
    await retired.fineTune()
    expect(retired.host.querySelector<HTMLInputElement>('.pulse-supporter-backdrop input[type="checkbox"]')?.checked).toBe(true)
    expect(retired.button('On Twitch now')).toBeDefined()
  })

  it('gives every saved look its own name and identity', async () => {
    const wallpaper = { key: 'aurora', seed: 1, scrim: 40 }
    const looks = [
      ...[40, 45].map(intensity => ({ finish: 'glass', motion: 'shimmer', backdrop: true, intensity, wallpaper })),
      { finish: 'etched', motion: 'still', backdrop: false, intensity: 35 },
    ]
    const view = await mount(active, { extra: { supporterLooks: looks } })
    const inputs = [...view.host.querySelectorAll<HTMLInputElement>('.pulse-supporter-saved-look input')]
    // Named by its picture, numbered when two share one; an older look without a picture by its title colour.
    expect(inputs.map(input => input.value)).toEqual(['look-Aurora', 'look-Aurora 2', 'look-Gold title'])
    expect([...view.host.querySelectorAll('.pulse-supporter-look-remove')].map(button => button.getAttribute('aria-label')))
      .toEqual(['Remove Aurora from your looks', 'Remove Aurora 2 from your looks', 'Remove Gold title from your looks'])
  })

  it('saves the picture with a look, names it by that picture, and an older look keeps the one worn', async () => {
    const older = { finish: 'etched', motion: 'still', backdrop: false, intensity: 35 }
    const view = await mount(active, { extra: { pulseWallpaper: { key: 'planet', seed: 4, scrim: 70 }, supporterLooks: [older] } })
    // The older look has no picture: its tile draws the one worn now.
    const olderInput = view.host.querySelector<HTMLInputElement>('.pulse-supporter-saved-look input')!
    expect(olderInput.value).toBe('look-Gold title')
    expect(olderInput.closest('label')?.querySelector('.pulse-wallpaper-pic-art canvas')).not.toBeNull()
    // A cyan title and Lively over Ringed planet at 70%: Save look keeps the picture with it.
    await view.fineTune()
    await view.click('input[value="motion-drift"]')
    await view.press('Save look')
    expect(view.state.supporterLooks).toEqual([older, { finish: 'glass', motion: 'drift', backdrop: false, intensity: 35, wallpaper: { key: 'planet', seed: 4, scrim: 70 } }])
    expect(view.notice()).toBe('Saved Ringed planet to your looks, above the pictures.')
    // Picking the older look keeps Ringed planet; picking the new one brings it back after Off.
    await act(async () => olderInput.click())
    expect(view.checked('wallpaper-planet')).toBe(true)
    expect(paintShown(view)).toBe('etched')
    await view.click('input[value="wallpaper-none"]')
    await view.click('input[value="look-Ringed planet"]')
    expect(view.checked('wallpaper-planet')).toBe(true)
    expect(paintShown(view)).toBe('glass')
    expect(view.checked('motion-drift')).toBe(true)
  })

  it('keeps every look saved by the older page: the four-look limit says what to do, and Remove frees a place', async () => {
    const looks = ['aurora', 'planet', 'milky', 'swirl'].map(key => ({ ...TERRAZZO, wallpaper: { key, seed: 1, scrim: 40 } }))
    const view = await mount(active, { extra: { supporterLooks: looks } })
    expect(view.host.querySelectorAll('.pulse-supporter-saved-look')).toHaveLength(4)
    await view.fineTune()
    expect(view.button('Save look')).toBeUndefined()
    expect(view.host.textContent).toContain('You can keep 4 looks. Remove one to save this one.')
    await view.click('[aria-label="Remove Aurora from your looks"]')
    expect(view.state.supporterLooks).toHaveLength(3)
    expect(view.notice()).toBe('Removed Aurora from your looks.')
    expect(view.button('Save look')).toBeDefined()
    // Focus goes to the first look left, not to the body.
    expect(document.activeElement).toBe(view.host.querySelector('input[name="supporter-look"]'))
  })
})

describe('choosing a look before Supporter starts', () => {
  it.each([
    ['a server without Supporter', { state: 'unavailable', reason: 'not_deployed' } as SupporterEntitlement],
    ['a membership read that failed', { state: 'error' } as SupporterEntitlement],
    ['closed checkout', guest(false)],
    ['an older server that does not say whether checkout is open', { state: 'ready', status: 'none', features: [], supportPeriods: 0 } as SupporterEntitlement],
    // As on the card: open checkout is not on sale to an account that is not a Twitch account.
    ['open checkout for an email account', { ...guest(true), accountKind: 'email' } as SupporterEntitlement],
  ])('offers only a try-on on %s', async (_label, entitlement) => {
    const view = await mount(entitlement)
    expect(view.button('Use this look when Supporter starts')).toBeUndefined()
    await view.click('input[value="wallpaper-aurora"]')
    expect(view.host.textContent).toContain(TRYING_HERE_ONLY)
    expect(view.host.textContent).not.toContain('Preview is free. Choose a look now')
    expect(view.send.mock.calls.filter(([message]) => message.finish !== undefined)).toHaveLength(0)
    expect(view.set).not.toHaveBeenCalled()
  })

  it('carries the whole look with the choice, even when this profile could not read its backdrop', async () => {
    const view = await mount(guest(true), { failBannerRead: true, onSale: true })
    await view.fineTune()
    await view.click('input[value="halo"]')
    await view.click('input[value="motion-still"]')
    await view.press('Use this look when Supporter starts')
    expect(view.send).toHaveBeenLastCalledWith({ type: 'SUPPORTER_FINISH_INTENT', finish: 'halo', look: { motion: 'still', backdrop: true, intensity: 35, style: 'afterglow' } })
    expect(view.set).not.toHaveBeenCalled()
  })

  it.each([['Clear choice', true], ['Remove', false]])('%s leaves this profile as it was before the choice', async (control, open) => {
    const chosen = await mount(guest(true), { onSale: true })
    await chosen.fineTune()
    await chosen.click('input[value="halo"]')
    await chosen.press('Use this look when Supporter starts')
    const view = open ? chosen : await mount(guest(false), { intent: chosen.intent() ?? undefined })
    await view.press(control)
    expect(view.intent()).toBeNull()
    expect(chosen.set).not.toHaveBeenCalled()
    expect(view.set).not.toHaveBeenCalled()
    expect(view.state.pulseBanner).toEqual(initialBanner)
    expect(view.state.supporterPaintStyle).toEqual(initialPaint)
  })
})

describe('Fine-tune', () => {
  const parts = (view: Awaited<ReturnType<typeof mount>>) => [...view.host.querySelectorAll('.pulse-supporter-look fieldset > legend')].map(part => part.firstChild?.textContent)

  it('keeps the finer controls out of the page until asked for, and has no tabs of its own', async () => {
    const view = await mount(active)
    const toggle = view.host.querySelector<HTMLButtonElement>('.pulse-supporter-fine-toggle')!
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(view.host.querySelector('input[name="supporter-motion"], input[name="supporter-title-colour"], .pulse-supporter-islands, .pulse-supporter-backdrop')).toBeNull()
    await view.fineTune()
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)?.classList.contains('pulse-supporter-look')).toBe(true)
    // No wallpaper on, so no Cards row: there is nothing to darken.
    expect(parts(view)).toEqual(['Picture', 'Motion', 'Title colour'])
    expect(view.host.querySelector('.pulse-supporter-backdrop')).not.toBeNull()
    // The one tab list is the picture grid's family filter (Browsing ★A, 22 Dec).
    expect(view.host.querySelector('[role="tab"]:not(.pulse-wallpaper-tab), [role="tabpanel"]:not(.pulse-wallpaper-grid)')).toBeNull()
    await view.fineTune()
    expect(view.host.querySelector('.pulse-supporter-look')).toBeNull()
  })

  it('draws a look only once one is saved: the page suggests none of its own', async () => {
    const none = await mount(guest(false))
    expect(none.host.querySelector('[data-supporter-tiles="looks"], input[name="supporter-look"]')).toBeNull()
    const some = await mount(guest(false), withTerrazzo)
    const tiles = [...some.host.querySelectorAll('[data-supporter-tiles="looks"] .pulse-supporter-look-tile')]
    expect(tiles.map(tile => tile.querySelector('input')?.value)).toEqual(['look-Mosaic dome'])
    expect(tiles[0]!.querySelector('.pulse-wallpaper-pic-art canvas')).not.toBeNull()
  })

  it('Motion sets the title and a moving wallpaper together, and a stored split shows until one is picked', async () => {
    // A look saved apart earlier: the title moves (Calm) while Rain shows its still frame.
    const view = await mount(active, { extra: { pulseWallpaper: { key: 'rain', seed: 2, scrim: 60, still: true } } })
    await view.fineTune()
    const motion = () => view.host.querySelector<HTMLElement>('[data-supporter-motion]')!
    expect(motion().querySelector('input:checked')).toBeNull()
    expect(motion().querySelector('.pulse-supporter-row-hint')?.textContent).toContain('Set apart earlier')
    await view.click('input[value="motion-still"]')
    expect(motion().querySelector<HTMLInputElement>('input[value="motion-still"]')?.checked).toBe(true)
    await view.click('input[value="motion-drift"]')
    await view.press('Use on Twitch')
    // Lively moves the title's colours (drift) and lets Rain follow chat: its still frame goes.
    expect(view.state.supporterPaintStyle).toEqual({ wave: 'aurora', sheen: 'glint' })
    expect(view.state.pulseWallpaper).toEqual({ key: 'rain', seed: 2, scrim: 60 })
  })
})
