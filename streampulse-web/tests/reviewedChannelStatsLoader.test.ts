/**
 * Phase 3 regression: a profile chunk that failed to import used to resolve as null, and the summary
 * waited on it forever (empty busy section, no h1) once the tab's one stale-build reload was spent.
 * The loader now says why it failed and never caches a failure.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => { vi.resetModules(); vi.doUnmock('../src/generated/reviewed-channel-stats/hasanabi.json') })

async function freshLoader() {
  return import('../src/ui/reviewedChannelStatsLoader')
}

describe('reviewed channel stats loader', () => {
  it('loads one approved profile summary and serves it from memory afterwards', async () => {
    const loader = await freshLoader()
    const first = await loader.loadReviewedChannelHtml('/analytics/hasanabi')
    expect(first.ok).toBe(true)
    expect(first.ok && first.html).toContain('<h1>')
    expect(loader.getCachedReviewedChannelHtml('/analytics/hasanabi')).toBe(first.ok ? first.html : null)
  })
  it('reports a chunk that did not arrive as unavailable instead of an endless wait', async () => {
    vi.doMock('../src/generated/reviewed-channel-stats/hasanabi.json', () => { throw new TypeError('Failed to fetch dynamically imported module: /assets/hasanabi-x.js') })
    const loader = await freshLoader()
    expect(await loader.loadReviewedChannelHtml('/analytics/hasanabi')).toEqual({ ok: false, reason: 'unavailable' })
    expect(loader.getCachedReviewedChannelHtml('/analytics/hasanabi')).toBeNull()
  })
  it('rejects chunk data that does not belong to the requested page', async () => {
    vi.doMock('../src/generated/reviewed-channel-stats/hasanabi.json', () => ({ default: { path: '/analytics/kaicenat', html: '<h1>Wrong creator</h1>' } }))
    const loader = await freshLoader()
    expect(await loader.loadReviewedChannelHtml('/analytics/hasanabi')).toEqual({ ok: false, reason: 'invalid' })
    expect(loader.getCachedReviewedChannelHtml('/analytics/hasanabi')).toBeNull()
  })
  it('rejects incomplete chunk data', async () => {
    vi.doMock('../src/generated/reviewed-channel-stats/hasanabi.json', () => ({ default: { path: '/analytics/hasanabi', html: '' } }))
    const loader = await freshLoader()
    expect(await loader.loadReviewedChannelHtml('/analytics/hasanabi')).toEqual({ ok: false, reason: 'invalid' })
  })
  it('does not offer a loader for a page without a reviewed profile', async () => {
    const loader = await freshLoader()
    expect(loader.hasReviewedChannelStats('/analytics/not-reviewed')).toBe(false)
    expect(await loader.loadReviewedChannelHtml('/analytics/not-reviewed')).toEqual({ ok: false, reason: 'invalid' })
  })
})
