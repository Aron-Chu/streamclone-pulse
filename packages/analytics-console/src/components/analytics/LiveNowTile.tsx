/**
 * "Watch live": Twitch's own live picture beside the channel's name, a link to the channel on Twitch, while the page
 * says this stream is the channel's live one (Aron 2026-12-25; it topped the Moments list before). Never on a moment
 * card or the bar strip, where a live picture would pass for the moment's own frame.
 *
 * The picture is Twitch's previews-ttv thumbnail, which Twitch itself refreshes every few minutes, so the hover
 * says it can be a few minutes old and shows no time of its own (we never learn when Twitch took it). The URL
 * carries a 5-minute bucket so a browser cache can't hold an older one, and the link asks again every 5 minutes.
 * A failed load hides it until the next bucket. A tab kept in view never learns a stream ended (a tab return,
 * Refresh data or a reload re-reads it), and Twitch answers an offline channel's URL with its offline picture (no
 * error), so it also hides once the newest measured minute (`lastMinuteMs`, what the header's "Updated" names)
 * is over 10 minutes old, checked on the same 5-minute tick. The package can't import WEB's hubFormat.ts
 * (twitchLivePreviewUrlFresh, a 3-minute bucket), so the URL is built here.
 * `held` keeps the tile's box, empty, while the page is still asking whether this is the channel's newest stream:
 * arriving later, the picture squeezed the line beside it onto one more row and moved the whole page down on a phone.
 * Styles: WEB/src/ui/charts/sp-session-page.css (`.ssp-live`).
 */
import { useEffect, useState } from 'react'

/** How often the tile asks Twitch for a newer picture, and the URL's cache bucket. */
export const LIVE_NOW_REFRESH_MS = 5 * 60_000
export const LIVE_NOW_LABEL = "Twitch's picture, can be a few minutes old"
/** No measured minute for this long: the feed has stalled or the stream ended, so no "Watch live". */
export const LIVE_NOW_STALE_MS = 10 * 60_000

const TWITCH_LOGIN = /^[a-z0-9_]{1,25}$/

/** Twitch's live picture for `login` at `width`x`height`, bucketed to 5 minutes; null for a login Twitch can't have. */
export function liveNowPreviewUrl(login: string, nowMs: number, width = 640, height = 360): string | null {
  const slug = typeof login === 'string' ? login.trim().toLowerCase() : ''
  if (!TWITCH_LOGIN.test(slug) || !Number.isFinite(nowMs)) return null
  const bucket = Math.floor(nowMs / LIVE_NOW_REFRESH_MS)
  return `https://static-cdn.jtvnw.net/previews-ttv/live_user_${slug}-${width}x${height}.jpg?t=${bucket}`
}

export function LiveNowTile({ login, lastMinuteMs, held = false, now = Date.now }: { login: string; lastMinuteMs: number | null; held?: boolean; now?: () => number }) {
  const [nowMs, setNowMs] = useState(() => now())
  const [failed, setFailed] = useState<string | null>(null)

  useEffect(() => {
    const timer = setInterval(() => setNowMs(now()), LIVE_NOW_REFRESH_MS)
    return () => clearInterval(timer)
  }, [now])

  const src = liveNowPreviewUrl(login, nowMs, 440, 248)
  if (!src || failed === src) return null
  if (lastMinuteMs == null || !Number.isFinite(lastMinuteMs) || nowMs - lastMinuteMs > LIVE_NOW_STALE_MS) return null
  if (held) return <span className="ssp-live ssp-live-held" data-live-now-held aria-hidden="true" />
  return (
    <a
      className="ssp-live"
      data-live-now
      href={`https://www.twitch.tv/${login.trim().toLowerCase()}`}
      target="_blank"
      rel="noopener noreferrer"
      title={LIVE_NOW_LABEL}
      aria-label={`Watch live: ${login} on Twitch (opens in a new tab)`}
    >
      <img src={src} alt="" width={440} height={248} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
      <span className="ssp-live-go" aria-hidden="true">
        <svg viewBox="0 0 12 12"><path d="M3 1.8v8.4L10 6z" /></svg>
        Watch live
      </span>
    </a>
  )
}
