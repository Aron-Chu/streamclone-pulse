import type { PulsePayload } from '../shared/messages.ts'

/** Older and local responses may omit availability. */
export function isPulseRosterEligible(payload: PulsePayload | null | undefined): boolean {
  return payload?.rosterEligible !== false
}
