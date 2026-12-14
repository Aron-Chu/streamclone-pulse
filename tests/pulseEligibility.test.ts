import { describe, expect, it } from 'vitest'
import { isPulseRosterEligible } from '../src/ui/pulseEligibility.ts'
import type { PulsePayload } from '../src/shared/messages.ts'

const basePayload: PulsePayload = {
  login: 'test',
  isLive: true,
  tracking: false,
  currentOffsetSeconds: 0,
  rollups: [],
  lanes: { composite: [], chat: [], sevenTv: [] },
  recap: null,
}

describe('isPulseRosterEligible', () => {
  it('allows legacy payloads without the field', () => {
    expect(isPulseRosterEligible(basePayload)).toBe(true)
  })

  it('blocks when rosterEligible is false', () => {
    expect(isPulseRosterEligible({ ...basePayload, rosterEligible: false })).toBe(false)
  })

  it('allows when rosterEligible is true', () => {
    expect(isPulseRosterEligible({ ...basePayload, rosterEligible: true })).toBe(true)
  })
})
