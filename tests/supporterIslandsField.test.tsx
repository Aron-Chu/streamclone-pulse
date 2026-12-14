// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IslandShadeSetting, SupporterIslandsField, TransparencyNote } from '../src/options/SupporterIslandsField.tsx'
import { SupporterMotionField } from '../src/options/SupporterPaintStyleFields.tsx'
import { SOLID_CARDS_NOTE } from '../src/options/reducedTransparency.ts'
import type { PulseWallpaperPreference } from '../src/shared/storage.ts'
import { wallpaperApi } from '../src/supporter/wallpaper/index.ts'
import { SAVE_FAILED } from '../src/ui/SaveStatus.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Islands, Card darkness (was Island shade) and the transparency note (calls 3 and 4 ★B), and Motion as one row (call 5 ★B), wallpaper rehaul 11 Dec. */

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.unstubAllGlobals()
})

/** chrome.storage.sync with live change notices; `failWrites` makes every write throw. */
function stubStorage(initial: Record<string, unknown> = {}) {
  const state: Record<string, unknown> = { ...initial }
  const listeners = new Set<(changes: Record<string, { newValue: unknown }>, area: string) => void>()
  const control = { failWrites: false }
  const set = vi.fn(async (items: Record<string, unknown>) => {
    if (control.failWrites) throw new Error('sync quota')
    Object.assign(state, items)
    for (const listener of listeners) listener(Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { newValue }])), 'sync')
  })
  vi.stubGlobal('chrome', { runtime: { id: 'test-extension', sendMessage: vi.fn() }, storage: {
    sync: { get: async (key: string) => ({ [key]: state[key] }), set },
    onChanged: { addListener: (listener: never) => listeners.add(listener), removeListener: (listener: never) => listeners.delete(listener) },
  } })
  return { state, set, control }
}

/** matchMedia that answers the queries named here, and nothing else. */
function stubMedia(matching: string[]) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: matching.includes(query), media: query, addEventListener() {}, removeEventListener() {} }))
}
const LESS_TRANSPARENCY = '(prefers-reduced-transparency: reduce)'
const LESS_MOTION = '(prefers-reduced-motion: reduce)'

async function render(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  cleanups.push(() => { act(() => root.unmount()); host.remove() })
  await act(async () => root.render(node))
  return { host, rerender: async (next: React.ReactNode) => act(async () => root.render(next)) }
}

const sky = (extra: Partial<PulseWallpaperPreference> = {}): PulseWallpaperPreference => ({ key: 'aurora', seed: 3, scrim: 60, ...extra })
const picker = (host: HTMLElement) => host.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Islands"]')!
const islands = (host: HTMLElement, label: 'Solid' | 'Glass') => [...picker(host).querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(button => button.textContent === label)!
const checked = (button: HTMLElement) => button.getAttribute('aria-checked') === 'true'
const shade = (host: HTMLElement) => host.querySelector<HTMLInputElement>('.pulse-supporter-island-shade input[type="range"]')
const hint = (host: HTMLElement) => host.querySelector('.pulse-supporter-row-hint')?.textContent
const slide = async (range: HTMLInputElement, value: number) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(range, String(value))
  range.dispatchEvent(new Event('input', { bubbles: true }))
})

