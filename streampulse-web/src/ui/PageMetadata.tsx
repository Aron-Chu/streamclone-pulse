import { useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { onPageRegistered, registeredPages, resolvePageMetadata } from '../lib/pageMetadata'
import { pageAlternates, pageLocale } from '../lib/siteLocales'

const SITE_ORIGIN = 'https://streampulse.stream'

function upsertMeta(
  selector: string,
  attribute: 'name' | 'property',
  key: string,
  value: string,
): void {
  let element = document.head.querySelector<HTMLMetaElement>(selector)
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attribute, key)
    document.head.appendChild(element)
  }
  element.setAttribute('content', value)
}

export function PageMetadata() {
  const { pathname, search } = useLocation()
  const pages = useSyncExternalStore(onPageRegistered, registeredPages, registeredPages)

  useEffect(() => {
    const metadata = resolvePageMetadata(pathname, search)
    const robots = metadata.draft ? 'noindex,nofollow' : metadata.robots
    const canonicalUrl = new URL(metadata.canonicalPath, SITE_ORIGIN).toString()
    document.title = metadata.title
    upsertMeta('meta[name="description"]', 'name', 'description', metadata.description)
    upsertMeta('meta[name="robots"]', 'name', 'robots', robots)
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', metadata.title)
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', metadata.description)
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl)
    upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', metadata.title)
    upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', metadata.description)

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.appendChild(canonical)
    }
    canonical.href = canonicalUrl

    // A translated page names its language and lists its other versions; any other page is English with none.
    document.documentElement.lang = pageLocale(metadata.canonicalPath)
    for (const link of document.head.querySelectorAll('link[rel="alternate"][hreflang]')) link.remove()
    if (robots === 'index,follow') {
      for (const alternate of pageAlternates(metadata.canonicalPath)) {
        const link = document.createElement('link')
        link.rel = 'alternate'
        link.hreflang = alternate.hreflang
        link.href = new URL(alternate.path, SITE_ORIGIN).toString()
        document.head.appendChild(link)
      }
    }
  }, [pathname, search, pages])

  return null
}
