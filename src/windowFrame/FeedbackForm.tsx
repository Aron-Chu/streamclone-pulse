import { t } from '../ui/uiText.ts'
import { PulseThemedSelect } from '../ui/PulseThemedSelect.tsx'
import { themedSelectCss } from '../ui/themedSelectCss.ts'
import { usePageLanguage } from '../ui/usePageLanguage.ts'
import { copyFrameText } from './copyFrameText.ts'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { FEEDBACK_AREAS, feedbackBody, type FeedbackArea, type FeedbackBody } from '../shared/feedback.ts'
import { installedExtensionVersion } from '../shared/releaseManifest.ts'
import { NATIVE_FEEDBACK_ENABLED } from '../shared/feedbackPolicy.ts'
import { COMMUNITY_LINKS } from '../shared/portalLinks.ts'
import { STATUS_URL } from '../shared/siteUrls.ts'
import { WINDOW_FRAME_CLOSE, WINDOW_FRAME_PARENT_ORIGIN } from './frameProtocol.ts'
import { watchFrameVisibility, type FrameVisibility } from './visibilityGuard.ts'

function details() {
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : 'Other'
  const os = /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Other'
  return `v${installedExtensionVersion()} / ${browser} / ${os}`
}

function close() {
  if (parent === window) window.close()
  else parent.postMessage(WINDOW_FRAME_CLOSE, location.ancestorOrigins?.[0] === WINDOW_FRAME_PARENT_ORIGIN ? WINDOW_FRAME_PARENT_ORIGIN : location.origin)
}

const feedbackAddress = 'feedback@streampulse.stream'

function FeedbackOptions() {
  return <div className="options">
    <a href={COMMUNITY_LINKS.feedback} target="_blank" rel="noopener noreferrer">{t('Feedback options')} ↗</a>
    <a href={STATUS_URL} target="_blank" rel="noopener noreferrer">{t('Service status')} ↗</a>
  </div>
}

const errors = {
  busy: 'Too many reports. Keep this draft and try again later.',
  invalid: 'Check your message and reply address.',
  unavailable: 'Feedback is unavailable. Your draft is still here.',
  unknown: 'Couldn’t confirm submission. You can retry.',
}
const kinds = { bug: 'Report a bug', idea: 'Suggest a feature', other: 'Other' } as const

