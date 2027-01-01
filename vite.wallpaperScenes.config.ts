import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extensionResolve, isStoreBuild, sharedOutput } from './vite.shared.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * content/wallpaper-scenes.js: the six redrawn wallpapers (src/supporter/wallpaper/scenes.ts),
 * built on its own so it counts against neither the Twitch content script nor
 * content/wallpaper.js. The wallpaper engine asks the worker for it the first
 * time a panel draws one of them (src/background/injectChunk.ts); it takes the
 * engine's helpers from the engine itself. Same minifier as the engine.
 */
export default defineConfig({
  root,
  resolve: extensionResolve(),
  define: {
    __EXTENSION_STORE_BUILD__: JSON.stringify(isStoreBuild),
  },
  build: {
    minify: 'terser',
    terserOptions: {
      compress: { passes: 2, toplevel: true },
      mangle: { toplevel: true },
    },
    outDir: 'dist',
    emptyOutDir: false,
    copyPublicDir: false,
    rollupOptions: {
      input: resolve(root, 'src/content/wallpaperScenes.ts'),
      output: {
        ...sharedOutput,
        entryFileNames: 'content/wallpaper-scenes.js',
        format: 'iife',
        inlineDynamicImports: true,
        name: 'StreamPulseWallpaperScenes',
      },
    },
  },
})
