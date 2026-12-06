/** Opens a streampulse.stream page in a new tab; a page without the tabs API opens a window. */
export function openPortal(url: string): void {
  const tabs = globalThis.chrome?.tabs
  const fallback = () => { window.open(url, '_blank', 'noopener,noreferrer') }
  if (typeof tabs?.create === 'function') {
    try { void Promise.resolve(tabs.create({ url })).catch(fallback) } catch { fallback() }
  } else fallback()
}
