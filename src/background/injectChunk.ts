import { getMomentPicturesEnabled } from '../shared/storage.ts'

/**
 * The scripts the worker injects on request, by the message that asks. Each is
 * built by its own vite.*.config.ts and is never part of content/twitch.js, which
 * keeps it out of the size-gated content script:
 * - AFTERGLOW_SCRIPT: the Afterglow header look, when a Supporter's header shows it;
 * - WALLPAPER_SCRIPT: the wallpaper engine, when a Supporter's panel shows a wallpaper;
 * - WALLPAPER_CITY_SCRIPT: Emote City's drawing, when that engine first draws Emote City;
 * - WALLPAPER_SCENES_SCRIPT: the six redrawn wallpapers, when that engine first draws one of them;
 * - MOMENT_FRAMES_SCRIPT: moment pictures, so Pulse can hand it empty picture slots
 *   (nothing is injected while Moment pictures is off in Settings);
 * - CATCH_ME_UP_SCRIPT: Catch me up, so a stream recap can hand it an empty slot;
 * - SETTINGS_WINDOW_SCRIPT, RECAP_SCRIPT, ARRANGE_SCRIPT: the Settings window,
 *   the recap views (with RECAP_BEST_FILE) and Arrange, the first time the panel shows them;
 * - TOP_SLOT_SCRIPT: the top of the live panel (the emote tube and its widgets);
 * - MY_MOMENTS_SCRIPT: My Moments in the panel, the first time its bookmark is used;
 * - ISLANDS_SCRIPT: the Add sheet's extras (Versus usual, Chat range, Will it last?,
 *   Rising emotes, Stream calendar), the first time one is on the panel;
 * - STREAMERS_SCRIPT: Your streamers, when that widget is on the top;
 * - TOP_MORE_SCRIPT: the top's smaller widgets (Also in this game, Chant now,
 *   While you were away, Next moment), the first time one shows;
 * - AWAY_CARD_SCRIPT: the Chat tab's While you were away card, the first time it shows.
 * - ONE_LINE_SCRIPT: the panel's single graph, the first time the chart is set to one line;
 * - CHAT_PAGE_SCRIPT: Settings > Chat, when the Settings window opens;
 * - GLASS_SCRIPT: the panel's glass bar and Stream light, once the panel is on the page.
 * - LIVE_CARDS_SCRIPT: Catch up, the card that reacts to a spike, and the Mini dock.
 * - MOTION_SCRIPT: how the panel moves, once the panel is on the page.
 * - THEATRE_CHAT_SCRIPT: see-through chat over the video in theatre mode, once someone turns it on.
 */
export const HOSTED_CHUNK_FILES = {
  AFTERGLOW_SCRIPT: 'content/afterglow.js',
  WALLPAPER_SCRIPT: 'content/wallpaper.js',
  WALLPAPER_CITY_SCRIPT: 'content/wallpaper-city.js',
  WALLPAPER_SCENES_SCRIPT: 'content/wallpaper-scenes.js',
  MOMENT_FRAMES_SCRIPT: 'content/moment-frames.js',
  CATCH_ME_UP_SCRIPT: 'content/catch-me-up.js',
  SETTINGS_WINDOW_SCRIPT: 'content/settings-window.js',
  RECAP_SCRIPT: 'content/recap.js',
  ARRANGE_SCRIPT: 'content/panel-arrange.js',
  TOP_SLOT_SCRIPT: 'content/top-slot.js',
  MY_MOMENTS_SCRIPT: 'content/my-moments.js',
  ISLANDS_SCRIPT: 'content/islands.js',
  STREAMERS_SCRIPT: 'content/streamers.js',
  TOP_MORE_SCRIPT: 'content/top-more.js',
  AWAY_CARD_SCRIPT: 'content/away-card.js',
  ONE_LINE_SCRIPT: 'content/one-line.js',
  CHAT_PAGE_SCRIPT: 'content/chat-page.js',
  GLASS_SCRIPT: 'content/glass.js',
  LIVE_CARDS_SCRIPT: 'content/live-cards.js',
  THEATRE_CHAT_SCRIPT: 'content/theatre-chat.js',
  MOTION_SCRIPT: 'content/motion.js',
} as const

/** Put in just before the recap, in the same injection, so the recap opens with its cover already there (src/shared/recapBestContract.ts). */
export const RECAP_BEST_FILE = 'content/recap-best.js'

