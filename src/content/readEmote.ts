import { safeImageUrl } from '../shared/safeUrl.ts'

export interface ChatEmote { name: string; src?: string }

/**
 * An emote's name and, from a known emote CDN only, its picture. Its own file,
 * with no state, so content/top-more.js can carry it (src/shared/topMoreContract.ts).
 */
export function readEmote(img: Element): ChatEmote | undefined {
  const name = img.getAttribute('alt')?.trim()
  if (!name || name.length > 40) return undefined
  const src = safeImageUrl(img.getAttribute('src') || img.getAttribute('srcset')?.trim().split(/[\s,]+/)[0])
  return src ? { name, src } : { name }
}
