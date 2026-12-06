import type { CSSProperties } from 'react'

/**
 * M1 Numbers roll: a number whose digits roll to their new value
 * (`--pulse-motion-roll`, 420 ms) when it changes.
 *
 * Each digit keeps its own character as text, so the text, what a screen
 * reader hears and what tests read stay the plain number; the column of
 * digits that rolls is drawn by CSS (theme.ts `.pulse-roll-d`), with empty
 * alt text. Digits are the same width (tabular-nums), so the rest stays still.
 * A number of a new shape (another length, a K appearing) is drawn fresh, not
 * rolled, and the first paint never rolls. Reduced motion: it just changes.
 *
 * `instant`: the digits change at once (no roll), for a number that follows
 * the pointer across the chart; live updates keep rolling.
 */
export function RollingNumber({ value, instant = false }: { value: string; instant?: boolean }) {
  return (
    <span className={instant ? 'pulse-roll pulse-roll-now' : 'pulse-roll'} key={value.replace(/\d/g, '0')}>
      {[...value].map((char, index) => (char >= '0' && char <= '9'
        ? <span key={index} className="pulse-roll-d" style={{ '--d': char } as CSSProperties}>{char}</span>
        : char))}
    </span>
  )
}
