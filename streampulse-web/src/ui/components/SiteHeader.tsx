import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { ChromeGlyph } from './ChromeGlyph'
import { BrandMark } from './BrandMark'
import { DiscordMark } from './DiscordMark'
import { InstallCta } from './InstallCta'
import { AccountEntrySlot, MenuAccountSlot } from './AccountEntrySlot'
import { accountHeaderEnabled } from '../../lib/accountHeaderFlag'
import { discordInviteUrl } from '../../lib/discord'
import { HEADER_LINKS_ID, takeEarlyMenu } from '../../lib/earlyMenu'
import { capturePublicCta } from '../../lib/productAnalytics'
import { EMOTES_PATH } from '../../lib/emotesPageFlag'
import { HELP_PATH } from '../../lib/externalLinks'
import { SITE_FOOTER_ITEMS, SITE_NAV_ITEMS, type SiteNavItem } from '../../lib/siteNav'
import { navLabel, useSiteChrome } from '../../lib/siteChrome'
import { hubLinkState } from '../../lib/siteLocales'
import { sessionLayoutEnabled } from '../../lib/sessionLayoutFlag'
import './site-header.css'

const PHONE = '(max-width: 719px)'

export interface SiteHeaderProps {
  /** The id of the page's main landmark, for the skip link. */
  mainId: string
  /** The account entry's look, and the analytics id of the bar's own install button. */
  variant: 'analytics' | 'public'
  /** The bar's search, between the links and the buttons: the front page's and the Hub's docked one, or HeaderSearch. */
  dock?: ReactNode
  /** A page's own buttons in place of the bar's install (they step back while the page's own install shows). */
  install?: ReactNode
}

/**
 * Lit for the page you are on: Hub on the Hub and on every channel page under it, Emotes on its page, Moments on
 * Moments and a moment's page, Help on the help pages. "page" for the page itself, "true" for a
 * page inside that section.
 */
export function siteNavCurrent(item: SiteNavItem, pathname: string, items: readonly SiteNavItem[] = SITE_NAV_ITEMS): 'page' | 'true' | undefined {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === item.to) return 'page'
  if (item.to === '/analytics') {
    // The Emotes page is under /analytics too: where the bar lists it, it is lit there, not Hub.
    const emotes = items.some((other) => other.to === EMOTES_PATH) && (path === EMOTES_PATH || path.startsWith(`${EMOTES_PATH}/`))
    return path.startsWith('/analytics/') && !path.startsWith('/analytics/moments') && !emotes ? 'true' : undefined
  }
  // Guides and Developers are part of Help, and light it where the list has no link of their own (the bar, not the phone Menu).
  if (item.to === HELP_PATH && /^\/(?:guides|docs)(?:\/|$)/.test(path) && !items.some((other) => other.to === '/guides')) return 'true'
  return path.startsWith(`${item.to}/`) ? 'true' : undefined
}

/** Everything the phone Menu lists. */
const MENU_ITEMS = [...SITE_NAV_ITEMS, ...SITE_FOOTER_ITEMS]

/** The Hub link from a translated page tells the Hub which language page the visitor came from (board 6 Dec ★H1). */
function navLinkState(item: SiteNavItem, pathname: string) {
  return item.to === '/analytics' ? hubLinkState(pathname) : undefined
}

function onNavClick(item: SiteNavItem, pathname: string) {
  if (item.to === '/analytics' && !pathname.startsWith('/analytics')) capturePublicCta('open_analytics')
}

const never = () => () => {}
/** True in the served page (and while the app adopts it): Menu opens the bar's own links natively until the drawer can. */
const useServed = () => useSyncExternalStore(never, () => false, () => true)

/**
 * One bar on every page (board one-header ★ A, 11-24): StreamPulse goes home, Hub · Moments ·
 * Help beside it, then the page's search where it has one, the install button and Discord. On
 * phones the links move into the Menu drawer. The bar stays at the top as the page scrolls (a build without
 * the session layout keeps the older phone bar, which scrolls away).
 */
