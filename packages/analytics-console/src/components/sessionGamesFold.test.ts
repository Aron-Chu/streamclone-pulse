import { describe, expect, it } from 'vitest'
import { sessionGamesFold } from './sessionGamesFold'

// Rows 22 px apart, a 370 px row (right edge 370), a 5 px gap and an 80 px "+N more".
const at = (row: number, right: number) => ({ top: row * 22, right })

describe('sessionGamesFold', () => {
  it('shows every game when they fit in one or two rows', () => {
    expect(sessionGamesFold([at(0, 120)], 370, 5, 80)).toBeNull()
    expect(sessionGamesFold([at(0, 120), at(0, 300), at(1, 200)], 370, 5, 80)).toBeNull()
  })

  it('folds a third row behind the button when it fits after the second row', () => {
    // Row 2 ends at 200: 200 + 5 + 80 = 285 fits, so the four games of rows 1 and 2 show.
    const boxes = [at(0, 120), at(0, 300), at(1, 150), at(1, 200), at(2, 180), at(2, 260)]
    expect(sessionGamesFold(boxes, 370, 5, 80)).toBe(4)
  })

  it('drops games from the second row until the button fits', () => {
    // Row 2 ends at 350 (no room), then 300 (no room: 385), then 200 (285 fits).
    const boxes = [at(0, 340), at(1, 200), at(1, 300), at(1, 350), at(2, 100)]
    expect(sessionGamesFold(boxes, 370, 5, 80)).toBe(2)
  })

  it('keeps the first-row games when the second row holds only one long game', () => {
    // Row 2 is one long name (ellipsis at 370): it goes, and the button starts the second row.
    const boxes = [at(0, 150), at(0, 330), at(1, 370), at(2, 90)]
    expect(sessionGamesFold(boxes, 370, 5, 80)).toBe(2)
  })

  it('always shows at least one game', () => {
    expect(sessionGamesFold([at(0, 370), at(1, 370), at(2, 370)], 370, 5, 400)).toBe(1)
  })

  it('treats boxes within 2 px as one row (sub-pixel tops)', () => {
    const boxes = [{ top: 0, right: 100 }, { top: 0.6, right: 200 }, { top: 22.4, right: 120 }]
    expect(sessionGamesFold(boxes, 370, 5, 80)).toBeNull()
  })
})
