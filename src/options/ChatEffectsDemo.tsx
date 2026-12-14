import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  CHAT_EFFECTS_KEY,
  CHAT_EFFECT_COLOURS,
  CHAT_EFFECT_MOTIONS,
  chatEffectsMode,
  getChatEffectsMode,
  type ChatEffectColour,
  type ChatEffectMotion,
  type ChatEffectsMode,
} from '../shared/chatEffects.ts'
import { CHAT_EFFECTS_STYLE_ID, chatEffectsCss, decorateLine, type ChatEffectPlay } from '../content/chatEffectsDom.ts'
import { BUTTON_RESULT_MS } from '../ui/buttonSet.ts'

/**
 * The chat effects tutorial under "Show chat effects": pick a colour and a
 * motion, see one sample chat line with the effect, and copy what to type.
 * The line is drawn the way Twitch draws a chat line and decorated by the
 * same code the chat uses (chatEffectsDom.ts), so it shows the real effect.
 * A pick plays the motion once; nothing moves at rest. Reduced motion shows
 * the colour only (chatEffectsCss() turns the motion off).
 */

export const SAMPLE_NAME = 'sample_viewer'
export const SAMPLE_MESSAGE = 'GG'
const COLOURS = Object.keys(CHAT_EFFECT_COLOURS) as ChatEffectColour[]
/** Shown where "Copied" goes when the clipboard refuses and the text is selected instead. */
export const COPY_BY_HAND = 'Press Ctrl+C (⌘C on Mac) to copy'
const OFF_NOTE = 'Effects are off in your chat, so you see messages as typed.'
const COLOURS_NOTE = 'Colours only is on, so your chat shows the colour without the motion.'

/** What to type: the colour, then the motion, each with a colon, then the message. */
export function chatEffectText(colour: ChatEffectColour | null, motion: ChatEffectMotion | null, message = SAMPLE_MESSAGE): string {
  const prefix = `${colour ? `${colour}:` : ''}${motion ? `${motion}:` : ''}`
  return prefix ? `${prefix} ${message}` : message
}

/** One chat line as Twitch draws it, with the real effect added. */
export function renderSampleLine(doc: Document, text: string, play: ChatEffectPlay): HTMLElement {
  const line = doc.createElement('div')
  line.className = 'pulse-fx-line'
  const name = doc.createElement('span')
  name.className = 'pulse-fx-name'
  name.textContent = SAMPLE_NAME
  const body = doc.createElement('span')
  body.setAttribute('data-a-target', 'chat-line-message-body')
  const fragment = doc.createElement('span')
  fragment.className = 'text-fragment'
  fragment.textContent = text
  body.append(fragment)
  line.append(name, doc.createTextNode(': '), body)
  decorateLine(line, 'native', play)
  return line
}

function useChatEffectsMode(): ChatEffectsMode {
  const [mode, setMode] = useState<ChatEffectsMode>('all')
  useEffect(() => {
    let mounted = true
    void getChatEffectsMode().then(value => { if (mounted) setMode(value) })
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'sync' && CHAT_EFFECTS_KEY in changes) setMode(chatEffectsMode(changes[CHAT_EFFECTS_KEY].newValue))
    }
    chrome.storage?.onChanged?.addListener(changed)
    return () => {
      mounted = false
      chrome.storage?.onChanged?.removeListener(changed)
    }
  }, [])
  return mode
}

function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const list = matchMedia(query)
    const changed = () => setReduced(list.matches)
    list.addEventListener?.('change', changed)
    return () => list.removeEventListener?.('change', changed)
  }, [])
  return reduced
}

/** A colour chip's dot: the effect colour on dark chat (the options page has no light theme). */
const colourDot = (colour: ChatEffectColour): string => CHAT_EFFECT_COLOURS[colour][0]

function Chips<T extends string>({ label, options, value, onPick, dot }: { label: string; options: readonly T[]; value: T | null; onPick: (next: T | null) => void; dot?: (option: T) => string }) {
  return (
    <div className="pulse-fx-chips" role="group" aria-label={label}>
      <span className="pulse-fx-chips-label" aria-hidden="true">{label}</span>
      <span className="pulse-fx-chip-row">
        {options.map(option => (
          <button key={option} type="button" className="pulse-fx-chip" aria-pressed={option === value} onClick={() => onPick(option === value ? null : option)}>
            {dot ? <span className="pulse-fx-chip-dot" style={{ background: dot(option) }} aria-hidden="true" /> : null}
            {option}
          </button>
        ))}
      </span>
    </div>
  )
}

