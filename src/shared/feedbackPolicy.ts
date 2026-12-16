/** D19 applies to the website. The extension's native form stays neutral
 * regardless of whether portal support cases have been enabled. */
export const FEEDBACK_FORM_LIVE: boolean = false

// Store targets stay on the manual email path until the hosted route and disclosures are approved.
// An unconfigured build must not submit a draft.
export const NATIVE_FEEDBACK_ENABLED = typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && !__EXTENSION_STORE_BUILD__

/** The visible subline under "Send feedback" in the settings Community card. */
export const FEEDBACK_DETAIL_NEUTRAL = 'Ideas or problems'
export const FEEDBACK_DETAIL_PRIVATE = 'Private to the team'
