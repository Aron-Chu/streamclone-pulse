// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SupporterCosmeticControls, TRYING_HERE_ONLY } from '../src/options/SupporterCosmeticControls.tsx'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'
import { WALLPAPER_FAMILIES } from '../src/options/SupporterWallpaperField.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// How Equip look and the pre-purchase choice reach this profile's settings
// when a save fails partway, another window writes meanwhile, or membership
// cannot be confirmed.
const active: SupporterEntitlement = { state: 'ready', status: 'active', supportPeriods: 1, checkoutEnabled: false, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'glass' } }
const guest = (checkoutEnabled: boolean): SupporterEntitlement => ({ state: 'ready', status: 'none', features: [], supportPeriods: 0, checkoutEnabled })
const initialBanner = { mode: 'off', intensity: 35, title: 'Original' } as const
const initialPaint = { wave: 'smooth', sheen: 'sweep' } as const
// The Paint row went on 10 Dec (★P1): the paint is read from the studio.
const paintShown = (view: { host: HTMLElement }) => view.host.querySelector('[data-preview-finish]')?.getAttribute('data-preview-finish')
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
      // A wallpaper's style shows in its own family (call 2 ★B): open that family first, as a person would.
      // Opening a family tries its cover, so a style that is not the cover is one pick more.
      const key = /wallpaper-([a-z0-9]+)"/.exec(selector)?.[1]
      const family = key && !host.querySelector(selector) ? WALLPAPER_FAMILIES.find(option => option.styles.some(recipe => recipe.key === key))?.key : undefined
      if (family) await act(async () => host.querySelector<HTMLElement>(`input[value="family-${family}"]`)!.click())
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
    expect(art(view)?.getAttribute('aria-label')).toBe('Preview of your Pulse panel over the Aurora wallpaper, its islands shaded at least 78%')
    expect(stage(view)?.style.getPropertyValue('--pulse-scrim')).toBe('0.78')
    const range = view.host.querySelector<HTMLInputElement>('label.pulse-wallpaper-shade input[type="range"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(range, '90')
      range.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(art(view)?.getAttribute('aria-label')).toBe('Preview of your Pulse panel over the Aurora wallpaper, its islands shaded at least 90%')
    expect(stage(view)?.style.getPropertyValue('--pulse-scrim')).toBe('0.9')
  })

  it('marks every wallpaper style with a lock for everyone else, not the family covers, and still tries one on click; a Supporter sees no locks', async () => {
    const view = await mount(guest(false))
    expect(view.host.querySelector('.pulse-supporter-lock-note')?.textContent).toBe('Supporter looks. Click any to try it here.')
    const covers = [...view.host.querySelectorAll('.pulse-wallpaper-families .pulse-wallpaper-cover')].filter(tile => tile.querySelector('input'))
    expect(covers).toHaveLength(6)
    expect(covers.some(cover => cover.querySelector('.pulse-supporter-lock'))).toBe(false)
    const styles = [...view.host.querySelectorAll('.pulse-wallpaper-styles .pulse-supporter-tile')]
    expect(styles.length).toBeGreaterThan(0)
    expect(styles.every(tile => tile.querySelector('.pulse-supporter-lock[aria-hidden="true"]'))).toBe(true)
    await view.click('input[value="wallpaper-aurora"]')
    expect(stage(view)?.dataset.supporterWallpaper).toBe('aurora')
    const member = await mount(active)
    expect(member.host.querySelector('.pulse-supporter-lock, .pulse-supporter-lock-note')).toBeNull()
  })

  it('tries the Paint a wallpaper looks best in, and Equip look saves it; with the switch off the Paint stays', async () => {
    const view = await mount(active)
    expect(view.host.querySelector<HTMLInputElement>('.pulse-wallpaper-follows input')?.checked).toBe(true)
    await view.click('input[value="wallpaper-planet"]')
    expect(paintShown(view)).toBe('etched')
    await view.press('Equip look')
    expect(view.cosmeticsSaves()).toEqual([[{ type: 'SUPPORTER_COSMETICS', enabled: true, finish: 'etched' }]])
    expect(view.state.pulseWallpaper).toMatchObject({ key: 'planet' })
    // A wallpaper that looks best with no Paint tries Default.
    await view.click('input[value="wallpaper-milky"]')
    expect(paintShown(view)).toBe('default')

    const kept = await mount(active, { local: { pulseWallpaperPaintFollows: false } })
    expect(kept.host.querySelector<HTMLInputElement>('.pulse-wallpaper-follows input')?.checked).toBe(false)
    await kept.click('input[value="wallpaper-planet"]')
    expect(paintShown(kept)).toBe('glass')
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

    it('names only what is being tried, by its own label', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      const view = await mount(guest(false))
      // Motion by its own word (call 5 ★B): the stored id stays drift.
      await view.click('input[value="motion-drift"]')
      expect(name(view)).toBe('Trying Lively motion')
      // A look by its name, its wallpaper with it (call 7 ★B); changed after, by its parts (the Paint row went on 10 Dec, so a paint comes with a look).
      await view.click('input[value="look-Gold leaf"]')
      expect(name(view)).toBe('Trying Gold leaf')
      expect(view.host.querySelector<HTMLElement>('.pulse-supporter-card')?.dataset.supporterWallpaper).toBe('sunrise')
      await view.click('input[value="motion-shimmer"]')
      expect(name(view)).toBe('Trying Impression, sunrise · Etched · Afterglow header 40%')
      await view.click('input[value="look-Quiet"]')
      expect(name(view)).toBe('Trying Quiet')
      await view.click('input[value="wallpaper-aurora"]')
      expect(name(view)).toMatch(/^Trying Aurora( · |$)/)
      expect(name(view)).not.toContain('Signal')
    })

    it('a wallpaper reads as just its name; a look picked after it brings its own wallpaper and is named alone', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      const view = await mount(guest(false))
      await view.click('input[value="wallpaper-aurora"]')
      expect(name(view)).toBe('Trying Aurora')
      await view.click('input[value="look-Gold leaf"]')
      expect(name(view)).toBe('Trying Gold leaf')
      expect(view.host.querySelector<HTMLInputElement>('input[value="wallpaper-sunrise"]')?.checked).toBe(true)
    })

    it('names a look picked by hand before the wallpaper, even when its paint is that wallpaper\'s own', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      // Paint follows the wallpaper off: Gold leaf (Etched) picked by hand stays named after Ringed planet, whose own paint is Etched too.
      const view = await mount(guest(false))
      await view.click('#supporter-wallpaper-paint-follows')
      await view.click('input[value="look-Gold leaf"]')
      expect(name(view)).toBe('Trying Gold leaf')
      await view.click('input[value="wallpaper-planet"]')
      expect(name(view)).toBe('Trying Ringed planet · Gold leaf')
    })

    it('Back brings a wallpaper\'s own paint back as part of it, and a look picked by hand back named', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      const view = await mount(guest(false))
      // Aurora, then Ringed planet: Back returns Aurora in its own paint, so the line names just Aurora.
      await view.click('input[value="wallpaper-aurora"]')
      await view.click('input[value="wallpaper-planet"]')
      expect(name(view)).toBe('Trying Ringed planet')
      await view.press('Back')
      expect(name(view)).toBe('Trying Aurora')
      // Gold leaf picked by hand (in its own Impression, sunrise), then Aurora: Back returns the look, named.
      await view.click('input[value="look-Gold leaf"]')
      expect(name(view)).toBe('Trying Gold leaf')
      await view.click('input[value="wallpaper-aurora"]')
      expect(name(view)).toMatch(/^Trying Aurora · /)
      await view.press('Back')
      expect(name(view)).toBe('Trying Gold leaf')
    })

    it('names a look picked by hand after the wallpaper when Paint follows the wallpaper is off, in its own wallpaper', async () => {
      const name = (view: Awaited<ReturnType<typeof mount>>) => bar(view)?.querySelector('.pulse-supporter-trying-text b')?.textContent
      // The wallpaper keeps the start paint (Glass); Gold leaf picked by hand brings its own Impression, sunrise (call 7 ★B).
      const off = await mount(guest(false))
      await off.click('#supporter-wallpaper-paint-follows')
      await off.click('input[value="wallpaper-planet"]')
      expect(name(off)).toBe('Trying Ringed planet')
      await off.click('input[value="look-Gold leaf"]')
      expect(name(off)).toBe('Trying Gold leaf')
      expect(off.host.querySelector<HTMLInputElement>('input[value="wallpaper-sunrise"]')?.checked).toBe(true)
    })

    it('Reset puts wallpaper and look back to the banner\'s, and moves focus to Looks', async () => {
      const view = await mount(guest(false))
      await view.click('input[value="wallpaper-aurora"]')
      await view.press('Reset')
      expect(bar(view)).toBeNull()
      expect(stage(view)?.dataset.supporterWallpaper).toBe('swirl')
      // The banner's look is Signal's paint and motion over Swirling stars; Signal wears Aurora (call 7 ★B), so no look tile is checked.
      expect(view.host.querySelector<HTMLInputElement>('input[name="supporter-look"]:checked')).toBeNull()
      expect(view.host.querySelector<HTMLInputElement>('input[value="wallpaper-swirl"]')?.checked).toBe(true)
      // Focus lands on the first look.
      expect(document.activeElement).toBe(view.host.querySelector('input[value="look-Gold leaf"]'))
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
    // Halo is worn now, with the old Calm and no header style: no tile's look, so no tile says Equipped.
    // The draft keeps Bloom's Still, 30% Afterglow and Memphis to retry.
    expect(view.host.querySelector('[data-chip="equipped"]')).toBeNull()
    expect(view.host.querySelector('[data-supporter-equipped-look]')?.textContent).toBe('Equipped: Halo · Calm · no backdrop.')
    expect(view.state.pulseWallpaper).toBeUndefined()
    expect(view.host.querySelector('[data-chip="previewing"]')?.closest('label')?.querySelector('input')?.value).toBe('look-Bloom')
    expect(view.host.querySelector<HTMLInputElement>('input[value="motion-still"]')?.checked).toBe(true)
    view.fail.key = undefined
    await view.press('Equip look')
    expect(view.cosmeticsSaves()).toHaveLength(1)
    expect(view.state.supporterPaintStyle).toEqual({ wave: 'smooth', sheen: 'none' })
    // Bloom wears Afterglow, which Still motion never stills.
    expect(view.state.pulseBanner).toEqual({ mode: 'afterglow', intensity: 30, title: 'Original' })
    // Bloom holds Memphis (call 7 ★B): a starter in its own wallpaper is named alone.
    expect(view.state.pulseWallpaper).toEqual({ key: 'memphis', seed: 1, scrim: 40 })
    expect(view.notice()).toBe('Equipped: Bloom.')
    // Bloom's tile says Equipped now, so the line under the tiles goes.
    expect(view.host.querySelector('[data-supporter-equipped-look]')).toBeNull()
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

  it('preserves a saved Still header when changing motion after toggling the light twice', async () => {
    const pulseBanner = { mode: 'still', intensity: 45, title: 'Original' }
    const view = await mount(active, { extra: { pulseBanner } })
    const toggle = '.pulse-supporter-backdrop input[type="checkbox"]'
    await view.click(toggle)
    expect(view.host.querySelector('.pulse-supporter-intensity')).toBeNull()
    await view.click(toggle)
    await view.click('input[value="motion-drift"]')
    await view.press('Equip look')
    expect(view.state.pulseBanner).toEqual(pulseBanner)
  })

  it('keeps an older wave and sheen, and reads a retired style as Afterglow', async () => {
    const legacy = { wave: 'ripple', sheen: 'glint' }
    const view = await mount(active, { extra: { supporterPaintStyle: legacy } })
    await view.click('.pulse-supporter-backdrop input[type="checkbox"]')
    await view.press('Equip look')
    expect(view.state.supporterPaintStyle).toEqual(legacy)
    expect(view.state.pulseBanner).toEqual({ mode: 'afterglow', intensity: 35, title: 'Original' })
    // Emote rain, saved by a build before 8 Dec, now draws as Afterglow.
    const retired = await mount(active, { extra: { supporterPaintStyle: { wave: 'ripple', sheen: 'none' }, pulseBanner: { ...initialBanner, mode: 'rain' } } })
    expect(retired.host.querySelector<HTMLInputElement>('.pulse-supporter-backdrop input[type="checkbox"]')?.checked).toBe(true)
    expect(retired.host.querySelector('[data-supporter-equipped-look]')?.textContent).toContain('Afterglow')
  })

  it('gives every saved look its own name and identity', async () => {
    const view = await mount(active, { extra: { supporterLooks: [40, 45].map(intensity => ({ finish: 'glass', motion: 'shimmer', backdrop: true, intensity })) } })
    const inputs = [...view.host.querySelectorAll<HTMLInputElement>('.pulse-supporter-saved-look input')]
    // Shimmer is Calm now (call 5 ★B); the stored looks do not change.
    expect(inputs.map(input => input.value)).toEqual(['look-Glass · Calm · backdrop 40%', 'look-Glass · Calm · backdrop 45%'])
  })

  it('saves the wallpaper with a look, names it by that wallpaper, and an older look keeps the one worn', async () => {
    const older = { finish: 'etched', motion: 'still', backdrop: false, intensity: 35 }
    const view = await mount(active, { extra: { pulseWallpaper: { key: 'planet', seed: 4, scrim: 70 }, supporterLooks: [older] } })
    // The older look has no wallpaper: its tile draws the one worn now.
    const olderInput = view.host.querySelector<HTMLInputElement>('.pulse-supporter-saved-look input')!
    expect(olderInput.value).toBe('look-Etched · Still · no backdrop')
    expect(olderInput.closest('label')?.querySelector('.pulse-supporter-look-tile-art canvas')).not.toBeNull()
    // Glass and Lively over Ringed planet at 70%: Save look keeps the wallpaper with it.
    await view.click('input[value="motion-drift"]')
    await view.press('Save look')
    expect(view.state.supporterLooks).toEqual([older, { finish: 'glass', motion: 'drift', backdrop: false, intensity: 35, wallpaper: { key: 'planet', seed: 4, scrim: 70 } }])
    expect(view.notice()).toBe('Saved Ringed planet · Glass · Lively · no backdrop to your looks.')
    // Picking the older look keeps Ringed planet; picking the new one brings it back after Off.
    await act(async () => olderInput.click())
    expect(view.host.querySelector<HTMLInputElement>('input[value="wallpaper-planet"]')?.checked).toBe(true)
    await view.click('button[value="wallpaper-off"]')
    await act(async () => view.host.querySelectorAll<HTMLInputElement>('.pulse-supporter-saved-look input')[1]!.click())
    expect(view.host.querySelector<HTMLInputElement>('input[value="wallpaper-planet"]')?.checked).toBe(true)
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

describe('Looks, one page', () => {
  // Scoped to Looks: the sample panel (A1) draws Pulse on Twitch's own Chat and Pulse tabs, inert and hidden.
  const studio = (view: Awaited<ReturnType<typeof mount>>) => view.host.querySelector<HTMLElement>('.pulse-supporter-studio')!

  it('has no tabs: Your looks, Wallpaper, Motion and Islands follow one another', async () => {
    const view = await mount(active)
    expect(studio(view).querySelector('[role="tab"], [role="tabpanel"]')).toBeNull()
    const parts = [...studio(view).querySelectorAll('.pulse-supporter-look > fieldset > legend')]
      .map(part => part.firstChild?.textContent)
    expect(parts).toEqual(['Your looks', 'Wallpaper', 'Motion', 'Islands'])
  })

  it('draws the looks as tiles over their own wallpapers, locked where they need Supporter', async () => {
    const view = await mount(guest(false))
    const tiles = [...studio(view).querySelectorAll('[data-supporter-tiles="looks"] .pulse-supporter-look-tile')]
    expect(tiles.map(tile => tile.querySelector('small')?.textContent)).toEqual(['Gold leaf', 'Signal', 'Bloom', 'Quiet'])
    expect(tiles.some(tile => tile.querySelector('.pulse-supporter-lock'))).toBe(true)
    // Call 7 ★B: each starter draws its own wallpaper, as a picture only; Quiet wears none.
    expect(tiles.map(tile => tile.querySelector('.pulse-supporter-look-tile-art[aria-hidden="true"] > canvas') !== null)).toEqual([true, true, true, false])
    // The Paint row is gone: the looks pick the paint. Motion keeps its row and its lock.
    expect(studio(view).querySelector('input[name="supporter-finish"]')).toBeNull()
    const motion = studio(view).querySelector<HTMLElement>('[data-supporter-motion]')!
    expect(motion.querySelector('legend')?.textContent).toBe('Motion')
    expect(motion.querySelector('legend .pulse-supporter-lock')).not.toBeNull()
    expect(studio(view).querySelector('[data-supporter-tiles="pairs"]')).toBeNull()
  })

  it('Motion sets the title and a moving wallpaper together, and a stored split shows until one is picked', async () => {
    // A look saved apart earlier: the title moves (Calm) while Rain shows its still frame.
    const view = await mount(active, { extra: { pulseWallpaper: { key: 'rain', seed: 2, scrim: 60, still: true } } })
    const motion = () => view.host.querySelector<HTMLElement>('[data-supporter-motion]')!
    expect(motion().querySelector('input:checked')).toBeNull()
    expect(motion().querySelector('.pulse-supporter-row-hint')?.textContent).toContain('Set apart earlier')
    await view.click('input[value="motion-still"]')
    expect(motion().querySelector<HTMLInputElement>('input[value="motion-still"]')?.checked).toBe(true)
    await view.click('input[value="motion-drift"]')
    await view.press('Equip look')
    // Lively moves the title's colours (drift) and lets Rain follow chat: its still frame goes.
    expect(view.state.supporterPaintStyle).toEqual({ wave: 'aurora', sheen: 'glint' })
    expect(view.state.pulseWallpaper).toEqual({ key: 'rain', seed: 2, scrim: 60 })
  })
})
