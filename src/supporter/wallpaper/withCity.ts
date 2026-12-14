import { emoteCity } from './city.ts'
import { wallpaperApi } from './index.ts'

/**
 * The wallpaper engine with Emote City's drawing handed over at once, for
 * extension pages (Settings) and tests. On Twitch the engine
 * (content/wallpaper.js) asks for it instead, as content/wallpaper-city.js.
 */
wallpaperApi.city?.(emoteCity)

export { wallpaperApi }
