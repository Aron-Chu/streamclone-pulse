/**
 * What a live stream adds to the panel, and how chat sits in theatre mode.
 * All three are Aron's picks of 30 Dec, kept in extension sync storage:
 * - Catch up: join late, play the biggest minutes so far, go back to live;
 * - the card that reacts when chat spikes, off until it is turned on;
 * - Twitch's chat beside the video, over it as glass, or over it with no pane.
 */
export const AWAY_LINE_KEY = 'awayLineEnabled'
export const CATCH_UP_KEY = 'catchUp'
export const REACT_CARD_KEY = 'reactCard'
export const THEATRE_CHAT_KEY = 'theatreChat'

export type CatchUpPlace = 'both' | 'panel' | 'player' | 'off'
export type TheatreChat = 'beside' | 'glass' | 'clear'

export const storedTheatreChat = (value: unknown): TheatreChat => value === 'glass' || value === 'clear' ? value : 'beside'

const read = async (key: string): Promise<unknown> => (await chrome.storage.sync.get(key))[key]

export const isCatchUpPlace = (value: unknown): value is CatchUpPlace =>
  value === 'both' || value === 'panel' || value === 'player' || value === 'off'

/** Carry forward an away opt-out until a Catch up choice exists. Reads never change sync storage. */
export async function getCatchUp(): Promise<CatchUpPlace> {
  const items = await chrome.storage.sync.get([CATCH_UP_KEY, AWAY_LINE_KEY])
  const place = items[CATCH_UP_KEY]
  if (isCatchUpPlace(place)) return place
  return items[AWAY_LINE_KEY] === false ? 'off' : 'both'
}
export const setCatchUp = (value: CatchUpPlace): Promise<void> => chrome.storage.sync.set({ [CATCH_UP_KEY]: value })
export const getReactCard = async (): Promise<boolean> => (await read(REACT_CARD_KEY)) === true
export const setReactCard = (value: boolean): Promise<void> => chrome.storage.sync.set({ [REACT_CARD_KEY]: value })
export const getTheatreChat = async (): Promise<TheatreChat> => storedTheatreChat(await read(THEATRE_CHAT_KEY))
export const setTheatreChat = (value: TheatreChat): Promise<void> => chrome.storage.sync.set({ [THEATRE_CHAT_KEY]: value })

declare global {
  /** Registered by content/theatre-chat.js; content/glass.js hands it the panel's shadow roots. */
  var __pulseTheatreChat: ((roots: ShadowRoot[]) => void) | undefined
}
