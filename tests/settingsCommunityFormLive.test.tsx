// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StreamPulsePage } from '../src/options/settingsPage.tsx'
import { resetSupporterAppearanceForTests } from '../src/ui/useSupporterAppearance.ts'
import { described } from './helpers/pageRows.tsx'

// The separate portal form flag must not change the native submission promise.
vi.mock('../src/shared/feedbackPolicy.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/shared/feedbackPolicy.ts')>(),
  FEEDBACK_FORM_LIVE: true,
}))

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: true })),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let unmount: (() => void) | null = null

beforeEach(() => {
  resetSupporterAppearanceForTests()
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test-extension',
      getURL: (path: string) => path,
      getManifest: () => ({ version: '0.2.2' }),
      sendMessage: vi.fn(async (message: { type: string }) => message.type === 'SUPPORTER_APPEARANCE'
        ? { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 }
        : undefined),
      onMessage: { addListener() {}, removeListener() {} },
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
  vi.unstubAllGlobals()
  delete (window as { matchMedia?: unknown }).matchMedia
  document.body.replaceChildren()
})

describe('with the separate portal form on', () => {
  it('keeps the native form and its neutral wording', async () => {
    window.history.replaceState(null, '', '/options/index.html#updates')
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => root.render(<StreamPulsePage />))
    for (let k = 0; k < 4; k++) await act(async () => { await Promise.resolve() })
    unmount = () => { act(() => root.unmount()); host.remove() }

    const feedback = host.querySelector<HTMLButtonElement>('.pulse-sw-page button[data-sw-row="feedback"]')!
    expect(feedback.getAttribute('aria-label')).toBe('Send feedback')
    expect(feedback.textContent).toContain('Ideas or problems')
    // Discord stays a public link row either way.
    expect(described(host.querySelector<HTMLAnchorElement>('.pulse-sw-page a[data-sw-row="discord"]')!)).toBe('Public server')
  })
})
