import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { AccountFooter } from './AccountFooter'
import { AccountSteps, LINK_JOURNEY_STEPS, SUPPORTER_JOURNEY_STEPS, accountReference } from './AccountJourney'
import { AccountSignInGate } from './AccountSignedIn'
import { accountRequest, accountErrorText, AccountError } from '../../lib/accountApi'
import { clearAccountConfirmation, getAccountConfirmation } from '../../lib/accountConfirmation'
import { clearAccountDeviceCode, getAccountDeviceCode, getAccountDeviceContinuation } from '../../lib/accountDeviceCode'
import { ACCOUNT_LINK_DEVICE_PATH, accountBillingReturnFromSearch, accountBillingSignInHref, consumeAccountBillingReturn, readAccountBillingReturn, rememberAccountBillingReturn } from '../../lib/accountBillingReturn'
import { accountSignInAge, announceAccountSignedIn, onAccountSessionSignal, RECENT_SIGN_IN_MS } from '../../lib/accountSessionSignal'
import { PRIVACY_PATH, TERMS_PATH } from '../../lib/externalLinks'
import { refreshAccountSession } from '../../lib/accountSession'
import { twitchSignInEnabled } from '../../lib/twitchSignInFlag'
import { clipPageReturnPath } from '../../lib/nativeClipsFlag'
import { beginTwitchFlow, twitchErrorCode, type TwitchErrorCode } from '../../lib/twitchSignIn'
import { TwitchButton, TwitchErrorNotice } from './TwitchSignIn'
import './account.css'

export default function AccountPage() {
  const pathname = useLocation().pathname.replace(/\/+$/, '')
  return <PublicLayout><section className="pulse-account" aria-label="StreamPulse account">
    {/* With Sign in with Twitch on, someone already signed in gets a way onward instead of the form. */}
    {pathname === '/account/sign-in' ? twitchSignInEnabled() ? <AccountSignInGate><SignIn /></AccountSignInGate> : <SignIn /> : pathname === '/account/confirm' ? <Confirm /> : <LinkDevice />}
    <AccountFooter />
  </section></PublicLayout>
}

const PILOT_SIGN_IN_NOTE = 'During the private pilot, sign-in emails are sent only to invited testers. If you’re not on the list, you won’t receive an email.'
export const FREE_TOOLS_LINE = 'Free tools work without an account.'

/**
 * /account/sign-in. Until Continue with Twitch opens, this is the invited-tester
 * email sign-in, and says so. Nothing public links here; free tools need no account.
 */
function SignIn() {
  const returnTo = accountBillingReturnFromSearch(useLocation().search)
  const navigate = useNavigate()
  // When the email is confirmed in another tab, this tab continues too, to the
  // same allowlisted destination, instead of asking the user to switch tabs.
  useEffect(() => onAccountSessionSignal(signal => {
    if (signal === 'signed-in' && returnTo) navigate(returnTo)
  }), [navigate, returnTo])
  return <>
    {twitchSignInEnabled()
      ? <SignInForm returnTo={returnTo} heading={sent => sent ? 'Check your email' : 'Sign in to StreamPulse'} sentDetail={returnTo ? 'This tab continues by itself once you confirm.' : undefined}
        withTwitch />
      : <SignInForm returnTo={returnTo} heading={sent => sent ? 'Check your email' : 'Tester sign-in'} sentDetail={returnTo ? 'This tab continues by itself once you confirm.' : undefined}
        lead={<p className="pulse-account-intro" data-testid="twitch-coming-soon">Twitch sign-in is coming soon. {FREE_TOOLS_LINE}</p>} />}</>
}

/**
 * The email sign-in form, on its own page or inside the extension-link page.
 * Embedded, the tab keeps its prepared extension code in memory while the user
 * confirms the email in another tab, then continues by itself.
 *
 * `withTwitch` (VITE_TWITCH_SIGNIN=1, sign-in page only) puts Twitch first and
 * folds the email form behind "Use email instead". The extension-link page
 * never offers it: leaving for Twitch would drop the code held in memory.
 */
