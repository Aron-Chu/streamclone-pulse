import { PulseThemedSelect } from '../ui/PulseThemedSelect.tsx'
import { useEffect, useRef, useState } from 'react'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { backgroundErrorMessage } from '../shared/backgroundResponse.ts'
import {
  DEFAULT_BACKEND_URL,
  DEFAULT_POLL_INTERVAL_MS,
  POLL_INTERVAL_OPTIONS_MS,
  getBackendUrl,
  getPollIntervalMs,
  setBackendUrl,
  setPollIntervalMs,
} from '../shared/storage.ts'
import {
  clearPulseDebugLog,
  getPulseDebugEnabled,
  getPulseDebugLog,
  setPulseDebugEnabled,
  type PulseDebugEntry,
} from '../shared/pulseDebug.ts'
import { PulseSectionCard } from '../ui/PulseSectionCard.tsx'
import { DEVICE_LINK_ENABLED } from '../shared/deviceLink.ts'
import { deviceLinkWithCode } from '../shared/portalLinks.ts'
import type { SupporterAccountState } from '../shared/supporterAccount.ts'
import { ACCOUNT_PAGE } from '../ui/settingsWindow/settingsIndex.ts'
import { openPortal } from './openPortal.ts'
import { useAccountConnection } from './useAccountConnection.ts'
import { usePortalOrigin } from './usePortalOrigin.ts'

