import type { SupporterAccountState } from './supporterAccount.ts'

/**
 * Sign in with Twitch build stage, fixed at build time from
 * PULSE_EXTENSION_TWITCH_SIGNIN (see scripts/extension-target.mjs):
 *
 *   - `off` (the default and every store build today): Supporter is not sold
 *     and the worker creates no installation account; Become a Supporter
 *     answers that it isn't on sale. The invited-tester device link stays
 *     behind a closed disclosure. The worker answers TWITCH_SIGN_IN without
 *     network I/O.
 *   - `tester`: development and preview builds for invited testers while the
 *     backend runs Twitch sign-in in pilot mode. Store builds refuse it.
 *   - `public`: Continue with Twitch for everyone. A store build accepts it
 *     only once that store's manifest requests `identity`; that release also
 *     updates the permission allowlist and the store permission docs, and
 *     tests/manifestPermissions.test.ts fails until all of them move together.
 */
export type TwitchSignInStage = 'off' | 'tester' | 'public'

export function parseTwitchSignInStage(value: unknown): TwitchSignInStage {
  return value === 'tester' || value === 'public' ? value : 'off'
}

export const TWITCH_SIGNIN_STAGE: TwitchSignInStage = parseTwitchSignInStage(
  typeof __TWITCH_SIGNIN_STAGE__ !== 'undefined' ? __TWITCH_SIGNIN_STAGE__ : 'off',
)

/** Client kill switch: Twitch sign-in code runs only in the tester and public stages. */
export const TWITCH_SIGNIN_ENABLED = TWITCH_SIGNIN_STAGE !== 'off'

/** `silent` never opens a window and never creates an account. */
export type TwitchSignInMode = 'interactive' | 'silent'

/** Store surface the server keys its fixed redirect list by. */
export type TwitchSurface = 'chrome' | 'edge' | 'firefox'

/**
 * Display only: re-read at each sign-in, kept for the browser session at most,
 * never sent anywhere.
 */
export interface TwitchProfile {
  displayName: string
  picture?: string
}

/** Every way a sign-in or step-up attempt can end. Each maps to plain UI copy. */
export type TwitchSignInOutcome =
  | 'signed_in'
  | 'already_signed_in'
  /** Silent could not finish without a click; offer the button. */
  | 'interaction_required'
  /** The server ended this identity's sessions; only a click signs in again. */
  | 'revoked'
  | 'cancelled'
  | 'state_mismatch'
  | 'token_invalid'
  | 'flow_expired'
  | 'pilot_only'
  | 'link_required'
  | 'identity_in_use'
  | 'account_deleted'
  | 'signup_unavailable'
  | 'try_later'
  | 'surface_unavailable'
  | 'redirect_mismatch'
  | 'auth_window_failed'
  | 'network'
  | 'unavailable'
  | 'hosted_only'
  | 'revocation_pending'
  | 'busy'
  | 'disabled'
  | 'unsupported'
  | 'error'

export type TwitchStepUpError =
  | Exclude<TwitchSignInOutcome, 'signed_in' | 'already_signed_in' | 'revoked' | 'pilot_only' | 'link_required' | 'identity_in_use' | 'signup_unavailable' | 'revocation_pending'>
  /** The device bearer is gone; the user must sign in again. */
  | 'sign_in_required'
  /** The Twitch account in the window is not this account's identity. */
  | 'identity_mismatch'

export type TwitchStepUpResult =
  | { ok: true; expiresAt: string }
  | { ok: false; error: TwitchStepUpError; retryAfterSeconds?: number }

/** Safe projection for the options card. No flow secret, token or credential. */
export interface TwitchSignInStatus {
  /** Build flag. */
  enabled: boolean
  /** The browser exposes identity.launchWebAuthFlow (absent on Firefox for Android). */
  available: boolean
  /** True only on a first install that has not tried silent sign-in yet. */
  silentEligible: boolean
  profile: TwitchProfile | null
}

/**
 * How Sign out everywhere (POST /v1/account/sessions/revoke-all) ended.
 *
 *   - `signed_out_everywhere`: the server ended every session and device of
 *     the account (204); this extension is signed out too, and silent sign-in
 *     stays off until a click signs in again.
 *   - `step_up_required`: the server wants a Twitch check from the last 10
 *     minutes and a silent one could not finish; a click can start it.
 *   - `wrong_account`: the Twitch check named another Twitch account. Nothing
 *     was signed out.
 *   - `sign_in_required`: this device's sign-in had already ended.
 *   - `not_available`: the route is not there yet (404). Nothing was signed out.
 *   - `try_later`: rate limited.
 *   - `step_up_failed`: the Twitch check from a click did not finish (window
 *     failed, flow expired, reply not verified). Nothing was signed out.
 *   - `unavailable`: the account service answered with an error (503
 *     `request_unavailable`, another 5xx, an unexpected status) or reports
 *     itself unavailable; whether it happened is not confirmed.
 *   - `failed`: the request did not reach the service (network failure,
 *     timeout); whether it happened is not confirmed.
 *   - `busy`: another Twitch sign-in on this extension is still open; nothing
 *     was sent.
 *   - `disabled`: Twitch sign-in is off in this build; nothing was sent.
 */