function SignInForm({ returnTo, heading, intro = 'We’ll email you a link. No password needed.', sentDetail, lead, withTwitch = false }: {
  returnTo: string | null
  heading: (sent: boolean) => string
  intro?: string
  sentDetail?: string
  lead?: ReactNode
  withTwitch?: boolean
}) {
  const { search } = useLocation()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [emailOpen, setEmailOpen] = useState(() => !withTwitch || new URLSearchParams(search).get('method') === 'email')
  const emailToggled = useRef(false)
  const emailInput = useRef<HTMLInputElement>(null)
  const emailFormId = useId()
  const [twitchBusy, setTwitchBusy] = useState(false)
  const [twitchError, setTwitchError] = useState<TwitchErrorCode | null>(null)
  useEffect(() => { if (emailOpen && emailToggled.current) emailInput.current?.focus() }, [emailOpen])
  async function signInWithTwitch() {
    if (twitchBusy) return
    setTwitchBusy(true); setTwitchError(null)
    // On success the page leaves for Twitch, so the button stays busy.
    try { await beginTwitchFlow({ purpose: 'signin', returnTo }) }
    catch (failure) { setTwitchError(twitchErrorCode(failure)); setTwitchBusy(false) }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return
    setBusy(true); setError('')
    try {
      await accountRequest('/auth/start', { email: email.trim() })
      rememberAccountBillingReturn(returnTo)
      setSent(true)
    }
    catch (error) { setError(accountErrorText(error)) }
    finally { setBusy(false) }
  }
  // The pilot notice is the same static text for every address, before and after
  // sending, so it never reveals whether a given address is on the tester list.
  return <><h1>{heading(sent)}</h1>
    <p className="pulse-account-intro" data-testid="pilot-sign-in-note">{PILOT_SIGN_IN_NOTE}</p>
    {!sent && lead ? lead : null}
    {!sent && withTwitch ? <div className="pulse-account-twitch" data-testid="twitch-sign-in">
      <p className="pulse-account-intro">Keeps your saves, notes and watched streams together, on the site and in the extension.</p>
      <TwitchButton busy={twitchBusy} busyLabel="Opening Twitch…" onClick={() => void signInWithTwitch()}>Continue with Twitch</TwitchButton>
      {twitchError ? <TwitchErrorNotice code={twitchError} purpose="signin" returnTo={returnTo} current="/account/sign-in"
        onEmail={() => { emailToggled.current = true; setEmailOpen(true) }} /> : null}
      <button type="button" className="pulse-account-disclosure pulse-account-backup" aria-expanded={emailOpen} aria-controls={emailFormId}
        onClick={() => { emailToggled.current = true; setEmailOpen(open => !open) }}>Email sign-in stays as the backup.</button>
      <p className="pulse-account-privacy">
        StreamPulse receives your Twitch user ID, display name and profile picture, never your Twitch password or email. See the{' '}
        <Link to={PRIVACY_PATH}>privacy policy</Link> and <Link to={TERMS_PATH}>terms of use</Link>.
      </p>
    </div> : null}
    {sent ? <div role="status"><p className="pulse-account-intro">Open the sign-in link in this browser, then confirm. The link expires after 15 minutes.</p>{sentDetail ? <p className="pulse-account-waiting" data-testid="sign-in-waiting"><span className="pulse-account-spinner" aria-hidden="true" />{sentDetail}</p> : null}<button onClick={() => setSent(false)}>Use another email</button></div>
      : !emailOpen ? null
      : <form id={emailFormId} onSubmit={submit}><p className="pulse-account-intro">{intro}</p><label htmlFor="account-email">Email address</label>
        <input ref={emailInput} id="account-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={busy} />
        <button className="pulse-account-primary" disabled={busy}>{busy ? 'Sending…' : 'Send sign-in link'}</button>
        {/* The policy has to be reachable where the address is actually asked
            for, not only from the footer. */}
        <p className="pulse-account-privacy">
          We use your address to sign you in and to email about your account. See the{' '}
          <Link to={PRIVACY_PATH}>privacy policy</Link> and{' '}
          <Link to={TERMS_PATH}>terms of use</Link>.
        </p>
      </form>}
    {error ? <p role="alert">{error}</p> : null}</>
}

