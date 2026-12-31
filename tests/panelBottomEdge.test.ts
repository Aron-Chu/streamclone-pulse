import { describe, expect, it } from 'vitest'
import { BAR_ROOM } from '../src/ui/keepPressedInPlace.ts'
import { shadowStyles } from '../src/ui/theme.ts'

/**
 * The bottom of the Pulse panel: the bar floats over the scrolling cards as glass
 * (29 Dec), so the cards run on under it with no fade or line, and the last one
 * scrolls clear of it. It ships in shadow.css, not the content script.
 */
const rule = (selector: string) => {
  const start = shadowStyles.indexOf(`${selector} {`)
  expect(start, selector).toBeGreaterThan(-1)
  return shadowStyles.slice(start, shadowStyles.indexOf('}', start))
}

describe('panel bottom edge', () => {
  it('never lets the page scroll the panel sideways to its closed My Moments slide', () => {
    // Hidden can still be scrolled by focus or a script; the closed slide waits 24 px to the right.
    expect(rule('.placement-sidebar.pulse-sidebar-panel.pulse-shell')).toContain('overflow: clip;')
  })

  it('runs the cards on under the floating bar with no line, fading only behind it', () => {
    const body = rule('.placement-sidebar.pulse-sidebar-panel .pulse-panel-body')
    expect(body).not.toContain('mask-image')
    expect(body).toContain('overscroll-behavior: contain;')
    expect(shadowStyles).not.toContain('.placement-sidebar.pulse-sidebar-panel .pulse-settings-footer {')
    expect(rule('.pulse-action-bar')).toMatch(/position: absolute;/)
    expect(rule('.pulse-action-bar')).not.toMatch(/border-top/)
    // The fade starts where the bar's room does, so a control above it never looks disabled.
    expect(rule('.pulse-panel-body:has(~ .pulse-action-bar)')).toContain(`mask-image: linear-gradient(#000 calc(100% - ${BAR_ROOM}px)`)
  })

  it('leaves the end of the panel room to scroll clear of the bar', () => {
    const bar = rule('.pulse-action-bar')
    const px = (name: string) => Number(new RegExp(`[ ;]${name}: (\\d+)px`).exec(bar)![1])
    const covered = px('bottom') + px('height')
    expect(BAR_ROOM).toBeGreaterThanOrEqual(covered)
    expect(Number(/padding-bottom: (\d+)px/.exec(rule('.pulse-panel-body:has(~ .pulse-action-bar)'))![1])).toBeGreaterThanOrEqual(covered)
  })
})
