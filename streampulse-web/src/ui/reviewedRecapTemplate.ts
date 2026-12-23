/** The prerendered summary's own nodes, held while React empties #root (see prerenderedRecapNodes). */
let kept: { canonicalPath: string; nodes: Node[]; focused: HTMLElement | null; stopFollowing: () => void } | null = null

/**
 * A reviewed recap's document writes its summary once, in #root, and leaves the
 * reviewed-recap-summary template empty, so crawlers that read the raw HTML see one h1.
 * Before the app replaces #root, copy that build-time summary into the template, where
 * ReviewedRecapSummary reads it, and hold on to the nodes themselves for the app's boot copy.
 * Any other page has no template and nothing happens.
 */
export function keepPrerenderedRecapSummary(root: HTMLElement): void {
  kept?.stopFollowing()
  kept = null
  const template = document.getElementById('reviewed-recap-summary')
  if (!(template instanceof HTMLTemplateElement) || template.content.childNodes.length > 0) return
  if (!root.hasAttribute('data-prerendered')) return
  template.innerHTML = root.innerHTML
  const canonicalPath = template.dataset.canonicalPath
  if (!canonicalPath) return
  const active = document.activeElement
  const state = { canonicalPath, nodes: [...root.childNodes], focused: active instanceof HTMLElement && root.contains(active) ? active : null, stopFollowing: () => {} }
  // Until React's first commit empties #root, follow the reader: a Tab to another link, or a click on
  // an empty spot, while the app starts is what that commit must restore, never the focus held now.
  const follow = (event: FocusEvent) => {
    const target = event.target
    if (event.type === 'focusin') { state.focused = target instanceof HTMLElement ? target : null; return }
    // A blur the reader made leaves the element in place; React emptying #root does not.
    if (event.relatedTarget === null) queueMicrotask(() => {
      if (target instanceof Node && target.isConnected && document.activeElement === document.body && state.focused === target) state.focused = null
    })
  }
  root.addEventListener('focusin', follow)
  root.addEventListener('focusout', follow)
  state.stopFollowing = () => { root.removeEventListener('focusin', follow); root.removeEventListener('focusout', follow) }
  kept = state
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

/** React clears the opening document before layout effects. The later handoff moves
 * live nodes, so use the reader's current focus then, never the old selection. */
export function placeServedNodes(host: HTMLElement, nodes: Node[]): void {
  const active = document.activeElement
  const target = active === document.body && kept?.nodes === nodes ? kept.focused : active
  // Only the first placement restores the focus held through React's first commit; later ones follow the live focus.
  if (kept) { kept.focused = null; kept.stopFollowing() }
  host.replaceChildren(...nodes)
  if (target instanceof HTMLElement && host.contains(target) && document.activeElement === document.body) {
    target.focus({ preventScroll: true })
  }
}
