/**
 * Download your data and Delete account from the extension's Account card
 * (GET /v1/account/export and POST /v1/account/delete with this device's
 * bearer), fixed at build time from PULSE_EXTENSION_ACCOUNT_SELF_SERVICE=on.
 *
 * Off by default: the card keeps its "Your data" link to the website Account
 * page, the worker refuses the actions without network I/O, and the message
 * parser drops them. Turn it on for the build that ships after the backend
 * routes are live. It only matters where Twitch sign-in is on too.
 */
export const ACCOUNT_SELF_SERVICE_ENABLED: boolean =
  typeof __ACCOUNT_SELF_SERVICE__ !== 'undefined' && __ACCOUNT_SELF_SERVICE__ === true

/** The words the delete confirm asks for; the server checks the same exact string. */
export const ACCOUNT_DELETE_PHRASE = 'delete my account'
