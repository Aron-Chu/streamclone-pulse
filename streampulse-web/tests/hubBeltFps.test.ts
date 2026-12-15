import { describe, expect, it } from 'vitest'
import { hubBeltFpsCap } from '../src/lib/hubBeltFps'

describe('hubBeltFpsCap', () => {
  it('leaves the belt uncapped unless the build names a rate from 10 to 120', () => {
    for (const value of [undefined, '', '0', 'off', '9', '121', 'NaN', '-30']) expect(hubBeltFpsCap(value)).toBe(0)
  })

  it('caps the belt at the rate the build names', () => {
    expect(hubBeltFpsCap('30')).toBe(30)
    expect(hubBeltFpsCap(' 60 ')).toBe(60)
    expect(hubBeltFpsCap('10')).toBe(10)
    expect(hubBeltFpsCap('120')).toBe(120)
  })
})
