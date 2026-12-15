/**
 * The hub's All / Twitch / Kick choice (STR-107 board pick 2C, 8 Dec), kept on
 * this device. It only applies while the hub has Kick rows: with none the hub
 * is All, whatever was saved, so a saved "Kick" never hides the Twitch strip.
 */
import { useCallback, useState } from 'react'

export type HubPlatform = 'all' | 'twitch' | 'kick'

export const HUB_PLATFORM_KEY = 'sp:hubPlatform:v1'

const isPlatform = (value: unknown): value is HubPlatform => value === 'all' || value === 'twitch' || value === 'kick'

function readSaved(): HubPlatform {
  try {
    const saved = typeof window === 'undefined' ? null : window.localStorage.getItem(HUB_PLATFORM_KEY)
    return isPlatform(saved) ? saved : 'all'
  } catch {
    return 'all'
  }
}

/** `[shown, choose]`: the platform on screen (All while there are no Kick rows) and the switch's setter. */
export function useHubPlatform(hasKick: boolean, requested?: string | null): readonly [HubPlatform, (next: HubPlatform) => void] {
  const [saved, setSaved] = useState<HubPlatform>(readSaved)
  const choose = useCallback((next: HubPlatform) => {
    setSaved(next)
    try {
      window.localStorage.setItem(HUB_PLATFORM_KEY, next)
    } catch {
      // private mode or a full store: the choice lasts until the page closes
    }
  }, [])
  const choice = isPlatform(requested) ? requested : saved
  return [hasKick ? choice : 'all', choose] as const
}
