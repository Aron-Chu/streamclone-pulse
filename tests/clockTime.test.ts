import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clockTime } from '../src/ui/clockTime.ts'

describe('clockTime', () => {
  afterEach(() => vi.restoreAllMocks())

  it('reads the same as toLocaleTimeString with hour and minute', () => {
    for (const ms of [0, Date.UTC(2026, 11, 20, 3, 5), Date.UTC(2026, 11, 20, 15, 59), Date.UTC(2026, 6, 1, 23, 0)]) {
      expect(clockTime(ms)).toBe(new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
    }
  })

  it('reads a missing or out-of-range time as before instead of throwing', () => {
    for (const ms of [Number.NaN, Number.POSITIVE_INFINITY, 9e15]) {
      expect(clockTime(ms)).toBe(new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
    }
  })

  it('builds no formatter per call', () => {
    const toLocale = vi.spyOn(Date.prototype, 'toLocaleTimeString')
    const build = vi.spyOn(Intl, 'DateTimeFormat')
    for (let minute = 0; minute < 120; minute++) clockTime(Date.UTC(2026, 11, 20, 3, minute))
    expect(toLocale).not.toHaveBeenCalled()
    expect(build).not.toHaveBeenCalled()
  })

  // The chart readout's label runs once per hovered minute.
  it.each(['LiveStatsBand.tsx', 'ChatRidge.tsx', 'Overlay.tsx'])('%s formats clock times with the shared formatter', file => {
    const source = readFileSync(new URL(`../src/ui/${file}`, import.meta.url), 'utf8')
    expect(source).not.toMatch(/toLocaleTimeString\(\[\], \{ hour: 'numeric', minute: '2-digit' \}\)/)
    expect(source).toContain("import { clockTime } from './clockTime.ts'")
  })
})
