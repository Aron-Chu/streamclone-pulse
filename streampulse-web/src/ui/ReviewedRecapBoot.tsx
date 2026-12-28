import { createContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import reviewedMetadata from '../generated/recap-page-metadata.json'
import { resolvePageMetadata } from '../lib/pageMetadata'
import { keepUsualSummaryLocal } from '../lib/usualSummary'
import { placeServedNodes, prerenderedRecapNodes } from './reviewedRecapTemplate'

export const PlacedInPage = createContext<(placed: boolean) => void>(() => {})

/**
 * Reads the prerendered reviewed summary from the document's inert template when it matches
 * the current approved canonical path. Kept free of any generated channel HTML imports so the
 * shared entry bundle stays small across all public pages.
 */
export function readPrerenderedRecapTemplate(pathname: string, search: string): { canonicalPath: string; html: string } | null {
  const metadata = resolvePageMetadata(pathname, search)
  if (metadata.robots !== 'index,follow' || !Object.prototype.hasOwnProperty.call(reviewedMetadata, metadata.canonicalPath)) return null
  if (typeof document === 'undefined') return null
  const template = document.getElementById('reviewed-recap-summary')
  if (template instanceof HTMLTemplateElement && template.dataset.canonicalPath === metadata.canonicalPath && template.innerHTML) {
    return { canonicalPath: metadata.canonicalPath, html: template.innerHTML }
  }
  return null
}

/**
 * The summary's content, in the boot copy and in the page. When the document was served with this
 * page's summary, it is those same nodes: put back in the commit that emptied #root, then moved under
 * the page's header in the commit that places it, each time before the browser paints. The reader
 * sees no change and the summary is never drawn anew while the app starts. Otherwise (a later visit
 * in the same tab) it is written from the HTML.
 */
export function ServedSummary({ canonicalPath, html }: { canonicalPath: string; html: string }) {
  const nodes = prerenderedRecapNodes(canonicalPath)
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!host.current) return undefined
    if (nodes) placeServedNodes(host.current, nodes)
    // Before the paint, so the reader never sees the reference clock change to their own.
    return keepUsualSummaryLocal(host.current)
  }, [nodes, html])
  return nodes ? <div key="served" ref={host} /> : <div key="html" ref={host} dangerouslySetInnerHTML={{ __html: html }} />
}

/**
 * Shows the prerendered summary at the top while the page's lazy code loads, as the static
 * document did, so it never blinks out. Once the page places it under its own header, this copy steps aside.
 */
export function ReviewedRecapBoot({ children }: { children: ReactNode }) {
  const [placed, setPlaced] = useState(false)
  const { pathname, search } = useLocation()
  const boot = placed ? null : readPrerenderedRecapTemplate(pathname, search)
  return <PlacedInPage.Provider value={setPlaced}>
    {boot ? <section aria-label="Reviewed reaction summary" data-reviewed-recap-mounted>
      <ServedSummary canonicalPath={boot.canonicalPath} html={boot.html} />
    </section> : null}
    {children}
  </PlacedInPage.Provider>
}
