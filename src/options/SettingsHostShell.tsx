import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type SyntheticEvent } from 'react'
import { flushSync } from 'react-dom'
import { t } from '../ui/uiText.ts'
import { POLICY_LINKS } from '../shared/portalLinks.ts'
import type { PageParts } from '../ui/settingsWindow/sections.tsx'
import { ACCOUNT_PAGE, ROWS, SECTIONS, type RowId } from '../ui/settingsWindow/settingsIndex.ts'
import { SettingsPage, type PageFrame, type PageSection, type PageSectionId } from '../ui/settingsWindow/SettingsWindow.tsx'
import { SupporterBanner } from './SupporterCrownBanner.tsx'

/**
 * A section of the StreamPulse page, as its address names it. Panel keeps the
 * page's old address, #pulse, which the worker and older links open; the
 * window calls it 'panel'.
 */
export type PageKey = 'pulse' | 'chart' | 'watch' | 'chat' | 'privacy' | 'updates' | PageSectionId

const toWindow = (key: PageKey): PageSection => key === 'pulse' ? 'panel' : key
const toKey = (section: PageSection): PageKey => section === 'panel' ? 'pulse' : section

/**
 * Addresses that name a place inside a section. They stay in the address:
 * #pulse-background lands on the panel title (PulseBanner.tsx), #moments-history
 * opens My Moments on History, #moments-storage lights its history storage.
 */
const PLACES: ReadonlyMap<string, PageKey> = new Map([['wallpapers', 'supporter'], ['pulse-background', 'pulse'], ['moments-history', 'moments'], ['moments-storage', 'moments']])

function keys(developer: boolean): PageKey[] {
  return [...SECTIONS.map(item => toKey(item.id)), 'supporter', 'moments', ...(ACCOUNT_PAGE ? ['account' as const] : []), ...(developer ? ['developer' as const] : [])]
}

