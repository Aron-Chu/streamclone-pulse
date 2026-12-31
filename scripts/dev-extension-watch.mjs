#!/usr/bin/env node
/**
 * Watch-build extension shells and content IIFE in parallel.
 * Content-only edits must rebuild via vite.content.config.ts — not only closeBundle.
 */
import { spawn } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const viteBin = resolve(root, 'node_modules/vite/bin/vite.js')
const node = process.execPath

function spawnWatch(args, label) {
  const child = spawn(node, [viteBin, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  })
  child.on('exit', code => {
    if (code && code !== 0) {
      console.error(`[dev-extension-watch] ${label} exited with code ${code}`)
      shutdown(code)
    }
  })
  return child
}

const children = [
  spawnWatch(['build', '--watch'], 'main'),
  spawnWatch(['build', '--watch', '--config', 'vite.content.config.ts'], 'content'),
  spawnWatch(['build', '--watch', '--config', 'vite.afterglow.config.ts'], 'afterglow'),
  spawnWatch(['build', '--watch', '--config', 'vite.wallpaper.config.ts'], 'wallpaper'),
  spawnWatch(['build', '--watch', '--config', 'vite.wallpaperCity.config.ts'], 'wallpaper-city'),
  spawnWatch(['build', '--watch', '--config', 'vite.wallpaperScenes.config.ts'], 'wallpaper-scenes'),
  spawnWatch(['build', '--watch', '--config', 'vite.chatFrames.config.ts'], 'chat-frames'),
  spawnWatch(['build', '--watch', '--config', 'vite.chatEffects.config.ts'], 'chat-effects'),
  spawnWatch(['build', '--watch', '--config', 'vite.momentFrames.config.ts'], 'moment-frames'),
  spawnWatch(['build', '--watch', '--config', 'vite.catchMeUp.config.ts'], 'catch-me-up'),
  spawnWatch(['build', '--watch', '--config', 'vite.settingsWindow.config.ts'], 'settings-window'),
  spawnWatch(['build', '--watch', '--config', 'vite.recap.config.ts'], 'recap'),
  spawnWatch(['build', '--watch', '--config', 'vite.recapBest.config.ts'], 'recap-best'),
  spawnWatch(['build', '--watch', '--config', 'vite.panelArrange.config.ts'], 'panel-arrange'),
  spawnWatch(['build', '--watch', '--config', 'vite.topSlot.config.ts'], 'top-slot'),
  spawnWatch(['build', '--watch', '--config', 'vite.myMoments.config.ts'], 'my-moments'),
  spawnWatch(['build', '--watch', '--config', 'vite.islands.config.ts'], 'islands'),
  spawnWatch(['build', '--watch', '--config', 'vite.streamers.config.ts'], 'streamers'),
  spawnWatch(['build', '--watch', '--config', 'vite.topMore.config.ts'], 'top-more'),
  spawnWatch(['build', '--watch', '--config', 'vite.clipPress.config.ts'], 'clip-press'),
  spawnWatch(['build', '--watch', '--config', 'vite.awayCard.config.ts'], 'away-card'),
  spawnWatch(['build', '--watch', '--config', 'vite.oneLine.config.ts'], 'one-line'),
  spawnWatch(['build', '--watch', '--config', 'vite.chatPage.config.ts'], 'chat-page'),
  spawnWatch(['build', '--watch', '--config', 'vite.glass.config.ts'], 'glass'),
  spawnWatch(['build', '--watch', '--config', 'vite.liveCards.config.ts'], 'live-cards'),
  spawnWatch(['build', '--watch', '--config', 'vite.theatreChat.config.ts'], 'theatre-chat'),
  spawnWatch(['build', '--watch', '--config', 'vite.motion.config.ts'], 'motion'),
]

function shutdown(code = 0) {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM')
  }
  process.exit(code)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
