import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Status, { PARTLY_CHECKED_WORD, QUIET_ONLY_LINE, QUIET_ONLY_WORD } from '../src/routes/public/Status'

vi.mock('../src/lib/apiClient', async importOriginal => ({
  ...await importOriginal<typeof import('../src/lib/apiClient')>(),
  getBackendUrl: () => 'https://api.streampulse.stream',
}))
vi.mock('../src/lib/portalRelease', () => ({ portalReleaseShort: () => 'v1.2.3' }))

const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})

/** The three plain rows, by name, with the word each shows. */
function rows() {
  const all = [...document.querySelectorAll('.status-row')]
  return Object.fromEntries(all.map(row => [
    row.querySelector('.status-row__label')!.textContent!,
    row.querySelector('.status-row__state')!.textContent!,
  ]))
}
/** The verdict's one word (board site-pages-30nov, Status ★A). */
const overall = () => screen.getByTestId('status-overall').querySelector('.status-verdict__word')!.textContent
const verdictLine = () => screen.getByTestId('status-overall').querySelector('.status-verdict__text p')?.textContent
const verdictTone = () => screen.getByTestId('status-overall').getAttribute('data-tone')

describe('public Status', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('shows the rows at once while checking, with the probe line where "Checked" goes', async () => {
    let answer: (value: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn()
      .mockReturnValueOnce(new Promise<Response>(resolve => { answer = resolve }))
      .mockResolvedValueOnce(response({ ok: true })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    expect(overall()).toBe('Checking systems…')
    expect(rows()).toEqual({ 'Website': 'Checking…', 'Live chat tracking': 'Checking…', 'Twitch panel data': 'Checking…' })
    // Nothing between the verdict and the rows that could collapse when the checks answer.
    const list = document.querySelector('.status-rows')!
    expect(list.previousElementSibling!.tagName).toBe('HEADER')
    const probing = screen.getByTestId('status-probing')
    expect(probing.textContent).toBe('Probing StreamPulse services…')
    const place = probing.parentElement!
    expect(place.className).toBe('status-verdict__check')
    expect(screen.queryByTestId('status-checked')).toBeNull()
    // The button is there from the start, marked busy, so focus never has to move.
    expect(screen.getByRole('button', { name: 'Checking…' }).getAttribute('aria-disabled')).toBe('true')

    answer(response({ status: 'operational', components: { api: 'operational', corpus: 'operational', coverage: 'operational' } }))
    const checked = await screen.findByTestId('status-checked')
    // The Checked line takes the probe line's place, in the same type and spacing.
    expect(screen.queryByTestId('status-probing')).toBeNull()
    expect(checked.parentElement!.className).toBe('status-verdict__check')
    expect(checked.className).toBe(probing.className)
    expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy()
    expect(rows()).toEqual({ 'Website': 'Working', 'Live chat tracking': 'Working', 'Twitch panel data': 'Working' })
  })

  it('shows three plain rows, each Working, Slow or Down, and when it was checked', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'operational', components: { api: 'operational', corpus: 'degraded', coverage: 'operational' } }))
      .mockResolvedValueOnce(response({ ok: true, version: '0.2.41' })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe(QUIET_ONLY_WORD))
    expect(verdictLine()).toBe(QUIET_ONLY_LINE)
    expect(rows()).toEqual({ 'Website': 'Working', 'Live chat tracking': 'Slow', 'Twitch panel data': 'Working' })
    expect(screen.getByTestId('status-checked').textContent).toMatch(/^Checked \d{1,2}:\d{2}/)
    // No operator words on the page itself.
    const page = screen.getByTestId('status-page').cloneNode(true) as HTMLElement
    page.querySelector('[data-testid="status-details"]')?.remove()
    expect(page.textContent).not.toMatch(/IRC|Coverage Engine|Extension Ingest|Hosted API|Telemetry|Provenance|Operational|rollups|heatmaps/i)
  })

  it('reads only-coverage-behind as running and neutral, and keeps amber when the API or panel is behind', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'degraded', degraded: true, components: { api: 'operational', corpus: 'operational', coverage: 'degraded' } }))
      .mockResolvedValueOnce(response({ ok: true })))
    const quiet = render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe(QUIET_ONLY_WORD))
    expect(verdictLine()).toBe(QUIET_ONLY_LINE)
    expect(verdictTone()).toBe('unknown')
    quiet.unmount()

    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'degraded', components: { api: 'degraded', corpus: 'degraded', coverage: 'operational' } }))
      .mockResolvedValueOnce(response({ ok: true })))
    const api = render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Slow'))
    expect(verdictTone()).toBe('slow')
    api.unmount()

    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'operational', components: { api: 'operational', corpus: 'degraded', coverage: 'operational' } }))
      .mockResolvedValueOnce(response({ ok: false })))
    const panel = render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Slow'))
    panel.unmount()

    // a top-level "down" is never softened into the quiet line, even when only coverage names a fault
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'down', components: { api: 'operational', corpus: 'operational', coverage: 'degraded' } }))
      .mockResolvedValueOnce(response({ ok: true })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Slow'))
    expect(verdictTone()).toBe('slow')
  })

  it('reads a failing component as Down and a failing extension probe as a Down panel', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'operational', components: { api: 'operational', corpus: 'down', coverage: 'operational' } }))
      .mockResolvedValueOnce(response({}, 503)))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Down'))
    expect(rows()).toEqual({ 'Website': 'Working', 'Live chat tracking': 'Down', 'Twitch panel data': 'Down' })
  })

  it('reads a network failure as "Couldn\'t check", never Down, and offers Check again', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await screen.findByRole('button', { name: 'Check again' })
    expect(Object.values(rows())).toEqual(['Couldn\'t check', 'Couldn\'t check', 'Couldn\'t check'])
    expect(document.body.textContent).not.toMatch(/\bDown\b/)
  })

  it('says once, in plain words, that the service answered with an error, and never calls the website itself down', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response({}, 500))))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Down'))
    expect(rows()).toEqual({ 'Website': 'Couldn\'t check', 'Live chat tracking': 'Down', 'Twitch panel data': 'Down' })
    expect(screen.getByRole('alert').textContent).toBe('StreamPulse answered with an error. Try again in a minute.')
    expect(verdictLine()).toBeUndefined()
  })

  it('reads "too many requests" as "Couldn\'t check", not an outage', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response({}, 429))))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await screen.findByRole('button', { name: 'Check again' })
    expect(overall()).toBe('Couldn\'t check')
    expect(Object.values(rows())).toEqual(['Couldn\'t check', 'Couldn\'t check', 'Couldn\'t check'])
    expect(screen.getByRole('alert').textContent).toBe('We couldn’t check right now. Try again in a minute.')
    expect(document.body.textContent).not.toMatch(/\bDown\b/)
  })

  it('keeps keyboard focus on Check again through a re-check, and ignores presses while it runs', async () => {
    const answers: Array<(value: Response) => void> = []
    const fetch = vi.fn(() => new Promise<Response>(resolve => { answers.push(resolve) }))
    vi.stubGlobal('fetch', fetch)
    render(<MemoryRouter><Status /></MemoryRouter>)
    answers.splice(0).forEach(answer => answer(response({ status: 'operational', ok: true })))
    const button = await screen.findByRole('button', { name: 'Check again' })
    button.focus()
    button.click()
    await waitFor(() => expect(button.textContent).toBe('Checking…'))
    expect(document.activeElement).toBe(button)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    const asked = fetch.mock.calls.length
    button.click()
    expect(fetch.mock.calls.length).toBe(asked)
    answers.splice(0).forEach(answer => answer(response({ status: 'operational', ok: true })))
    await waitFor(() => expect(button.textContent).toBe('Check again'))
    expect(document.activeElement).toBe(button)
    expect(button.hasAttribute('aria-disabled')).toBe(false)
  })

  it('keeps a reported "down" as Down when only the panel check could not run', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'down', components: { api: 'operational', corpus: 'operational', coverage: 'degraded' } }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch')))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Down'))
    expect(verdictTone()).toBe('down')
  })

  it('never reads a panel as working while its coverage is unknown', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'operational', components: { api: 'operational', corpus: 'operational' } }))
      .mockResolvedValueOnce(response({ ok: true })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(screen.getByTestId('status-checked')).toBeTruthy())
    expect(rows()).toEqual({ 'Website': 'Working', 'Live chat tracking': 'Working', 'Twitch panel data': 'Unknown' })
    expect(overall()).toBe(PARTLY_CHECKED_WORD)
    expect(verdictLine()).toBe('No answer yet for Twitch panel data.')
    expect(verdictTone()).toBe('unknown')
  })

  it('never says Working over rows that gave no answer, and names them', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'operational' }))
      .mockResolvedValueOnce(response({ ok: true })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(screen.getByTestId('status-checked')).toBeTruthy())
    expect(rows()).toEqual({ 'Website': 'Unknown', 'Live chat tracking': 'Unknown', 'Twitch panel data': 'Unknown' })
    expect(overall()).toBe(PARTLY_CHECKED_WORD)
    expect(verdictLine()).toBe('No answer yet for Website, Live chat tracking and Twitch panel data.')
  })

  it('keeps a known failure as the headline when another part gave no answer', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'operational', components: { api: 'down', corpus: 'operational' } }))
      .mockResolvedValueOnce(response({ ok: true })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(screen.getByTestId('status-checked')).toBeTruthy())
    expect(overall()).toBe('Down')
    expect(verdictTone()).toBe('down')
  })

  it('shows the build and provenance facts in a panel under the rows, not behind a toggle', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'up', updatedAt: '2026-08-01T12:00:00Z' }))
      .mockResolvedValueOnce(response({ ok: true, version: '0.2.41' })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(screen.getByTestId('status-checked')).toBeTruthy())
    const details = screen.getByTestId('status-details')
    expect(details.tagName).toBe('SECTION')
    expect(details.closest('details')).toBeNull()
    expect(within(details).getByText('Website build')).toBeTruthy()
    expect(within(details).getByText('v1.2.3')).toBeTruthy()
    expect(within(details).getByText('api.streampulse.stream · v0.2.41')).toBeTruthy()
    expect(screen.getByText('Public status does not expose fleet counts or packet loss')).toBeTruthy()
  })

  it('keeps an active incident in view, outside the details panel', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'degraded', incident: 'Chat tracking is catching up.' }))
      .mockResolvedValueOnce(response({ ok: true })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    const incident = await screen.findByText(/Chat tracking is catching up/)
    expect(incident.closest('[data-testid="status-details"]')).toBeNull()
  })

  it.each(['0001-01-01T00:00:00Z', '2099-01-01T00:00:00Z'])('rejects untrustworthy data-as-of %s', async (updatedAt) => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'up', updatedAt, components: { api: 'up', corpus: 'healthy', coverage: 'operational' } }))
      .mockResolvedValueOnce(response({ ok: true })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Working'))
    expect(screen.getByText('Unknown', { selector: 'dd' })).toBeTruthy()
  })

  it('keeps unavailable components unknown and normalizes API/version vocabulary', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'operational', api: 'up', degraded: false, updatedAt: 'bad-date' }))
      .mockResolvedValueOnce(response({ ok: true, version: 'vv0.2.41' })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    // The API answered; chat tracking and coverage did not, so the headline doesn't speak for them.
    await waitFor(() => expect(overall()).toBe(PARTLY_CHECKED_WORD))
    expect(rows()).toEqual({ 'Website': 'Working', 'Live chat tracking': 'Unknown', 'Twitch panel data': 'Unknown' })
    expect(screen.getByText('api.streampulse.stream · v0.2.41')).toBeTruthy()
    expect(screen.getAllByText('Unknown').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Public status does not expose fleet counts or packet loss')).toBeTruthy()
    expect(screen.queryByText(/500\/500|0% packet loss/i)).toBeNull()
    expect(screen.getByText('Unknown', { selector: 'dd' })).toBeTruthy()
  })

  it('preserves partial probe success instead of fabricating healthy defaults', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({}, 503))
      .mockResolvedValueOnce(response({ ok: true, version: '0.2.41' })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Down'))
    expect(screen.getByText('api.streampulse.stream · v0.2.41')).toBeTruthy()
    expect(screen.getAllByText('Down').length).toBeGreaterThan(0)
    expect(screen.queryByText('Just now')).toBeNull()
  })

  it('does not report working when the extension probe fails despite a healthy public summary', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ status: 'up' })).mockResolvedValueOnce(response({}, 503)))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Down'))
    expect(screen.queryByText('Working')).toBeNull()
    expect(screen.queryByText(/Services Operational|All Systems Operational/)).toBeNull()
  })

  it('keeps source time distinct from browser completion time', async () => {
    const source = '2026-08-01T12:00:00Z'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ status: 'up', components: { api: 'up', corpus: 'healthy', coverage: 'operational' }, updatedAt: source })).mockResolvedValueOnce(response({ ok: true })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Working'))
    const valueFor = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent
    expect(valueFor('Data as of')).toBe(new Date(source).toLocaleString())
    const checked = valueFor('Checked at')!
    expect(checked).not.toBe(valueFor('Data as of'))
    expect(Math.abs(Date.now() - new Date(checked).getTime())).toBeLessThan(5000)
  })

  it.each([{ v: 1 }, 2])('stays readable when the incident or API version has the wrong type (version %o)', async (version) => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ status: 'up', components: { api: 'up', corpus: 'healthy', coverage: 'operational' }, incident: { hostile: true } }))
      .mockResolvedValueOnce(response({ ok: true, version })))
    render(<MemoryRouter><Status /></MemoryRouter>)
    await waitFor(() => expect(overall()).toBe('Working'))
    expect(screen.getByText('api.streampulse.stream · Unknown')).toBeTruthy()
    expect(screen.queryByText(/Active incident/)).toBeNull()
  })
})
