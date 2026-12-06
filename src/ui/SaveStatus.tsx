import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * One save confirmation for every control in full settings. Once the write has
 * resolved, a tick draws beside the control that changed (240 ms), holds, and
 * fades after 1.6 s; with reduced motion it appears whole and goes without a
 * fade. Its slot is always rendered (and its width reserved in the
 * stylesheet), so it never moves the rows around it. A failure stays until the
 * next change, on its own full-width line in the control's row, so it never
 * takes width from the label or pushes the control onto a new line.
 *
 * `leaving` is the fade: the word stays for the exit motion and the live
 * region says nothing new, then the slot is empty again.
 */
export type SaveState = 'idle' | 'saved' | 'leaving' | 'failed'

export const SAVE_FAILED = 'Could not save; changes were reverted.'

/** How long the tick holds before it fades (board MO4). */
export const SAVE_TICK_MS = 1_600
/** The fade, matching --pulse-motion-exit. */
const SAVE_TICK_EXIT_MS = 140

export function useSaveStatus(): [SaveState, (ok: boolean) => void] {
  const [state, setState] = useState<SaveState>('idle')
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const report = useCallback((ok: boolean) => {
    window.clearTimeout(timer.current)
    setState(ok ? 'saved' : 'failed')
    if (!ok) return
    timer.current = window.setTimeout(() => {
      setState('leaving')
      timer.current = window.setTimeout(() => setState('idle'), SAVE_TICK_EXIT_MS)
    }, SAVE_TICK_MS)
  }, [])
  return [state, report]
}

/**
 * The inline tick and "Saved" slot, plus the failure line unless `failure` is
 * false; a row whose control sits below its label renders `SaveFailure` after
 * the control instead.
 */
export function SaveStatus({ state, saved = 'Saved', failed = SAVE_FAILED, failure = true }: {
  state: SaveState
  saved?: string
  failed?: string
  failure?: boolean
}) {
  const shown = state === 'saved' || state === 'leaving'
  return (
    <>
      <span className="pulse-save-status pulse-settings-saved" data-save-state={state} role="status">
        <svg className="pulse-save-tick" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M3 8.5l3.2 3.2L13 4.8" />
        </svg>
        {shown ? saved : ''}
      </span>
      {failure ? <SaveFailure state={state} failed={failed} /> : null}
    </>
  )
}

export function SaveFailure({ state, failed = SAVE_FAILED }: { state: SaveState; failed?: string }) {
  return state === 'failed'
    ? <span className="pulse-save-failure pulse-settings-status-fail" role="alert">{failed}</span>
    : null
}
