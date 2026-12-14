import { supporterPerksAllowed, type SupporterCosmetics, type SupporterEntitlement } from './supporterAccount.ts'

/**
 * Early access preview for development: when early access is
 * enabled, every look (wallpapers, paint, header style, emote rain, the 7TV
 * backdrop) works for everyone in this browser profile. Nothing is published:
 * the paint is saved in this profile's settings, never on the server, and the
 * chat crest still comes only from a membership.
 *
 * Only development builds with PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS=on lend looks. Unit tests
 * build it off, so the paid paths keep their own tests. A bundle built without the define reads
 * it as off: a paid gate fails closed.
 */
export const SUPPORTER_EARLY_ACCESS: boolean = typeof __SUPPORTER_EARLY_ACCESS__ === 'boolean' ? __SUPPORTER_EARLY_ACCESS__ : false

/** The paint an early-access viewer equipped, kept in this profile's synced settings. */
export const SUPPORTER_EARLY_FINISH_KEY = 'supporterEarlyFinish'

export type EarlyFinish = SupporterCosmetics['finish'] | null

export function normalizeEarlyFinish(value: unknown): EarlyFinish {
  return value === 'glass' || value === 'etched' || value === 'halo' ? value : null
}

/** How Default paint is stored, so an equipped look is told apart from none yet. */
export const EARLY_DEFAULT_PAINT = 'none'

/** The stored value for an equipped paint. */
export function storedEarlyFinish(finish: EarlyFinish): Exclude<EarlyFinish, null> | typeof EARLY_DEFAULT_PAINT {
  return normalizeEarlyFinish(finish) ?? EARLY_DEFAULT_PAINT
}

/** The early-access paint, and whether a look was ever equipped (nothing is stored until then). */
export type EarlyLook = { finish: EarlyFinish; equipped: boolean }

export function earlyLookOf(stored: Record<string, unknown>): EarlyLook {
  const raw = stored[SUPPORTER_EARLY_FINISH_KEY]
  const finish = normalizeEarlyFinish(raw)
  return { finish, equipped: finish !== null || raw === EARLY_DEFAULT_PAINT }
}

/**
 * Whether this read gets early access: the switch is on, the read is known
 * (null is still loading), it isn't a membership (members keep their own
 * looks), and the server hasn't opened checkout to this account. An open
 * checkout ends early access for an account even on a build that still has the
 * switch on. A profile that never signed in has no membership read to end it,
 * so the release that opens sales must be built with the switch off.
 */
export function supporterEarlyAccess(entitlement: SupporterEntitlement | null | undefined, on: boolean = SUPPORTER_EARLY_ACCESS): boolean {
  if (!on || !entitlement || supporterPerksAllowed(entitlement)) return false
  return !(entitlement.state === 'ready' && entitlement.checkoutEnabled === true)
}