export function SiteHeader({ mainId, variant, dock, install }: SiteHeaderProps) {
  const { pathname } = useLocation()
  const chrome = useSiteChrome()
  const discord = discordInviteUrl()
  const account = accountHeaderEnabled()
  const served = useServed()
  return (
    <header
      className={account ? 'site-header site-header--account' : 'site-header'}
      data-scrolls-away={sessionLayoutEnabled() ? undefined : ''}
      data-analytics-build={variant === 'analytics' ? 'command-center-cws-2026-07-22' : undefined}
    >
      <a href={`#${mainId}`} className="sc-skip">{chrome.skipLink}</a>
      <Link to={chrome.homePath} className="site-header__brand">
        <BrandMark className="site-header__mark" size={28} />
        <span>StreamPulse</span>
      </Link>
      <nav className="site-header__links" aria-label={chrome.mainNavLabel} {...(served ? { id: HEADER_LINKS_ID, popover: 'auto' } : null)}>
        {SITE_NAV_ITEMS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            state={navLinkState(item, pathname)}
            className="site-header__link"
            aria-current={siteNavCurrent(item, pathname)}
            onClick={() => onNavClick(item, pathname)}
          >
            {navLabel(chrome, item)}
          </Link>
        ))}
      </nav>
      {dock}
      <div className="site-header__actions">
        {install ?? (
          <InstallCta
            className="site-header__install"
            label="short"
            icon="mark"
            data-cta={variant === 'analytics' ? 'chrome-install-analytics' : 'chrome-install-public-nav'}
          />
        )}
        {discord ? (
          <a href={discord} target="_blank" rel="noopener noreferrer" className="site-header__discord" aria-label={chrome.discordLabel}>
            <DiscordMark size={18} />
            <span>Discord</span>
          </a>
        ) : null}
        <SiteMenu discord={discord} pathname={pathname} />
      </div>
      <AccountEntrySlot variant={variant} />
    </header>
  )
}

/** Before the first paint, so the field never jumps to its place; the prerender has no layout to read. */
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** The bar the dock sits in: its parent, past a wrapper that only groups (display: contents, as the front page's). */
function barOf(slot: HTMLElement): HTMLElement | null {
  let bar = slot.parentElement
  while (bar && getComputedStyle(bar).display === 'contents') bar = bar.parentElement
  return bar
}

/**
 * The field on the bar's middle (11-18). Its slot is the room between the links and the buttons,
 * which is rarely centred, so the field moves toward the bar's centre line as far as the slot
 * allows, and sits right on it where the bar is wide enough. Written as --hv5-dock-shift on the
 * slot; the bars' CSS applies it. A full-width row has no room to move, so it reads 0 there.
 */
export function useBarCentre(slotRef: RefObject<HTMLDivElement | null>) {
  useBrowserLayoutEffect(() => {
    const slot = slotRef.current
    const bar = slot ? barOf(slot) : null
    if (!slot || !bar) return undefined
    const place = () => {
      const field = slot.firstElementChild
      if (!(field instanceof HTMLElement)) return
      const b = bar.getBoundingClientRect()
      const s = slot.getBoundingClientRect()
      const room = Math.max(0, (s.width - field.offsetWidth) / 2)
      const want = b.left + b.width / 2 - (s.left + s.width / 2)
      slot.style.setProperty('--hv5-dock-shift', `${Math.round(Math.max(-room, Math.min(room, want)))}px`)
    }
    place()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(place)
    ro.observe(bar)
    ro.observe(slot)
    return () => ro.disconnect()
  }, [slotRef])
}

/**
 * Buttons that step back while the page's own copy of them is on screen (the hero's install and
 * Open the Hub): they keep their places, so nothing beside them moves, and leave the tab order.
 */
export function SiteHeaderStepBack({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.inert = hidden
  }, [hidden])
  return (
    <span ref={ref} className="site-header__step" data-hidden={hidden ? '' : undefined}>
      {children}
    </span>
  )
}