export type HostedChunkType = keyof typeof HOSTED_CHUNK_FILES
export type ChunkScripting = { executeScript: (injection: chrome.scripting.ScriptInjection<unknown[], unknown>) => Promise<unknown> }

/** The build this worker (and the content/twitch.js loaded with it) came from; null in tests. */
const RUNNING_BUILD_ID = typeof __EXTENSION_BUILD_ID__ !== 'undefined' ? __EXTENSION_BUILD_ID__ : null

/**
 * The build now in the extension folder, from dist's extension-target.json.
 * Null when it can't be read: store packages leave that file out. A store
 * install (its manifest has an update_url) is not read at all, so it doesn't
 * fail a file read on every on-request script.
 */
export async function readPackagedBuildId(): Promise<string | null> {
  if (chrome.runtime.getManifest?.().update_url) return null
  try {
    const response = await fetch(chrome.runtime.getURL('extension-target.json'), { cache: 'no-store' })
    if (!response.ok) return null
    const { buildId } = (await response.json()) as { buildId?: unknown }
    return typeof buildId === 'string' && buildId ? buildId : null
  } catch {
    return null
  }
}

/**
 * False when the extension folder now holds another build than the one running.
 * Chrome keeps a loaded unpacked extension's worker and content/twitch.js until
 * it is reloaded, but executeScript reads each file above from disk. A build
 * copied over the folder without a reload would put a new script next to the
 * old content/twitch.js, and a piece the new script takes from it can be missing
 * (3 Dec 2026: content/recap.js asked for ChartZoomPreview, and React error #130
 * replaced the whole panel). On a refusal the worker's reply carries
 * BUILD_CHANGED_NOTE for affected controls. Live data still works.
 * True whenever either build is unknown, so a store package never refuses.
 */
export async function packagedBuildMatches(
  running: string | null = RUNNING_BUILD_ID,
  readPackaged: () => Promise<string | null> = readPackagedBuildId,
): Promise<boolean> {
  if (!running) return true
  const packaged = await readPackaged()
  if (!packaged || packaged === running) return true
  console.error(
    `StreamPulse: the extension folder now holds build ${packaged}, but the browser still runs build ${running}. ` +
      'Reload StreamPulse at chrome://extensions, then reload the Twitch tab.',
  )
  return false
}

/**
 * A refusal blocks only the requested script. The worker can still serve data.
 * Only reloading StreamPulse itself loads the new build, since a
 * tab refresh brings back the old content/twitch.js. It travels in the worker's
 * reply, so its bytes stay out of the size-gated content/twitch.js.
 */
export const BUILD_CHANGED_NOTE = 'Reload StreamPulse in your extensions page, then this tab.'

/** True when injected; 'stale' when refused because the folder holds another build. */
export type ChunkResult = boolean | 'stale'

/**
 * Injects one fixed file (or a fixed pair, in order) into the asking tab, in the frame that asked, in the
 * extension's isolated world (the one its content scripts share), so the panel
 * can call what it registers. The file comes from the table above; the message
 * carries nothing a page could steer. False without a sending tab or when the
 * injection fails; 'stale' when the folder now holds another build (packagedBuildMatches).
 */
export async function injectChunk(
  scripting: ChunkScripting,
  sender: chrome.runtime.MessageSender,
  file: string | string[],
  buildMatches: () => Promise<boolean> = packagedBuildMatches,
): Promise<ChunkResult> {
  const tabId = sender.tab?.id
  if (typeof tabId !== 'number' || tabId < 0) return false
  if (!(await buildMatches())) return 'stale'
  try {
    await scripting.executeScript({ target: { tabId, frameIds: [sender.frameId ?? 0] }, world: 'ISOLATED', files: [file].flat() })
    return true
  } catch {
    return false
  }
}

/** Injects the script a message asks for. Moment pictures is skipped while it is off in Settings. */
export async function injectHostedChunk(
  scripting: ChunkScripting,
  sender: chrome.runtime.MessageSender,
  type: HostedChunkType,
  momentPicturesEnabled: () => Promise<boolean> = getMomentPicturesEnabled,
): Promise<ChunkResult> {
  if (typeof sender.tab?.id !== 'number' || sender.tab.id < 0) return false
  if (type === 'MOMENT_FRAMES_SCRIPT' && !(await momentPicturesEnabled().catch(() => false))) return false
  return injectChunk(scripting, sender, type === 'RECAP_SCRIPT' ? [RECAP_BEST_FILE, HOSTED_CHUNK_FILES[type]] : HOSTED_CHUNK_FILES[type])
}
