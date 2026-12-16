// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { PageRows } from './helpers/pageRows.tsx'
import { diagnosticsOffered, isDiagnosticsConsentEnabled } from '../src/shared/diagnosticsConsent.ts'
import { emitExtensionDiagnostic } from '../src/shared/extensionDiagnostics.ts'
import {
  emitAnalyticsEvents,
  requestExtensionErrorShownAnalytics,
  requestPulseLoadCompletedAnalytics,
  setAnalyticsTransportForTest,
} from '../src/shared/extensionAnalytics.ts'

it('hides both choices and sends nothing even with a prior grant', async () => {
  const send = vi.fn(async () => ({ ok: true }))
  const transport = vi.fn(async () => undefined)
  const host = document.createElement('div')
  const root = createRoot(host)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('chrome', {
    runtime: { id: 'fixture', getManifest: () => ({ version: '0.3.1' }), sendMessage: send },
    storage: {
      local: { get: async (key: string) => ({ [key]: { schemaVersion: 2, enabled: true, granted: true, updatedAt: 1 } }) },
      session: { get: async () => ({}) },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  })
  setAnalyticsTransportForTest(transport)
  try {
    await act(async () => { root.render(<PageRows sections={['privacy']} />) })
    expect(host.textContent?.length).toBeGreaterThan(20)
    expect(host.textContent).not.toMatch(/Share anonymous product usage|Share crash diagnostics/)
    for (const target of ['cws', 'edge', 'firefox']) expect(diagnosticsOffered(target)).toBe(false)
    expect(await isDiagnosticsConsentEnabled()).toBe(false)
    send.mockClear()
    requestPulseLoadCompletedAnalytics()
    requestExtensionErrorShownAnalytics()
    await emitAnalyticsEvents(['pulse_load_completed', 'extension_error_shown'])
    await emitExtensionDiagnostic({ feature: 'overlay', event: 'uncaught_error', error: 'type_error', send })
    expect(send).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  } finally {
    setAnalyticsTransportForTest(null)
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
