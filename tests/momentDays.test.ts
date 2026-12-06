import { describe, expect, it } from 'vitest'
import { dayHeaders } from '../src/ui/library/momentDays.ts'

describe('My Moments day headers', () => {
  const noon = new Date(2026, 10, 29, 12).getTime()
  const day = (daysAgo: number, n: number) => Array.from({ length: n }, (_, i) => ({ at: noon - daysAgo * 86_400_000 - i * 60_000 }))
  const all = [...day(0, 12), ...day(1, 3)]

  it('heads the first row of each day with that day\'s count', () => {
    const headers = dayHeaders(all, row => row.at, noon)
    expect(headers.filter(Boolean).map(header => header!.count)).toEqual([12, 3])
    expect(headers[1]).toBeNull()
  })

  it('counts the whole day on a page that shows only part of it (audit 2 Dec)', () => {
    // Pages of 8: the first day runs across both pages.
    const pageOne = dayHeaders(all.slice(0, 8), row => row.at, noon, all)
    const pageTwo = dayHeaders(all.slice(8), row => row.at, noon, all)
    expect(pageOne[0]?.count).toBe(12)
    expect(pageTwo.filter(Boolean).map(header => header!.count)).toEqual([12, 3])
    // Without the whole list a page can only count itself.
    expect(dayHeaders(all.slice(0, 8), row => row.at, noon)[0]?.count).toBe(8)
  })

  it('never drops a day header to 0 while the day\'s last row is still folding out', () => {
    const today = day(0, 1)
    const yesterday = day(1, 2)
    // `items` still includes the folding row; `all` has already dropped it.
    const headers = dayHeaders([...today, ...yesterday], row => row.at, noon, yesterday)
    expect(headers[0]?.count).toBe(1)
    expect(headers[1]?.count).toBe(2)
  })
})
