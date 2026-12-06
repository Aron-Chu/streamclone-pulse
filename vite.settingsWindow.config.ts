import { defineConfig, type Plugin } from 'vite'
import { SETTINGS_WINDOW_SHARED_MODULES, SETTINGS_WINDOW_SHARED_PACKAGES } from './src/shared/settingsWindowContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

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
  plugins: [currentReleaseOnly()],
}))
