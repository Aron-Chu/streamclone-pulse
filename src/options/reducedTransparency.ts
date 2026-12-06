import { useEffect, useState } from 'react'

/** Windows' "Transparency effects" off (and macOS "Reduce transparency") reports this. */
export const REDUCED_TRANSPARENCY_QUERY = '(prefers-reduced-transparency: reduce)'

/** The line under Frost and Card shade while the computer keeps every card solid. */
export const SOLID_CARDS_NOTE = 'Your computer’s transparency effects are off, so cards stay solid.'

/**
 * Whether the computer asks for no transparency, followed live. While it does,
 * the panel draws every card solid (theme.ts) and Frost and Card shade change
 * nothing, so their controls are greyed out with SOLID_CARDS_NOTE under them.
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
