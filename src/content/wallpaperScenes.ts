import { wallpaperScenes } from '../supporter/wallpaper/scenes.ts'

/**
 * Entry of `content/wallpaper-scenes.js`: the six redrawn wallpapers. The
 * engine (content/wallpaper.js) asks the worker for them the first time a
 * panel draws one, and they hand themselves over as Emote City does
 * (./wallpaperCity.ts).
 */
if (typeof globalThis.__pulseWallpaper?.scenes === 'function') globalThis.__pulseWallpaper.scenes(wallpaperScenes)
