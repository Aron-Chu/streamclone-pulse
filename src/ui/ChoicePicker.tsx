import { t } from './uiText.ts'
import type { KeyboardEvent, ReactNode } from 'react'

/**
 * One implementation of the segmented preference pickers: the detailed choice
 * cards the Settings window and All settings both draw (theme.ts styles each
 * kind by `data-kind`). The old compact Twitch-rail pills went with the old
 * Quick settings.
 *
 * Each picker is a radio group: one tab stop (the chosen option), arrow keys
 * move and choose, Home and End jump to the first and last option. An option
 * that opens a page waits for a press: arrowing past it must not leave. While it
 * is the chosen one, the others wait too: what was picked there would be lost.
 */
export type ChoicePickerKind = 'accent' | 'density' | 'placement' | 'look' | 'tile'

export interface ChoiceOption<T extends string> {
  value: T
  label: string
  swatch?: string
  icon?: ReactNode
  /** Picking it opens the place where it is chosen. */
  opens?: true
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

export function ChoicePicker<T extends string>({
  kind,
  groupLabel,
  options,
  value,
  onChange,
}: {
  kind: ChoicePickerKind
  groupLabel: string
  options: ReadonlyArray<ChoiceOption<T>>
  /** Undefined while a stored value loads: the options wait, disabled, as a stored switch does. */
  value: T | undefined
  onChange: (next: T) => void
}) {
  const loading = value === undefined
  const chosen = Math.max(0, options.findIndex(option => option.value === value))

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const count = options.length
    const step = STEP[event.key]
    const at = [...event.currentTarget.children].indexOf(event.target as Element)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : step ? (at + step + count) % count : -1
    if (next < 0) return
    event.preventDefault()
    ;(event.currentTarget.children[next] as HTMLElement | undefined)?.focus()
    if (next !== chosen && !options[next].opens && !options[chosen].opens) onChange(options[next].value)
  }

  return (
    <div className="pulse-settings-choice-grid" data-kind={kind} role="radiogroup" aria-label={t(groupLabel)} onKeyDown={move}>
      {options.map((option, index) => {
        const active = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            className={active ? 'pulse-settings-choice-card pulse-settings-choice-card-active' : 'pulse-settings-choice-card'}
            aria-checked={active}
            disabled={loading}
            tabIndex={!loading && index === chosen ? 0 : -1}
            onClick={() => onChange(option.value)}
          >
            {option.swatch
              ? <span className="pulse-settings-choice-swatch" style={{ background: option.swatch }} aria-hidden="true" />
              : null}
            {option.icon ?? null}
            <strong>{t(option.label)}</strong>
          </button>
        )
      })}
    </div>
  )
}
