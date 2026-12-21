import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { lazy, Suspense, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The console's code sets up its API once both of its imports have loaded (a mocked module's factory
// runs once per file, so the setup is what counts): an expired reviewed recap must not load it at all.
const { request, loads } = vi.hoisted(() => ({ request: vi.fn(), loads: { api: 0 } }))

vi.mock('../src/generated/recap-page-metadata.json', () => ({ default: {
  '/analytics/fixturechan': { title: 'Fixture channel stats', description: 'Synthetic reviewed channel metadata.', canonicalPath: '/analytics/fixturechan', robots: 'index,follow' },
  '/analytics/fixturechan/123': { title: 'Fixture recap', description: 'Synthetic reviewed summary metadata.', canonicalPath: '/analytics/fixturechan/123', robots: 'index,follow' },
} }))
vi.mock('../src/lib/apiClient', () => ({ apiClient: request }))
vi.mock('@streampulse/analytics-console', () => ({ AnalyticsConsole: () => <div data-testid="analytics-console">console</div> }))
vi.mock('../src/lib/streamcloneAnalytics', () => ({
  setupStreamcloneAnalyticsApi: () => { loads.api += 1 },
  usesLocalAnalyticsBackend: () => false,
}))
vi.mock('../src/ui/components/analytics/HubBackendSourceBanner', () => ({ HubBackendSourceBanner: () => null }))
vi.mock('../src/ui/components/analytics/AnalyticsFigmaShell', () => ({
  AnalyticsFigmaShell: ({ children }: { children: ReactNode }) => <div data-testid="figma-shell">{children}</div>,
}))

const RECAP = '/analytics/fixturechan/123'
const STREAM_READ = '/v1/portal/analytics/streams/123'
const EXPIRED = 'Live data expired: this stream’s timeline is no longer available. The reviewed summary above was saved before the data expired.'
/** The expired notice: the site's warning notice holding EXPIRED (its lead-in is bold, so the text spans elements). */
const isExpiredNotice = (_: string, element: Element | null) => element?.matches('p.alert.alert-warning') === true && element.textContent === EXPIRED

/** The prerendered recap document's summary template (only those documents carry one). */
function template(path = RECAP) {
  const element = document.createElement('template')
  element.id = 'reviewed-recap-summary'
  element.dataset.canonicalPath = path
  element.innerHTML = '<article><h1>Reviewed synthetic reaction summary</h1></article>'
  document.body.appendChild(element)
}

/** The view as the channel page mounts it: its own module loaded fresh, under the page's Suspense,
 * inside the app's boot copy of the summary as main.tsx mounts it. */
async function renderView(path = RECAP) {
  const { default: ConsoleChannelView } = await import('../src/routes/analytics/ConsoleChannelView')
  const { ReviewedRecapBoot } = await import('../src/ui/ReviewedRecapSummary')
  const page = <Suspense fallback={<p>Loading the page</p>}><ConsoleChannelView /></Suspense>
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ReviewedRecapBoot>
        <Routes>
          <Route path="/analytics/:login" element={page} />
          <Route path="/analytics/:login/:streamId" element={page} />
        </Routes>
      </ReviewedRecapBoot>
    </MemoryRouter>,
  )
}
const summaries = () => screen.queryAllByRole('heading', { name: 'Reviewed synthetic reaction summary' })
const streamReads = () => request.mock.calls.filter(([url]) => url === STREAM_READ)

beforeEach(() => {
  vi.resetModules()
  request.mockReset()
  loads.api = 0
})
afterEach(() => {
  cleanup()
  document.getElementById('reviewed-recap-summary')?.remove()
  document.getElementById('root')?.remove()
})

