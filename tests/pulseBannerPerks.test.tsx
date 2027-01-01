// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PanelTitleRow, usePanelTitle } from '../src/ui/PulseBanner.tsx'
import { SupporterCosmeticControls, TRYING_HERE_ONLY } from '../src/options/SupporterCosmeticControls.tsx'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type StorageListener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void

/** A profile that saved a backdrop earlier, for instance while it was a Supporter. */
function stubSavedBanner(saved: Record<string, unknown> = { mode: 'afterglow', intensity: 40, title: 'My Pulse' }) {
  const set = vi.fn().mockResolvedValue(undefined)
  // Reads of the backdrop setting can be replaced one at a time; everything else reads as unset.
  const bannerReads: Array<() => Promise<unknown>> = []
  const get = vi.fn((key: string) => key === 'pulseBanner'
    ? (bannerReads.shift() ?? (() => Promise.resolve({ pulseBanner: saved })))()
    : Promise.resolve({}))
  const sendMessage = vi.fn().mockResolvedValue({ type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'not_linked' } })
  const listeners = new Set<StorageListener>()
  // Extension pages register the Afterglow renderer when they load (options.tsx), so nothing is injected.
  vi.stubGlobal('__pulseAfterglow', () => null)
  vi.stubGlobal('chrome', {
    runtime: { id: 'test-extension', sendMessage },
    storage: {
      sync: { get, set },
      local: { get: async () => ({}), set: async () => undefined },
      onChanged: { addListener: (listener: StorageListener) => listeners.add(listener), removeListener: (listener: StorageListener) => listeners.delete(listener) },
    },
  })
  const bannerReadCount = () => get.mock.calls.filter(call => call[0] === 'pulseBanner').length
  return {
    set, get, sendMessage, bannerReadCount,
    nextBannerRead: (read: () => Promise<unknown>) => { bannerReads.push(read) },
    changed: (changes: Record<string, chrome.storage.StorageChange>, area = 'local') => listeners.forEach(listener => listener(changes, area)),
  }
}

const entitlement = (checkoutEnabled?: boolean): SupporterEntitlement => ({ state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled })
const NOT_LINKED: SupporterEntitlement = { state: 'not_linked' }
const ACTIVE: SupporterEntitlement = { state: 'ready', status: 'active', supportPeriods: 1, checkoutEnabled: false, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'glass' } }
const findButton = (host: HTMLElement, name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === name)!
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

async function mount(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(node))
  return {
    host,
    rerender: async (next: React.ReactNode) => { await act(async () => root.render(next)) },
    unmount: () => { act(() => root.unmount()); host.remove() },
  }
}

/** `onSale`: the card's rule (checkout open to a Twitch account), which the studio follows. */
const studio = (entitlementValue: SupporterEntitlement | null, extra: { unavailable?: boolean; onSale?: boolean } = {}) =>
  <SupporterCosmeticControls entitlement={entitlementValue} tenure="new" {...extra} />
