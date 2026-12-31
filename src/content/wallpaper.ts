import { mountSpotlight } from '../supporter/wallpaper/spotlight.ts'
import type { BackgroundRequest } from '../shared/messages.ts'
import { askForCityWith, askForScenesWith, wallpaperApi } from '../supporter/wallpaper/index.ts'

/**
 * Entry of `content/wallpaper.js` (src/shared/wallpaperContract.ts). The
 * worker injects it into a Twitch tab the first time a Supporter's panel shows
 * a wallpaper; it registers the engine and draws nothing by itself.
 */
// Checked by shape: a page element named __pulseWallpaper can show through window's named access.
if (typeof globalThis.__pulseWallpaper?.paint !== 'function') {
  globalThis.__pulseWallpaper = { ...wallpaperApi, spotlight: mountSpotlight }
  // Emote City's drawing is its own script (content/wallpaper-city.js), asked for the first time it draws.
  askForCityWith(() => chrome.runtime.sendMessage({ type: 'WALLPAPER_CITY_SCRIPT' } satisfies BackgroundRequest))
  askForScenesWith(() => chrome.runtime.sendMessage({ type: 'WALLPAPER_SCENES_SCRIPT' } satisfies BackgroundRequest))
}
