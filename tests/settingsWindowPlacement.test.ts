import { describe, expect, it } from 'vitest'
import { placeWindow } from '../src/ui/settingsWindow/placement.ts'

// ★ Wide (30 Dec): up to 1080 beside the panel, as tall as it less 12 px above and below; 820 when centred.
describe('where the Settings window sits over Twitch', () => {
  const view = { width: 1280, height: 900 }

  // The chat column runs to the bottom of the window, so the 16 px edge lifts it 4 px off centre.
  it('fills the room left of a panel in the chat column up to 1080, as tall as the panel less the gaps', () => {
    expect(placeWindow({ left: 940, top: 50, width: 340, height: 850 }, view))
      .toEqual({ side: 'left', box: { left: 16, top: 58, width: 912, height: 826 } })
    expect(placeWindow({ left: 1580, top: 50, width: 340, height: 850 }, { width: 1920, height: 900 }).box).toMatchObject({ left: 488, width: 1080 })
  })

  it('takes the right side when the panel stands on the left', () => {
    expect(placeWindow({ left: 0, top: 50, width: 340, height: 850 }, view).box).toMatchObject({ left: 352, width: 912 })
  })

  it('narrows to the room beside the panel, down to 600', () => {
    const at = placeWindow({ left: 684, top: 50, width: 340, height: 700 }, { width: 1024, height: 768 })
    expect(at).toEqual({ side: 'left', box: { left: 16, top: 62, width: 656, height: 676 } })
  })

  it('sits centred when there is no room beside the panel, or no panel', () => {
    const centred = { side: null, box: { left: 40, top: 127, width: 820, height: 646 } }
    expect(placeWindow({ left: 560, top: 50, width: 340, height: 850 }, { width: 900, height: 900 })).toEqual(centred)
    expect(placeWindow(null, { width: 900, height: 900 })).toEqual(centred)
    // A panel that is not drawn counts as none.
    expect(placeWindow({ left: 940, top: 0, width: 0, height: 0 }, view).side).toBeNull()
    expect(placeWindow(null, { width: 720, height: 560 }).box).toEqual({ left: 16, top: 16, width: 688, height: 528 })
  })

  it('keeps a tall panel’s window at 900, centred on it, and a short one at 420, on screen', () => {
    expect(placeWindow({ left: 940, top: 0, width: 340, height: 1400 }, { width: 1280, height: 1400 }).box).toMatchObject({ top: 250, height: 900 })
    expect(placeWindow({ left: 940, top: 500, width: 340, height: 300 }, { width: 1280, height: 900 }).box).toMatchObject({ top: 440, height: 420 })
  })
})
