import { useSyncExternalStore } from 'react'
import { normalizePulseWallpaper, type PulseWallpaperPreference } from './storage.ts'

/*
 * The look being tried in the Settings window's Supporter tab, worn by the
 * panel beside it until the window closes (bigger Settings, 30 Dec: your own
 * panel is the preview). The tab is a page of ours framed in the window: the
 * window names itself in the frame's address, the frame keeps the look under
 * that name on this device, and only the window with that name shows it. It is
 * never synced or sent, and Use on Twitch is still what saves a look.
 */
const PANEL_TRY_ON_KEY = 'pulseWallpaperTrial'
const FINISHES = ['glass', 'etched', 'halo'] as const

export type PanelTryOn = PulseWallpaperPreference & { finish: typeof FINISHES[number] | null }

/** The look `owner`'s frame is trying, from a change to this device's storage; undefined when the change is about something else. */
export function panelTryOnFrom(changes: Record<string, chrome.storage.StorageChange>, area: string, owner: string): PanelTryOn | undefined {
  const raw = area === 'local' ? changes[PANEL_TRY_ON_KEY]?.newValue as { owner?: unknown; finish?: unknown } | undefined : undefined
  if (!raw || raw.owner !== owner) return undefined
  return { ...normalizePulseWallpaper(raw), finish: FINISHES.find(finish => finish === raw.finish) ?? null }
}

export const setPanelTryOn = async (owner: string, look: PanelTryOn): Promise<void> => chrome.storage.local.set({ [PANEL_TRY_ON_KEY]: { ...look, owner } })
export const clearPanelTryOn = async (): Promise<void> => chrome.storage.local.remove(PANEL_TRY_ON_KEY)

/** The frame's address while its window sits beside the panel. */
export const besidePanelHash = (owner: string) => `#beside:${owner}`

const watchAddress = (watcher: () => void) => {
  window.addEventListener('hashchange', watcher)
  return () => window.removeEventListener('hashchange', watcher)
}
/** In the frame: the window beside the panel, or null when there is no panel to preview on. */
export const usePanelBeside = (): string | null =>
  useSyncExternalStore(watchAddress, () => /^#beside:([a-z0-9]{4,16})$/.exec(window.location.hash)?.[1] ?? null)
