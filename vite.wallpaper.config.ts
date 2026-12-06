import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extensionResolve, isStoreBuild, sharedOutput } from './vite.shared.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * content/wallpaper.js: the Supporter panel wallpapers (src/supporter/wallpaper/),
 * built on its own so it never counts against the Twitch content script's size
 * budget. The worker injects it into a Twitch tab with chrome.scripting only
 * when a Supporter's panel shows a wallpaper (src/background/injectChunk.ts).
 * Framework-free and self-contained: one IIFE, no shared chunks.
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
      input: resolve(root, 'src/content/wallpaper.ts'),
      output: {
        ...sharedOutput,
        entryFileNames: 'content/wallpaper.js',
        format: 'iife',
        inlineDynamicImports: true,
        name: 'StreamPulseWallpaper',
      },
    },
  },
})