describe('Islands in Looks', () => {
  it('reads Settings › Panel’s Islands and saves a pick at once, never waiting for Equip look', async () => {
    const store = stubStorage({ panelGlass: false })
    stubMedia([])
    const { host } = await render(<SupporterIslandsField wallpaper={sky({ key: null })} worn={false} disabled onShade={vi.fn()} onAdapt={vi.fn()} />)
    expect(host.querySelector('legend')?.textContent).toBe('Islands')
    // The same picker as Settings › Panel: Solid · Glass as density cards.
    expect(picker(host).dataset.kind).toBe('density')
    expect([...picker(host).querySelectorAll<HTMLButtonElement>('[role="radio"]')].map(button => [button.textContent, checked(button)])).toEqual([['Solid', true], ['Glass', false]])
    // Busy or unknown pauses the look, not this free setting.
    expect(islands(host, 'Glass').disabled).toBe(false)
    expect(hint(host)).toBe('Free, and saved at once, as in Settings › Panel.')
    await act(async () => islands(host, 'Glass').click())
    expect(store.set).toHaveBeenCalledWith({ panelGlass: true })
    expect(checked(islands(host, 'Glass'))).toBe(true)
    expect(hint(host)).toBe('See-through islands on a soft violet light. Free, and saved at once, as in Settings › Panel.')
    // Without a wallpaper there is nothing to shade.
    expect(shade(host)).toBeNull()
  })

  it('puts the pick back and says so when the save fails, and follows a change made in Settings', async () => {
    const store = stubStorage({ panelGlass: true })
    stubMedia([])
    const { host } = await render(<SupporterIslandsField wallpaper={sky({ key: null })} worn={false} disabled={false} onShade={vi.fn()} onAdapt={vi.fn()} />)
    store.control.failWrites = true
    await act(async () => islands(host, 'Solid').click())
    expect(checked(islands(host, 'Glass'))).toBe(true)
    // The failure reads as Settings › Panel's does: a hint-sized line, not a block.
    const failure = host.querySelector<HTMLElement>('.pulse-save-failure')!
    expect(failure.tagName).toBe('SPAN')
    expect(failure.className).toBe('pulse-sw-hint pulse-save-failure')
    expect(failure.getAttribute('role')).toBe('alert')
    expect(failure.textContent).toBe(SAVE_FAILED)
    store.control.failWrites = false
    await act(async () => { await chrome.storage.sync.set({ panelGlass: false }) })
    expect(checked(islands(host, 'Solid'))).toBe(true)
  })

  it('waits, disabled, while Islands loads, and says so as a status when it cannot load', async () => {
    stubMedia([])
    vi.stubGlobal('chrome', { runtime: { id: 'test-extension', sendMessage: vi.fn() }, storage: {
      sync: { get: async () => { throw new Error('sync down') }, set: vi.fn() },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    } })
    const { host } = await render(<SupporterIslandsField wallpaper={sky({ key: null })} worn={false} disabled={false} onShade={vi.fn()} onAdapt={vi.fn()} />)
    expect(islands(host, 'Solid').disabled).toBe(true)
    expect(islands(host, 'Glass').disabled).toBe(true)
    const failure = host.querySelector<HTMLElement>('.pulse-save-failure')!
    expect(failure.className).toBe('pulse-sw-hint pulse-save-failure')
    expect(failure.getAttribute('role')).toBe('status')
    expect(failure.textContent).toBe('Could not load this setting')
  })

  it('shows Card darkness under a wallpaper, named with its value, and hands a change to the look', async () => {
    stubStorage({ panelGlass: true })
    stubMedia([])
    const onShade = vi.fn()
    const { host, rerender } = await render(<SupporterIslandsField wallpaper={sky()} worn disabled={false} onShade={onShade} onAdapt={vi.fn()} />)
    // One hint (6 ★A): the row's hint says what Card darkness does.
    expect(hint(host)).toBe('How dark the cards get over your wallpaper, so text stays readable.')
    expect(host.querySelector('.pulse-supporter-row-note')).toBeNull()
    expect(host.querySelector('.pulse-supporter-island-shade .pulse-pill-range-name')?.textContent).toBe('Card darkness')
    const range = shade(host)!
    expect(range.getAttribute('aria-label')).toBe('Card darkness, at least 60%')
    expect([range.min, range.max, range.step]).toEqual(['40', '95', '5'])
    await slide(range, 75)
    expect(onShade).toHaveBeenLastCalledWith(75)
    // Solid over a wallpaper: the islands stay glass, and the hint says so.
    await act(async () => islands(host, 'Solid').click())
    expect(hint(host)).toBe('A wallpaper always uses glass. Solid shows when no wallpaper is on.')
    // Busy or unknown: the shade waits with the look.
    await rerender(<SupporterIslandsField wallpaper={sky()} worn disabled onShade={onShade} onAdapt={vi.fn()} />)
    expect(shade(host)!.disabled).toBe(true)
  })

  it('keeps a Steady saved earlier, says so, and Let them adapt drops it', async () => {
    stubStorage({ panelGlass: true })
    stubMedia([])
    const onAdapt = vi.fn()
    const { host } = await render(<SupporterIslandsField wallpaper={sky({ frost: 'steady' })} worn disabled={false} onShade={vi.fn()} onAdapt={onAdapt} />)
    const note = host.querySelector<HTMLElement>('[data-supporter-steady]')!
    expect(note.textContent).toBe('Your islands keep one shade for this wallpaper (Steady, set earlier). Let them adapt')
    await act(async () => note.querySelector('button')!.click())
    expect(onAdapt).toHaveBeenCalledOnce()
  })

  it('greys out Card darkness while the computer keeps cards solid, and Hold to see glass shows glass on the sample only while held', async () => {
    stubStorage({ panelGlass: true })
    stubMedia([LESS_TRANSPARENCY])
    const onPeek = vi.fn()
    const { host } = await render(<SupporterIslandsField wallpaper={sky()} worn disabled={false} onShade={vi.fn()} onAdapt={vi.fn()} onPeek={onPeek} />)
    expect(hint(host)).toBe(SOLID_CARDS_NOTE)
    expect(shade(host)!.disabled).toBe(true)
    const peek = [...host.querySelectorAll('button')].find(button => button.textContent === 'Hold to see glass')!
    // A press-and-hold, not a switch: no pressed state, and its holder is no note.
    expect(peek.hasAttribute('aria-pressed')).toBe(false)
    expect(peek.parentElement!.className).toBe('pulse-supporter-peek-hold')
    expect(peek.closest('.pulse-supporter-row-note')).toBeNull()
    for (const key of [' ', 'Enter']) {
      await act(async () => peek.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
      expect(onPeek).toHaveBeenLastCalledWith(true)
      expect(peek.hasAttribute('data-held')).toBe(true)
      // A key held down repeats; the hold stays one hold.
      await act(async () => peek.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true })))
      expect(onPeek.mock.calls.filter(([held]) => held).length).toBe(key === ' ' ? 1 : 2)
      await act(async () => peek.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true })))
      expect(onPeek).toHaveBeenLastCalledWith(false)
      expect(peek.hasAttribute('data-held')).toBe(false)
    }
  })
})

