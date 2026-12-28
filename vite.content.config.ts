import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transform as transformCss } from 'lightningcss'
import { shadowStyles } from './src/ui/theme.ts'
import { overlayBaseStyles } from './src/ui/overlayStyles.ts'
import { hasTwitchFollows, resolveTwitchSignInStage } from './scripts/extension-target.mjs'
import { reactDomNoInnerHtml } from './scripts/lib/react-dom-inner-html.mjs'
import { extensionBuildId, extensionReleasePreview, extensionResolve, extensionTarget, isStoreBuild, sharedOutput } from './vite.shared.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

/** Keep Shadow DOM source readable while shipping a compact CSS string. */
function minifyInlineCss(code: string, marker: string, resolvedCss?: string): string {
  const start = code.indexOf(marker)
  if (start < 0) return code
  const contentStart = start + marker.length
  const end = code.indexOf('`', contentStart)
  if (end < 0) return code

  const sourceCss = resolvedCss ?? code.slice(contentStart, end)
  if (sourceCss.includes('${')) throw new Error('Inline CSS must be resolved before minification')
  const css = transformCss({
    filename: 'pulse-shadow.css',
    code: Buffer.from(sourceCss),
    minify: true,
    targets: { chrome: 109 << 16, firefox: 115 << 16 },
  }).code.toString()
  return `${code.slice(0, contentStart - 1)}${JSON.stringify(css)}${code.slice(end + 1)}`
}

function minifyCss(code: string): string {
  return transformCss({
    filename: 'pulse-shadow.css',
    code: Buffer.from(code),
    minify: true,
    targets: { chrome: 109 << 16, firefox: 115 << 16 },
  }).code.toString()
}

// The panel stays dark on light Twitch too (L1, 1 Dec, as 0.2.7 did), so
// shadow.css has no light copy of the panel's rules; the Chat / Pulse tabs'
// light rules are in theme.ts.
const shadowStylesheet = minifyCss(shadowStyles)

export default defineConfig({
  root,
  plugins: [
    // content/twitch.js bundles its own React DOM (Firefox add-on lint).
    reactDomNoInnerHtml(),
    react(),
    {
      name: 'minify-extension-shadow-theme-css',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'content/shadow.css',
          source: shadowStylesheet,
        })
      },
      transform(code, id) {
        const path = id.replaceAll('\\', '/')
        if (path.endsWith('/src/ui/overlayStyles.ts')) {
          return { code: minifyInlineCss(code, 'export const overlayBaseStyles = `', overlayBaseStyles), map: null }
        }
        if (path.endsWith('/src/ui/theme.ts')) {
          return { code: minifyInlineCss(code, 'export const shadowStyles = `', shadowStyles), map: null }
        }
        return null
      },
    },
  ],
  resolve: extensionResolve(),
  define: {
    __EXTENSION_STORE_BUILD__: JSON.stringify(isStoreBuild),
    __EXTENSION_TARGET__: JSON.stringify(extensionTarget),
    // Crash reports read the target here too (diagnosticsOffered), and the
    // package check needs this bundle's marker to match the manifest.
    __EXTENSION_TARGET_MARKER__: JSON.stringify(
      `streampulse-extension-runtime-target:${extensionTarget}`,
    ),
    __EXTENSION_BUILD_ID__: JSON.stringify(extensionBuildId),
    __EXTENSION_RELEASE_PREVIEW__: JSON.stringify(extensionReleasePreview),
    // Panel copy (bookmarks) follows the build's sign-in stage, like the worker
    // and options do. Without it the content script always read 'off'.
    __TWITCH_SIGNIN_STAGE__: JSON.stringify(resolveTwitchSignInStage(extensionTarget)),
    __TWITCH_FOLLOWS_BUILD__: JSON.stringify(hasTwitchFollows()),
  },
  build: {
    minify: 'terser',
    // Hoist declarations for better gzip reuse in the single MV3 content IIFE.
    // The content entry is wrapped as a self-contained IIFE, so module-scope
    // names are not part of a public API and can be safely compressed/mangled.
    terserOptions: {
      // Vite turns on terser's Safari 10 workarounds by default; the extension
      // ships to Chromium and Firefox only, so they are dead weight here.
      safari10: false,
      compress: { passes: 3, hoist_funs: true, toplevel: true },
      mangle: { toplevel: true },
    },
    outDir: 'dist',
    emptyOutDir: false,
    rollupOptions: {
      input: resolve(root, 'src/content/entry.ts'),
      output: {
        ...sharedOutput,
        entryFileNames: 'content/twitch.js',
        format: 'iife',
        inlineDynamicImports: true,
        name: 'StreamclonePulseContent',
      },
    },
  },
})
