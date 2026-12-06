import { Suspense, type ComponentType, type ReactNode } from 'react'

/**
 * A settings section whose code loads the first time it is needed. `load()`
 * starts the import and settles when it is over; `ready()` says whether the
 * section can render right now. `Component` renders it and suspends while the
 * code is on its way. Unlike React.lazy, a section that is ready renders on the
 * first try, so a page that waits for `load()` before rendering never shows a
 * fallback, and an import that fails shows a small error in the section's place
 * instead of taking the page down. The next `load()` tries the import again.
 */
export interface LazySection<P extends object> {
  load: () => Promise<void>
  ready: () => boolean
  Component: ComponentType<P>
}

export function lazySection<P extends object>(importer: () => Promise<ComponentType<P>>): LazySection<P> {
  let Loaded: ComponentType<P> | undefined
  let failed = false
  let loading: Promise<void> | undefined
  const load = () => loading ??= importer().then(
    component => { Loaded = component },
    () => {
      failed = true
      loading = undefined
    },
  )
  function Component(props: P) {
    if (Loaded) return <Loaded {...props} />
    if (failed) return <SectionLoadError />
    throw load()
  }
  return { load, ready: () => Loaded !== undefined, Component }
}

/** In the section's place when its code could not load; the rail and the other sections keep working. */
function SectionLoadError() {
  return (
    <div className="pulse-settings-host-connection" role="status" data-section-load-error="true">
      <p className="pulse-settings-status-fail">Could not load this section.</p>
      <button type="button" className="pulse-secondary-btn" onClick={() => location.reload()}>Reload</button>
    </div>
  )
}

/**
 * Holds the section's place while its code loads, which the page normally
 * waits out before showing a section: a full screen tall, so the footer stays
 * below the fold and nothing jumps when the section arrives.
 */
export function SectionLoading({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div aria-busy="true" style={{ minHeight: '100vh' }} />}>{children}</Suspense>
}