describe('the transparency note (call 4 ★B)', () => {
  it('says nothing while transparency is on', async () => {
    stubMedia([])
    const { host } = await render(<TransparencyNote />)
    expect(host.textContent).toBe('')
  })

  it('names Windows’ switch and where it is on Windows', async () => {
    stubMedia([LESS_TRANSPARENCY])
    vi.stubGlobal('navigator', { ...navigator, userAgentData: { platform: 'Windows' } })
    const { host } = await render(<TransparencyNote />)
    const note = host.querySelector<HTMLElement>('[data-supporter-transparency-note]')!
    expect(note.dataset.supporterTransparencyNote).toBe('windows')
    // An unboxed detail line like the other notes: the one sentence, then the path as plain text.
    expect(note.tagName).toBe('P')
    expect(note.className).toBe('pulse-supporter-detail')
    expect(note.querySelector('b')).toBeNull()
    expect(note.textContent).toBe(`${SOLID_CARDS_NOTE} Turn them on in Windows Settings › Accessibility › Visual effects › Transparency effects.`)
  })

  it('stays general on another system, naming no path it has not checked', async () => {
    stubMedia([LESS_TRANSPARENCY])
    vi.stubGlobal('navigator', { ...navigator, platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh)', userAgentData: { platform: 'macOS' } })
    const { host } = await render(<TransparencyNote />)
    const note = host.querySelector<HTMLElement>('[data-supporter-transparency-note]')!
    expect(note.dataset.supporterTransparencyNote).toBe('other')
    expect(note.textContent).toBe(SOLID_CARDS_NOTE)
  })

  it('under a row whose hint says it already, gives only the Windows path, and nothing elsewhere', async () => {
    stubMedia([LESS_TRANSPARENCY])
    vi.stubGlobal('navigator', { ...navigator, userAgentData: { platform: 'Windows' } })
    const { host } = await render(<TransparencyNote pathOnly />)
    expect(host.querySelector('[data-supporter-transparency-note]')!.textContent).toBe('Turn transparency on in Windows Settings › Accessibility › Visual effects › Transparency effects.')
    vi.stubGlobal('navigator', { ...navigator, platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh)', userAgentData: { platform: 'macOS' } })
    const other = await render(<TransparencyNote pathOnly />)
    expect(other.host.querySelector('[data-supporter-transparency-note]')).toBeNull()
  })
})

describe('Card darkness in Settings › Panel', () => {
  it('saves the shade at once and keeps the rest of the wallpaper as it is', async () => {
    const store = stubStorage({ pulseWallpaper: { key: 'rain', seed: 5, scrim: 55, still: true } })
    stubMedia([])
    const { host } = await render(<IslandShadeSetting />)
    const field = host.querySelector<HTMLElement>('[data-island-shade]')!
    expect(field.className).toBe('pulse-island-shade-field')
    expect(field.querySelector('.pulse-sw-hint')?.textContent).toBe('How dark the cards get over your wallpaper, so text stays readable.')
    await slide(shade(host)!, 80)
    expect(store.set).toHaveBeenLastCalledWith({ pulseWallpaper: { key: 'rain', seed: 5, scrim: 80, still: true } })
    expect(shade(host)!.getAttribute('aria-label')).toBe('Card darkness, at least 80%')
  })

  it('shows nothing without a wallpaper, and says a failed save', async () => {
    const store = stubStorage({ pulseWallpaper: { key: null, seed: 1, scrim: 40 } })
    stubMedia([])
    const { host } = await render(<IslandShadeSetting />)
    expect(host.querySelector('[data-island-shade]')).toBeNull()
    await act(async () => { await chrome.storage.sync.set({ pulseWallpaper: { key: 'snow', seed: 1, scrim: 40 } }) })
    store.control.failWrites = true
    await slide(shade(host)!, 50)
    const failure = host.querySelector<HTMLElement>('[role="alert"]')!
    expect(failure.className).toBe('pulse-sw-hint pulse-save-failure')
    expect(failure.textContent).toBe(SAVE_FAILED)
    expect(shade(host)!.value).toBe('40')
  })
})

describe('Card darkness strip', () => {
  const alpha = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-card-darkness-strip]')!.style.getPropertyValue('--pulse-card-a')
  const field = (scrim: number) => <SupporterIslandsField wallpaper={sky({ scrim })} worn disabled={false} onShade={vi.fn()} onAdapt={vi.fn()} />

  it('is hidden decoration with two cards, and darkens as the slider moves, sweeping no more once touched', async () => {
    vi.useFakeTimers()
    try {
      stubStorage({ panelGlass: true })
      stubMedia([])
      const { host, rerender } = await render(field(70))
      const strip = host.querySelector<HTMLElement>('[data-card-darkness-strip]')!
      expect(strip.getAttribute('aria-hidden')).toBe('true')
      expect(strip.querySelectorAll('.pulse-card-dark-card')).toHaveLength(2)
      expect(alpha(host)).toBe('0.70')
      await act(async () => { vi.advanceTimersByTime(650) })
      expect(alpha(host)).toBe('0.65')
      // The viewer moves the slider: the strip follows it and stops sweeping.
      await rerender(field(90))
      expect(alpha(host)).toBe('0.90')
      expect(strip.hasAttribute('data-sweeping')).toBe(false)
      await act(async () => { vi.advanceTimersByTime(3000) })
      expect(alpha(host)).toBe('0.90')
    } finally { vi.useRealTimers() }
  })

  it('does not sweep under reduced motion', async () => {
    vi.useFakeTimers()
    try {
      stubStorage({ panelGlass: true })
      stubMedia([LESS_MOTION])
      const { host } = await render(field(70))
      await act(async () => { vi.advanceTimersByTime(3000) })
      expect(alpha(host)).toBe('0.70')
      expect(host.querySelector('[data-card-darkness-strip]')!.hasAttribute('data-sweeping')).toBe(false)
    } finally { vi.useRealTimers() }
  })

  it('is left out while the computer keeps cards solid', async () => {
    stubStorage({ panelGlass: true })
    stubMedia([LESS_TRANSPARENCY])
    const { host } = await render(field(70))
    expect(host.querySelector('[data-card-darkness-strip]')).toBeNull()
  })
})

describe('Motion as one row (call 5 ★B)', () => {
  const rain = wallpaperApi.recipes().find(recipe => recipe.key === 'rain')!
  const field = (props: Partial<Parameters<typeof SupporterMotionField>[0]> = {}) => <SupporterMotionField motion="shimmer" finish="glass" moving={null} wallpaperStill={false} onChoose={vi.fn()} {...props} />

  it('reads Still · Calm · Lively, Calm checked by default, each with a hint that says what moves', async () => {
    stubMedia([])
    const { host, rerender } = await render(field())
    expect([...host.querySelectorAll<HTMLInputElement>('input[name="supporter-motion"]')].map(input => [input.value, input.getAttribute('aria-label'), input.checked]))
      .toEqual([['motion-still', 'Still motion', false], ['motion-shimmer', 'Calm motion', true], ['motion-drift', 'Lively motion', false]])
    expect(hint(host)).toBe('A light sweeps across the title now and then. A wallpaper that moves follows chat.')
    await rerender(field({ motion: 'drift' }))
    expect(hint(host)).toBe('The title’s colours drift slowly. A wallpaper that moves follows chat.')
    await rerender(field({ motion: 'still' }))
    expect(hint(host)).toBe('Nothing moves: the title holds still, and so does a wallpaper that moves.')
    // Over a wallpaper that moves, the hint names it.
    await rerender(field({ motion: 'still', moving: rain, wallpaperStill: true }))
    expect(hint(host)).toBe('Nothing moves: the title holds still and Rain shows its still frame.')
  })

  it('says a title and wallpaper set apart earlier, checks neither, and any pick sets both', async () => {
    stubMedia([])
    const onChoose = vi.fn()
    const { host } = await render(field({ motion: 'shimmer', moving: rain, wallpaperStill: true, onChoose }))
    expect(host.querySelector('input[name="supporter-motion"]:checked')).toBeNull()
    expect(hint(host)).toBe('Set apart earlier: the title moves and Rain shows its still frame. Pick one to set both.')
    await act(async () => host.querySelector<HTMLInputElement>('input[value="motion-shimmer"]')!.click())
    expect(onChoose).toHaveBeenCalledWith('shimmer')
  })

  it('offers Play sample for a moving wallpaper, and under reduced motion says every look shows still instead', async () => {
    stubMedia([])
    const onPlaySample = vi.fn()
    const { host } = await render(field({ moving: rain, onPlaySample }))
    const play = host.querySelector<HTMLButtonElement>('.pulse-wallpaper-replay')!
    expect(play.textContent).toBe('Play sample')
    await act(async () => play.click())
    expect(onPlaySample).toHaveBeenCalledOnce()
    expect(host.querySelector('[data-supporter-reduced-motion]')).toBeNull()

    stubMedia([LESS_MOTION])
    const reduced = await render(field({ moving: rain, onPlaySample }))
    expect(reduced.host.querySelector('.pulse-wallpaper-replay')).toBeNull()
    expect(reduced.host.querySelector('[data-supporter-reduced-motion]')?.textContent).toBe('Your system asks for less motion, so every look shows still here.')
  })
})
