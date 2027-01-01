/** The parts of usual-times.mjs the app uses: the freshness rule and the clock words, so page and build agree. */
export function usualFreshUntil(lastEnd: string | number): number
export function usualIsFresh(lastEnd: string | number, now: Date | number): boolean
export function zoneClock(ms: number, timeZone?: string): { day: number; minute: number }
export function clockWords(minute: number): string
export function dayWords(indexes: number[]): string | null
export function usualStartIn(start: { minute: number; days: number[]; timeZone: string }, viewerZone: string, at: number): { minute: number; days: number[]; dayShift: number }
