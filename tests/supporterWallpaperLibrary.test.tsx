// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NoSavedEmotes, PaintFollowsRow, SupporterWallpaperLibrary, WallpaperCanvas, usePaintFollows } from '../src/options/SupporterWallpaperField.tsx'
import type { PulseWallpaperPreference } from '../src/shared/storage.ts'
import { wallpaperApi } from '../src/supporter/wallpaper/index.ts'
import type { SupporterFinishId } from '../src/ui/supporterFinish.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// The Wallpaper tab of Your look's library (S1): shelf covers in one sideways row, the shelf's
// wallpapers four a row, and the line under them with Shuffle, Back and Off. The Supporter
// banner is its preview, covered in supporterLookSaves.test.tsx.
const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.unstubAllGlobals() })

function stubChrome(saved: Record<string, unknown> = {}) {
  const local: Record<string, unknown> = { ...saved }
  vi.stubGlobal('chrome', { runtime: { id: 'test-extension' }, storage: {
    local: {
      get: async (keys: string | string[]) => Object.fromEntries([keys].flat().filter(key => key in local).map(key => [key, local[key]])),
      set: async (items: Record<string, unknown>) => { Object.assign(local, items) },
      remove: async (keys: string | string[]) => { for (const key of [keys].flat()) delete local[key] },
    },
    onChanged: { addListener: () => undefined, removeListener: () => undefined },
  } })
  return local
}

/** The library as Settings holds it: the Paint being tried follows onPaint, as the Paint row does, and Paint follows the wallpaper sits in Look & paint (A, 1 Dec). */
async function mount(initial: PulseWallpaperPreference, initialFinish: SupporterFinishId | null = null, local: Record<string, unknown> = {}) {
  const store = stubChrome(local)
  const onPaint = vi.fn()
  const onPlaySample = vi.fn()
  const seen: { value: PulseWallpaperPreference; finish: SupporterFinishId | null; set: (next: PulseWallpaperPreference) => void } = { value: initial, finish: initialFinish, set: () => undefined }
  function Harness() {
    const [value, setValue] = useState(initial)
    const [finish, setFinish] = useState(initialFinish)
    const [follows, setFollows] = usePaintFollows()
    seen.value = value
    seen.finish = finish
    seen.set = setValue
    return <>
      <SupporterWallpaperLibrary value={value} finish={finish} follows={follows} disabled={false} onChange={setValue}
        onPaint={next => { onPaint(next); setFinish(next) }} onPlaySample={onPlaySample} />
      <PaintFollowsRow follows={follows} disabled={false} onChange={setFollows} />
    </>
  }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  cleanups.push(() => { act(() => root.unmount()); host.remove() })
  await act(async () => root.render(<Harness />))
  const button = (name: string) => [...host.querySelectorAll('button')].find(item => item.textContent === name)
  const input = (value: string) => host.querySelector<HTMLInputElement>(`input[value="${value}"]`)
  return {
    host, onPaint, onPlaySample, store, button, input,
    value: () => seen.value,
    finish: () => seen.finish,
    /** A change from outside the library: Revert, Equip look, or another tab. */
    set: async (next: PulseWallpaperPreference) => { await act(async () => seen.set(next)) },
    off: () => host.querySelector<HTMLButtonElement>('button[value="wallpaper-off"]')!,
    click: async (el: HTMLElement | null | undefined) => { await act(async () => el!.click()) },
    caption: () => host.querySelector('[data-wallpaper-caption] p')?.textContent,
    said: () => host.querySelector('[data-wallpaper-caption] > .pulse-visually-hidden')?.textContent,
    note: () => host.querySelector('.pulse-wallpaper-controls > .pulse-supporter-detail')?.textContent ?? '',
    tiles: () => [...host.querySelectorAll('.pulse-wallpaper-grid .pulse-supporter-wallpaper-thumb')].map(tile => tile.textContent),
    source: () => host.querySelector('.pulse-wallpaper-source'),
  }
}

const RECIPES = wallpaperApi.recipes()
const aurora = { key: 'aurora', seed: 1, scrim: 78 }

