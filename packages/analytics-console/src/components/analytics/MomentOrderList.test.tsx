import { describe, expect, it } from 'vitest'
import { momentOrderDotRadius, momentOrderHm } from './MomentOrderList.tsx'
import { momentBurstWords, momentChatWords } from './MomentReel.tsx'

describe('MomentOrderList helpers', () => {
  it('writes hours and minutes into the stream', () => {
    expect(momentOrderHm(0)).toBe('0:00')
    expect(momentOrderHm(3900)).toBe('1:05')
    expect(momentOrderHm(-30)).toBe('0:00')
  })

  it("sizes the dot's area by chat a minute from zero; no count, no size", () => {
    expect(momentOrderDotRadius(400, 400)).toBe(8)
    expect(momentOrderDotRadius(100, 400)).toBe(4)
    expect(momentOrderDotRadius(0, 400)).toBe(0)
    expect(momentOrderDotRadius(800, 400)).toBe(8)
    expect(momentOrderDotRadius(null, 400)).toBeNull()
    expect(momentOrderDotRadius(100, 0)).toBeNull()
  })
})

describe('card words', () => {
  it('say the count, or that there is none', () => {
    expect(momentChatWords({ chat: 1264 })).toBe('1,264 chat a minute')
    expect(momentChatWords({ chat: null })).toBe('no chat count for that minute')
  })

  it('say the burst on the stream clock', () => {
    expect(momentBurstWords({ offsetSeconds: 3725, count: 42, code: 'KEKW', src: null })).toBe('Burst 42 at 1:02:05')
  })
})
