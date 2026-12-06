const DAY_MS = 86_400_000
let weekday: Intl.DateTimeFormat | undefined
let withYear: Intl.DateTimeFormat | undefined
let clockFormat: Intl.DateTimeFormat | undefined

const midnight = (at: number) => { const day = new Date(at); day.setHours(0, 0, 0, 0); return day }

/** A list's day header: Today, Yesterday, else a short date ("Sat, Nov 29"), with the year only when it is not this one. */
export function dayLabel(at: number, now: number): string {
  const day = midnight(at), today = midnight(now)
  // Rounded, so a 23- or 25-hour day still counts as one.
  const ago = Math.round((today.getTime() - day.getTime()) / DAY_MS)
  if (ago === 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  return day.getFullYear() === today.getFullYear()
    ? (weekday ??= new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' })).format(at)
    : (withYear ??= new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })).format(at)
}

/** The time of day ("8:03 PM"); the day header above the row says which day. */
export function clockTime(at: number): string {
  return (clockFormat ??= new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })).format(at)
}

/** A day's key, for grouping: the local calendar date. A row with no time gets its own "unknown" group. */
export function dayKey(at: number | undefined): string {
  if (at === undefined || !Number.isFinite(at)) return 'unknown'
  const day = new Date(at)
  return `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`
}

/**
 * For each row of a newest-first list, the header to draw above it (the first row of each day) with that day's count; null otherwise.
 * A paged list passes its whole list as `all`, so a day split across pages shows the day's count, not the page's.
 */
export function dayHeaders<T>(items: readonly T[], at: (item: T) => number | undefined, now: number, all: readonly T[] = items): ({ key: string; label: string; count: number } | null)[] {
  const counts = new Map<string, number>()
  for (const item of all) { const key = dayKey(at(item)); counts.set(key, (counts.get(key) ?? 0) + 1) }
  const shown = all === items ? counts : new Map<string, number>()
  if (all !== items) {
    for (const item of items) { const key = dayKey(at(item)); shown.set(key, (shown.get(key) ?? 0) + 1) }
  }
  let previous: string | null = null
  return items.map(item => {
    const when = at(item)
    const key = dayKey(when)
    if (key === previous) return null
    previous = key
    return { key, label: when === undefined || !Number.isFinite(when) ? 'Date unknown' : dayLabel(when, now), count: Math.max(counts.get(key) ?? 0, shown.get(key) ?? 0) }
  })
}
