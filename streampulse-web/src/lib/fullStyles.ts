/**
 * Turns on the document's full stylesheets. The build puts the served page's own rules inside the page and
 * asks for the sheets without holding the first paint (scripts/critical-css.mjs), so they wait here, already
 * downloading. They keep their place in the head: the cascade, and what Vite adds after them, stays as it
 * was with plain links. Call before the first lazy import, which looks for the sheets it needs.
 *
 * Resolves once they apply. The app must not draw before that: its own markup needs more than the served
 * page's rules. A sheet that fails is let go, as a plain link was, and the page's own rules stay on.
 */
export function turnOnFullStyles(head: ParentNode = document.head): Promise<void> {
  const waiting = [...head.querySelectorAll<HTMLLinkElement>('link[data-full-styles]')].map((link) => new Promise<boolean>((done) => {
    link.addEventListener('load', () => done(true), { once: true })
    link.addEventListener('error', () => done(false), { once: true })
    link.removeAttribute('data-full-styles')
    link.rel = 'stylesheet'
  }))
  return Promise.all(waiting).then((applied) => {
    // Every rule in it is in the sheets too.
    if (applied.every(Boolean)) head.querySelector('style[data-first-screen]')?.remove()
  })
}