export function initialSection(developer = false): PageKey {
  if (typeof window === 'undefined') return 'pulse'
  const hash = window.location.hash.replace(/^#/, '')
  // Help & Feedback is gone (2026-10-11): an old #help link lands on Updates & help.
  if (hash === 'help') return 'updates'
  // No sign-in in this build: what there is of an account is on Supporter.
  if (hash === 'account' && !ACCOUNT_PAGE) return 'supporter'
  return PLACES.get(hash) ?? (keys(developer).includes(hash as PageKey) ? hash as PageKey : 'pulse')
}

/** The row an address lights; `focus` when the address changed after the page opened. */
function landing(focus: boolean): { row: RowId; focus: boolean } | null {
  return typeof window !== 'undefined' && window.location.hash === '#moments-storage' ? { row: 'history', focus } : null
}

const noParts = (): PageParts => ({})

/**
 * The StreamPulse page (board settings-window, Phase 2): the Settings window,
 * shown as the page itself, with the page's own sections in its sidebar and
 * its own rows working in place (`useParts`). Each section has an address
 * (#pulse, #chart, … #moments); Back and Forward move between them.
 */
export function SettingsHostShell({
  children,
  developer = false,
  loadSection,
  useParts = noParts,
}: {
  /**
   * The section's page-side content: Supporter, My Moments, Account, Developer.
   * `supporterPerks` is the banner's membership check, shared so the page polls once; undefined until it answers.
   */
  children?: ReactNode | ((activeSection: PageKey, supporterPerks: boolean | undefined) => ReactNode)
  /** Development builds: the Developer section. */
  developer?: boolean
  /**
   * Starts loading a section's code: a promise while it loads, nothing once it
   * is in (settingsSections.tsx). A section opens when its code is in, and
   * anything that opens a section starts its load when pointed at or focused.
   */
  loadSection?: (section: PageKey) => Promise<void> | undefined
  /** Builds the page's own rows (a hook: called once per render, always). */
  useParts?: () => PageParts
}) {
  const [activeSection, setActiveSection] = useState<PageKey>(() => initialSection(developer))
  const [land, setLand] = useState<PageFrame['land']>(null)
  const requestedSection = useRef<PageKey>()
  const [supporterPerks, setSupporterPerks] = useState<boolean>()
  // Set by a switch from outside the sidebar (the Supporter banner), so focus goes to the new section's tab.
  const focusTab = useRef(false)
  const parts = useParts()

  /**
   * Opens a section now when its code is in. Otherwise it opens the moment the
   * code arrives, in one step as if it had been there, unless another section
   * was asked for meanwhile.
   */
  function whenReady(section: PageKey, open: () => void): void {
    requestedSection.current = section
    const loading = loadSection?.(section)
    if (!loading) return open()
    void loading.then(() => {
      if (requestedSection.current === section) flushSync(open)
    })
  }

  /**
   * Pointing at or focusing anything that opens a section starts loading its
   * code: a sidebar tab, the Supporter banner, or a link on the page such as
   * My Moments' Connect account (#account).
   */
  function preloadSection(event: SyntheticEvent): void {
    const opener = event.target instanceof Element ? event.target.closest('[data-sw-section], [data-settings-host-banner], a[href^="#"]') : null
    const id = opener?.getAttribute('data-settings-host-banner') ?? opener?.getAttribute('data-sw-section') ?? opener?.getAttribute('href')?.slice(1)
    const key = id ? toKey(id as PageSection) : null
    if (key && keys(developer).includes(key)) void loadSection?.(key)
  }

  useEffect(() => {
    function syncFromHash(event?: Event): void {
      const nextSection = initialSection(developer)
      const hash = window.location.hash.replace(/^#/, '')
      if (!PLACES.has(hash) && hash !== nextSection) window.history.replaceState(null, '', `#${nextSection}`)
      const place = landing(event !== undefined)
      whenReady(nextSection, () => {
        setActiveSection(nextSection)
        if (place) setLand(place)
      })
    }
    window.addEventListener('hashchange', syncFromHash)
    window.addEventListener('popstate', syncFromHash)
    syncFromHash()
    return () => {
      window.removeEventListener('hashchange', syncFromHash)
      window.removeEventListener('popstate', syncFromHash)
    }
  }, [developer, loadSection])

  useEffect(() => {
    if (!focusTab.current) return
    focusTab.current = false
    document.querySelector<HTMLElement>('.pulse-sw [role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
  }, [activeSection])

  function focusSettings(event: MouseEvent<HTMLAnchorElement>): void {
    const target = document.getElementById('settings-content')
    if (!target) return
    event.preventDefault()
    target.focus()
    target.scrollIntoView({ block: 'start' })
  }

  function navigateToSection(id: PageKey): void {
    whenReady(id, () => {
      if (activeSection !== id) window.history.pushState(null, '', `#${id}`)
      setActiveSection(id)
    })
  }

  const tabs: PageFrame['tabs'] = [
    { id: 'supporter', name: 'Supporter' },
    { id: 'moments', name: ROWS.moments.label },
    ...(ACCOUNT_PAGE ? [{ id: 'account' as const, name: ROWS.account.label }] : []),
    ...(developer ? [{ id: 'developer' as const, name: 'Developer' }] : []),
  ]

  return (
    <div className="pulse-host" data-host-active-section={activeSection} onPointerOver={loadSection ? preloadSection : undefined} onFocus={loadSection ? preloadSection : undefined}>
      <a className="pulse-settings-skip-link" href="#settings-content" onClick={focusSettings}>Skip to settings</a>
      <SettingsPage
        section={toWindow(activeSection)}
        tabs={tabs}
        onSection={section => navigateToSection(toKey(section))}
        parts={parts}
        land={land}
        after={<>
          {/* Under the section's last card, and only while sales are open. My Moments is a working page; the row stays off it. */}
          {activeSection !== 'supporter' && activeSection !== 'moments' && activeSection !== 'account'
            ? <SupporterBanner onOpen={() => { focusTab.current = true; navigateToSection('supporter') }} onPerks={setSupporterPerks} />
            : null}
          <footer className="pulse-host-footer">
            <span>{t('StreamPulse extension settings')}</span>
            <a href={POLICY_LINKS.support} target="_blank" rel="noopener noreferrer">{t('Support')}</a>
            <a href={POLICY_LINKS.privacy} target="_blank" rel="noopener noreferrer">{t('Privacy')}</a>
            <a href={POLICY_LINKS.terms} target="_blank" rel="noopener noreferrer">{t('Terms')}</a>
          </footer>
        </>}
      >
        {typeof children === 'function' ? children(activeSection, supporterPerks) : children}
      </SettingsPage>
    </div>
  )
}
