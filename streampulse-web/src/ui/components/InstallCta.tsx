import { useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_INSTALL_STORE, INSTALL_STORE_NAMES, detectInstallStore, installStoreUrl, type InstallStore } from '../../lib/installBrowser'
import { storeLinkPageForPath } from '../../lib/publicSiteConfig'
import { capturePublicCta } from '../../lib/productAnalytics'
import { useSiteChrome } from '../../lib/siteChrome'
import { useBrowserReady } from '../hooks/useBrowserReady'

// Keep each locale's punctuation and word order around real links, including in the prerender.
export function DesktopInstallLinks({ children, className = 'sl-hero__desk' }: {
  className?: string
  children: (chrome: ReactNode, edge: ReactNode, firefox: ReactNode) => ReactNode
}) {
  return <p className={className}>{children(
    <InstallCta store="chrome" label="name" data-cta="chrome-install-link" />,
    <InstallCta store="edge" label="name" data-cta="edge-install-link" />,
    <InstallCta store="firefox" label="name" data-cta="firefox-install-link" />,
  )}</p>
}

export type InstallCtaProps = {
  className?: string
  /** "long": Add StreamPulse to Chrome; "short": Add to Chrome; "name": Chrome in a sentence. */
  label?: 'long' | 'short' | 'name'
  /** "mark" draws the store's browser mark before the label. */
  icon?: 'mark' | ReactNode
  /** A fixed store, for per-browser links. Otherwise the visitor's browser picks it. */
  store?: InstallStore
  /** Extra class for layout tests (nav vs hero vs analytics). */
  'data-cta'?: string
}

/**
 * The one public-site install button. It shows the visitor's own browser's
 * store after load (Chrome until then, the label keeps its width) and always
 * opens the public listing in a new tab, never chrome://. Does not claim or
 * detect whether the extension is installed.
 */
export function InstallCta({
  className,
  label = 'long',
  icon,
  store: fixedStore,
  'data-cta': dataCta = 'chrome-install',
}: InstallCtaProps) {
  const chrome = useSiteChrome()
  const [detected, setDetected] = useState<InstallStore>(DEFAULT_INSTALL_STORE)
  useEffect(() => {
    if (!fixedStore) setDetected(detectInstallStore())
  }, [fixedStore])
  const store = fixedStore ?? detected
  // The prerender writes 'home' for every page; a hydrated page keeps that until React has taken over.
  const browserReady = useBrowserReady()
  const page = browserReady ? storeLinkPageForPath(window.location.pathname) : 'home'
  const href = installStoreUrl(store, page)
  const name = INSTALL_STORE_NAMES[store]
  return (
    <a
      className={className}
      href={href}
      aria-label={label === 'name' ? chrome.installLong(name) : undefined}
      target="_blank"
      rel="noopener noreferrer"
      data-cta={dataCta}
      data-store={store}
      data-store-listing={href}
      data-cws-listing={store === 'chrome' ? href : undefined}
      onClick={() => capturePublicCta('install_extension')}
    >
      {icon === 'mark' ? <span className={`${store}-mark`} aria-hidden="true" /> : icon}
      <span className="install-cta__label">{label === 'name' ? name : label === 'short' ? chrome.installShort(name) : chrome.installLong(name)}</span>
    </a>
  )
}
