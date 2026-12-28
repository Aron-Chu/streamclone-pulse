import { getBackendUrl } from './apiClient'

export type EmoteDisplayScale = '1x' | '2x' | '4x'

/** HTTPS CDN / hosted hosts permitted for <img src> emote rendering. */
export const ALLOWED_EMOTE_IMAGE_HOSTS = Object.freeze([
  'cdn.7tv.app',
  'static-cdn.jtvnw.net',
  'cdn.frankerfacez.com',
  'cdn.betterttv.net',
  'api.streampulse.stream',
])

/**
 * Allow only https emote CDN / hosted proxy URLs (or relative /emotes/ paths).
 * Strengthens img-src binding against javascript:/data: and arbitrary hosts.
 */
export function isAllowedEmoteImageUrl(url: string | undefined): boolean {
  return sanitizeEmoteImageUrl(url) !== undefined
}

/**
 * Return a URL.href only after https + host allowlist validation.
 * Callers must bind this return value (not the raw input) to img src.
 */
export function sanitizeEmoteImageUrl(url: string | undefined): string | undefined {
  if (!url?.trim()) return undefined
  const trimmed = url.trim()
  try {
    const parsed = trimmed.startsWith('/emotes/')
      ? new URL(trimmed, getBackendUrl())
      : new URL(trimmed, getBackendUrl())
    if (parsed.protocol !== 'https:') return undefined
    if (!ALLOWED_EMOTE_IMAGE_HOSTS.includes(parsed.hostname.toLowerCase())) return undefined
    return parsed.href
  } catch {
    return undefined
  }
}

/** Resolve backend-relative emote paths (`/emotes/{id}/1x.webp`) for img src. */
export function absolutizeEmoteAssetUrl(url: string | undefined): string | undefined {
  if (!url?.trim()) return url
  const trimmed = url.trim()
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed
  if (trimmed.startsWith('/')) return `${getBackendUrl()}${trimmed}`
  return trimmed
}

/** True when URL points at the Streamclone emote proxy (often 404 for unsynced UUIDs). */
export function isBackendEmoteProxyUrl(url: string | undefined): boolean {
  if (!url?.trim()) return false
  const trimmed = url.trim()
  if (trimmed.startsWith('/emotes/')) return true
  try {
    const parsed = new URL(trimmed, getBackendUrl())
    return parsed.pathname.startsWith('/emotes/')
  } catch {
    return false
  }
}

/** Prefer a direct CDN URL; fall back to catalog when bucket rows only have proxy paths. */
export function preferResolvableEmoteUrl(
  direct: string | undefined,
  fallback: string | undefined,
): string | undefined {
  const absDirect = absolutizeEmoteAssetUrl(direct)
  if (absDirect && !isBackendEmoteProxyUrl(absDirect)) {
    const safe = sanitizeEmoteImageUrl(absDirect)
    if (safe) return safe
  }
  const absFallback = absolutizeEmoteAssetUrl(fallback)
  if (absFallback && !isBackendEmoteProxyUrl(absFallback)) {
    const safe = sanitizeEmoteImageUrl(absFallback)
    if (safe) return safe
  }
  return sanitizeEmoteImageUrl(absDirect) ?? sanitizeEmoteImageUrl(absFallback)
}

/**
 * Provider-aware scale swap for responsive emote delivery.
 * 7TV / hosted proxy: …/{1x|2x|4x}.webp
 * Twitch static CDN: …/{1.0|2.0|3.0}
 * FFZ: trailing /{1|2|4}
 * BTTV: trailing /{1x|2x|3x}, with or without .webp/.gif/.png; its biggest is 3x, so 4x asks 3x
 */
