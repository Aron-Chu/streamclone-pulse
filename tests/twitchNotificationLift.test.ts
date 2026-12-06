// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { PULSE_HOST_Z_INDEX } from '../src/ui/overlayStyles.ts'
import { TWITCH_NOTIFICATION_LIFT_STYLE_ID, TWITCH_TOAST_NAV_SELECTOR, liftTwitchNotifications } from '../src/content/twitchSidebarChrome.ts'

// Read from Twitch's code on 4 Dec 2026: the live-now toast (onsite notification type live_up, shown 20 s) renders in
// .onsite-notifications-toast-manager inside .top-nav, a flex item at z-index 1000, so the Pulse hosts covered it.
describe('Twitch notifications over the Pulse hosts', () => {
  afterEach(() => { liftTwitchNotifications(false); document.body.replaceChildren() })

  it('picks the top nav only while a notification toast shows', () => {
    document.body.innerHTML = '<nav class="top-nav"><div><div class="onsite-notifications-toast-manager"></div></div></nav>'
    const nav = document.querySelector('.top-nav')!
    expect(nav.matches(TWITCH_TOAST_NAV_SELECTOR)).toBe(false)
    document.querySelector('.onsite-notifications-toast-manager')!.append(document.createElement('div'))
    expect(nav.matches(TWITCH_TOAST_NAV_SELECTOR)).toBe(true)
  })

  it('adds one rule above the hosts and under Twitch menus and dialogs, and takes it away', () => {
    liftTwitchNotifications(true)
    liftTwitchNotifications(true)
    const styles = document.querySelectorAll(`#${TWITCH_NOTIFICATION_LIFT_STYLE_ID}`)
    expect(styles).toHaveLength(1)
    const rule = styles[0]!.textContent!
    expect(rule.startsWith(TWITCH_TOAST_NAV_SELECTOR)).toBe(true)
    const z = Number(/z-index:\s*(\d+)/.exec(rule)![1])
    expect(z).toBeGreaterThan(PULSE_HOST_Z_INDEX)
    expect(z).toBeLessThan(5000)
    liftTwitchNotifications(false)
    expect(document.getElementById(TWITCH_NOTIFICATION_LIFT_STYLE_ID)).toBeNull()
  })
})
