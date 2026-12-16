/**
 * Early access (9 Dec, step 1 of "free now, paid later"): a build lends every look to anyone who isn't a
 * member until the server opens checkout to them. Development builds can opt in
 * with PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS=on; run the specs with the same value as the build they load,
 * so the paid gate (try-on only, the not-on-sale line) is still proved on an off build.
 */
export const EARLY_ACCESS = (process.env.EXTENSION_TARGET ?? 'development') === 'development' && process.env.PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS === 'on'

export const EARLY_ACCESS_LINE = "Every look is free during early access. Supporter becomes paid later, and you'll hear it here first."
export const NOT_ON_SALE_LINE = "Supporter isn't on sale yet. You can try every look now."
/** The banner's one button while nothing is on sale. */
export const LOOKS_BUTTON = EARLY_ACCESS ? 'Pick your look' : 'Try the looks'
/** The banner's line while nothing is on sale. */
export const OFFER_LINE = EARLY_ACCESS ? EARLY_ACCESS_LINE : 'Try these looks on Twitch for 14 days in this browser. No card or automatic renewal.'
export const EARLY_SKIP = 'during early access every look is lent, so this paid-gate case runs on a build made with PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS=off'