describe('ConsoleChannelView on a reviewed recap page', () => {
  it('shows the expired notice without loading the console when the stream has no live data', async () => {
    template()
    request.mockRejectedValue({ kind: 'bad_request', message: 'stream_not_found', status: 404 })
    await renderView()
    // The site's notice style (Help, Status), not a bare line.
    expect(await screen.findByText(isExpiredNotice)).toBeTruthy()
    expect(streamReads()).toHaveLength(1)
    // Give a stray load the chance to show itself.
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(loads.api).toBe(0)
    expect(screen.queryByTestId('analytics-console')).toBeNull()
  })

  it('mounts the full console when the stream still has live data', async () => {
    template()
    request.mockResolvedValue({ data: { stream: { streamId: '123', login: 'fixturechan' } }, status: 200 })
    const { container } = await renderView()
    expect(container.querySelector('.sc-analytics-console [data-analytics-route-skeleton]')).toBeTruthy()
    expect(await screen.findByTestId('analytics-console')).toBeTruthy()
    expect(screen.queryByText(isExpiredNotice)).toBeNull()
    expect(streamReads()).toHaveLength(1)
    expect(loads.api).toBe(1)
  })

  it('shows the back link and then the summary at once, while only the console waits for the check', async () => {
    template()
    let answer: (value: unknown) => void = () => {}
    request.mockReturnValue(new Promise(resolve => { answer = resolve }))
    const { container } = await renderView()
    const order = () => [...(container.querySelector('main')?.children ?? [])]
      .map(el => el.matches('nav.broadcast-return') ? 'back' : el.matches('[data-reviewed-recap-mounted]') ? 'summary' : el.matches('.sc-analytics-console') ? 'console' : 'other')
      .filter(part => part !== 'other')
    // While the page asks whether live data still exists, the page is laid out and the console's place loads.
    expect(screen.queryByText('Loading the page')).toBeNull()
    expect(order()).toEqual(['back', 'summary', 'console'])
    expect(summaries()).toHaveLength(1)
    expect(container.querySelector('.sc-analytics-console [data-analytics-route-skeleton]')).toBeTruthy()
    answer({ data: { stream: { streamId: '123', login: 'fixturechan' } }, status: 200 })
    expect(await screen.findByTestId('analytics-console')).toBeTruthy()
    expect(summaries()).toHaveLength(1)
    expect(order()).toEqual(['back', 'summary', 'console'])
  })

  it('keeps the summary on screen while the page code loads, then hands it to the page', async () => {
    template()
    const { ReviewedRecapBoot, PlacedReviewedRecapSummary } = await import('../src/ui/ReviewedRecapSummary')
    let arrive: () => void = () => {}
    const arrived = new Promise<void>(resolve => { arrive = resolve })
    const Page = lazy(() => arrived.then(() => ({ default: () => <main><nav>back</nav><PlacedReviewedRecapSummary /></main> })))
    const { container } = render(
      <MemoryRouter initialEntries={[RECAP]}>
        <ReviewedRecapBoot><Suspense fallback={<p>Loading the page</p>}><Page /></Suspense></ReviewedRecapBoot>
      </MemoryRouter>,
    )
    // The boot copy stands in for the page, as the prerendered document did.
    expect(screen.getByText('Loading the page')).toBeTruthy()
    expect(summaries()).toHaveLength(1)
    expect(container.querySelector('main')).toBeNull()
    arrive()
    await waitFor(() => expect(container.querySelector('main [data-reviewed-recap-mounted]')).toBeTruthy())
    expect(summaries()).toHaveLength(1)
  })

  it('keeps the summary the document was served with on screen while the app starts, instead of drawing it again', async () => {
    // The document as served: the summary in #root, the template empty until main.tsx fills it.
    const root = document.createElement('div')
    root.id = 'root'
    root.setAttribute('data-prerendered', '')
    root.innerHTML = '<article data-recap-summary><h1>Reviewed synthetic reaction summary</h1><a href="/recaps">All recaps</a></article>'
    document.body.appendChild(root)
    const element = document.createElement('template')
    element.id = 'reviewed-recap-summary'
    element.dataset.canonicalPath = RECAP
    document.body.appendChild(element)
    const served = root.querySelector('article')
    const link = root.querySelector('a')!
    link.focus()
    const { keepPrerenderedRecapSummary } = await import('../src/ui/reviewedRecapTemplate')
    keepPrerenderedRecapSummary(root)
    const { ReviewedRecapBoot } = await import('../src/ui/ReviewedRecapSummary')
    const never = new Promise<never>(() => {})
    const Page = lazy(() => never)
    // React empties #root on its first render, as in main.tsx; the boot copy puts the same node back.
    render(
      <MemoryRouter initialEntries={[RECAP]}>
        <ReviewedRecapBoot><Suspense fallback={<p>Loading the page</p>}><Page /></Suspense></ReviewedRecapBoot>
      </MemoryRouter>,
      { container: root },
    )
    expect(root.querySelector('[data-reviewed-recap-mounted] > div > article')).toBe(served)
    expect(document.activeElement).toBe(link)
    expect(summaries()).toHaveLength(1)
    expect(screen.getByText('Loading the page')).toBeTruthy()
  })

  it('hands the page that same served summary when it places it under its header, so it is never drawn anew', async () => {
    const root = document.createElement('div')
    root.id = 'root'
    root.setAttribute('data-prerendered', '')
    root.innerHTML = '<article data-recap-summary><h1>Reviewed synthetic reaction summary</h1><a href="/recaps">All recaps</a></article>'
    document.body.appendChild(root)
    const element = document.createElement('template')
    element.id = 'reviewed-recap-summary'
    element.dataset.canonicalPath = RECAP
    document.body.appendChild(element)
    const served = root.querySelector('article')
    const link = root.querySelector('a')!
    link.focus()
    const { keepPrerenderedRecapSummary } = await import('../src/ui/reviewedRecapTemplate')
    keepPrerenderedRecapSummary(root)
    const { ReviewedRecapBoot, PlacedReviewedRecapSummary } = await import('../src/ui/ReviewedRecapSummary')
    let arrive: () => void = () => {}
    const arrived = new Promise<void>(resolve => { arrive = resolve })
    const Page = lazy(() => arrived.then(() => ({ default: () => <main><nav>back</nav><PlacedReviewedRecapSummary /></main> })))
    render(
      <MemoryRouter initialEntries={[RECAP]}>
        <ReviewedRecapBoot><Suspense fallback={<p>Loading the page</p>}><Page /></Suspense></ReviewedRecapBoot>
      </MemoryRouter>,
      { container: root },
    )
    expect(root.querySelector('[data-reviewed-recap-mounted] > div > article')).toBe(served)
    expect(document.activeElement).toBe(link)
    arrive()
    await waitFor(() => expect(root.querySelector('main [data-reviewed-recap-mounted] > div > article')).toBe(served))
    expect(document.activeElement).toBe(link)
    // The boot copy has stepped aside: one summary, under the page's header.
    expect(root.querySelectorAll('[data-reviewed-recap-mounted]')).toHaveLength(1)
    expect(summaries()).toHaveLength(1)
  })

  it.each([
    ['a server error', { kind: 'server', message: 'unavailable', status: 503 }],
    ['no answer', { kind: 'unreachable', message: 'Network error', status: 0 }],
  ])('mounts the console after %s, so its own error and retry show', async (_name, failure) => {
    template()
    request.mockRejectedValue(failure)
    await renderView()
    expect(await screen.findByTestId('analytics-console')).toBeTruthy()
    expect(screen.queryByText(isExpiredNotice)).toBeNull()
  })
})

