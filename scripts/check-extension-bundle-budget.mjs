#!/usr/bin/env node
/**
 * Enforce content-bundle size budget (raw + gzip).
 * Baseline recorded from the clean parent build immediately before the chart
 * interaction stabilization commit. Keep the 10% headroom gate intact.
 *
 * The gate measures the STORE build (EXTENSION_TARGET=cws|edge|firefox), which
 * is what users get: it drops local-stack and test-only code (about 4,500 bytes
 * gzip of twitch.js). It refuses a development dist, so a pass can never come
 * from the larger dev build. `--build-store` builds the cws dist first
 * (and leaves dist/ as that store build; run `npm run build` to restore dev).
 */
import { readFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { gzipSync } from 'node:zlib'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const contentBundle = resolve(root, 'dist/content/twitch.js')
const chatBadgesChunk = resolve(root, 'dist/content/chat-badges.js')
const settingsWindowChunk = resolve(root, 'dist/content/settings-window.js')
const recapChunk = resolve(root, 'dist/content/recap.js')
const wallpaperChunk = resolve(root, 'dist/content/wallpaper.js')
const chatEffectsChunk = resolve(root, 'dist/content/chat-effects.js')
const panelArrangeChunk = resolve(root, 'dist/content/panel-arrange.js')
const topSlotChunk = resolve(root, 'dist/content/top-slot.js')
const targetFile = resolve(root, 'dist/extension-target.json')
const STORE_TARGETS = ['cws', 'edge', 'firefox']

/** Ok only when dist/ was built for a store target (what users get), never a development build. */
export function checkStoreBuild(path = targetFile) {
  if (!existsSync(path)) return { ok: false, errors: [`missing ${path} — run npm run check:bundle-budget:build`] }
  let target
  try { target = JSON.parse(readFileSync(path, 'utf8')).target } catch { /* reported below */ }
  if (!STORE_TARGETS.includes(target)) {
    return { ok: false, target, errors: [`dist/ is a ${target ?? 'unreadable'} build; the budget measures the store build (EXTENSION_TARGET=cws) — run npm run check:bundle-budget:build`] }
  }
  // Watch builds can leave files behind when an entry point is retired.
  if (existsSync(resolve(dirname(path), 'content/clip-pal.js'))) {
    return { ok: false, target, errors: ['obsolete content/clip-pal.js remains in the build'] }
  }
  return { ok: true, target, errors: [] }
}

/** Keep the opt-in chat decorator separate from the existing Twitch bundle. */
// 8,444 on 11 Dec with Neon trail all the way round its line (neon board N3); the board named the raise and Aron said to build it, from 8,000.
export const CHAT_BADGES_CHUNK_MAX_GZIP = 8_444

export function checkChatBadgesChunk(chunkPath = chatBadgesChunk, contentPath = contentBundle) {
  if (!existsSync(chunkPath)) return { ok: false, errors: [`missing ${chunkPath} — run npm run build first`] }
  const raw = readFileSync(chunkPath)
  const gzip = gzipSync(raw, { level: 9 }).length
  const errors = []
  if (gzip > CHAT_BADGES_CHUNK_MAX_GZIP) errors.push(`chat-badges.js gzip ${gzip} > cap ${CHAT_BADGES_CHUNK_MAX_GZIP}`)
  if (existsSync(contentPath) && readFileSync(contentPath, 'utf8').includes('sp-cb-')) errors.push('twitch.js contains the chat badge decorator')
  return { ok: errors.length === 0, errors, raw: raw.length, gzip, maxGzip: CHAT_BADGES_CHUNK_MAX_GZIP }
}

/**
 * The Settings window ships in its own injected script and renders with the
 * content script's React (src/shared/settingsWindowContract.ts). It must stay
 * out of twitch.js and must never bundle a second React.
 */
// 22,730 gzip + 10%, rounded up to the next 100: the Settings window (board settings-window ★B), 5 Dec, which
// replaced Quick settings (cap 9,600). It loads only when the pointer or focus first reaches the gear, or a panel Settings button is pressed.
// 26,211 gzip + 10%, rounded up to the next 100: the roomy window beside the panel with the panel lit (board settings-roomy ★1B ★2A), 5 Dec.
// Raised on 15 Dec 2026 by the owner ("Raise to 29,000") from 28,900 for the 0.3.1 release-notes line about the
// opt-in usage counts and crash reports; the window carries the full release notes (store build 28,931).
export const SETTINGS_WINDOW_CHUNK_MAX_GZIP = 29_000
const SETTINGS_WINDOW_MARKER = 'No setting matches.'
const REACT_COPY_MARKERS = ['react.transitional.element', '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE']

export function checkSettingsWindowChunk(chunkPath = settingsWindowChunk, contentPath = contentBundle) {
  if (!existsSync(chunkPath)) return { ok: false, errors: [`missing ${chunkPath} — run npm run build first`] }
  const raw = readFileSync(chunkPath)
  const gzip = gzipSync(raw, { level: 9 }).length
  const source = raw.toString('utf8')
  const errors = []
  if (gzip > SETTINGS_WINDOW_CHUNK_MAX_GZIP) errors.push(`settings-window.js gzip ${gzip} > cap ${SETTINGS_WINDOW_CHUNK_MAX_GZIP}`)
  if (!source.includes(SETTINGS_WINDOW_MARKER)) errors.push('settings-window.js does not carry the Settings window')
  if (REACT_COPY_MARKERS.some(marker => source.includes(marker))) errors.push('settings-window.js bundles its own React')
  if (existsSync(contentPath) && readFileSync(contentPath, 'utf8').includes(SETTINGS_WINDOW_MARKER)) errors.push('twitch.js contains the Settings window')
  return { ok: errors.length === 0, errors, raw: raw.length, gzip, maxGzip: SETTINGS_WINDOW_CHUNK_MAX_GZIP }
}

/**
 * The Stream recap and Past streams ship in their own injected script and
 * render with the content script's React (src/shared/recapContract.ts). They
 * must stay out of twitch.js and must never bundle a second React.
 *
 * 21,000 (was 18,700): the Games played cards (GamesPlayedStrip) and the
 * chart header (StreamActivityChartHeader) moved here off the every-tab
 * twitch.js path, since only the recap draws them. The store build's recap.js
 * was 19,020 bytes gzip after the move; the cap is that plus 10%, rounded up
 * to the next 100.
 */
export const RECAP_CHUNK_MAX_GZIP = 21_000
const RECAP_MARKERS = ['Peak viewers', 'Open all stream history']

export function checkRecapChunk(chunkPath = recapChunk, contentPath = contentBundle) {
  if (!existsSync(chunkPath)) return { ok: false, errors: [`missing ${chunkPath} — run npm run build first`] }
  const raw = readFileSync(chunkPath)
  const gzip = gzipSync(raw, { level: 9 }).length
  const source = raw.toString('utf8')
  const errors = []
  if (gzip > RECAP_CHUNK_MAX_GZIP) errors.push(`recap.js gzip ${gzip} > cap ${RECAP_CHUNK_MAX_GZIP}`)
  if (!RECAP_MARKERS.every(marker => source.includes(marker))) errors.push('recap.js does not carry the Stream recap and Past streams')
  if (REACT_COPY_MARKERS.some(marker => source.includes(marker))) errors.push('recap.js bundles its own React')
  if (existsSync(contentPath)) {
    const content = readFileSync(contentPath, 'utf8')
    if (RECAP_MARKERS.some(marker => content.includes(marker))) errors.push('twitch.js contains the Stream recap or Past streams')
  }
  return { ok: errors.length === 0, errors, raw: raw.length, gzip, maxGzip: RECAP_CHUNK_MAX_GZIP }
}

/**
 * The Supporter panel wallpapers ship in their own injected script
 * (src/background/injectChunk.ts), loaded only when a Supporter's panel
 * shows one. They must stay out of twitch.js.
 */
export const WALLPAPER_CHUNK_MAX_GZIP = 26_000
const WALLPAPER_MARKER = 'Meteor shower'

export function checkWallpaperChunk(chunkPath = wallpaperChunk, contentPath = contentBundle) {
  if (!existsSync(chunkPath)) return { ok: false, errors: [`missing ${chunkPath} — run npm run build first`] }
  const raw = readFileSync(chunkPath)
  const gzip = gzipSync(raw, { level: 9 }).length
  const errors = []
  if (gzip > WALLPAPER_CHUNK_MAX_GZIP) errors.push(`wallpaper.js gzip ${gzip} > cap ${WALLPAPER_CHUNK_MAX_GZIP}`)
  if (!raw.toString('utf8').includes(WALLPAPER_MARKER)) errors.push('wallpaper.js does not carry the wallpapers')
  if (existsSync(contentPath) && readFileSync(contentPath, 'utf8').includes(WALLPAPER_MARKER)) errors.push('twitch.js contains the wallpapers')
  return { ok: errors.length === 0, errors, raw: raw.length, gzip, maxGzip: WALLPAPER_CHUNK_MAX_GZIP }
}

/**
 * Chat effects (`gold:wave: hi`) ship in their own injected script
 * (src/background/chatEffectsRuntime.ts), registered while the viewer has them
 * on. They must stay out of twitch.js.
 */
// 6,172 on 6 Dec with decode:, whisper:, pulse:, chants and the preview while you type; Aron raised the cap from 4,000.
// 9,054 on 9 Dec with the FX button (chat page board D); Aron raised the cap from 6,700.
// 9,109 on 9 Dec with the chant counter fixes (invisible repeat characters, fast bursts); Aron OK'd a small raise from 9,100.
// 9,222 on 10 Dec with the FX picker preview that plays while the picker is open (chat mode board); Aron raised the cap by 22 B from 9,200.
// 9,626 on 11 Dec with the FX picker's Preview first layout (FX picker board ★B: dots, moving motion tiles); Aron raised the cap from 9,222.
// 10,173 on 11 Dec with neon: (a tube round the message) and a shine after each motion (neon board ★N2, ★A3); the board named the raise and Aron said to build it, from 9,626.
export const CHAT_EFFECTS_CHUNK_MAX_GZIP = 10_173
const CHAT_EFFECTS_MARKER = 'sp-fx-'

export function checkChatEffectsChunk(chunkPath = chatEffectsChunk, contentPath = contentBundle) {
  if (!existsSync(chunkPath)) return { ok: false, errors: [`missing ${chunkPath} — run npm run build first`] }
  const raw = readFileSync(chunkPath)
  const gzip = gzipSync(raw, { level: 9 }).length
  const errors = []
  if (gzip > CHAT_EFFECTS_CHUNK_MAX_GZIP) errors.push(`chat-effects.js gzip ${gzip} > cap ${CHAT_EFFECTS_CHUNK_MAX_GZIP}`)
  if (!raw.toString('utf8').includes(CHAT_EFFECTS_MARKER)) errors.push('chat-effects.js does not carry the chat effects')
  if (existsSync(contentPath) && readFileSync(contentPath, 'utf8').includes(CHAT_EFFECTS_MARKER)) errors.push('twitch.js contains the chat effects')
  return { ok: errors.length === 0, errors, raw: raw.length, gzip, maxGzip: CHAT_EFFECTS_CHUNK_MAX_GZIP }
}

/**
 * The live panel's edit mode (hold to move) ships in its own injected script
 * and renders with the content script's React (src/shared/panelArrangeContract.ts).
 * It must stay out of twitch.js and must never bundle a second React.
 */
export const PANEL_ARRANGE_CHUNK_MAX_GZIP = 8_000
const PANEL_ARRANGE_MARKER = 'Drag to move. Done when finished.'

export function checkPanelArrangeChunk(chunkPath = panelArrangeChunk, contentPath = contentBundle) {
  if (!existsSync(chunkPath)) return { ok: false, errors: [`missing ${chunkPath} — run npm run build first`] }
  const raw = readFileSync(chunkPath)
  const gzip = gzipSync(raw, { level: 9 }).length
  const source = raw.toString('utf8')
  const errors = []
  if (gzip > PANEL_ARRANGE_CHUNK_MAX_GZIP) errors.push(`panel-arrange.js gzip ${gzip} > cap ${PANEL_ARRANGE_CHUNK_MAX_GZIP}`)
  if (!source.includes(PANEL_ARRANGE_MARKER)) errors.push('panel-arrange.js does not carry the edit mode')
  if (REACT_COPY_MARKERS.some(marker => source.includes(marker))) errors.push('panel-arrange.js bundles its own React')
  if (existsSync(contentPath) && readFileSync(contentPath, 'utf8').includes(PANEL_ARRANGE_MARKER)) errors.push('twitch.js contains the edit mode')
  return { ok: errors.length === 0, errors, raw: raw.length, gzip, maxGzip: PANEL_ARRANGE_CHUNK_MAX_GZIP }
}

/**
 * The top of the live panel (the emote tube and its widgets) ships in its own
 * injected script and renders with the content script's React
 * (src/shared/topSlotContract.ts). It must stay out of twitch.js and must never
 * bundle a second React.
 */
// 11,473 on 2 Dec with Your streamers' spot (★S2 with ★L1); its face and card are content/streamers.js.
// 11,516 on 6 Dec with the chat effects picker, which waits for the stored choice; Aron raised the cap to 11,600.
export const TOP_SLOT_CHUNK_MAX_GZIP = 11_600
// The gallery's Wide hint: no other script writes it (its group was "Widgets for the top" until ★1B named it Top strip).
const TOP_SLOT_MARKER = 'Takes the whole top'

export function checkTopSlotChunk(chunkPath = topSlotChunk, contentPath = contentBundle) {
  if (!existsSync(chunkPath)) return { ok: false, errors: [`missing ${chunkPath} — run npm run build first`] }
  const raw = readFileSync(chunkPath)
  const gzip = gzipSync(raw, { level: 9 }).length
  const source = raw.toString('utf8')
  const errors = []
  if (gzip > TOP_SLOT_CHUNK_MAX_GZIP) errors.push(`top-slot.js gzip ${gzip} > cap ${TOP_SLOT_CHUNK_MAX_GZIP}`)
  if (!source.includes(TOP_SLOT_MARKER)) errors.push('top-slot.js does not carry the top of the panel')
  if (REACT_COPY_MARKERS.some(marker => source.includes(marker))) errors.push('top-slot.js bundles its own React')
  if (existsSync(contentPath) && readFileSync(contentPath, 'utf8').includes(TOP_SLOT_MARKER)) errors.push('twitch.js contains the top of the panel')
  return { ok: errors.length === 0, errors, raw: raw.length, gzip, maxGzip: TOP_SLOT_CHUNK_MAX_GZIP }
}

/**
 * Lazily injected chunks and the panel stylesheet. Each cap is the store
 * build's gzip size plus 10%, rounded up to the next 100 (30 Nov 2026 sizes in
 * the comments); shadow.css is a flat owner cap.
 */
export const LAZY_FILE_CAPS = {
  'shadow.css': 30_000, // 28,426 gzip; the panel's styles, loaded on every Twitch page
  'moment-frames.js': 7_700, // 6,954
  'afterglow.js': 3_500, // 3,161
  'catch-me-up.js': 2_100, // 1,875
  'my-moments.js': 8_100, // 7,940; the panel's My Moments view: ★ N1's Saved strip and History list, chat lines, games, ··· menus, 2 Dec, and ★E's kept frames, 4 Dec (was 4,600 for ★ P2)
  'streamers.js': 5_000, // 4,475 in store build 4f64b36d; Your streamers on the top (★S2 with ★L1): its face and card, 2 Dec, and Twitch follows, 7 Dec (passover-calls ★B1, 9 Dec; was 2,600)
  'top-more.js': 4_300, // 3,948; the top's smaller widgets (widget-ideas ★N1-N4): Also in this game, Chant now, While you were away, Next moment, 7 Dec
  'islands.js': 11_800, // 10,718; the Add sheet's extras (★I2-I6): Versus usual, Chat range, Will it last?, Rising emotes, Stream calendar, 8 Dec, and Following above the chart, 24 Dec (was 8,400)
  'wallpaper-city.js': 5_400, // 4,878; Emote City's drawing, moved out of wallpaper.js, asked for the first time a panel draws Emote City, 10 Dec
  'wallpaper-scenes.js': 8_300, // The six redrawn wallpapers, asked for the first time a panel draws one of them, 30 Dec: 7,520
  'clip-press.js': 820, // Selected replay only. The worker owns the target and handoff.
  'away-card.js': 3_000, // 2,650 (dev build); the Chat tab's While you were away card, opening into its moments (away card board ★E1, 11 Dec)
  'one-line.js': 6_600, // 5,994 (store build); the panel's single graph with its three tabs (Aron's pick, 24 Dec)
  'chat-frames.js': 14_200, // 12,819 (store build); the 20 chat frames, Chants, and the FX picker with its sample line, registered with chat-effects.js, 26 Dec
  'chat-page.js': 21_500, // 19,530 (store build); Settings > Chat with every effect's styles, asked for when the Settings window opens, 26 Dec
  'glass.js': 2_700, // 2,390 store gzip; the bar's glass edge and Stream light's colours, 29 Dec
  'live-cards.js': 16_500, // Catch up, the card that reacts to chat and the Mini dock: 14,954 in the store build
  'motion.js': 4_600, // How the panel moves: 4,146
  'theatre-chat.js': 2_000, // See-through chat in theatre mode, fetched only when picked: 1,785
  'recap-best.js': 15_300, // 13,863 store gzip; the recap's big picture and tiles, Watch the best 5 with its bar on the player, You missed, and the stream's story, 30 Dec
}

export function checkCappedFile(name, cap, dir = resolve(root, 'dist/content')) {
  const path = resolve(dir, name)
  if (!existsSync(path)) return { ok: false, errors: [`missing ${path} — run npm run build first`], maxGzip: cap }
  const raw = readFileSync(path)
  const gzip = gzipSync(raw, { level: 9 }).length
  const errors = gzip > cap ? [`${name} gzip ${gzip} > cap ${cap}`] : []
  return { ok: errors.length === 0, errors, raw: raw.length, gzip, maxGzip: cap }
}

/** Accepted parent baseline (bytes) from clean `npm run build` — headroom ≤10%. */
export const CONTENT_BUNDLE_BASELINE = {
  // Accommodates Quick settings panel, appearance preview, theme/density controls, and chart readout band.
  // Raised on 27 Nov 2026 by the owner from 535,000 / 153,000 (caps 588,500 / 168,300).
  // Gzip raised on 8 Dec 2026 by the owner ("Raise to 176,600") from 160,000 (cap 176,000) for
  // the Panel simplified picks (board :16449): cap 176,600.
  // Gzip raised on 10 Dec 2026 by the owner ("Raise the cap") from 160,545 (cap 176,600) for the
  // error states and Warming work on top of the Clip button (store twitch.js 177,223): cap 177,300.
  // Gzip raised on 15 Dec 2026 by the owner ("Raise the cap") from 161,181 (cap 177,300) for the
  // opt-in crash reports in 0.3.1 (store twitch.js 177,914): cap 178,000.
  raw: 560_000,
  gzip: 161_818,
}

const HEADROOM = 1.1

export function measureContentBundle(path = contentBundle) {
  if (!existsSync(path)) {
    throw new Error(`missing content bundle at ${path} — run npm run build first`)
  }
  const rawBuf = readFileSync(path)
  const gzipBuf = gzipSync(rawBuf, { level: 9 })
  return { raw: rawBuf.length, gzip: gzipBuf.length }
}

export function assertWithinBudget(sizes, baseline = CONTENT_BUNDLE_BASELINE, headroom = HEADROOM) {
  const maxRaw = Math.ceil(baseline.raw * headroom)
  const maxGzip = Math.ceil(baseline.gzip * headroom)
  const errors = []
  if (sizes.raw > maxRaw) errors.push(`raw ${sizes.raw} > budget ${maxRaw}`)
  if (sizes.gzip > maxGzip) errors.push(`gzip ${sizes.gzip} > budget ${maxGzip}`)
  return { ok: errors.length === 0, errors, maxRaw, maxGzip }
}

function main() {
  if (process.argv.includes('--build-store')) {
    const built = spawnSync('npx', ['vite', 'build'], { cwd: root, stdio: 'inherit', shell: true, env: { ...process.env, EXTENSION_TARGET: 'cws' } })
    if (built.status !== 0) process.exit(built.status ?? 1)
  }
  const store = checkStoreBuild()
  if (!store.ok) {
    console.error(`bundle-budget: ${store.errors[0]}`)
    process.exit(1)
  }
  const sizes = measureContentBundle()
  const result = assertWithinBudget(sizes)
  console.log(
    JSON.stringify(
      {
        path: 'dist/content/twitch.js',
        raw: sizes.raw,
        gzip: sizes.gzip,
        baseline: CONTENT_BUNDLE_BASELINE,
        maxRaw: result.maxRaw,
        maxGzip: result.maxGzip,
        ok: result.ok,
      },
      null,
      2,
    ),
  )
  const chat = checkChatBadgesChunk()
  console.log(JSON.stringify({ path: 'dist/content/chat-badges.js', raw: chat.raw, gzip: chat.gzip, maxGzip: chat.maxGzip, ok: chat.ok }, null, 2))
  const settingsWindow = checkSettingsWindowChunk()
  console.log(JSON.stringify({ path: 'dist/content/settings-window.js', raw: settingsWindow.raw, gzip: settingsWindow.gzip, maxGzip: settingsWindow.maxGzip, ok: settingsWindow.ok }, null, 2))
  const recap = checkRecapChunk()
  console.log(JSON.stringify({ path: 'dist/content/recap.js', raw: recap.raw, gzip: recap.gzip, maxGzip: recap.maxGzip, ok: recap.ok }, null, 2))
  const wallpaper = checkWallpaperChunk()
  console.log(JSON.stringify({ path: 'dist/content/wallpaper.js', raw: wallpaper.raw, gzip: wallpaper.gzip, maxGzip: wallpaper.maxGzip, ok: wallpaper.ok }, null, 2))
  const effects = checkChatEffectsChunk()
  console.log(JSON.stringify({ path: 'dist/content/chat-effects.js', raw: effects.raw, gzip: effects.gzip, maxGzip: effects.maxGzip, ok: effects.ok }, null, 2))
  const arrange = checkPanelArrangeChunk()
  console.log(JSON.stringify({ path: 'dist/content/panel-arrange.js', raw: arrange.raw, gzip: arrange.gzip, maxGzip: arrange.maxGzip, ok: arrange.ok }, null, 2))
  const top = checkTopSlotChunk()
  console.log(JSON.stringify({ path: 'dist/content/top-slot.js', raw: top.raw, gzip: top.gzip, maxGzip: top.maxGzip, ok: top.ok }, null, 2))
  const lazy = Object.entries(LAZY_FILE_CAPS).map(([name, cap]) => {
    const r = checkCappedFile(name, cap)
    console.log(JSON.stringify({ path: `dist/content/${name}`, raw: r.raw, gzip: r.gzip, maxGzip: r.maxGzip, ok: r.ok }, null, 2))
    return r
  })
  if (!result.ok || lazy.some(r => !r.ok) || !chat.ok || !settingsWindow.ok || !recap.ok || !wallpaper.ok || !effects.ok || !arrange.ok || !top.ok) {
    for (const e of [...result.errors, ...chat.errors, ...settingsWindow.errors, ...recap.errors, ...wallpaper.errors, ...effects.errors, ...arrange.errors, ...top.errors, ...lazy.flatMap(r => r.errors)]) console.error(`bundle-budget: ${e}`)
    process.exit(1)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main()
}
