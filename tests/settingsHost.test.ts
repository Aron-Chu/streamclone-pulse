import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { openSettingsHost } from '../src/background/settingsHost.ts'

describe('settings host navigation', () => {
  it('keeps the full-page Supporter row styles out of the Twitch content bundle', () => {
    const hostStyles = readFileSync(new URL('../src/options/hostStyles.ts', import.meta.url), 'utf8')
    const sharedStyles = readFileSync(new URL('../src/ui/theme.ts', import.meta.url), 'utf8')
    expect(hostStyles).toContain('.pulse-settings-supporter-row')
    // One rule between the section and the page foot: the row's, in the theme's border.
    expect(hostStyles).toContain('.pulse-settings-supporter-row + .pulse-host-footer { border-top: 0; }')
    expect(hostStyles).toMatch(/\.pulse-settings-supporter-row \{[^}]*border-top: 1px solid \$\{theme\.border\}/)
    // The animated banner it replaced is gone everywhere.
    expect(hostStyles).not.toContain('.pulse-settings-supporter-banner')
    expect(sharedStyles).not.toMatch(/\.pulse-settings-supporter-(row|banner)/)
  })

  it('gives keyboard focus a visible ring on links and brings the skip link into view', () => {
    const hostStyles = readFileSync(new URL('../src/options/hostStyles.ts', import.meta.url), 'utf8')
    const shared = readFileSync(new URL('../src/ui/theme.ts', import.meta.url), 'utf8')
    expect(shared).toContain(':is(:host, .pulse-host, .pl-library)')
    expect(shared).toContain('outline: 2px solid rgba(var(--pulse-accent-light-rgb, 196, 181, 253), 0.95);')
    expect(hostStyles).toContain('.pulse-settings-skip-link:focus, .pulse-settings-skip-link:focus-visible { top: 10px; }')
  })

  it('gives Account & Supporter the 720 px text column, in one column with no sample beside it (A, 1 Dec)', () => {
    const hostStyles = readFileSync(new URL('../src/options/hostStyles.ts', import.meta.url), 'utf8')
    // Every section of the page's window reads at 720 px; Account & Supporter is wider, for its shelves.
    expect(hostStyles).toContain('.pulse-host .pulse-sw-page > * { max-width: 720px; }')
    expect(hostStyles).toContain('.pulse-host[data-host-active-section="supporter"] .pulse-sw-page > * { max-width: 880px; }')
    // A1's right-hand sample and its sheet are gone: the banner is the sample.
    expect(hostStyles).not.toContain('pulse-supporter-sample-aside')
    // No hidden filler slots under the wallpaper grid.
    expect(hostStyles).not.toContain('.pulse-wallpaper-fill')
  })

  it('always opens the packaged extension-owned host', async () => {
    const create = vi.fn(async () => undefined)
    await openSettingsHost({ create }, path => `chrome-extension://id/${path}`)
    expect(create).toHaveBeenCalledWith({ url: 'chrome-extension://id/options/index.html#pulse' })
  })

  it('deep-links only to a typed settings section', async () => {
    const create = vi.fn(async () => undefined)
    await openSettingsHost({ create }, path => `chrome-extension://id/${path}`, 'updates')
    expect(create).toHaveBeenCalledWith({ url: 'chrome-extension://id/options/index.html#updates' })
    await openSettingsHost({ create }, path => `chrome-extension://id/${path}`, 'moments-history')
    expect(create).toHaveBeenLastCalledWith({ url: 'chrome-extension://id/options/index.html#moments-history' })
  })
})