describe('ConsoleChannelView on a reviewed channel stats page', () => {
  it('shows the summary alone: no back link, no console, so nothing moves the visitor to a stream', async () => {
    template('/analytics/fixturechan')
    const { container } = await renderView('/analytics/fixturechan')
    expect(summaries()).toHaveLength(1)
    expect(container.querySelector('main [data-reviewed-recap-mounted]')).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: 'Broadcast navigation' })).toBeNull()
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(screen.queryByTestId('analytics-console')).toBeNull()
    expect(loads.api).toBe(0)
    expect(request).not.toHaveBeenCalled()
  })

  it('mounts the console as before on an in-app visit, which carries no summary', async () => {
    await renderView('/analytics/fixturechan')
    expect(await screen.findByTestId('analytics-console')).toBeTruthy()
    expect(summaries()).toHaveLength(0)
  })
})

describe('ConsoleChannelView elsewhere', () => {
  it('starts the console code with its own, and asks nothing first, on an in-app visit to the same page', async () => {
    await renderView()
    expect(await screen.findByTestId('analytics-console')).toBeTruthy()
    expect(request).not.toHaveBeenCalled()
    expect(loads.api).toBe(1)
  })

  it('asks nothing first on a page whose template is another page’s', async () => {
    template('/analytics/someoneelse/123')
    await renderView()
    expect(await screen.findByTestId('analytics-console')).toBeTruthy()
    expect(request).not.toHaveBeenCalled()
  })
})