describe('Wallpaper library', () => {
  it('shows each shelf as a cover with a picture, its name and how many it holds, in one radio group', async () => {
    const view = await mount(aurora)
    const covers = [...view.host.querySelectorAll('.pulse-wallpaper-covers .pulse-wallpaper-cover')]
    // Moving first, then Night sky, Emotes, Pixel & retro and Art & patterns (backgrounds board, 30 Nov).
    expect(covers.map(cover => [cover.querySelector('b')?.textContent, cover.querySelector('small')?.textContent])).toEqual([
      ['Moving', '4 wallpapers'], ['Night sky', '6 wallpapers'], ['Emotes', '3 wallpapers'], ['Pixel & retro', '6 wallpapers'], ['Art & patterns', '11 wallpapers'],
    ])
    expect(covers.every(cover => cover.querySelector('canvas[aria-hidden="true"]'))).toBe(true)
    expect(RECIPES).toHaveLength(30)
    const radios = [...view.host.querySelectorAll<HTMLInputElement>('input[name="supporter-wallpaper-shelf"]')]
    expect(radios.map(radio => radio.getAttribute('aria-label'))).toEqual(['Moving, 4 wallpapers', 'Night sky, 6 wallpapers', 'Emotes, 3 wallpapers', 'Pixel & retro, 6 wallpapers', 'Art & patterns, 11 wallpapers'])
    expect(radios.filter(radio => radio.checked).map(radio => radio.value)).toEqual(['shelf-night'])
    expect(radios[0].closest('fieldset')?.querySelector('legend')?.textContent).toBe('Shelf')
    // Opening a shelf shows its wallpapers; it picks nothing.
    await view.click(view.input('shelf-retro'))
    expect(view.tiles()).toEqual(['Pixel city', 'Synthwave', 'Pixel peaks', 'Arcade stars', 'Dither sunset', 'Lava lamp'])
    expect(view.value()).toEqual(aurora)
  })

  it('shows the shelf\'s wallpapers as tiles with their whole names, the pick checked, and opens the worn one\'s shelf', async () => {
    const view = await mount({ key: 'swirl', seed: 4, scrim: 80 })
    expect(view.input('shelf-art')?.checked).toBe(true)
    expect(view.tiles()).toEqual(RECIPES.filter(recipe => recipe.shelf === 'art').map(recipe => recipe.name))
    expect(view.tiles()).toContain('Woodblock sea')
    const tiles = [...view.host.querySelectorAll<HTMLInputElement>('.pulse-wallpaper-grid input[name="supporter-wallpaper"]')]
    expect(tiles.filter(tile => tile.checked).map(tile => tile.value)).toEqual(['wallpaper-swirl'])
    expect(tiles[0].closest('fieldset')?.querySelector('legend')?.textContent).toBe('Wallpaper')
    // Each tile draws its own picture beside its name, which the label carries in full.
    expect(view.host.querySelectorAll('.pulse-wallpaper-grid canvas[aria-hidden="true"]')).toHaveLength(11)
    // Only tiles: no hidden filler slots leaving a blank row under the grid (A1 check, 30 Nov).
    expect(view.host.querySelector('.pulse-wallpaper-grid')?.children).toHaveLength(11)
  })

  it('names the pick and what it shows on the line under the grid, the words before the buttons', async () => {
    const view = await mount(aurora)
    expect(view.caption()).toBe('Aurora Green and violet curtains hanging in the open sky')
    expect(view.host.querySelector('[data-wallpaper-caption] p b')?.textContent).toBe('Aurora')
    await view.click(view.input('wallpaper-planet'))
    expect(view.caption()).toBe('Ringed planet A Saturn-coloured giant rising from the corner, its rings across the open sky')
    expect(view.host.querySelector('[data-wallpaper-caption] p')?.getAttribute('aria-live')).toBe('polite')
    // Picking one tries the Paint it looks best in.
    expect(view.onPaint).toHaveBeenLastCalledWith('etched')
    // Reading order is the order on screen: the name and what it shows, then Shuffle, Back and Off, then Shade (S1).
    const line = view.host.querySelector('[data-wallpaper-caption]')!
    expect([...line.children].map(child => child.tagName === 'P' ? 'words' : child.className)).toEqual(['words', 'pulse-wallpaper-caption-acts', 'pulse-visually-hidden', 'pulse-wallpaper-shade pulse-pill-range'])
    expect([...line.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Shuffle', 'Back', 'Off'])
  })

  it('Shuffle draws another layout on the same seed walk as before, kept to 1-97, and says so', async () => {
    const view = await mount(aurora)
    await view.click(view.button('Shuffle'))
    expect(view.value()).toEqual({ key: 'aurora', seed: 19, scrim: 78 })
    expect(view.said()).toBe('New layout of Aurora')
    expect(view.button('Shuffle')?.title).toBe('Same wallpaper, new layout')
    // Seed 95 is the one the walk maps to itself; Shuffle steps past it.
    const stuck = await mount({ key: 'aurora', seed: 95, scrim: 78 })
    await stuck.click(stuck.button('Shuffle'))
    expect(stuck.value().seed).not.toBe(95)
    for (let i = 0; i < 120; i++) await stuck.click(stuck.button('Shuffle'))
    expect(stuck.value().seed).toBeGreaterThanOrEqual(1)
    expect(stuck.value().seed).toBeLessThanOrEqual(97)
  })

  it('Shuffle never brings back a layout just left, Back\'s own steps included', async () => {
    const view = await mount(aurora)
    await view.click(view.button('Shuffle'))
    expect(view.value().seed).toBe(19)
    await view.click(view.button('Back'))
    expect(view.value().seed).toBe(1)
    await view.click(view.button('Shuffle'))
    expect(view.value().seed).not.toBe(19)
    expect(view.value().seed).not.toBe(1)
    // Many presses in a row never repeat any of the last few, and never stick.
    const shown = [view.value().seed]
    for (let i = 0; i < 40; i++) {
      await view.click(view.button('Shuffle'))
      const seed = view.value().seed
      expect(shown.slice(-5)).not.toContain(seed)
      expect(seed).toBeGreaterThanOrEqual(1)
      expect(seed).toBeLessThanOrEqual(97)
      shown.push(seed)
    }
  })

  it('Back steps back through the last 5 layouts and picks, and is off when there is nothing to go back to', async () => {
    const view = await mount(aurora)
    expect(view.button('Back')?.disabled).toBe(true)
    const seeds: number[] = []
    for (let i = 0; i < 6; i++) { seeds.push(view.value().seed); await view.click(view.button('Shuffle')) }
    expect(view.button('Back')?.title).toBe('Back to the last layout')
    for (const seed of seeds.slice(-5).reverse()) {
      await view.click(view.button('Back'))
      expect(view.value()).toEqual({ key: 'aurora', seed, scrim: 78 })
    }
    expect(view.said()).toBe('Last layout of Aurora')
    // Only five are kept: the sixth is gone.
    expect(view.button('Back')?.disabled).toBe(true)

    // A pick is a step too: Back returns to the wallpaper before it.
    await view.click(view.input('wallpaper-planet'))
    expect(view.button('Back')?.title).toBe('Back to Aurora')
    await view.click(view.button('Back'))
    expect(view.value().key).toBe('aurora')
    expect(view.input('wallpaper-aurora')?.checked).toBe(true)
  })

  it('Back brings back the Paint tried at that step, not the wallpaper\'s own', async () => {
    const view = await mount(aurora, 'halo')
    await view.click(view.input('wallpaper-planet'))
    expect(view.finish()).toBe('etched')
    await view.click(view.button('Back'))
    expect(view.value().key).toBe('aurora')
    expect(view.onPaint).toHaveBeenLastCalledWith('halo')
    expect(view.finish()).toBe('halo')
    // With Paint follows the wallpaper off, Back leaves the Paint alone.
    await view.click(view.input('wallpaper-planet'))
    await view.click(view.host.querySelector<HTMLInputElement>('#supporter-wallpaper-paint-follows'))
    const calls = view.onPaint.mock.calls.length
    await view.click(view.button('Back'))
    expect(view.value().key).toBe('aurora')
    expect(view.onPaint.mock.calls).toHaveLength(calls)
  })

  it('Back passes over a step that matches what shows now, after a change from outside', async () => {
    const view = await mount(aurora)
    await view.click(view.button('Shuffle'))
    // Revert puts back the very layout Back would step to: nothing is left to do.
    await view.set(aurora)
    expect(view.button('Back')?.disabled).toBe(true)

    await view.click(view.input('wallpaper-planet'))
    await view.click(view.button('Shuffle'))
    expect(view.value()).toEqual({ key: 'planet', seed: 19, scrim: 78 })
    // Another tab puts back Ringed planet's first layout: Back skips it and goes to Aurora.
    await view.set({ key: 'planet', seed: 1, scrim: 78 })
    expect(view.button('Back')?.title).toBe('Back to Aurora')
    await view.click(view.button('Back'))
    expect(view.value()).toEqual(aurora)
    expect(view.button('Back')?.disabled).toBe(true)
  })

  it('warns on Shuffle where only small details change, and no wallpaper says One layout since every one moves with the seed', async () => {
    // Measured 30 Nov: each wallpaper at seeds 1, 19, 41, 61 and 88 changes some pixels, so none says One layout now.
    for (const key of ['wave', 'synth', 'moon', 'eclipse', 'emoon', 'econst', 'emoterain', 'rain', 'snow', 'meteorspike']) {
      const small = await mount({ key, seed: 1, scrim: 78 })
      expect(small.button('Shuffle')?.title).toBe('Same wallpaper, new layout (only small details change on this one)')
      expect(small.host.querySelector('.pulse-wallpaper-one')).toBeNull()
    }
    for (const key of ['aurora', 'milky', 'enight', 'pcity']) {
      const big = await mount({ key, seed: 1, scrim: 78 })
      expect(big.button('Shuffle')?.title).toBe('Same wallpaper, new layout')
    }
  })

  it('keeps Off as its own quiet button at the end of the line, pressed while no wallpaper shows', async () => {
    const view = await mount(aurora)
    const off = view.off()
    expect(off.closest('.pulse-wallpaper-caption-acts')).not.toBeNull()
    expect(off.getAttribute('aria-label')).toBe('Wallpaper off')
    expect(off.getAttribute('aria-pressed')).toBe('false')
    expect(off.hasAttribute('aria-disabled')).toBe(false)
    // Not one of the tiles' radios, so arrow keys through the tiles never reach it; it is its own Tab stop.
    expect(view.host.querySelectorAll('input[value="wallpaper-off"]')).toHaveLength(0)
    expect(off.tabIndex).toBe(0)
    await view.click(off)
    expect(view.value()).toEqual({ key: null, seed: 1, scrim: 78 })
    expect(view.off().getAttribute('aria-pressed')).toBe('true')
    expect(view.off().title).toBe('Turn Aurora back on')
    // The board's no-wallpaper line; Shuffle stays in the bar with nothing to shuffle.
    expect(view.caption()).toBe('No wallpaper The panel sits on Twitch as it is. Off again brings back the last one.')
    expect(view.button('Shuffle')?.disabled).toBe(true)
    expect(view.host.querySelector('[data-supporter-wallpaper]')?.getAttribute('data-supporter-wallpaper')).toBe('off')
    expect([...view.host.querySelectorAll<HTMLInputElement>('.pulse-wallpaper-grid input')].some(tile => tile.checked)).toBe(false)
    // Pressed again, it brings back the wallpaper before, layout and all.
    await view.click(view.off())
    expect(view.value()).toEqual(aurora)
    expect(view.off().getAttribute('aria-pressed')).toBe('false')
    // Off then a pick: the wallpaper before Off is one Back away.
    await view.click(view.off())
    await view.click(view.input('wallpaper-milky'))
    expect(view.button('Back')?.title).toBe('Back to Aurora')

    // Off from the start has nothing to bring back: it says so and stays a Tab stop.
    const fresh = await mount({ key: null, seed: 1, scrim: 78 })
    expect(fresh.off().getAttribute('aria-pressed')).toBe('true')
    expect(fresh.off().getAttribute('aria-disabled')).toBe('true')
    expect(fresh.off().title).toBe('Pick a wallpaper to turn one on')
    await fresh.click(fresh.off())
    expect(fresh.value().key).toBeNull()
  })

  it('says where the Emotes shelf gets its pictures: nothing saved yet, one line saying why, and no stand-in faces', async () => {
    const view = await mount(aurora)
    expect(view.source()).toBeNull()
    await view.click(view.input('shelf-chat'))
    expect(view.source()?.textContent).toBe('Open a live stream with Pulse and its emotes show here.')
    expect(view.host.textContent).not.toContain('stand-in')
    await view.click(view.input('wallpaper-econst'))
    expect(view.caption()).toBe('Emote constellation The top emote, traced in sharp stars across the open sky')
    // Wearing an Emotes wallpaper, the sample says it (NoSavedEmotes, line): not this line as well.
    expect(view.source()).toBeNull()
    // Another shelf open, the worn wallpaper is still made of emotes: still said once, in the sample.
    await view.click(view.input('shelf-night'))
    expect(view.source()).toBeNull()
    await view.click(view.input('wallpaper-aurora'))
    expect(view.source()).toBeNull()
  })

  it('marks the Emotes cover with a quiet word while none are saved, once, never stand-in faces', async () => {
    const view = await mount(aurora)
    const empty = (scope: ParentNode) => [...scope.querySelectorAll('.pulse-wallpaper-empty')]
    // The Emotes cover alone: the other covers draw their own skies.
    expect(empty(view.host).map(word => [word.closest('.pulse-wallpaper-cover')?.getAttribute('data-shelf'), word.textContent, word.getAttribute('aria-hidden')]))
      .toEqual([['chat', 'No emotes saved yet', 'true']])
    await view.click(view.input('shelf-chat'))
    // Said once, on the cover: the tiles under it don't repeat it (1 Dec).
    expect(empty(view.host.querySelector('.pulse-wallpaper-grid')!)).toHaveLength(0)
    // On the Moving shelf only Emote rain is made of emotes.
    await view.click(view.input('shelf-moving'))
    expect(empty(view.host.querySelector('.pulse-wallpaper-grid')!).map(word => word.closest('label')?.querySelector('input')?.value)).toEqual(['wallpaper-emoterain'])
  })

  it("draws the last live stream's emotes, saved on this device, names their stream and forgets them on Forget", async () => {
    const kekw = { name: 'KEKW', url: 'https://static-cdn.jtvnw.net/emoticons/v2/kekw/default/dark/2.0', n: 9 }
    const pog = { name: 'PogU', url: 'https://cdn.7tv.app/emote/pogu/2x.webp', n: 4 }
    const faces = [kekw, pog].map(emote => { const face = document.createElement('canvas'); face.dataset.src = emote.url; return face })
    // PogU loads first or KEKW fails: the counts follow each picture by its address.
    const load = vi.spyOn(wallpaperApi, 'loadSprites').mockResolvedValue([faces[1]])
    const set = vi.spyOn(wallpaperApi, 'setSprites')
    const saved = { channel: 'streamer', at: new Date(2026, 10, 28, 12).getTime(), emotes: [kekw, pog] }
    const view = await mount({ key: 'enight', seed: 1, scrim: 78 }, null, { pulseLastStreamEmotes: saved })
    expect(load).toHaveBeenCalledWith([kekw.url, pog.url])
    expect(set).toHaveBeenLastCalledWith([faces[1]], [kekw, pog])
    const line = view.source()!
    expect(line.textContent).toBe('Emotes from streamer\u2019s stream on Nov 28. Saved on this device only.Forget')
    // Saved: no empty word on the cover or the tiles.
    expect(view.host.querySelector('.pulse-wallpaper-empty')).toBeNull()
    expect([...line.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual([kekw.url, pog.url])
    // The pictures are decoration: the words say it all.
    expect(line.querySelector('.pulse-wallpaper-source-faces')?.getAttribute('aria-hidden')).toBe('true')
    await view.click([...line.querySelectorAll('button')].find(button => button.textContent === 'Forget'))
    expect(view.store.pulseLastStreamEmotes).toBeUndefined()
    expect(set).toHaveBeenLastCalledWith([], undefined)
    expect(view.host.querySelector('.pulse-wallpaper-cover[data-shelf="chat"] .pulse-wallpaper-empty')).not.toBeNull()
    // The worn wallpaper is made of emotes, so the sample (NoSavedEmotes, line) says how to get them: the source line stays quiet.
    expect(view.source()).toBeNull()
    load.mockRestore()
    set.mockRestore()
  })

  it('shows Moving or Still only for a Moving wallpaper, saves Still only when picked, and plays the sample again on request', async () => {
    const view = await mount(aurora)
    expect(view.host.querySelector('.pulse-wallpaper-motion')).toBeNull()
    await view.click(view.input('shelf-moving'))
    await view.click(view.input('wallpaper-rain'))
    const motion = () => view.host.querySelector('.pulse-wallpaper-motion')
    expect(motion()?.querySelector('[role="radiogroup"], [role="group"]')?.getAttribute('aria-label')).toBe('Motion')
    expect(motion()?.textContent).toContain("Moves with chat and settles when it\u2019s quiet. The preview plays a sample pace.")
    await view.click([...motion()!.querySelectorAll('button')].find(button => button.textContent === 'Play sample'))
    expect(view.onPlaySample).toHaveBeenCalledTimes(1)
    await view.click([...motion()!.querySelectorAll<HTMLElement>('[role="radio"], button')].find(item => item.textContent === 'Still'))
    expect(view.value()).toEqual({ key: 'rain', seed: 1, scrim: 78, still: true })
    expect(motion()?.textContent).toContain('Its still frame, whatever chat is doing.')
    expect([...motion()!.querySelectorAll('button')].some(button => button.textContent === 'Play sample')).toBe(false)
    // Frost keeps Still.
    await view.click([...view.host.querySelectorAll<HTMLElement>('.pulse-wallpaper-frost:not(.pulse-wallpaper-motion) [role="radio"], .pulse-wallpaper-frost:not(.pulse-wallpaper-motion) button')].find(item => item.textContent === 'Steady'))
    expect(view.value()).toEqual({ key: 'rain', seed: 1, scrim: 78, frost: 'steady', still: true })
    await view.click([...motion()!.querySelectorAll<HTMLElement>('[role="radio"], button')].find(item => item.textContent === 'Moving'))
    expect(view.value()).toEqual({ key: 'rain', seed: 1, scrim: 78, frost: 'steady' })
  })

  it('greys out Moving with the reason while the computer asks for less motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion'), addEventListener: () => undefined, removeEventListener: () => undefined }))
    const view = await mount({ key: 'snow', seed: 1, scrim: 78 })
    const motion = view.host.querySelector<HTMLFieldSetElement>('.pulse-wallpaper-motion')!
    expect(motion.disabled).toBe(true)
    expect(motion.textContent).toContain('Your computer asks for less motion, so it shows its still frame.')
    expect([...motion.querySelectorAll('button')].some(button => button.textContent === 'Play sample')).toBe(false)
  })

  it('turns off every choice in the Wallpaper group, Shuffle, Back and Off with it, while the card is disabled', async () => {
    stubChrome()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove() })
    await act(async () => root.render(<SupporterWallpaperLibrary value={aurora} finish={null} disabled onChange={() => undefined} onPaint={() => undefined} />))
    const group = [...host.querySelectorAll('fieldset')].find(set => set.querySelector('legend')?.textContent === 'Wallpaper')!
    const controls = [...group.querySelectorAll('input, button')]
    expect(controls.map(control => control.textContent || control.getAttribute('value'))).toEqual(expect.arrayContaining(['wallpaper-aurora', 'Shuffle', 'Back', 'Off']))
    expect(controls.filter(control => !control.matches(':disabled'))).toEqual([])
    expect([...host.querySelectorAll('input[name="supporter-wallpaper-shelf"]')].every(input => input.matches(':disabled'))).toBe(true)
  })

  describe('keyboard', () => {
    it('labels the covers arrows, shows one only while covers are out of view that way, and scrolls smoothly unless motion is reduced', async () => {
      const view = await mount(aurora)
      const row = view.host.querySelector<HTMLElement>('.pulse-wallpaper-covers')!
      const earlier = view.host.querySelector<HTMLButtonElement>('[aria-label="Earlier shelves"]')!
      const more = view.host.querySelector<HTMLButtonElement>('[aria-label="More shelves"]')!
      // Every cover fits: no arrows.
      expect([earlier.hidden, more.hidden]).toEqual([true, true])
      Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 434 })
      Object.defineProperty(row, 'clientWidth', { configurable: true, value: 300 })
      await act(async () => row.dispatchEvent(new Event('scroll')))
      expect([earlier.hidden, more.hidden]).toEqual([true, false])
      const scrollBy = vi.fn((options: ScrollToOptions) => { row.scrollLeft += options.left ?? 0; row.dispatchEvent(new Event('scroll')) })
      row.scrollBy = scrollBy as unknown as typeof row.scrollBy
      more.focus()
      await view.click(more)
      expect(scrollBy).toHaveBeenLastCalledWith({ left: 220, behavior: 'smooth' })
      // At the end the arrow that hides hands keyboard focus to the other.
      expect([earlier.hidden, more.hidden]).toEqual([false, true])
      expect(document.activeElement).toBe(earlier)
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }))
      await view.click(earlier)
      expect(scrollBy).toHaveBeenLastCalledWith({ left: -220, behavior: 'auto' })
    })

    it('hands focus on when a resize hides the focused arrow', async () => {
      const observers: Array<{ target?: Element; callback: () => void }> = []
      vi.stubGlobal('ResizeObserver', class {
        entry: { target?: Element; callback: () => void }
        constructor(callback: () => void) { this.entry = { callback }; observers.push(this.entry) }
        observe(target: Element) { this.entry.target = target }
        disconnect() { /* nothing to let go of */ }
      })
      const view = await mount(aurora)
      const row = view.host.querySelector<HTMLElement>('.pulse-wallpaper-covers')!
      const more = view.host.querySelector<HTMLButtonElement>('[aria-label="More shelves"]')!
      const resize = async () => { await act(async () => { for (const entry of observers) if (entry.target === row) entry.callback() }) }
      Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 434 })
      Object.defineProperty(row, 'clientWidth', { configurable: true, value: 300 })
      await resize()
      expect(more.hidden).toBe(false)
      more.focus()
      // The window grows until every cover fits: both arrows hide, and focus goes to the open shelf's cover.
      Object.defineProperty(row, 'clientWidth', { configurable: true, value: 434 })
      await resize()
      expect(more.hidden).toBe(true)
      expect(document.activeElement).toBe(view.input('shelf-night'))
    })

    it('moves focus to Shuffle when Back runs out', async () => {
      const view = await mount(aurora)
      await view.click(view.button('Shuffle'))
      const back = view.button('Back')!
      back.focus()
      await view.click(back)
      expect(back.disabled).toBe(true)
      expect(document.activeElement).toBe(view.button('Shuffle'))
    })

  })
})

