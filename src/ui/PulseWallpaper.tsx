import { useEffect, useMemo, useRef, useState } from 'react'
import { hostedChunkLoader } from './hostedChunk.ts'
import { afterglowSignal } from './PulseBanner.tsx'
import { useChatRate, useChatSpike } from './useChatSpeed.ts'
import { extensionEmoteImageUrls } from '../shared/emoteUrl.ts'
import type { PulsePayload } from '../shared/messages.ts'
import { DEFAULT_PULSE_WALLPAPER, PULSE_WALLPAPER_KEY, getPulseWallpaper, normalizePulseWallpaper, setPulseLastStreamEmotes, type PulseStreamEmote, type PulseWallpaperPreference } from '../shared/storage.ts'
import { WALLPAPER_REPAINT_EVENT, type WallpaperApi } from '../shared/wallpaperContract.ts'
import type { PanelTryOn } from '../shared/panelTryOn.ts'
import { PANEL_STILL_EVENT } from '../shared/panelMotion.ts'
import { useSupporterAppearanceDetails } from './useSupporterAppearance.ts'

/* The engine only, never a page element of the same name (window named access). */
const registered = (): WallpaperApi | null => typeof globalThis.__pulseWallpaper?.paint === 'function' ? globalThis.__pulseWallpaper : null
/** The wallpaper engine: extension pages register it at load; a Twitch tab asks the worker for content/wallpaper.js once. */
export const loadWallpaper = hostedChunkLoader<WallpaperApi>('WALLPAPER_SCRIPT', registered)

/** The synced wallpaper setting, kept current while the panel is open. */
export function usePulseWallpaper(): PulseWallpaperPreference {
  const [value, setValue] = useState(DEFAULT_PULSE_WALLPAPER)
  useEffect(() => {
    let live = true
    let changed = false
    void getPulseWallpaper().then(next => { if (live && !changed) setValue(next) }, () => undefined)
    const changes = globalThis.chrome?.storage?.onChanged
    const listener = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'sync' || !items[PULSE_WALLPAPER_KEY]) return
      changed = true
      setValue(normalizePulseWallpaper(items[PULSE_WALLPAPER_KEY].newValue))
    }
    changes?.addListener(listener)
    return () => { live = false; changes?.removeListener(listener) }
  }, [])
  return value
}

type Stream = Partial<Pick<PulsePayload, 'rollups' | 'isLive' | 'currentOffsetSeconds' | 'peaks'>>

/** This stream's most used emotes so far, most used first: name, picture (trusted emote CDNs only) and use count. */
function topEmotes(rollups: Stream['rollups'], backendUrl: string): PulseStreamEmote[] {
  const tally = new Map<string, PulseStreamEmote>()
  for (const rollup of rollups ?? []) for (const emote of rollup.topEmotes ?? []) {
    const seen = tally.get(emote.name)
    const url = seen?.url ?? extensionEmoteImageUrls(emote, backendUrl, 64)[0]
    if (url) tally.set(emote.name, { name: emote.name, url, n: (seen?.n ?? 0) + emote.count })
  }
  return [...tally.values()].sort((a, b) => b.n - a.n).slice(0, 8)
}

/* The last save of this stream's emotes on this device (Settings draws the Emotes wallpapers with them): at most once a minute per channel, never in incognito. */
let saved = { channel: '', at: 0 }
function saveStreamEmotes(channel: string, emotes: PulseStreamEmote[]) {
  const now = Date.now()
  // An incognito window shares this storage with the normal one: what is watched there is never saved.
  if (!emotes.length || globalThis.chrome?.extension?.inIncognitoContext || (saved.channel === channel && now - saved.at < 60_000)) return
  saved = { channel, at: now }
  void setPulseLastStreamEmotes({ channel, at: now, emotes }).catch(() => undefined)
}

