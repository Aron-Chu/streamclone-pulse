import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { momentClockDisplay, reactionAnalyticalOffset, type LiveHeatPoint } from '@streampulse/pulse-core'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { resolveLiveMediaEdge } from '../content/twitch.ts'
import { extensionEmoteImageUrls } from '../shared/emoteUrl.ts'
import type { ExtensionGameSegment } from '../shared/messages.ts'
import { MOMENT_FRAMES_READY_EVENT, type MomentFramesApi, type MomentPictureAt, type MomentPictureView } from '../shared/momentFramesContract.ts'
import { MOMENT_PICTURES_KEY } from '../shared/storage.ts'
import { resolveGameArtCandidates } from './gameArt.ts'
import { keptGame, type KeptGame } from '../shared/keptGame.ts'
import { askForHostedChunk } from './hostedChunk.ts'
import { isRenderableGameName } from './extensionChartAdapter.ts'
import { useSampleView } from './sampleView.ts'

let asked = false
let waitingForFrames = 0

// Checked by shape: a page element named __pulseMomentFrames can show through window's named access.
const registeredFrames = (): MomentFramesApi | undefined => typeof globalThis.__pulseMomentFrames?.mount === 'function' ? globalThis.__pulseMomentFrames : undefined

function askForFrames(): void {
  if (registeredFrames()) return
  asked = true
  // The script announces itself with MOMENT_FRAMES_READY_EVENT. A worker that declines (Moment pictures off)
  // is not asked again until the setting turns on; only a failed bridge lets the next slot ask.
  askForHostedChunk('MOMENT_FRAMES_SCRIPT').catch(() => { asked = false })
}

function retryFramesOnEnable(changes: Record<string, chrome.storage.StorageChange>, area: string): void {
  const change = changes[MOMENT_PICTURES_KEY]
  if (area === 'sync' && change?.oldValue === false && change.newValue !== false) askForFrames()
}

/** The stream Pulse shows (useMomentCapture), for the backend pictures the frames script draws. */
let pictureAt: MomentPictureAt | undefined
/** Bumped when the stream's key or VOD changes, so mounted pictures look again (a live stream's VOD arrives late). */
let atVersion = 0
const atListeners = new Set<() => void>()
function subscribeAt(listener: () => void): () => void {
  atListeners.add(listener)
  return () => { atListeners.delete(listener) }
}

/**
 * The moment-pictures script (content/moment-frames.js) once the worker has
 * injected it. The first caller asks for it; the worker declines while Moment
 * pictures is off. Waiting slots share one retry when the setting turns on.
 */
export function useMomentFrames(): MomentFramesApi | undefined {
  // A sample panel draws no pictures: they would ask the worker and the network.
  const sample = useSampleView()
  const [frames, setFrames] = useState(registeredFrames)
  useEffect(() => {
    if (frames || sample) return
    const ready = (): void => setFrames(registeredFrames())
    addEventListener(MOMENT_FRAMES_READY_EVENT, ready)
    ready()
    const storage = globalThis.chrome?.storage?.onChanged
    if (waitingForFrames++ === 0) storage?.addListener(retryFramesOnEnable)
    if (!asked) askForFrames()
    return () => {
      removeEventListener(MOMENT_FRAMES_READY_EVENT, ready)
      if (--waitingForFrames === 0) storage?.removeListener(retryFramesOnEnable)
    }
  }, [frames, sample])
  return sample ? undefined : frames
}

/**
 * Where a moment's picture comes from: a few seconds before chat reacted, when
 * the moment has second-level timing, or across its minute when it has not.
 */
export function momentPictureView(kind: MomentPictureView['kind'], point: LiveHeatPoint, exact?: boolean): MomentPictureView {
  const onset = point.reactionOnsetOffsetSeconds
  const view = !momentClockDisplay(point).approximate && onset != null
    ? { kind, from: onset - 20, to: onset + 30, peak: onset - 3 }
    : minutePictureView(kind, point.offsetSeconds)
  return exact ? { ...view, exact } : view
}

export function minutePictureView(kind: MomentPictureView['kind'], offsetSeconds: number): MomentPictureView {
  return { kind, from: offsetSeconds - 10, to: offsetSeconds + 60, peak: offsetSeconds + 30 }
}

