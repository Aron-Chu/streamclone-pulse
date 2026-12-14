import { describe, expect, it } from 'vitest'
import {
  CALM,
  phoneChatLift,
  stageLayout,
  stillChat,
} from '../src/ui/components/landing/besideChat/besideChatModel'

/** One chat line is 28 px with a 2 px gap (besideChat.css .es-cl, .es-lines). */
const stackH = (lines: number) => lines * 28 + Math.max(0, lines - 1) * 2

// F10 (12-12): a phone's opening chat starts under the still of the stream, then scrolls from the foot once full.
describe('the phone demo chat under the opening still', () => {
  it('is off for wider stages', () => {
    expect(phoneChatLift(stageLayout(1120))).toBeNull()
    expect(phoneChatLift(stageLayout(600))).toBeNull()
  })

  for (const width of [320, 342, 358, 390, 560]) {
    it(`at ${width} px the first lines sit under the still, and a full chat keeps its foot`, () => {
      const layout = stageLayout(width)
      const lift = phoneChatLift(layout)!
      expect(lift).toBeLessThan(0)
      const [, y, s] = layout.cam.low
      const stillBottomInChat = (Math.min((layout.width * 9) / 16, layout.height * 0.36) - y) / s - 60
      // the calm start: top-anchored a few px under the still, not at the foot
      const calmTop = 730 + Math.min(lift, -stackH(CALM.length))
      expect(calmTop).toBeGreaterThan(stillBottomInChat)
      expect(calmTop - stillBottomInChat).toBeLessThan(28)
      // a full chat (the still first step): its foot, as before
      expect(Math.min(lift, -stackH(stillChat().length))).toBe(-stackH(stillChat().length))
    })
  }
})