/**
 * A Supporter's panel wallpaper: a still picture drawn on this computer behind
 * the panel, with the cards frosted over it (theme.ts). Only with Supporter
 * perks and Twitch's dark theme; it redraws when the panel's size settles.
 * `shown` is true once a picture is actually drawn, so the cards frost only
 * over a real wallpaper. `tried` is a look being tried in this tab's Settings
 * window: it shows here, for anyone, until that window closes (panelTryOn.ts).
 * A Moving wallpaper moves with chat only on a live channel page (chat/min
 * against the stream's recent average, and spikes); elsewhere, or set to Still,
 * it shows its still frame. On a live channel page the stream's top emotes are
 * saved on this device for Settings.
 */
export function usePanelWallpaper(login: string, stream: Stream | null | undefined, backendUrl: string, off = false, channelPage = false, tried?: PanelTryOn | null) {
  const appearance = useSupporterAppearanceDetails()
  const stored = usePulseWallpaper()
  const pref = tried ?? stored
  // `off` (Twitch's light theme): no key, so nothing loads, no canvas is made and nothing is drawn or frosted until it clears.
  const wanted = !off && (tried || appearance?.perks === true) ? pref.key : null
  const paint = (tried ?? appearance)?.finish ?? 'none'
  // A collapsed or mini panel drops its canvas; the one made on expanding is drawn too.
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [api, setApi] = useState<WallpaperApi | null>(null)
  const [shown, setShown] = useState(false)
  const [painted, setPainted] = useState(0)
  useEffect(() => {
    if (!wanted || api) return
    let live = true
    void loadWallpaper().then(loaded => { if (live) setApi(loaded) })
    return () => { live = false }
  }, [wanted, api])
  // A retired wallpaper's saved key draws the nearest kept one.
  const key = wanted && api ? api.canonical(wanted) : wanted
  const recipe = useMemo(() => api?.recipes().find(item => item.key === key), [api, key])
  const usesEmotes = recipe?.emotes === true
  const live = channelPage && stream?.isLive === true && !login.startsWith('__vod__:')
  const moving = live && recipe?.moving === true && !pref.still
  const rollups = stream?.rollups
  // Emote City is built from the stream's minutes: each paint hands it the latest, and each new minute paints it again.
  const chatty = recipe?.chat === true
  const chat = useRef(rollups)
  chat.current = rollups
  const redraw = useRef<(() => void) | undefined>(undefined)
  const top = useMemo(() => live ? topEmotes(rollups, backendUrl) : NO_EMOTES, [live, rollups, backendUrl])
  useEffect(() => { if (live) saveStreamEmotes(login, top) }, [live, login, top])
  // Taken again only while the stream has fewer than 8 emotes, and only when it has more than before, so the picture settles.
  const kept = useRef({ login: '', backendUrl: '', top: NO_EMOTES })
  const faces = useMemo(() => {
    if (!usesEmotes) return NO_EMOTES
    const was = kept.current
    const same = was.login === login && was.backendUrl === backendUrl
    if (same && was.top.length >= 8) return was.top
    const next = live ? top : topEmotes(rollups, backendUrl)
    if (!same || next.length > was.top.length) kept.current = { login, backendUrl, top: next }
    return kept.current.top
  }, [usesEmotes, login, rollups, backendUrl, live, top])
  // The channel whose faces the engine holds now (null: none set yet).
  const spritesFor = useRef<string | null>(null)
  const [motion, setMotion] = useState<ReturnType<WallpaperApi['motion']>>(null)
  useEffect(() => {
    if (!key || !canvas || !api) { setShown(false); return }
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let size = ''
    let running: ReturnType<WallpaperApi['motion']> = null
    const draw = () => {
      if (!live) return
      // Moving: the sky alone, the particles on a layer the engine runs over it (none under reduced motion: the still frame).
      if (moving && !running) setMotion(running = api.motion(canvas, key))
      if (chatty) api.setChat?.(chat.current)
      const drawn = api.paint(canvas, key, paint, pref.seed, running !== null, pref.winter === true)
      setShown(drawn)
      // Each new picture is read once for the islands' frost (panelFrost.ts).
      if (drawn) setPainted(count => count + 1)
    }
    // Emote City's drawing arrives after its first paint (only its sky) and the engine paints it in: read that picture for the frost too.
    const repainted = () => { if (live) setPainted(count => count + 1) }
    canvas.addEventListener(WALLPAPER_REPAINT_EVENT, repainted)
    // Reduced motion, or Still in Settings > Panel, switched while the panel is open: the layer stops and the still frame is drawn, or it moves again.
    const reduce = moving ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : null
    const restart = () => { running?.stop(); setMotion(running = null); redraw.current?.() }
    reduce?.addEventListener('change', restart)
    if (moving) window.addEventListener(PANEL_STILL_EVENT, restart)
    const observer = new ResizeObserver(() => {
      // A hidden panel has no size; it keeps its picture for when it shows again.
      if (!canvas.clientWidth || !canvas.clientHeight) return
      const next = `${canvas.clientWidth}x${canvas.clientHeight}`
      if (next === size) return
      size = next
      clearTimeout(timer)
      timer = setTimeout(draw, 160)
    })
    const start = async () => {
      if (usesEmotes) {
        // The picture never waits for the chat's faces: a list loaded before settles at once and draws with them;
        // anything slower (a stalled emote CDN, up to 5 s) draws its background now and the faces when they arrive.
        let arrived: HTMLCanvasElement[] | null = faces.length ? null : []
        const load = faces.length ? api.loadSprites(faces.map(e => e.url)).then(sprites => (arrived = sprites)) : null
        await Promise.race([load, new Promise(settle => setTimeout(settle, 0))])
        if (!live) return
        // The faces drawn now stay until new ones arrive (a grown emote list or a retry reloads them);
        // they clear only for another channel, whose picture must never show this one's faces.
        const fresh = spritesFor.current !== login
        spritesFor.current = login
        if (arrived?.length) api.setSprites(arrived, faces)
        else if (fresh) api.setSprites([])
        if (!arrived && load) void load.then(sprites => {
          if (!live || !sprites.length) return
          api.setSprites(sprites, faces)
          draw()
        })
      }
      size = `${canvas.clientWidth}x${canvas.clientHeight}`
      draw()
      // A new minute: a hidden panel keeps its picture and draws the minute when it shows again (the observer sees a new size).
      redraw.current = () => { if (canvas.clientWidth && canvas.clientHeight) draw(); else size = '' }
      observer.observe(canvas)
    }
    // Let the channel and its first rollups settle before painting a full-size
    // emote scene. Never leave the previous channel's faces visible while waiting.
    if (usesEmotes && recipe?.moving && spritesFor.current !== login) {
      if (spritesFor.current !== null) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
      timer = setTimeout(start, 64)
    } else void start()
    return () => { live = false; redraw.current = undefined; clearTimeout(timer); observer.disconnect(); canvas.removeEventListener(WALLPAPER_REPAINT_EVENT, repainted); reduce?.removeEventListener('change', restart); window.removeEventListener(PANEL_STILL_EVENT, restart); running?.stop(); setMotion(null) }
  }, [api, canvas, key, paint, pref.seed, pref.winter, usesEmotes, faces, login, moving, chatty])
  // A new minute repaints the picture only; its motion keeps running and draws the new skyline.
  const minutes = chatty ? rollups?.length ?? 0 : 0
  const lastMinute = minutes ? rollups?.[minutes - 1]?.offsetSeconds : undefined
  useEffect(() => { redraw.current?.() }, [minutes, lastMinute])
  // Chat/min against the stream's average over its last ten finished minutes; a spike seen in chat, or the stream's latest peak.
  const rate = useChatRate(moving ? login : undefined)
  const spike = useChatSpike(moving ? login : undefined)?.at ?? (moving && rollups ? afterglowSignal(stream as PulsePayload).spikeAt : undefined)
  useEffect(() => { motion?.follow(rollups, rate, spike) }, [motion, rollups, rate, spike])
  // scrim: the card shade (percent), a floor under the frost (panelFrost.ts).
  return { ref: setCanvas, canvas, key, shown, painted: shown ? painted : 0, frost: pref.frost ?? 'adapt', scrim: pref.scrim }
}

const NO_EMOTES: PulseStreamEmote[] = []
