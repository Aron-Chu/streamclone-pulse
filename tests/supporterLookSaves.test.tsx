// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SupporterCosmeticControls, TRYING_HERE_ONLY } from '../src/options/SupporterCosmeticControls.tsx'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'
import { wallpaperApi } from '../src/supporter/wallpaper/index.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// How Equip look and the pre-purchase choice reach this profile's settings
// when a save fails partway, another window writes meanwhile, or membership
// cannot be confirmed.
const active: SupporterEntitlement = { state: 'ready', status: 'active', supportPeriods: 1, checkoutEnabled: false, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'glass' } }
const guest = (checkoutEnabled: boolean): SupporterEntitlement => ({ state: 'ready', status: 'none', features: [], supportPeriods: 0, checkoutEnabled })
const initialBanner = { mode: 'off', intensity: 35, title: 'Original' } as const
const initialPaint = { wave: 'smooth', sheen: 'sweep' } as const
const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.unstubAllGlobals() })

type Message = { type: string; finish?: string | null; look?: unknown }
/** `onSale`: the card's rule (checkout open to a Twitch account), which Your look follows. */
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
  // This browser's own settings (Paint follows).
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
      // A wallpaper's tile shows on its own shelf (Moving opens first): open that shelf first, as a person would.
      const key = /wallpaper-([a-z0-9]+)"/.exec(selector)?.[1]
      const shelf = key && !host.querySelector(selector) ? wallpaperApi.recipes().find(recipe => recipe.key === key)?.shelf : undefined
      if (shelf) await act(async () => host.querySelector<HTMLElement>(`input[value="shelf-${shelf}"]`)!.click())
      await act(async () => host.querySelector<HTMLElement>(selector)!.click())
    },
    press: async (name: string) => { await act(async () => button(name)!.click()) },
    notice: () => host.querySelector('.pulse-supporter-save-status')?.textContent,
    cosmeticsSaves: () => store.send.mock.calls.filter(([message]) => message.type === 'SUPPORTER_COSMETICS'),
  }
}

