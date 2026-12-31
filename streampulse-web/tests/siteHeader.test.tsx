import { fireEvent, render, screen, within } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { takeEarlyMenu, watchEarlyMenu } from '../src/lib/earlyMenu'
import { SITE_NAV_ITEMS } from '../src/lib/siteNav'
import { SiteHeader, SiteHeaderStepBack, siteNavCurrent } from '../src/ui/components/SiteHeader'

function renderAt(path: string, props: { variant?: 'analytics' | 'public'; install?: ReactNode } = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SiteHeader mainId="analytics-main" variant={props.variant ?? 'analytics'} install={props.install} />
    </MemoryRouter>,
  )
}

const current = (path: string) => SITE_NAV_ITEMS.map((item) => [item.label, siteNavCurrent(item, path) ?? null])

describe('SiteHeader (one bar on every page, 11-24)', () => {
  it('names the site, sends it home, skips to the page and lists Hub, Moments and Help', () => {
    renderAt('/analytics/moments')
    expect(screen.getByRole('link', { name: 'StreamPulse' }).getAttribute('href')).toBe('/')
    expect(screen.getByRole('link', { name: 'Skip to main content' }).getAttribute('href')).toBe('#analytics-main')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Hub', '/analytics'],
      ['Moments', '/analytics/moments'],
      ['Help', '/help'],
    ])
    expect(within(nav).getByRole('link', { name: 'Moments' }).getAttribute('aria-current')).toBe('page')
    expect(within(nav).getByRole('link', { name: 'Hub' }).getAttribute('aria-current')).toBeNull()
    // No second name line, no wide-screen menu of links.
    expect(screen.queryByText('Analytics Hub')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Navigation menu' })).toBeNull()
  })

  it('keeps Hub lit on channel pages, and Moments on a moment, but not on the front page', () => {
    expect(current('/analytics')).toEqual([['Hub', 'page'], ['Moments', null], ['Help', null]])
    expect(current('/analytics/')).toEqual([['Hub', 'page'], ['Moments', null], ['Help', null]])
    expect(current('/analytics/channel/some-streamer')).toEqual([['Hub', 'true'], ['Moments', null], ['Help', null]])
    expect(current('/analytics/moments/abc')).toEqual([['Hub', null], ['Moments', 'true'], ['Help', null]])
    expect(current('/help')).toEqual([['Hub', null], ['Moments', null], ['Help', 'page']])
    expect(current('/')).toEqual([['Hub', null], ['Moments', null], ['Help', null]])
    // guides and developer pages are part of Help
    for (const path of ['/guides', '/guides/find-a-stream-moment', '/docs', '/docs/api']) {
      expect(current(path)).toEqual([['Hub', null], ['Moments', null], ['Help', 'true']])
    }
    expect(current('/docsify')).toEqual([['Hub', null], ['Moments', null], ['Help', null]])
    expect(current('/analyticsx')).toEqual([['Hub', null], ['Moments', null], ['Help', null]])
  })

  it('carries a short Add to Chrome, tagged for the page it is on', () => {
    const view = renderAt('/analytics')
    const install = within(screen.getByRole('banner')).getByRole('link', { name: 'Add to Chrome' })
    expect(install.getAttribute('data-cta')).toBe('chrome-install-analytics')
    expect(install.closest('.site-header__actions')).toBeTruthy()
    view.unmount()
    renderAt('/help', { variant: 'public' })
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Add to Chrome' }).getAttribute('data-cta'))
      .toBe('chrome-install-public-nav')
  })

  it('lets a page put its own buttons in place of the install', () => {
    renderAt('/', { variant: 'public', install: <a href="#own">Own button</a> })
    const banner = screen.getByRole('banner')
    expect(within(banner).queryByRole('link', { name: 'Add to Chrome' })).toBeNull()
    expect(within(banner).getByRole('link', { name: 'Own button' }).closest('.site-header__actions')).toBeTruthy()
  })

  it('steps buttons back without moving them: hidden, and out of the tab order', () => {
    const { rerender } = render(<SiteHeaderStepBack hidden><a href="#a">Add to Chrome</a></SiteHeaderStepBack>)
    const step = document.querySelector<HTMLElement>('.site-header__step')!
    expect(step.hasAttribute('data-hidden')).toBe(true)
    expect(step.inert).toBe(true)
    rerender(<SiteHeaderStepBack hidden={false}><a href="#a">Add to Chrome</a></SiteHeaderStepBack>)
    expect(step.hasAttribute('data-hidden')).toBe(false)
    expect(step.inert).toBe(false)
  })

  it('opens the phone menu as a drawer with the pages, then the site information', () => {
    renderAt('/analytics/channel/some-streamer')
    const menu = screen.getByRole('button', { name: 'Menu' })
    expect(menu.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(menu)
    expect(menu.getAttribute('aria-expanded')).toBe('true')
    const drawer = screen.getByRole('dialog', { name: 'StreamPulse' })
    expect(drawer.id).toBe(menu.getAttribute('aria-controls'))
    const pages = within(drawer).getByRole('navigation', { name: 'Pages' })
    expect(within(pages).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/analytics', '/analytics/moments', '/help'])
    expect(within(pages).getByRole('link', { name: 'Hub' }).getAttribute('aria-current')).toBe('true')
    const more = within(drawer).getByRole('navigation', { name: 'Site information' })
    expect(within(more).getAllByRole('link').map((a) => a.textContent)).toEqual(['Recaps', 'Guides', 'Developers', 'Status', 'Changelog', 'Privacy', 'Terms'])
    // Focus goes into the drawer, on its first stop (Close, in its head).
    expect(document.activeElement).toBe(within(drawer).getByRole('button', { name: 'Close menu' }))
  })

  it('closes the drawer with Escape or Close, handing focus back to Menu, and with a page link', () => {
    renderAt('/analytics')
    const menu = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(menu)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(menu.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(menu)

    fireEvent.click(menu)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close menu' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(menu)

    fireEvent.click(menu)
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Site information' })).getByRole('link', { name: 'Status' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('hands focus back to Menu when a drawer link is for the page already open', () => {
    renderAt('/analytics/')
    const menu = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(menu)
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Pages' })).getByRole('link', { name: 'Hub' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(menu)
  })

  it('stays at the top on phones in the session layout, and scrolls away without it', () => {
    vi.stubEnv('VITE_PUBLIC_SESSION_LAYOUT', 'on')
    const { unmount } = renderAt('/analytics')
    expect(screen.getByRole('banner').hasAttribute('data-scrolls-away')).toBe(false)
    unmount()
    vi.stubEnv('VITE_PUBLIC_SESSION_LAYOUT', '')
    renderAt('/analytics')
    expect(screen.getByRole('banner').hasAttribute('data-scrolls-away')).toBe(true)
    vi.unstubAllEnvs()
  })

  it('keeps Tab inside the open drawer', () => {
    renderAt('/analytics')
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const drawer = screen.getByRole('dialog')
    const stops = [...drawer.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')]
    stops.at(-1)!.focus()
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
    expect(document.activeElement).toBe(stops[0])
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(stops.at(-1))
  })
})

describe('Menu pressed while the page is still starting', () => {
  const header = <MemoryRouter initialEntries={['/help']}><SiteHeader mainId="main" variant="public" /></MemoryRouter>
  const drawer = () => screen.queryByRole('dialog', { name: 'StreamPulse' })

  /** The served page on screen, its Menu open or not (jsdom has no popovers, so their state is given). */
  function served(open: boolean) {
    const page = document.createElement('div')
    page.innerHTML = renderToString(header)
    document.body.append(page)
    const links = page.querySelector('nav')!
    vi.spyOn(links, 'matches').mockImplementation((selector: string) => selector === ':popover-open' ? open : Element.prototype.matches.call(links, selector))
    watchEarlyMenu()
    const toggle = (newState: string) => links.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState }))
    return { page, links, toggle }
  }

  it('the served button opens the bar’s own links without any script', () => {
    const { page, links } = served(false)
    const button = page.querySelector('.site-header__menu')!
    expect(links.getAttribute('popover')).toBe('auto')
    expect(links.id).toBeTruthy()
    expect(button.getAttribute('popovertarget')).toBe(links.id)
    page.remove()
    // The app's own bar has a drawer instead.
    render(header)
    expect(screen.getByRole('navigation', { name: 'Main' }).hasAttribute('popover')).toBe(false)
    expect(screen.getByRole('button', { name: 'Menu' }).hasAttribute('popovertarget')).toBe(false)
    expect(drawer()).toBeNull()
  })

  it.each([false, true])('stays open when the app takes over, with no second slide (strict: %s)', (strict) => {
    const { page, toggle } = served(false)
    toggle('open')
    page.remove()
    render(strict ? <StrictMode>{header}</StrictMode> : header)
    expect(drawer()).not.toBeNull()
    expect(document.querySelector('.site-menu')!.hasAttribute('data-adopted')).toBe(true)
    // Closed and opened again it is the app's own drawer.
    fireEvent.click(within(drawer()!).getByRole('button', { name: 'Close menu' }))
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(document.querySelector('.site-menu')!.hasAttribute('data-adopted')).toBe(false)
  })

  it('opened before the script ran counts, closed again does not, and only the first header gets it', () => {
    const first = served(true)
    first.page.remove()
    expect(takeEarlyMenu()).toBe(true)
    expect(takeEarlyMenu()).toBe(false)
    const second = served(true)
    second.toggle('closed')
    second.page.remove()
    render(header)
    expect(drawer()).toBeNull()
  })

  it('a tap the moment the app’s own button appears is not undone', async () => {
    const place = document.body.appendChild(document.createElement('div'))
    const act = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    act.IS_REACT_ACT_ENVIRONMENT = false
    const root = createRoot(place)
    try {
      const tapped = new Promise<void>((done) => {
        new MutationObserver((_, watch) => {
          watch.disconnect()
          place.querySelector<HTMLElement>('.site-header__menu')!.click()
          done()
        }).observe(place, { childList: true })
      })
      root.render(header)
      await tapped
      await new Promise((done) => { setTimeout(done, 50) })
      expect(drawer()).not.toBeNull()
    } finally {
      root.unmount()
      act.IS_REACT_ACT_ENVIRONMENT = true
      place.remove()
    }
  })
})