/**
 * The VOD of a stream that has ended, from the channel's stream history, for
 * its pictures and cover: the offline channel page's payload carries no VOD.
 * Only the row whose stream id matches counts, never the channel's latest VOD.
 * Asked only while `ask` holds and Moment pictures is on.
 */
export function useArchiveVodId(login: string | null | undefined, streamId: string | null | undefined, ask: boolean): string | null {
  const frames = useMomentFrames()
  const [found, setFound] = useState<{ streamId: string; vodId: string | null } | null>(null)
  useEffect(() => {
    if (!frames || !ask || !login || !streamId) return
    let live = true
    void sendBackgroundMessage({ type: 'LIST_PAST_VODS', login, liveStreamId: streamId, isLive: false }).then(history => {
      if (!live || !('type' in history) || history.type !== 'PAST_VODS') return
      setFound({ streamId, vodId: history.items.find(item => item.streamId === streamId && item.videoId)?.videoId ?? null })
    }, () => {})
    return () => { live = false }
  }, [frames, ask, login, streamId])
  return ask && found && found.streamId === streamId ? found.vodId : null
}

const LIVE_VOD_RETRY_MS = [30_000, 120_000, 300_000]

/**
 * The VOD Twitch is recording for a live stream, for the exact frames of its
 * moments (src/background/vodFrameInject.ts); only an archive that names this
 * stream counts. Twitch lists it some minutes into a stream and a lookup can
 * fail, so an empty answer is asked again until there is one.
 */
export function useLiveVodId(login: string | null | undefined, streamId: string | null | undefined, ask: boolean): string | null {
  const frames = useMomentFrames()
  const [found, setFound] = useState<{ streamId: string; vodId: string | null } | null>(null)
  useEffect(() => {
    if (!frames || !ask || !login || !streamId) return
    let live = true
    let timer = 0
    let tries = 0
    const askAgain = () => {
      if (live) timer = window.setTimeout(lookUp, LIVE_VOD_RETRY_MS[Math.min(tries++, LIVE_VOD_RETRY_MS.length - 1)])
    }
    const lookUp = () => {
      // A hidden tab shows no pictures: it waits its turn without asking.
      if (document.hidden) return askAgain()
      void sendBackgroundMessage({ type: 'DISCOVER_LIVE_VOD', login, streamId }).then(response => {
        if (!live) return
        const result = 'type' in response && response.type === 'DISCOVER_LIVE_VOD' ? response.result : null
        const vodId = result?.vodId && (!result.streamId || result.streamId === streamId) ? result.vodId : null
        setFound({ streamId, vodId })
        if (!vodId) askAgain()
      }, askAgain)
    }
    lookUp()
    return () => { live = false; window.clearTimeout(timer) }
  }, [frames, ask, login, streamId])
  return ask && found && found.streamId === streamId ? found.vodId : null
}

/** Fills the returned element with the picture of `view`, when this tab has frames for it. */
export function useMomentPicture<T extends HTMLElement>(view: MomentPictureView | undefined) {
  const frames = useMomentFrames()
  const ref = useRef<T>(null)
  useSyncExternalStore(subscribeAt, () => atVersion, () => atVersion)
  const at = pictureAt
  const key = view ? `${view.kind} ${view.from} ${view.to} ${view.peak} ${view.art} ${view.emote} ${view.exact} ${view.hold} ${at?.key} ${at?.vodId} ${at?.vodOriginDeltaSeconds}` : ''
  useEffect(() => (frames && view && ref.current ? frames.mount(ref.current, view, at) : undefined), [frames, key])
  return ref
}

export interface MomentGame {
  name: string
  art?: string
  categoryId?: string
}

