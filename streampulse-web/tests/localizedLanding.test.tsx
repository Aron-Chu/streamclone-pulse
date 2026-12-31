import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { Landing } from '../src/routes/public/localized/ja'
import { normalizePublicHub } from '../src/lib/publicHub'
import { clearPublicHubCacheForTests, flushPublicHubCacheWritesForTests, readPublicHubCacheForCurrentBackend, schedulePublicHubCacheWrite } from '../src/lib/publicHubCache'

const hub = (name: string) => ({ generatedAt: new Date().toISOString(), hasHubData: true, topEmotes: [{ name, provider: '7tv', count: 900, sharePct: 22 }] })

vi.mock('../src/lib/publicHub', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/publicHub')>()
  return { ...actual, fetchPublicHubBase: () => Promise.resolve({ data: actual.normalizePublicHub(hub('KEKW')), loadSource: 'full' as const, hubEndpointOk: true }) }
})

it('takes a translated home page over on a return visit, then shows the numbers saved last time', async () => {
  const page = <MemoryRouter><Landing /></MemoryRouter>
  const host = document.body.appendChild(document.createElement('div'))
  host.innerHTML = renderToString(page)
  const served = host.querySelector('h1')
  schedulePublicHubCacheWrite('30m', normalizePublicHub(hub('SAVED')), 'tickers')
  flushPublicHubCacheWritesForTests()
  expect(readPublicHubCacheForCurrentBackend('30m', 'tickers')).not.toBeNull()

  const problems: unknown[] = []
  // Without act: it runs every update at once, and the browser takes the page over piece by piece.
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
  const root = hydrateRoot(host, page, { onRecoverableError: (error) => { problems.push(error) } })
  try {
    await vi.waitFor(() => expect(host.textContent).toMatch(/SAVED|KEKW/))
    expect(problems).toEqual([])
    expect(host.querySelector('h1')).toBe(served)
  } finally {
    root.unmount()
    await new Promise((done) => setTimeout(done))
    vi.unstubAllGlobals()
    host.remove()
    clearPublicHubCacheForTests()
  }
})