/** The phone Menu: a drawer from the right with the site's pages, its information pages and Discord. */
function SiteMenu({ discord, pathname }: { discord: string | null; pathname: string }) {
  const chrome = useSiteChrome()
  const served = useServed()
  const [open, setOpen] = useState(false)
  /** Opened from the served page's links, which already stood there: the drawer doesn't slide in over them. */
  const [adopted, setAdopted] = useState(false)
  const titleId = useId()
  const panelId = useId()
  const openerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  // Close, Escape and the backdrop hand focus back to Menu; a page link leaves it to the new page.
  const restoreRef = useRef(false)

  useBrowserLayoutEffect(() => {
    if (!takeEarlyMenu()) return
    setAdopted(true)
    setOpen(true)
  }, [])
  // A new page, or a window wide enough for the bar's own links, closes it. The page it opened on is not a
  // new one: closing there too undid a tap made just as the app took over.
  const shownPath = useRef(pathname)
  useEffect(() => {
    if (shownPath.current === pathname) return
    shownPath.current = pathname
    setOpen(false)
  }, [pathname])
  useEffect(() => {
    if (!open || typeof window.matchMedia !== 'function') return undefined
    const media = window.matchMedia(PHONE)
    const update = () => {
      if (!media.matches) setOpen(false)
    }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const panel = panelRef.current
    const opener = openerRef.current
    panel?.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus()
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        restoreRef.current = true
        setOpen(false)
        return
      }
      if (event.key !== 'Tab' || !panel) return
      const nodes = [...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')]
      if (nodes.length === 0) return
      const first = nodes[0]!
      const last = nodes[nodes.length - 1]!
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = overflow
      if (restoreRef.current && opener?.isConnected) opener.focus()
      restoreRef.current = false
    }
  }, [open])

  const close = () => setOpen(false)
  const closeBack = () => {
    restoreRef.current = true
    setOpen(false)
  }
  // A link to the page already open goes nowhere, so it hands focus back to Menu like Close.
  const closeLink = (item: SiteNavItem) => {
    if (siteNavCurrent(item, pathname) === 'page') restoreRef.current = true
    setOpen(false)
  }

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        className="site-header__menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setAdopted(false)
          setOpen((value) => !value)
        }}
        {...(served ? { popovertarget: HEADER_LINKS_ID } : null)}
      >
        <ChromeGlyph name="Menu" size={18} />
        <span className="site-header__menu-label">{chrome.menu}</span>
      </button>
      {open
        ? createPortal(
            <div className="site-menu" data-adopted={adopted ? '' : undefined}>
              <button type="button" className="site-menu__backdrop" aria-label={chrome.closeMenu} tabIndex={-1} onClick={closeBack} />
              <div ref={panelRef} id={panelId} className="site-menu__panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
                <div className="site-menu__head">
                  <p id={titleId} className="site-menu__title">StreamPulse</p>
                  <button type="button" className="site-menu__close" aria-label={chrome.closeMenu} onClick={closeBack}>
                    <ChromeGlyph name="X" size={18} />
                    <span>{chrome.close}</span>
                  </button>
                </div>
                <nav className="site-menu__main" aria-label={chrome.menuPagesLabel}>
                  {SITE_NAV_ITEMS.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      state={navLinkState(item, pathname)}
                      aria-current={siteNavCurrent(item, pathname, MENU_ITEMS)}
                      onClick={() => {
                        onNavClick(item, pathname)
                        closeLink(item)
                      }}
                    >
                      {navLabel(chrome, item)}
                    </Link>
                  ))}
                </nav>
                <nav className="site-menu__more" aria-label={chrome.menuInfoLabel}>
                  {/* No account entries until Continue with Twitch is public; the header account entry
                      switch (VITE_ACCOUNT_HEADER=1) adds the one link. */}
                  <MenuAccountSlot onNavigate={close} />
                  {SITE_FOOTER_ITEMS.map((item) => (
                    <Link key={item.to} to={item.to} aria-current={siteNavCurrent(item, pathname)} onClick={() => closeLink(item)}>
                      {navLabel(chrome, item)}
                    </Link>
                  ))}
                </nav>
                {discord ? (
                  <a href={discord} target="_blank" rel="noopener noreferrer" className="site-header__discord site-menu__discord" aria-label={chrome.discordLabel}>
                    <DiscordMark size={18} />
                    <span>Discord</span>
                  </a>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
