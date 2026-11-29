import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MomentsArchiveSearch, archiveStreamerLine } from '../src/ui/components/moments/MomentsArchiveSearch'
import { ARCHIVE_SEARCH_DELAY_MS } from '../src/hooks/useArchiveStreamers'
import { v2Streamers } from './fixtures/momentArchiveV2'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** The archive's side of the box: the text and the picked streamer, as History keeps them (the pick in the URL). */
function Box({ start = null, lookup = true, onPick = vi.fn(), onClear }: {
  start?: string | null; lookup?: boolean; onPick?: (login: string, lastMonth: string | null) => void; onClear?: () => void
}) {
  const [query, setQuery] = useState('')
  const [creator, setCreator] = useState<string | null>(start)
  return <MomentsArchiveSearch query={query} onQuery={setQuery} scopeLabel="November" creator={creator} lookup={lookup} year="2026"
    onPickStreamer={(login, lastMonth) => { onPick(login, lastMonth); setCreator(login) }}
    onClearStreamer={() => { onClear?.(); setCreator(null) }} />
}

const box = () => screen.getByRole('combobox') as HTMLInputElement
const type = (value: string) => { fireEvent.focus(box()); fireEvent.change(box(), { target: { value } }) }
/** The list's own line; the live region repeats it for screen readers. */
const note = (text: string) => screen.getByText(text, { selector: '.maa-sugg-note' })
const options = () => screen.queryAllByRole('option', { hidden: true }).map(option => option.textContent)

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('archive streamer line', () => {
  it.each([
    [{ moments: 142, firstMonth: '2026-09', lastMonth: '2026-11' }, '142 moments, Sep to Nov'],
    [{ moments: 1, firstMonth: '2026-11', lastMonth: '2026-11' }, '1 moment in Nov'],
    [{ moments: 9, firstMonth: '2025-11', lastMonth: '2025-11' }, '9 moments in Nov 2025'],
    [{ moments: 5, firstMonth: '2025-09', lastMonth: '2025-11' }, '5 moments, Sep to Nov 2025'],
    [{ moments: 1200, firstMonth: '2025-12', lastMonth: '2026-02' }, `${(1200).toLocaleString()} moments, Dec 2025 to Feb 2026`],
  ])('%o reads “%s”', (streamer, line) => { expect(archiveStreamerLine(streamer, '2026')).toBe(line) })
})

