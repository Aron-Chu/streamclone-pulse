# Supporter purchase and recovery from the extension

## Account connection and purchase

Supporter is sold with Twitch sign-in only. With Twitch sign-in off, Checkout is
closed: **Become a Supporter** says "Supporter isn't on sale yet", and the click
creates no account, saves no key and sends no account or billing request. Only
an installation account that an earlier version created keeps its portal and
device list. Twitch-enabled builds use **Continue with Twitch** before purchase
and restore the same membership by signing in with the same Twitch account. Free
tools never need an account.

The build stage comes from `PULSE_EXTENSION_TWITCH_SIGNIN` (see
`scripts/extension-target.mjs` and `src/shared/twitchSignIn.ts`):

| Stage | Who | Signed out | Signed in |
|---|---|---|---|
| `off` (default) | everyone | Checkout is closed: **Become a Supporter** says "Supporter isn't on sale yet". No account is created and nothing is sent, before or after the click. A closed **Invited tester? Connect a tester account** disclosure keeps the existing device link. | An existing installation account keeps its status, worker **Manage subscription**, connected-extension list and **Sign out**; it cannot start a new Checkout. Invited testers retain website billing. |
| `tester` | development and preview builds only; store builds refuse it | **Continue with Twitch**, "Twitch sign-in is open to invited testers right now", device link under **Other ways to connect (testers)** | "Signed in with Twitch as {name}", status, **Become a Supporter** when the server opens Checkout, **Manage subscription**, **Sign out**, **Use a different Twitch account** |
| `public` | a store build only once that store's manifest requests `identity` (spec E3) | **Continue with Twitch** | as `tester` |

The offer starts compact: status, the monthly price and renewal/cancellation/tax
terms, all four perk names, and the action for the current state. The card's crest
ladder, full perk descriptions and cosmetic studio sit under **Preview Supporter
looks**, collapsed for nonmembers and expanded for active/grace members. Static
recovery and payment explanations sit under **Account help**. Actual account and
billing controls, pending/error notices and confirmations stay visible outside
those disclosures. Opening a preview grants no membership and writes no entitlement.

For a nonmember with checkout known closed, **Your look** is local try-on only:
Paint and Emote rain stay visible; **Wave and sheen** starts closed. Tries write
no worker choice or browser preference. Previously saved wave and sheen seed the
preview. A valid paint saved earlier shows its seven-day expiry and **Remove**;
it can still apply after verified membership. With checkout open, the existing
**Use {paint} when Supporter starts** action keeps the choice for seven days.
Unknown membership, a failed read, a temporary outage or an environment mismatch
pauses the controls rather than presenting a closed offer. A server without
Supporter (`not_deployed`) keeps the existing preview and saved-choice controls.
Generic failures say **We couldn't check your Supporter status**; reasoned
failures name the reason. Free tools keep working in every state.

A development build with Twitch on adds `identity` to its generated manifest
only; the checked-in manifests, the permission allowlist and the store
permission docs move together in the release that flips a store manifest.

With Twitch on, the worker's Checkout and portal need a signed-in account, and
nothing creates an installation account. Only a signed-in account that is not an
installation may create a Checkout session; an installation account keeps only
its portal. Checkout uses the device bearer and opens Stripe; Stripe
collects the billing email, which can differ from the Twitch email. An invited
tester's email account without a Twitch identity gets the server's
`browser_sign_in_required` and continues on the website. When the portal answers
403 `recent_auth_required`, the worker tries one silent Twitch step-up and
retries once; if that cannot finish, the page asks **Confirm it's you** and a
click runs the interactive step-up (`portal_confirm`), then retries once. A check
that names a different Twitch account (`identity_mismatch`) never opens the
portal. Silent sign-in runs only on a true first install, never after **Sign out**
or a server `revoked`.

With Twitch off, no click, read or message creates an installation account or a
Checkout session. The old nonpaid `SUPPORTER_BILLING connect` action is removed,
and the message parser rejects it. The server still refuses creation while
`PULSE_INSTALLATION_ACCOUNTS_ENABLED` is off.

Restore with email is retired. The settings page no longer offers it, no restore
message carries an email, and the worker answers every `SUPPORTER_RESTORE`
message as not available. An installation connection is specific to this
browser; on a new browser, support can help.

## Worker internals (existing installation accounts)

Nothing starts an installation account any more. One that an earlier version
created keeps working in this browser: membership reads, the Stripe Customer
Portal through the worker, its connected-extension list and Sign out. Browsing
Twitch, installing the extension, reading status and previewing a finish never
enroll anything or start a payment.