export function emoteUrlForScale(url: string | undefined, scale: EmoteDisplayScale): string | undefined {
  const abs = absolutizeEmoteAssetUrl(url)
  if (!abs) return abs
  try {
    const u = new URL(abs)
    const host = u.hostname.toLowerCase()
    if (host === 'cdn.7tv.app' || u.pathname.startsWith('/emotes/')) {
      u.pathname = u.pathname.replace(/\/[124]x\.webp$/i, `/${scale}.webp`)
      return u.toString()
    }
    if (host === 'static-cdn.jtvnw.net') {
      const twScale = scale === '1x' ? '1.0' : scale === '2x' ? '2.0' : '3.0'
      u.pathname = u.pathname.replace(/\/(1\.0|2\.0|3\.0)$/i, `/${twScale}`)
      return u.toString()
    }
    if (host === 'cdn.frankerfacez.com') {
      const ffz = scale === '1x' ? '1' : scale === '2x' ? '2' : '4'
      u.pathname = u.pathname.replace(/\/[124]$/i, `/${ffz}`)
      return u.toString()
    }
    if (host === 'cdn.betterttv.net') {
      const bttv = scale === '4x' ? '3x' : scale
      u.pathname = u.pathname.replace(/\/[123]x(\.(?:webp|gif|png))?$/i, `/${bttv}$1`)
      return u.toString()
    }
  } catch {
    return abs
  }
  return abs
}

/** A Twitch emote drawn this small or smaller uses its still (not animated) file. */
export const STATIC_EMOTE_MAX_PX = 20
/** Only a picture drawn this wide or wider may ask for the 4x file; below it the biggest is 2x. */
export const WIDE_EMOTE_MIN_PX = 64

/**
 * Twitch's still file for an emote URL (`…/default/dark/2.0` → `…/static/dark/2.0`).
 * An animated emote is up to ~200 KB at 2.0; the first frame draws the same at 20 px.
 * Other URLs come back unchanged.
 */
export function staticTwitchEmoteUrl(url: string | undefined): string | undefined {
  if (!url) return url
  return url.replace(/^(https:\/\/static-cdn\.jtvnw\.net\/emoticons\/v2\/[^/]+\/)default\//i, '$1static/')
}

/**
 * The still file of an emote, for a reader who asked for less motion. 7TV and BTTV keep one only for an emote that
 * moves, so where it can't be loaded the usual file is already still. Undefined where the service has none (FFZ).
 */
export function stillEmoteUrl(url: string | undefined): string | undefined {
  const still = staticTwitchEmoteUrl(url)
    ?.replace(/^(https:\/\/cdn\.7tv\.app\/emote\/[^/]+\/[1-4]x)\.webp$/, '$1_static.webp')
    .replace(/^(https:\/\/cdn\.betterttv\.net\/emote\/[^/]+\/)([1-3]x)(?:\.\w+)?$/, '$1static/$2.webp')
  return still === url ? undefined : still
}

const prefersReducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * For a reader who asked for less motion: every emote picture on the page, served or drawn later, by any page or
 * package, asks for its still file. One watcher instead of a rule at each of the dozen places that draw an emote.
 * A picture whose still file is missing goes back to its usual one, which is then already still.
 */
export function keepEmotesStill(doc: Document = document): () => void {
  if (!prefersReducedMotion()) return () => {}
  const usual = new WeakMap<HTMLImageElement, { src: string; srcset: string | null }>()
  const noStill = new Set<string>()
  const settle = (img: HTMLImageElement) => {
    const src = img.getAttribute('src') ?? '', srcset = img.getAttribute('srcset')
    const still = stillEmoteUrl(src)
    if (!still || noStill.has(src)) return
    usual.set(img, { src, srcset })
    if (srcset) img.setAttribute('srcset', srcset.split(',').map(part => {
      const [url, size] = part.trim().split(/\s+/)
      return [stillEmoteUrl(url) ?? url, size].filter(Boolean).join(' ')
    }).join(', '))
    img.setAttribute('src', still)
  }
  const failed = (event: Event) => {
    const img = event.target
    if (!(img instanceof HTMLImageElement)) return
    const was = usual.get(img)
    if (!was || img.getAttribute('src') !== stillEmoteUrl(was.src)) return
    // The picture has not failed yet, only its still file: the page's own fallback must not run.
    event.stopImmediatePropagation()
    usual.delete(img)
    noStill.add(was.src)
    if (was.srcset) img.setAttribute('srcset', was.srcset)
    img.setAttribute('src', was.src)
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.target instanceof HTMLImageElement) settle(record.target)
      for (const node of record.addedNodes) {
        if (node instanceof HTMLImageElement) settle(node)
        else if (node instanceof Element) node.querySelectorAll('img').forEach(settle)
      }
    }
  })
  doc.addEventListener('error', failed, true)
  doc.querySelectorAll('img').forEach(settle)
  observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] })
  return () => { observer.disconnect(); doc.removeEventListener('error', failed, true) }
}

