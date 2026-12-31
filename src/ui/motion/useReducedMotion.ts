import { useEffect, useState } from 'react'
import { PANEL_STILL_EVENT } from '../../shared/panelMotion.ts'

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** Reads the setting now, for code that runs outside a render's hook order. Still in Settings > Panel counts too. */
export function prefersReducedMotion(): boolean {
  return globalThis.__pulseStill === true || (typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(REDUCED_MOTION_QUERY).matches)
}

export function useReducedMotion(): boolean {
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(REDUCED_MOTION_QUERY)
    const update = () => setReducedMotion(prefersReducedMotion())
    update()
    query.addEventListener?.('change', update)
    window.addEventListener(PANEL_STILL_EVENT, update)
    return () => { query.removeEventListener?.('change', update); window.removeEventListener(PANEL_STILL_EVENT, update) }
  }, [])

  return reducedMotion
}
