import { describe, expect, it } from 'vitest'
import { headroomTop, nextHeadroomTop } from '../src/ui/chartHeadroom.ts'

describe('live chart headroom', () => {
  it('rounds the top up with about 10% headroom, on a step that suits its size', () => {
    expect(headroomTop(0)).toBe(2)
    expect(headroomTop(7)).toBe(8)
    expect(headroomTop(20)).toBe(25)
    expect(headroomTop(42)).toBe(50)
    expect(headroomTop(120)).toBe(150)
    expect(headroomTop(400)).toBe(450)
    for (const max of [3, 18, 55, 140, 999]) expect(headroomTop(max)).toBeGreaterThanOrEqual(max * 1.1)
  })

  it('keeps the top until a value reaches 98% of it or everything drops under half', () => {
    const top = nextHeadroomTop(null, 42)
    expect(top).toBe(50)
    expect(nextHeadroomTop(top, 48)).toBe(50)
    expect(nextHeadroomTop(top, 26)).toBe(50)
    expect(nextHeadroomTop(top, 49.5)).toBe(60)
    expect(nextHeadroomTop(top, 24)).toBe(30)
  })
})