Checkout (Twitch sign-in builds) opens the server's Stripe Checkout session
directly. Stripe collects the email and payment details. The extension follows
its owned attempt and the server's membership projection; a return page or local
preference never grants access. An explicitly chosen finish applies after
verified access, including on an already-open Twitch tab.

Portal management opens the current account's server-created Stripe Customer
Portal session. Existing email accounts keep website billing and its
fresh-signin protections. A missing or disabled capability fails closed rather
than sending the person to a different website cookie account. The backend keeps
existing installation membership reads and Stripe management available when new
installation creation is switched off. An outage or closed Checkout cannot open
a new payment.

Credentials, the installation key and provider URLs remain in extension-origin
IndexedDB. Account and billing messages are extension-page-only;
Twitch receives only the bounded appearance projection. Requests use the fixed
hosted backend, `credentials: 'omit'`, `redirect: 'error'` and per-route deadlines:
40 seconds for Checkout/Portal and 12 seconds for other operations. Polls
respect bounded Retry-After delays of five seconds to
24 hours, independently of the shorter worker-watch/challenge lifetime; daily
limits cannot be retried early by restarting the flow.
Navigation accepts exact HTTPS Stripe hosts, with no userinfo or nonstandard port.
Checkout's provider fragment is preserved, including when reopening the same
private URL; settings never receives that URL.

Payment waits survive settings closing and worker restart. With Twitch sign-in,
an unpaid Checkout can be reopened until its server-reported expiry (at most 24
hours), rather than an arbitrary UI limit. Without it, an attempt an earlier
version left behind is only read: never repeated, never reopened. Automatic payment checks stop after thirty
minutes; a still-open unpaid session keeps **Return to Stripe checkout** and offers
**Check payment status**. A server-reported paid or pending-settlement state changes
the action to confirmation. The ordinary worker watch adds no manifest
permission. Clock expiry alone never proves a lost payment failed. **Check payment
status** (Twitch sign-in builds) can explicitly repeat Checkout on the same owned
account to recover its idempotent server attempt; background reads never repeat
the mutation. Recovery
does not open a provider tab until the person chooses **Return to Stripe checkout**.

Sign out asks for confirmation while a payment is pending or membership is paid;
signing out does not cancel the subscription or an in-flight payment.
Disconnect or credential loss removes the private provider URL and attempt ID
from the active journey. If a payment remains uncertain, only a domain-separated
SHA-256 account fingerprint and the server attempt deadline survive as a
non-authorizing double-payment precaution. The marker expires at that deadline;
legacy unbounded markers migrate once to a maximum twenty-four-hour precaution.
Signing back in to that account with Twitch permits an explicit owned check;
another active account can manage its own membership without erasing the
earlier uncertainty.
An unresolved earlier account offers support (and, with Twitch on, Continue
with Twitch with the same account), not another payment until its deadline. Owned expired/unpaid or active proof can clear the
corresponding marker sooner. Expiry of this local precaution grants no membership
and does not assert that an earlier payment failed.
A connection that ended without the user choosing it is explained; it never
offers a new payment, an email restore or a website-account choice.

On every start, the worker removes what older versions kept for the retired
flows: a Restore with email wait and its secrets in the checkout record, and an
installation key that was never confirmed. A confirmed key still marks an
existing installation and stays. The cleanup is safe to repeat.

Installation accounts can list their own connected extensions and explicitly
confirm peer revocation. The current browser uses its existing Sign out action.
The server checks ownership and revokes the peer's whole refresh family. Email
accounts retain their existing website device-management flow.

Installation refresh records keep the existing credential and key across
transient failures or worker interruption; retries pause thirty seconds and use
the server's five-minute idempotency window. Existing email-account refresh
keeps its stricter rotation semantics. An authoritative credential rejection
ends the connection and keeps the claimed installation key; explicit Disconnect
discards it. Nothing creates a fresh installation afterwards.

All Supporter proof here uses disposable fixture profiles and mocked APIs. It
proves neither real Stripe payment, hosted lifecycle timing,
owner-browser behavior or Store publication. Development source changes require
a fresh build and a development extension reload; normal Store users are not
asked to rebuild or reload as part of buying Supporter.

For the owner-driven local sandbox only, build an unpacked development extension
with `PULSE_SUPPORTER_DEV_ORIGIN=https://localhost:8443` (or the chosen HTTPS
loopback port), then `npm run build`. The certificate must be trusted by the owner
browser. The origin is fixed for that worker build, has its own IndexedDB
namespace, and never transfers the production account's credential. This explicit
development build includes the exact local HTTPS host permission. Remove the
environment variable before normal builds. CWS/Edge/Firefox builds reject it and
retain the hosted API origin; no new dynamic backend selector is added.