export function FeedbackForm({ initial }: { initial: FeedbackArea }) {
  usePageLanguage()
  const [kind, setKind] = useState<FeedbackBody['category']>(initial === 'general' ? 'idea' : 'bug')
  const [area, setArea] = useState<FeedbackArea>(initial)
  const [contact, setContact] = useState(false)
  const [copyNote, setCopyNote] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [discard, setDiscard] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const submit = useRef<HTMLButtonElement>(null)
  const visibility = useRef<FrameVisibility | null>(null)
  const sending = useRef(false)
  const attempt = useRef<{ draft: string; id: string } | null>(null)
  useEffect(() => {
    if (NATIVE_FEEDBACK_ENABLED && !discard && !sent && submit.current && parent !== window && location.ancestorOrigins?.[0] === WINDOW_FRAME_PARENT_ORIGIN) {
      visibility.current = watchFrameVisibility(submit.current)
    }
    return () => { visibility.current?.stop(); visibility.current = null }
  }, [discard, sent])
  function cancel() {
    if (sending.current) return
    if (form.current && !sent) {
      const data = new FormData(form.current)
      if (data.get('message') || data.get('reply')) { setDiscard(true); return }
    }
    close()
  }
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (discard) setDiscard(false)
        else cancel()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  })

  async function copyMessage() {
    const text = form.current?.querySelector('textarea')
    if (!text || !text.reportValidity()) return
    if (!text.value.trim()) { text.focus(); setCopyNote('Write a message first.'); return }
    const draft = text.value
    try {
      await copyFrameText(draft)
      if (text.value === draft) setCopyNote('Message copied. Paste it into your email.')
    } catch {
      text.focus()
      text.select()
      setCopyNote('Message selected. Use your device’s Copy command, then paste it into your email.')
    }
  }

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!NATIVE_FEEDBACK_ENABLED || sending.current || sent || discard) return
    const data = new FormData(e.currentTarget)
    if (!data.has('messageConsent') || (contact && !data.has('replyConsent'))) {
      setError('Confirm your consent before sending.')
      return
    }
    const fields = {
      area: data.get('area'), category: kind, message: String(data.get('message') ?? '').trim(),
      ...(contact ? { reply: String(data.get('reply') ?? '').trim() } : {}),
      ...(data.has('details') ? { details: details() } : {}),
    }
    if (!fields.message) { setError('Write a message first.'); return }
    if (new TextEncoder().encode(fields.message).length > 4000) { setError('Shorten your message to 4,000 bytes or less.'); return }
    const draft = JSON.stringify(fields)
    if (attempt.current?.draft !== draft) attempt.current = { draft, id: crypto.randomUUID() }
    const body = { ...fields, id: attempt.current.id }
    if (!feedbackBody(body)) { setError(errors.invalid); return }
    sending.current = true
    try {
      if (visibility.current && !await visibility.current.inView()) {
        setError('Keep the Send button fully visible, then try again.')
        return
      }
      // Do not dim or move the button until the browser has verified the actual press.
      if (!form.current || JSON.stringify([...new FormData(form.current)]) !== JSON.stringify([...data])) return
      setBusy(true)
      setError('')
      const answer = await sendBackgroundMessage({ type: 'SUBMIT_FEEDBACK', body })
      if ('type' in answer && answer.type === 'FEEDBACK') {
        if (answer.result === 'accepted') {
          attempt.current = null
          setSent(true)
        } else setError(errors[answer.result])
      } else setError(errors.unknown)
    } catch { setError(errors.unknown) }
    finally { sending.current = false; setBusy(false) }
  }

  return <main className="fb">
    <style>{css}</style>
    <header><span>StreamPulse</span><button type="button" className="x" aria-label={t('Close')} disabled={busy} onClick={cancel}>×</button></header>
    {sent ? <div className="success" role="status">
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="21" fill="#283d38"/><path d="M12 23l7 7 13-15" fill="none" stroke="#76e6bd" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg>
      <h1>{t('Thanks for the feedback')}</h1><p>{t('Your message was accepted for delivery.')}</p>
      <button autoFocus className="primary" onClick={close}>{t('Done')}</button>
    </div> : <>
      <h1>{t('Send feedback')}</h1>
      {!NATIVE_FEEDBACK_ENABLED && <p className="handoff">{t('In-app sending isn’t available yet. Write a draft here, then copy and send it by email. Nothing is transferred automatically.')}</p>}
      <form ref={form} onSubmit={send} onChange={() => { setError(''); setCopyNote(''); setDiscard(false) }}>
        <fieldset disabled={busy}>
          <input type="hidden" name="kind" value={kind} />
          <div className="choice" role="group" aria-label={t('Feedback type')}>{(Object.keys(kinds) as Array<keyof typeof kinds>).map(k =>
            <button type="button" name="category" key={k} aria-pressed={k === kind} onClick={() => { setKind(k); setDiscard(false); setError(''); setCopyNote('') }}>{t(kinds[k])}</button>)}</div>
          <div>{t('Area')}<input type="hidden" name="area" value={area} />
            <PulseThemedSelect fullWidth translateOptions ariaLabel={t('Area')} value={area} disabled={busy} onChange={next => { setArea(next); setDiscard(false); setError(''); setCopyNote('') }}
              options={(Object.keys(FEEDBACK_AREAS) as FeedbackArea[]).map(id => ({ value: id, label: FEEDBACK_AREAS[id] }))} /></div>
          <label>{t(kind === 'bug' ? 'What went wrong?' : kind === 'idea' ? 'What would you change?' : 'Your message')}
            <textarea required name="message" rows={4} maxLength={4000} placeholder={t(kind === 'bug' ? 'What did you try, and what happened instead?' : 'Tell us what would help you.')} /></label>
          {NATIVE_FEEDBACK_ENABLED ? <>
          <label className="check"><input type="checkbox" name="details" /><span>{t('Include technical details')}<small>{details()}</small></span></label>
          <div className="contact"><label className="check"><input type="checkbox" checked={contact} onChange={e => setContact(e.target.checked)} />{t('I’d like a reply')}</label>
          {contact && <input name="reply" aria-label={t('Reply email')} autoFocus required type="email" maxLength={254} autoComplete="email" placeholder={t('Email for a reply')} />}</div>
          {contact && <label className="check consent"><input type="checkbox" required name="replyConsent" />{t('I consent to being contacted at this email about this report.')}</label>}
          <label className="check consent"><input type="checkbox" required name="messageConsent" />{t('I consent to submitting this text to StreamPulse support.')}</label>
          <p>{t('Sent to StreamPulse via Resend. No chat or browsing history is attached. Leave out sensitive details.')}</p>
          </> : <>
            <p>{t('Only the message text is copied. Include the area in your email. Leave out sensitive details.')}</p>
            <div className="destination">{t('Email')} <strong>{feedbackAddress}</strong></div>
            <FeedbackOptions />
          </>}
        </fieldset>
        <div className="actions">
          {copyNote && <p role="status">{t(copyNote)}</p>}
          {error && <div role="alert">{t(error)} <FeedbackOptions /></div>}
          {discard ? <footer><button type="button" onClick={() => setDiscard(false)}>{t('Keep writing')}</button><button type="button" className="warn" onClick={close}>{t('Discard draft')}</button></footer>
          : <footer><button type="button" onClick={cancel} disabled={busy}>{t('Cancel')}</button>
            {NATIVE_FEEDBACK_ENABLED ? <button ref={submit} type="submit" className="primary" disabled={busy}>{t(busy ? 'Sending…' : error ? 'Try again' : 'Send feedback')}</button>
            : <><button className="copy" type="button" onClick={copyMessage}>{t('Copy message')}</button>
              <a className="primary" href={'mailto:' + feedbackAddress} rel="noreferrer">{t('Open email app')}</a></>}</footer>}
        </div>
      </form>
    </>}
  </main>
}

