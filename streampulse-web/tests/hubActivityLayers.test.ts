import { describe, expect, it } from 'vitest'
import { emoteLineAt, faceLabelPx, faceLabelSide, pickPeakFaces, type PeakBar } from '../src/ui/components/hub/HubActivityLayers'

describe('emoteLineAt (E1, 1 Dec)', () => {
  it('reads the line as SpChart draws it over a bar: the mean of measured samples, none where nothing was measured', () => {
    const data = { emotes: [10, 20, Number.NaN, 90, 40], coverage: [0, 1, 0, 2, 0] }
    expect(emoteLineAt(data, 0, 2)).toBe(15)
    // an unmeasured sample (coverage 2) and a NaN are left out
    expect(emoteLineAt(data, 1, 5)).toBe(30)
    expect(emoteLineAt(data, 2, 4)).toBeNaN()
  })
})

/** Bars 10 px apart, starting 20 px in. */
const bars = (values: readonly number[], pitch = 10): PeakBar[] => values.map((c, slot) => ({ x: 20 + slot * pitch, c, slot }))

describe('pickPeakFaces (board 3A)', () => {
  it('picks the peaks that stand out, tallest first, 64 px apart on desktop', () => {
    // 100 bars of 10 with peaks at 20 (80), 50 (60) and 55 (70, within 64 px of 50)
    const values = Array.from({ length: 100 }, (_, i) => (i === 20 ? 80 : i === 50 ? 60 : i === 55 ? 70 : 10))
    const b = bars(values)
    expect(pickPeakFaces(b, 0, b.length, { width: 1200, pitch: 10 })).toEqual([20, 55])
  })

  it('puts no face on a quiet stretch: under 0.4 x the tallest bar in view', () => {
    const values = Array.from({ length: 60 }, (_, i) => (i === 30 ? 100 : i % 7 === 0 ? 30 : 10))
    const b = bars(values)
    expect(pickPeakFaces(b, 0, b.length, { width: 1200, pitch: 10 })).toEqual([30])
  })

  it('needs the top tercile too, and the tallest bar always qualifies', () => {
    // ten [low, peak, low] triplets: four of 95-100-95 and six of 30-50-30. The 50 peaks clear
    // 0.4 x 100 but not the tercile line (95), so only the 100s get faces.
    const high = new Set([0, 2, 4, 6])
    const values = Array.from({ length: 10 }, (_, t) => (high.has(t) ? [95, 100, 95] : [30, 50, 30])).flat()
    const b = bars(values, 30)
    expect(pickPeakFaces(b, 0, b.length, { width: 1200, pitch: 30 })).toEqual([1, 7, 13, 19])
  })

  it('keeps at most 3 faces 40 px apart on a phone', () => {
    const values = Array.from({ length: 40 }, (_, i) => (i % 5 === 2 ? 100 - i : 10))
    const b = bars(values, 8)
    const picks = pickPeakFaces(b, 0, b.length, { width: 340, pitch: 8 })
    expect(picks).toHaveLength(3)
    for (let i = 0; i < picks.length; i += 1) {
      for (let j = i + 1; j < picks.length; j += 1) expect(Math.abs(b[picks[i]!]!.x - b[picks[j]!]!.x)).toBeGreaterThanOrEqual(40)
    }
  })

  it('gives a flat top one face (the left bar), skips bars without an emote, and stays inside the edges', () => {
    const values = [10, 10, 90, 90, 10, 10, 10, 10, 10, 10, 10, 10, 10, 70, 10]
    const b = bars(values, 10)
    expect(pickPeakFaces(b, 0, b.length, { width: 1200, pitch: 10 })).toEqual([2, 13])
    expect(pickPeakFaces(b, 0, b.length, { width: 1200, pitch: 10, ok: (i) => i !== 2 })).toEqual([13])
    // the tallest bar sits 4 px from the right edge: it is skipped
    expect(pickPeakFaces(b, 0, b.length, { width: 44, pitch: 10 })).toEqual([])
  })

  it('keeps other faces out from under the busiest face count label, on whichever side it sits', () => {
    // phone, 8 px bars: the busiest face at x 36 labels to its right; a face 40 px right of it used to sit under the count
    const right = bars([10, 10, 100, 10, 10, 10, 10, 90, 10, 10, 10, 10, 10, 10, 80, 10, 10], 8)
    const picks = pickPeakFaces(right, 0, right.length, { width: 340, pitch: 8 })
    expect(picks).toEqual([2, 14])
    expect(faceLabelSide(right[2]!.x, 340)).toBe('r')
    // near the right edge the label flips left, so the face 40 px left of it is the one kept out
    const left = bars([10, 10, 80, 10, 10, 10, 10, 10, 10, 90, 10, 10, 10, 10, 100, 10, 10], 8)
    expect(faceLabelSide(left[14]!.x, 156)).toBe('l')
    expect(pickPeakFaces(left, 0, left.length, { width: 156, pitch: 8 })).toEqual([14, 2])
    // the side away from the label keeps the plain 40 px gap
    expect(pickPeakFaces(left, 0, left.length, { width: 340, pitch: 8 })).toEqual([14, 9, 2])
  })

  it('sizes the clearance from the busiest count, so a long count never covers a face', () => {
    expect(faceLabelPx(30)).toBe(64)
    expect(faceLabelPx(3327)).toBe(80)
    expect(faceLabelPx(12345)).toBe(88)
    expect(faceLabelPx(123456)).toBe(96)
    // phone, 8 px bars: a face 112 px right of the busiest one clears a 4-digit count, not a 6-digit one
    const b = bars([10, 10, 100, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 80, 10, 10, 10, 10], 8)
    expect(pickPeakFaces(b, 0, b.length, { width: 340, pitch: 8, labelPx: () => faceLabelPx(3327) })).toEqual([2, 16])
    expect(pickPeakFaces(b, 0, b.length, { width: 340, pitch: 8, labelPx: () => faceLabelPx(123456) })).toEqual([2])
    // a long count also flips left sooner near the plot's right edge
    expect(faceLabelSide(240, 340, faceLabelPx(3327))).toBe('r')
    expect(faceLabelSide(240, 340, faceLabelPx(123456))).toBe('l')
  })

  it('treats a taller neighbour just outside the view as beating the bar at the edge', () => {
    const b = bars([95, 60, 10, 10, 10, 10, 10, 10, 10, 50, 10])
    // in view: bars 1..10; bar 1 loses to bar 0 within reach (14 px / 10 px = 2 bars)
    expect(pickPeakFaces(b, 1, b.length, { width: 1200, pitch: 10 })).toEqual([9])
  })
})