describe('Wallpaper', () => {
  // The banner is the sample (A, 1 Dec): it wears the wallpaper being tried, with the small panel in the look at its right.
  const stage = (view: Awaited<ReturnType<typeof mount>>) => view.host.querySelector<HTMLElement>('.pulse-supporter-card')
  const art = (view: Awaited<ReturnType<typeof mount>>) => view.host.querySelector('.pulse-supporter-card > .pulse-supporter-stage-art [role="img"]')

  it('lets a Supporter try one in the preview, and keeps it in this profile on Equip look', async () => {
    const view = await mount(active)
    expect(view.host.querySelector('button[value="wallpaper-off"]')?.getAttribute('aria-pressed')).toBe('true')
    await view.click('input[value="wallpaper-aurora"]')
    expect(view.set).not.toHaveBeenCalled()
    expect(stage(view)?.dataset.supporterWallpaper).toBe('aurora')
    expect(art(view)?.getAttribute('aria-label')).toContain('the Aurora wallpaper')
    await view.press('Shuffle')
    await view.press('Equip look')
    // The paint did not change, so the server is not asked.
    expect(view.cosmeticsSaves()).toHaveLength(0)
    expect(view.state.pulseWallpaper).toEqual({ key: 'aurora', seed: 19, scrim: 40 })
    expect(view.button('Equip look')).toBeUndefined()
    expect(view.host.querySelector<HTMLInputElement>('input[value="wallpaper-aurora"]')?.checked).toBe(true)
  })

  it('drops a wallpaper being tried on Revert', async () => {
    const view = await mount(active, { extra: { pulseWallpaper: { key: 'planet', seed: 4, scrim: 70 } } })
    expect(view.host.querySelector<HTMLInputElement>('input[value="wallpaper-planet"]')?.checked).toBe(true)
    expect(stage(view)?.dataset.supporterWallpaper).toBe('planet')
    await view.click('button[value="wallpaper-off"]')
    // Off takes the wallpaper off the sample: nothing is drawn behind the look, never the tried-on one.
    expect(art(view)).toBeNull()
    expect(stage(view)?.hasAttribute('data-supporter-wallpaper')).toBe(false)
    await view.press('Revert')
    expect(stage(view)?.dataset.supporterWallpaper).toBe('planet')
    expect(art(view)?.getAttribute('aria-label')).toContain('the Ringed planet wallpaper')
    expect(view.set).not.toHaveBeenCalled()
  })

  it('lets everyone else try one in the preview, and saves nothing', async () => {
    const view = await mount(guest(false), { extra: { pulseWallpaper: { key: 'planet', seed: 4, scrim: 70 } } })
    // A wallpaper left from an ended membership is not worn or shown as chosen: the banner's Swirling stars is.
    expect(stage(view)?.dataset.supporterWallpaper).toBe('swirl')
    expect(view.host.querySelector<HTMLInputElement>('input[value="wallpaper-planet"]')?.checked).not.toBe(true)
    await view.click('input[value="wallpaper-aurora"]')
    expect(stage(view)?.dataset.supporterWallpaper).toBe('aurora')
    expect(view.button('Equip look')).toBeUndefined()
    expect(view.set).not.toHaveBeenCalled()
    // The paragraph under the tiles is gone (A, 1 Dec); the Trying line says a try stays here.
    expect(view.host.querySelector('.pulse-wallpaper-library')?.textContent).not.toContain('Try any here')
    expect(view.host.querySelector('.pulse-supporter-trying')?.textContent).toContain(TRYING_HERE_ONLY)
    // Trying is only here (A1): nothing reaches this browser's Twitch panel.
    expect(view.local.pulseWallpaperTrial).toBeUndefined()
    expect(view.host.querySelector('[data-wallpaper-trial]')).toBeNull()
  })

  it('names the wallpaper and its card shade on the sample, and shades the panel to match', async () => {
    const view = await mount(active, { extra: { pulseWallpaper: { key: 'aurora', seed: 1, scrim: 78 } } })
    expect(art(view)?.getAttribute('aria-label')).toBe('Preview of your Pulse panel over the Aurora wallpaper, its cards shaded at least 78%')
    expect(stage(view)?.style.getPropertyValue('--pulse-scrim')).toBe('0.78')
    const range = view.host.querySelector<HTMLInputElement>('label.pulse-wallpaper-shade input[type="range"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(range, '90')
      range.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(art(view)?.getAttribute('aria-label')).toBe('Preview of your Pulse panel over the Aurora wallpaper, its cards shaded at least 90%')
    expect(stage(view)?.style.getPropertyValue('--pulse-scrim')).toBe('0.9')
  })

  it('marks every wallpaper with a lock for everyone else, and still tries one on click; a Supporter sees no locks', async () => {
    const view = await mount(guest(false))
    expect(view.host.querySelector('.pulse-supporter-lock-note')?.textContent).toBe('Supporter looks. Click any to try it here.')
    const tiles = [...view.host.querySelectorAll('.pulse-wallpaper-grid .pulse-supporter-wallpaper-thumb')].filter(tile => tile.querySelector('input'))
    expect(tiles.length).toBeGreaterThan(0)
    expect(tiles.every(tile => tile.querySelector('.pulse-supporter-lock[aria-hidden="true"]'))).toBe(true)
    await view.click('input[value="wallpaper-aurora"]')
    expect(stage(view)?.dataset.supporterWallpaper).toBe('aurora')
    const member = await mount(active)
    expect(member.host.querySelector('.pulse-supporter-lock, .pulse-supporter-lock-note')).toBeNull()
  })

  it('tries the Paint a wallpaper looks best in, and Equip look saves it; with the switch off the Paint stays', async () => {
    const view = await mount(active)
    expect(view.host.querySelector<HTMLInputElement>('.pulse-wallpaper-follows input')?.checked).toBe(true)
    await view.click('input[value="wallpaper-planet"]')
    expect(view.host.querySelector<HTMLInputElement>('input[value="finish-etched"]')?.checked).toBe(true)
    await view.press('Equip look')
    expect(view.cosmeticsSaves()).toEqual([[{ type: 'SUPPORTER_COSMETICS', enabled: true, finish: 'etched' }]])
    expect(view.state.pulseWallpaper).toMatchObject({ key: 'planet' })
    // A wallpaper that looks best with no Paint tries Default.
    await view.click('input[value="wallpaper-milky"]')
    expect(view.host.querySelector<HTMLInputElement>('input[value="finish-default"]')?.checked).toBe(true)

    const kept = await mount(active, { local: { pulseWallpaperPaintFollows: false } })
    expect(kept.host.querySelector<HTMLInputElement>('.pulse-wallpaper-follows input')?.checked).toBe(false)
    await kept.click('input[value="wallpaper-planet"]')
    expect(kept.host.querySelector<HTMLInputElement>('input[value="finish-glass"]')?.checked).toBe(true)
  })

  describe('the Trying line', () => {
    const bar = (view: Awaited<ReturnType<typeof mount>>) => view.host.querySelector<HTMLElement>('.pulse-supporter-trying')

    it('sits under the banner once a non-Supporter tries something: what is being tried, that it is only here, and Reset', async () => {
      const view = await mount(guest(false))
      // Nothing tried yet: no line, and no Try on my panel anywhere (A1, 30 Nov).
      expect(bar(view)).toBeNull()
      expect(view.button('Try on my panel')).toBeUndefined()
      await view.click('input[value="wallpaper-aurora"]')
      const shown = bar(view)!
      expect(shown.getAttribute('role')).toBe('status')
      // Between the banner and the library (A, 1 Dec).
      expect(shown.previousElementSibling?.classList.contains('pulse-supporter-card')).toBe(true)
      expect(shown.nextElementSibling?.classList.contains('pulse-supporter-studio')).toBe(true)
      // Aurora brings its own paint: that paint is part of the wallpaper, so the line names just the wallpaper.
      expect(shown.querySelector('.pulse-supporter-trying-text b')?.textContent).toBe('Trying Aurora')
      expect(shown.querySelector('.pulse-supporter-trying-text span')?.textContent).toBe(TRYING_HERE_ONLY)
      expect(TRYING_HERE_ONLY).toBe("Only here. Your Twitch panel doesn't change.")
      // The name is cut to one line; its whole text stays in the DOM and in its title.
      const name = shown.querySelector<HTMLElement>('.pulse-supporter-trying-text b')!
      expect(name.title).toBe(name.textContent)
      expect([...shown.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Reset'])
      expect(shown.querySelector('.pulse-paint, canvas')).toBeNull()
      expect(view.host.querySelector('.pulse-supporter-trybar, .pulse-wallpaper-try, [data-wallpaper-trial]')).toBeNull()
      // Nothing reaches this browser's Twitch panel.
      expect(view.local.pulseWallpaperTrial).toBeUndefined()
    })

    it('shows for a look or header style too', async () => {
      const view = await mount(guest(false))
      await view.click('input[value="style-off"]')
      expect(bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent).toBe('Trying Header style off')
      expect(bar(view)?.querySelector('.pulse-supporter-trying-text span')?.textContent).toBe(TRYING_HERE_ONLY)
    })

    it('names only what is being tried, by its own label', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      const view = await mount(guest(false))
      // The banner starts on Emote rain (A, 1 Dec), so Afterglow is the header style tried here.
      await view.click('input[value="style-afterglow"]')
      expect(name(view)).toBe('Trying Afterglow header')
      await view.click('input[value="finish-etched"]')
      expect(name(view)).toBe('Trying Etched · Afterglow header')
      await view.click('input[value="motion-drift"]')
      expect(name(view)).toBe('Trying Etched · Drift motion · Afterglow header')
      await view.click('input[value="look-Quiet"]')
      expect(name(view)).toBe('Trying Quiet')
      await view.click('input[value="wallpaper-aurora"]')
      expect(name(view)).toMatch(/^Trying Aurora( · |$)/)
      expect(name(view)).not.toContain('Signal')
    })

    it('a wallpaper reads as just its name; a different paint picked after it is named too', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      const view = await mount(guest(false))
      await view.click('input[value="wallpaper-aurora"]')
      expect(name(view)).toBe('Trying Aurora')
      await view.click('input[value="finish-etched"]')
      expect(name(view)).toBe('Trying Aurora · Etched')
    })

    it('names a paint picked by hand before the wallpaper, even when it is that wallpaper\'s own paint', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      // Paint follows the wallpaper off: Etched picked by hand stays named after Ringed planet, whose own paint is Etched too.
      const view = await mount(guest(false))
      await view.click('#supporter-wallpaper-paint-follows')
      await view.click('input[value="finish-etched"]')
      expect(name(view)).toBe('Trying Etched')
      await view.click('input[value="wallpaper-planet"]')
      expect(name(view)).toBe('Trying Ringed planet · Etched')
    })

    it('Back brings a paint picked by hand back named, and a wallpaper\'s own paint back as part of it', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      // Ringed planet, then Etched picked by hand (Glass first, so the pick is a real change), then Aurora: Back returns Ringed planet with the Etched picked by hand.
      const view = await mount(guest(false))
      await view.click('input[value="wallpaper-planet"]')
      expect(name(view)).toBe('Trying Ringed planet')
      await view.click('input[value="finish-glass"]')
      await view.click('input[value="finish-etched"]')
      expect(name(view)).toBe('Trying Ringed planet · Etched')
      await view.click('input[value="wallpaper-aurora"]')
      expect(name(view)).toBe('Trying Aurora')
      await view.press('Back')
      expect(name(view)).toBe('Trying Ringed planet · Etched')
      // Aurora again, then Ringed planet: Back returns Aurora in its own paint, so the line names just Aurora.
      await view.click('input[value="wallpaper-aurora"]')
      await view.click('input[value="wallpaper-planet"]')
      expect(name(view)).toBe('Trying Ringed planet')
      await view.press('Back')
      expect(name(view)).toBe('Trying Aurora')
    })

    it('names a paint picked by hand after the wallpaper when Paint follows the wallpaper is off', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      // The wallpaper keeps the start paint (Glass); Etched (Ringed planet's own paint) picked by hand is a real change.
      const off = await mount(guest(false))
      await off.click('#supporter-wallpaper-paint-follows')
      await off.click('input[value="wallpaper-planet"]')
      expect(name(off)).toBe('Trying Ringed planet')
      await off.click('input[value="finish-etched"]')
      expect(name(off)).toBe('Trying Ringed planet · Etched')
    })

    it('Reset puts wallpaper, look and header style back to the banner\'s, and moves focus to Looks', async () => {
      const view = await mount(guest(false))
      await view.click('input[value="wallpaper-aurora"]')
      await view.click('input[value="style-off"]')
      await view.press('Reset')
      expect(bar(view)).toBeNull()
      expect(stage(view)?.dataset.supporterWallpaper).toBe('swirl')
      expect(view.host.querySelector<HTMLInputElement>('input[value="finish-glass"]')?.checked).toBe(true)
      expect(view.host.querySelector<HTMLInputElement>('input[value="style-rain"]')?.checked).toBe(true)
      expect(document.activeElement?.getAttribute('role')).toBe('tab')
      expect(view.set).not.toHaveBeenCalled()
    })

    it('never shows for a Supporter, who keeps a look with Equip look', async () => {
      const view = await mount(active)
      await view.click('input[value="wallpaper-aurora"]')
      expect(bar(view)).toBeNull()
      expect(view.button('Try on my panel')).toBeUndefined()
      expect(view.button('Equip look')).toBeDefined()
    })
  })
})

