import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AnalyticsMomentsPage from '../src/routes/analytics/AnalyticsMomentsPage'
import * as minuteWindow from '../src/lib/momentMinuteWindow'
import { fromHubMoment } from '../src/lib/discoveryMoments'
import { toggleSavedMoment } from '../src/lib/savedDiscoveryMoments'
import { MomentRow } from '../src/ui/components/moments/MomentRow'
import { formatLiftWords } from '@streampulse/pulse-core'

vi.mock('../src/hooks/useMomentProfiles', () => ({ useMomentProfiles: (rows: unknown) => rows }))
vi.mock('../src/ui/components/analytics/AnalyticsFigmaShell', () => ({ AnalyticsFigmaShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
const { hub, row } = vi.hoisted(() => {
  const at = Date.now() - 60_000
  const row = (login: string, streamId: string, offsetSeconds: number, label: string, category: string, minutesAgo: number) => ({
    login, displayName: login, streamId, offsetSeconds, label, kind: 'chat_spike', chatPerMin: 200, emotesPerMin: 40, category, at: at - minutesAgo * 60_000, score: 80,
  })
  return { row, hub: {
    data: { generatedAt: new Date().toISOString(), livePulseMoments: [row('xqc', 's1', 660, 'Chat spike', 'Just Chatting', 0), row('sodapoppin', 's2', 840, 'Emote spike', 'Minecraft', 5)] } as { generatedAt: string; livePulseMoments: ReturnType<typeof row>[] },
    loading: false, refreshing: false, error: null as string | null, loadSource: 'network', hubEndpointOk: true, refresh: (() => {}) as () => void,
  } }
})
vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: () => hub }))
// Browser history steps back a task later; MemoryRouter settles at once. `hold` keeps a
// step back until the test releases it, `drop` loses it, as a browser that never pops would.
const { stepBack } = vi.hoisted(() => ({ stepBack: { mode: 'real' as 'real' | 'hold' | 'drop', held: [] as Array<() => void> } }))
vi.mock('react-router-dom', async importOriginal => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  const { useCallback } = await import('react')
  return {
    ...actual,
    useNavigate: () => {
      const navigate = actual.useNavigate()
      return useCallback(((...args: Parameters<typeof navigate>) => {
        if (args[0] === -1 && stepBack.mode !== 'real') {
          if (stepBack.mode === 'hold') stepBack.held.push(() => void navigate(-1))
          return
        }
        return navigate(...(args as [never]))
      }) as typeof navigate, [navigate])
    },
  }
})

let currentUrl = ''
/** The history entry on screen: stepping back returns to an earlier entry's own key. */
let currentKey = ''
/** Browser Back. */
let historyBack: () => void = () => {}
function UrlProbe() {
  const location = useLocation()
  const navigate = useNavigate()
  currentUrl = location.pathname + location.search
  currentKey = location.key
  historyBack = () => void navigate(-1)
  return null
}
const tree = (url: string) => <MemoryRouter initialEntries={[url]}><AnalyticsMomentsPage /><UrlProbe /></MemoryRouter>
const renderMoments = (url = '/analytics/moments?view=recent') => render(tree(url))
const rows = () => [...document.querySelectorAll<HTMLElement>('.moments-result')]
const primary = (index: number) => rows()[index]!.querySelector<HTMLButtonElement>('.moments-card-primary')!
const openDetail = () => screen.queryByRole('region', { name: /^Selected moment: / })

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Element.prototype.scrollIntoView = vi.fn()
  // No test here may touch a network: every transport fails fast.
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(minuteWindow, 'loadMomentMinuteWindow').mockResolvedValue(null)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  stepBack.mode = 'real'
  stepBack.held.length = 0
  window.getSelection()?.removeAllRanges()
})

