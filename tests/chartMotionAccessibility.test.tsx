import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExtensionClip } from '../src/shared/messages.ts'
import { ClipSpikeCard } from '../src/ui/Overlay.tsx'
import { shadowStyles } from '../src/ui/theme.ts'

describe('chart motion and accessibility chrome', () => {
  it('defines restrained picker enter/exit motion and reduced-motion overrides', () => {
    expect(shadowStyles).toContain('@media (prefers-reduced-motion: reduce)')
    expect(shadowStyles).toContain('.pulse-clip-spike-card')
  })

  it('uses one shared scoped keyboard outline without global focus suppression', () => {
    expect(shadowStyles).toContain(':is(:host, .pulse-host, .pl-library)')
    expect(shadowStyles).toContain('outline: 2px solid rgba(var(--pulse-accent-light-rgb, 255, 255, 255), 0.95);')
    expect(shadowStyles).not.toContain('outline: 2px solid rgba(103, 232, 249')
    expect(shadowStyles).not.toContain('button:focus, button:focus-visible')
  })

  it('does not make disabled actions look interactive on hover', () => {
    for (const selector of [
      '.pulse-action-chip:hover:not(:disabled)',
      '.pulse-primary-btn:hover:not(:disabled,[aria-disabled="true"],[aria-busy="true"])',
      '.pulse-chart-zoom-button:hover:not(:disabled)',
      '.pulse-sidebar-tab:not(.active):hover:not(:disabled)',
    ]) {
      expect(shadowStyles).toContain(selector)
    }
  })

  it('renders Clip Spike as an accessible, classed interaction surface', () => {
    const clip: ExtensionClip = {
      id: 'clip-1',
      title: 'A clean chart spike',
      url: 'https://clips.twitch.tv/clip-1',
      viewCount: 123,
    }
    const html = renderToStaticMarkup(
      <ClipSpikeCard clip={clip} backendUrl="https://api.streampulse.stream" />,
    )
    expect(html).toContain('class="pulse-clip-spike-card"')
    expect(html).toContain('data-clip-spike-card="true"')
    expect(html).toContain('aria-label="A clean chart spike, 123 views, opens on Twitch"')
    const one = renderToStaticMarkup(<ClipSpikeCard clip={{ ...clip, viewCount: 1 }} backendUrl="https://api.streampulse.stream" />)
    expect(one).toContain('aria-label="A clean chart spike, 1 view, opens on Twitch"')
    expect(one).toContain('>1 view</span>')
    expect(shadowStyles).toContain('.pulse-clip-spike-card:hover')
    expect(shadowStyles).toContain('.pulse-clip-spike-card:focus-visible')
  })
})
