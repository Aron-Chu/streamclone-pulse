import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { PulseActionBar } from '../src/ui/PulseActionBar.tsx'
import { shadowStyles } from '../src/ui/theme.ts'

describe('Pulse action bar', () => {
  it('pins settings, GitHub and Discord on the left, then the Hub, in one 50px bar', () => {
    const html = renderToStaticMarkup(
      createElement(PulseActionBar, { backendUrl: 'https://api.streampulse.stream', onOpenSettings: () => undefined }),
    )

    expect(html).toMatch(
      /^<div class="pulse-settings-footer pulse-action-bar"><button type="button" class="pulse-icon-btn pulse-bar-gear" data-pulse-settings-entry="bottom-bar" aria-label="Open settings"[\s\S]*?<\/button><a class="pulse-icon-btn pulse-bar-github" data-community-link="github" href="https:\/\/github\.com\/Aron-Chu\/streamclone-pulse" target="_blank" rel="noopener noreferrer" aria-label="GitHub \(opens in a new tab\)" title="GitHub · Extension source code"><\/a><a class="pulse-icon-btn pulse-hub-discord" data-community-link="discord" href="https:\/\/streampulse\.stream\/discord" target="_blank" rel="noopener noreferrer" aria-label="Join the Discord" title="Join the Discord"><\/a><a class="pulse-primary-btn pulse-analytics-hub-cta" data-pulse-hub-cta="true" href="https:\/\/streampulse\.stream\/analytics" target="_blank" rel="noopener noreferrer"[\s\S]*<\/a><\/div>$/,
    )
    expect(shadowStyles).toContain('.pulse-bar-github::before')
    expect(shadowStyles).toContain('.pulse-hub-discord::before')
    expect(shadowStyles).toMatch(/pulse-hub-discord::before[^}]+mask: url\(.data:image\/svg\+xml,[^}]+%3Cpath/)
    // "Analytics " drops at the narrowest sidebar once the Arrange icon is there; the name stays the same.
    expect(html).toContain('<span>Hub</span><svg')
    expect(html).toContain('title="Browse full stream history, tracked channels, and deeper analytics"')
    // D2: Discord and the Hub are real links to their pages, with no tracking tags.
    expect(html.match(/href="[^"]*"/g)).toEqual(['href="https://github.com/Aron-Chu/streamclone-pulse"', 'href="https://streampulse.stream/discord"', 'href="https://streampulse.stream/analytics"'])
    expect(html).not.toMatch(/utm_|[?&]ref=|source=/)
    expect(shadowStyles).toContain('.pulse-action-bar { align-items: center; box-sizing: border-box; display: flex; gap: 8px; height: 50px;')
  })

  it('draws the Hub as the one solid accent button, at normal weight, with no entry or sheen motion', () => {
    // The bar's buttons are the shared set (B1): the Hub is its Primary, gear and Discord its Icon kind, all 36px tall in the bar.
    expect(shadowStyles).toContain('.pulse-primary-btn{background:var(--pulse-accent-strong,#7c3aed);color:var(--pulse-on-accent,#fff)}')
    expect(shadowStyles).toMatch(/font-size:13px;font-weight:600;/)
    expect(shadowStyles).toContain('.pulse-action-bar { --pulse-btn-h: 36px; container-type: inline-size; }')
    // Discord shares the gear's quiet look: no brand fill in the bar.
    expect(shadowStyles).toContain('.pulse-icon-btn{background:rgba(255, 255, 255, 0.04);')
    expect(shadowStyles).not.toContain('background: #5865f2')
    // Quick settings' Discord is Send feedback's outline too: no rule of its own, no Blurple border.
    expect(shadowStyles).not.toMatch(/\.pulse-quick-discord\s*\{/)
    expect(shadowStyles).not.toMatch(/border-color:\s*#5865f2/)
    expect(shadowStyles).not.toContain('pulse-hub-cta-in')
    expect(shadowStyles).not.toContain('pulse-hub-cta-sheen')
    expect(shadowStyles).not.toContain('pulse-hub-row')
    expect(shadowStyles).toContain('@media (prefers-reduced-motion:reduce){:is(.pulse-primary-btn,.pulse-secondary-btn,.pulse-quiet-btn,.pulse-icon-btn,.pulse-link-btn),.pulse-btn-i,.pulse-settings-toggle,.pulse-settings-toggle::after{transition:none}')
  })
})
