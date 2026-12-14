import { emoteCity } from '../supporter/wallpaper/city.ts'

/**
 * Entry of `content/wallpaper-city.js`: Emote City's drawing. The engine
 * (content/wallpaper.js) asks the worker for it the first time a panel draws
 * Emote City, and the worker injects it into the same frame; it hands itself
 * to the engine there, which paints the waiting panel again.
 */
// Checked by shape, as content/wallpaper.ts registers the engine.
if (typeof globalThis.__pulseWallpaper?.city === 'function') globalThis.__pulseWallpaper.city(emoteCity)