export type TwitchSignOutEverywhereResult =
  | 'signed_out_everywhere'
  | 'step_up_required'
  | 'wrong_account'
  | 'sign_in_required'
  | 'not_available'
  | 'try_later'
  | 'step_up_failed'
  | 'unavailable'
  | 'failed'
  | 'busy'
  | 'disabled'

/**
 * How Download your data (GET /v1/account/export) ended. The shared ones mean
 * what they mean for Sign out everywhere; nothing here changes the account.
 *
 *   - `exported`: `exportData` holds the account's export, checked to be this
 *     account's.
 *   - `browser_sign_in_required`: this account has no Twitch identity, or the
 *     server has Twitch sign-in off (403); the website can do it.
 *   - `too_large`: the answer was over the size this extension accepts.
 */
export type TwitchAccountExportResult =
  | 'exported'
  | 'step_up_required'
  | 'wrong_account'
  | 'sign_in_required'
  | 'browser_sign_in_required'
  | 'not_available'
  | 'try_later'
  | 'step_up_failed'
  | 'too_large'
  | 'unavailable'
  | 'failed'
  | 'busy'
  | 'disabled'

/**
 * How Delete account (POST /v1/account/delete) ended. It always takes a fresh
 * Twitch check of the delete kind, which always opens the Twitch window.
 *
 *   - `deleted`: the server deleted the account (or, after a lost answer, its
 *     device sign-in is refused); this extension is signed out and has removed
 *     its copy of the account's history and notes.
 *   - `kept`: a lost answer, and a later check found the account still signed
 *     in: it was not deleted.
 *   - `unknown`: a lost answer, and the check could not tell; `delete_account_check`
 *     asks again.
 *   - `cancelled`: the Twitch window was closed. Nothing was deleted.
 *   - `confirmation_required`: the phrase did not match (400).
 *   - `billing_pending`: a payment is still settling (409); `retryAfterSeconds` says when.
 *   - `subscription_active`: the server cannot end the membership yet (409).
 *
 * The rest mean what they mean for Download, and nothing was deleted.
 */
export type TwitchAccountDeleteResult =
  | 'deleted'
  | 'kept'
  | 'unknown'
  | 'cancelled'
  | 'wrong_account'
  | 'sign_in_required'
  | 'browser_sign_in_required'
  | 'confirmation_required'
  | 'billing_pending'
  | 'subscription_active'
  | 'not_available'
  | 'try_later'
  | 'step_up_failed'
  | 'unavailable'
  | 'failed'
  | 'busy'
  | 'disabled'

/** The parsed export document: an object with a numeric `schemaVersion` and this account's `account.id`. */
export type AccountExportDocument = Record<string, unknown> & { schemaVersion: number; account: Record<string, unknown> & { id: string } }

export type TwitchSignInRequest =
  | { type: 'TWITCH_SIGN_IN'; action: 'status' }
  | { type: 'TWITCH_SIGN_IN'; action: 'sign_in'; mode: TwitchSignInMode; forceVerify?: true }
  /** `confirm`: a click asked for the Twitch window when a silent check could not finish. */
  | { type: 'TWITCH_SIGN_IN'; action: 'sign_out_everywhere'; confirm?: true }
  /** `confirm`: as for Sign out everywhere. */
  | { type: 'TWITCH_SIGN_IN'; action: 'export_account'; confirm?: true }
  /** `confirm` is the phrase the person typed: exactly `ACCOUNT_DELETE_PHRASE`. */
  | { type: 'TWITCH_SIGN_IN'; action: 'delete_account'; confirm: 'delete my account' }
  /** After `unknown`: check again whether the delete went through. */
  | { type: 'TWITCH_SIGN_IN'; action: 'delete_account_check' }

export interface TwitchSignInResponse {
  type: 'TWITCH_SIGN_IN'
  status: TwitchSignInStatus
  account: SupporterAccountState
  outcome?: TwitchSignInOutcome
  retryAfterSeconds?: number
  /** Present only in the answer to `sign_out_everywhere`. */
  everywhere?: TwitchSignOutEverywhereResult
  /** Present only in the answer to `export_account`. */
  accountExport?: TwitchAccountExportResult
  /** Present only with `accountExport: 'exported'`. */
  exportData?: AccountExportDocument
  /** Present only in the answer to `delete_account` and `delete_account_check`. */
  accountDelete?: TwitchAccountDeleteResult
  /**
   * With `accountDelete: 'deleted'` when the delete's own answer was lost and
   * a later check found the account refusing this browser's sign-in: most
   * likely deleted, but a sign-out everywhere looks the same.
   */
  accountDeleteInferred?: true
}
