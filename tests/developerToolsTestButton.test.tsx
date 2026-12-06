// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** When the extension is reloaded under the settings page, its storage is gone: Test & Apply must say so and free the button. */

let gone = false
vi.mock('../src/shared/storage.ts', async original => {
  const real = await original<typeof import('../src/shared/storage.ts')>()
  const lost = () => Promise.reject(new Error('Extension context invalidated.'))
  return {
    ...real,
    getBackendUrl: vi.fn(() => gone ? lost() : Promise.resolve(real.DEFAULT_BACKEND_URL)),
    getPollIntervalMs: vi.fn(() => gone ? lost() : Promise.resolve(real.DEFAULT_POLL_INTERVAL_MS)),
    setBackendUrl: vi.fn(() => gone ? lost() : Promise.resolve()),
    setPollIntervalMs: vi.fn(() => gone ? lost() : Promise.resolve()),
  }
})

const cleanups: Array<() => void> = []
afterEach(() => {
  cleanups.splice(0).forEach(cleanup => cleanup())
  vi.unstubAllGlobals()
  gone = false
})

it('Test & Apply after the extension was reloaded asks for a page reload and frees the button', async () => {
  vi.stubGlobal('chrome', {
    runtime: { sendMessage: vi.fn(async () => undefined) },
    tabs: { create: vi.fn() },
    storage: {
      local: { set: vi.fn(), get: vi.fn(async () => ({})) },
      sync: { set: vi.fn(), get: vi.fn(async () => ({})) },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  })
  const unhandled = vi.fn()
  process.on('unhandledRejection', unhandled)
  cleanups.push(() => { process.off('unhandledRejection', unhandled) })

  const { DeveloperTools } = await import('../src/options/DeveloperTools.tsx')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<DeveloperTools />))
  cleanups.push(() => { act(() => root.unmount()); host.remove() })

  gone = true
  const button = () => [...host.querySelectorAll('button')].find(candidate => /^(Test & Apply|Testing…)$/.test(candidate.textContent ?? ''))
  await act(async () => { button()?.click() })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })

  expect(button()?.textContent).toBe('Test & Apply')
  expect(button()?.disabled).toBe(false)
  expect(host.textContent).toContain('Test failed. Reload this page and try again.')
  expect(unhandled).not.toHaveBeenCalled()
})
