/**
 * W1 (11-02): the lines that say what the hub covers name "the Twitch channels we track".
 */
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { summarizeActivity } from '../src/lib/hubActivitySummary'
import { normalizePublicHub, type HubLiveChannel } from '../src/lib/publicHub'
import { HubActivityPanelV5 } from '../src/ui/components/analytics/HubActivityPanelV5'
import { HubV5Hero } from '../src/ui/components/hub/v5/HubV5Hero'
import { createHubV5SearchStore, HubV5SearchContext } from '../src/ui/components/hub/v5/hubV5SearchStore'

afterEach(() => cleanup())

vi.mock('../src/generated/recap-page-list.json', () => ({ default: [
  { path: '/analytics/fixturechan', heading: 'Fixture channel stats', channelName: 'Fixture' },
  { path: '/analytics/other/123', heading: 'Other stream recap' },
] }))

function hero({ waiting = false, live = [] as HubLiveChannel[] } = {}) {
  return render(
    <HubV5SearchContext.Provider value={createHubV5SearchStore()}>
      <MemoryRouter>
        <HubV5Hero live={live} waiting={waiting} />
      </MemoryRouter>
    </HubV5SearchContext.Provider>,
  )
}

describe('the hub’s coverage words (W1, 11-02)', () => {
  it('leaves reviewed channel stats to the recaps list: the hub singles out no channel', () => {
    hero()
    expect(screen.queryByRole('link', { name: 'Fixture channel stats' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Other stream recap' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Reviewed channel stats' })).toBeNull()
  })
  it('never promises any channel in the line under the heading', () => {
    const { container } = hero()
    expect(container.querySelector('.hv5-hero-sub')!.textContent)
      .toBe('See who’s busiest, which emotes are winning and when chat spiked.')
    expect(container.textContent).not.toMatch(/any Twitch channel/i)
  })

  it('asks for streamers or games in the search box (Q1, 11-02)', () => {
    hero()
    const field = screen.getByRole('combobox', { name: 'Search streamers or games' })
    expect(field.getAttribute('placeholder')).toBe('Streamers or games')
  })

  it('the hero: what the page answers, with no scope line under it (the notes below say what the Hub covers)', () => {
    const { container } = hero()
    expect(container.querySelector('.hv5-hero-sub')!.textContent).toBe('See who’s busiest, which emotes are winning and when chat spiked.')
    expect(container.textContent).not.toMatch(/Coverage varies|we follow/i)
  })

  it('while the first answer loads, keeps the Try row’s room, hidden and empty', () => {
    const { container } = hero({ waiting: true })
    const tryRow = container.querySelector('.hv5-hero-try')!
    expect(tryRow.hasAttribute('data-wait')).toBe(true)
    expect(tryRow.getAttribute('aria-hidden')).toBe('true')
    expect(tryRow.children).toHaveLength(0)
  })

  it('drops the waiting marks once the answer is in', () => {
    const live = normalizePublicHub({ liveChannels: [{ login: 'caedrel', displayName: 'Caedrel', viewers: 900 }] } as unknown as Parameters<typeof normalizePublicHub>[0]).liveChannels
    const { container } = hero({ waiting: false, live })
    expect(container.querySelector('[data-wait]')).toBeNull()
    expect(container.querySelector('.hv5-hero-try')!.textContent).toContain('Caedrel')
  })

  it('How this is measured: we track the pool', () => {
    const hub = { ...normalizePublicHub(null), poolSize: 500 }
    const target = document.createElement('div')
    document.body.append(target)
    render(
      <MemoryRouter>
        <HubActivityPanelV5 hub={hub} activitySummary={summarizeActivity([], 30, 0)} suggestions={[]} loading={false} measuredTarget={target} />
      </MemoryRouter>,
    )
    expect(target.querySelector('[data-testid="hub-v5-measured-notes"] li')!.textContent).toBe('The Hub covers a selection of live Twitch channels.')
    target.remove()
  })
})

describe('the Try row (A, 1 Jan)', () => {
  it('keeps the names that fit on one line, and takes the rest from the Tab key and screen readers too', () => {
    let report = () => {}
    vi.stubGlobal('ResizeObserver', class { constructor(f: () => void) { report = f } observe() {} unobserve() {} disconnect() {} })
    const live = ['one', 'two', 'three'].map((login, i) => ({ login, viewers: 900 - i, chatPerMin: 1, seventvPerMin: 0, coverageState: 'live', trendPct: 0 }) as unknown as HubLiveChannel)
    const { container } = hero({ live })
    const chips = [...container.querySelectorAll<HTMLElement>('.hv5-hero-chip')]
    expect(chips).toHaveLength(3)
    let wrapped = true
    chips.forEach((chip, i) => Object.defineProperty(chip, 'offsetTop', { get: () => (wrapped && i === 2 ? 40 : 0) }))
    report()
    expect(chips.map((chip) => chip.style.visibility)).toEqual(['', '', 'hidden'])
    wrapped = false
    report()
    expect(chips.map((chip) => chip.style.visibility)).toEqual(['', '', ''])
    vi.unstubAllGlobals()
  })
})
