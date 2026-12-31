import { emoteCity } from './city.ts'
import { wallpaperApi } from './index.ts'
import { wallpaperScenes } from './scenes.ts'

/**
 * The wallpaper engine with Emote City's drawing and the six redrawn
 * wallpapers handed over at once, for extension pages (Settings) and tests. On
 * Twitch the engine (content/wallpaper.js) asks for them instead, as
 * content/wallpaper-city.js and content/wallpaper-scenes.js.
 */
wallpaperApi.city?.(emoteCity)
wallpaperApi.scenes?.(wallpaperScenes)

export { wallpaperApi }
