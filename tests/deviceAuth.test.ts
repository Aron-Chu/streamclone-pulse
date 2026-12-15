import { describe, expect, it } from 'vitest'
import {
  classifyDeviceAuthError,
  isDeviceCredential,
} from '../src/background/deviceAuth.ts'
import { parseExtensionMeResponse } from '../src/background/api.ts'

describe('device auth contract', () => {
  it('accepts the backend device credential shape only when token and identity are valid', () => {
    expect(isDeviceCredential({
      token: `spdev_${'a'.repeat(64)}`,
      principalId: 'c'.repeat(64),
      deviceId: `dev_${'b'.repeat(32)}`,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      principalKind: 'device',
    })).toBe(true)
    expect(isDeviceCredential({
      token: 'spdev_not-a-token',
      deviceId: 'device',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      principalKind: 'device',
    })).toBe(false)
  })

  it('accepts current and older identity responses and returns only identity fields', () => {
    const valid = parseExtensionMeResponse({
      principalId: 'c'.repeat(64),
      principalKind: 'device',
      deviceId: `dev_${'b'.repeat(32)}`,
      watchlistCount: 1,
    })
    expect(valid.principalKind).toBe('device')
    expect(valid.deviceId).toBe(`dev_${'b'.repeat(32)}`)
    expect(parseExtensionMeResponse({ ...valid, caps: { legacy: true } })).toEqual(valid)
    expect(valid).not.toHaveProperty('caps')
    expect(() => parseExtensionMeResponse({ ...valid, watchlistCount: -1 })).toThrow(/invalid_watchlist_count/)
    expect(() => parseExtensionMeResponse({ ...valid, deviceId: '' })).toThrow(/invalid_device_id/)
    expect(() => parseExtensionMeResponse({ ...valid, principalKind: 'unexpected' })).toThrow(/invalid_principal/)
  })

  it('classifies auth failures without exposing credentials', () => {
    expect(classifyDeviceAuthError(new Error('device_rotate 401'))).toBe('unauthorized')
    expect(classifyDeviceAuthError(new Error('device_enroll 409'))).toBe('cap')
    expect(classifyDeviceAuthError(new Error('device_status 503'))).toBe('retry')
    expect(classifyDeviceAuthError(new Error('malformed response'))).toBe('failure')
  })
})
