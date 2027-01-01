import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('toolbar popup ownership', () => {
  it('contains status and navigation without becoming a third settings surface', () => {
    const source = readFileSync(new URL('../src/popup/popup.tsx', import.meta.url), 'utf8')

    expect(source).toContain('Open Twitch')
    expect(source).toContain('Open the Hub')
    // D2: the Hub is a real link built by the shared helper, and the popup has no Discord row (D1).
    expect(source).toContain('href={buildHubAnalyticsUrl(defaultWebAnalyticsBaseUrlForApi(backendUrl))')
    expect(source).not.toMatch(/discord/i)
    expect(source).toContain('Open settings')
    expect(source).toContain("section: 'pulse'")
    // The version lives in Settings; a line shows here only when something is wrong.
    expect(source).not.toMatch(/installedExtensionVersion|'Connected'/)
    expect(source).not.toContain('getChatClosedPulseDockEnabled')
    expect(source).not.toContain('setChatClosedPulseDockEnabled')
    expect(source).not.toContain('Settings live in the Pulse sidebar')
  })

  it('opens an offline channel in the Hub in one click and leaves the live button alone', () => {
    const source = readFileSync(new URL('../src/popup/popup.tsx', import.meta.url), 'utf8')

    // Offline and charted: the primary button is the channel's Analytics, built by the shared link helper.
    expect(source).toContain('(noPanel || (summary && !isLive && !notCharted))')
    expect(source).toContain("{t('{login} in the Hub').replace('{login}', login)} <ExternalIcon />")
    expect(source).toContain('analyticsHref={buildAnalyticsUrl({ webAnalyticsBaseUrl: defaultWebAnalyticsBaseUrlForApi(backendUrl), channelLogin: view.login })')
    // Live (and an unloaded summary) still gets the Pulse panel button.
    expect(source).toContain('data-popup-action="open-pulse" onClick={onOpen}')
  })

  it('reads channel data through the worker and never writes Twitch pages', () => {
    const source = readFileSync(new URL('../src/popup/popup.tsx', import.meta.url), 'utf8')

    expect(source).toContain("type: 'GET_PULSE'")
    // GET_PULSE without `watch` never starts tracking a channel from the popup.
    expect(source).not.toMatch(/watch:\s*true/)
    // Two read-only page scripts: the avatar Twitch already rendered, and whether
    // the Pulse panel host is showing after Open Pulse panel.
    expect(source.match(/executeScript/g)).toHaveLength(2)
    expect(source).toContain("return !host || getComputedStyle(host).display !== 'none'")
    expect(source).toContain('safeImageUrl(')
  })

  it('asks for My Moments only after checking the window is not private', () => {
    const source = readFileSync(new URL('../src/popup/popup.tsx', import.meta.url), 'utf8')
    const guard = source.indexOf('if (popupShowsDeviceHistory(next, await popupWindowIncognito(tab)))')
    const request = source.indexOf("type: 'MY_MOMENTS', action: 'recent'")

    expect(guard).toBeGreaterThanOrEqual(0)
    expect(request).toBeGreaterThan(guard)
    // The guarded request is the popup's only My Moments read.
    expect(source.match(/type: 'MY_MOMENTS'/g)).toHaveLength(1)
    expect(source).toContain('chrome.windows.getCurrent()')
  })

  it('loads its own stylesheet before mounting the popup', () => {
    const source = readFileSync(new URL('../src/popup/popup.tsx', import.meta.url), 'utf8')
    const styleInit = source.indexOf('styleElement.textContent = popupStyles')
    const mount = source.indexOf("createRoot(document.getElementById('root')")

    expect(source).toContain("import { popupStyles } from './popupStyles.ts'")
    expect(styleInit).toBeGreaterThanOrEqual(0)
    expect(mount).toBeGreaterThan(styleInit)
  })
})
