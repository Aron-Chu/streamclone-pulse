/**
 * A quiet button's trailing icon (board settings-roomy, ★3A), in place of a
 * typed ↗: `stay` (a chevron) when it opens something inside StreamPulse,
 * `away` (an arrow) when it opens a new tab or another site. A button that
 * acts in place has no icon. Styled by the button set (.pulse-btn-i).
 */
const PATHS = { stay: 'm9 6 6 6-6 6', away: 'M7 17 17 7M9 7h8v8' } as const

export const ButtonIcon = ({ to }: { to: keyof typeof PATHS }) => (
  <svg className="pulse-btn-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={PATHS[to]} /></svg>
)
