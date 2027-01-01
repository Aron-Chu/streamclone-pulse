import { useEffect, useRef, useState, type FormEvent } from 'react'
import { buildTwitchTimestampLink, type TimestampLinkResult } from '../../lib/twitchTimestampLink'
import { captureTimestampLinkBuilt } from '../../lib/productAnalytics'
import { giveBack, takeEarlyField } from '../../lib/earlySearch'
import { TimestampToolFeedback } from '../../ui/components/TimestampToolFeedback'
import './growth-guides.css'

/** The builder's words. English by default; a translated guide passes its own. */
export interface TimestampBuilderCopy {
  sectionLabel: string
  videoLabel: string
  videoHelp: string
  timeLabel: string
  timeHelp: string
  /** For a translated guide: the two input errors, by field. English shows the builder's own messages. */
  videoError?: string
  timeError?: string
  submit: string
  /** Under the button. A translated guide says this in its intro. */
  privacy?: string
  resultLabel: string
  resultTitle: (time: string) => string
  outputLabel: string
  copy: string
  open: string
  copied: string
  copyFailed: string
  resultNote: string
}

export const ENGLISH_TIMESTAMP_BUILDER_COPY: TimestampBuilderCopy = {
  sectionLabel: 'Timestamp link builder',
  videoLabel: 'Twitch VOD link or video ID',
  videoHelp: 'Use a /videos/ link or the number at the end of it.',
  timeLabel: 'Start time',
  timeHelp: 'Enter 1:23:45, 23:45, 1h23m45s or whole seconds. Leave blank to keep an existing timestamp.',
  submit: 'Build timestamp link',
  privacy: 'Your link and time stay in this browser.',
  resultLabel: 'Your timestamp link',
  resultTitle: time => `Your link starts at ${time}`,
  outputLabel: 'Timestamped Twitch link',
  copy: 'Copy link',
  open: 'Open on Twitch',
  copied: 'Link copied.',
  copyFailed: 'Copy is unavailable here. The link is selected; copy it with your browser or keyboard.',
  resultNote: 'Before sharing, open the link on Twitch to check the scene and who can watch it.',
}

/**
 * The Twitch VOD timestamp link builder: a replay link and a player time in, a
 * clean link out. The replay link and time stay in the browser. The builder
 * does not check that the replay exists. A translated guide passes its words
 * and leaves out the English feedback question.
 */
