import { describe, expect, it } from 'vitest'
import { weakDevice } from '../src/lib/weakDevice'

describe('weakDevice', () => {
  it('counts few threads, little memory or the data saver as weak', () => {
    expect(weakDevice({ hardwareConcurrency: 4, deviceMemory: 8 })).toBe(true)
    expect(weakDevice({ hardwareConcurrency: 8, deviceMemory: 4 })).toBe(true)
    expect(weakDevice({ hardwareConcurrency: 16, deviceMemory: 8, connection: { saveData: true } })).toBe(true)
  })

  it('leaves a normal computer, and one that tells nothing, alone', () => {
    expect(weakDevice({ hardwareConcurrency: 8, deviceMemory: 8, connection: { saveData: false } })).toBe(false)
    expect(weakDevice({ hardwareConcurrency: 6 })).toBe(false)
    expect(weakDevice({ hardwareConcurrency: 0 })).toBe(false)
    expect(weakDevice({})).toBe(false)
  })
})