/** The game on screen at `offsetSeconds`; the latest segment covers a live stream's growing end. */
export function gameAtOffset(games: readonly ExtensionGameSegment[] | undefined, offsetSeconds: number): MomentGame | undefined {
  const segments = (games ?? []).filter(game => isRenderableGameName(game.gameName) && game.offsetSeconds <= offsetSeconds)
  const segment = segments.reduce<ExtensionGameSegment | undefined>(
    (latest, game) => (!latest || game.offsetSeconds > latest.offsetSeconds ? game : latest),
    undefined,
  )
  if (!segment) return undefined
  const last = (games ?? []).every(game => game.offsetSeconds <= segment.offsetSeconds)
  if (!last && offsetSeconds >= segment.offsetSeconds + segment.durationSeconds) return undefined
  return { name: segment.gameName, art: resolveGameArtCandidates(segment.boxArtUrl, segment.categoryId)[0], ...(segment.categoryId ? { categoryId: segment.categoryId } : {}) }
}
/** The box art a card with no picture opens on. Just Chatting's says little, so chat's top emote goes before it. */
export function gameCardArt(game: MomentGame | undefined, emote: string | undefined): string | undefined {
  return emote && game?.name.toLowerCase() === 'just chatting' ? undefined : game?.art
}
/** Whether a moment's card has something to open on, so its list's other cards keep the same place. */
export function hasCardStandIn(point: LiveHeatPoint, games: readonly ExtensionGameSegment[] | undefined, backendUrl: string): boolean {
  const emote = point.topEmotes?.[0]
  return Boolean((emote && extensionEmoteImageUrls(emote, backendUrl)[0]) || gameAtOffset(games, reactionAnalyticalOffset(point))?.art)
}
/** The game kept beside a save or a History entry at `offsetSeconds`: its name and category id only. */
export function keptGameAt(games: readonly ExtensionGameSegment[] | undefined, offsetSeconds: number): KeptGame | undefined {
  const game = gameAtOffset(games, offsetSeconds)
  return game ? keptGame({ name: game.name, ...(game.categoryId ? { categoryId: game.categoryId } : {}) }) : undefined
}

export interface MomentCaptureStream {
  /** The stream the frames belong to. */
  key?: string | null
  /** A live channel page: offsets follow the clock from the stream start. */
  live: boolean
  startedAt?: string
  /** A VOD page: offsets follow the player, shifted by the VOD's start in the stream. */
  vod: boolean
  vodOriginDeltaSeconds?: number
  /** For the backend's moment pictures. */
  api?: string
  login?: string | null
  vodId?: string | null
}

/**
 * Keeps frames of what the player shows while Pulse is open on a live channel
 * or a VOD, and holds on to the frames around ranked moments
 * (`momentOffsets`, stream offsets in seconds).
 */
export function useMomentCapture(stream: MomentCaptureStream, momentOffsets: readonly number[], video: () => HTMLVideoElement | null): void {
  const frames = useMomentFrames()
  pictureAt = stream
  useEffect(() => {
    atVersion++
    for (const listener of atListeners) listener()
  }, [stream.key, stream.vodId, stream.vodOriginDeltaSeconds])
  const startedAt = Date.parse(stream.startedAt ?? '')
  const delta = Number.isFinite(stream.vodOriginDeltaSeconds) ? stream.vodOriginDeltaSeconds! : 0
  const mode = stream.vod ? 'vod' : stream.live && startedAt > 0 ? 'live' : null
  useEffect(() => {
    if (!frames || !stream.key || !mode) return
    return frames.start({
      key: stream.key,
      video,
      offset: player => {
        if (mode === 'vod') return player.currentTime + delta
        // Live offsets follow the clock, like chat's, so a frame lines up with
        // the messages people sent while watching it; a viewer scrubbed back
        // in the DVR buffer sees an older offset.
        const now = (Date.now() - startedAt) / 1000
        const behind = (resolveLiveMediaEdge(player, now) ?? player.currentTime) - player.currentTime
        return now - (behind > 15 ? behind : 0)
      },
    })
  }, [frames, stream.key, mode, startedAt, delta, video])
  // A moment's offset is its minute (or its onset); keep the frames its
  // picture can scrub across.
  const kept = [...new Set(momentOffsets.map(Math.round))].sort((a, b) => a - b).join(' ')
  useEffect(() => {
    frames?.keep(kept ? kept.split(' ').map(offset => [Number(offset) - 30, Number(offset) + 90] as const) : [])
  }, [frames, kept])
}
