import type { SupporterEntitlement } from './supporterAccount.ts'

/** An opt-in preview on one installation. Never a membership, purchase or shared chat badge. */
export const LOOKS_TRIAL_KEY = 'supporterLooksTrialStartedAt'
export const LOOKS_TRIAL_MS = 14 * 24 * 60 * 60 * 1000

/** Only offer this preview while checkout is closed and membership is known to be absent. */
export function canTryLooks(account: SupporterEntitlement | null): boolean {
  return account?.state === 'not_linked'
    || (account?.state === 'unavailable' && account.reason === 'not_deployed')
    || (account?.state === 'ready' && !account.checkoutEnabled && (account.status === 'none' || account.status === 'expired'))
}

/** null means unclaimed. Invalid dates and clocks earlier than activation fail closed. */
export function trialEnd(started: unknown, now: number): number | null {
  if (started === undefined) return null
  if (typeof started !== 'number' || !Number.isSafeInteger(started) || started <= 0 || started > now) return 0
  const end = started + LOOKS_TRIAL_MS
  return end > now ? end : 0
}

export async function readTrialEnd(): Promise<number | null> {
  const stored = await chrome.storage.local.get(LOOKS_TRIAL_KEY)
  return trialEnd(stored[LOOKS_TRIAL_KEY], Date.now())
}

/** Settings and the in-page settings frame can both be open. A second press never restarts the clock. */
export async function startLooksTrial(): Promise<number> {
  return navigator.locks.request(LOOKS_TRIAL_KEY, async () => {
    const end = await readTrialEnd()
    if (end !== null) return end
    await chrome.storage.local.set({ [LOOKS_TRIAL_KEY]: Date.now() })
    const saved = await readTrialEnd()
    if (!saved) throw new Error('Trial start could not be confirmed')
    return saved
  })
}
