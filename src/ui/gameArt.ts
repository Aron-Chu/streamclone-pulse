/**
 * Game box art helpers shared by the live chart's games band (content/twitch.js)
 * and the recap's Games played cards (content/recap.js). The loaded-art cache
 * lives here, in twitch.js, and recap.js takes it from the host
 * (src/shared/recapContract.ts), so art the recap loads lets the band show it.
 */

const GAME_ART_PATH = /^\/ttv-boxart\/\d+(?:_IGDB)?-\d+x\d+\.(?:jpe?g|png)$/i

export interface GamesPlayedVisibleRange {
  startOffset: number
  endOffset: number
}

export function resolveGamesPlayedKeyboardTarget(key: string, currentIndex: number, totalItems: number): number | null {
  if (totalItems <= 0) return null
  const index = Math.max(0, Math.min(totalItems - 1, Math.trunc(currentIndex)))
  if (key === 'ArrowRight' || key === 'ArrowDown') return Math.min(totalItems - 1, index + 1)
  if (key === 'ArrowLeft' || key === 'ArrowUp') return Math.max(0, index - 1)
  if (key === 'Home') return 0
  if (key === 'End') return totalItems - 1
  return null
}

export function safeGameArtUrl(raw: string | undefined): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    const hostname = url.hostname.toLowerCase()
    if (
      url.protocol !== 'https:'
      || url.host.toLowerCase() !== hostname
      || url.username
      || url.password
      || hostname !== 'static-cdn.jtvnw.net'
      || !GAME_ART_PATH.test(url.pathname)
    ) return null
    return url.toString()
  } catch {
    return null
  }
}

export function resolveGameArtCandidates(boxArtUrl: string | undefined, categoryId: string | undefined): string[] {
  const candidates: string[] = []
  const explicit = safeGameArtUrl(boxArtUrl)
  if (explicit) candidates.push(explicit)
  const id = categoryId?.trim()
  if (id && /^\d{1,20}$/.test(id)) {
    const igdb = `https://static-cdn.jtvnw.net/ttv-boxart/${id}_IGDB-144x192.jpg`
    if (id === '14842174') candidates.unshift(igdb)
    for (const suffix of ['144x192.jpg', '144x192.png']) {
      const candidate = `https://static-cdn.jtvnw.net/ttv-boxart/${id}-${suffix}`
      if (!candidates.includes(candidate)) candidates.push(candidate)
    }
    if (!candidates.includes(igdb)) candidates.push(igdb)
  }
  return candidates
}

// Box art this page has already finished loading. The live chart's games band
// shows a thumbnail only for these, so it never starts a picture fetch itself.
const loadedGameArt = new Set<string>()
export function markGameArtLoaded(src: string): void {
  if (src) loadedGameArt.add(src)
}
export function isGameArtLoaded(src: string): boolean {
  return loadedGameArt.has(src)
}