describe('Impression, sunrise', () => {
  it('leads every list and the Art & patterns row', async () => {
    expect(RECIPES[0]).toMatchObject({ key: 'sunrise', name: 'Impression, sunrise', shelf: 'art', paint: 'etched' })
    expect(RECIPES[0].description).toContain('Its sun sits behind the top glass and glows through it; its orange reflection shows between the cards.')
    expect(RECIPES[0].description).not.toContain('reads')
    expect(RECIPES.filter(recipe => recipe.shelf === 'art')[0].key).toBe('sunrise')
    const view = await mount({ key: null, seed: 1, scrim: 78 })
    // Nothing picked: Off is pressed, and it is first on its own shelf.
    expect(view.off().getAttribute('aria-pressed')).toBe('true')
    expect(view.host.querySelector('.pulse-wallpaper-library')?.getAttribute('data-supporter-wallpaper')).toBe('off')
    await view.click(view.input('shelf-art'))
    expect(view.tiles()[0]).toBe('Impression, sunrise')
    await view.click(view.input('wallpaper-sunrise'))
    expect(view.value()).toEqual({ key: 'sunrise', seed: 1, scrim: 78 })
    expect(view.caption()).toBe(`Impression, sunrise ${RECIPES[0].description}`)
    // Picking it tries the Paint it was drawn for.
    expect(view.onPaint).toHaveBeenLastCalledWith('etched')
  })
})

