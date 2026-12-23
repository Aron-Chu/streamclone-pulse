// Built once: the chart readout asks for a clock time on every hovered minute,
// and toLocaleTimeString with options builds a new formatter on each call.
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

/** "8:33 PM", in the browser's locale. A time that isn't a date reads as before, never throws. */
export function clockTime(ms: number): string {
  const at = new Date(ms)
  return Number.isNaN(at.getTime()) ? 'Invalid Date' : CLOCK.format(at)
}
