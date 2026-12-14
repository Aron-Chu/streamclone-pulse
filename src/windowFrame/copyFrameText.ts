/**
 * Cross-origin frames can disallow the async clipboard. Copy a temporary
 * selection inside the extension on the user's click in that case. Never
 * pass a private draft or a saved link to the embedding page.
 */
export async function copyFrameText(text: string): Promise<void> {
  const policy = (document as Document & { featurePolicy?: { allowsFeature(name: string): boolean } }).featurePolicy
  if (policy?.allowsFeature('clipboard-write') !== false) {
    try { await navigator.clipboard.writeText(text); return } catch { /* copy a selection instead */ }
  }
  const back = document.activeElement as HTMLElement | null
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none'
  document.body.append(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    if (!document.execCommand('copy')) throw new Error('copy refused')
  } finally {
    field.remove()
    back?.focus({ preventScroll: true })
  }
}