/** Moves a range input the way a person does, so React's onChange runs. */
async function slide(input: HTMLInputElement, to: number) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(to))
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('Frost switch and card shade', () => {
  it('offers Adapts and Steady, saving Steady only when picked', async () => {
    const view = await mount(aurora)
    const group = view.host.querySelector('.pulse-wallpaper-frost [role="radiogroup"]')!
    expect(group.getAttribute('aria-label')).toBe('Frost')
    const radios = [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    expect(radios.map(radio => [radio.textContent, radio.getAttribute('aria-checked')])).toEqual([['Adapts', 'true'], ['Steady', 'false']])
    expect(view.host.querySelector('.pulse-wallpaper-frost .pulse-settings-hint')?.textContent).toContain('never less than the card shade')
    await view.click(radios[1])
    expect(view.value()).toEqual({ ...aurora, frost: 'steady' })
    expect(view.host.querySelector('.pulse-wallpaper-frost .pulse-settings-hint')?.textContent).toContain('Nothing changes as you scroll')
    expect(view.host.querySelector('.pulse-wallpaper-frost .pulse-settings-hint')?.textContent).toContain('never less than the card shade')
    await view.click(radios[0])
    expect(view.value().frost ?? 'adapt').toBe('adapt')
  })

  // S1 (29 Nov): Shade sits at the end of the bar under the tiles; Frost stays below it.
  it('keeps the card shade slider in the bar under the tiles, a floor kept in scrim from 40, Frost kept with it', async () => {
    const view = await mount({ ...aurora, frost: 'steady' })
    const shade = view.host.querySelector<HTMLLabelElement>('label.pulse-wallpaper-shade')!
    expect(shade.parentElement?.hasAttribute('data-wallpaper-caption')).toBe(true)
    expect(shade.nextElementSibling).toBeNull()
    const range = shade.querySelector<HTMLInputElement>('input[type="range"]')!
    // A value stored under the old 70-95 range still shows as it was.
    expect([range.min, range.max, range.step, range.value]).toEqual(['40', '95', '5', '78'])
    expect(shade.querySelector('span')?.textContent).toBe('Shade')
    expect(range.getAttribute('aria-label')).toBe('Card shade, at least 78%')
    expect(shade.querySelector('output')?.textContent).toBe('78%')
    await slide(range, 90)
    expect(view.value()).toEqual({ key: 'aurora', seed: 1, scrim: 90, frost: 'steady' })
    expect(shade.querySelector('output')?.textContent).toBe('90%')
    // Down to the new default floor, 40.
    await slide(range, 40)
    expect(view.value().scrim).toBe(40)
    expect(shade.querySelector('output')?.textContent).toBe('40%')
    await slide(range, 90)
    // Switching Frost keeps the shade.
    await view.click(view.host.querySelectorAll<HTMLButtonElement>('.pulse-wallpaper-frost [role="radio"]')[0])
    expect(view.value()).toEqual({ key: 'aurora', seed: 1, scrim: 90 })
    // With no wallpaper, Frost and Card shade are left out and take no room.
    await view.click(view.off())
    expect(view.host.querySelector('label.pulse-wallpaper-shade')).toBeNull()
    expect(view.host.querySelector('.pulse-wallpaper-frost')).toBeNull()
    // A wallpaper brings them back, with the shade as it was left.
    await view.set({ ...view.value(), key: 'aurora' })
    expect(view.host.querySelector('label.pulse-wallpaper-shade output')?.textContent).toBe('90%')
    expect(view.host.querySelector('.pulse-wallpaper-frost [role="radiogroup"]')).not.toBeNull()
  })

  // 30 Nov: with Windows transparency effects off, every card is solid, so neither control changes anything.
  it('greys out Frost and Card shade and says why while the computer keeps cards solid', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-transparency: reduce)', media: query,
      addEventListener: () => undefined, removeEventListener: () => undefined,
    }))
    const view = await mount(aurora)
    expect(view.host.querySelector<HTMLInputElement>('label.pulse-wallpaper-shade input[type="range"]')!.disabled).toBe(true)
    expect(view.host.querySelector<HTMLFieldSetElement>('fieldset.pulse-wallpaper-frost')!.disabled).toBe(true)
    expect(view.host.querySelector('.pulse-wallpaper-frost .pulse-settings-hint')?.textContent)
      .toBe('Your computer’s transparency effects are off, so cards stay solid.')
    // The wallpaper itself can still be picked.
    expect(view.off().disabled).toBe(false)
  })
})

