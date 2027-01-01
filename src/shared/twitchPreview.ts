/**
 * Twitch's live preview for a channel. A stream Twitch is still recording has
 * no VOD picture yet (or a "processing" one on a host we do not load), so the
 * live row shows this instead. 160x90 stays crisp at the 72 px thumb.
 */
export function twitchLivePreviewUrl(login: string, width = 160, height = 90): string | undefined {
  const name = login.trim().toLowerCase()
  if (!/^[a-z0-9_]{1,25}$/.test(name)) return undefined
  return `https://static-cdn.jtvnw.net/previews-ttv/live_user_${name}-${width}x${height}.jpg`
}
