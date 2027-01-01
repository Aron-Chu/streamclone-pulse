import { expect, it } from 'vitest'
import { momentAge } from '../src/ui/components/moments/useMomentRelativeAge'

it('says how long ago a live moment was, never rounding up', () => {
  const now = Date.UTC(2026, 11, 29, 20, 0)
  const ago = (minutes: number) => momentAge(now - minutes * 60_000, now)
  expect([0, 0.9, 1, 59.9, 60, 119, 120, 18 * 60 + 59, 55 * 60].map(ago)).toEqual(
    ['just now', 'just now', '1 min ago', '59 min ago', '1 h ago', '1 h ago', '2 h ago', '18 h ago', '55 h ago'])
})

it('gives no age without a usable time, or for one ahead of this device', () => {
  const now = Date.UTC(2026, 11, 29, 20, 0)
  expect(momentAge(undefined, now)).toBeNull()
  expect(momentAge(Number.NaN, now)).toBeNull()
  // A few seconds of clock drift is still now.
  expect(momentAge(now + 20_000, now)).toBe('just now')
  expect(momentAge(now + 5 * 60_000, now)).toBeNull()
})