export function TimestampLinkBuilder({ copy: words = ENGLISH_TIMESTAMP_BUILDER_COPY, feedback = true }: { copy?: TimestampBuilderCopy; feedback?: boolean } = {}) {
  const [video, setVideo] = useState('')
  const [timestamp, setTimestamp] = useState('')
  const [exact, setResult] = useState<TimestampLinkResult | null>(null)
  const [context, setContext] = useState(false)
  const result = context && exact?.ok
    ? buildTwitchTimestampLink(exact.videoId, String(Math.max(0, exact.seconds - 10))) : exact
  const [copyStatus, setCopyStatus] = useState('')
  const [hasCopied, setHasCopied] = useState(false)
  const [reel, setReel] = useState<string[]>([])
  const copyButton = useRef<HTMLButtonElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const timeInput = useRef<HTMLInputElement>(null)
  const output = useRef<HTMLTextAreaElement>(null)
  const copyGeneration = useRef(0)
  // A replay link pasted, or a time typed, while the page was still starting up.
  useEffect(() => {
    for (const [id, set, field] of [['vod-link', setVideo, videoInput], ['vod-time', setTimestamp, timeInput]] as const) {
      const early = takeEarlyField(id)
      if (!early || !field.current) continue
      giveBack(field.current, early)
      set(early.value)
    }
  }, [])
  // Wait for React to mount the output or its error description before moving focus.
  useEffect(() => {
    if (!exact) return
    const field = exact.ok ? copyButton.current : exact.field === 'video' ? videoInput.current : timeInput.current
    field?.focus({ preventScroll: true })
    field?.scrollIntoView?.({ block: 'center', behavior: 'instant' })
  }, [exact])

  function submit(event: FormEvent) {
    event.preventDefault()
    copyGeneration.current += 1
    const next = buildTwitchTimestampLink(video, timestamp)
    setContext(false); setResult(next); setCopyStatus('')
    if (next.ok) captureTimestampLinkBuilt()
  }
  function change(set: (value: string) => void, value: string) { copyGeneration.current += 1; set(value); setResult(null); setCopyStatus('') }
  async function copy() {
    if (!result?.ok) return
    const generation = ++copyGeneration.current
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(result.url)
      if (generation === copyGeneration.current) { setCopyStatus(words.copied); setHasCopied(true) }
    } catch {
      if (generation !== copyGeneration.current) return
      output.current?.focus(); output.current?.select()
      setCopyStatus(words.copyFailed)
    }
  }
  const failed = result?.ok === false ? result : null
  // Under the field it is about: below both, a wrong link reads as a wrong time.
  const error = failed && <p id="timestamp-error" role="alert" className="timestamp-form__error">{(failed.field === 'video' ? words.videoError : words.timeError) ?? failed.message}</p>
  return <section id="builder" className="timestamp-builder" aria-label={words.sectionLabel}>
    <form className="timestamp-form" onSubmit={submit} noValidate>
      <div><label htmlFor="vod-link">{words.videoLabel}</label>
        <input ref={videoInput} id="vod-link" type="text" autoComplete="off" spellCheck={false} maxLength={2048} value={video}
          onChange={event => change(setVideo, event.target.value)} placeholder="https://www.twitch.tv/videos/…"
          aria-invalid={result?.ok === false && result.field === 'video'} aria-describedby={`vod-link-help${result?.ok === false && result.field === 'video' ? ' timestamp-error' : ''}`} />
        {failed?.field === 'video' && error}
        <p id="vod-link-help">{words.videoHelp}</p></div>
      <div><label htmlFor="vod-time">{words.timeLabel}</label>
        <input ref={timeInput} id="vod-time" type="text" inputMode="text" autoComplete="off" spellCheck={false} maxLength={64} value={timestamp}
          onChange={event => change(setTimestamp, event.target.value)} placeholder="1:23:45"
          aria-invalid={result?.ok === false && result.field === 'time'} aria-describedby={`vod-time-help${result?.ok === false && result.field === 'time' ? ' timestamp-error' : ''}`} />
        {failed?.field === 'time' && error}
        <p id="vod-time-help">{words.timeHelp}</p></div>
      <div><button type="submit" className={result?.ok ? 'btn btn-secondary' : 'btn btn-primary'}>{words.submit}</button>
        {words.privacy && <p>{words.privacy}</p>}</div>
    </form>
    {result?.ok ? <section className="timestamp-result" aria-label={words.resultLabel} aria-live="polite">
      <h2>{words.resultTitle(result.displayTime)}</h2>
      {words === ENGLISH_TIMESTAMP_BUILDER_COPY && exact?.ok && exact.seconds > 0 &&
        <button type="button" className="btn btn-secondary" onClick={() => {
          copyGeneration.current += 1
          setCopyStatus('')
          setContext(!context)
        }}>{context ? 'Use original time (' + exact.displayTime + ')' : exact.seconds < 10 ? 'Include the start of the video' : 'Start 10 seconds earlier'}</button>}
      <label htmlFor="timestamp-result">{words.outputLabel}</label>
      <textarea ref={output} id="timestamp-result" rows={3} readOnly spellCheck={false} value={result.url} onFocus={event => event.currentTarget.select()} />
      <div className="public-document__actions"><button ref={copyButton} type="button" className="btn btn-primary" onClick={copy}>{words.copy}</button>
        <a className="btn btn-secondary" href={result.url} target="_blank" rel="noopener noreferrer">{words.open}</a></div>
      {words === ENGLISH_TIMESTAMP_BUILDER_COPY &&
        <button type="button" className="btn btn-secondary" disabled={reel.includes(result.url) || reel.length >= 12}
          onClick={() => setReel([...reel, result.url])}>
          {reel.includes(result.url) ? 'Added to list' : reel.length >= 12 ? 'List full' : 'Add to replay list'}
        </button>}
      <p role="status">{copyStatus}</p>
      <p>{words.resultNote}</p>
    </section> : null}
    {words === ENGLISH_TIMESTAMP_BUILDER_COPY && reel.length > 0 &&
      <section className="timestamp-result" aria-label="Replay list">
        <h2>Replay list ({reel.length}/12)</h2>
        <p>Build another link to add it here. Copy the list before leaving this page.</p>
        <label htmlFor="replay-list">Links for your editor</label>
        <textarea id="replay-list" rows={Math.min(reel.length * 2, 8)} readOnly
          value={reel.join('\n')} onFocus={event => event.currentTarget.select()} />
        <button type="button" className="btn btn-secondary" onClick={() => {
          setReel(reel.slice(0, -1))
          if (reel.length === 1) (output.current ?? timeInput.current)?.focus()
        }}>Remove last link</button>
      </section>}
    {feedback && hasCopied ? <TimestampToolFeedback returnFocus={() => (copyButton.current ?? videoInput.current)?.focus()} /> : null}
  </section>
}
