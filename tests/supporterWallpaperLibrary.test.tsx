// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NoSavedEmotes, PaintFollowsRow, SupporterWallpaperLibrary, wallpaperCount, WALLPAPER_FAMILIES, WallpaperCanvas, usePaintFollows, wallpaperRecipe } from '../src/options/SupporterWallpaperField.tsx'
import type { PulseWallpaperPreference } from '../src/shared/storage.ts'
import { wallpaperApi } from '../src/supporter/wallpaper/index.ts'
import type { SupporterFinishId } from '../src/ui/supporterFinish.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Wallpaper in Looks (wallpaper rehaul call 2 ★B, 11 Dec): six family covers, the open family's
// styles as chips, and the line under them with Shuffle, Back and Off. The Supporter banner is
// its preview, covered in supporterLookSaves.test.tsx; Motion and Islands have their own rows.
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
        onPaint={next => { onPaint(next); setFinish(next) }} />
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
    host, onPaint, store, button, input,
    value: () => seen.value,
    finish: () => seen.finish,
    /** A change from outside the library: Revert, Equip look, or another tab. */
    set: async (next: PulseWallpaperPreference) => { await act(async () => seen.set(next)) },
    off: () => host.querySelector<HTMLButtonElement>('button[value="wallpaper-off"]')!,
    click: async (el: HTMLElement | null | undefined) => { await act(async () => el!.click()) },
    caption: () => host.querySelector('[data-wallpaper-caption] p')?.textContent,
    said: () => host.querySelector('[data-wallpaper-caption] > .pulse-visually-hidden')?.textContent,
    note: () => host.querySelector('.pulse-wallpaper-controls > .pulse-supporter-detail')?.textContent ?? '',
    tiles: () => [...host.querySelectorAll('.pulse-wallpaper-styles .pulse-supporter-tile')].map(tile => tile.textContent),
    source: () => host.querySelector('.pulse-wallpaper-source'),
  }
}

const RECIPES = wallpaperApi.recipes()
const aurora = { key: 'aurora', seed: 1, scrim: 78 }
const names = (keys: string[]) => keys.map(key => RECIPES.find(recipe => recipe.key === key)!.name)

