import { useState, type ReactNode } from 'react'
import { timestamp, type MomentReference } from './model.ts'
import { isDevLoopbackHostname } from '../../shared/devHosts.ts'

/** Ephemeral source projection; never persist expiring media URLs as bookmark identity. */
export interface MomentPresentation {
  gameAtMoment?: string
  image?: { url: string; sampledOffsetSeconds: number }
  /**
   * Chat's top emote in the moment's minute, from the minute this page already
   * read. Shown, as the panel's card does, when no frame was kept.
   */
  emote?: { url: string; name: string }
  /** A backend-authored comparison with its denominator; not computed from UI samples. */
  signal?: { label: string; basis: string; illustrative?: boolean }
  analysisUrl?: string
}

export function safePresentationUrl(raw?: string): string | undefined {
  if (!raw) return undefined
  // A picture kept on this device (src/shared/momentPictureStore.ts), read into this page.
  const origin = globalThis.location?.origin
  if (origin && origin !== 'null' && raw.startsWith(`blob:${origin}/`)) return raw
  try {
    const url = new URL(raw)
    if (url.username || url.password) return undefined
    return url.protocol === 'https:' || (url.protocol === 'http:' && isDevLoopbackHostname(url.hostname)) ? url.href : undefined
  } catch { return undefined }
}

/** Emote artwork only from the providers the extension loads emotes from. */
export function safeEmoteArtUrl(raw?: string): string | undefined {
  if (!raw) return undefined
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && !url.port && !url.username && !url.password
      && ['cdn.7tv.app', 'static-cdn.jtvnw.net', 'cdn.betterttv.net', 'cdn.frankerfacez.com'].includes(url.hostname) ? url.href : undefined
  } catch { return undefined }
}

/**
 * A list row's picture: the saved frame; with none, the minute's chat bars
 * (L1, `spark`), else chat's top emote in that minute, as the panel's card
 * shows; else the same empty frame. The time chip sits bottom-right either
 * way, clear of the bars; the row's own chip says whether the replay plays, so
 * the frame does not repeat it.
 */
export function MomentMedia({ moment, presentation, spark }: { moment: MomentReference; presentation?: MomentPresentation; spark?: ReactNode }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const [failedEmote, setFailedEmote] = useState<string | null>(null)
  const src = safePresentationUrl(presentation?.image?.url)
  const sampled = presentation?.image?.sampledOffsetSeconds
  const hasImage = !!src && failedUrl !== src && sampled !== undefined && Number.isFinite(sampled) && sampled >= 0
  const bars = hasImage ? null : spark ?? null
  const emoteSrc = hasImage || bars ? undefined : safeEmoteArtUrl(presentation?.emote?.url)
  const hasEmote = !!emoteSrc && failedEmote !== emoteSrc
  return <figure className="pl-media pl-media-compact">
    <div className="pl-media-frame" data-empty={hasImage || bars || hasEmote ? undefined : 'true'} data-stand-in={bars ? 'spark' : hasEmote ? 'emote' : undefined}>
      {hasImage ? <img src={src} alt={`Stream preview near ${timestamp(sampled!)} — ${presentation?.gameAtMoment ?? moment.channel}`} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailedUrl(src!)} />
        : bars ? bars
        : hasEmote
          ? <img className="pl-media-emote" src={emoteSrc} alt={`No picture kept · chat’s top emote: ${presentation!.emote!.name}`} title={`Chat’s top emote: ${presentation!.emote!.name}`} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailedEmote(emoteSrc!)} />
          : <span className="pl-media-none">No picture</span>}
      <span className="pl-media-clock">{timestamp(moment.offsetSeconds)}</span>
    </div>
  </figure>
}

/** The backend's comparison for this moment; nothing when it sends none. */
export function MomentSignal({ presentation }: { presentation?: MomentPresentation }) {
  const signal = presentation?.signal
  if (!signal) return null
  return <div className="pl-moment-signal"><span className="pl-signal-dot" aria-hidden="true" /><div>
    <strong>{signal.label}</strong>
    <p className="pl-muted">{`${signal.illustrative ? 'Illustrative example · ' : ''}${signal.basis}`}</p>
  </div></div>
}