function Confirm() {
  const [token] = useState(getAccountConfirmation)
  const [returnTo, setReturnTo] = useState(readAccountBillingReturn)
  const [busy, setBusy] = useState(false)
  const [complete, setComplete] = useState(false)
  const [error, setError] = useState('')
  async function confirm() {
    if (!token || busy) return
    setBusy(true); setError('')
    try {
      await accountRequest('/auth/complete', { secret: token, confirmed: true })
      clearAccountConfirmation()
      setReturnTo(consumeAccountBillingReturn())
      setComplete(true)
      // A tab waiting on this sign-in (an extension approval or billing)
      // re-checks its session and continues; nothing secret is shared.
      announceAccountSignedIn()
      void refreshAccountSession()
    }
    catch (error) { setError(accountErrorText(error)) }
    finally { setBusy(false) }
  }
  return <><h1>{complete ? 'You’re signed in' : token ? 'Confirm your sign-in' : 'This sign-in link has expired'}</h1>
    {complete ? returnTo === ACCOUNT_LINK_DEVICE_PATH
      ? <><p className="pulse-account-intro">Go back to the StreamPulse tab where you started. It continues by itself, and you can close this tab.</p><p>That tab closed? Reopen the link from your extension’s settings, or <Link to={ACCOUNT_LINK_DEVICE_PATH}>enter the extension code here</Link>.</p></>
      : returnTo && clipPageReturnPath(returnTo)
      ? <><p className="pulse-account-intro">You can now review and comment on the clip.</p><Link className="pulse-account-button pulse-account-primary" to={returnTo}>Back to the clip</Link></>
      : returnTo
      ? <><p className="pulse-account-intro">You can now review your Supporter membership.</p><Link className="pulse-account-button pulse-account-primary" to={returnTo}>Continue to billing</Link></>
      : <><p className="pulse-account-intro">You can now link your StreamPulse extension.</p><Link className="pulse-account-button pulse-account-primary" to="/account/link-device">Link extension</Link></>
      : token ? <><p className="pulse-account-intro">Continue only if you requested this sign-in link.</p><button className="pulse-account-primary" onClick={() => void confirm()} disabled={busy}>{busy ? 'Confirming…' : 'Confirm sign-in'}</button></>
      : <><p className="pulse-account-intro">This link is missing or expired. Request a new link in this browser.</p><Link className="pulse-account-button pulse-account-primary" to={accountBillingSignInHref(returnTo)}>Send a new sign-in link</Link></>}
    {error ? <p role="alert">{error}</p> : null}
    {!complete && token ? <p className="pulse-account-standalone"><Link to={accountBillingSignInHref(returnTo)}>Request another sign-in link</Link></p> : null}</>
}

type Session = 'loading' | 'ready' | 'signed_out' | 'error'
type Device = { code: string; label: string; expiresAt: string }
type Phase = 'idle' | 'inspecting' | 'review' | 'needs_sign_in' | 'invalid' | 'approved' | 'denied'

const formatCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`
const clockTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
/** The API gives every extension request a fixed ten-minute life (device_links.go), so it was created ten minutes before it expires. */
const DEVICE_REQUEST_LIFETIME_MS = 10 * 60_000
function requestAge(requestedAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - requestedAt) / 60_000))
  return minutes < 1 ? 'less than a minute ago' : minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`
}

/**
 * Everything an approved extension's device credential can do on the API: the
 * bookmark routes accept it for saved moments and notes. When the backend's
 * synced history ships (streampulse-backend #151), its sync, settings and
 * clear routes accept the same credential; add that line then, as #78 does.
 */
function DeviceAccess() {
  return <><p>If you approve, this extension can, until you sign it out in Account &amp; devices:</p>
    <ul className="pulse-account-access" data-testid="device-access">
      <li>read your Supporter status and save your Pulse appearance</li>
      <li>see, add, change and delete your saved moments and their notes</li>
    </ul>
    <p>It cannot connect Twitch, publish a badge, or start a subscription.</p></>
}

/**
 * A Twitch account never approves a typed code (backend device_links.go): its
 * devices link by signing in with Twitch, which names the account on Twitch's
 * own page. Only Twitch accounts lack an email, so `/me` tells the page before
 * Approve; otherwise the approval's 403 does. Declining still works, so the
 * requesting app stops waiting. BrainChat has no Twitch link yet, so the card
 * names only the extension's button, and never BrainChat's unbuilt "Link with
 * Twitch", until BrainChat ships it.
 */
const signsInOnlyWithTwitch = (me: Record<string, unknown>) =>
  Array.isArray(me.signInMethods) && me.signInMethods.includes('twitch') && !me.signInMethods.includes('email')

function TwitchOnlyNote({ expired }: { expired: boolean }) {
  return <><p className="pulse-account-note" data-testid="link-twitch-only">That means it can’t approve a code. In the extension, choose Continue with Twitch instead. BrainChat can’t link to this account yet.</p>
    {/* An expired request has already ended, and Decline is disabled. */}
    {expired ? null : <p>Decline ends this request, so the app stops waiting.</p>}</>
}

