/**
 * The header's search on every page that has none of its own (a stream, Moments, Emotes, Help, recaps…). It is a plain
 * button drawn as the Hub's docked field until someone uses it; then the real field (HeaderSearchField: the Hub's own
 * box) and the live channels load and take its place, with the cursor in it. What is typed while they load shows in the
 * button and moves to the field, an Enter included. A page view asks for nothing extra.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useSiteChrome } from '../../../lib/siteChrome'
import { useBarCentre } from '../SiteHeader'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent)

/** What was typed before the field was there to take it. */
export interface HeaderSearchEarly { value: string; submitted: boolean }

type Field = ComponentType<{ focusRequest: number; early: HeaderSearchEarly }>

const never = () => () => {}

const loadField = () => import('./HeaderSearchField')

export function HeaderSearch() {
  const { search: words } = useSiteChrome()
  // The served page can't know the keyboard, so a Mac's key comes once the page is up.
  const mac = useSyncExternalStore(never, () => IS_MAC, () => false)
  const slotRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const loading = useRef(false)
  const [early, setEarly] = useState<HeaderSearchEarly>({ value: '', submitted: false })
  const [Field, setField] = useState<Field | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')
  // Each press of the button or Ctrl/⌘K puts the cursor in the field.
  const [focusRequest, setFocusRequest] = useState(0)
  useBarCentre(slotRef)

  const open = useCallback(() => {
    setFocusRequest((n) => n + 1)
    if (loading.current) return
    buttonRef.current?.focus() // Ctrl/⌘K from elsewhere, and Safari, which doesn't focus a pressed button
    loading.current = true
    setState('loading')
    void loadField().then(
      (module) => setField(() => module.HeaderSearchField),
      () => {
        loading.current = false // the next press tries again
        setState('failed')
      },
    )
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.shiftKey) return
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return
      event.preventDefault()
      open()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (state !== 'loading' || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Enter') {
      event.preventDefault()
      setEarly((was) => ({ ...was, submitted: Boolean(was.value.trim()) }))
    } else if (event.key === 'Escape') setEarly({ value: '', submitted: false })
    else if (event.key === 'Backspace') setEarly((was) => ({ value: [...was.value].slice(0, -1).join(''), submitted: false }))
    else if ([...event.key].length === 1) {
      event.preventDefault() // a space would press the button
      setEarly((was) => ({ value: was.value + event.key, submitted: false }))
    }
  }

  if (Field) return <Field focusRequest={focusRequest} early={early} />
  const failed = state === 'failed'
  return (
    <div ref={slotRef} className="header-search">
      <button
        ref={buttonRef}
        type="button"
        aria-label={failed ? words.failed : words.label}
        aria-busy={state === 'loading' || undefined}
        // The field's code starts on its way as someone reaches for it; a failure here is the press's to report.
        onPointerEnter={() => void loadField().catch(() => {})}
        onKeyDown={onKeyDown}
        onBlur={() => setEarly((was) => (was.submitted ? { ...was, submitted: false } : was))}
        onClick={open}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <span className="header-search__words" data-typed={early.value && !failed ? '' : undefined}>{early.value && !failed ? early.value : failed ? words.failed : words.words}</span>
        <kbd aria-hidden="true">{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
    </div>
  )
}
