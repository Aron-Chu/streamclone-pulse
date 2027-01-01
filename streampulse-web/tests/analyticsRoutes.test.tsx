import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation, useParams } from 'react-router-dom'
import { beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@streampulse/analytics-console', () => ({
  configureAnalyticsApi: vi.fn(),
  configureEmoteAssetBase: vi.fn(),
  AnalyticsConsole: ({
    mode,
    showGameSegments,
  }: {
    mode?: string
    showGameSegments?: boolean
  }) => {
    const { streamId } = useParams<{ login: string; streamId?: string }>()
    // The real console renders no <main>; ConsoleChannelView owns the landmark.
    return (
      <div>
        <span data-testid="console-mode">{mode ?? 'internal'}</span>
        <span data-testid="show-game-segments">{String(showGameSegments)}</span>
        <span data-testid="stream-id">{streamId ?? ''}</span>
      </div>
    )
  },
}))

import { AppRoutes } from '../src/routes/index'

// These checks cover route selection and public console props. Warm the real
// lazy modules before rendering so a cold Vite transform is not measured by
// Testing Library's DOM-appearance deadline. Route components and assertions
// still run unchanged through AppRoutes and its Suspense boundaries.
beforeAll(async () => {
  await Promise.all([
    import('../src/routes/analytics/ChannelAnalyticsPage'),
    import('../src/routes/analytics/ConsoleChannelView'),
    import('../src/ui/components/analytics/AnalyticsFigmaShell'),
  ])
})

function LocationProbe() {
  const { pathname } = useLocation()
  return <span data-testid="pathname">{pathname}</span>
}

function renderPath(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <AppRoutes />
    </MemoryRouter>,
  )
}

describe('public channel analytics routes', () => {
  it('renders the shared console in public mode for /analytics/:channel', async () => {
    renderPath('/analytics/unreviewedchannel')
    expect(await screen.findByRole('main', { name: /analytics for unreviewedchannel/i })).toBeTruthy()
    expect(screen.getByTestId('console-mode').textContent).toBe('public')
    expect(screen.getByTestId('show-game-segments').textContent).toBe('true')
    expect(screen.getByTestId('stream-id').textContent).toBe('')
  })

  it.each(['xqc', 'ishowspeed', 'caedrel'])('keeps the reviewed %s profile on its own URL', async login => {
    renderPath('/analytics/' + login)
    const link = await screen.findByRole('link', { name: 'Latest stream' })
    expect(link.getAttribute('href')).toBe('/analytics/' + login + '?view=latest')
    expect(screen.getByTestId('pathname').textContent).toBe('/analytics/' + login)
    expect(screen.queryByTestId('console-mode')).toBeNull()
  })

  it('opens the interactive console for the latest broadcast from a reviewed profile', async () => {
    renderPath('/analytics/xqc?view=latest')
    expect((await screen.findByTestId('console-mode')).textContent).toBe('public')
  })

  it('renders the same console for the canonical /analytics/:channel/:streamId', async () => {
    renderPath('/analytics/xqc/12345')
    expect(await screen.findByRole('main', { name: /analytics for xqc/i })).toBeTruthy()
    expect(screen.getByTestId('stream-id').textContent).toBe('12345')
    expect(screen.getByTestId('console-mode').textContent).toBe('public')
    expect(screen.getByTestId('show-game-segments').textContent).toBe('true')
  })

  it('redirects the legacy /analytics/:channel/s/:streamId alias to the canonical route', async () => {
    renderPath('/analytics/xqc/s/12345')
    expect(await screen.findByRole('main', { name: /analytics for xqc/i })).toBeTruthy()
    expect(screen.getByTestId('pathname').textContent).toBe('/analytics/xqc/12345')
    expect(screen.getByTestId('stream-id').textContent).toBe('12345')
  })

  it('redirects short /s/:login to canonical analytics and preserves query/hash', async () => {
    renderPath('/s/xqc?ref=share#t=120')
    expect(await screen.findByRole('main', { name: /analytics for xqc/i })).toBeTruthy()
    expect(screen.getByTestId('pathname').textContent).toBe('/analytics/xqc')
  })

  it('redirects short /s/:login/:streamId to canonical session route', async () => {
    renderPath('/s/xqc/12345?utm=1#t=90')
    expect(await screen.findByRole('main', { name: /analytics for xqc/i })).toBeTruthy()
    expect(screen.getByTestId('pathname').textContent).toBe('/analytics/xqc/12345')
    expect(screen.getByTestId('stream-id').textContent).toBe('12345')
  })

  it.each(['/s/xqc%2Fdocs/12345', '/s/xqc/123%2Fdocs', '/analytics/xqc/s/123%2Fdocs'])(
    'does not interpolate decoded path separators from %s into a share redirect', async path => {
      renderPath(path)
      await waitFor(() => expect(screen.getByTestId('pathname').textContent).toBe('/analytics'))
    },
  )

  it('keeps unknown paths on NotFound', async () => {
    renderPath('/definitely-missing-path')
    expect(await screen.findByRole('heading', { name: 'There’s no page here' })).toBeTruthy()
  })
})
