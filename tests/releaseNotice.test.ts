import { JSDOM } from 'jsdom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { showUpdateStrip, announceRelease, announcesUpdate } from '../src/background/releaseNotice.ts'
import { CURRENT_RELEASE } from '../src/shared/releaseManifest.ts'

describe('release notice', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('gives viewers five visible seconds after browser fullscreen ends', () => {
    const { window } = new JSDOM('<body>', { pretendToBeVisual: true })
    const mode = Object.assign(new window.EventTarget(), { matches: true })
    vi.stubGlobal('document', window.document)
    vi.stubGlobal('window', window)
    vi.useFakeTimers()
    try {
      Object.assign(window, { matchMedia: () => mode })
      showUpdateStrip('0.3.3', ['Updated', 'Resume stats', 'Reload', 'Dismiss'])
      const strip = () => window.document.getElementById('streampulse-update')
      vi.advanceTimersByTime(6000)
      expect(strip()).not.toBeNull()
      mode.matches = false
      mode.dispatchEvent(new window.Event('change'))
      vi.advanceTimersByTime(4999)
      expect(strip()).not.toBeNull()
      vi.advanceTimersByTime(1)
      expect(strip()).toBeNull()
    } finally {
      vi.useRealTimers()
      window.close()
    }
  })

  it('only announces a forward upgrade with new or changed features', () => {
    const release = { ...CURRENT_RELEASE!, version: '0.3.10', new: ['Feature'] }
    expect(announcesUpdate('update', '0.3.9', release)).toBe(true)
    expect(announcesUpdate('update', '0.3.9', { ...release, new: [], changed: ['Change'] })).toBe(true)
    expect(announcesUpdate('update', '0.3.9', { ...release, new: [], changed: [], fixed: ['Fix'] })).toBe(false)
    for (const previous of [undefined, '0.3.10', '0.3.10.0', '0.4.0']) {
      expect(announcesUpdate('update', previous, release)).toBe(false)
    }
    expect(announcesUpdate('install', '0.3.9', release)).toBe(false)
    expect(announcesUpdate('chrome_update', '0.3.9', release)).toBe(false)
  })

  it('announces once, skips discarded and unrelated tabs and tolerates a tab closing', async () => {
    const local = {}
    const executeScript = vi.fn().mockRejectedValueOnce(new Error('Tab closed')).mockResolvedValue([])
    const version = CURRENT_RELEASE!.version
    vi.stubGlobal('chrome', {
      runtime: { getManifest: () => ({ version }) },
      storage: {
        local: { get: async () => local, set: async (v: object) => Object.assign(local, v) },
        sync: { get: async () => ({ uiLanguage: 'en' }) },
      },
      tabs: { query: async () => [
        { id: 1, url: 'https://www.twitch.tv/a' },
        { id: 2, url: 'https://twitch.tv/b' },
        { id: 3, url: 'https://www.twitch.tv/c', discarded: true },
        { id: 4, url: 'https://www.twitch.tv.example.org/d' },
      ] },
      scripting: { executeScript },
    })
    await announceRelease('install')
    expect(local).toEqual({})
    await announceRelease('update', '0.3.2')
    await announceRelease('update', '0.3.2')
    expect(local).toEqual({ pulseNews: version, pulseAnnounced: version })
    expect(executeScript.mock.calls.map(([call]) => call.target.tabId)).toEqual([1, 2])
    expect(executeScript.mock.calls[0]![0].args).toEqual([version, ['StreamPulse updated', CURRENT_RELEASE!.summary, 'Reload', 'Dismiss']])
  })

  it('keeps the whole notice in the viewer\'s language, because release notes are English', async () => {
    const executeScript = vi.fn().mockResolvedValue([])
    vi.stubGlobal('chrome', {
      runtime: { getManifest: () => ({ version: CURRENT_RELEASE!.version }) },
      storage: { local: { get: async () => ({}), set: async () => {} }, sync: { get: async () => ({ uiLanguage: 'ja' }) } },
      tabs: { query: async () => [{ id: 1, url: 'https://www.twitch.tv/a' }] },
      scripting: { executeScript },
    })
    await announceRelease('update', '0.3.3')
    expect(executeScript.mock.calls[0]![0].args[1]).toEqual(['StreamPulse を更新しました', '再読み込みでライブ統計を再開します。', '再読み込み', '閉じる'])
  })
})
