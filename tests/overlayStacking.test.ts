import { describe, expect, it } from 'vitest'
import { PULSE_HOST_Z_INDEX, overlayBaseStyles } from '../src/ui/overlayStyles.ts'

// Measured on twitch.tv (25 Nov 2026): theatre mode fixes the player at 3000 and the chat
// column at 3001; chat settings, the user menu and Twitch's popups open in .tw-dialog-layer at 5000.
// 4 Dec 2026: Twitch's scale names 4000 its notification layer (--z-index-notification: live-now
// banners, .red-banner, .consent-banner). A tie goes to the later element, and the hosts come
// after Twitch's body, so 4000 drew the Chat / Pulse tabs over a live-now banner.
describe('Pulse hosts on Twitch', () => {
  it('sit above theatre mode and below Twitch notifications, menus and dialogs', () => {
    expect(PULSE_HOST_Z_INDEX).toBeGreaterThan(3001)
    expect(PULSE_HOST_Z_INDEX).toBeLessThan(4000)
    expect(overlayBaseStyles).toContain(`z-index: ${PULSE_HOST_Z_INDEX};`)
    expect(overlayBaseStyles).not.toMatch(/z-index:\s*21474/)
  })
})
