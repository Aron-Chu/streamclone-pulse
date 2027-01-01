/**
 * Early access (9 Dec, step 1 of "free now, paid later"): a build lends every look to anyone who isn't a
 * member until the server opens checkout to them. Development builds can opt in
 * with PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS=on; run the specs with the same value as the build they load,
 * so the paid gate (try-on only, the not-on-sale line) is still proved on an off build.
 */
export const EARLY_ACCESS = (process.env.EXTENSION_TARGET ?? 'development') === 'development' && process.env.PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS === 'on'

export const EARLY_ACCESS_LINE = "Every look is free during early access. Supporter becomes paid later, and you'll hear it here first."
export const NOT_ON_SALE_LINE = 'Not on sale yet; planned at US$4.99 a month.'
/** The Supporter page's one button: puts the look in the preview on Twitch (Supporter board, 27 Dec). */
export const USE_BUTTON = 'Use on Twitch'
/** The offer's last sentence while nothing is on sale. */
export const OFFER_LINE = EARLY_ACCESS ? EARLY_ACCESS_LINE : NOT_ON_SALE_LINE
/** Under the button while nothing is on sale, before and after the look goes on. */
export const TRIAL_LINE = 'Free until Supporter goes on sale.'
/** Under the preview for anyone who can only look. */
export const TRYING_LINE = "Only here. Your Twitch panel doesn't change."
export const EARLY_SKIP = 'during early access every look is lent, so this paid-gate case runs on a build made with PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS=off'