export function DeveloperTools() {
  const [backendUrl, setBackendUrlState] = useState(DEFAULT_BACKEND_URL)
  const [pollMs, setPollMsState] = useState(DEFAULT_POLL_INTERVAL_MS)
  const [debugLogging, setDebugLogging] = useState(false)
  const [debugLog, setDebugLog] = useState<PulseDebugEntry[]>([])
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    void Promise.all([getBackendUrl(), getPollIntervalMs(), getPulseDebugEnabled()]).then(
      ([url, interval, debug]) => {
        setBackendUrlState(url)
        setPollMsState(interval)
        setDebugLogging(debug)
        if (debug) void refreshDebugLog()
      },
    )
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current)
    }
  }, [])

  function showStatus(message: string): void {
    if (timerRef.current != null) window.clearTimeout(timerRef.current)
    setStatus(message)
    timerRef.current = window.setTimeout(() => setStatus(''), 2_500)
  }

  async function refreshDebugLog(): Promise<void> {
    setDebugLog(await getPulseDebugLog())
  }

  async function toggleDebugLogging(enabled: boolean): Promise<void> {
    await setPulseDebugEnabled(enabled)
    setDebugLogging(enabled)
    if (enabled) await refreshDebugLog()
    else setDebugLog([])
  }

  function readSaved() {
    return Promise.all([getBackendUrl(), getPollIntervalMs()])
  }

  async function testAndApply(): Promise<void> {
    setBusy(true)
    let previous: Awaited<ReturnType<typeof readSaved>> | undefined
    try {
      previous = await readSaved()
      await Promise.all([setBackendUrl(backendUrl), setPollIntervalMs(pollMs)])
      const response = await sendBackgroundMessage({ type: 'HEALTH', force: true })
      const failure = backgroundErrorMessage(response, 'backend_test_failed')
      if (failure || !('type' in response) || response.type !== 'HEALTH' || !response.ok) throw new Error(failure ?? 'backend_test_failed')
      showStatus('Developer tools applied')
    } catch {
      if (!previous) {
        // The saved settings could not even be read: the extension was reloaded or updated under this page.
        showStatus('Test failed. Reload this page and try again.')
        return
      }
      const [previousUrl, previousInterval] = previous
      setBackendUrlState(previousUrl)
      setPollMsState(previousInterval)
      try {
        await Promise.all([setBackendUrl(previousUrl), setPollIntervalMs(previousInterval)])
        showStatus('Test failed; previous settings restored')
      } catch {
        // The extension was reloaded or updated under this page: storage is gone until it reloads.
        showStatus('Test failed. Reload this page and try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section data-settings-section="developer" data-developer-tools="true" className="pulse-settings-flat-section">
      <PulseSectionCard title="Developer tools" headingLevel={2}>
        <div className="pulse-settings-field">
          <label className="pulse-settings-label" htmlFor="settings-backend-url">Backend URL</label>
          <div className="pulse-settings-input-row">
            <input id="settings-backend-url" className="pulse-settings-input" value={backendUrl} onChange={event => setBackendUrlState(event.target.value)} />
            <button type="button" className="pulse-secondary-btn" onClick={() => setBackendUrlState(DEFAULT_BACKEND_URL)}>Hosted</button>
          </div>
          <span className="pulse-settings-hint">Changes apply only after a successful Test &amp; Apply.</span>
        </div>
        <div className="pulse-settings-field">
          <label className="pulse-settings-label" htmlFor="settings-poll-interval">Polling cadence</label>
          <PulseThemedSelect id="settings-poll-interval" ariaLabel="Polling cadence" value={String(pollMs)} onChange={value => setPollMsState(Number(value))} options={POLL_INTERVAL_OPTIONS_MS.map(value => ({ value: String(value), label: `${value / 1_000}s` }))} />
          <span className="pulse-settings-hint">Supported development cadences: 15, 30, or 60 seconds.</span>
        </div>
        <div className="pulse-settings-toggle-row">
          <div><label className="pulse-settings-label" htmlFor="settings-debug-logging">Debug logging</label><span className="pulse-settings-hint">Stores bounded Pulse troubleshooting events locally.</span></div>
          <input id="settings-debug-logging" type="checkbox" className="pulse-settings-toggle" checked={debugLogging} onChange={event => void toggleDebugLogging(event.target.checked)} />
        </div>
        <div className="pulse-settings-actions-row">
          <button type="button" className="pulse-secondary-btn" disabled={!debugLogging} onClick={() => void refreshDebugLog()}>Refresh log</button>
          <button type="button" className="pulse-secondary-btn" disabled={!debugLogging || debugLog.length === 0} onClick={() => void clearPulseDebugLog().then(refreshDebugLog)}>Clear log</button>
        </div>
        {debugLogging && debugLog.length > 0 ? <pre className="pulse-settings-debug-log">{debugLog.slice(-20).map(entry => `${new Date(entry.ts).toLocaleTimeString()} [${entry.level}] ${entry.step}\n${entry.message}`).join('\n\n')}</pre> : null}
        <div className="pulse-settings-actions-row">
          <button type="button" className="pulse-primary-btn" disabled={busy} onClick={() => void testAndApply()}>{busy ? 'Testing…' : 'Test & Apply'}</button>
          {status ? <span className="pulse-settings-hint" role="status">{status}</span> : null}
        </div>
        {DEVICE_LINK_ENABLED ? <TesterAccount /> : null}
      </PulseSectionCard>
    </section>
  )
}

/** What the tester field says for each account state; signed out needs no line. */
function testerLine(account: SupporterAccountState | null): string | null {
  if (!account) return 'Checking the connection…'
  switch (account.state) {
    case 'linked': return `This extension is connected. Sign out from ${ACCOUNT_PAGE ? 'Account' : 'Supporter'}.`
    case 'pending': return `Finish on streampulse.stream. If it asks for a code, it is ${account.code}.`
    case 'denied': return 'The last request was declined. You can start again.'
    case 'expired': return 'The last code expired before it was approved. Start again for a new one.'
    case 'relink_required': return 'This extension was disconnected from its StreamPulse account.'
    case 'unavailable': return account.reason === 'not_deployed' ? 'Account linking is not available on this server yet.' : 'The account service is unavailable. Try again in a moment.'
    case 'error': return 'The account service could not be reached.'
    default: return null
  }
}

/**
 * Invited testers connect this extension to a StreamPulse account with a
 * one-time code approved on streampulse.stream. It is never a purchase, so it
 * sits here, not on the Supporter offer. Supporter shows the same
 * pending code and the connection once it is approved.
 */
function TesterAccount() {
  const { account, busy, request } = useAccountConnection()
  const portalOrigin = usePortalOrigin()
  const opening = useRef(false)
  useEffect(() => {
    if (!opening.current || busy || !account) return
    opening.current = false
    if (account.state === 'pending') openPortal(deviceLinkWithCode(account.code, portalOrigin))
  }, [account, busy, portalOrigin])
  const line = testerLine(account)
  const notDeployed = account?.state === 'unavailable' && account.reason === 'not_deployed'
  return (
    <div className="pulse-settings-field" data-tester-account>
      <span className="pulse-settings-label">Tester account</span>
      <span className="pulse-settings-hint">For invited testers with a StreamPulse account: connect this extension with a one-time code from streampulse.stream. This is not a purchase.</span>
      {line ? <span className="pulse-settings-hint" role="status">{line}</span> : null}
      <div className="pulse-settings-actions-row">
        {account?.state === 'pending'
          ? <>
            <a className="pulse-secondary-btn" href={deviceLinkWithCode(account.code, portalOrigin)} target="_blank" rel="noopener noreferrer">Open streampulse.stream</a>
            <button type="button" className="pulse-secondary-btn" disabled={busy} onClick={() => void request('cancel')}>Cancel</button>
          </>
          : account && account.state !== 'linked' && !notDeployed
            ? <button type="button" className="pulse-secondary-btn" disabled={busy} aria-busy={busy || undefined} onClick={() => { opening.current = true; void request('start') }}>{busy ? 'Connecting…' : 'Connect tester account'}</button>
            : null}
      </div>
    </div>
  )
}
