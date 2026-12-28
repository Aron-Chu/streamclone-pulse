import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PulseRecapMoment } from '../../apiTypes.ts'
import { TopRatedMoments, topRatedMoments } from './TopRatedMoments.tsx'

afterEach(cleanup)

const moment = (offsetSeconds: number, rating?: unknown) => ({
  offsetSeconds, score: 1, reasons: ['chat_spike'], rating,
  topEmotes: [{ code: 'catWave', count: 40, provider: '7tv' }],
}) as unknown as PulseRecapMoment

const show = (moments: PulseRecapMoment[] | undefined, selected: number | null = null) => {
  const onSelectOffset = vi.fn(), onReleaseOffset = vi.fn()
  const view = render(<TopRatedMoments moments={moments} selectedOffsetSeconds={selected} onSelectOffset={onSelectOffset} onReleaseOffset={onReleaseOffset} />)
  return { ...view, onSelectOffset, onReleaseOffset }
}

describe('Top rated', () => {
  const NOT_AVAILABLE = 'Ratings aren’t available for this stream.', NONE_YET = 'No moment here has 10 ratings yet.'
  const said = () => document.querySelector('[data-top-rated-empty]')?.textContent

  it.each([
    ['the field is missing', [moment(60), moment(120)]],
    ['the field is null', [moment(60, null), moment(120, null)]],
    ['the numbers cannot be right', [moment(60, { real: 12, total: 10 }), moment(120, { real: 5 })]],
    ['there is no moment list', undefined],
  ])('says ratings aren’t available when %s, and never calls it a low count', (_, moments) => {
    show(moments)
    expect(said()).toBe(NOT_AVAILABLE)
    expect(document.body.textContent).not.toMatch(/%|yet|fewer/)
  })

  it.each([
    ['zero', [moment(60, { real: 0, total: 0 })]],
    ['nine', [moment(60, { real: 9, total: 9 }), moment(120, { real: 0, total: 0 })]],
  ])('says no moment has 10 yet only for counts it was given (%s)', (_, moments) => {
    show(moments)
    expect(said()).toBe(NONE_YET)
  })

  it('does not speak for the moments it has no count for', () => {
    show([moment(60, { real: 3, total: 4 }), moment(120, null), moment(180)])
    expect(said()).toBe('One moment has fewer than 10 ratings. The other 2 counts are unavailable.')
  })

  it('never makes a count of zero sound like ratings', () => {
    show([moment(60), moment(120, { real: 0, total: 0 })])
    expect(said()).toBe('One moment has fewer than 10 ratings. The other count is unavailable.')
    cleanup()
    show([moment(60, { real: 0, total: 0 }), moment(120, { real: 3, total: 4 }), moment(180, null)])
    expect(said()).toBe('2 moments have fewer than 10 ratings. The other count is unavailable.')
  })

  it('lists from 10 ratings, best share first, and counts the rest', () => {
    const { container, onSelectOffset } = show([
      moment(60, { real: 5, total: 10 }), moment(120, { real: 9, total: 9 }), moment(180, { real: 18, total: 20 }), moment(240, { real: 9, total: 10 }), moment(300),
    ])
    const rows = screen.getAllByRole('button')
    expect(rows.map(row => row.getAttribute('data-moment-offset'))).toEqual(['180', '240', '60'])
    expect([...container.querySelectorAll('.ssl-rt-v b')].map(el => el.textContent)).toEqual(['90%', '90%', '50%'])
    expect(rows[0]!.getAttribute('aria-label')).toContain('90% said it was real, 20 ratings')
    expect(screen.getByText('1 more moment has fewer than 10 ratings.')).toBeTruthy()
    expect(screen.getByText('Ratings aren’t available for 1 more moment.')).toBeTruthy()
    fireEvent.click(rows[1]!)
    expect(onSelectOffset).toHaveBeenCalledWith(240)
  })

  it('releases the picked row on a second press', () => {
    const { onSelectOffset, onReleaseOffset } = show([moment(60, { real: 8, total: 10 })], 60)
    const row = screen.getByRole('button')
    expect(row.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(row)
    expect(onReleaseOffset).toHaveBeenCalledTimes(1)
    expect(onSelectOffset).not.toHaveBeenCalled()
  })

  it('ignores a rating that cannot be right', () => {
    const bad = [{ real: 12, total: 10 }, { real: -1, total: 20 }, { real: 5 }, { real: '9', total: '10' }]
    expect(topRatedMoments(bad.map((rating, i) => moment(60 * i, rating)))).toEqual({ rated: [], few: 0, unknown: 4 })
  })
})
