import { useEffect, useState } from 'react'
import { twitchLivePreviewUrl } from '../shared/twitchPreview.ts'

/** Twitch answers a missing preview with a grey stand-in picture at another address. */
const isStandIn = (url: string) => /404_preview/.test(url)

/**
 * Twitch's own live preview of a stream (a few minutes old at most), or null
 * while it loads and when there is none, so what is under it shows instead.
 * Fetched rather than pointed at, because only a fetch says that Twitch sent
 * its "no preview" stand-in; where the browser withholds that (no access to
 * the picture host), the address itself is used.
 */
export function useLivePicture(login: string | null, width: number, height: number): string | null {
  const [picture, setPicture] = useState<{ login: string; src: string } | null>(null)
  useEffect(() => {
    const url = login ? twitchLivePreviewUrl(login, width, height) : undefined
    if (!login || !url) return
    let gone = false
    let blobUrl = ''
    void fetch(url, { credentials: 'omit' })
      .then(async response => {
        if (!response.ok || isStandIn(response.url)) return null
        const blob = await response.blob()
        return gone ? null : (blobUrl = URL.createObjectURL(blob))
      }, () => url)
      .then(src => { if (src && !gone) setPicture({ login, src }) })
      .catch(() => null)
    return () => {
      gone = true
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [login, width, height])
  return picture && picture.login === login ? picture.src : null
}

/** The preview itself; it fades in over whatever its box already shows, and goes if it can't be drawn. */
export function LivePicture({ login, width, height }: { login: string | null; width: number; height: number }) {
  const src = useLivePicture(login, width, height)
  const [failed, setFailed] = useState<string | null>(null)
  return src && failed !== src ? <img className="pp-pic" src={src} alt="" onError={() => setFailed(src)} /> : null
}