export function ChatEffectsDemo() {
  const [colour, setColour] = useState<ChatEffectColour | null>('gold')
  const [motion, setMotion] = useState<ChatEffectMotion | null>('wave')
  const [picks, setPicks] = useState(0)
  const [result, setResult] = useState<'idle' | 'copied' | 'manual'>('idle')
  const mode = useChatEffectsMode()
  const reduced = useReducedMotion()
  const lineHost = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const text = chatEffectText(colour, motion)

  // The effect styles go where the sample line is: the page's head on the
  // StreamPulse page, or Pulse's own shadow root in the Settings window over
  // Twitch, which page styles can't reach.
  useEffect(() => {
    const root = lineHost.current?.getRootNode()
    const shadow = typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot ? root : null
    if ((shadow ?? document).getElementById(CHAT_EFFECTS_STYLE_ID)) return
    const style = document.createElement('style')
    style.id = CHAT_EFFECTS_STYLE_ID
    style.textContent = chatEffectsCss()
    ;(shadow ?? document.head).append(style)
  }, [])

  // A fresh line per pick, so its motion plays once from the start; the first one is still.
  useLayoutEffect(() => {
    lineHost.current?.replaceChildren(renderSampleLine(document, text, picks ? 'a' : 's'))
  }, [text, picks])

  // "Copied" returns to Copy after the button set's result time; the manual hint stays long enough to act on.
  useEffect(() => {
    if (result === 'idle') return
    const timer = window.setTimeout(() => setResult('idle'), result === 'copied' ? BUTTON_RESULT_MS : BUTTON_RESULT_MS * 3)
    return () => window.clearTimeout(timer)
  }, [result])

  function pick(set: () => void) {
    set()
    setResult('idle')
    setPicks(count => count + 1)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setResult('copied')
    } catch {
      // No clipboard: the text is selected, so the keyboard copy is one press away.
      field.current?.focus()
      field.current?.select()
      setResult('manual')
    }
  }

  const note = mode === 'off'
    ? OFF_NOTE
    : reduced
      ? 'Reduced motion is on, so you see the colour only.'
      : mode === 'colours' ? COLOURS_NOTE : null

  return (
    <div className="pulse-fx-demo" data-chat-effects-demo>
      <p className="pulse-fx-how">Start your message with a colour, a motion or both, like <code>gold:wave: GG</code>.</p>
      {/* Never a plain "GG": clearing the last pick lands on the first effect. whisper's grey replaces a colour, so picking one clears the other. */}
      <Chips label="Colour" options={COLOURS} value={colour} onPick={next => pick(() => { setColour(next ?? (motion ? null : COLOURS[0])); if (next && motion === 'whisper') setMotion(null) })} dot={colourDot} />
      <Chips label="Motion" options={CHAT_EFFECT_MOTIONS} value={motion} onPick={next => pick(() => { setMotion(next); if (next === 'whisper' || (!next && !colour)) setColour(next ? null : COLOURS[0]) })} />
      <div className="pulse-fx-sample">
        <span className="pulse-fx-sample-label">Sample</span>
        <div ref={lineHost} className="pulse-fx-sample-line" data-chat-effects-sample />
        <p className="pulse-fx-plain"><span>On plain Twitch</span> <span className="pulse-fx-plain-line">{SAMPLE_NAME}: {text}</span></p>
      </div>
      <div className="pulse-fx-type">
        <label className="pulse-fx-type-label" htmlFor="settings-chat-effects-type">Type this</label>
        <input id="settings-chat-effects-type" ref={field} className="pulse-settings-title-input pulse-fx-type-field" readOnly value={text} onFocus={event => event.currentTarget.select()} />
        <button type="button" className="pulse-quiet-btn pulse-fx-copy" onClick={() => void copy()}>
          <span key={result} className={result === 'idle' ? undefined : 'pulse-fx-copied'} aria-live="polite">
            {result === 'copied'
              ? <><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>Copied</>
              : result === 'manual' ? COPY_BY_HAND : 'Copy'}
          </span>
        </button>
      </div>
      {note
        ? <p className="pulse-fx-note" data-chat-effects-note>{note}</p>
        // Its space is kept, unseen, so turning effects on or off moves nothing below.
        : <p className="pulse-fx-note" aria-hidden="true" style={{ visibility: 'hidden' }}>{OFF_NOTE}</p>}
    </div>
  )
}
