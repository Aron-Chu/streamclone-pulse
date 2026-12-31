import type { SupporterEntitlement } from './supporterAccount.ts'

/**
 * Free looks on one installation, put on with one press. Never a membership,
 * purchase or shared chat badge. They have no end date while Supporter isn't on
 * sale (27 Dec): the start is kept from the 14-day trial they were before, so
 * anyone whose 14 days had run out has their look back.
 */
export const LOOKS_TRIAL_KEY = 'supporterLooksTrialStartedAt'

/** Only while checkout is closed and membership is known to be absent: an open checkout ends the free looks. */
export function canTryLooks(account: SupporterEntitlement | null): boolean {
  return account?.state === 'not_linked'
    || (account?.state === 'unavailable' && account.reason === 'not_deployed')
    || (account?.state === 'ready' && !account.checkoutEnabled && (account.status === 'none' || account.status === 'expired'))
}

/** Whether this installation has put free looks on. */
export async function readLooksOn(): Promise<boolean> {
  return (await chrome.storage.local.get(LOOKS_TRIAL_KEY))[LOOKS_TRIAL_KEY] !== undefined
}

/** Settings and the in-page settings frame can both be open. A second press never rewrites the start. */
export async function startLooksTrial(): Promise<void> {
  return navigator.locks.request(LOOKS_TRIAL_KEY, async () => {
    if (await readLooksOn()) return
    await chrome.storage.local.set({ [LOOKS_TRIAL_KEY]: Date.now() })
    if (!await readLooksOn()) throw new Error('Free looks could not be confirmed')
  })
}

/** Takes the free look off Twitch. The look itself stays saved, so one press puts it back. */
export async function stopLooksTrial(): Promise<void> {
  return navigator.locks.request(LOOKS_TRIAL_KEY, () => chrome.storage.local.remove(LOOKS_TRIAL_KEY))
}
