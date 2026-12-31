import { build as viteBuild, defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { loadManifestForTarget, manifestForTwitchSignInStage, resolveSupporterBackendOrigin, resolveTwitchSignInStage } from './scripts/extension-target.mjs'
import { resolveChatBadgeDevKeys } from './scripts/chat-badge-keys.mjs'
import { reactDomNoInnerHtml } from './scripts/lib/react-dom-inner-html.mjs'
import { extensionBuildId, extensionReleasePreview, extensionResolve, extensionTarget, isStoreBuild, sharedOutput } from './vite.shared.ts'
import { settingsPageCss } from './vite.settingsCss.ts'

const root = __dirname
const supporterBackendOrigin = resolveSupporterBackendOrigin(extensionTarget)
// Same stage in every bundle (vite.content.config.ts too); the content script
// reads it only to pick its copy and carries no sign-in code.
const twitchSignInStage = resolveTwitchSignInStage(extensionTarget)
// Account card download and delete: off unless the build asks for it (src/shared/accountSelfService.ts).
const accountSelfService = process.env.PULSE_EXTENSION_ACCOUNT_SELF_SERVICE === 'on'
// Supporter early access (src/shared/supporterEarlyAccess.ts): opt-in for development only. Store builds always require membership.
const supporterEarlyAccess = !isStoreBuild && process.env.PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS === 'on'
// Your Twitch follows (board widget-ideas ★T1): this build's own Twitch app, from the environment
// only. Empty by default, and then the build offers no Connect; no client ID is ever checked in.
const twitchFollowsClientId = (process.env.PULSE_TWITCH_FOLLOWS_CLIENT_ID ?? '').trim()

function copyToDist(rootDir: string, relativePath: string): void {
  const src = resolve(rootDir, relativePath)
  const dest = resolve(rootDir, 'dist', relativePath)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(src, dest)
}

function chromeExtensionPlugin() {
  return {
    name: 'streamclone-pulse-extension',
    async closeBundle() {
      // One-shot builds: content IIFE via dedicated config (dev watch uses the same file).
      await viteBuild({ configFile: resolve(__dirname, 'vite.content.config.ts') })
      // The Afterglow header look and the Moment Card drawer, injected on demand; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.afterglow.config.ts') })
      // A Supporter's panel wallpaper, injected when the panel shows one; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.wallpaper.config.ts') })
      // Emote City's drawing, asked for by the wallpaper engine the first time it draws Emote City; part of neither twitch.js nor wallpaper.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.wallpaperCity.config.ts') })
      // The six redrawn wallpapers, asked for the same way the first time it draws one of them.
      await viteBuild({ configFile: resolve(__dirname, 'vite.wallpaperScenes.config.ts') })
      // Isolated from the main Twitch bundle; the worker registers it only
      // when a trusted list has entries to show.
      await viteBuild({ configFile: resolve(__dirname, 'vite.chatBadges.config.ts') })
      // Chat effects (`gold:wave: hi`), registered while the viewer has them on, with the frames' stylesheet in its own file; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.chatFrames.config.ts') })
      await viteBuild({ configFile: resolve(__dirname, 'vite.chatEffects.config.ts') })
      // Moment pictures, injected while Pulse shows; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.momentFrames.config.ts') })
      // A stream recap's Catch me up block, injected with the recap; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.catchMeUp.config.ts') })
      // The panel's Settings window, injected when the gear is first reached; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.settingsWindow.config.ts') })
      // The panel's Stream recap and Past streams, injected when the panel first shows either; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.recap.config.ts') })
      // The recap's cover, Watch the best 5, watched card and story, injected with the recap; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.recapBest.config.ts') })
      // The panel's edit mode (hold to move), injected on the first hold or Arrange press; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.panelArrange.config.ts') })
      // The top of the live panel (the emote tube and its widgets), injected when the panel first shows it; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.topSlot.config.ts') })
      // My Moments in the panel (this channel's saves), injected the first time its bookmark is used; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.myMoments.config.ts') })
      await viteBuild({ configFile: resolve(__dirname, 'vite.islands.config.ts') })
      // Your streamers (a widget for the top), injected the first time it is on top; part of neither twitch.js nor top-slot.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.streamers.config.ts') })
      // The top's smaller widgets (Also in this game, Chant now, While you were away, Next moment), injected the first time one shows.
      await viteBuild({ configFile: resolve(__dirname, 'vite.topMore.config.ts') })
      // The selected replay handoff is injected only into the new, validated Twitch tab.
      await viteBuild({ configFile: resolve(__dirname, 'vite.clipPress.config.ts') })
      // The Chat tab's While you were away card, injected the first time it shows.
      await viteBuild({ configFile: resolve(__dirname, 'vite.awayCard.config.ts') })
      await viteBuild({ configFile: resolve(__dirname, 'vite.oneLine.config.ts') })
      // The panel's look: its glass bar and Stream light, injected once the panel is on the page; never part of content/twitch.js.
      await viteBuild({ configFile: resolve(__dirname, 'vite.glass.config.ts') })
      // Catch up, the card that reacts to a spike and the Mini dock; then see-through chat in theatre mode, for the people who turn it on.
      await viteBuild({ configFile: resolve(__dirname, 'vite.liveCards.config.ts') })
      await viteBuild({ configFile: resolve(__dirname, 'vite.theatreChat.config.ts') })
      // How the panel moves.
      await viteBuild({ configFile: resolve(__dirname, 'vite.motion.config.ts') })
      // Settings > Chat (every chat effect, drawn), injected when the Settings window opens.
      await viteBuild({ configFile: resolve(__dirname, 'vite.chatPage.config.ts') })

      const dist = resolve(__dirname, 'dist')
      mkdirSync(dist, { recursive: true })
      const manifest = manifestForTwitchSignInStage(loadManifestForTarget(extensionTarget), extensionTarget, twitchSignInStage)
      writeFileSync(resolve(dist, 'manifest.json'), JSON.stringify(manifest, null, 2))
      writeFileSync(
        resolve(dist, 'extension-target.json'),
        JSON.stringify({ buildId: extensionBuildId, target: extensionTarget, version: manifest.version, supporterBackendOrigin, twitchSignInStage }, null, 2),
      )
      // window-frame: My Moments framed in the panel's Settings window (src/windowFrame/).
      // window-frame/supporter: Supporter framed in the same window (board supporter-door ★2A).
      const pages = ['popup/index.html', 'options/index.html', 'window-frame/index.html', 'window-frame/supporter.html'] as const
      for (const page of pages) {
        copyToDist(__dirname, page)
      }
      mkdirSync(resolve(dist, 'icons'), { recursive: true })
      for (const size of [16, 48, 128]) {
        copyFileSync(resolve(__dirname, `public/icons/icon${size}.png`), resolve(dist, `icons/icon${size}.png`))
      }
      // Twitch brings Inter for the panel; our own pages (popup, options, window-frame) load this copy, or they fall back to the system font.
      const inter = resolve(__dirname, 'node_modules/@fontsource-variable/inter')
      mkdirSync(resolve(dist, 'fonts'), { recursive: true })
      copyFileSync(resolve(inter, 'files/inter-latin-wght-normal.woff2'), resolve(dist, 'fonts/inter.woff2'))
      copyFileSync(resolve(inter, 'LICENSE'), resolve(dist, 'fonts/Inter-LICENSE.txt'))
      writeFileSync(resolve(dist, 'fonts/inter.css'), "@font-face{font-family:Inter;font-weight:100 900;font-display:swap;src:url(inter.woff2) format('woff2')}\n")
    },
  }
}

export default defineConfig({
  // reactDomNoInnerHtml: popup/options share React DOM through a shared chunk (Firefox add-on lint).
  // settingsPageCss: the settings page's injected stylesheets ship minified, without rules nothing here can match (vite.settingsCss.ts).
  plugins: [reactDomNoInnerHtml(), react(), settingsPageCss(), chromeExtensionPlugin()],
  resolve: extensionResolve(),
  define: {
    __EXTENSION_STORE_BUILD__: JSON.stringify(isStoreBuild),
    __SUPPORTER_BACKEND_ORIGIN__: JSON.stringify(supporterBackendOrigin),
    __EXTENSION_TARGET__: JSON.stringify(extensionTarget),
    __EXTENSION_TARGET_MARKER__: JSON.stringify(
      `streampulse-extension-runtime-target:${extensionTarget}`,
    ),
    __EXTENSION_BUILD_ID__: JSON.stringify(extensionBuildId),
    __EXTENSION_RELEASE_PREVIEW__: JSON.stringify(extensionReleasePreview),
    __TWITCH_SIGNIN_STAGE__: JSON.stringify(twitchSignInStage),
    __ACCOUNT_SELF_SERVICE__: JSON.stringify(accountSelfService),
    __SUPPORTER_EARLY_ACCESS__: JSON.stringify(supporterEarlyAccess),
    __TWITCH_FOLLOWS_CLIENT_ID__: JSON.stringify(twitchFollowsClientId),
    __CHAT_BADGE_DEV_KEYS__: JSON.stringify(resolveChatBadgeDevKeys(extensionTarget)),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        'background/service-worker': resolve(__dirname, 'src/background/service-worker.ts'),
        'popup/popup': resolve(__dirname, 'src/popup/popup.tsx'),
        'options/options': resolve(
          __dirname,
          isStoreBuild ? 'src/options/storeOptions.tsx' : 'src/options/options.tsx',
        ),
        'window-frame/window-frame': resolve(__dirname, 'src/windowFrame/windowFrame.tsx'),
        'window-frame/supporter': resolve(__dirname, 'src/windowFrame/supporterFrame.tsx'),
      },
      output: sharedOutput,
    },
  },
})
