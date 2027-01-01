/**
 * How much the panel and chat effects move (Settings > Panel > Motion; Aron's
 * picks of 30 and 31 Dec), kept in extension sync storage:
 * - calm: things arrive in turn, the graph draws, numbers count up;
 * - lively: the same with more bounce, and emotes float up when chat goes wild;
 * - still: nothing moves, chat effects included, whatever the computer's own setting is.
 * A computer that asks for less motion always gets a still panel.
 */
export type PanelMotion = 'calm' | 'lively' | 'still'
export const PANEL_MOTION_KEY = 'panelMotion'

export const storedPanelMotion = (value: unknown): PanelMotion => value === 'lively' || value === 'still' ? value : 'calm'
export const getPanelMotion = async (): Promise<PanelMotion> => storedPanelMotion((await chrome.storage.sync.get(PANEL_MOTION_KEY))[PANEL_MOTION_KEY])
export const setPanelMotion = (value: PanelMotion): Promise<void> => chrome.storage.sync.set({ [PANEL_MOTION_KEY]: value })

/** Fired on the window when Still is switched on or off. */
export const PANEL_STILL_EVENT = 'pulse-still'

export interface PanelMotionApi {
  /** The panel's two shadow roots, from content/glass.js. */
  attach: (tabs: ShadowRoot, panel: ShadowRoot) => void
  /** The panel opened: its islands rise, top first, the graph draws and the numbers count up. */
  open: (islands: HTMLElement[]) => Animation[]
  /** Chat's speed just jumped (content/chatSpeed.ts); `src` is the emote it is using. */
  spike: (src?: string) => void
}

declare global {
  /** Registered by content/motion.js. */
  var __pulseMotion: PanelMotionApi | undefined
  /** Still is picked: the panel's own scripts move nothing either (useReducedMotion.ts). */
  var __pulseStill: boolean | undefined
}
