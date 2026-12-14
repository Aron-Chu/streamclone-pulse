import type { ExtensionHealthResponse } from './messages.ts'

export interface ViewerSamplingSummary {
  state: 'unknown' | 'off' | 'warming' | 'ok' | 'error'
  label: string
}

export function displayBackendVersion(version?: string): string {
  const normalized = String(version ?? '').trim()
  if (!normalized) return 'unknown version'
  return normalized.startsWith('v') ? normalized : `v${normalized}`
}

/** Display the backend's declared deployment mode without guessing from the URL. */
export function displayBackendMode(hostedMode?: boolean): string {
  if (hostedMode === true) return 'Hosted mode'
  if (hostedMode === false) return 'Local mode'
  return 'Mode unknown'
}

type Sampler = ExtensionHealthResponse['viewerSampling']

/** The settings window needs only the state, not the developer diagnostics. */
export function viewerSamplingState(sampler?: Sampler): ViewerSamplingSummary['state'] {
  if (!sampler) return 'unknown'
  if (!sampler.enabled) return 'off'
  if (sampler.lastResult === 'error' || sampler.consecutiveFailures > 0) return 'error'
  return sampler.lastResult === 'empty' || !sampler.lastSampleAt ? 'warming' : 'ok'
}

/** Aggregate-only health copy; never infers per-channel samples from Helix metadata. */
export function summarizeViewerSampling(sampler?: Sampler): ViewerSamplingSummary {
  if (!sampler) return { state: 'unknown', label: 'Viewer sampling unavailable in this backend build' }
  const state = viewerSamplingState(sampler)
  if (state === 'off') return { state, label: 'Viewer sampling is off' }
  if (state === 'error') {
    const suffix = sampler.consecutiveFailures > 0
      ? ` · ${sampler.consecutiveFailures} consecutive failure${sampler.consecutiveFailures === 1 ? '' : 's'}`
      : ''
    return { state, label: `Viewer sampler error${suffix}` }
  }
  if (state === 'warming') return { state, label: sampler.lastResult === 'empty' ? 'Viewer sampler active · no tracked live streams' : 'Viewer sampler starting' }
  const written = Math.max(0, sampler.streamsWritten)
  const age = sampler.lastSampleAgeSeconds
  const ageLabel = typeof age === 'number' && Number.isFinite(age)
    ? ` · last write ${Math.max(0, Math.round(age))}s ago`
    : ''
  return {
    state: 'ok',
    label: `Viewer sampler active · ${written} stream${written === 1 ? '' : 's'} written${ageLabel}`,
  }
}
