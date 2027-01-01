import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { chatEffectsCss, decorateLine } from '../content/chatEffectsDom.ts'
import { effectName, nextPick, surprisePick, wordsOf, type Key as Part, type Pick } from './chatEffectChoices.ts'
import { chatFramesCss } from '../content/chatFramesCss.ts'
import { CHAT_EFFECT_COLOURS, CHAT_EFFECT_MOTIONS, type ChatEffectColour, type ChatEffectsMode } from '../shared/chatEffects.ts'
import { FRAME_FAMILIES } from '../shared/chatFrameFamilies.ts'
import { CHAT_PAGE_CSS } from './chatPageCss.ts'
import { t } from './uiText.ts'

/**
 * Settings > Chat (Aron's pick, 26 Dec): three lines of chat on top, then
 * every colour, motion and frame, each drawn with the real effect by the same
 * code Twitch chat gets (chatEffectsDom.ts, chatFramesCss.ts). A pick goes
 * straight into your line and into the words to type. Only what you see is
 * stored; the message is made here and copied, or written by the FX button in
 * Twitch's chat box.
 *
 * Over Twitch it is content/chat-page.js, loaded by the Settings window
 * (src/ui/ChatPageSlot.tsx). The StreamPulse page draws it directly. The Chat
 * effects row is the window's own (`children`), so it is there before this
 * loads and if it can't.
 */
export interface ChatPageProps {
  mode: ChatEffectsMode
  /** The Chat effects card, under the lines it changes. */
  children: ReactNode
}
export type ChatPageView = (props: ChatPageProps) => ReactNode

const COLOURS = Object.keys(CHAT_EFFECT_COLOURS) as ChatEffectColour[]
/** The three parts, in the order they are typed: its name, and what it does. */
const PARTS: ReadonlyArray<[Part, string, string]> = [
  ['c', 'Colour', 'Your words in colour.'],
  ['m', 'Motion', 'How your words arrive. It plays once, then rests.'],
  ['a', 'Frame', 'A border round your message. Point at one to see it move.'],
]
const STILL = 'Motion is off for you, so nothing moves here.'
const COPIED_MS = 1_800

/** One line as Twitch draws it, for the effect code to work on. */
function chatLine(text: string, who?: string): HTMLElement {
  const line = document.createElement('div')
  const body = document.createElement('span')
  const words = document.createElement('span')
  body.setAttribute('data-a-target', 'chat-line-message-body')
  words.className = 'text-fragment'
  words.textContent = text
  body.append(words)
  if (who) {
    const name = document.createElement('span')
    name.className = 'pulse-cp-name'
    name.dataset.who = who
    name.textContent = who
    line.append(name, ': ')
  }
  line.className = 'pulse-cp-line'
  line.append(body)
  return line
}

/** Plays a line's effect once more, as pointing at it in chat does. */
const playAgain = (line: Element | null | undefined) => {
  if (line?.hasAttribute('data-sp-fx-p')) line.setAttribute('data-sp-fx-p', line.getAttribute('data-sp-fx-p') === 'a' ? 'b' : 'a')
}

/** The lines in the sample chat. `plays` changes with every pick, so yours plays from the start. */
function Lines({ text, mode, plays, still }: { text: string; mode: ChatEffectsMode; plays: number; still: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const line = (who: string, words: string, play: boolean) => {
      const made = chatLine(words, who)
      if (mode !== 'off') decorateLine(made, 'native', play ? 'a' : 's', !still)
      return made
    }
    host.current?.replaceChildren(
      line('kestrel_fm', 'that peek was so clean', false),
      line('mothwing', 'cyan:bounce: WHAT A SAVE', !plays),
      line('you', text, true),
    )
  }, [text, mode, plays, still])
  const over = (event: PointerEvent) => {
    const line = (event.target as Element).closest('[data-sp-fx-p]')
    if (line && !line.contains(event.relatedTarget as Node | null)) playAgain(line)
  }
  return <div ref={host} className="pulse-cp-chat" onPointerOver={over} />
}

/** One choice, drawn with the real effect. Still until it is pointed at or reached by keyboard. */
function Tile({ word, name, say, on, wake, still, framed }: { word: string; name: string; say?: string; on: boolean; wake?: number; still: boolean; framed: boolean }) {
  const host = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const line = chatLine(`${word}: ${framed ? 'GG' : name}`)
    decorateLine(line, 'native', 's', !still)
    host.current?.replaceChildren(line)
    if (still || wake === undefined) return
    // Opening Motion plays each one once, one after the other, so nobody has to go looking.
    const timer = window.setTimeout(() => playAgain(line), 150 + wake * 110)
    return () => window.clearTimeout(timer)
  }, [word, name, wake, still, framed])
  const play = () => { if (!still) playAgain(host.current?.firstElementChild) }
  return (
    <button type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className={framed ? 'pulse-cp-tile pulse-cp-framed' : 'pulse-cp-tile'} data-v={word}
      aria-label={name} aria-description={say ? t(say) : undefined} title={say ? `${word}: ${t(say)}` : `${word}:`} onPointerEnter={play} onFocus={play}>
      <span ref={host} aria-hidden="true" />
      {framed ? <b aria-hidden="true">{name}</b> : null}
    </button>
  )
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
/** Arrow keys, Home and End in a group with one tab stop: move there and choose it. */
function rove(event: KeyboardEvent, selector: string, now: string, choose: (value: string) => void) {
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>(selector)]
  const at = all.findIndex(button => button.dataset.v === now)
  const step = STEP[event.key]
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 : step ? (at + step + all.length) % all.length : -1
  if (next < 0) return
  event.preventDefault()
  choose(all[next].dataset.v!)
  all[next].focus()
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