const light = (host: HTMLElement) => host.querySelector<HTMLInputElement>('.pulse-supporter-backdrop input[type="checkbox"]')
/** The old lock line, which the studio no longer draws: the offer says once whether Supporter is on sale. */
const perkLine = (host: HTMLElement) => host.querySelector('[data-supporter-perk="backdrop"]')
const looksRow = (host: HTMLElement) => host.querySelector('[data-supporter-perks]')!
/** Fine-tune holds Motion, Cards, Title colour and a member's Header light; it is closed until asked for. */
const openFineTune = (host: HTMLElement) => act(async () => host.querySelector<HTMLButtonElement>('.pulse-supporter-fine-toggle')!.click())
const typeTitle = async (host: HTMLElement, value: string) => {
  const title = host.querySelector<HTMLInputElement>('input[maxlength="40"]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(title, value)
    title.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** All settings' Panel title row with the On Twitch Reset beside it, as SettingsWorkspace wires them (F1). */
function TitleControls() {
  const panelTitle = usePanelTitle()
  return <>
    <PanelTitleRow panelTitle={panelTitle} />
    <button type="button" onClick={() => void panelTitle.reset()}>Reset</button>
  </>
}

afterEach(() => { vi.unstubAllGlobals() })

describe('the backdrop is a Supporter perk in settings', () => {
  it('hides the header controls for non-members and writes nothing', async () => {
    const { set, sendMessage } = stubSavedBanner()
    const view = await mount(studio(entitlement(false)))
    expect(looksRow(view.host).getAttribute('data-supporter-perks')).toBe('locked')
    await openFineTune(view.host)
    expect(view.host.querySelector('input[name="supporter-style"], .pulse-supporter-backdrop')).toBeNull()
    const sampleLight = () => view.host.querySelectorAll('.pulse-supporter-preview :is(.pulse-banner-art, [data-afterglow-replay])')
    expect(sampleLight()).toHaveLength(0)
    const live = [...view.host.querySelectorAll<HTMLInputElement>('input[type="range"]')].filter(range => !range.disabled)
    expect(live).toHaveLength(1)
    expect(live[0]!.closest('.pulse-wallpaper-shade')).not.toBeNull()
    // No perk line, and no sales line: the offer says once that Supporter isn't on sale.
    expect(perkLine(view.host)).toBeNull()
    expect(view.host.textContent).not.toMatch(/Supporter perk|See Supporter/)
    expect(view.host.textContent).not.toMatch(/on sale/i)
    // No storage write, and no entitlement or finish message, while Supporter is closed.
    expect(set).not.toHaveBeenCalled()
    expect(sendMessage.mock.calls.filter(([message]) => message?.type !== 'SUPPORTER_FINISH_INTENT')).toHaveLength(0)
    view.unmount()
  })

  it('keeps a locked Supporter choice through a title save: only the free title changes', async () => {
    const { set } = stubSavedBanner()
    const view = await mount(<TitleControls />)
    expect(view.host.querySelector('label')?.textContent).toBe('Panel title')
    // The Style lock moved to Your look and Quick settings; the sample panel beside the row shows the title.
    expect(view.host.querySelector('.pulse-banner-modes')).toBeNull()
    expect(view.host.querySelector('input[type="range"]')).toBeNull()
    await typeTitle(view.host, 'Renamed')
    await act(async () => { view.host.querySelector('form')!.requestSubmit() })
    expect(set).toHaveBeenCalledWith({ pulseBanner: { mode: 'afterglow', intensity: 40, title: 'Renamed' } })
    view.unmount()
  })

  it('keeps a locked Supporter choice through Reset: only the free title goes back to default', async () => {
    const { set } = stubSavedBanner()
    const view = await mount(<TitleControls />)
    // Reset saves at once; there is no Save button to press after it.
    await act(async () => { findButton(view.host, 'Reset').click() })
    expect(view.host.querySelector<HTMLInputElement>('input[maxlength="40"]')!.value).toBe('')
    expect(set).toHaveBeenCalledTimes(1)
    expect(set).toHaveBeenCalledWith({ pulseBanner: { mode: 'afterglow', intensity: 40, title: '' } })
    view.unmount()
  })

  it('saves the panel title on Enter and when the field loses focus, with no Save button', async () => {
    const { set } = stubSavedBanner()
    const view = await mount(<TitleControls />)
    expect(findButton(view.host, 'Save')).toBeUndefined()
    const input = view.host.querySelector<HTMLInputElement>('input[maxlength="40"]')!
    const status = () => view.host.querySelector('[data-save-state]')
    // The status slot is there before any save, empty, so Saved appearing moves nothing.
    expect(status()?.getAttribute('data-save-state')).toBe('idle')

    await typeTitle(view.host, 'Typed')
    // Typing alone writes nothing.
    expect(set).not.toHaveBeenCalled()
    await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    expect(set).toHaveBeenCalledTimes(1)
    expect(set).toHaveBeenLastCalledWith({ pulseBanner: { mode: 'afterglow', intensity: 40, title: 'Typed' } })
    expect(status()?.textContent).toBe('Saved')

    await typeTitle(view.host, 'Blurred')
    await act(async () => { input.focus(); input.blur() })
    expect(set).toHaveBeenCalledTimes(2)
    expect(set).toHaveBeenLastCalledWith({ pulseBanner: { mode: 'afterglow', intensity: 40, title: 'Blurred' } })

    // Leaving the field without a change writes nothing.
    await act(async () => { input.focus(); input.blur() })
    expect(set).toHaveBeenCalledTimes(2)
    view.unmount()
  })

  it('waits, neutral, until the membership check answers instead of flashing the lock', async () => {
    const { sendMessage } = stubSavedBanner()
    const view = await mount(studio(null))
    expect(looksRow(view.host).getAttribute('data-supporter-perks')).toBe('pending')
    expect(perkLine(view.host)).toBeNull()
    await openFineTune(view.host)
    const sets = [...view.host.querySelectorAll<HTMLFieldSetElement>('.pulse-supporter-studio fieldset:not(.pulse-supporter-islands)')]
    expect(sets.length).toBeGreaterThan(3)
    expect(sets.every(set => set.disabled)).toBe(true)
    expect(view.host.querySelector<HTMLButtonElement>('[data-supporter-use]')!.disabled).toBe(true)
    expect(light(view.host)).toBeNull()
    expect(view.host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('')
    expect(view.host.textContent).toContain('Checking Supporter status…')
    expect(sendMessage).not.toHaveBeenCalled()
    view.unmount()

    const title = await mount(<TitleControls />)
    // Nothing in the title row claims a lock before the answer, or after it: the title is free.
    expect(title.host.textContent).not.toMatch(/Supporter perk|on sale/)
    title.unmount()
  })

  it('gives an active or grace Supporter today’s controls and preview', async () => {
    const { sendMessage } = stubSavedBanner()
    const view = await mount(studio(ACTIVE))
    expect(looksRow(view.host).getAttribute('data-supporter-perks')).toBe('on')
    await openFineTune(view.host)
    expect(perkLine(view.host)).toBeNull()
    // A Supporter's studio starts on what they saved.
    expect(light(view.host)?.checked).toBe(true)
    const range = view.host.querySelector<HTMLInputElement>('.pulse-supporter-intensity input[type="range"]')!
    expect(range.disabled).toBe(false)
    expect(range.value).toBe('40')
    // The preview draws no line of light (9 Dec).
    expect(view.host.querySelector('.pulse-supporter-preview .pulse-banner-art')).toBeNull()
    expect(sendMessage).not.toHaveBeenCalled()
    view.unmount()
  })

  // The offer is the one place that says Supporter isn't on sale; the studio never repeats it.
  it.each<[string, SupporterEntitlement, boolean]>([
    ['checkout open, on sale', entitlement(true), true],
    ['checkout open to another account, not on sale', entitlement(true), false],
    ['checkout closed', entitlement(false), false],
    ['no account', NOT_LINKED, false],
  ])('leaves the sales line to the offer: %s', async (_name, value, onSale) => {
    stubSavedBanner()
    const view = await mount(studio(value, { onSale }))
    expect(perkLine(view.host)).toBeNull()
    expect(view.host.querySelector('a[href="#supporter"]')).toBeNull()
    expect(view.host.textContent).not.toMatch(/Supporter perk/)
    expect(view.host.textContent).not.toMatch(/on sale/i)
    expect(looksRow(view.host).getAttribute('data-supporter-perks')).toBe('locked')
    view.unmount()
  })

  it.each<SupporterEntitlement>([
    entitlement(), { state: 'error' },
    { state: 'unavailable', reason: 'temporarily_unavailable' },
    { state: 'unavailable', reason: 'not_deployed' },
    { state: 'unavailable', reason: 'environment_mismatch' },
  ])('waits without a lock line when checkout is unconfirmed: %j', async value => {
    stubSavedBanner()
    const view = await mount(studio(value))
    expect(perkLine(view.host)).toBeNull()
    view.unmount()
  })

  it('waits without a lock line when the membership read failed', async () => {
    stubSavedBanner()
    const view = await mount(studio(null, { unavailable: true }))
    expect(perkLine(view.host)).toBeNull()
    expect(view.host.textContent).toContain('Supporter status unavailable')
    view.unmount()
  })

  it('unlocks the looks when the fresh entitlement confirms membership before the parent refreshes', async () => {
    stubSavedBanner()
    const view = await mount(studio(entitlement(false)))
    expect(looksRow(view.host).getAttribute('data-supporter-perks')).toBe('locked')
    await view.rerender(studio(ACTIVE))
    expect(perkLine(view.host)).toBeNull()
    expect(looksRow(view.host).getAttribute('data-supporter-perks')).toBe('on')
    view.unmount()
  })

  // The account-change read that clears and re-asks lives in SupporterJourney (tests/supporterJourney.test.tsx,
  // "clears access at once when ... changes and drops the old response"); this is what the studio does with it.
  it('follows the entitlement it is given: an unknown gap pauses the studio and a newer answer replaces an older one', async () => {
    stubSavedBanner()
    const view = await mount(studio(entitlement(false)))
    expect(view.host.textContent).toContain(TRYING_HERE_ONLY)
    await view.rerender(studio(null))
    expect(looksRow(view.host).getAttribute('data-supporter-perks')).toBe('pending')
    await view.rerender(studio(entitlement(true), { onSale: true }))
    expect(looksRow(view.host).getAttribute('data-supporter-perks')).toBe('locked')
    expect(view.host.textContent).toContain('Preview is free. Choose a look now and it applies when your Supporter membership starts.')
    expect(view.host.textContent).not.toContain(TRYING_HERE_ONLY)
    expect(perkLine(view.host)).toBeNull()
    view.unmount()
  })

  it('retries the actual setting read outside the paused controls', async () => {
    const { nextBannerRead, bannerReadCount } = stubSavedBanner()
    nextBannerRead(() => Promise.reject(new Error('offline')))
    const view = await mount(studio(ACTIVE))
    const error = view.host.querySelector('[data-emote-rain-load-error]')!
    expect(error.textContent).toBe("Couldn't load your backdrop setting. Try again")
    const retry = findButton(view.host, 'Try again')
    expect(retry.closest('fieldset')).toBeNull()
    expect(retry.disabled).toBe(false)
    // A change can be tried, but it cannot go on Twitch until the setting is read.
    await openFineTune(view.host)
    await act(async () => light(view.host)!.click())
    expect(findButton(view.host, 'Use on Twitch').getAttribute('aria-disabled')).toBe('true')
    expect(bannerReadCount()).toBe(1)
    await act(async () => retry.click())
    expect(bannerReadCount()).toBe(2)
    expect(view.host.querySelector('[data-emote-rain-load-error]')).toBeNull()
    expect(findButton(view.host, 'Use on Twitch').hasAttribute('aria-disabled')).toBe(false)
    view.unmount()
  })

  it('keeps a newer synced setting when the initial read finishes late', async () => {
    const { nextBannerRead, changed } = stubSavedBanner()
    const initial = deferred<Record<string, unknown>>()
    nextBannerRead(() => initial.promise)
    const view = await mount(studio(ACTIVE))
    await act(async () => changed({ pulseBanner: { newValue: { mode: 'still', intensity: 45, title: 'Newer' } } }, 'sync'))
    expect(view.host.querySelector('[data-emote-rain-load-error]')).toBeNull()
    await openFineTune(view.host)
    await act(async () => initial.resolve({ pulseBanner: { mode: 'off', intensity: 35, title: 'Older' } }))
    expect(light(view.host)?.checked).toBe(true)
    expect(view.host.querySelector<HTMLInputElement>('.pulse-supporter-intensity input[type="range"]')!.value).toBe('45')
    view.unmount()

    // The panel title follows the same rule.
    const second = stubSavedBanner()
    const lateTitle = deferred<Record<string, unknown>>()
    second.nextBannerRead(() => lateTitle.promise)
    const titles = await mount(<TitleControls />)
    await act(async () => second.changed({ pulseBanner: { newValue: { mode: 'still', intensity: 45, title: 'Newer' } } }, 'sync'))
    expect(titles.host.querySelector<HTMLInputElement>('input[maxlength="40"]')?.disabled).toBe(false)
    await act(async () => lateTitle.resolve({ pulseBanner: { mode: 'off', intensity: 35, title: 'Older' } }))
    expect(titles.host.querySelector<HTMLInputElement>('input[maxlength="40"]')!.value).toBe('Newer')
    titles.unmount()
  })

  it('saves Reset after a blur save that is still writing, so the field ends on what is stored', async () => {
    const { set } = stubSavedBanner()
    const firstWrite = deferred<undefined>()
    set.mockImplementationOnce(() => firstWrite.promise)
    const view = await mount(<TitleControls />)
    const input = view.host.querySelector<HTMLInputElement>('input[maxlength="40"]')!
    // The field's name reads like every other setting name on the page.
    expect(view.host.querySelector(`label[for="${input.id}"]`)?.classList.contains('pulse-settings-label')).toBe(true)

    await typeTitle(view.host, 'Typed')
    // Pressing Reset moves focus out of the field first, which starts the blur save.
    await act(async () => { input.focus(); input.blur() })
    expect(set).toHaveBeenCalledTimes(1)
    await act(async () => { findButton(view.host, 'Reset').click() })
    expect(input.value).toBe('')
    // Reset waits for the running write instead of being dropped.
    expect(set).toHaveBeenCalledTimes(1)

    await act(async () => { firstWrite.resolve(undefined) })
    expect(set).toHaveBeenCalledTimes(2)
    expect(set).toHaveBeenLastCalledWith({ pulseBanner: { mode: 'afterglow', intensity: 40, title: '' } })
    expect(input.value).toBe('')
    expect(view.host.querySelector('[data-save-state]')?.textContent).toBe('Saved')
    view.unmount()
  })

  it('reports a failed title save beside the field, puts the saved title back, and adds no retry control', async () => {
    const { set } = stubSavedBanner()
    set.mockRejectedValueOnce(new Error('offline'))
    const view = await mount(<TitleControls />)
    await typeTitle(view.host, 'Unsaved')
    await act(async () => view.host.querySelector('form')!.requestSubmit())
    const status = view.host.querySelector('[data-save-state]')
    expect(status?.getAttribute('data-save-state')).toBe('failed')
    // The failure comes right after the field and wraps to its own line, like every other row's.
    const failure = view.host.querySelector('.pulse-save-failure')
    expect(failure?.textContent).toBe('Could not save; changes were reverted.')
    expect(failure?.previousElementSibling?.matches('input[maxlength="40"]')).toBe(true)
    // The tick slot beside the label holds no second copy of the failure.
    expect(view.host.querySelectorAll('.pulse-save-failure')).toHaveLength(1)
    expect(view.host.querySelector<HTMLInputElement>('input[maxlength="40"]')!.value).toBe('My Pulse')
    expect(findButton(view.host, 'Try again')).toBeUndefined()
    view.unmount()
  })
})