const css = `
html,body,#root{height:100%;overflow:auto;scrollbar-width:none;background:#101011;color-scheme:dark}
.fb,.fb *{box-sizing:border-box}
.fb{width:min(100%,448px);min-height:100%;margin:auto;padding:18px 24px 12px;font:14px/1.4 Inter,system-ui,sans-serif;color:#f7f6fa}
.fb header,.fb footer,.fb .choice,.fb .check{display:flex;align-items:center;gap:9px}
.fb .handoff{margin:0 0 12px;color:#ddddde}
.fb .destination{font-size:13px;overflow-wrap:anywhere}
.fb .options{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px}
.fb .consent{font-size:13px}
.fb footer .copy{background:#333334}
.fb footer a.primary{font-size:13px;font-weight:600;text-decoration:none;min-height:36px;padding:8px 18px;border-radius:99px}
.fb header{justify-content:space-between;color:#c2c2c3;font-weight:650;font-size:13px}
.fb h1{font-size:22px;letter-spacing:-.6px;line-height:1.2;margin:2px 0 18px}
.fb fieldset{border:0;padding:0;margin:0;min-width:0;display:grid;gap:13px}
.fb button,.fb textarea,.fb input{font:inherit;color:inherit}
.fb textarea,.fb input[type=email]{display:block;margin-top:5px;border:0;width:100%;background:#222224;padding:10px 14px;border-radius:14px}
.fb textarea{resize:vertical;min-height:85px}
.fb button{background:none;border:0;border-radius:99px;font-size:13px;font-weight:600;min-height:36px;padding:7px 12px;cursor:pointer}
.fb .x{font:22px/1 system-ui;width:36px;padding:0;color:#c2c2c3}
.fb .choice{padding:3px;background:#222224;border-radius:99px;gap:2px}
.fb .choice button{flex:auto;min-width:0;overflow-wrap:anywhere;padding:6px 3px;color:#c2c2c3;font-size:12px}
.fb button[aria-pressed=true]{background:#47474a;color:#fff}
.fb button:hover{background-color:#333334}
.fb :focus-visible{outline:2px solid #fff;outline-offset:2px}
.fb button:disabled{cursor:wait}
.fb .check{align-items:start;cursor:pointer}
.fb input[type=checkbox]{margin:2px 0 0;width:16px;height:16px;flex-shrink:0;accent-color:#fff}
.fb small,.fb p,.fb [role=alert]{display:block;font-size:12px;color:#b3b3b4;margin:2px 0 0}
.fb [role=alert],.fb .warn{color:#ffa89b}
.fb a{color:#fff;white-space:nowrap}
.fb .contact{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.fb .contact input[type=email]{flex:1 1 190px;min-width:0;margin:0}
.fb form:has([role=alert]) fieldset{gap:9px}
.fb form:has([role=alert]) textarea{height:85px}
.fb .actions{position:sticky;bottom:0;background:#101011;padding:10px 0;margin-top:7px}
.fb .actions [role=alert]{margin:0 0 10px}
.fb footer{justify-content:flex-end;flex-wrap:wrap;gap:6px}
.fb .actions [role=status]{margin:0 0 8px;color:#ddddde}
.fb fieldset{scroll-margin-bottom:110px}
.fb input,.fb textarea{scroll-margin-bottom:130px}
.fb .primary{background:#fff;color:#0b0b0c;padding-inline:18px}
.fb .primary:hover{background:#dcdcde}
.fb .pulse-themed-select{margin-top:5px}
.fb .pulse-themed-select-trigger{background:#222224;border-radius:14px;font-size:14px;font-weight:500;min-height:40px;padding:0 14px}
.fb .success{text-align:center;padding:20% 0}
.fb .success h1{margin:15px 0 6px}
.fb .success button{margin-top:25px}
${themedSelectCss}
@keyframes pulse-select-menu-enter{from{opacity:0;transform:translateY(-3px) scale(.98)}}
@media(prefers-reduced-motion:no-preference){.fb .success svg{animation:confirm .2s ease-out}@keyframes confirm{from{opacity:0;transform:translateY(4px)}}}
`
