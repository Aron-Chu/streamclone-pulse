import releaseNotes from '../src/shared/release-notes.json'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { selectExtensionReleasePreview } from '../scripts/release-preview.ts'

describe('extension release preview', () => {
  it('selects exactly three non-empty bullets from the canonical current release', () => {
    const preview = selectExtensionReleasePreview(releaseNotes)
    expect(preview.version).toBe(releaseNotes.currentVersion)
    expect(preview.title).toBeTruthy()
    expect(preview.bullets).toHaveLength(3)
    expect(preview.bullets.every(Boolean)).toBe(true)
  })

  it('caps an oversized preview and fails closed when fewer than three bullets exist', () => {
    expect(selectExtensionReleasePreview({
      currentVersion: '1.0.0',
      releases: [{ version: '1.0.0', title: 'Current', preview: ['One', 'Two', 'Three', 'Four'] }],
    }).bullets).toEqual(['One', 'Two', 'Three'])
    expect(() => selectExtensionReleasePreview({
      currentVersion: '1.0.0',
      releases: [{ version: '1.0.0', title: 'Current', preview: ['One', 'Two'] }],
    })).toThrow(/exactly three preview bullets/)
  })

  it('keeps the complete changelog and its component out of the Twitch panel source', () => {
    const source = readFileSync(new URL('../src/ui/Overlay.tsx', import.meta.url), 'utf8')
    expect(source).not.toMatch(/release-notes\.json|releaseManifest|ChangelogCard/)
  })

  it('gives the Settings window only the current release, not the whole changelog', () => {
    // Its What's new shows the current release; the build reads release-notes.json as that one entry.
    const config = readFileSync(new URL('../vite.settingsWindow.config.ts', import.meta.url), 'utf8')
    expect(config).toContain('plugins: [currentReleaseOnly(), shippedCss()]')
    const built = new URL('../dist/content/settings-window.js', import.meta.url)
    if (!existsSync(built)) return
    const notes = JSON.parse(readFileSync(new URL('../src/shared/release-notes.json', import.meta.url), 'utf8')) as { currentVersion: string; releases: Array<{ version: string; title: string }> }
    const view = readFileSync(built, 'utf8')
    for (const release of notes.releases) {
      expect(view.includes(JSON.stringify(release.title).slice(1, -1)), release.version).toBe(release.version === notes.currentVersion)
    }
  })
})
