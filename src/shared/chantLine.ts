/**
 * The two things the top of the panel says about chat on this screen: what it
 * chants (board passover-calls ★H1) and how it votes with 1s and 2s (board
 * supporter-panel-audit-20261227). Each is on unless switched off in
 * Settings › Chat; the switches are kept in extension sync storage.
 */
export const CHANT_LINE_KEY = 'chantLineEnabled'
export const CHAT_VOTE_KEY = 'chatVoteEnabled'
type Key = typeof CHANT_LINE_KEY | typeof CHAT_VOTE_KEY

const get = async (key: Key): Promise<boolean> => (await chrome.storage.sync.get(key))[key] !== false
const set = (key: Key, on: boolean): Promise<void> => chrome.storage.sync.set({ [key]: on })

export const getChantLineEnabled = (): Promise<boolean> => get(CHANT_LINE_KEY)
export const setChantLineEnabled = (on: boolean): Promise<void> => set(CHANT_LINE_KEY, on)
export const getChatVoteEnabled = (): Promise<boolean> => get(CHAT_VOTE_KEY)
export const setChatVoteEnabled = (on: boolean): Promise<void> => set(CHAT_VOTE_KEY, on)

/** Calls `on` with the switch now and each time it changes, so what it shows goes the moment it is switched off; returns the stop. */
export function watchChatSwitch(key: Key, on: (enabled: boolean) => void): () => void {
  let live = true
  let updated = false
  get(key).then(next => { if (live && !updated) on(next) }, () => { if (live && !updated) on(true) })
  const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
    if (area === 'sync' && key in changes) {
      updated = true
      on(changes[key].newValue !== false)
    }
  }
  chrome.storage.onChanged.addListener(changed)
  return () => {
    live = false
    chrome.storage.onChanged.removeListener(changed)
  }
}
