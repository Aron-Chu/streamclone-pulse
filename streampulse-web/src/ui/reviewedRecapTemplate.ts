/** The prerendered summary's own nodes, held while React empties #root (see prerenderedRecapNodes). */
let kept: { canonicalPath: string; nodes: Node[] } | null = null

/**
 * A reviewed recap's document writes its summary once, in #root, and leaves the
 * reviewed-recap-summary template empty, so crawlers that read the raw HTML see one h1.
 * Before the app replaces #root, copy that build-time summary into the template, where
 * ReviewedRecapSummary reads it, and hold on to the nodes themselves for the app's boot copy.
 * Any other page has no template and nothing happens.
 */
export function keepPrerenderedRecapSummary(root: HTMLElement): void {
  kept = null
  const template = document.getElementById('reviewed-recap-summary')
  if (!(template instanceof HTMLTemplateElement) || template.content.childNodes.length > 0) return
  if (!root.hasAttribute('data-prerendered')) return
  template.innerHTML = root.innerHTML
  const canonicalPath = template.dataset.canonicalPath
  if (canonicalPath) kept = { canonicalPath, nodes: [...root.childNodes] }
}

/**
 * The summary nodes this document was served with, for its own page only. React's first render
 * empties #root; the boot copy puts these same nodes back in that commit, and the page's own copy
 * takes them over when it places the summary, so the summary is never drawn anew while the app
 * starts (a new, larger paint of the same text becomes a later LCP).
 */
export function prerenderedRecapNodes(canonicalPath: string): Node[] | null {
  return kept?.canonicalPath === canonicalPath ? kept.nodes : null
}