export function ChatPage({ mode, children }: ChatPageProps) {
  const [pick, setPick] = useState<Pick>({ c: 'gold', m: 'wave', a: 'sign' })
  const [tab, setTab] = useState<Part>('a')
  const [plays, setPlays] = useState(0)
  const [result, setResult] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const copyAttempt = useRef(0)
  const still = useReducedMotion() || mode !== 'all'
  // The effects are written for Twitch's page, light or dark; here the ground is always dark.
  const css = useMemo(() => (chatEffectsCss() + chatFramesCss())
    .split('html.tw-root--theme-light ').join('.pulse-cp-never ').split('html:not(.tw-root--theme-light) ').join('') + CHAT_PAGE_CSS, [])
  const prefix = wordsOf(pick)

  useEffect(() => {
    if (!result) return
    const timer = window.setTimeout(() => setResult(''), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [result])

  function show(next: Pick) {
    copyAttempt.current++
    setPick(next)
    setPlays(count => count + 1)
    setResult('')
  }
  /** A press on what is already picked plays it again; None empties the part. */
  function choose(part: Part, word: string) {
    show(word === (pick[part] ?? '') ? pick : word ? nextPick(pick, part, word) : { ...pick, [part]: null })
  }
  async function copy() {
    if (!prefix) return
    const attempt = ++copyAttempt.current
    try {
      await navigator.clipboard.writeText(prefix)
      if (attempt === copyAttempt.current) setResult('Copied')
    } catch {
      if (attempt !== copyAttempt.current) return
      // No clipboard: the text is selected, so the keyboard copy is one press away.
      field.current?.focus()
      field.current?.select()
      setResult('Press Ctrl+C')
    }
  }

  const [, label, about] = PARTS.find(([part]) => part === tab)!
  const tile = (word: string, say?: string, wake?: number) =>
    <Tile key={word} word={word} name={effectName(word)} say={say} on={pick[tab] === word} wake={wake} still={still} framed={tab === 'a'} />

  // Its own box: where there is room the message stays in view beside the options, and leaves with them.
  return <div className="pulse-cp-room">
    <style>{css}</style>
    <div className="pulse-cp-page">
    <div className="pulse-cp-stick" data-chat-page>
      <Lines text={prefix + 'GG'} mode={mode} plays={plays} still={still} />
      <p className="pulse-sw-hint" id="pulse-cp-help">{t('Paste the prefix before your message. People without StreamPulse see it as typed.')}</p>
      <div className="pulse-cp-type">
        <label htmlFor="pulse-cp-text">{t('Prefix')}</label>
        <input id="pulse-cp-text" ref={field} className="pulse-settings-title-input" readOnly value={prefix} aria-label={t('Prefix')} aria-describedby="pulse-cp-help" onFocus={event => event.currentTarget.select()} />
        <button type="button" className="pulse-quiet-btn" disabled={!prefix} aria-describedby="pulse-cp-help" onClick={() => void copy()}><span aria-live="polite">{t(result || 'Copy prefix')}</span></button>
      </div>
    </div>
    {children}
    <div className="pulse-sw-card pulse-cp-make">
      <div className="pulse-cp-head">
        <p className="pulse-sw-ct">{t('Make your message')}</p>
        <button type="button" className="pulse-quiet-btn" onClick={() => show(surprisePick(pick))}>{t('Surprise me')}</button>
      </div>
      <div className="pulse-cp-slots" role="tablist" aria-label={t('Make your message')} onKeyDown={event => rove(event, '[role=tab]', tab, next => setTab(next as Part))}>
        {PARTS.map(([part, name]) => {
          const word = pick[part]
          return (
            <button key={part} type="button" role="tab" id={`pulse-cp-tab-${part}`} data-v={part} aria-selected={tab === part} aria-controls="pulse-cp-pick" tabIndex={tab === part ? 0 : -1} onClick={() => setTab(part)}>
              <span>{t(name)}</span>
              <b style={part === 'c' && word ? { color: CHAT_EFFECT_COLOURS[word as ChatEffectColour][0] } : undefined}>{word ? effectName(word) : t('None')}</b>
            </button>
          )
        })}
      </div>
      <div id="pulse-cp-pick" role="tabpanel" aria-labelledby={`pulse-cp-tab-${tab}`}>
        <div role="radiogroup" aria-label={t(label)} onKeyDown={event => rove(event, '[role=radio]', pick[tab] ?? '', word => choose(tab, word))}
          onClick={event => {
            const button = (event.target as Element).closest<HTMLElement>('[role=radio]')
            if (button) choose(tab, button.dataset.v!)
          }}>
          <div className="pulse-cp-about">
            <p>{t(tab !== 'c' && still ? STILL : about)}</p>
            <button type="button" role="radio" data-v="" aria-checked={!pick[tab]} tabIndex={pick[tab] ? -1 : 0} className="pulse-quiet-btn">{t('None')}</button>
          </div>
          {tab === 'c' ? <div key="c" className="pulse-cp-tiles pulse-cp-four">{COLOURS.map(word => tile(word))}</div>
            : tab === 'm' ? <div key="m" className="pulse-cp-tiles pulse-cp-three">{CHAT_EFFECT_MOTIONS.map((word, index) => tile(word, undefined, index))}</div>
              : FRAME_FAMILIES.map(([family, list]) => (
                <div key={family} className="pulse-cp-family">
                  <p>{t(family)}</p>
                  <div className="pulse-cp-tiles">{list.map(([word, say]) => tile(word, say))}</div>
                </div>
              ))}
        </div>
      </div>
      <p className="pulse-sw-hint">{t('The FX button in Twitch chat adds the prefix for you.')}</p>
    </div>
    </div>
  </div>
}
