import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extensionResolve, isStoreBuild, sharedOutput } from './vite.shared.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * content/chat-effects.js: chat effects (`gold:wave: hi`), built on its own so
 * it never counts against the Twitch content script's size budget. The worker
 * registers it for Twitch pages with chrome.scripting while the viewer has
 * "Show chat effects" on (src/background/chatEffectsRuntime.ts).
 * Framework-free and self-contained: one IIFE, no shared chunks. Its own gzip
 * cap lives in scripts/check-extension-bundle-budget.mjs.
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
      input: resolve(root, 'src/content/chatEffects.ts'),
      output: {
        ...sharedOutput,
        entryFileNames: 'content/chat-effects.js',
        format: 'iife',
        inlineDynamicImports: true,
        name: 'StreamPulseChatEffects',
      },
    },
  },
})
