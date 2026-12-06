// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StreamPulsePage } from '../src/options/settingsPage.tsx'
import { STATUS_URL } from '../src/shared/siteUrls.ts'
import { BUTTON_RESULT_MS } from '../src/ui/buttonSet.ts'
import { resetSupporterAppearanceForTests } from '../src/ui/useSupporterAppearance.ts'

/**
 * The StreamPulse page's title bar, the settings window's: a status line that
 * says whether StreamPulse answers, a Status link when it does not, and a quiet
 * Test button that is busy while it asks and says "Connected" for a moment.
 */
type HealthAnswer = { type: 'HEALTH'; ok: boolean; viewerSampling?: object } | { ok: false; error: string }
let answers: Array<HealthAnswer | Promise<HealthAnswer>> = []
const health = vi.fn(async () => answers.length > 1 ? answers.shift()! : answers[0])

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async ({ type }: { type: string }) => type === 'HEALTH' ? health() : { ok: true }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const sampling = { enabled: true, lastResult: 'ok', consecutiveFailures: 0, lastSampleAt: '2026-11-28T00:00:00Z', streamsWritten: 3, lastSampleAgeSeconds: 4 }
let unmount: (() => void) | null = null
let host: HTMLElement

async function mountPage() {
  window.history.replaceState(null, '', '/options/index.html#pulse')
  host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<StreamPulsePage />))
  for (let k = 0; k < 4; k++) await act(async () => { await Promise.resolve() })
  unmount = () => { act(() => root.unmount()); host.remove() }
  return host.querySelector<HTMLElement>('.pulse-sw[data-sw-surface="page"] .pulse-sw-bar')!
}

const testButton = (bar: HTMLElement) => [...bar.querySelectorAll('button')].find(button => button.classList.contains('pulse-quiet-btn'))!

beforeEach(() => {
  resetSupporterAppearanceForTests()
  health.mockClear()
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test-extension',
      getURL: (path: string) => path,
      getManifest: () => ({ version: '0.2.2' }),
      sendMessage: vi.fn(async (message: { type: string }) => message.type === 'SUPPORTER_APPEARANCE'
        ? { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 }
        : undefined),
    },
    storage: {
      sync: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      session: { get: vi.fn(async () => ({})), remove: vi.fn(async () => {}) },
      onChanged: { addListener() {}, removeListener() {} },
    },
  })
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
})

afterEach(() => {
  unmount?.()
  unmount = null
  answers = []
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete (window as { matchMedia?: unknown }).matchMedia
  document.body.replaceChildren()
})

describe('the StreamPulse page title bar', () => {
  it('says Connected to StreamPulse, with no Status link, when StreamPulse answers', async () => {
    answers = [{ type: 'HEALTH', ok: true, viewerSampling: sampling }]
    const bar = await mountPage()
    expect(bar.querySelector('h1')?.textContent).toBe('StreamPulse settings')
    const line = bar.querySelector('[role="status"]')!
    expect(line.textContent).toBe('Connected to StreamPulse')
    expect(line.getAttribute('data-api-status')).toBe('connected')
    expect(bar.querySelector('a')).toBeNull()
    expect(testButton(bar).textContent).toBe('Test')
    expect(testButton(bar).getAttribute('aria-label')).toBe('Test connection')
    // The page is not a window over Twitch: nothing to close.
    expect(bar.querySelector('[aria-label="Close settings"]')).toBeNull()
  })

  it('says Can’t reach StreamPulse and links the status page in a new tab when it does not answer', async () => {
    answers = [{ type: 'HEALTH', ok: false }]
    const bar = await mountPage()
    expect(bar.querySelector('[role="status"]')?.textContent).toBe('Can’t reach StreamPulse')
    expect(bar.querySelector('[data-api-status]')?.getAttribute('data-api-status')).toBe('unreachable')
    const status = bar.querySelector('a')!
    expect(status.firstChild?.textContent).toBe('Status')
    expect(status.getAttribute('href')).toBe(STATUS_URL)
    expect(status.getAttribute('target')).toBe('_blank')
    expect(status.getAttribute('rel')).toBe('noopener noreferrer')
    expect(status.querySelector('.pulse-sw-sr')?.textContent).toBe(' (opens in a new tab)')
  })

  it('offers Reload page in Test’s place when the extension itself is disconnected, and keeps the sections', async () => {
    answers = [{ ok: false, error: 'disconnected' }]
    const bar = await mountPage()
    const line = bar.querySelector('[role="status"]')!
    expect(line.textContent).toBe('Extension disconnected')
    expect(bar.querySelector('a')).toBeNull()
    // No Test while disconnected; it could never pass.
    expect([...bar.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Reload page'])
    expect(bar.querySelector('[data-sw-reload]')?.getAttribute('aria-describedby')).toBe(line.id)
    // Account & Supporter and My Moments still work on this device, so the page keeps its sections.
    expect(host.querySelector('.pulse-sw-body [role="tablist"]')).not.toBeNull()
    expect(host.querySelector('.pulse-sw-gone')).toBeNull()
  })

  it('makes Test busy while it asks, then shows Connected with a tick for a moment', async () => {
    answers = [{ type: 'HEALTH', ok: true, viewerSampling: sampling }]
    const bar = await mountPage()
    let answer!: (value: HealthAnswer) => void
    answers = [new Promise<HealthAnswer>(resolve => { answer = resolve }), { type: 'HEALTH', ok: true, viewerSampling: sampling }]
    vi.useFakeTimers()
    await act(async () => { testButton(bar).click() })
    expect(testButton(bar).getAttribute('aria-busy')).toBe('true')
    // A second press while it asks does not ask twice.
    await act(async () => { testButton(bar).click() })
    expect(health).toHaveBeenCalledTimes(2)
    await act(async () => { answer({ type: 'HEALTH', ok: true, viewerSampling: sampling }) })
    expect(testButton(bar).hasAttribute('aria-busy')).toBe(false)
    expect(testButton(bar).textContent).toBe('Connected')
    expect(testButton(bar).querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    await act(async () => { vi.advanceTimersByTime(BUTTON_RESULT_MS) })
    expect(testButton(bar).textContent).toBe('Test')
  })
})
