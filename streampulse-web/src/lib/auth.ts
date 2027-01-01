const BACKEND_OVERRIDE_KEY = 'sp.backendUrlOverride'
/**
 * Site keys no build reads any more: the removed beta-key login's, and the recent-channels list channel pages
 * wrote but nothing showed.
 */
const REMOVED_SITE_KEYS = ['sp.betaKey', 'sp.hub.recentLogins'] as const

export const DEFAULT_PRODUCTION_BACKEND_URL = 'https://api.streampulse.stream'
/**
 * The tailnet dev machine's host name, in dev builds only. Production builds fold `import.meta.env.DEV` to false
 * and drop the name; they ignore local backends anyway.
 */
const TAILNET_DEV_HOST: string | null = import.meta.env.DEV ? ['laptop', 'worker'].join('') : null

/** True for a localhost or tailnet dev StreamPulse backend; not used by default portal dev. */
export function isLocalDevBackendUrl(url: string): boolean {
  const normalized = url.trim().replace(/\/+$/, '')
  if (!normalized) return false
  try {
    const host = new URL(normalized).hostname.toLowerCase()
    return host === 'localhost' || host === '127.0.0.1' || (TAILNET_DEV_HOST !== null && host === TAILNET_DEV_HOST)
  } catch {
    return /localhost|127\.0\.0\.1|:8081/i.test(normalized)
      || (TAILNET_DEV_HOST !== null && normalized.toLowerCase().includes(TAILNET_DEV_HOST))
  }
}

/**
 * The shareable `?spBackend=` convenience is intentionally narrow. It is only
 * for a local fixture or local BFF and must be an origin, so a link cannot
 * repoint a dev page at an arbitrary remote server before the app starts
 * making credentialed calls.
 */
export function isAllowedDevBackendQueryOverride(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed || !isLocalDevBackendUrl(trimmed)) return false
  try {
    const parsed = new URL(trimmed)
    return !parsed.username && !parsed.password && parsed.pathname === '/' && !parsed.search && !parsed.hash
  } catch {
    return false
  }
}

/** The origin for an allowed `?spBackend=`, built from the known host names and a port number, never from the link's own text. */
export function devBackendQueryOrigin(url: string): string | null {
  if (!isAllowedDevBackendQueryOverride(url)) return null
  const { hostname, port, protocol } = new URL(url.trim())
  const host = ['localhost', '127.0.0.1', TAILNET_DEV_HOST].find((name) => name === hostname.toLowerCase())
  return host ? `${protocol === 'https:' ? 'https' : 'http'}://${host}${port ? `:${Number(port)}` : ''}` : null
}

/** True when `npm run dev:local` (or env) explicitly opts into localhost :8081. */
export function allowsExplicitLocalBackend(): boolean {
  return import.meta.env.DEV && import.meta.env.VITE_ALLOW_LOCAL_BACKEND === '1'
}

export function resolvePortalDefaultBackendUrl(opts?: {
  viteBackendUrl?: string
  allowLocal?: boolean
}): string {
  const fromEnv = (opts?.viteBackendUrl ?? import.meta.env.VITE_BACKEND_URL)?.trim().replace(/\/+$/, '')
  if (!fromEnv) return DEFAULT_PRODUCTION_BACKEND_URL
  if (isLocalDevBackendUrl(fromEnv)) {
    const allowLocal = opts?.allowLocal ?? allowsExplicitLocalBackend()
    return allowLocal ? fromEnv : DEFAULT_PRODUCTION_BACKEND_URL
  }
  return fromEnv
}

export const DEFAULT_BACKEND_URL = resolvePortalDefaultBackendUrl()

/**
 * Drop stale session overrides that pointed at local backend from older portal builds.
 *
 * Honours the same explicit opt-in as `getBackendUrlOverride` and
 * `setBackendUrlOverride`: with `VITE_ALLOW_LOCAL_BACKEND=1` a local override is
 * intentional and must survive startup. Without that guard this cleared the
 * override before the first request, so the documented local-backend workflow
 * silently fell back to the hosted API.
 */
export function clearStaleLocalBackendOverride(): void {
  if (import.meta.env.PROD) return
  if (allowsExplicitLocalBackend()) return
  try {
    const value = sessionStorage.getItem(BACKEND_OVERRIDE_KEY)?.trim()
    if (value && isLocalDevBackendUrl(value)) {
      sessionStorage.removeItem(BACKEND_OVERRIDE_KEY)
    }
  } catch {
    /* ignore */
  }
}

/**
 * Delete the keys removed features left in site storage, so returning visitors do not keep a dead secret or a
 * list of channels they opened. Unlike the override cleanup above this runs in production too. The extension's
 * own beta key lives in chrome.storage and is not touched here.
 */
export function clearRemovedSiteKeys(): void {
  for (const key of REMOVED_SITE_KEYS) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* storage blocked */
    }
  }
}

export function getBackendUrlOverride(): string | null {
  if (import.meta.env.PROD) return null
  if (!import.meta.env.DEV && import.meta.env.VITE_ALLOW_LOCAL_BACKEND !== '1') return null
  try {
    const value = sessionStorage.getItem(BACKEND_OVERRIDE_KEY)?.trim()
    if (!value) return null
    const normalized = value.replace(/\/+$/, '')
    if (isLocalDevBackendUrl(normalized) && !allowsExplicitLocalBackend()) return null
    return normalized
  } catch {
    return null
  }
}

export function hasSessionBackendOverride(): boolean {
  return getBackendUrlOverride() != null
}

export function setBackendUrlOverride(url: string | null): void {
  const trimmed = url?.trim().replace(/\/+$/, '') ?? ''
  if (trimmed && isLocalDevBackendUrl(trimmed) && !allowsExplicitLocalBackend()) {
    sessionStorage.removeItem(BACKEND_OVERRIDE_KEY)
    return
  }
  if (trimmed) {
    sessionStorage.setItem(BACKEND_OVERRIDE_KEY, trimmed)
  } else {
    sessionStorage.removeItem(BACKEND_OVERRIDE_KEY)
  }
}
