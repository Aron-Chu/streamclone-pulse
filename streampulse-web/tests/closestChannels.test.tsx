import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

const hub = vi.hoisted(() => ({ usePublicHubData: vi.fn() }))
vi.mock('../src/hooks/usePublicHubData', () => hub)

import { ClosestChannels } from '../src/ui/components/analytics/ClosestChannels'

const show = (login: string, liveChannels: Array<{ login: string; displayName: string }> = []) => {
  hub.usePublicHubData.mockReturnValue({ data: { liveChannels } })
  return render(<MemoryRouter><ClosestChannels login={login} /></MemoryRouter>).container
}
afterEach(cleanup)

it('offers the live channel a typo is nearest to', () => {
  expect(show('fromixyouknow', [{ login: 'formixyouknow', displayName: 'ForMixYouKnow' }, { login: 'xqc', displayName: 'xQc' }]).textContent).toBe('Did you mean ForMixYouKnow?')
  expect(screen.getByRole('link').getAttribute('href')).toBe('/analytics/formixyouknow')
})

it('offers a channel whose name only differs by an underscore, though it is not live', () => {
  expect(show('caseoh').textContent).toMatch(/^Did you mean caseoh_?\?$/i)
  expect(screen.getByRole('link').getAttribute('href')).toMatch(/^\/analytics\/caseoh_/)
})

it('says nothing when no name is close', () => {
  expect(show('zzzqqqxx1', [{ login: 'xqc', displayName: 'xQc' }]).textContent).toBe('')
})
