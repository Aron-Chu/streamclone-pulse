import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extensionResolve, isStoreBuild, sharedOutput } from './vite.shared.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * content/glass.js: the panel's look (src/shared/panelLook.ts),
 * built on its own so it never counts against the Twitch content script's size
 * budget. The worker injects it into a Twitch tab with chrome.scripting only
 * once the panel is on the page (src/background/injectChunk.ts).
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
      input: resolve(root, 'src/content/glass.ts'),
      output: {
        ...sharedOutput,
        entryFileNames: 'content/glass.js',
        format: 'iife',
        inlineDynamicImports: true,
        name: 'StreamPulseGlass',
      },
    },
  },
})
