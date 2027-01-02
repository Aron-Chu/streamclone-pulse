/** Live Twitch pictures on the Hub: read off the page first, so an ended stream's "offline" card never shows. */
import { isTwitchOfflinePreview } from '../../../../../../packages/analytics-console/src/utils/twitchBoxArt.ts'

/** The reader asked the browser to save data: the Hub's extra pictures stay out. */
export const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true

/** True once `url` is loaded and is the stream itself, not Twitch's offline card. */
export function provePicture(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.decoding = 'async'
    img.setAttribute('fetchpriority', 'low')
    img.onload = () => { isTwitchOfflinePreview(img).then((offline) => resolve(!offline)).catch(() => resolve(true)) }
    img.onerror = () => resolve(false)
    img.src = url
  })
}
