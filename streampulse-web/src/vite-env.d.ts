/// <reference types="vite/client" />

/** Whether this build was prepared with the dated data pages (vite.config.ts, scripts/data-pages.mjs). Undefined under Vitest. */
declare const __DATA_PAGES__: boolean
/** The new pages this build keeps out of search (vite.config.ts, scripts/search-schedule.mjs). Undefined under Vitest. */
declare const __WAITING_FOR_SEARCH__: readonly string[]

interface ImportMetaEnv {
  readonly VITE_BACKEND_URL: string
  readonly VITE_PUBLIC_HUB_POLL_MS?: string
  readonly VITE_PORTAL_VERSION?: string
  readonly VITE_SANDBOX_SITE?: string
  readonly VITE_SENTRY_DSN?: string
  readonly VITE_POSTHOG_PROJECT_TOKEN?: string
  readonly VITE_STREAMCLONE_WATCH_ORIGIN?: string
  /** "1" turns on Sign in with Twitch on the website; anything else leaves it off. */
  readonly VITE_TWITCH_SIGNIN?: string
  /** Sandbox site builds only (VITE_SANDBOX_SITE=true): the fake Twitch's authorize URL, an https *.localhost URL. */
  readonly VITE_TWITCH_AUTHORIZE_URL?: string
  /** "1" turns on My Moments on the website (account bookmarks and synced history). */
  readonly VITE_ACCOUNT_MOMENTS?: string
  /** "1" turns on the header account entry (Sign in link / account menu); anything else leaves the header as before. */
  readonly VITE_ACCOUNT_HEADER?: string
  /** Activation input: Cloudflare Turnstile site key. Without it the support form stays unavailable. */
  readonly VITE_TURNSTILE_SITE_KEY?: string
  /** Withdrawal form is unavailable unless explicitly enabled at build time. */
  readonly VITE_SUPPORTER_WITHDRAWAL_ENABLED?: string
  /** Activation input: public Discord invite. Without a valid one every Discord link is hidden. */
  readonly VITE_PUBLIC_DISCORD_INVITE_URL?: string
  /** Launch switch: `on` shows the optional "Seen in chat" Supporter copy (lib/supporterChatBadgesFlag.ts). */
  readonly VITE_SUPPORTER_CHAT_BADGES?: string
  /** Launch switch: `on` shows the Clips tab on Moments (lib/nativeClipsFlag.ts). */
  readonly VITE_PUBLIC_NATIVE_CLIPS?: string
  /** Launch switch: `on` has the hub's Top moments rail read the Moments feed (lib/momentsFeedFlag.ts). */
  readonly VITE_PUBLIC_MOMENTS_FEED?: string
  /** Launch switch: `on` opens each Moment's own page, read-only, /analytics/moments/<stream>/<minute>, and the links into it (lib/momentPageFlag.ts). */
  readonly VITE_PUBLIC_MOMENT_PAGE?: string
  /** Launch switch: `on` adds ratings and comments to the Moment page (/v1/account/streams/...) and the sign-in return to it (lib/momentPageFlag.ts). */
  readonly VITE_PUBLIC_MOMENT_FEEDBACK?: string
  /** Launch switch: `on` opens the Emotes page at /analytics/emotes and its header link (lib/emotesPageFlag.ts). */
  readonly VITE_PUBLIC_EMOTES_PAGE?: string
  /** Launch switch: `on` opens the Kick pages, /kick and /kick/<channel>, and the Hub's links into them (lib/hubBusiest.ts). */
  readonly VITE_PUBLIC_KICK_PAGES?: string
  /** Launch switch: `on` adds the live wire beside the Hub's graph and its arrivals (lib/hubWireFlag.ts). */
  readonly VITE_PUBLIC_HUB_WIRE?: string
  /** Launch switch: `on` shows the session page's new layout (lib/sessionLayoutFlag.ts). */
  readonly VITE_PUBLIC_SESSION_LAYOUT?: string
  /** Launch switch: `on` shows the "against usual" widgets under a live stream's graph (lib/channelUsualFlag.ts). */
  readonly VITE_PUBLIC_CHANNEL_USUAL?: string
  /** Dev only: scripts/dev-fake-twitch.mjs's origin stands in for Twitch behind "Show my Twitch follows" (lib/twitchFollows.ts). */
  readonly VITE_DEV_FAKE_TWITCH?: string
  readonly DEV: boolean
  readonly PROD: boolean
  readonly MODE: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.css' {
  const css: string
  export default css
}
