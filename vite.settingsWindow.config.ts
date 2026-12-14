import { defineConfig, type Plugin } from 'vite'
import { SETTINGS_WINDOW_SHARED_MODULES, SETTINGS_WINDOW_SHARED_PACKAGES } from './src/shared/settingsWindowContract.ts'
import { importFresh, replaceTemplate } from './vite.settingsCss.ts'
import { hostedChunkConfig } from './vite.shared.ts'

const UNUSED_SHADOW_STYLES = '__PULSE_SETTINGS_WINDOW_UNUSED_SHADOW_STYLES__'

/**
 * Drops comments and spare whitespace from a stylesheet, and nothing else:
 * every rule, value and declaration order stays as written, so the browser
 * parses the same rules. A full minifier is not used here because it rewrites
 * values (background: none becomes 0 0, light-dark() gets fallbacks), which
 * changes computed styles in the window.
 */
function squeezeCss(css: string): string {
  const noSpaceAfter = new Set(['{', '}', ';', '('])
  const noSpaceBefore = new Set(['{', '}', ';', ')'])
  let out = ''
  let space = false
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!
    if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      if (end < 0) throw new Error('unclosed comment in the Settings window stylesheet')
      i = end + 1
      space = true
      continue
    }
    if (/\s/.test(c)) {
      space = true
      continue
    }
    if (space && out && !noSpaceAfter.has(out[out.length - 1]!) && !noSpaceBefore.has(c)) out += ' '
    space = false
    if (c === '"' || c === "'") {
      let j = i + 1
      while (j < css.length && css[j] !== c) j += css[j] === '\\' ? 2 : 1
      out += css.slice(i, j + 1)
      i = j
      continue
    }
    out += c
  }
  return out
}

/**
 * Ships the window's stylesheet without its comments and indentation. The
 * source keeps its comments and layout, and every ${…} in it is a constant, so
 * the build runs the module and swaps the template for the squeezed string.
 *
 * The window reads `theme` from theme.ts but never its `shadowStyles` (the
 * panel gets those from content/shadow.css). Minifying drops that template
 * but keeps every ${theme.…} read inside it, so the build swaps it for a
 * stand-in string that goes whole (about 210 bytes gzip). If the window ever
 * reads shadowStyles, the build fails rather than ship the stand-in.
 */
function shippedCss(): Plugin {
  let root = process.cwd()
  return {
    name: 'pulse-settings-window:shipped-css',
    configResolved(config) {
      root = config.root
    },
    async transform(code, id) {
      const path = id.split('?')[0]!.replaceAll('\\', '/')
      if (path.endsWith('/src/ui/settingsWindow/settingsWindowCss.ts')) {
        const { SETTINGS_WINDOW_CSS } = await importFresh<{ SETTINGS_WINDOW_CSS: string }>(root, 'src/ui/settingsWindow/settingsWindowCss.ts')
        return { code: replaceTemplate(code, 'export const SETTINGS_WINDOW_CSS = `', JSON.stringify(squeezeCss(SETTINGS_WINDOW_CSS)), path), map: null }
      }
      if (path.endsWith('/src/ui/theme.ts')) {
        return { code: replaceTemplate(code, 'export const shadowStyles = `', JSON.stringify(UNUSED_SHADOW_STYLES), path), map: null }
      }
      return null
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk' && output.code.includes(UNUSED_SHADOW_STYLES)) {
          this.error('settings-window.js reads shadowStyles from theme.ts; ship the real stylesheet (vite.settingsWindow.config.ts)')
        }
      }
    },
  }
}

/**
 * The window's What's new shows only the current release, so this build reads
 * release-notes.json as that one entry instead of every release (about 4.6 KB
 * gzip it would carry for nothing). releaseManifest.ts works unchanged: its
 * CURRENT_RELEASE finds the same entry.
 */
function currentReleaseOnly(): Plugin {
  return {
    name: 'pulse-settings-window:current-release-only',
    enforce: 'pre',
    transform(code, id) {
      if (!id.split('?')[0]!.replaceAll('\\', '/').endsWith('/src/shared/release-notes.json')) return null
      const notes = JSON.parse(code) as { currentVersion: string; releases: Array<{ version: string }> }
      const current = notes.releases.find(release => release.version === notes.currentVersion) ?? notes.releases[0]
      return { code: JSON.stringify({ ...notes, releases: current ? [current] : [] }), map: null }
    },
  }
}

/**
 * content/settings-window.js: the panel's Settings window, built on its own so
 * it never counts against the Twitch content script's size budget. The worker
 * injects it into a Twitch tab with chrome.scripting when the pointer or focus
 * first reaches the bar's gear, or when settings are asked for
 * (src/background/injectChunk.ts). Unlike the other injected scripts it
 * renders in the overlay's React tree, so it takes React and the modules that
 * hold state from the content script (src/shared/settingsWindowContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/settingsWindow.ts',
  fileName: 'content/settings-window.js',
  name: 'StreamPulseSettingsWindow',
  contract: {
    host: '__pulseSettingsWindowHost',
    packages: SETTINGS_WINDOW_SHARED_PACKAGES,
    modules: SETTINGS_WINDOW_SHARED_MODULES,
  },
  plugins: [currentReleaseOnly(), shippedCss()],
}))