function LinkDevice() {
  const navigate = useNavigate()
  const [session, setSession] = useState<Session>('loading')
  // The prepared code and its continuation stay in this tab's memory only.
  const [prepared, setPrepared] = useState(() => ({ code: getAccountDeviceCode(), then: getAccountDeviceContinuation() }))
  // Requests live ten minutes from when the extension opened this tab.
  const preparedAt = useRef(Date.now())
  // Which account the approval would go to, so a sign-in elsewhere cannot
  // silently change it without the screen saying so.
  const [accountRef, setAccountRef] = useState<string | null>(null)
  // A Twitch account can decline a request but never approve one.
  const [twitchOnly, setTwitchOnly] = useState(false)
  // Taken into this view's state once; the module holder is emptied so no
  // later mount or other code path can read it.
  useEffect(() => { clearAccountDeviceCode() }, [])
  const [code, setCode] = useState(prepared.code)
  const [device, setDevice] = useState<Device | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const confirmationHeading = useRef<HTMLHeadingElement>(null)
  // Which sign-in generation the prepared code was last reviewed under: once on
  // arrival, and once more after each new sign-in. Never on mere focus, which
  // would spend the server's small inspection allowance.
  const autoInspected = useRef(-1)
  const [signIns, setSignIns] = useState(0)
  const sessionRequest = useRef(0)
  const [now, setNow] = useState(Date.now)
  const deviceExpired = device !== null && Date.parse(device.expiresAt) <= now
  const purchase = prepared.then === 'billing'

  const checkSession = useCallback(async () => {
    const request = ++sessionRequest.current
    try {
      const me = await accountRequest('/me')
      if (request !== sessionRequest.current) return
      setAccountRef(accountReference(me.accountId))
      setTwitchOnly(signsInOnlyWithTwitch(me))
      setSession('ready')
    } catch (error) {
      if (request !== sessionRequest.current) return
      if (error instanceof AccountError && error.status === 401) {
        // Not being signed in yet is the expected first step, not an error.
        setSession('signed_out')
      } else {
        setSession('error')
      }
    }
  }, [])

  useEffect(() => {
    void checkSession()
    // Signing in happens in the email tab; when it finishes, continue here.
    const unsubscribe = onAccountSessionSignal(signal => {
      if (signal === 'signed-in') setSignIns(count => count + 1)
      void checkSession()
    })
    const wake = () => { if (!document.hidden) void checkSession() }
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      sessionRequest.current++
      unsubscribe()
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [checkSession])

  useEffect(() => {
    if (!device) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [device])
  // Also when a refused approval swaps the review for the Twitch note, so focus
  // never stays on the Approve button that just went away.
  useEffect(() => { if (device) confirmationHeading.current?.focus() }, [device, twitchOnly])

  function rejected(error: unknown) {
    if (error instanceof AccountError && error.status === 401 && error.code === 'link_invalid_or_expired') {
      // The server cannot say whether the code expired or the sign-in is older
      // than its ten-minute window for linking. A sign-in this browser recorded
      // recently points at the code; otherwise ask for a fresh sign-in first,
      // keeping the request ready in this tab.
      const age = accountSignInAge()
      const recentSignIn = age !== null && age < RECENT_SIGN_IN_MS - 30_000
      const requestTooOld = Boolean(prepared.code) && Date.now() - preparedAt.current >= 10 * 60_000
      const invalid = recentSignIn || requestTooOld
      setPhase(invalid ? 'invalid' : 'needs_sign_in')
      // A prepared code that failed cannot work again; a typed one may just need correcting.
      if (invalid && prepared.code) {
        setCode('')
        setPrepared(current => ({ code: '', then: current.then }))
      }
      setError('')
      return
    }
    if (error instanceof AccountError && error.status === 403 && error.code === 'twitch_sign_in_required') {
      // Reloading never helps here: keep the request on screen with Decline only.
      setTwitchOnly(true)
      setError('')
      return
    }
    if (error instanceof AccountError && error.status === 401) {
      setSession('signed_out')
      setPhase('idle')
      setError('')
      return
    }
    setPhase(current => current === 'inspecting' ? 'idle' : current)
    setError(accountErrorText(error))
  }

  const inspect = useCallback(async (value: string) => {
    if (busy) return
    const normalizedCode = value.replace(/-/g, '').toUpperCase()
    if (!/^[A-F0-9]{10}$/.test(normalizedCode)) { setError('Enter the ten-character code shown in the extension.'); return }
    setBusy(true); setError(''); setPhase('inspecting')
    try {
      const result = await accountRequest('/device-links/inspect', { code: normalizedCode })
      if (typeof result.label !== 'string' || typeof result.expiresAt !== 'string' || !Number.isFinite(Date.parse(result.expiresAt))) throw new Error('Invalid response')
      setDevice({ code: normalizedCode, label: result.label, expiresAt: result.expiresAt })
      setPhase('review')
    } catch (error) { rejected(error) }
    finally { setBusy(false) }
  // `rejected` reads the prepared code, so a reset must refresh this callback.
  }, [busy, prepared.code])

  // A code prepared by the extension is reviewed as soon as the session allows,
  // so the only thing left to do is the explicit decision below.
  useEffect(() => {
    if (session !== 'ready' || device || busy) return
    if (phase === 'needs_sign_in') {
      if (autoInspected.current === signIns) return
      // Signed in again: review the prepared request, or return to the code form.
      if (!prepared.code) { autoInspected.current = signIns; setPhase('idle'); return }
    } else if (phase !== 'idle' || !prepared.code || autoInspected.current >= 0) return
    autoInspected.current = signIns
    void inspect(prepared.code)
  }, [session, prepared.code, device, phase, busy, signIns, inspect])

  async function decide(approve: boolean) {
    if (!device || busy) return
    if (Date.parse(device.expiresAt) <= Date.now()) { setNow(Date.now()); return }
    setBusy(true); setError('')
    try {
      await accountRequest('/device-links/approve', { code: device.code, approve })
      setDevice(null)
      if (approve && purchase) {
        navigate('/account/billing', { state: { connected: true } })
        return
      }
      setPhase(approve ? 'approved' : 'denied')
    }
    catch (error) { rejected(error) }
    finally { setBusy(false) }
  }

  function startOver() {
    // A manually entered code keeps the purchase continuation it started with.
    setPrepared(current => ({ code: '', then: current.then }))
    setDevice(null); setCode(''); setError(''); setPhase('idle')
  }

  const waitingForCode = Boolean(prepared.code) && phase !== 'approved' && phase !== 'denied'
  const steps = purchase ? SUPPORTER_JOURNEY_STEPS : LINK_JOURNEY_STEPS
  const progress = session === 'ready'
    ? purchase ? ['done', 'current', 'todo'] as const : ['done', 'current'] as const
    : purchase ? ['current', 'todo', 'todo'] as const : ['current', 'todo'] as const
  // "Approve extension" is never the next step for a signed-in Twitch account,
  // so its steps stay hidden, while the request opens too. Signed out, or asked
  // for a fresh sign-in ("Confirm it’s you"), the steps show as they do for
  // every account, whoever was signed in before.
  const showProgress = waitingForCode && phase !== 'invalid' && !(session === 'ready' && twitchOnly && phase !== 'needs_sign_in')
  const signInWaiting = 'Keep this tab open. When you confirm in the email’s tab, this page continues by itself.'

  return <>{showProgress ? <AccountSteps labels={steps} steps={progress} /> : null}
    {session === 'loading' ? <><h1>Link your extension</h1><p role="status" className="pulse-account-waiting"><span className="pulse-account-spinner" aria-hidden="true" />Checking your account…</p></>
      : session === 'signed_out' || phase === 'needs_sign_in' ? phase === 'needs_sign_in' && session === 'ready'
        ? <SignInForm returnTo={ACCOUNT_LINK_DEVICE_PATH} heading={sent => sent ? 'Check your email' : 'Confirm it’s you'} intro="Connecting an extension needs a sign-in from the last 10 minutes. Your extension’s request stays ready in this tab." sentDetail={signInWaiting} />
        : <SignInForm returnTo={ACCOUNT_LINK_DEVICE_PATH} heading={sent => sent ? 'Check your email' : waitingForCode ? 'Sign in to connect your extension' : 'Sign in to link your extension'} intro={waitingForCode ? 'Your extension is waiting for approval. Sign in with email; no password needed.' : 'Sign in with email to link your extension. No password needed.'} sentDetail={waitingForCode ? signInWaiting : undefined} />
      : session === 'error' ? <><h1>Link your extension</h1><p role="alert">Account services could not be reached. Your extension keeps its request; try again in a moment.</p><div className="pulse-account-actions"><button className="pulse-account-primary" onClick={() => { setError(''); setSession('loading'); void checkSession() }}>Try again</button></div></>
      : phase === 'approved' ? <div role="status"><h1>Extension connected</h1><p className="pulse-account-intro">Return to your extension. It finishes connecting by itself, and you can close this tab.</p><p className="pulse-account-standalone"><Link to="/account/billing">Membership &amp; billing</Link></p></div>
      : phase === 'denied' ? <div role="status"><h1>Request declined</h1><p className="pulse-account-intro">This request cannot connect to your account.</p></div>
      : phase === 'invalid' ? <><h1>This request is no longer valid</h1><p className="pulse-account-intro">Extension requests last ten minutes and work once. Start again from your extension’s settings and this page opens with a fresh request.</p><ManualCode code={code} setCode={setCode} busy={busy} onSubmit={() => void inspect(code)} help="Or check the code and enter it again, exactly as your extension shows it." /></>
      : device ? <div className="pulse-account-review"><h1 tabIndex={-1} ref={confirmationHeading}>{twitchOnly ? 'This account signs in with Twitch' : 'Allow this extension?'}</h1><p className="pulse-account-device">{device.label}</p><p className="pulse-account-code-check"><span>Extension code</span><samp>{formatCode(device.code)}</samp></p>{accountRef && !twitchOnly ? <p className="pulse-account-code-check" data-testid="link-account"><span>Connects to Pulse account</span><samp>{accountRef}</samp></p> : null}<p className="pulse-account-meta" data-testid="device-requested">Requested at {clockTime(Date.parse(device.expiresAt) - DEVICE_REQUEST_LIFETIME_MS)} ({requestAge(Date.parse(device.expiresAt) - DEVICE_REQUEST_LIFETIME_MS, now)})</p>
        {twitchOnly ? <TwitchOnlyNote expired={deviceExpired} /> : <><p>Check that this code matches the code currently shown in your extension. Only approve a request you started yourself, just now, in your own browser. If someone sent you this link or code, decline.</p><DeviceAccess /></>}
        {deviceExpired ? <p role="status">This code has expired. Start a new connection in the extension.</p> : <p className="pulse-account-meta">Code expires at {clockTime(Date.parse(device.expiresAt))}.</p>}
        <div className="pulse-account-actions">{twitchOnly ? null : <button className="pulse-account-primary" disabled={busy || deviceExpired} onClick={() => void decide(true)}>{busy ? 'Approving…' : purchase ? 'Approve and continue' : 'Approve extension'}</button>}<button disabled={busy || deviceExpired} onClick={() => void decide(false)}>Decline</button></div>
        {error || deviceExpired ? <button className="pulse-account-text-button" disabled={busy} onClick={startOver}>Use another code</button> : null}
      </div>
      : phase === 'inspecting' || (prepared.code && autoInspected.current < 0) ? <><h1>Connect your extension</h1><p role="status" className="pulse-account-waiting"><span className="pulse-account-spinner" aria-hidden="true" />Opening your extension’s request…</p></>
      : <><h1>Link your extension</h1><ManualCode code={code} setCode={setCode} busy={busy} onSubmit={() => void inspect(code)} help="In StreamPulse settings on Twitch, open Account & Supporter and start a connection; this page then opens with the request ready. Otherwise, enter the code your extension shows." /></>}
    {error ? <p role="alert">{error}</p> : null}</>
}

function ManualCode({ code, setCode, busy, onSubmit, help }: { code: string; setCode: (value: string) => void; busy: boolean; onSubmit: () => void; help: string }) {
  return <form onSubmit={event => { event.preventDefault(); onSubmit() }}><p className="pulse-account-code-help" id="device-code-help">{help}</p><label htmlFor="device-code">Extension code</label><input id="device-code" aria-describedby="device-code-help" autoComplete="off" spellCheck={false} required maxLength={11} pattern="[A-Fa-f0-9]{5}-?[A-Fa-f0-9]{5}" value={code} onChange={event => setCode(event.target.value.toUpperCase())} placeholder="ABCDE-12345" disabled={busy} /><button className="pulse-account-primary" disabled={busy}>{busy ? 'Checking…' : 'Review extension'}</button></form>
}
