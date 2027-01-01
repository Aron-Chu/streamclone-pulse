/**
 * How the panel looks without a wallpaper (Settings > Panel > Background: Plain
 * or Stream light), kept in extension sync storage:
 * - floating: black, with the bottom bar as a pane of glass over what scrolls under it;
 * - light: the same, over the stream's own colours, softly lit from behind.
 * Nothing stored means floating, and then a computer that asks for less
 * transparency gets a solid bar. A look somebody picked is always drawn.
 * A wallpaper is the third background: the last pick wins (storage.ts).
 */
export type PanelLook = 'floating' | 'light'
export const PANEL_LOOK_KEY = 'panelLook'

export const storedPanelLook = (value: unknown): PanelLook | undefined => value === 'floating' || value === 'light' ? value : undefined

export async function getPanelLook(): Promise<PanelLook> {
  return storedPanelLook((await chrome.storage.sync.get(PANEL_LOOK_KEY))[PANEL_LOOK_KEY]) ?? 'floating'
}

/** What content/glass.js registers: it draws both looks on the panel's two hosts. */
export type GlassAttach = (tabs: ShadowRoot, panel: ShadowRoot) => void

declare global {
  var __pulseGlass: GlassAttach | undefined
}