describe('Wallpaper library', () => {
  it('shows the six families as covers with a picture, a name and how many they hold, in one radio group', async () => {
    const view = await mount(aurora)
    const covers = [...view.host.querySelectorAll('.pulse-wallpaper-families .pulse-wallpaper-cover')]
    expect(covers.map(cover => [cover.querySelector('b')?.textContent, cover.querySelector('small')?.textContent])).toEqual([
      ['Night sky', '7 wallpapers'], ['Weather', '2 wallpapers'], ['Emotes', '5 wallpapers'], ['Pixel & retro', '6 wallpapers'], ['Paintings', '3 wallpapers'], ['Patterns', '8 wallpapers'],
    ])
    expect(covers.every(cover => cover.querySelector('canvas[aria-hidden="true"]'))).toBe(true)
    expect(RECIPES).toHaveLength(31)
    expect(wallpaperCount()).toBe('31 wallpapers in 6 families')
    const radios = [...view.host.querySelectorAll<HTMLInputElement>('input[name="supporter-wallpaper-family"]')]
    expect(radios.map(radio => radio.getAttribute('aria-label'))).toEqual(['Night sky, 7 wallpapers', 'Weather, 2 wallpapers', 'Emotes, 5 wallpapers', 'Pixel & retro, 6 wallpapers', 'Paintings, 3 wallpapers', 'Patterns, 8 wallpapers'])
    expect(radios.filter(radio => radio.checked).map(radio => radio.value)).toEqual(['family-night'])
    expect(radios[0].closest('fieldset')?.querySelector('legend')?.textContent).toBe('Family')
    // Opening the worn one's family changes nothing.
    await view.click(view.input('family-night'))
    expect(view.value()).toEqual(aurora)
    // Another family opens its styles and tries its cover, in its Paint.
    await view.click(view.input('family-retro'))
    expect(view.tiles()).toEqual(names(['pcity', 'synth', 'ppeaks', 'arcade', 'dither', 'lava']))
    expect(view.value()).toEqual({ ...aurora, key: 'pcity' })
    expect(view.input('wallpaper-pcity')?.checked).toBe(true)
    // Its cover is the one the family shows, and Back takes it away again.
    expect(view.button('Back')?.title).toBe('Back to Aurora')
  })

  it('keeps every one of the 31 wallpapers reachable, each in one family, saved keys unchanged', async () => {
    const listed = WALLPAPER_FAMILIES.flatMap(family => family.styles.map(recipe => recipe.key))
    expect([...listed].sort()).toEqual(RECIPES.map(recipe => recipe.key).sort())
    expect(new Set(listed).size).toBe(listed.length)
    // Every style is a chip in its family, with the engine's own key as its value.
    const view = await mount(aurora)
    const seen: string[] = []
    for (const family of WALLPAPER_FAMILIES) {
      await view.click(view.input(`family-${family.key}`))
      seen.push(...[...view.host.querySelectorAll<HTMLInputElement>('.pulse-wallpaper-styles input[name="supporter-wallpaper"]')].map(input => input.value.replace('wallpaper-', '')))
    }
    expect(seen.sort()).toEqual(RECIPES.map(recipe => recipe.key).sort())
    // The Moving shelf's four went to the families they look like.
    const familyOf = (key: string) => WALLPAPER_FAMILIES.find(family => family.styles.some(recipe => recipe.key === key))?.key
    expect(['rain', 'snow', 'meteorspike', 'emoterain'].map(familyOf)).toEqual(['weather', 'weather', 'night', 'emotes'])
  })

  it('shows the family\'s styles as chips by name, the pick checked, and opens the worn one\'s family', async () => {
    const view = await mount({ key: 'swirl', seed: 4, scrim: 80 })
    expect(view.input('family-paintings')?.checked).toBe(true)
    expect(view.tiles()).toEqual(['Impression, sunrise', 'Woodblock sea', 'Swirling stars'])
    const chips = [...view.host.querySelectorAll<HTMLInputElement>('.pulse-wallpaper-styles input[name="supporter-wallpaper"]')]
    expect(chips.filter(chip => chip.checked).map(chip => chip.value)).toEqual(['wallpaper-swirl'])
    expect(chips[0].closest('fieldset')?.querySelector('legend')?.textContent).toBe('Paintings styles')
    // Chips are words only: the covers carry the pictures.
    expect(view.host.querySelectorAll('.pulse-wallpaper-styles canvas')).toHaveLength(0)
    // A style picked from elsewhere (a look, Revert) opens its own family.
    await view.set({ key: 'snow', seed: 1, scrim: 80 })
    expect(view.input('family-weather')?.checked).toBe(true)
    expect(view.tiles()).toEqual(['Rain', 'Snow that settles'])
  })

  it('still reads a retired wallpaper id saved earlier, as the wallpaper it now draws', async () => {
    for (const [old, now] of [['nebula', 'aurora'], ['night', 'milky'], ['trails', 'meteors'], ['sticker', 'enight'], ['popart', 'emoon']] as const) {
      expect(wallpaperRecipe(old)?.key, old).toBe(now)
      const view = await mount({ key: old, seed: 3, scrim: 60 })
      expect(view.input(`wallpaper-${now}`)?.checked, old).toBe(true)
      expect(view.caption()?.startsWith(wallpaperRecipe(now)!.name), old).toBe(true)
      // Nothing is rewritten until a pick.
      expect(view.value()).toEqual({ key: old, seed: 3, scrim: 60 })
    }
    expect(wallpaperRecipe('unknownkey')).toBeNull()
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
    // Reading order is the order on screen: the name and what it shows, then Shuffle, Back and Off (S1). Card darkness has its own row now.
    const line = view.host.querySelector('[data-wallpaper-caption]')!
    expect([...line.children].map(child => child.tagName === 'P' ? 'words' : child.className)).toEqual(['words', 'pulse-wallpaper-caption-acts', 'pulse-visually-hidden'])
    expect(view.host.querySelector('label.pulse-wallpaper-shade, .pulse-wallpaper-frost:not(.pulse-wallpaper-mood), .pulse-wallpaper-motion')).toBeNull()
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
    expect([...view.host.querySelectorAll<HTMLInputElement>('.pulse-wallpaper-styles input')].some(tile => tile.checked)).toBe(false)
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

  it('says where the Emotes family gets its pictures only where the sample does not, never with stand-in faces', async () => {
    const view = await mount(aurora)
    expect(view.source()).toBeNull()
    await view.click(view.input('family-emotes'))
    // Its cover is worn now, made of emotes: the sample says how to get them (NoSavedEmotes, line), not this line as well.
    expect(view.value().key).toBe('enight')
    expect(view.source()).toBeNull()
    expect(view.host.textContent).not.toContain('stand-in')
    await view.click(view.input('wallpaper-econst'))
    expect(view.caption()).toBe('Emote constellation The top emote, traced in sharp stars across the open sky')
    expect(view.source()).toBeNull()
    // Off with the Emotes family open: no sample to say it, so the line does.
    await view.click(view.off())
    expect(view.source()?.textContent).toBe('Open a live stream with Pulse and its emotes show here.')
    await view.click(view.input('family-night'))
    expect(view.source()).toBeNull()
  })

  it('marks the Emotes cover with a quiet word while none are saved, once, never stand-in faces', async () => {
    const view = await mount(aurora)
    const empty = (scope: ParentNode) => [...scope.querySelectorAll('.pulse-wallpaper-empty')]
    // The Emotes cover alone: the other covers draw their own skies.
    expect(empty(view.host).map(word => [word.closest('.pulse-wallpaper-cover')?.getAttribute('data-family'), word.textContent, word.getAttribute('aria-hidden')]))
      .toEqual([['emotes', 'No emotes saved yet', 'true']])
    await view.click(view.input('family-emotes'))
    // Said once, on the cover: the chips under it don't repeat it.
    expect(empty(view.host.querySelector('.pulse-wallpaper-styles')!)).toHaveLength(0)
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
    expect(view.host.querySelector('.pulse-wallpaper-cover[data-family="emotes"] .pulse-wallpaper-empty')).not.toBeNull()
    // The worn wallpaper is made of emotes, so the sample (NoSavedEmotes, line) says how to get them: the source line stays quiet.
    expect(view.source()).toBeNull()
    load.mockRestore()
    set.mockRestore()
  })

  it('shows Night or Winter only for Emote City, saves Winter only when picked, and keeps it through Shuffle', async () => {
    const view = await mount(aurora)
    const mood = () => view.host.querySelector('.pulse-wallpaper-mood')
    const pickIn = async (box: Element | null, name: string) => view.click([...box!.querySelectorAll<HTMLElement>('[role="radio"], button')].find(item => item.textContent === name))
    expect(mood()).toBeNull()
    await view.click(view.input('family-retro'))
    expect(view.value().key).toBe('pcity')
    expect(mood()).toBeNull()
    await view.click(view.input('family-emotes'))
    await view.click(view.input('wallpaper-ecity'))
    expect(mood()?.querySelector('[role="radiogroup"], [role="group"]')?.getAttribute('aria-label')).toBe('Mood')
    expect(mood()?.textContent).toContain('The night sky, in the Paint you chose.')
    await pickIn(mood(), 'Winter')
    expect(view.value()).toEqual({ key: 'ecity', seed: 1, scrim: 78, winter: true })
    expect(mood()?.textContent).toContain('Its own cold blues, with snow, string lights and your top emote on a tree.')
    await view.click(view.button('Shuffle'))
    expect(view.value()).toMatchObject({ key: 'ecity', winter: true })
    await pickIn(mood(), 'Night')
    expect(view.value().winter).toBeUndefined()
  })

  it('turns off every choice in the Wallpaper group, Shuffle, Back and Off with it, while the card is disabled', async () => {
    stubChrome()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove() })
    await act(async () => root.render(<SupporterWallpaperLibrary value={aurora} finish={null} disabled onChange={() => undefined} onPaint={() => undefined} />))
    const group = [...host.querySelectorAll('fieldset')].find(set => set.querySelector('legend')?.textContent === 'Night sky styles')!
    const controls = [...group.querySelectorAll('input, button')]
    expect(controls.map(control => control.textContent || control.getAttribute('value'))).toEqual(expect.arrayContaining(['wallpaper-aurora', 'Shuffle', 'Back', 'Off']))
    expect(controls.filter(control => !control.matches(':disabled'))).toEqual([])
    expect([...host.querySelectorAll('input[name="supporter-wallpaper-family"]')].every(input => input.matches(':disabled'))).toBe(true)
  })

  it('puts the lock on each style while locked, not on the family covers, and no lock at all when not', async () => {
    stubChrome()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove() })
    await act(async () => root.render(<SupporterWallpaperLibrary value={aurora} finish={null} locked disabled={false} onChange={() => undefined} onPaint={() => undefined} />))
    const chips = [...host.querySelectorAll('.pulse-wallpaper-styles .pulse-supporter-tile')]
    expect(chips.length).toBeGreaterThan(0)
    expect(chips.every(chip => chip.querySelector('.pulse-supporter-lock[aria-hidden="true"]'))).toBe(true)
    // A cover opens a family; the styles in it carry the lock.
    expect(host.querySelectorAll('.pulse-wallpaper-cover .pulse-supporter-lock')).toHaveLength(0)
    await act(async () => root.render(<SupporterWallpaperLibrary value={aurora} finish={null} disabled={false} onChange={() => undefined} onPaint={() => undefined} />))
    expect(host.querySelectorAll('.pulse-supporter-lock')).toHaveLength(0)
  })

  describe('keyboard', () => {
    it('Back to a wallpaper in another family opens that family, so its chip is there to land on', async () => {
      const view = await mount(aurora)
      await view.click(view.input('family-weather'))
      expect(view.value().key).toBe('rain')
      const back = view.button('Back')!
      back.focus()
      await view.click(back)
      expect(view.value()).toEqual(aurora)
      expect(view.input('family-night')?.checked).toBe(true)
      expect(view.input('wallpaper-aurora')?.checked).toBe(true)
      // Nothing more to go back to: focus moves on to Shuffle.
      expect(document.activeElement).toBe(view.button('Shuffle'))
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
  it('leads every list and the Paintings family, and is its cover', async () => {
    expect(RECIPES[0]).toMatchObject({ key: 'sunrise', name: 'Impression, sunrise', shelf: 'art', paint: 'etched' })
    expect(RECIPES[0].description).toContain('Its sun sits behind the top glass and glows through it; its orange reflection shows between the cards.')
    expect(RECIPES[0].description).not.toContain('reads')
    expect(RECIPES.filter(recipe => recipe.shelf === 'art')[0].key).toBe('sunrise')
    const view = await mount({ key: null, seed: 1, scrim: 78 })
    // Nothing picked: Off is pressed; opening Paintings tries its cover, first in the family.
    expect(view.off().getAttribute('aria-pressed')).toBe('true')
    expect(view.host.querySelector('.pulse-wallpaper-library')?.getAttribute('data-supporter-wallpaper')).toBe('off')
    await view.click(view.input('family-paintings'))
    expect(view.tiles()[0]).toBe('Impression, sunrise')
    expect(view.value()).toEqual({ key: 'sunrise', seed: 1, scrim: 78 })
    expect(view.caption()).toBe(`Impression, sunrise ${RECIPES[0].description}`)
    // Picking it tries the Paint it was drawn for.
    expect(view.onPaint).toHaveBeenLastCalledWith('etched')
  })
})

describe('the sample stage', () => {
  it('defers the first cover, cancels stale drawing and keeps later choices immediate', async () => {
    stubChrome()
    const pending = new Map<number, () => void>()
    let seq = 0
    vi.stubGlobal('requestIdleCallback', (draw: () => void) => { pending.set(++seq, draw); return seq })
    vi.stubGlobal('cancelIdleCallback', (id: number) => pending.delete(id))
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(130)
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(55)
    const paint = vi.spyOn(wallpaperApi, 'paint').mockReturnValue(true)
    const recipe = RECIPES.find(r => r.key === 'rain')!
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanups.push(() => { act(() => root.unmount()); host.remove(); width.mockRestore(); height.mockRestore(); paint.mockRestore() })
    const choose = (seed: number) => act(async () => root.render(<WallpaperCanvas recipe={recipe} paint="none" seed={seed} />))
    await choose(1)
    expect(paint).not.toHaveBeenCalled()
    await choose(2)
    expect([...pending.keys()]).toEqual([2])
    await act(async () => { pending.get(2)!(); pending.delete(2) })
    expect(paint.mock.calls.map(args => args[3])).toEqual([2])
    await choose(3)
    expect(paint.mock.calls.map(args => args[3])).toEqual([2, 3])
    await act(async () => root.render(null))
    await choose(4)
    expect(pending.size).toBe(1)
    await act(async () => root.render(null))
    expect(pending.size).toBe(0)
  })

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
    expect(paint).toHaveBeenLastCalledWith(expect.any(HTMLCanvasElement), 'rain', 'none', 1, true, false)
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
    expect(paint).toHaveBeenLastCalledWith(expect.any(HTMLCanvasElement), 'rain', 'none', 1, false, false)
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