describe('the sample stage', () => {
  it('plays a Moving wallpaper at a sample pace for a few seconds, then settles; Play sample plays it again; Still never moves', async () => {
    vi.useFakeTimers()
    stubChrome()
    const size = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(340)
    const tall = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(560)
    const pace = vi.fn()
    const stop = vi.fn()
    const motion = vi.spyOn(wallpaperApi, 'motion').mockReturnValue({ pace, stop })
    const paint = vi.spyOn(wallpaperApi, 'paint').mockReturnValue(true)
    const rain = RECIPES.find(recipe => recipe.key === 'rain')!
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove(); size.mockRestore(); tall.mockRestore(); motion.mockRestore(); paint.mockRestore(); vi.useRealTimers() })
    await act(async () => root.render(<WallpaperCanvas recipe={rain} paint="none" seed={1} play={0} />))
    // The sky alone on the canvas; the drops run on the layer over it.
    expect(paint).toHaveBeenLastCalledWith(expect.any(HTMLCanvasElement), 'rain', 'none', 1, true)
    expect(pace).toHaveBeenCalledTimes(1)
    expect(pace.mock.calls[0][0]).toBe(1.4)
    await act(async () => { vi.advanceTimersByTime(4000) })
    expect(pace).toHaveBeenLastCalledWith(0)
    await act(async () => root.render(<WallpaperCanvas recipe={rain} paint="none" seed={1} play={1} />))
    expect(pace).toHaveBeenCalledTimes(3)
    // Each play is a new spike, so a Meteor on a spike crosses each time.
    expect(pace.mock.calls[2][1]).not.toBe(pace.mock.calls[0][1])
    // Still: no motion, the whole still frame.
    await act(async () => root.render(<WallpaperCanvas recipe={rain} paint="none" seed={1} />))
    expect(stop).toHaveBeenCalled()
    expect(paint).toHaveBeenLastCalledWith(expect.any(HTMLCanvasElement), 'rain', 'none', 1, false)
    expect(motion).toHaveBeenCalledTimes(1)
  })

  it('moves for real: its layer lies over the stage, snow spawns and falls while the sample plays, and the loop ends once it settles', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    stubChrome()
    // Frames run when the test says, 33 ms apart, on the engine's own clock.
    let now = 1000
    const queue: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => queue.push(callback))
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now)
    // jsdom has no 2D canvas: a stand-in that records where each flake (a circle) is drawn.
    let drawn: number[] = []
    const fields: Record<string | symbol, unknown> = {}
    const context = new Proxy(fields, {
      get: (_, name) => name === 'arc' ? (_x: number, y: number) => { drawn.push(y) } : name in fields ? fields[name] : () => ({ addColorStop: () => undefined }),
      set: (_, name, value) => { fields[name] = value; return true },
    })
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => context) as never)
    const size = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(340)
    const tall = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(560)
    const paint = vi.spyOn(wallpaperApi, 'paint').mockReturnValue(true)
    const snow = RECIPES.find(recipe => recipe.key === 'snow')!
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove(); clock.mockRestore(); getContext.mockRestore(); size.mockRestore(); tall.mockRestore(); paint.mockRestore(); vi.useRealTimers() })
    const frame = () => { now += 33; drawn = []; for (const callback of queue.splice(0)) callback(now); return drawn }
    await act(async () => root.render(<WallpaperCanvas className="pulse-supporter-stage-wallpaper" recipe={snow} paint="none" seed={1} play={0} />))
    // The layer lies over its canvas, whatever the page's own layout (the stage's canvas is in its flow).
    const layer = host.querySelector<HTMLCanvasElement>('canvas[data-motion="snow"]')!
    expect([layer.style.position, layer.style.width, layer.style.height]).toEqual(['absolute', '340px', '560px'])
    // A second of the sample: flakes appear and fall, frame after frame.
    const frames = Array.from({ length: 30 }, frame)
    expect(frames[29].length).toBeGreaterThan(5)
    expect(Math.max(...frames[20])).toBeGreaterThan(Math.max(...frames[10]))
    expect(frames[29]).not.toEqual(frames[28])
    // The sample ends 4 s in (its spike with it): they fade within 240 ms and the loop stops asking for frames.
    now += 4000 - 30 * 33
    await act(async () => { vi.advanceTimersByTime(4000) })
    let left = 0
    while (queue.length && left < 30) { frame(); left++ }
    expect(left).toBeLessThanOrEqual(9)
    expect(queue).toHaveLength(0)
    expect(frame()).toEqual([])
    // Play sample: it moves again.
    await act(async () => root.render(<WallpaperCanvas className="pulse-supporter-stage-wallpaper" recipe={snow} paint="none" seed={1} play={1} />))
    expect(queue.length).toBeGreaterThan(0)
    const again = Array.from({ length: 15 }, frame)
    expect(again[14].length).toBeGreaterThan(0)
  })

  it('says under an Emotes sample with none saved where its emotes come from, in the shelf\u2019s words', async () => {
    const load = vi.spyOn(wallpaperApi, 'loadSprites').mockResolvedValue([])
    const emoterain = RECIPES.find(recipe => recipe.key === 'emoterain')!
    const rain = RECIPES.find(recipe => recipe.key === 'rain')!
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove(); load.mockRestore() })
    stubChrome()
    await act(async () => root.render(<><NoSavedEmotes recipe={emoterain} line /><NoSavedEmotes recipe={rain} line /></>))
    expect(host.textContent).toBe('Open a live stream with Pulse and its emotes show here.')
    expect(host.querySelector('img, canvas')).toBeNull()
    act(() => root.render(null))
    stubChrome({ pulseLastStreamEmotes: { channel: 'streamer', at: Date.now(), emotes: [{ name: 'KEKW', url: 'https://static-cdn.jtvnw.net/emoticons/v2/kekw/default/dark/2.0', n: 9 }] } })
    await act(async () => root.render(<NoSavedEmotes recipe={emoterain} line />))
    expect(host.textContent).toBe('')
  })
})
