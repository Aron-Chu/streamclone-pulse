/// <reference types="vite/client" />

declare const __EXTENSION_DEV_RELOAD__: boolean
/** True for CWS/Edge store builds — development-only controls are compiled out. */
declare const __EXTENSION_STORE_BUILD__: boolean
/** Fixed at build time; only development can target a loopback HTTPS sandbox. */
declare const __SUPPORTER_BACKEND_ORIGIN__: string
/** Build-time packaging target: development | cws | edge | firefox. */
declare const __EXTENSION_TARGET__: 'development' | 'cws' | 'edge' | 'firefox'
/** Exact runtime/manifest target binding inspected by package validation. */
declare const __EXTENSION_TARGET_MARKER__: string
/** Worktree-sensitive build identity shown by runtime diagnostics. */
declare const __EXTENSION_BUILD_ID__: string
/** Three-line current-release summary injected without bundling full release notes. */
declare const __EXTENSION_RELEASE_PREVIEW__: {
  version: string
  title: string
  bullets: [string, string, string]
}
/** Sign in with Twitch build stage (PULSE_EXTENSION_TWITCH_SIGNIN); the same in every bundle. */
declare const __TWITCH_SIGNIN_STAGE__: 'off' | 'tester' | 'public'
/** Supporter early access (development only, PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS=on); off by default. Worker and pages only. */
declare const __SUPPORTER_EARLY_ACCESS__: boolean
/** Download and delete from the Account card (PULSE_EXTENSION_ACCOUNT_SELF_SERVICE=on); off by default. */
declare const __ACCOUNT_SELF_SERVICE__: boolean
/** Your Twitch follows: this build's Twitch app (PULSE_TWITCH_FOLLOWS_CLIENT_ID), empty by default; worker only. */
declare const __TWITCH_FOLLOWS_CLIENT_ID__: string
/** Whether that ID is set; in the scripts on Twitch. */
declare const __TWITCH_FOLLOWS_BUILD__: boolean
