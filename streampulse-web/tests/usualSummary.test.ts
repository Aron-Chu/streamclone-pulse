// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stop = vi.fn()
const keep = vi.fn(() => stop)
let loads = 0
vi.mock('../src/lib/usualLocalTime', () => { loads += 1; return { keepUsualSummaryLocal: keep } })

const page = (html: string) => { const root = document.createElement('div'); root.innerHTML = html; return root }
const usual = () => page('<section data-usual></section>')

beforeEach(() => { vi.resetModules(); keep.mockClear(); stop.mockClear(); loads = 0 })

describe('usualSummary', () => {
  it('leaves the clock code alone on a page without a usual time', async () => {
    const { keepUsualSummaryLocal } = await import('../src/lib/usualSummary')
    keepUsualSummaryLocal(page('<p>No usual time</p>'))()
    await Promise.resolve()
    expect(loads).toBe(0)
  })

  it('sets the clock in the same step once it is loaded, before anything is drawn', async () => {
    const { keepUsualSummaryLocal, loadUsualClock } = await import('../src/lib/usualSummary')
    await loadUsualClock()
    const root = usual()
    const end = keepUsualSummaryLocal(root)
    expect(keep).toHaveBeenCalledExactlyOnceWith(root)
    end()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('loads the clock itself when it has to, and stops what it started', async () => {
    const { keepUsualSummaryLocal } = await import('../src/lib/usualSummary')
    const end = keepUsualSummaryLocal(usual())
    await vi.waitFor(() => expect(keep).toHaveBeenCalledOnce())
    end()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('starts nothing for a summary that left before the clock arrived', async () => {
    const { keepUsualSummaryLocal, loadUsualClock } = await import('../src/lib/usualSummary')
    keepUsualSummaryLocal(usual())()
    await loadUsualClock()
    await Promise.resolve()
    expect(keep).not.toHaveBeenCalled()
  })
})