/**
 * Build srcset for ordinary card/row sizes: 1x and 2x, so a 3x phone gets 2x, not
 * the biggest file. The 4x file is offered only to a picture drawn `cssPx` >= 64.
 */
export function emoteSrcSet(url: string | undefined, cssPx = 28): string | undefined {
  const still = (value: string | undefined) => (cssPx <= STATIC_EMOTE_MAX_PX ? staticTwitchEmoteUrl(value) : value)
  const u1 = still(emoteUrlForScale(url, '1x'))
  const u2 = still(emoteUrlForScale(url, '2x'))
  const u4 = cssPx >= WIDE_EMOTE_MIN_PX ? still(emoteUrlForScale(url, '4x')) : undefined
  if (!u1 || !u2) return undefined
  if (u1 === u2 && (!u4 || u4 === u2)) return undefined
  const parts = [`${u1} 1x`, `${u2} 2x`]
  if (u4 && u4 !== u2) parts.push(`${u4} 4x`)
  return parts.join(', ')
}

/** Default display URL for small cards/rows: 1x (still for Twitch under ~20 px), not 4x. */
export function emoteDisplaySrc(url: string | undefined, cssPx = 28): string | undefined {
  const scaled =
    cssPx >= WIDE_EMOTE_MIN_PX
      ? emoteUrlForScale(url, '4x') ?? absolutizeEmoteAssetUrl(url)
      : cssPx >= 40
        ? emoteUrlForScale(url, '2x') ?? absolutizeEmoteAssetUrl(url)
        : emoteUrlForScale(url, '1x') ?? absolutizeEmoteAssetUrl(url)
  return sanitizeEmoteImageUrl(cssPx <= STATIC_EMOTE_MAX_PX ? staticTwitchEmoteUrl(scaled) : scaled)
}

/**
 * Rebuild a provider CDN URL from a stored (provider, id) pair. Saved moments
 * deliberately persist no media URLs; only well-formed provider IDs qualify.
 */
export function emoteImageUrlFromIdentity(provider: string | undefined, id: string | undefined): string | undefined {
  const value = id?.trim()
  if (!value) return undefined
  switch ((provider ?? '').trim().toLowerCase()) {
    case 'seventv':
    case '7tv':
      return /^(?:[0-9A-HJKMNP-TV-Z]{26}|[0-9a-f]{24})$/i.test(value) ? `https://cdn.7tv.app/emote/${value}/1x.webp` : undefined
    case 'twitch':
      return /^(?:emotesv2_[0-9a-f]{32}|\d{1,12})$/.test(value) ? `https://static-cdn.jtvnw.net/emoticons/v2/${value}/default/dark/1.0` : undefined
    case 'ffz':
    case 'frankerfacez':
      return /^\d{1,10}$/.test(value) ? `https://cdn.frankerfacez.com/emoticon/${value}/1` : undefined
    case 'bttv':
    case 'betterttv':
      return /^[0-9a-f]{24}$/.test(value) ? `https://cdn.betterttv.net/emote/${value}/1x` : undefined
    default:
      return undefined
  }
}
