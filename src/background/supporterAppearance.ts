import { canTryLooks, readTrialEnd } from '../shared/supporterLooksTrial.ts'
import type { BackgroundResponse } from '../shared/messages.ts'
import { supporterPerksAllowed, type SupporterEntitlement } from '../shared/supporterAccount.ts'
import { supporterEarlyAccess, type EarlyFinish } from '../shared/supporterEarlyAccess.ts'
import { supporterTenureForMonths, type SupporterPaintStyle } from '../shared/supporterPaint.ts'

type AppearanceReply = Extract<BackgroundResponse, { type: 'SUPPORTER_APPEARANCE' }>

/** Early access is read again as often as a verified membership, so it ends within a minute of checkout opening. */
export const EARLY_ACCESS_VALID_MS = 60_000

/**
 * What Twitch tabs and settings may draw for this membership.
 *
 * `perks` follows the same rule as the finish controls, so the backdrop is on
 * for exactly the members who may equip a finish, whether or not they equipped
 * one. The crest follows the server's support count and travels with the perks,
 * so the Supporter card can climb to it with or without a finish. Wave and
 * sheen are this profile's motion and travel with the perks too: under Default
 * paint they still say whether the backdrop is Still, and surfaces draw them on
 * a name only with a verified finish. A non-Supporter's reply is unchanged: no
 * finish, no perks, nothing to renew.
 *
 * A read that failed or is waiting on a renewal proves nothing either way, so
 * it is marked `unverified`: surfaces keep what they last verified until that
 * expires instead of blinking paint and rain off.
 *
 * During early access (supporterEarlyAccess.ts) anyone else gets the perks
 * too, with the paint this profile equipped, `early` set, and no crest: the
 * crest is earned only by a membership. Nothing here reaches the server.
 * Early access doesn't wait on the server either: a read that failed lends the
 * looks too, unless the last answer was a membership (`lastMember`), which
 * keeps what it last verified as before.
 */
export async function supporterAppearanceReply(
  entitlement: SupporterEntitlement,
  readPaint: () => Promise<SupporterPaintStyle>,
  readEarlyFinish: () => Promise<EarlyFinish> = async () => null,
  earlyAccess: boolean = supporterEarlyAccess(entitlement),
  lastMember = false,
): Promise<AppearanceReply> {
  const unverified = entitlement.state === 'error' || (entitlement.state === 'unavailable' && entitlement.reason === 'temporarily_unavailable')
  if (unverified && !(earlyAccess && !lastMember)) return { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0, unverified: true }
  if (unverified || entitlement.state !== 'ready' || !supporterPerksAllowed(entitlement)) {
    // The trial uses the same local finish and explicit borrowed-look signal.
    // Only a verified member can get tenure, a shared mark or account benefits.
    const until = !earlyAccess && canTryLooks(entitlement) ? await readTrialEnd().catch(() => 0) : 0
    if (!earlyAccess && !until) return { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 }
    const [finish, paint] = await Promise.all([readEarlyFinish(), readPaint()])
    const validForMs = until ? Math.min(EARLY_ACCESS_VALID_MS, until - Date.now()) : EARLY_ACCESS_VALID_MS
    if (validForMs <= 0) return { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 }
    return { type: 'SUPPORTER_APPEARANCE', finish, validForMs, paint, perks: true, early: true }
  }
  const finish = entitlement.cosmetics?.enabled ? entitlement.cosmetics.finish : null
  const tenure = supporterTenureForMonths(entitlement.supportPeriods)
  return { type: 'SUPPORTER_APPEARANCE', finish, validForMs: entitlement.validForMs ?? 0, tenure, paint: await readPaint(), perks: true }
}