describe('History search box', () => {
  it('lists Streamers first, then the month’s own search, after a pause in typing', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(v2Streamers('fix')))
    render(<Box />)
    type('Fix')
    expect(note('Looking for streamers…')).toBeTruthy()
    await waitFor(() => expect(options()).toEqual([
      'FFixtureAlpha142 moments, Sep to Nov', 'Ffixturebeta9 moments in Nov', 'FFixture_Gamma9 moments, Aug to Sep', 'Search November for “Fix”',
    ]))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(String(fetch.mock.calls[0]![0])).toContain('/v1/public/discovery/ranked/streamers?prefix=fix')
    expect(box().getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('status').textContent).toBe('3 streamers.')
  })

  it('asks nothing for one letter or text no login can start with', () => {
    vi.useFakeTimers()
    const fetch = vi.spyOn(globalThis, 'fetch')
    render(<Box />)
    type('k')
    act(() => vi.advanceTimersByTime(ARCHIVE_SEARCH_DELAY_MS + 1))
    expect(fetch).not.toHaveBeenCalled()
    expect(options()).toEqual(['Search November for “k”'])
    type('KEKW!')
    act(() => vi.advanceTimersByTime(ARCHIVE_SEARCH_DELAY_MS + 1))
    expect(options()).toEqual(['Search November for “KEKW!”'])
    expect(screen.queryByText('Streamers')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('picks with the arrows and Enter, then searches that streamer by game or emote', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(v2Streamers('fixtureg')))
    const onPick = vi.fn()
    render(<Box onPick={onPick} />)
    type('fixtureg')
    await waitFor(() => expect(options()).toHaveLength(2))
    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    expect(box().getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option', { hidden: true })[0]!.id)
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith('fixturegamma', '2026-09')
    expect(box().value).toBe('')
    expect(box().placeholder).toBe('Game or emote')
    expect(box().getAttribute('aria-label')).toBe('Search fixturegamma’s moments in November by game or emote')
    expect(screen.getByText('fixturegamma', { selector: '.maa-chip-name' })).toBeTruthy()
  })

  it('takes a typed login that is exactly a channel on Enter', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(v2Streamers('fixturebeta')))
    const onPick = vi.fn()
    render(<Box onPick={onPick} />)
    type('FixtureBeta')
    await waitFor(() => expect(options()).toHaveLength(2))
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith('fixturebeta', '2026-11')
  })

  it('removes the chip with Backspace in an empty box, or its ×, and asks nothing while one is picked', () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    const onClear = vi.fn()
    vi.useFakeTimers()
    render(<Box start="fixturealpha" onClear={onClear} />)
    type('ke')
    act(() => vi.advanceTimersByTime(ARCHIVE_SEARCH_DELAY_MS + 1))
    expect(fetch).not.toHaveBeenCalled()
    expect(options()).toEqual(['Search November for “ke”'])
    fireEvent.keyDown(box(), { key: 'Backspace' })
    expect(onClear).not.toHaveBeenCalled()
    fireEvent.change(box(), { target: { value: '' } })
    fireEvent.keyDown(box(), { key: 'Backspace' })
    expect(onClear).toHaveBeenCalledTimes(1)
    expect(box().placeholder).toBe('Search November')
    expect(fetch).not.toHaveBeenCalled()
    cleanup()
    render(<Box start="fixturebeta" onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show every channel' }))
    expect(onClear).toHaveBeenCalledTimes(2)
  })

  it('offers the typed text as an exact channel while the streamers route is missing (404)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ error: 'not_found' }, 404))
    const onPick = vi.fn()
    render(<Box onPick={onPick} />)
    type('someone')
    await waitFor(() => expect(options()).toEqual(['Ssomeone' + 'Show this channel’s moments', 'Search November for “someone”']))
    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith('someone', null)
  })

  it('says so when the search is busy or an answer is for other text, and keeps the month’s search', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ error: 'discovery_busy' }, 429))
    render(<Box />)
    type('busyone')
    await waitFor(() => expect(note('Streamer search is busy. Try again in a moment.')).toBeTruthy())
    expect(options()).toEqual(['Search November for “busyone”'])
    cleanup()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(v2Streamers('fix')))
    render(<Box />)
    type('fixtur')
    await waitFor(() => expect(note('Couldn’t search streamers.')).toBeTruthy())
  })

  it('closes on Escape, then clears, then leaves the box', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(v2Streamers('qu')))
    render(<Box />)
    box().focus()
    type('qu')
    await waitFor(() => expect(options()).toHaveLength(2))
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(box().getAttribute('aria-expanded')).toBe('false')
    expect(box().value).toBe('qu')
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(box().value).toBe('')
    expect(document.activeElement).toBe(box())
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(document.activeElement).not.toBe(box())
  })

  it('takes focus back after a pick remounts it, and drops the stamp when the pick lands without one', () => {
    const props = { query: '', onQuery: () => {}, scopeLabel: 'November', lookup: true, year: '2026', onPickStreamer: () => {}, onClearStreamer: () => {} }
    const refocus = { current: Date.now() }
    render(<MomentsArchiveSearch {...props} creator="fixturealpha" refocus={refocus} />)
    expect(document.activeElement).toBe(box())
    expect(refocus.current).toBe(0)
    cleanup()
    const stamp = { current: 0 }
    const { rerender } = render(<MomentsArchiveSearch {...props} creator={null} refocus={stamp} />)
    stamp.current = Date.now()
    rerender(<MomentsArchiveSearch {...props} creator="fixturebeta" refocus={stamp} />)
    expect(stamp.current).toBe(0)
  })

  it('keeps the plain search on the older archive', () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    vi.useFakeTimers()
    render(<Box lookup={false} />)
    type('fixture')
    act(() => vi.advanceTimersByTime(ARCHIVE_SEARCH_DELAY_MS + 1))
    expect(options()).toEqual(['Search November for “fixture”'])
    expect(fetch).not.toHaveBeenCalled()
  })
})
