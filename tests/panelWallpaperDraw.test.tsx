// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { WALLPAPER_REPAINT_EVENT, type WallpaperApi } from '../src/shared/wallpaperContract.ts'
import type { PanelTryOn } from '../src/shared/panelTryOn.ts'
import { usePanelWallpaper } from '../src/ui/PulseWallpaper.tsx'

vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: vi.fn(async () => ({ ok: true })) }))
// A Supporter wearing the chat-faces wallpaper (equipped, synced); `perks` flips per test.
const appearance = vi.hoisted(() => ({ perks: true }))
vi.mock('../src/ui/useSupporterAppearance.ts', () => ({ useSupporterAppearanceDetails: () => ({ perks: appearance.perks }) }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ROLLUPS = [{ topEmotes: [{ name: 'KEKW', count: 9, providerEmoteId: 'emotesv2_kekw', provider: 'twitch' }] }] as never

const MORE_ROLLUPS = [{ topEmotes: [
  { name: 'KEKW', count: 9, providerEmoteId: 'emotesv2_kekw', provider: 'twitch' },
  { name: 'LUL', count: 4, providerEmoteId: 'emotesv2_lul', provider: 'twitch' },
] }] as never

function Probe({ off = false, login = 'streamer', rollups = ROLLUPS, live = false, tried }: { off?: boolean; login?: string; rollups?: never; live?: boolean; tried?: PanelTryOn }) {
  // live: a live stream on its channel page, where a Moving wallpaper moves and the top emotes are saved.
  const wallpaper = usePanelWallpaper(login, { rollups, isLive: live, currentOffsetSeconds: 600, peaks: [] }, 'http://localhost:8081', off, live, tried)
  return wallpaper.key ? <canvas ref={wallpaper.ref} data-shown={String(wallpaper.shown)} data-painted={wallpaper.painted} /> : <i data-none="" />
}

describe('the panel wallpaper draws without waiting for the chat’s faces', () => {
  let root: Root | null = null
  let host: HTMLDivElement | null = null
  let faces: HTMLCanvasElement[]
  let settleFaces: ((sprites: HTMLCanvasElement[]) => void) | null
  let api: WallpaperApi & { paint: ReturnType<typeof vi.fn>; setSprites: ReturnType<typeof vi.fn>; loadSprites: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    vi.useFakeTimers()
    faces = [document.createElement('canvas')]
    settleFaces = null
    api = {
      shelves: () => [],
      recipes: () => [{ key: 'chatfaces', name: 'Chat faces', description: '', shelf: 'chat', paint: 'none', emotes: true, moving: false, pixelArt: false }],
      paint: vi.fn(() => true),
      setSprites: vi.fn(),
      // Held: the emote CDN answers only when the test says so.
      loadSprites: vi.fn(() => new Promise<HTMLCanvasElement[]>(resolve => { settleFaces = resolve })),
      standInSprites: () => [],
      canonical: key => key ?? null,
      motion: () => null,
    }
    globalThis.__pulseWallpaper = api
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    appearance.perks = true
    // A look tried in a Settings window that is gone, still stored: the panel only wears one its own window hands it.
    const trial = { key: 'aurora', seed: 5, scrim: 78, paint: 'glass', until: Date.now() + 60_000 }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test-extension' },
      storage: {
        sync: { get: vi.fn(async () => ({ pulseWallpaper: { key: 'chatfaces', seed: 1, scrim: 78 } })) },
        local: { get: vi.fn(async () => ({ pulseWallpaperTrial: trial })), set: vi.fn(async () => undefined) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    })
  })

  afterEach(() => {
    act(() => root?.unmount())
    root = null
    host?.remove()
    host = null
    delete globalThis.__pulseWallpaper
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  async function mount(off = false, probe: Parameters<typeof Probe>[0] = {}) {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => {
      root?.render(<Probe off={off} {...probe} />)
      await vi.advanceTimersByTimeAsync(0)
    })
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
  }

  it('draws at once while a sprite request is held for 3 s, then redraws once with the faces', async () => {
    await mount()
    expect(api.loadSprites).toHaveBeenCalledWith(['https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_kekw/default/dark/3.0'])
    // Drawn now, with no faces yet: the panel is never left blank waiting on the CDN.
    expect(api.paint).toHaveBeenCalledTimes(1)
    expect(api.setSprites).toHaveBeenLastCalledWith([])
    expect(host?.querySelector('canvas')?.getAttribute('data-shown')).toBe('true')

    await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
    expect(api.paint).toHaveBeenCalledTimes(1)
    await act(async () => {
      settleFaces?.(faces)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(api.setSprites).toHaveBeenLastCalledWith(faces, [expect.objectContaining({ n: 9 })])
    expect(api.paint).toHaveBeenCalledTimes(2)
  })

  it('coalesces rapid channel changes for animated emote scenes without waiting for the CDN', async () => {
    const recipes = api.recipes()
    api.recipes = () => recipes.map(recipe => ({ ...recipe, moving: true }))
    await mount(false, { login: 'first', live: true })
    await act(async () => { await vi.advanceTimersByTimeAsync(32) })
    await act(async () => { root?.render(<Probe login="second" live rollups={MORE_ROLLUPS} />) })
    await act(async () => { await vi.advanceTimersByTimeAsync(33) })
    expect(api.loadSprites).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(35) })
    expect(api.loadSprites).toHaveBeenCalledTimes(1)
    expect(api.loadSprites.mock.calls[0]![0]).toHaveLength(2)
    expect(api.paint).toHaveBeenCalledTimes(1)
  })

  it('a list that loaded before draws once, with its faces', async () => {
    api.loadSprites.mockImplementation(() => Promise.resolve(faces))
    await mount()
    expect(api.setSprites).toHaveBeenCalledTimes(1)
    expect(api.setSprites).toHaveBeenLastCalledWith(faces, [expect.objectContaining({ n: 9 })])
    expect(api.paint).toHaveBeenCalledTimes(1)
  })

  it('faces that never arrive (none CORS-clean) leave the first picture as it is', async () => {
    await mount()
    await act(async () => {
      settleFaces?.([])
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(api.paint).toHaveBeenCalledTimes(1)
  })

  it('a grown emote list keeps the faces drawn while its sprites reload, then swaps them in', async () => {
    api.loadSprites.mockImplementation(() => Promise.resolve(faces))
    await mount()
    expect(api.setSprites).toHaveBeenLastCalledWith(faces, [expect.objectContaining({ n: 9 })])
    // The next load is held, as when the list grows or a failed sprite is retried.
    const more = [document.createElement('canvas'), document.createElement('canvas')]
    api.loadSprites.mockImplementation(() => new Promise<HTMLCanvasElement[]>(resolve => { settleFaces = resolve }))
    await act(async () => {
      root?.render(<Probe rollups={MORE_ROLLUPS} />)
      await vi.advanceTimersByTimeAsync(0)
    })
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(api.loadSprites).toHaveBeenCalledTimes(2)
    // Redrawn during the reload with the faces it had: never cleared, so nothing blinks off.
    expect(api.paint).toHaveBeenCalledTimes(2)
    expect(api.setSprites).toHaveBeenCalledTimes(1)
    expect(api.setSprites).not.toHaveBeenCalledWith([])
    await act(async () => {
      settleFaces?.(more)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(api.setSprites).toHaveBeenLastCalledWith(more, [expect.objectContaining({ n: 9 }), expect.objectContaining({ n: 4 })])
    expect(api.paint).toHaveBeenCalledTimes(3)
  })

  it('another channel clears the last channel’s faces until its own arrive', async () => {
    api.loadSprites.mockImplementation(() => Promise.resolve(faces))
    await mount()
    api.loadSprites.mockImplementation(() => new Promise<HTMLCanvasElement[]>(resolve => { settleFaces = resolve }))
    await act(async () => {
      root?.render(<Probe login="otherchan" rollups={MORE_ROLLUPS} />)
      await vi.advanceTimersByTimeAsync(0)
    })
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(api.setSprites).toHaveBeenLastCalledWith([])
  })

  it('draws the equipped wallpaper, never a look still stored from a Settings try-on', async () => {
    api.loadSprites.mockImplementation(() => Promise.resolve(faces))
    await mount()
    expect(api.paint).toHaveBeenCalledTimes(1)
    expect(api.paint.mock.calls[0]!.slice(1)).toEqual(['chatfaces', 'none', 1, false, false])
  })

  it('without Supporter perks a stored try-on shows nothing at all', async () => {
    appearance.perks = false
    await mount()
    expect(host?.querySelector('[data-none]')).not.toBeNull()
    expect(api.paint).not.toHaveBeenCalled()
  })

  it('wears the look its Settings window hands it, with or without Supporter perks', async () => {
    api.loadSprites.mockImplementation(() => Promise.resolve(faces))
    appearance.perks = false
    await mount(false, { tried: { key: 'chatfaces', seed: 5, scrim: 60, finish: 'halo' } })
    expect(api.paint.mock.calls[0]!.slice(1)).toEqual(['chatfaces', 'halo', 5, false, false])
    // None is a look too, and the window closing takes it off again.
    await act(async () => { root?.render(<Probe tried={{ key: null, seed: 1, scrim: 40, finish: null }} />) })
    expect(host?.querySelector('[data-none]')).not.toBeNull()
  })

  it('off (Twitch light): no canvas, nothing loaded or drawn', async () => {
    await mount(true)
    expect(host?.querySelector('[data-none]')).not.toBeNull()
    expect(api.loadSprites).not.toHaveBeenCalled()
    expect(api.paint).not.toHaveBeenCalled()
  })
  it("saves a live stream's top emotes on this device for Settings, never off a live channel page", async () => {
    api.loadSprites.mockImplementation(() => Promise.resolve(faces))
    await mount(false, { login: 'notlive' })
    expect(chrome.storage.local.set).not.toHaveBeenCalled()
    act(() => root?.unmount())
    root = null
    await mount(false, { login: 'livechan', live: true })
    expect(chrome.storage.local.set).toHaveBeenCalledWith({ pulseLastStreamEmotes: {
      channel: 'livechan', at: expect.any(Number),
      emotes: [{ name: 'KEKW', url: 'https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_kekw/default/dark/3.0', n: 9 }],
    } })
  })

  it('never saves what is watched in an incognito window, which shares this storage', async () => {
    api.loadSprites.mockImplementation(() => Promise.resolve(faces))
    ;(chrome as unknown as { extension: { inIncognitoContext: boolean } }).extension = { inIncognitoContext: true }
    await mount(false, { login: 'privatechan', live: true })
    expect(chrome.storage.local.set).not.toHaveBeenCalled()
  })

  describe('a Moving wallpaper', () => {
    const CHAT = [10, 10, 10, 20].map(chatCount => ({ chatCount, finalized: true, topEmotes: [] })) as never
    let follow: ReturnType<typeof vi.fn>
    let stop: ReturnType<typeof vi.fn>
    const wear = (pref: Record<string, unknown>) => vi.mocked(chrome.storage.sync.get).mockImplementation((async () => ({ pulseWallpaper: { key: 'rain', seed: 1, scrim: 78, ...pref } })) as never)
    beforeEach(() => {
      api.recipes = () => [{ key: 'rain', name: 'Rain', description: '', shelf: 'moving', paint: 'none', emotes: false, moving: true, pixelArt: false }]
      follow = vi.fn()
      stop = vi.fn()
      api.motion = vi.fn(() => ({ pace: vi.fn(), follow, stop }))
    })

    it("draws its sky bare and moves with chat/min against the stream's average on a live channel page", async () => {
      wear({})
      await mount(false, { live: true, rollups: CHAT })
      expect(api.motion).toHaveBeenCalledTimes(1)
      expect(api.paint.mock.calls.at(-1)!.slice(1)).toEqual(['rain', 'none', 1, true, false])
      // The stream's minutes go to the lazy chunk, which reads them as a level (chatLevel in pulseWallpaper.test.ts).
      expect(follow).toHaveBeenLastCalledWith(CHAT, undefined, undefined)
      act(() => root?.unmount())
      root = null
      expect(stop).toHaveBeenCalled()
    })

    it('shows its still frame when set to Still, or off a live channel page', async () => {
      wear({ still: true })
      await mount(false, { live: true, rollups: CHAT })
      expect(api.motion).not.toHaveBeenCalled()
      expect(api.paint.mock.calls.at(-1)!.slice(1)).toEqual(['rain', 'none', 1, false, false])
      act(() => root?.unmount())
      root = null
      wear({})
      await mount(false, { rollups: CHAT })
      expect(api.motion).not.toHaveBeenCalled()
      expect(api.paint.mock.calls.at(-1)!.slice(1)).toEqual(['rain', 'none', 1, false, false])
    })

    it('stops on its still frame when reduced motion is switched on with the panel open, and moves again when it is off', async () => {
      const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(340)
      const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(560)
      const query = Object.assign(new EventTarget(), { matches: false })
      const matchMedia = vi.fn(() => query)
      Object.defineProperty(window, 'matchMedia', { configurable: true, value: matchMedia })
      onTestFinished(() => { width.mockRestore(); height.mockRestore(); Reflect.deleteProperty(window, 'matchMedia') })
      wear({})
      await mount(false, { live: true, rollups: CHAT })
      expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
      expect(api.paint.mock.calls.at(-1)!.slice(1)).toEqual(['rain', 'none', 1, true, false])
      // Under reduced motion the engine makes no layer (motion.ts); the stand-in does the same.
      api.motion = vi.fn(() => null)
      query.matches = true
      await act(async () => { query.dispatchEvent(new Event('change')) })
      expect(stop).toHaveBeenCalledTimes(1)
      expect(api.paint.mock.calls.at(-1)!.slice(1)).toEqual(['rain', 'none', 1, false, false])
      const again = vi.fn(() => ({ pace: vi.fn(), follow, stop }))
      api.motion = again
      query.matches = false
      await act(async () => { query.dispatchEvent(new Event('change')) })
      expect(again).toHaveBeenCalledTimes(1)
      expect(stop).toHaveBeenCalledTimes(1)
      expect(api.paint.mock.calls.at(-1)!.slice(1)).toEqual(['rain', 'none', 1, true, false])
    })
  })

  describe('Emote City', () => {
    const minutes = (n: number) => Array.from({ length: n }, (_, i) => ({ chatCount: 10 + i, finalized: true, topEmotes: [] })) as never
    let setChat: ReturnType<typeof vi.fn>
    let stop: ReturnType<typeof vi.fn>
    beforeEach(() => {
      // Without emotes here, so the test watches the chat alone (the faces path is the chat-faces tests above).
      api.recipes = () => [{ key: 'ecity', name: 'Emote City', description: '', shelf: 'retro', paint: 'none', emotes: false, moving: true, pixelArt: true, chat: true, winter: true }]
      setChat = vi.fn()
      stop = vi.fn()
      api.setChat = setChat
      api.motion = vi.fn(() => ({ pace: vi.fn(), follow: vi.fn(), stop }))
      vi.mocked(chrome.storage.sync.get).mockImplementation((async () => ({ pulseWallpaper: { key: 'ecity', seed: 1, scrim: 78, winter: true } })) as never)
    })

    it("hands each paint the stream's minutes, draws Winter when picked, and paints again each new minute without restarting its motion", async () => {
      // A shown panel has a size (jsdom lays nothing out).
      const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(340)
      const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(560)
      onTestFinished(() => { width.mockRestore(); height.mockRestore() })
      const first = minutes(3)
      await mount(false, { live: true, rollups: first })
      expect(setChat).toHaveBeenLastCalledWith(first)
      expect(api.paint.mock.calls.at(-1)!.slice(1)).toEqual(['ecity', 'none', 1, true, true])
      const painted = api.paint.mock.calls.length
      const next = minutes(4)
      await act(async () => { root?.render(<Probe live rollups={next} />); await vi.advanceTimersByTimeAsync(0) })
      expect(setChat).toHaveBeenLastCalledWith(next)
      expect(api.paint).toHaveBeenCalledTimes(painted + 1)
      expect(api.motion).toHaveBeenCalledTimes(1)
      expect(stop).not.toHaveBeenCalled()
    })

    it("keeps a hidden panel's picture on a new minute instead of painting it at no size", async () => {
      await mount(false, { live: true, rollups: minutes(3) })
      const painted = api.paint.mock.calls.length
      await act(async () => { root?.render(<Probe live rollups={minutes(4)} />); await vi.advanceTimersByTimeAsync(0) })
      expect(api.paint).toHaveBeenCalledTimes(painted)
    })

    it('reads the frost again when the engine paints the city in on its own, without painting again itself', async () => {
      await mount(false, { live: true, rollups: minutes(3) })
      const canvas = host!.querySelector('canvas')!
      const painted = Number(canvas.dataset.painted)
      const paints = api.paint.mock.calls.length
      expect(painted).toBeGreaterThan(0)
      // Emote City's drawing arrived (content/wallpaper-city.js) and the engine painted it over the sky.
      await act(async () => { canvas.dispatchEvent(new Event(WALLPAPER_REPAINT_EVENT)) })
      expect(Number(canvas.dataset.painted)).toBe(painted + 1)
      expect(api.paint).toHaveBeenCalledTimes(paints)
    })
  })
})
