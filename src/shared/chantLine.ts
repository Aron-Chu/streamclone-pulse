/**
 * Chat's chanting line (board passover-calls ★H1): the line above the top that
 * shows what chat repeats. On unless switched off in Settings › While you watch,
 * right under the Away line's switch; kept in extension sync storage like it.
 */
export const CHANT_LINE_KEY = 'chantLineEnabled'

export async function getChantLineEnabled(): Promise<boolean> {
  return (await chrome.storage.sync.get(CHANT_LINE_KEY))[CHANT_LINE_KEY] !== false
}

export async function setChantLineEnabled(on: boolean): Promise<void> {
  await chrome.storage.sync.set({ [CHANT_LINE_KEY]: on })
}

/** Calls `on` with the switch now and each time it changes, so the line goes the moment it is switched off; returns the stop. */
export function watchChantLine(on: (enabled: boolean) => void): () => void {
  let live = true
  let updated = false
  getChantLineEnabled().then(next => { if (live && !updated) on(next) }, () => { if (live && !updated) on(true) })
  const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
    if (area === 'sync' && CHANT_LINE_KEY in changes) {
      updated = true
      on(changes[CHANT_LINE_KEY].newValue !== false)
    }
  }
  chrome.storage.onChanged.addListener(changed)
  return () => {
    live = false
    chrome.storage.onChanged.removeListener(changed)
  }
}