describe('Equip look', () => {
  it('keeps motion and backdrop retryable when the server saved the paint but this profile could not', async () => {
    const view = await mount(active)
    view.fail.key = 'pulseBanner'
    await view.click('input[value="look-Bloom"]')
    await view.press('Equip look')
    expect(view.cosmeticsSaves()).toEqual([[{ type: 'SUPPORTER_COSMETICS', enabled: true, finish: 'halo' }]])
    // One write for both keys: nothing half-applied.
    expect(view.state.supporterPaintStyle).toEqual(initialPaint)
    expect(view.state.pulseBanner).toEqual(initialBanner)
    expect(view.notice()).toBe('Your paint saved, but the rest of your look did not. Try Equip look again.')
    // Halo is worn now; the draft keeps Still and the 30% Afterglow to retry.
    expect(view.host.querySelector('[data-chip="equipped"]')?.parentElement?.querySelector('input')?.value).toBe('finish-halo')
    expect(view.host.querySelector<HTMLInputElement>('input[value="motion-still"]')?.checked).toBe(true)
    view.fail.key = undefined
    await view.press('Equip look')
    expect(view.cosmeticsSaves()).toHaveLength(1)
    expect(view.state.supporterPaintStyle).toEqual({ wave: 'smooth', sheen: 'none' })
    // Bloom wears Afterglow, which Still motion never stills.
    expect(view.state.pulseBanner).toEqual({ mode: 'afterglow', intensity: 30, title: 'Original' })
    expect(view.notice()).toBe('Equipped: Bloom.')
    expect(view.button('Equip look')).toBeUndefined()
  })

  it('keeps a failed motion-only save retryable instead of showing it as saved', async () => {
    const view = await mount(active)
    view.fail.key = 'supporterPaintStyle'
    await view.click('input[value="motion-still"]')
    await view.press('Equip look')
    expect(view.state.supporterPaintStyle).toEqual(initialPaint)
    expect(view.notice()).toBe('Could not save. Please try again.')
    expect(view.button('Equip look')).toBeDefined()
    expect(view.host.querySelector<HTMLInputElement>('input[value="motion-still"]')?.checked).toBe(true)
  })

  it('leaves this profile untouched when the server refuses a changed paint', async () => {
    const view = await mount(active, { server: () => ({ type: 'SUPPORTER_COSMETICS', ok: false }) })
    await view.click('input[value="look-Bloom"]')
    await view.press('Equip look')
    expect(view.set).not.toHaveBeenCalled()
    expect(view.notice()).toContain('Could not save')
  })

  it('keeps a panel title renamed in another window while the server saves', async () => {
    let finishServer!: (value: unknown) => void
    const view = await mount(active, { server: () => new Promise(resolve => { finishServer = resolve }) })
    await view.click('input[value="look-Bloom"]')
    await view.press('Equip look')
    await act(async () => view.change({ pulseBanner: { ...initialBanner, title: 'Renamed elsewhere' } }))
    await act(async () => finishServer({ type: 'SUPPORTER_COSMETICS', ok: true }))
    expect(view.state.pulseBanner).toEqual({ mode: 'afterglow', intensity: 30, title: 'Renamed elsewhere' })
  })

  it('keeps an older wave and sheen, and previews the backdrop as it moves now', async () => {
    const legacy = { wave: 'ripple', sheen: 'glint' }
    const view = await mount(active, { extra: { supporterPaintStyle: legacy } })
    await view.click('input[value="style-afterglow"]')
    expect(view.host.querySelector('.pulse-supporter-mini-head [data-mode]')?.getAttribute('data-mode')).toBe('afterglow')
    await view.press('Equip look')
    expect(view.state.supporterPaintStyle).toEqual(legacy)
    expect(view.state.pulseBanner).toEqual({ mode: 'afterglow', intensity: 35, title: 'Original' })
    const still = await mount(active, { extra: { supporterPaintStyle: { wave: 'ripple', sheen: 'none' }, pulseBanner: { ...initialBanner, mode: 'rain' } } })
    expect(still.host.querySelector('.pulse-supporter-mini-head [data-mode]')?.getAttribute('data-mode')).toBe('rain')
  })

  it('gives every saved look its own name and identity', async () => {
    const view = await mount(active, { extra: { supporterLooks: [40, 45].map(intensity => ({ finish: 'glass', motion: 'shimmer', backdrop: true, intensity })) } })
    const inputs = [...view.host.querySelectorAll<HTMLInputElement>('.pulse-supporter-saved-look input')]
    expect(inputs.map(input => input.value)).toEqual(['look-Glass · Shimmer · backdrop 40%', 'look-Glass · Shimmer · backdrop 45%'])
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
    expect(view.host.textContent).toContain('Supporter looks. Click any to try it here.')
    expect(view.send.mock.calls.filter(([message]) => message.finish !== undefined)).toHaveLength(0)
    expect(view.set).not.toHaveBeenCalled()
  })

  it('carries the whole look with the choice, even when this profile could not read its backdrop', async () => {
    const view = await mount(guest(true), { failBannerRead: true, onSale: true })
    await view.click('input[value="look-Bloom"]')
    await view.press('Use this look when Supporter starts')
    expect(view.send).toHaveBeenLastCalledWith({ type: 'SUPPORTER_FINISH_INTENT', finish: 'halo', look: { motion: 'still', backdrop: true, intensity: 30, style: 'afterglow' } })
    expect(view.set).not.toHaveBeenCalled()
  })

  it.each([['Clear choice', true], ['Remove', false]])('%s leaves this profile as it was before the choice', async (control, open) => {
    const chosen = await mount(guest(true), { onSale: true })
    await chosen.click('input[value="look-Bloom"]')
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

describe('Your look library', () => {
  // Scoped to Looks: the sample panel (A1) draws Pulse on Twitch's own Chat and Pulse tabs, inert and hidden.
  const tabs = (view: Awaited<ReturnType<typeof mount>>) => [...view.host.querySelectorAll<HTMLButtonElement>('.pulse-supporter-studio [role="tab"]')]
  const shown = (view: Awaited<ReturnType<typeof mount>>) => [...view.host.querySelectorAll<HTMLElement>('.pulse-supporter-studio [role="tabpanel"]')].filter(panel => !panel.hidden).map(panel => panel.getAttribute('aria-labelledby'))
  const key = async (target: HTMLElement, name: string) => { await act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))) }

  it('opens on Wallpaper and moves between its three tabs with the arrow keys, Home and End', async () => {
    const view = await mount(active)
    const [wallpaper, look, style] = tabs(view)
    expect(tabs(view).map(tab => [tab.textContent, tab.tabIndex])).toEqual([['Wallpaper', 0], ['Look & paint', -1], ['Header style', -1]])
    expect(shown(view)).toEqual([wallpaper.id])
    wallpaper.focus()
    await key(wallpaper, 'ArrowRight')
    expect(document.activeElement).toBe(look)
    expect(look.getAttribute('aria-selected')).toBe('true')
    expect(shown(view)).toEqual([look.id])
    await key(look, 'End')
    expect(document.activeElement).toBe(style)
    await key(style, 'ArrowRight')
    expect(document.activeElement).toBe(wallpaper)
    await key(wallpaper, 'ArrowLeft')
    expect(document.activeElement).toBe(style)
    await key(style, 'Home')
    expect(document.activeElement).toBe(wallpaper)
    expect(shown(view)).toEqual([wallpaper.id])
  })

  it('puts looks, the Paint row and Motion in Look & paint, the looks as tiles locked where they need Supporter', async () => {
    const view = await mount(guest(false))
    await act(async () => tabs(view)[1].click())
    const pane = view.host.querySelector<HTMLElement>('.pulse-supporter-studio [role="tabpanel"]:not([hidden])')!
    const tiles = [...pane.querySelectorAll('[data-supporter-tiles="looks"] .pulse-supporter-look-tile')]
    expect(tiles.length).toBeGreaterThan(0)
    // Every tile names its look, and the ones that need Supporter wear a lock.
    expect(tiles.every(tile => tile.querySelector('small')?.textContent)).toBe(true)
    expect(tiles.some(tile => tile.querySelector('.pulse-supporter-lock'))).toBe(true)
    // Paint is one row of swatches; its name and Motion's wear the lock.
    expect(pane.querySelectorAll('[data-supporter-tiles="row"] input[name="supporter-finish"]').length).toBeGreaterThan(1)
    expect([...pane.querySelectorAll('.pulse-supporter-look-row > legend')].map(legend => [legend.textContent, legend.querySelector('.pulse-supporter-lock') !== null])).toEqual([['Paint', true], ['Motion', true]])
    expect(pane.querySelector('[data-supporter-tiles="pairs"]')).toBeNull()
  })
})