describe('moments open in line', () => {
  it('opens under the clicked row without changing the list layout', async () => {
    renderMoments()
    expect(primary(0).getAttribute('aria-expanded')).toBe('false')
    // Nothing is open, so no row points at the detail slot.
    expect(rows().map((_, index) => primary(index).hasAttribute('aria-controls'))).toEqual([false, false])
    expect(primary(0).getAttribute('aria-label')).toBe('Chat spike — Open moment for xqc at about 0:11:00 into broadcast')
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    expect(rows()[0]!.nextElementSibling?.id).toBe('moments-selected-detail')
    // Pressed again, the open row closes its moment: its name says so, with aria-expanded.
    expect(primary(0).getAttribute('aria-label')).toBe('Chat spike — Close moment for xqc at about 0:11:00 into broadcast')
    expect(primary(1).getAttribute('aria-label')).toBe('Emote spike — Open moment for sodapoppin at about 0:14:00 into broadcast')
    // In line it has no heading, so the region itself is named for its moment.
    expect(openDetail()!.getAttribute('aria-label')).toBe('Selected moment: Chat spike, xqc, about 0:11:00 into broadcast')
    expect(rows()[0]!.nextElementSibling?.contains(openDetail())).toBe(true)
    expect(primary(0).getAttribute('aria-expanded')).toBe('true')
    expect(primary(0).getAttribute('aria-controls')).toBe('moments-selected-detail')
    expect(primary(1).getAttribute('aria-expanded')).toBe('false')
    // Only the open row controls the one detail slot; a closed row claims nothing.
    expect(primary(1).hasAttribute('aria-controls')).toBe(false)
    expect(document.querySelectorAll('[aria-controls="moments-selected-detail"]')).toHaveLength(1)
    expect(document.querySelector('.moments-layout')!.className).toBe('moments-layout')
    expect(document.querySelector('.moments-workspace')!.className).toBe('moments-workspace')
    expect(screen.getByRole('searchbox', { name: 'Find loaded moments' })).toBeTruthy()
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Latest', 'Saved (0)'])
    expect(currentUrl).toContain('login=xqc&stream=s1&offset=660')
    const detail = openDetail()!
    expect(detail.querySelector('.moments-detail-head')!.textContent).toContain('1 of 2 loaded moments')
    expect(detail.querySelector('h2, .moments-identity, time')).toBeNull()
    expect(screen.queryByRole('button', { name: /Back to results/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Previous moment' }).hasAttribute('disabled')).toBe(true)
    expect(minuteWindow.loadMomentMinuteWindow).toHaveBeenCalledTimes(1)
  })

  it('closes on a click away, but not on the open row’s own controls', async () => {
    renderMoments()
    const listKey = currentKey
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    // Save on the open card keeps it open.
    fireEvent.click(rows()[0]!.querySelector('.msc-save button')!)
    expect(openDetail()).not.toBeNull()
    // Inside the detail stays open.
    fireEvent.pointerDown(openDetail()!)
    fireEvent.click(openDetail()!)
    expect(openDetail()).not.toBeNull()
    // The page heading is away.
    fireEvent.pointerDown(screen.getByRole('heading', { level: 1 }))
    fireEvent.click(screen.getByRole('heading', { level: 1 }))
    await waitFor(() => expect(openDetail()).toBeNull())
    await waitFor(() => expect(currentUrl).toBe('/analytics/moments?view=recent'))
    expect(primary(0).getAttribute('aria-expanded')).toBe('false')
    // Once closed, no row points at the detail slot any more.
    expect(rows().map((_, index) => primary(index).hasAttribute('aria-controls'))).toEqual([false, false])
    // Closing a selection opened here stepped back to the list's own entry instead of
    // replacing the selection's entry, so browser Back never reopens it.
    expect(currentKey).toBe(listKey)
    // Focus stays where the reader clicked.
    expect(document.activeElement).not.toBe(primary(0))
  })

  it('returns focus to the row on browser Back after an earlier click away', async () => {
    renderMoments()
    const heading = screen.getByRole('heading', { level: 1 })
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    fireEvent.pointerDown(heading)
    fireEvent.click(heading)
    await waitFor(() => expect(openDetail()).toBeNull())
    // The click away left focus alone; the next close is browser Back from inside a detail.
    fireEvent.click(primary(1))
    await waitFor(() => expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    act(() => screen.getByRole('button', { name: 'Close' }).focus())
    act(() => historyBack())
    await waitFor(() => expect(currentUrl).toBe('/analytics/moments?view=recent'))
    await waitFor(() => expect(document.activeElement).toBe(primary(1)))
  })

  it('stays open after a press that started inside it ends outside it, with nothing selected', async () => {
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    // Pressed on Close, released in the page: the click lands on an ancestor outside the slot.
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Close' }))
    expect(window.getSelection()?.toString()).toBe('')
    fireEvent.click(document.querySelector('.moments-workspace')!)
    await act(() => new Promise(resolve => setTimeout(resolve, 60)))
    expect(openDetail()).not.toBeNull()
    expect(currentUrl).toContain('login=xqc&stream=s1&offset=660')
    // The same click with the press outside is a click away.
    fireEvent.pointerDown(document.querySelector('.moments-workspace')!)
    fireEvent.click(document.querySelector('.moments-workspace')!)
    await waitFor(() => expect(openDetail()).toBeNull())
  })

  it('stays open while text outside it is being selected', async () => {
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const heading = screen.getByRole('heading', { level: 1 })
    // A drag across the page heading to copy it: pressed and released outside the slot.
    fireEvent.pointerDown(heading)
    window.getSelection()!.selectAllChildren(heading)
    expect(window.getSelection()!.toString()).not.toBe('')
    fireEvent.click(heading)
    await act(() => new Promise(resolve => setTimeout(resolve, 60)))
    expect(openDetail()).not.toBeNull()
    // Once nothing is selected, the same click closes it.
    window.getSelection()!.removeAllRanges()
    fireEvent.pointerDown(heading)
    fireEvent.click(heading)
    await waitFor(() => expect(openDetail()).toBeNull())
  })

  it('closes when the open row is pressed again, and Esc returns focus to its button', async () => {
    renderMoments()
    fireEvent.click(rows()[1]!.querySelector('.msc-body')!)
    await waitFor(() => expect(openDetail()).not.toBeNull())
    expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail')
    fireEvent.click(rows()[1]!.querySelector('.msc-body')!)
    await waitFor(() => expect(openDetail()).toBeNull())
    expect(primary(1).getAttribute('aria-label')).toBe('Emote spike — Open moment for sodapoppin at about 0:14:00 into broadcast')
    fireEvent.click(primary(1))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(openDetail()).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(primary(1)))
  })

  it('ignores Esc in a field, and a filter change closes the open moment', async () => {
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const search = screen.getByRole('searchbox', { name: 'Find loaded moments' })
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(openDetail()).not.toBeNull()
    act(() => search.focus())
    fireEvent.change(search, { target: { value: 'soda' } })
    await waitFor(() => expect(openDetail()).toBeNull())
    expect(currentUrl).toBe('/analytics/moments?view=recent&q=soda')
    expect(rows()).toHaveLength(1)
    expect(document.activeElement).toBe(search)
  })

  it('switches rows with one detail open at a time, and Next moves it in line', async () => {
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    fireEvent.click(primary(1))
    await waitFor(() => expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    expect(screen.getAllByRole('region', { name: /^Selected moment: / })).toHaveLength(1)
    expect(primary(0).getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Previous moment' }))
    await waitFor(() => expect(currentUrl).toContain('login=xqc&stream=s1&offset=660'))
    // Previous/Next swap at once: no collapsing copy is left behind.
    expect(document.querySelectorAll('.moments-inline')).toHaveLength(1)
    expect(rows()[0]!.nextElementSibling?.id).toBe('moments-selected-detail')
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Next moment'))
  })

  it('opens a deep link under its row and scrolls that row into view', async () => {
    // Record each class the slot is committed with once it is in the document.
    const seen: MutationRecord[] = []
    const classes = new MutationObserver(records => { seen.push(...records) })
    classes.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true })
    renderMoments('/analytics/moments?view=recent&login=sodapoppin&stream=s2&offset=840')
    await waitFor(() => expect(openDetail()).not.toBeNull())
    expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail')
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start' }))
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts[0]).toBe(rows()[1])
    expect(document.activeElement).toBe(primary(1))
    // Already open: it does not replay the opening (it never sat collapsed in the document).
    expect(document.querySelector('.moments-inline')!.className).toContain('is-open')
    seen.push(...classes.takeRecords())
    classes.disconnect()
    const replays = seen.filter(record => (record.target as Element).classList.contains('moments-inline') && !record.oldValue?.includes('is-open'))
    expect(replays).toHaveLength(0)
  })

  it('keeps a standalone card in place while a failing feed polls with no data', async () => {
    const saved = { data: hub.data, loading: hub.loading, error: hub.error }
    try {
      Object.assign(hub, { data: undefined, loading: false, error: 'Moments could not be refreshed' })
      const view = renderMoments('/analytics/moments?view=recent&login=forsen&stream=s9&offset=600')
      await waitFor(() => expect(openDetail()).not.toBeNull())
      // The next poll reports loading again; the card must not collapse and reopen.
      Object.assign(hub, { loading: true })
      view.rerender(<MemoryRouter initialEntries={['/analytics/moments?view=recent&login=forsen&stream=s9&offset=600']}><AnalyticsMomentsPage /><UrlProbe /></MemoryRouter>)
      expect(document.querySelector('.moments-inline')!.className).toContain('is-open')
      expect(document.querySelector('.moments-inline.is-closing')).toBeNull()
      // The failure notice stays below the card through each poll, in the skeleton's place.
      const card = document.getElementById('moments-selected-detail')!
      const notice = screen.getByRole('heading', { name: 'Couldn’t load moments.' }).closest('.moments-notice')!
      expect(card.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(document.querySelector('.moments-loading')).toBeNull()
      expect(screen.getByRole('button', { name: 'Trying again…' })).toBeTruthy()
    } finally {
      Object.assign(hub, saved)
    }
  })

  it('shows a deep link outside the loaded list as a standalone card at the top', async () => {
    renderMoments('/analytics/moments?view=recent&login=forsen&stream=s9&offset=600')
    await waitFor(() => expect(openDetail()).not.toBeNull())
    // It leads the results, ahead of the list and any loading or empty state.
    const card = document.getElementById('moments-selected-detail')!
    expect(card.className).toContain('moments-inline--standalone')
    expect(card.parentElement?.className).toBe('moments-results')
    expect(card.compareDocumentPosition(document.querySelector('.moments-result-list')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(card.previousElementSibling?.getAttribute('role')).toBe('status')
    const detail = openDetail()!
    // Z05: a shared link names itself, not the list's loading state
    expect(detail.textContent).toContain('Shared moment, not in Latest right now')
    // C1 (10-22): the streamer's name leads the heading and opens the stream's page at this moment
    expect(detail.querySelector('h2')!.textContent).toBe('forsen · Selected reaction')
    expect(detail.querySelector('h2 a.moments-detail-name')!.getAttribute('href')).toMatch(/^\/analytics\/forsen\/s9\?returnTo=.*#t=600$/)
    expect(detail.querySelector('.moments-detail-meta')!.textContent).toContain('about 0:10:00 into broadcast')
    await waitFor(() => expect(document.activeElement).toBe(detail.querySelector('h2')))
    expect(rows()).toHaveLength(2)
    expect(rows().every(row => row.querySelector('.moments-card-primary')!.getAttribute('aria-expanded') === 'false')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(openDetail()).toBeNull())
    expect(currentUrl).toBe('/analytics/moments?view=recent')
  })
})

describe('the feed notice sits in the results slot', () => {
  const original = { ...hub }
  afterEach(() => { Object.assign(hub, original) })
  const results = () => screen.getByRole('region', { name: 'Moment results' })
  const headings = () => [...results().querySelectorAll('h2')].map(heading => heading.textContent)

  it('replaces the skeleton, heading and count when nothing is listed', () => {
    Object.assign(hub, { data: undefined, loading: false, error: 'The hub took too long to respond.' })
    renderMoments()
    const notice = within(results()).getByRole('heading', { name: 'Couldn’t load moments.' }).closest('.moments-notice')!
    expect(notice.parentElement).toBe(results())
    expect(headings()).toEqual(['Couldn’t load moments.'])
    expect(results().textContent).not.toContain('0 shown')
    expect(results().querySelector('.moments-loading')).toBeNull()
    expect(screen.queryByText('Loading measured activity…')).toBeNull()
    expect(screen.queryByText('No available moments.')).toBeNull()
    // S1: no raw server words, and a way on
    expect(notice.textContent).not.toContain('The hub took too long to respond.')
    expect(within(notice as HTMLElement).getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('takes focus back from a closed selection in place of the results heading', async () => {
    Object.assign(hub, { data: undefined, loading: false, error: 'The hub took too long to respond.' })
    renderMoments('/analytics/moments?view=recent&login=forsen&stream=s9&offset=600')
    await waitFor(() => expect(openDetail()).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Couldn’t load moments.' })))
  })

  it('keeps the row-shaped skeleton under the results heading for a real load (L1)', () => {
    Object.assign(hub, { data: undefined, loading: true, error: null })
    renderMoments()
    expect(headings()).toEqual(['Moments Loading…'])
    expect(results().querySelectorAll('.moments-loading__row')).toHaveLength(5)
    expect(screen.queryByText('Loading measured activity…')).toBeNull()
    expect(document.querySelector('.moments-notice')).toBeNull()
  })

  it('keeps the heading and count above listed moments when a refresh fails', () => {
    Object.assign(hub, { error: 'The hub took too long to respond.' })
    renderMoments()
    expect(headings()).toEqual(['Moments 2 shown', 'Couldn’t refresh these moments.'])
    expect(rows()).toHaveLength(2)
  })

  it('says the wait is expected after 5 s of a first load (L1)', () => {
    vi.useFakeTimers()
    try {
      Object.assign(hub, { data: undefined, loading: true, error: null })
      renderMoments()
      expect(screen.queryByText('Still loading. Live data can take a moment.')).toBeNull()
      // The status is there, empty, from the start, in the first placeholder (L, round 5).
      const placeholders = results().querySelectorAll('.moments-loading__row')
      const status = placeholders[0].querySelector(':scope > [role="status"]')!
      expect(status.textContent).toBe('')
      act(() => { vi.advanceTimersByTime(5_000) })
      expect(screen.getByText('Still loading. Live data can take a moment.')).toBe(status)
      expect(results().querySelectorAll('.moments-loading__row')).toHaveLength(5)
      // Only the first placeholder trades its bars for the line, and assistive tech can read it.
      expect([...results().querySelectorAll('.moments-loading__row')].map(row => row.hasAttribute('data-late'))).toEqual([true, false, false, false, false])
      expect(status.closest('[aria-hidden="true"]')).toBeNull()
      expect(placeholders[1].querySelector(':scope > :not([aria-hidden="true"])')).toBeNull()
    } finally { vi.useRealTimers() }
  })

  it('asks the feed again from Try again (S1)', () => {
    const refresh = vi.fn()
    Object.assign(hub, { data: undefined, loading: false, error: 'The hub took too long to respond.', refresh })
    renderMoments()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('says why Latest is empty and where to go next (S1)', () => {
    // the saved store is module state: empty it first (a save toggled twice)
    localStorage.clear()
    const probe = fromHubMoment(row('probe', 'p0', 1, 'Probe', 'Probe', 0))!
    for (const item of [probe, probe]) toggleSavedMoment(item)
    Object.assign(hub, { data: { generatedAt: new Date().toISOString(), livePulseMoments: [] } })
    renderMoments()
    expect(screen.getByText('No big chat reactions in live streams right now. New ones show up here as they happen.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'See live activity' }).getAttribute('href')).toBe('/analytics')
    expect(screen.queryByRole('button', { name: 'Open your saved moments' })).toBeNull()
  })
})

describe('a row that does not open in line', () => {
  it('keeps naming its press as opening the moment while it is the selected one', () => {
    // A broadcast's rows select into a separate review; pressing the selected one does not close it.
    render(<MemoryRouter><MomentRow moment={fromHubMoment(row('xqc', 's1', 660, 'Chat spike', 'Just Chatting', 0))!} selected onSelect={() => {}} /></MemoryRouter>)
    const button = document.querySelector('.moments-card-primary')!
    expect(button.getAttribute('aria-label')).toBe('Chat spike — Open moment for xqc at about 0:11:00 into broadcast')
    expect(button.hasAttribute('aria-expanded')).toBe(false)
    expect(button.getAttribute('aria-current')).toBe('true')
  })
})

describe('the open moment stays where it opened', () => {
  const original = { ...hub }
  const key = (element: Element) => element.querySelector('[data-discovery-key]')!.getAttribute('data-discovery-key')
  const settle = () => act(() => new Promise(resolve => setTimeout(resolve, 60)))
  /** The saved store is module state; empty it so each test starts from its own saves. */
  function resetSaved() {
    localStorage.clear()
    const probe = fromHubMoment(row('probe', 'p0', 1, 'Probe', 'Probe', 0))!
    for (const item of [probe, probe]) toggleSavedMoment(item)
  }
  function save(...moments: ReturnType<typeof row>[]) {
    for (const moment of moments) toggleSavedMoment(fromHubMoment(moment)!)
  }
  beforeEach(() => resetSaved())
  afterEach(() => { Object.assign(hub, original); resetSaved() })

  it('keeps the open moment, its row and focus in place when it is un-saved in Saved', async () => {
    save(row('xqc', 's1', 660, 'Chat spike', 'Just Chatting', 0), row('sodapoppin', 's2', 840, 'Emote spike', 'Minecraft', 5), row('forsen', 's3', 1080, 'Laugh spike', 'Just Chatting', 10))
    renderMoments('/analytics/moments?view=saved')
    await waitFor(() => expect(rows()).toHaveLength(3))
    fireEvent.click(primary(2))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const slot = document.getElementById('moments-selected-detail')!
    const detail = openDetail()!
    const toggle = within(detail).getByRole('button', { name: 'Saved' })
    act(() => toggle.focus())
    fireEvent.click(toggle)
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Saved (2)' })).toBeTruthy())
    await settle()
    // The row stays listed with the same detail under it: not moved, not remounted.
    expect(rows().map(key)).toEqual(['["xqc","s1",660]', '["sodapoppin","s2",840]', '["forsen","s3",1080]'])
    expect(document.getElementById('moments-selected-detail')).toBe(slot)
    expect(openDetail()).toBe(detail)
    expect(rows()[2]!.nextElementSibling).toBe(slot)
    expect(slot.className).not.toContain('moments-inline--standalone')
    expect(document.activeElement).toBe(toggle)
    expect(toggle.textContent).toBe('Save')
    expect(detail.querySelector('.moments-detail-head')!.textContent).toContain('3 of 3 loaded moments')
    expect(minuteWindow.loadMomentMinuteWindow).toHaveBeenCalledTimes(1)
    // The row's own toggle is the same moment: saving it again keeps the same detail.
    fireEvent.click(within(rows()[2]!).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Saved (3)' })).toBeTruthy())
    expect(openDetail()).toBe(detail)
    // Once closed, the list shows only what is saved.
    fireEvent.click(toggle)
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Saved (2)' })).toBeTruthy())
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(openDetail()).toBeNull())
    expect(rows()).toHaveLength(2)
  })

  it('keeps the measurements a deep-linked saved moment showed after it is un-saved', async () => {
    save(row('xqc', 's1', 660, 'Chat spike', 'Just Chatting', 0))
    renderMoments('/analytics/moments?view=saved&login=xqc&stream=s1&offset=660')
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const detail = openDetail()!
    expect(detail.querySelector('.moments-measurement dd')!.textContent).toBe('200')
    fireEvent.click(within(detail).getByRole('button', { name: 'Saved' }))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Saved (0)' })).toBeTruthy())
    expect(openDetail()).toBe(detail)
    expect(detail.querySelector('.moments-measurement dd')!.textContent).toBe('200')
    expect(rows()).toHaveLength(1)
    expect(screen.queryByText('Nothing saved yet.')).toBeNull()
  })

  it('keeps a standalone card in place when its moment is saved into the open list', async () => {
    save(row('xqc', 's1', 660, 'Chat spike', 'Just Chatting', 0))
    renderMoments('/analytics/moments?view=saved&login=sodapoppin&stream=s2&offset=840')
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const card = document.getElementById('moments-selected-detail')!
    expect(card.className).toContain('moments-inline--standalone')
    const detail = openDetail()!
    fireEvent.click(within(detail).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(rows()).toHaveLength(2))
    await settle()
    expect(document.getElementById('moments-selected-detail')).toBe(card)
    expect(openDetail()).toBe(detail)
    expect(card.inert).toBe(false)
    expect(document.querySelectorAll('.moments-inline')).toHaveLength(1)
    // The newly listed row stands for the open card, and pressing it closes the card.
    const listed = rows().find(element => key(element) === '["sodapoppin","s2",840]')!
    const button = listed.querySelector('.moments-card-primary')!
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(button.getAttribute('aria-controls')).toBe('moments-selected-detail')
    fireEvent.click(button)
    await waitFor(() => expect(openDetail()).toBeNull())
    expect(currentUrl).toBe('/analytics/moments?view=saved')
  })

  it('keeps a standalone card in place when a late feed lists its row', async () => {
    Object.assign(hub, { data: { generatedAt: new Date().toISOString(), livePulseMoments: [] } })
    const view = renderMoments('/analytics/moments?view=recent&login=sodapoppin&stream=s2&offset=840')
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const card = document.getElementById('moments-selected-detail')!
    const detail = openDetail()!
    await waitFor(() => expect(document.activeElement).toBe(detail.querySelector('h2')))
    Object.assign(hub, { data: original.data })
    view.rerender(tree('/analytics/moments?view=recent&login=sodapoppin&stream=s2&offset=840'))
    await waitFor(() => expect(rows()).toHaveLength(2))
    await settle()
    expect(document.getElementById('moments-selected-detail')).toBe(card)
    expect(openDetail()).toBe(detail)
    expect(document.activeElement).toBe(detail.querySelector('h2'))
    expect(primary(1).getAttribute('aria-expanded')).toBe('true')
    expect(minuteWindow.loadMomentMinuteWindow).toHaveBeenCalledTimes(1)
  })

  it('moves a cached row the live feed dropped to a standalone card, in view and focused', async () => {
    Object.assign(hub, { loadSource: 'cache' })
    const view = renderMoments('/analytics/moments?view=recent&login=xqc&stream=s1&offset=660')
    await waitFor(() => expect(rows()[0]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    vi.mocked(Element.prototype.scrollIntoView).mockClear()
    // The network answer replaces the cached snapshot and no longer has the open row.
    Object.assign(hub, { loadSource: 'network', data: { generatedAt: new Date().toISOString(), livePulseMoments: [original.data.livePulseMoments[1]!] } })
    view.rerender(tree('/analytics/moments?view=recent&login=xqc&stream=s1&offset=660'))
    await waitFor(() => expect(rows()).toHaveLength(1))
    const card = document.getElementById('moments-selected-detail')!
    expect(card.className).toContain('moments-inline--standalone')
    // A cached row was never a live collection: it is not kept listed.
    expect(rows().map(key)).toEqual(['["sodapoppin","s2",840]'])
    expect(openDetail()!.textContent).toContain('Not in Latest right now')
    await waitFor(() => expect(document.activeElement).toBe(openDetail()!.querySelector('h2')))
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts[0]).toBe(card)
  })

  it('keeps focus on the Previous or Next control just used while both still move', async () => {
    Object.assign(hub, { data: { generatedAt: new Date().toISOString(), livePulseMoments: [...original.data.livePulseMoments, row('forsen', 's3', 1080, 'Laugh spike', 'Just Chatting', 10)] } })
    renderMoments()
    await waitFor(() => expect(rows()).toHaveLength(3))
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const head = () => openDetail()!.querySelector('.moments-detail-head')!.textContent
    const focused = () => document.activeElement?.getAttribute('aria-label')
    const announcement = document.querySelector('[data-review-announcement]')!
    expect(announcement.getAttribute('aria-live')).toBe('polite')
    expect(announcement.textContent).toBe('')
    const press = (name: 'Previous moment' | 'Next moment') => {
      const control = screen.getByRole('button', { name })
      act(() => control.focus())
      fireEvent.click(control)
    }
    press('Next moment')
    await waitFor(() => expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    expect(head()).toContain('2 of 3 loaded moments')
    await waitFor(() => expect(focused()).toBe('Next moment'))
    // Focus stays on Next, so the moment it opened is announced, from outside the swapped slot.
    expect(announcement.textContent).toBe('Moment 2 of 3: Emote spike, sodapoppin, about 0:14:00 into broadcast')
    expect(openDetail()!.getAttribute('aria-label')).toBe('Selected moment: Emote spike, sodapoppin, about 0:14:00 into broadcast')
    expect(document.getElementById('moments-selected-detail')!.contains(announcement)).toBe(false)
    press('Next moment')
    await waitFor(() => expect(rows()[2]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    expect(head()).toContain('3 of 3 loaded moments')
    expect(document.querySelector('[data-review-announcement]')).toBe(announcement)
    expect(announcement.textContent).toBe('Moment 3 of 3: Laugh spike, forsen, about 0:18:00 into broadcast')
    // At the end of the list, the control that still moves.
    await waitFor(() => expect(focused()).toBe('Previous moment'))
    press('Previous moment')
    await waitFor(() => expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    expect(head()).toContain('2 of 3 loaded moments')
    await waitFor(() => expect(focused()).toBe('Previous moment'))
    expect(currentUrl).toContain('login=sodapoppin&stream=s2&offset=840')
    expect(announcement.textContent).toBe('Moment 2 of 3: Emote spike, sodapoppin, about 0:14:00 into broadcast')
    // A row press is announced by the row's own button; nothing is left to read out here.
    fireEvent.click(primary(0))
    await waitFor(() => expect(rows()[0]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    expect(announcement.textContent).toBe('')
    press('Next moment')
    await waitFor(() => expect(announcement.textContent).toBe('Moment 2 of 3: Emote spike, sodapoppin, about 0:14:00 into broadcast'))
    // Closed, the announcement goes with it, and reopening that row does not repeat it.
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(openDetail()).toBeNull())
    expect(announcement.textContent).toBe('')
    fireEvent.click(primary(1))
    await waitFor(() => expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    expect(announcement.textContent).toBe('')
  })

  it('keeps the open moment while Save is pressed on another row', async () => {
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const detail = openDetail()!
    const other = within(rows()[1]!).getByRole('button', { name: /^Save / })
    fireEvent.pointerDown(other)
    fireEvent.click(other)
    expect(other.textContent).toBe('Saved')
    await settle()
    expect(openDetail()).toBe(detail)
    expect(currentUrl).toContain('login=xqc&stream=s1&offset=660')
  })

  it('keeps the open moment while new moments are shown or a failed feed is retried', async () => {
    Object.assign(hub, { error: 'Moments could not be refreshed', refresh: vi.fn() })
    const view = renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const detail = openDetail()!
    const retry = screen.getByRole('button', { name: 'Try again' })
    fireEvent.pointerDown(retry)
    fireEvent.click(retry)
    expect(hub.refresh).toHaveBeenCalledTimes(1)
    await settle()
    expect(openDetail()).toBe(detail)
    // A poll during the review queues its new moment behind a button.
    Object.assign(hub, { error: null, data: { generatedAt: new Date().toISOString(), livePulseMoments: [...original.data.livePulseMoments, row('forsen', 's3', 630, 'New spike', 'Just Chatting', 20)] } })
    view.rerender(tree(currentUrl))
    const more = await screen.findByRole('button', { name: 'Show 1 new moment' })
    fireEvent.pointerDown(more)
    fireEvent.click(more)
    await waitFor(() => expect(rows()).toHaveLength(3))
    await settle()
    expect(openDetail()).toBe(detail)
    expect(currentUrl).toContain('login=xqc&stream=s1&offset=660')
    expect(rows().map(key)).toContain('["forsen","s3",630]')
  })

  it('leaves focus on the tab when a tab switch closes the open moment', async () => {
    save(row('xqc', 's1', 660, 'Chat spike', 'Just Chatting', 0))
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const latest = screen.getByRole('tab', { name: 'Latest' })
    act(() => latest.focus())
    fireEvent.keyDown(latest, { key: 'ArrowRight' })
    await waitFor(() => expect(currentUrl).toBe('/analytics/moments?view=saved'))
    await waitFor(() => expect(openDetail()).toBeNull())
    await settle()
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Saved (1)' }))
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    // Arrow keys keep moving through the tabs.
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    await waitFor(() => expect(currentUrl).toBe('/analytics/moments?view=recent'))
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Latest' }))
  })

  it('steps back to the list when two rows were pressed before the first opened', async () => {
    renderMoments()
    act(() => {
      fireEvent.click(primary(0))
      fireEvent.click(primary(1))
    })
    await waitFor(() => expect(currentUrl).toContain('login=sodapoppin&stream=s2&offset=840'))
    await waitFor(() => expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(openDetail()).toBeNull())
    expect(currentUrl).toBe('/analytics/moments?view=recent')
    await act(() => new Promise(resolve => setTimeout(resolve, 1200)))
    expect(openDetail()).toBeNull()
    expect(currentUrl).toBe('/analytics/moments?view=recent')
  })
})

describe('changes made while a close is stepping back', () => {
  it('opens the next row only after the step back lands, with the list still behind it', async () => {
    stepBack.mode = 'hold'
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.click(primary(1))
    // The step back is still in flight: the press waits instead of editing the closing entry.
    expect(stepBack.held).toHaveLength(1)
    expect(currentUrl).toContain('login=xqc&stream=s1&offset=660')
    act(() => stepBack.held.shift()!())
    await waitFor(() => expect(currentUrl).toContain('login=sodapoppin&stream=s2&offset=840'))
    await waitFor(() => expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail'))
    expect(screen.getAllByRole('region', { name: /^Selected moment: / })).toHaveLength(1)
    // It was pushed over the list, so closing it steps back to the list.
    stepBack.mode = 'real'
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(currentUrl).toBe('/analytics/moments?view=recent'))
    await waitFor(() => expect(openDetail()).toBeNull())
  })

  it('applies a filter typed during the step back to the list it lands on', async () => {
    stepBack.mode = 'hold'
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find loaded moments' }), { target: { value: 'soda' } })
    expect(stepBack.held).toHaveLength(1)
    act(() => stepBack.held.shift()!())
    await waitFor(() => expect(currentUrl).toBe('/analytics/moments?view=recent&q=soda'))
    await waitFor(() => expect(openDetail()).toBeNull())
    expect(rows()).toHaveLength(1)
  })

  it('applies a waiting row press after a second even if the step back never lands', async () => {
    stepBack.mode = 'drop'
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.click(primary(1))
    await act(() => new Promise(resolve => setTimeout(resolve, 300)))
    expect(currentUrl).toContain('login=xqc&stream=s1&offset=660')
    await act(() => new Promise(resolve => setTimeout(resolve, 900)))
    expect(currentUrl).toContain('login=sodapoppin&stream=s2&offset=840')
    await waitFor(() => expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail'))
  })
})

describe('a deep link before its list arrives', () => {
  it('keeps the selection through a click or Esc on the page while nothing is shown yet', async () => {
    const original = { data: hub.data, loading: hub.loading }
    const url = '/analytics/moments?view=recent&login=sodapoppin&stream=s2&offset=840'
    try {
      Object.assign(hub, { data: undefined, loading: true })
      const view = renderMoments(url)
      expect(openDetail()).toBeNull()
      // The reader clicks the heading and presses Esc while the slow feed loads.
      fireEvent.pointerDown(screen.getByRole('heading', { level: 1 }))
      fireEvent.click(screen.getByRole('heading', { level: 1 }))
      fireEvent.keyDown(document.body, { key: 'Escape' })
      await act(() => new Promise(resolve => setTimeout(resolve, 60)))
      expect(currentUrl).toBe(url)
      Object.assign(hub, original)
      view.rerender(tree(url))
      await waitFor(() => expect(rows()[1]!.nextElementSibling?.id).toBe('moments-selected-detail'))
      // Once on screen, Esc closes it as usual.
      fireEvent.keyDown(document.body, { key: 'Escape' })
      await waitFor(() => expect(openDetail()).toBeNull())
      expect(currentUrl).toBe('/analytics/moments?view=recent')
    } finally {
      Object.assign(hub, original)
    }
  })
})

describe('returning from the stream timeline', () => {
  // Latest names itself in the address now that the bare address is the Day river (28 Nov).
  const page = '/analytics/moments'
  const list = `${page}?view=recent`
  const xqc = `${list}&login=xqc&stream=s1&offset=660`
  const soda = `${list}&login=sodapoppin&stream=s2&offset=840`
  let scrollY = 0
  beforeEach(() => {
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY)
  })
  /** The page remembers each URL's scroll as the reader scrolls it. */
  async function scrolledAt(url: string, y: number) {
    renderMoments(url)
    scrollY = y
    fireEvent.scroll(window)
    cleanup()
    await frames()
  }
  /** The timeline's back link: a new entry for the review, marked as that arrival. */
  const arriveBack = (url: string) => render(<MemoryRouter initialEntries={[{ pathname: page, search: url.slice(page.length), state: { momentsReturn: true } }]}><AnalyticsMomentsPage /><UrlProbe /></MemoryRouter>)
  const frames = () => act(() => new Promise(resolve => setTimeout(resolve, 120)))
  /** Arrived, with the arrival's own restore run: what follows is the reader's. */
  async function settled() {
    await waitFor(() => expect(openDetail()).not.toBeNull())
    await frames()
    vi.mocked(window.scrollTo).mockClear()
  }
  const scrolledTo = (y: number) => vi.mocked(window.scrollTo).mock.calls.some(call => call[0] === 0 && call[1] === y)

  it('leaves the page where the reader is when they close the review it restored', async () => {
    await scrolledAt(list, 500)
    arriveBack(xqc)
    await settled()
    // The reader reads on, then closes the moment.
    scrollY = 1400
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(currentUrl).toBe(list))
    await frames()
    expect(scrolledTo(500)).toBe(false)
  })

  it('leaves Next where it aligned the detail, on a moment visited before', async () => {
    await scrolledAt(soda, 700)
    arriveBack(xqc)
    await settled()
    scrollY = 1400
    fireEvent.click(screen.getByRole('button', { name: 'Next moment' }))
    await waitFor(() => expect(currentUrl).toBe(soda))
    await frames()
    expect(scrolledTo(700)).toBe(false)
  })
})

describe('the open moment’s × line (Z06)', () => {
  it('writes its strength in pulse-core’s words, then what it compares with', async () => {
    const original = { data: hub.data }
    const ready = (multiplier: number) => ({ state: 'ready', currentPerMin: 300, baselinePerMin: 80, multiplier,
      currentMeasuredMinutes: 1, currentExpectedMinutes: 1, baselineMeasuredMinutes: 30, baselineExpectedMinutes: 30, baselineCoveragePct: 100 })
    const base = row('forsen', 's3', 1800, 'Emote spike', 'Just Chatting', 0)
    const lifted = { ...base, kind: 'emote_spike', comparison: { baselineKind: 'current_stream_measured_average_before_event', eventAt: base.at,
      baselineWindow: { start: 0, end: 0, expectedMinutes: 30, measuredMinutes: 30, coveragePct: 100 }, chat: ready(2), emotes: ready(3.74),
      evidence: { chatAvailable: true, eventRollupAvailable: true, baselineMeasuredMinutes: 30, baselineExpectedMinutes: 30, baselineCoveragePct: 100 } } }
    try {
      Object.assign(hub, { data: { generatedAt: new Date().toISOString(), livePulseMoments: [lifted] } })
      renderMoments()
      await waitFor(() => expect(rows()).toHaveLength(1))
      fireEvent.click(primary(0))
      await waitFor(() => expect(openDetail()).not.toBeNull())
      const lede = openDetail()!.querySelector('.moments-detail-lede')!
      // the phrase is formatLiftWords' own, and the lede keeps its clause, the one place with room for it
      expect(lede.textContent).toBe(`${formatLiftWords(3.74, 'emotes')} than this stream’s earlier average`)
      expect(lede.querySelector('b')!.textContent).toBe('3.7×')
    } finally {
      Object.assign(hub, original)
    }
  })
})

describe('crossing the phone breakpoint with a moment open (D1, round 6)', () => {
  it('keeps focus on the same control as the watch row moves to its phone place and back', async () => {
    // The page's phone rule, switchable as a window resize would switch it.
    const media = { phone: false, listeners: new Set<() => void>() }
    vi.stubGlobal('matchMedia', (query: string) => ({
      media: query,
      get matches() { return query === '(max-width: 600px)' && media.phone },
      addEventListener: (_: string, listener: () => void) => { media.listeners.add(listener) },
      removeEventListener: (_: string, listener: () => void) => { media.listeners.delete(listener) },
      addListener: () => {}, removeListener: () => {},
    }))
    const flip = (phone: boolean) => act(() => { media.phone = phone; media.listeners.forEach(listener => listener()) })
    renderMoments()
    fireEvent.click(primary(0))
    await waitFor(() => expect(openDetail()).not.toBeNull())
    const save = () => openDetail()!.querySelector<HTMLButtonElement>('[data-focus-key="save"]')!
    act(() => save().focus())
    expect(save().closest('.moments-detail-side')).not.toBeNull()
    // Desktop to phone: the row remounts under the lede, and Save keeps focus.
    flip(true)
    expect(save().closest('.moments-detail-watch')).not.toBeNull()
    expect(document.activeElement).toBe(save())
    // Phone to desktop: back in the side column, still on Save.
    flip(false)
    expect(save().closest('.moments-detail-side')).not.toBeNull()
    expect(document.activeElement).toBe(save())
    // A row that held no focus hands none on.
    act(() => save().blur())
    flip(true)
    expect(document.activeElement).toBe(document.body)
  })
})

describe('a long Latest list', () => {
  const many = (count: number) => ({ generatedAt: new Date().toISOString(), livePulseMoments: Array.from({ length: count }, (_, i) => row(`maker${i}`, `m${i}`, 600 + i, 'Chat spike', 'Just Chatting', i)) })
  const before = hub.data
  afterEach(() => { hub.data = before })
  const more = () => screen.queryByRole('button', { name: /^Show \d+ more streams?$/ })

  it('starts with 12 streams, then shows the rest 12 at a time and moves focus to the first new one', async () => {
    hub.data = many(30)
    renderMoments()
    expect(rows()).toHaveLength(12)
    expect(document.querySelector('.moments-results > h2')!.textContent).toBe('Moments 12 shown')
    fireEvent.click(more()!)
    expect(rows()).toHaveLength(24)
    await waitFor(() => expect(document.activeElement).toBe(primary(12)))
    expect(more()!.textContent).toBe('Show 6 more streams')
    fireEvent.click(more()!)
    expect(rows()).toHaveLength(30)
    expect(more()).toBeNull()
    expect(document.querySelector('.moments-results > h2')!.textContent).toBe('Moments 30 shown')
  })

  it('gives one count, the cards on screen, and names a single stream left as one', async () => {
    hub.data = many(13)
    // A stream's second moment waits in its card, so it isn't on screen and isn't counted.
    hub.data.livePulseMoments.push(row('maker0', 'm0', 900, 'Chat spike', 'Just Chatting', 0))
    // Its own address: the page remembers how far the plain one was opened.
    renderMoments('/analytics/moments?view=recent&sort=category')
    expect(rows()).toHaveLength(12)
    expect(document.querySelector('.moments-results > h2')!.textContent).toBe('Moments 12 shown')
    expect(document.querySelector('.moments-results > [role="status"]')!.textContent).toBe('12 moments shown.')
    expect(document.querySelector('.moments-cover-all')!.textContent).toBe('All games')
    expect(screen.queryByText(/of \d+ streams/)).toBeNull()
    expect(more()!.textContent).toBe('Show 1 more stream')
  })

  it('lists far enough to hold a linked moment, and searches every stream', async () => {
    hub.data = many(30)
    const linked = renderMoments('/analytics/moments?view=recent&login=maker20&stream=m20&offset=620')
    await waitFor(() => expect(openDetail()).not.toBeNull())
    expect(rows()).toHaveLength(24)
    expect(primary(20).getAttribute('aria-expanded')).toBe('true')
    linked.unmount()
    renderMoments('/analytics/moments?view=recent&q=maker29')
    expect(rows()).toHaveLength(1)
  })
})
