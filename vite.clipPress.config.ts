import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extensionResolve, isStoreBuild, sharedOutput } from './vite.shared.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * content/clip-press.js presses the player control supplied by the live bar
 * or the replay handoff and centers a new editor. Keeping that logic here
 * lets the two paths use the same isolated presser. The worker injects it
 * into a Twitch tab with chrome.scripting when the
 * pointer or focus first reaches that button (src/background/injectChunk.ts).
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
      input: resolve(root, 'src/content/clipPress.ts'),
      output: {
        ...sharedOutput,
        entryFileNames: 'content/clip-press.js',
        format: 'iife',
        inlineDynamicImports: true,
        name: 'StreamPulseClipPress',
      },
    },
  },
})
