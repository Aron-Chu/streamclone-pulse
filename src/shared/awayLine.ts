/**
 * While you were away (board widget-ideas ★N1): back on the Twitch tab after
 * 5 minutes or more, a line under the top says how many spikes the panel
 * caught meanwhile. On unless switched off in Settings; kept in extension sync
 * storage like the panel's other switches. Nothing new is fetched for it.
 */
import { AWAY_LINE_KEY, CATCH_UP_KEY, getCatchUp, isCatchUpPlace } from './liveExtras.ts'

export { AWAY_LINE_KEY }

export async function getAwayLineEnabled(): Promise<boolean> {
  return (await chrome.storage.sync.get(AWAY_LINE_KEY))[AWAY_LINE_KEY] !== false
}

export async function setAwayLineEnabled(on: boolean): Promise<void> {
  // Catch up reads an opt-out from before it existed as Off. From here on the two
  // are separate: unless Catch up has a pick of its own, the same save keeps it as it is now.
  const picked = (await chrome.storage.sync.get(CATCH_UP_KEY))[CATCH_UP_KEY]
  await chrome.storage.sync.set({ [AWAY_LINE_KEY]: on, ...(isCatchUpPlace(picked) ? null : { [CATCH_UP_KEY]: await getCatchUp() }) })
}
