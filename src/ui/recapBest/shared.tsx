import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { momentClockDisplay, type LiveHeatEmote, type LiveHeatPoint } from '@streampulse/pulse-core'
import { sendBackgroundMessage } from '../../content/bridge.ts'
import { extensionEmoteImageUrl } from '../../shared/emoteUrl.ts'
import type { ExtensionEmote, PulsePayload } from '../../shared/messages.ts'
import { MOMENT_FRAMES_READY_EVENT, type MomentFramesApi, type MomentPictureAt } from '../../shared/momentFramesContract.ts'
import type { RecapBestProps } from '../../shared/recapBestContract.ts'
import { PulseEmoteImg } from '../PulseEmoteImg.tsx'
import { figureOf, type TourStop } from './bestMoments.ts'
import { startTour, subscribeToTour, tourState, type TourState } from './bestTour.ts'

const frames = (): MomentFramesApi | undefined => typeof globalThis.__pulseMomentFrames?.mount === 'function' ? globalThis.__pulseMomentFrames : undefined
const PICTURES_KEY = 'momentPicturesEnabled'

/** Moment pictures' setting; on until it says otherwise, so the picture's place is kept from the start. */
export function usePicturesOn(): boolean {
  const [on, setOn] = useState(true)
  useEffect(() => {
    const storage = globalThis.chrome?.storage
    let current = true
    void Promise.resolve(storage?.sync?.get(PICTURES_KEY)).then(values => { if (current && values?.[PICTURES_KEY] === false) setOn(false) }, () => undefined)
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'sync' && changes[PICTURES_KEY]) setOn(changes[PICTURES_KEY]!.newValue !== false)
    }
    storage?.onChanged?.addListener(changed)
    return () => { current = false; storage?.onChanged?.removeListener(changed) }
  }, [])
  return on
}

/** The stream's VOD: the payload's, else, on a channel page, the row of the channel's past streams with this stream's id. Undefined while that is looked up. */
export function useVodId(payload: PulsePayload): string | null | undefined {
  const { login, streamId, vodId } = payload
  const [found, setFound] = useState<{ streamId: string; vodId: string | null } | null>(null)
  useEffect(() => {
    if (vodId || !login || !streamId) return
    let current = true
    void sendBackgroundMessage({ type: 'LIST_PAST_VODS', login, liveStreamId: streamId, isLive: false }).then(history => {
      if (!current) return
      const items = 'type' in history && history.type === 'PAST_VODS' ? history.items : []
      setFound({ streamId, vodId: items.find(item => item.streamId === streamId && item.videoId)?.videoId ?? null })
    }, () => { if (current) setFound({ streamId, vodId: null }) })
    return () => { current = false }
  }, [login, streamId, vodId])
  return vodId || (!login || !streamId ? null : found?.streamId === streamId ? found.vodId : undefined)
}

export const pictureAt = (payload: PulsePayload, backendUrl: string, vodId: string | null | undefined): MomentPictureAt =>
  ({ api: backendUrl, login: payload.login, key: payload.streamId, vodId: vodId ?? null, vodOriginDeltaSeconds: payload.vodOriginDeltaSeconds })

interface PictureProps {
  point: LiveHeatPoint
  at: MomentPictureAt
  /** The big ones ask for the sharper frame. */
  kind: 'card' | 'thumb'
  exact?: boolean
  /** Chat's top emote then, in the picture's place when there is none (recapBestCss: `data-emote`). */
  emote?: string
  className: string
  /** Waits until it is nearly on screen. */
  lazy?: boolean
}

/** The stream's own picture of a moment, drawn by content/moment-frames.js once it is in. Decoration: its numbers stand beside it. */
export function Picture({ point, at, kind, exact = false, emote, className, lazy = false }: PictureProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const [api, setApi] = useState(frames)
  const [near, setNear] = useState(!lazy)
  useEffect(() => {
    if (api) return
    const ready = (): void => setApi(frames())
    addEventListener(MOMENT_FRAMES_READY_EVENT, ready)
    ready()
    return () => removeEventListener(MOMENT_FRAMES_READY_EVENT, ready)
  }, [api])
  useEffect(() => {
    if (near || !ref.current) return
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return }
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setNear(true) }, { rootMargin: '300px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [near])
  const onset = momentClockDisplay(point).approximate ? undefined : point.reactionOnsetOffsetSeconds
  const span = onset == null
    ? { from: point.offsetSeconds - 10, to: point.offsetSeconds + 60, peak: point.offsetSeconds + 30 }
    : { from: onset - 20, to: onset + 30, peak: onset - 3 }
  useEffect(() => { ref.current?.toggleAttribute('inert', true) }, [])
  const key = [kind, span.peak, exact, emote, at.key, at.vodId, at.vodOriginDeltaSeconds].join(' ')
  useEffect(
    () => (api && near && ref.current ? api.mount(ref.current, { kind, ...span, ...(emote ? { emote } : {}), ...(exact ? { exact } : {}), hold: true }, at) : undefined),
    [api, near, key],
  )
  return <span ref={ref} className={className} aria-hidden="true" />
}

export const emoteUrl = (emote: LiveHeatEmote | undefined, backendUrl: string): string | undefined =>
  emote ? extensionEmoteImageUrl(emote as unknown as ExtensionEmote, backendUrl) : undefined

/** The emote as its own button or picture would show it: `size` tall, as wide as it is. */
export function Emote({ emote, backendUrl, size }: { emote: LiveHeatEmote; backendUrl: string; size: number }) {
  return <PulseEmoteImg emote={emote as unknown as ExtensionEmote} backendUrl={backendUrl} width={size} height={size}
    className="prb-e" style={{ width: 'auto', maxWidth: size * 1.8, height: size, objectFit: 'contain' }} eager />
}

export const useTour = (): TourState | null => useSyncExternalStore(subscribeToTour, tourState, tourState)

/** Starts a tour of `stops` in this tab's player. */
export function playStops({ backendUrl, rollups, onJump }: Pick<RecapBestProps, 'backendUrl' | 'rollups' | 'onJump'>, key: string, title: string, stops: TourStop[], backToLive?: () => void): void {
  startTour({
    backToLive,
    key,
    title,
    stops,
    jump: onJump,
    figure: point => {
      const figure = figureOf(point, rollups)
      return { value: figure.value, note: figure.note, name: figure.value.startsWith('×') ? figure.emote?.name : undefined, image: emoteUrl(figure.emote, backendUrl) }
    },
  })
}

export const PlayMark = () => <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M3 1.5v13L14 8z" /></svg>
