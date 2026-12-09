/**
 * A reviewed recap's document writes its summary once, in #root, and leaves the
 * reviewed-recap-summary template empty, so crawlers that read the raw HTML see one h1.
 * Before the app replaces #root, copy that build-time summary into the template, where
 * ReviewedRecapSummary reads it. Any other page has no template and nothing happens.
 */
export function keepPrerenderedRecapSummary(root: HTMLElement): void {
  const template = document.getElementById('reviewed-recap-summary')
  if (!(template instanceof HTMLTemplateElement) || template.content.childNodes.length > 0) return
  if (!root.hasAttribute('data-prerendered')) return
  template.innerHTML = root.innerHTML
}
