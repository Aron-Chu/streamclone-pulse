import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extensionResolve, isStoreBuild, sharedOutput } from './vite.shared.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * content/afterglow.js: the Afterglow header look (src/supporter/afterglow.ts),
 * built on its own so it never counts against the Twitch content script's size
 * budget. The worker injects it into a Twitch tab with chrome.scripting only
 * when a header shows Afterglow (src/background/injectChunk.ts).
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
      input: resolve(root, 'src/content/afterglow.ts'),
      output: {
        ...sharedOutput,
        entryFileNames: 'content/afterglow.js',
        format: 'iife',
        inlineDynamicImports: true,
        name: 'StreamPulseAfterglow',
      },
    },
  },
})
