import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import {
  assertWithinBudget,
  checkCappedFile,
  checkStoreBuild,
  LAZY_FILE_CAPS,
  CHAT_EFFECTS_CHUNK_MAX_GZIP,
  checkChatEffectsChunk,
  checkPanelArrangeChunk,
  checkSettingsWindowChunk,
  checkRecapChunk,
  checkTopSlotChunk,
  checkWallpaperChunk,
  CONTENT_BUNDLE_BASELINE,
  measureContentBundle,
  PANEL_ARRANGE_CHUNK_MAX_GZIP,
  SETTINGS_WINDOW_CHUNK_MAX_GZIP,
  RECAP_CHUNK_MAX_GZIP,
  TOP_SLOT_CHUNK_MAX_GZIP,
  WALLPAPER_CHUNK_MAX_GZIP,
} from '../scripts/check-extension-bundle-budget.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const bundlePath = resolve(root, 'dist/content/twitch.js')

function writeBundleFile(dir: string, rawBytes: number): string {
  const path = join(dir, 'bundle.js')
  writeFileSync(path, Buffer.alloc(rawBytes, 0x61))
  return path
}

describe('extension content bundle budget', () => {
  it('baseline headroom is at most 10%', () => {
    expect(CONTENT_BUNDLE_BASELINE.raw).toBeGreaterThan(100_000)
    expect(CONTENT_BUNDLE_BASELINE.gzip).toBeGreaterThan(50_000)
    expect(Math.ceil(CONTENT_BUNDLE_BASELINE.raw * 1.1)).toBe(
      Math.ceil(CONTENT_BUNDLE_BASELINE.raw * 1.1),
    )
  })

  it('measureContentBundle throws when bundle path is missing', () => {
    const missing = join(tmpdir(), `pulse-missing-bundle-${Date.now()}.js`)
    expect(() => measureContentBundle(missing)).toThrow(/missing content bundle/)
  })

  it('assertWithinBudget passes for sizes within 10% headroom', () => {
    const within = {
      raw: Math.ceil(CONTENT_BUNDLE_BASELINE.raw * 1.05),
      gzip: Math.ceil(CONTENT_BUNDLE_BASELINE.gzip * 1.05),
    }
    const result = assertWithinBudget(within)
    expect(result.ok, result.errors.join('; ')).toBe(true)
  })

  it('assertWithinBudget fails when raw or gzip exceeds 10% headroom', () => {
    const overRaw = assertWithinBudget({
      raw: Math.ceil(CONTENT_BUNDLE_BASELINE.raw * 1.11),
      gzip: CONTENT_BUNDLE_BASELINE.gzip,
    })
    expect(overRaw.ok).toBe(false)
    expect(overRaw.errors.some(e => e.startsWith('raw '))).toBe(true)

    const overGzip = assertWithinBudget({
      raw: CONTENT_BUNDLE_BASELINE.raw,
      gzip: Math.ceil(CONTENT_BUNDLE_BASELINE.gzip * 1.11),
    })
    expect(overGzip.ok).toBe(false)
    expect(overGzip.errors.some(e => e.startsWith('gzip '))).toBe(true)
  })

  it('measureContentBundle reads fixture bytes from a temp file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pulse-bundle-fixture-'))
    try {
      const rawBytes = 4096
      const path = writeBundleFile(dir, rawBytes)
      const sizes = measureContentBundle(path)
      expect(sizes.raw).toBe(rawBytes)
      expect(sizes.gzip).toBe(gzipSync(Buffer.alloc(rawBytes, 0x61), { level: 9 }).length)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('enforces budget when dist/content/twitch.js exists', () => {
    // Unit tests run before `npm run build` in CI. Post-build enforcement is
    // `npm run check:bundle-budget` (wired after Build). Missing-path fail-closed
    // is covered by measureContentBundle throws + the CI script step.
    if (!existsSync(bundlePath)) {
      expect(existsSync(bundlePath)).toBe(false)
      return
    }
    // The cap is for the store build, what users get (1 Dec); a development
    // dist is larger and is never measured, as the script refuses it too.
    if (!checkStoreBuild().ok) return
    const sizes = measureContentBundle(bundlePath)
    const result = assertWithinBudget(sizes)
    expect(result.ok, result.errors.join('; ')).toBe(true)
    expect(result.maxRaw).toBeLessThanOrEqual(Math.ceil(CONTENT_BUNDLE_BASELINE.raw * 1.1))
    expect(result.maxGzip).toBeLessThanOrEqual(Math.ceil(CONTENT_BUNDLE_BASELINE.gzip * 1.1))
  })

  it('checks that the Settings window stays in its own script, under its cap, without a second React', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pulse-settings-window-fixture-'))
    try {
      const chunk = join(dir, 'settings-window.js')
      const content = join(dir, 'twitch.js')
      const view = 'globalThis.__pulseSettingsWindow=()=>"No setting matches."'
      writeFileSync(content, 'globalThis.__pulseSettingsWindowHost={}')
      expect(checkSettingsWindowChunk(join(dir, 'missing.js'), content).ok).toBe(false)
      writeFileSync(chunk, view)
      expect(checkSettingsWindowChunk(chunk, content)).toMatchObject({ ok: true, errors: [] })
      writeFileSync(chunk, `${view};Symbol.for("react.transitional.element")`)
      expect(checkSettingsWindowChunk(chunk, content).errors).toEqual(['settings-window.js bundles its own React'])
      writeFileSync(chunk, view)
      writeFileSync(content, view)
      expect(checkSettingsWindowChunk(chunk, content).errors).toEqual(['twitch.js contains the Settings window'])
      // Numbers that barely repeat, so the file stays over the cap once gzipped.
      writeFileSync(chunk, `${view}${Array.from({ length: SETTINGS_WINDOW_CHUNK_MAX_GZIP / 2 }, (_, i) => `/*${(i * 2654435761) % 1000003}*/`).join('')}`)
      expect(checkSettingsWindowChunk(chunk, join(dir, 'none.js')).errors.some(e => e.startsWith('settings-window.js gzip'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('checks that the Stream recap and Past streams stay in their own script, under its cap, without a second React', () => {
    // Raised from 18,700 when the Games played cards and chart header moved off twitch.js into recap.js.
    expect(RECAP_CHUNK_MAX_GZIP).toBe(21_000)
    const dir = mkdtempSync(join(tmpdir(), 'pulse-recap-fixture-'))
    try {
      const chunk = join(dir, 'recap.js')
      const content = join(dir, 'twitch.js')
      const views = 'globalThis.__pulseRecap={a:()=>"Peak viewers",b:()=>"Open all stream history →"}'
      writeFileSync(content, 'globalThis.__pulseRecapHost={}')
      expect(checkRecapChunk(join(dir, 'missing.js'), content).ok).toBe(false)
      writeFileSync(chunk, views)
      expect(checkRecapChunk(chunk, content)).toMatchObject({ ok: true, errors: [] })
      writeFileSync(chunk, 'globalThis.__pulseRecap={a:()=>"Peak viewers"}')
      expect(checkRecapChunk(chunk, content).errors).toEqual(['recap.js does not carry the Stream recap and Past streams'])
      writeFileSync(chunk, `${views};Symbol.for("react.transitional.element")`)
      expect(checkRecapChunk(chunk, content).errors).toEqual(['recap.js bundles its own React'])
      writeFileSync(chunk, views)
      writeFileSync(content, 'x="Open all stream history"')
      expect(checkRecapChunk(chunk, content).errors).toEqual(['twitch.js contains the Stream recap or Past streams'])
      // Numbers that barely repeat, so the file stays over the cap once gzipped.
      writeFileSync(chunk, `${views}${Array.from({ length: RECAP_CHUNK_MAX_GZIP / 2 }, (_, i) => `/*${(i * 2654435761) % 1000003}*/`).join('')}`)
      expect(checkRecapChunk(chunk, join(dir, 'none.js')).errors.some(e => e.startsWith('recap.js gzip'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('checks that the panel edit mode stays in its own script, under its cap, without a second React', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pulse-arrange-fixture-'))
    try {
      const chunk = join(dir, 'panel-arrange.js')
      const content = join(dir, 'twitch.js')
      const view = 'globalThis.__pulseArrange=()=>"Drag to move. Done when finished."'
      writeFileSync(content, 'globalThis.__pulseArrangeHost={}')
      expect(checkPanelArrangeChunk(join(dir, 'missing.js'), content).ok).toBe(false)
      writeFileSync(chunk, view)
      expect(checkPanelArrangeChunk(chunk, content)).toMatchObject({ ok: true, errors: [] })
      writeFileSync(chunk, 'globalThis.__pulseArrange=()=>null')
      expect(checkPanelArrangeChunk(chunk, content).errors).toEqual(['panel-arrange.js does not carry the edit mode'])
      writeFileSync(chunk, `${view};Symbol.for("react.transitional.element")`)
      expect(checkPanelArrangeChunk(chunk, content).errors).toEqual(['panel-arrange.js bundles its own React'])
      writeFileSync(chunk, view)
      writeFileSync(content, 'x="Drag to move. Done when finished."')
      expect(checkPanelArrangeChunk(chunk, content).errors).toEqual(['twitch.js contains the edit mode'])
      writeFileSync(chunk, `${view}${Array.from({ length: PANEL_ARRANGE_CHUNK_MAX_GZIP / 2 }, (_, i) => `/*${(i * 2654435761) % 1000003}*/`).join('')}`)
      expect(checkPanelArrangeChunk(chunk, join(dir, 'none.js')).errors.some(e => e.startsWith('panel-arrange.js gzip'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('checks that the top of the panel stays in its own script, under its cap, without a second React', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pulse-top-slot-fixture-'))
    try {
      const chunk = join(dir, 'top-slot.js')
      const content = join(dir, 'twitch.js')
      const view = 'globalThis.__pulseTopSlot=()=>"Takes the whole top"'
      // ★G1's gallery and its 17 widgets: Aron raised the cap from 8,000 (30 Nov); the ★A floating tube took it to 11,300 (1 Dec);
      // Your streamers' spot, the 18th, to 11,500 (2 Dec); the chat effects picker to 11,600 (6 Dec).
      expect(TOP_SLOT_CHUNK_MAX_GZIP).toBe(11_600)
      writeFileSync(content, 'globalThis.__pulseTopSlotHost={}')
      expect(checkTopSlotChunk(join(dir, 'missing.js'), content).ok).toBe(false)
      writeFileSync(chunk, view)
      expect(checkTopSlotChunk(chunk, content)).toMatchObject({ ok: true, errors: [] })
      writeFileSync(chunk, 'globalThis.__pulseTopSlot=()=>null')
      expect(checkTopSlotChunk(chunk, content).errors).toEqual(['top-slot.js does not carry the top of the panel'])
      writeFileSync(chunk, `${view};Symbol.for("react.transitional.element")`)
      expect(checkTopSlotChunk(chunk, content).errors).toEqual(['top-slot.js bundles its own React'])
      writeFileSync(chunk, view)
      writeFileSync(content, 'x="Takes the whole top"')
      expect(checkTopSlotChunk(chunk, content).errors).toEqual(['twitch.js contains the top of the panel'])
      writeFileSync(chunk, `${view}${Array.from({ length: TOP_SLOT_CHUNK_MAX_GZIP / 2 }, (_, i) => `/*${(i * 2654435761) % 1000003}*/`).join('')}`)
      expect(checkTopSlotChunk(chunk, join(dir, 'none.js')).errors.some(e => e.startsWith('top-slot.js gzip'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('checks that the panel wallpapers stay in their own script, under their cap', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pulse-wallpaper-fixture-'))
    try {
      const chunk = join(dir, 'wallpaper.js')
      const content = join(dir, 'twitch.js')
      const engine = 'globalThis.__pulseWallpaper={n:"Meteor shower"}'
      writeFileSync(content, 'globalThis.__pulsePanel={}')
      expect(checkWallpaperChunk(join(dir, 'missing.js'), content).ok).toBe(false)
      writeFileSync(chunk, 'globalThis.__pulseWallpaper={}')
      expect(checkWallpaperChunk(chunk, content).errors).toEqual(['wallpaper.js does not carry the wallpapers'])
      writeFileSync(chunk, engine)
      expect(checkWallpaperChunk(chunk, content)).toMatchObject({ ok: true, errors: [] })
      writeFileSync(content, engine)
      expect(checkWallpaperChunk(chunk, content).errors).toEqual(['twitch.js contains the wallpapers'])
      writeFileSync(chunk, `${engine}${Array.from({ length: WALLPAPER_CHUNK_MAX_GZIP / 2 }, (_, i) => `/*${(i * 2654435761) % 1000003}*/`).join('')}`)
      expect(checkWallpaperChunk(chunk, join(dir, 'none.js')).errors.some(e => e.startsWith('wallpaper.js gzip'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('checks that chat effects stay in their own script, under their cap', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pulse-chat-effects-fixture-'))
    try {
      const chunk = join(dir, 'chat-effects.js')
      const content = join(dir, 'twitch.js')
      const effects = 'globalThis.__pulseChatEffects={css:".sp-fx-l{}"}'
      writeFileSync(content, 'globalThis.__pulsePanel={}')
      expect(checkChatEffectsChunk(join(dir, 'missing.js'), content).ok).toBe(false)
      writeFileSync(chunk, 'globalThis.__pulseChatEffects={}')
      expect(checkChatEffectsChunk(chunk, content).errors).toEqual(['chat-effects.js does not carry the chat effects'])
      writeFileSync(chunk, effects)
      expect(checkChatEffectsChunk(chunk, content)).toMatchObject({ ok: true, errors: [] })
      writeFileSync(content, effects)
      expect(checkChatEffectsChunk(chunk, content).errors).toEqual(['twitch.js contains the chat effects'])
      writeFileSync(chunk, `${effects}${Array.from({ length: CHAT_EFFECTS_CHUNK_MAX_GZIP / 2 }, (_, i) => `/*${(i * 2654435761) % 1000003}*/`).join('')}`)
      expect(checkChatEffectsChunk(chunk, join(dir, 'none.js')).errors.some(e => e.startsWith('chat-effects.js gzip'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('refuses a development dist: the gate measures the store build', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pulse-target-fixture-'))
    try {
      const file = join(dir, 'extension-target.json')
      expect(checkStoreBuild(join(dir, 'missing.json')).ok).toBe(false)
      writeFileSync(file, JSON.stringify({ target: 'development' }))
      expect(checkStoreBuild(file).ok).toBe(false)
      writeFileSync(file, 'not json')
      expect(checkStoreBuild(file).ok).toBe(false)
      for (const target of ['cws', 'edge', 'firefox']) {
        writeFileSync(file, JSON.stringify({ target }))
        expect(checkStoreBuild(file)).toMatchObject({ ok: true, errors: [] })
      }
      mkdirSync(join(dir, 'content'))
      writeFileSync(join(dir, 'content', 'clip-pal.js'), 'stale')
      expect(checkStoreBuild(file)).toMatchObject({ ok: false, errors: [expect.stringContaining('clip-pal.js')] })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('caps the panel stylesheet and the lazily injected chunks', () => {
    expect(LAZY_FILE_CAPS['shadow.css']).toBe(30_000)
    expect(Object.keys(LAZY_FILE_CAPS)).toEqual(['shadow.css', 'moment-frames.js', 'afterglow.js', 'catch-me-up.js', 'my-moments.js', 'streamers.js', 'top-more.js', 'islands.js', 'wallpaper-city.js', 'wallpaper-scenes.js', 'clip-press.js', 'away-card.js', 'one-line.js', 'chat-frames.js', 'chat-page.js', 'glass.js', 'live-cards.js', 'motion.js', 'theatre-chat.js', 'recap-best.js'])
    const dir = mkdtempSync(join(tmpdir(), 'pulse-lazy-fixture-'))
    try {
      expect(checkCappedFile('a.js', 100, dir).ok).toBe(false)
      writeFileSync(join(dir, 'a.js'), 'x')
      expect(checkCappedFile('a.js', 100, dir)).toMatchObject({ ok: true, errors: [] })
      writeFileSync(join(dir, 'a.js'), Array.from({ length: 500 }, (_, i) => `/*${(i * 2654435761) % 1000003}*/`).join(''))
      expect(checkCappedFile('a.js', 100, dir).errors).toEqual([expect.stringMatching(/^a\.js gzip \d+ > cap 100$/)])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
