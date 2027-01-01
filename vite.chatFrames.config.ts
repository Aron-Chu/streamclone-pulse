import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extensionResolve, isStoreBuild, sharedOutput } from './vite.shared.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * content/chat-frames.js: the chat effects' larger stylesheet (frames, Chants,
 * the preview and the FX picker), built on its own so content/chat-effects.js
 * stays within its cap. The worker registers both together
 * (src/background/chatEffectsRuntime.ts). Framework-free and self-contained:
 * one IIFE, no shared chunks. Its own gzip cap lives in
 * scripts/check-extension-bundle-budget.mjs.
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
      input: resolve(root, 'src/content/chatFrames.ts'),
      output: {
        ...sharedOutput,
        entryFileNames: 'content/chat-frames.js',
        format: 'iife',
        inlineDynamicImports: true,
        name: 'StreamPulseChatFrames',
      },
    },
  },
})
