import { useEffect, useState } from 'react'

/** Windows' "Transparency effects" off (and macOS "Reduce transparency") reports this. */
export const REDUCED_TRANSPARENCY_QUERY = '(prefers-reduced-transparency: reduce)'

/** The one sentence for it, wherever it is said, while the computer keeps every island solid (TransparencyNote adds the Windows path after it). */
export const SOLID_CARDS_NOTE = 'Your computer’s transparency effects are off, so islands stay solid.'

/** This computer runs Windows, so the transparency note can name its switch (TransparencyNote). */
export function onWindows(): boolean {
  const nav = globalThis.navigator as (Navigator & { userAgentData?: { platform?: string } }) | undefined
  if (!nav) return false
  return /^win/i.test(nav.userAgentData?.platform ?? nav.platform ?? '') || /Windows/.test(nav.userAgent ?? '')
}

/**
 * Whether the computer asks for no transparency, followed live. While it does,
 * the panel draws every card solid (theme.ts) and Card darkness changes
 * nothing, so it is greyed out with SOLID_CARDS_NOTE beside it.
 * Unknown (no matchMedia) reads false: the controls stay usable.
 */
export function useReducedTransparency(): boolean {
  const [reduced, setReduced] = useState(() => readReducedTransparency())
  useEffect(() => {
    const query = typeof window.matchMedia === 'function' ? window.matchMedia(REDUCED_TRANSPARENCY_QUERY) : null
    if (!query) return
    const changed = () => setReduced(query.matches)
    changed()
    query.addEventListener?.('change', changed)
    return () => query.removeEventListener?.('change', changed)
  }, [])
  return reduced
}

function readReducedTransparency(): boolean {
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_TRANSPARENCY_QUERY).matches
  } catch {
    return false
  }
}
