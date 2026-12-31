# Chrome Web Store listing copy — StreamPulse

## Status

**0.3.3 is live on the Chrome Web Store** and reuses the 0.3.1 listing copy. The sections named "0.3.4
candidate" are the text prepared for the next version, which has no release date yet. They are not a record of what
the dashboard holds. The description below already carries the selected-moment and FX instructions for 0.3.4.
Confirm its date against its signed tag.
Recheck each store's privacy fields, screenshots and localized text before submission.
Keep account, sales and shared badge claims out of the description.

## Historical / published (verify in dashboard)

| Field | Value |
|-------|--------|
| Listing URL | https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg |
| Extension ID | `nifgoonpcgmdhiffcpmhndjgkgahnelg` |
| Privacy policy | https://streampulse.stream/privacy |
| Support URL (site) | https://streampulse.stream/support |
| Terms of use | https://streampulse.stream/terms |
| Cancellation & refunds | https://streampulse.stream/refunds |
| Supporter offer | https://streampulse.stream/supporter |
| Privacy contact | privacy@streampulse.stream |
| Manifest name | StreamPulse |
| Dashboard Support URL | **Owner confirmation required** — public scrape is not authoritative |

### Obsolete package (do not upload)

| Field | Value |
|-------|--------|
| Prior `PACKAGE_BUILD_COMMIT` | `ada58beb620a0955030528f46a5bc66e3c3010cb` |
| ZIP SHA-256 | `ae8d9b835d8459e4b886fad6948e903d6c0c9bae035119ad018cd42fbb253075` (205,205 bytes) |
| Status | Historical audit only — **obsolete for upload** after privacy/support/manifest program changes |

Do **not** use “Streamclone Pulse” in store-facing fields.

---

## Two different questions

Keep these apart in every store field and support answer.

- **Chrome permissions** are what the browser lets the package do. 0.3.3 asks for `storage`, `scripting` and two
  sites: `https://*.twitch.tv/*` and `https://api.streampulse.stream/*`. The attested 0.3.3 package has no `identity`,
  no `history` and no optional permissions. The packager drops `identity` from the source manifest when a build has
  neither a Twitch follows client ID nor public Twitch sign-in, so its justification below is only for a build that
  ships one of those.
- **What data StreamPulse handles** is the dashboard's privacy form. Local reads and local storage count, and so do
  IDs in a request. A category can apply with no matching permission: the package never asks for browser history, but
  the channel and video IDs it sends still show which Twitch pages someone opened.

## What data StreamPulse handles (0.3.3)

The live 0.3.3 listing discloses six categories. **Keep all six.** This map compares the attested 0.3.3 source
(`1d528123`) with the next candidate. The last column is evidence to collect before the owner reconsiders a
category. It is not a plan to remove one. Private dashboard settings were not inspected.

| Live category | Features | Exact fields | Where it is kept | Where it goes | User control | Kept for, and deletion | Evidence needed to reconsider |
|---|---|---|---|---|---|---|---|
| Personally identifiable information: **Yes** | Linked account, badges in chat, optional Twitch sign-in | Account, device and principal IDs; Twitch display name and picture after sign-in; login or user ID on visible chat lines, matched to the public Supporter list | IDs and credentials in extension-only IndexedDB; name and picture in `storage.session`; chat names only in tab memory | IDs to the StreamPulse API for account requests; chat names nowhere | Do not link an account; Show Supporter crests in chat; Sign out | Sign-out ends access; session values go when the browser session ends; account deletion by email to privacy@streampulse.stream | A package with no account, device or principal IDs, no name matching and no reply email, plus a check of server logs |
| Financial and payment information: **Yes** | Supporter status for a linked account | Membership status, renewal and end dates; checkout and billing links. No card number is read | Worker memory; an unfinished checkout or recovery in extension-only IndexedDB | Read from the StreamPulse API; checkout is on Stripe's page | Do not link or subscribe; manage billing from Supporter | Held until refreshed, signed out or the worker stops; server payment records follow the privacy policy | First candidate to look at: a store build whose requests, replies, caches and views hold no membership or payment state, including any flag that implies it |
| Authentication information: **Yes** | Linked account; an older Protect connection, if one is still saved | Installation key from an older version; access and refresh credentials; Protect device token | Extension-only IndexedDB, never `storage.sync` and never readable by Twitch pages | StreamPulse API only. The candidate stops attaching it to four public reads: health, a channel's stream list, the analytics stream list and clips | Sign out, or revoke the device under Connected extensions, in Account | Active access is removed at sign-out; limited records may stay to finish revocation or stop a duplicate payment; uninstalling removes local storage | A build that works with no device, account or restore credential |
| Web history: **Yes** | Charts, recaps, Your streamers, My Moments history | Channel login, stream ID and VOD ID; for synced history also offset, title and jump time | Short caches in `storage.session`; the last past stream opened and the last moment jumped to in `storage.local`; history in extension-only IndexedDB | Lookups go to the StreamPulse API. History goes there only with a linked account and sync on. The candidate sends a VOD hint only with an active Protect device credential. Signed out, or with a linked account alone, 0.3.3 also sends one, which the hosted API always refuses; the candidate does not | History is off by default; History sync is a separate switch; Clear history | History for 7, 30 or 90 days (30 by default), up to 1,000 entries, so the oldest can go sooner; turning sync off deletes the account's copy, once the API confirms it, and keeps the local one. If sync is turned off in another browser, or while a check is under way, one last batch of up to 50 eligible watches can still be sent; the API refuses it | Proof that no request or stored record shows which channel or video was open. The chart needs one, so this is unlikely |
| User activity: **Yes** | Bookmarks, jumps, watched moments, notes; with History on, which minutes of a VOD were watched | Saved moment (channel, stream or VOD, offset, label), jump time, note, saved picture; stream ID with minute ranges, up to 60 streams | Extension-only IndexedDB, pictures up to 300 or 8 MB | New bookmarks go to a linked account; jumps only with sync on; notes, pictures and watched minutes nowhere. Opening My Moments sends a stream ID and the start of a time window (a whole minute, about eleven minutes before the moment) for the moments it lists, without the sign-in and even with sync off, to get the public chat numbers. Moments at the same time in a stream share one request. A picture lookup can send the channel, stream ID and exact second | Save by hand; History switch; Moment pictures switch | Bookmarks until removed; history as above; Remove pictures in Settings; uninstalling removes local copies | A review of every local activity record, not just uploads. Product usage events are already off |
| Website content: **Yes** | Panel, chat speed, chat effects, Moment pictures | Twitch page address and IDs; visible chat lines and emotes; stills of the player | Tab memory, except the picture kept with a saved moment and the last stream's top emotes (names and counts) in `storage.local` | Page IDs to the StreamPulse API; chat lines and pictures nowhere | Chat effects and Moment pictures switches; Forget for saved emotes | Tab memory ends with the tab; saved pictures and emotes until removed | None is realistic: the panel has to read the page it is drawn on |

Source to recheck on each release: `src/background/supporterAccount.ts`, `src/background/api.ts`,
`src/background/historySync.ts`, `src/background/myMomentsStore.ts`, `src/content/chatBadgeDom.ts`,
`src/background/chatBadgeScript.ts`, `src/shared/feedbackPolicy.ts` and `src/shared/extensionAnalytics.ts`.
`tests/credentialMinimisation.test.ts` and `tests/e2e/specs/private-data-paths.mocked.spec.ts` hold the candidate's
request rules.

## Proposed store copy · not submitted

A first layer for the description, to review against the exact next package. It needs the owner's approval before
anyone pastes it. The fields below are unchanged by this proposal.

> **What StreamPulse reads on Twitch**
>
> To show a chart, StreamPulse sends the channel, stream or video ID to its API. This can reveal which Twitch page you opened. Chat badges can use visible Twitch names in your browser.
>
> When you're signed out, this browser stores your saved and watched moments. Opening My Moments can send StreamPulse a stream ID and a time window to load chat counts, even with sync off. These lookups don't use your sign-in. If a moment has no picture, StreamPulse can ask for one by channel, stream ID and the exact second. If an older Protect connection is still saved, it is used to say which video belongs to a live stream.
>
> If you link an account, new bookmarks go to that account. History sync is optional and starts off. It sends eligible watches for that account, including earlier ones on this device. Turn it off on the extension's settings page, under My Moments history, to stop. Once StreamPulse confirms, the account's copy is deleted. A batch of up to 50 watches already on its way can still arrive. Your other browsers stop the next time they check. Notes and saved pictures stay in this browser. A linked account can also check your membership and renewal status, with private credentials.
>
> History shows up to 1,000 recent watches from the last 7, 30 or 90 days, whichever you choose. The oldest can drop off sooner. Your streamers keeps up to 50 channels. Adding another replaces the oldest. See the privacy policy (https://streampulse.stream/privacy) for what each feature uses.

Do not write "nothing leaves your device", "no personal data", "never tracks you" or "anonymous".

## Next store candidate: 0.3.4 listing fields

The [previously approved listing](../../store/cws/listing-0.2.7.md) remains an archive.
The manifest supplies the name and summary. The in-panel language selector is independent of the store listing.

### Item name
```
StreamPulse: Twitch Chat Stats & Top Moments
```

### Summary (≤132 characters)
```
Track Twitch chat stats and 7TV emotes on the live Pulse chart. Find Top Moments and jump to a replay when a VOD is available.
```

### Detailed description
```
Find the minute Twitch chat took off. StreamPulse is Twitch analytics beside the stream: open Pulse at the top of chat to see messages, emotes and viewers over time. A spike can take you back to the moment that sparked it.

Free, with no account needed. Live charts cover Twitch's busiest channels. Other channels may show past data or no data.

• Compare chat and 7TV emote activity by minute. Point to the chart for the numbers.
• Select Top Moments to see which emotes people used. Save a timestamp in My Moments.
• From Past Streams, open a tracked broadcast's Twitch VOD to see its recap in the panel. There, Watch plays the best minutes one after another and Jump takes you to any of them.
• Join a stream late and Catch up plays its biggest minutes so far, then takes you back to live. It needs a replay of that stream.
• Select a moment with a matching replay and choose Clip. A new Twitch tab opens at that time and asks Twitch to open its editor. You need to be signed in to Twitch and the channel must allow clips. You decide whether to publish.
• Use FX to add a colour, motion or frame prefix to a chat draft. People without StreamPulse see the prefix as typed. You control when to send.
• Put chat over the video in theatre mode, as glass or fully clear.
• Choose your widgets, arrange the panel and set how much it moves.
• Find the source on GitHub from the panel or Updates & help.

Choose English, Spanish, Brazilian Portuguese, Japanese or Traditional Chinese in Settings → Panel → Language. Some advanced controls and notices remain in English. Coverage and replay availability vary by broadcast.

StreamPulse requests aggregate activity for the channel or video you are viewing. See https://streampulse.stream/privacy for details.
Help and feedback options are available at https://streampulse.stream/support.

StreamPulse is an independent project with no affiliation with Twitch or 7TV.
```

### Category
`Social Networking` on Chrome.

### Language
English, Spanish, Brazilian Portuguese, Japanese and Traditional Chinese names
and summaries. Review all five listings alongside the corresponding panel, settings and trial. Keep the English fallback disclosure.

### Single purpose
```
Show Twitch chat and emote activity for the stream or VOD you are watching, in a panel beside Twitch chat.
```

### URLs
| Field | Value |
|-------|-------|
| Support URL | `https://streampulse.stream/support` |
| Homepage | `https://streampulse.stream/` |
| Privacy policy | `https://streampulse.stream/privacy` |

---

## Graphic assets

| Asset | Path | Size |
|-------|------|------|
| Archived screenshots (replace before submission) | `store/cws/screenshots/` (see `manifest.json` there) | 1280×800 |
| Store icon | `store/cws/icons/icon128.png` | 128×128 RGBA |
| Small promo tile | `store/cws/icons/small-promo-440x280.png` | 440×280 |
| Marquee promo tile | `store/cws/icons/marquee-1400x560.png` | 1400×560 |

From 0.2.7 the five screenshots are captured on real twitch.tv: the 0.2.7
`dist/` on xQc's live stream (chart hover, a picked minute, Top Moments, an
opened moment) and on one of his past broadcasts (Jump in VOD), in Twitch's
dark theme and theatre view, with nothing drawn on top. They show a real
streamer and his viewers' names as captured, by the owner's pick of
2026-11-15; `store/cws/README.md` has the frame list and the same-day swap to
the fixture set from
`tests/e2e/specs/cws-extension-screenshots.mocked.spec.ts`. The 0.2.6 set
came from that mocked fixture.

---

## Permission justifications (0.3.4 store candidate)

Read the generated manifest inside the exact ZIP. The templates allow for optional features. The 0.3.4 store package has Twitch sign-in off and requests `storage` and `scripting`, the same as 0.3.3, with the same two host patterns.

**Paste three texts for 0.3.4:** `storage`, `scripting` and the host permissions. Don't paste `identity`: the package doesn't request it. If a dashboard asks for an `identity` reason, stop, because the wrong ZIP was uploaded.

The permission fields may hold only 1,000 characters. That limit isn't confirmed, so look at the counter in the dashboard. `scripting` and the host permissions each have a short version below for that case.

A build with `PULSE_EXTENSION_TWITCH_SIGNIN=public` adds `identity` and needs its own answers. So does a build with the Twitch follows client. Review each store's ZIP independently.

### storage
```
Browser sync storage keeps settings, including panel placement and chart preferences. Session storage keeps short-lived chart and coverage data. Extension-only storage holds device credentials, connection and recovery state, saved moments, notes, optional watch history and pictures (up to 300 pictures or 8 MB). Local storage also keeps when you turned on the free Supporter looks. The browser can sync settings. An unsigned viewer's saves stay here. Linked bookmarks go to StreamPulse. Watch history defaults to off. If enabled, up to 1,000 recent jumps are kept for 7, 30 or 90 days, and expired ones are removed when history is read or the extension starts. Syncing history to an account needs a separate opt-in. Notes and pictures stay local. Twitch page scripts cannot read extension credentials.
```

### scripting
```
Only on Twitch tabs, using code packaged in the extension:
1. VOD id: a function reads stream and VOD ids from the page; if missing, it asks gql.twitch.tv for the archive id without cookies.
2. VOD pictures: a function reads Twitch preview pictures or a few seconds of low-resolution VOD video (gql.twitch.tv, usher.ttvnw.net, video servers), without cookies.
3. Packaged files the worker injects or registers:
- content/afterglow.js: the Afterglow header effect when the selected appearance allows it.
- content/wallpaper.js: draws the chosen panel wallpaper in the tab during an active local preview or eligible membership. No wallpaper is uploaded.
- content/wallpaper-city.js: the drawing of one wallpaper, Emote City, the first time a panel shows it. Nothing is uploaded.
- content/wallpaper-scenes.js: the drawings of six wallpapers, the first time a panel shows one of them. Nothing is uploaded.
- content/glass.js: the glass edge of the panel's bar. If you choose Stream light it reads a 12 by 20 dot copy of the picture in the tab for its colors; nothing is kept or sent.
- content/live-cards.js: Catch up, for someone who joins a stream late, the small Mini dock, and an optional card that shows the picture on screen when chat spikes. That picture is drawn in the tab and is never kept or sent.
- content/motion.js: moves the panel's own parts (cards rise, the graph draws, buttons press); it reads and stores nothing but the Motion choice
- content/theatre-chat.js: lets chat sit over the video in Twitch's theatre mode. Added only if you turn it on; it changes styles and reads nothing.
- content/moment-frames.js: small player stills while Moment pictures is on, kept in tab memory; saved moments keep one picture in this browser. No picture is uploaded. With no still or Twitch picture, it can ask the StreamPulse API for one by channel, stream ID and second.
- content/catch-me-up.js: the top of a stream recap.
- content/settings-window.js: the panel's Settings window, when the pointer or focus first reaches its gear, or a Settings button in the panel is pressed.
- content/recap-best.js: the recap's big picture and best-five tiles, Watch the best 5 with its bar on the player, You missed and the stream's story. Added just before content/recap.js; nothing is uploaded.
- content/recap.js: the panel's stream recap views, the first time the panel shows one.
- content/panel-arrange.js: Arrange, for moving or removing the live panel's islands, the first time you hold one or press Arrange. The order is kept in this browser; nothing is uploaded.
- content/one-line.js: the live panel's graph as one line with Chat, Emotes and Viewers tabs, the first time you choose One line. The choice is kept with your chart settings; nothing is uploaded.
- content/islands.js: the live panel's extra islands (Versus usual, Chat range, Will it last?, Rising emotes and Stream calendar), the first time you add one with Arrange. Will it last? is offered only on battery power and reads the battery level on this computer; the reading is never stored or sent.
- content/top-slot.js: the top of the live panel, the emote tube and its widgets, when the live panel shows its top.
- content/my-moments.js: My Moments in the panel, this channel's saves, the first time the panel's bookmark button is hovered, focused or pressed.
- content/streamers.js: Across Twitch, a widget for the top of the live panel (Following, This game and Busiest), the first time you put it there. Following's list of channels is kept in this browser and is never uploaded as a list.
- content/top-more.js: displays While you were away, Chat's chanting or Next moment above the chart when available. Chat's chanting reads the chat on your screen on this computer only; nothing is stored or sent.
- content/clip-press.js: only Clip on Twitch on a selected moment with a matching replay asks for a new Twitch tab. The helper checks the replay player, time and Clip control before pressing it once. Twitch controls the editor and the user decides whether to publish.
- content/away-card.js: the Chat tab's While you were away card, the first time it shows. It uses the panel's own numbers; nothing is uploaded.
- content/chat-page.js: Settings > Chat, with every chat effect drawn on sample lines, when the Settings window opens.
- content/chat-badges.js: Supporter crests and name paints in chat, only while Show Supporter crests in chat is on and the public Supporter list has someone to show. It reads the chat on your screen and adds the crests on this computer only; nothing is sent.
- content/chat-effects.js and content/chat-frames.js: chat effects, a message that starts with a colour, motion or frame word like gold:wave:, on unless you switch Show chat effects off. They read the chat on your screen on this computer only; nothing is stored or sent.
4. Popup: reads the channel avatar Twitch shows and checks whether the panel is showing.
The Pulse panel is the declared content script and does not need this permission.
```

Short version, under 1,000 characters:

```
Runs code packaged in the extension, only on Twitch tabs. No remote code.
1. Reads the stream and VOD ids from the page. If one is missing, asks gql.twitch.tv for it without cookies.
2. Reads Twitch preview pictures, or a few seconds of low-resolution VOD video, without cookies, for moment pictures.
3. Adds parts of the panel when they are needed: Settings, stream recap, My Moments, Catch up, wallpaper, extra graphs and widgets.
4. Adds chat effects and Supporter crests to the chat on screen while those settings are on. They read chat on this computer only; chat is never stored or sent.
5. Clip on Twitch: after you choose it, opens a Twitch tab, checks the replay and time, and presses Twitch's own Clip button once. You decide whether to publish.
6. The toolbar popup reads the channel avatar and whether the panel is showing.
The main panel is a declared content script and does not need this permission.
```

### identity

**Not for 0.3.4.** Only a build with Twitch sign-in on requests this. That build's host text must also say that the API verifies the signed Twitch identity proof and issues device credentials.

```
Continue with Twitch uses identity.launchWebAuthFlow for optional account sign-in and account checks. The browser opens Twitch’s authorization flow. The extension sends the signed identity proof to the StreamPulse API for verification. A fresh install can check an existing authorization once without a window when the account screen opens. This check cannot create an account. Signing out prevents automatic sign-in. No Twitch password, email or follows list is requested. People can use charts and save moments on this device without an account.
```

### Host permissions (one field)
```
https://*.twitch.tv/*: runs the bundled content script on Twitch channel and VOD pages to show the Pulse panel and identify the channel, stream or VOD being watched; lets the packaged scripts described under scripting run there, including the cookie-free VOD picture reads; and lets the toolbar popup see which Twitch page the active tab shows. A packaged function may also ask gql.twitch.tv for the live stream's archive VOD id, without cookies. Twitch handles its own sign-in page and clip editor.
https://api.streampulse.stream/*: fetches aggregate chat and emote activity, Top Moments and coverage for that channel, stream or VOD. No account is needed. If this browser is linked to a StreamPulse account, its private access credentials go only to this API, for membership state, linked bookmarks and watch history when sync was turned on.
Emote, avatar and game images need no host permission. The toolbar popup shows Twitch's own live preview pictures, read without cookies. No remote code is loaded from either host.
```

Short version, under 1,000 characters:

```
https://*.twitch.tv/*: runs the packaged content script on Twitch channel and VOD pages to show the Pulse panel and see which channel, stream or VOD is open; lets the packaged scripts described under scripting run there, including VOD id and picture reads made without cookies; and lets the toolbar popup see which Twitch page the active tab shows.
https://api.streampulse.stream/*: fetches chat and emote counts, Top Moments and coverage for that channel, stream or VOD. No account is needed. If this browser is linked to a StreamPulse account, its access credentials go only to this API, for membership state, linked bookmarks and watch history when sync was turned on.
No remote code is loaded from either host.
```

### Remote code
```
No. All JavaScript is packaged with the extension. No remote JavaScript or WebAssembly is downloaded or evaluated.
```

---

## Privacy practices for the local sign-in candidate

**Not for 0.3.4.** For 0.3.4 use "What data StreamPulse handles (0.3.3)" above.

Review these draft answers against the [Chrome privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) for the exact build. The historical table below does not describe this candidate.

| Data category | Candidate answer | Scope |
|---|---|---|
| Website content and Web history | **Yes** to each | A chart lookup sends the Twitch channel, stream or video identifier to the StreamPulse API. Optional watch history is separate. |
| Authentication information | **Yes** | Twitch supplies a signed proof. StreamPulse verifies it and issues device credentials. The browser keeps credentials in extension-only storage. |
| Personally identifiable information | **Yes** | Account sign-in associates a Twitch identity with a StreamPulse account. The service retains a keyed hash of the Twitch ID. The extension can display a name and picture for the current browser session. |
| User activity | **Yes** | Linked bookmarks include the channel, stream or video, offset and label. Optional history sync sends eligible watched jumps after confirming sync is on. A failed settings check defers upload. A withdrawal observed before sending clears the pending queue. A request already sent cannot be recalled. |
| Financial and payment information | **Yes** for connected membership state | The API can return membership and payment status. No card fields in the extension. |
| Personal communications, health and location | No for the described flows | FX reads and edits the draft locally. It never sends a chat message. Help opens the user's email app. No native feedback upload in this build. |

Usage and crash uploads are compiled off. Compare the exact manifests, privacy policy and final store certifications before any upload. Confirm redirect registration and upgrade behavior with each store. An unpacked build can have a different extension ID.

## Feedback in the local 0.3.4 store build

The user opens their own email app and decides whether to send the report.
The email link has no subject, message or diagnostics in its URL. Opening it
does not confirm delivery. Verify that no native submission occurs in this build.

## Privacy changes for a candidate with native feedback

Future proposal only. Sending through the API requires a deployed endpoint,
reviewed consent and disclosures, and a verified inbox receipt.

Review these proposed answers against the packaged build and the live
[privacy policy](https://streampulse.stream/privacy#extension-feedback).
The historical 0.2.7 table below predates native reports. Verify the actual
[dashboard selections](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) before submission.

| Data category | Proposed answer | Why |
|---------------|-----------------|-----|
| Personally identifiable information | **Yes** | The sender can include a reply email. The API also uses the network address to limit requests. |
| Personal communications | **Yes** | The sender writes a message for the team. The API emails it through Resend with the category, area and any optional extension version, browser family and operating system family. A random request ID helps prevent duplicate sends. |

Review health and location separately from personal communications. The form
does not attach Twitch chat, page addresses, screenshots or browsing history.
Verify all other categories and certifications for the candidate as a whole.

## Privacy practices (dashboard) for 0.2.7

**Historical. Do not copy these answers.** They were written for 0.2.7, before the live listing disclosed six
categories. Use "What data StreamPulse handles (0.3.3)" above.

| Data category | 0.2.7 answer | What the extension actually does |
|---------------|--------------|----------------------------------|
| Website content | **Yes** | Sends the channel, stream or VOD identifiers of the Twitch page you open to the StreamPulse API to fetch aggregate activity. |
| Web history | **Yes** (conservative) | That request reveals which Twitch channel, stream or VOD you opened. Watched-moment history stays on the device unless you link a StreamPulse account (invite-only in 0.2.2) and turn on history sync; then it is saved to that account. |
| Authentication information | **Yes** (extension credentials) | The Supporter control keeps a random install key and private access credentials in extension-only storage, and sends them only to `api.streampulse.stream` to read the connection and membership; no passwords are collected. If you connect Your Twitch follows, the read-only access Twitch grants (`user:read:follows`) is kept in this browser and sent only to Twitch, never to StreamPulse. |
| Personally identifiable information | No in 0.2.7. **Superseded: the live 0.3.3 listing says Yes.** | The 0.2.7 reasoning was: no name, email or Twitch identity is collected by the currently offered store flows: Sign in with Twitch is compiled off, and email restore is not offered while Supporter sales are closed. Your Twitch follows reads your Twitch login and live follows from Twitch into this browser; the list and the access are never sent to StreamPulse. To show recent moments, Your streamers asks the StreamPulse API about up to five of those live channels that StreamPulse already charts, the same request a channel page makes, without your Twitch login or that access. |
| User activity | **Yes** (only with a linked account) | Without an account, bookmarks, notes, watched history and saved pictures stay in the browser. If you link an invited-tester StreamPulse account, bookmarks and watched history can be saved to that account. |
| Financial and payment information | **Yes** (Supporter control only) | The extension reads membership and payment state when connected. Checkout is Stripe-hosted and sales are not open yet; the extension never reads card details. |
| Personal communications, health, location | No | Chat messages are never stored or sent by the extension. Your Twitch tab counts the chat lines and emotes on screen for chat speed and, with Show chat effects on, looks at how each message starts; both stay on this computer. |
| Certifications | All three | Not sold to third parties; not used for unrelated purposes; not used for creditworthiness. Matches the Limited Use statement on `/privacy`. |

Use the separate Firefox submission notes for its generated data declarations.

---

## Next candidate submission checklist (all unchecked)

1. [ ] Confirm the approved source, version, release date and release notes for 0.3.4. Leave the packaging gate closed during local testing.
2. [ ] Build store-target package from the release SHA (no localhost hosts)
3. [ ] Run typecheck, unit tests, packaging, and store-target package validation
4. [ ] Recapture and review screenshots from that package `dist/`
5. [ ] Record package commit, size, and SHA-256 for the **new** candidate
6. [ ] Remote CI green on that SHA (jobs actually executed)
7. [ ] Owner uploads new ZIP + screenshots; pastes listing and permission fields
8. [ ] Set privacy URL (`/privacy`), Support URL (`/support`), and Limited Use/data disclosures
9. [ ] Confirm dashboard Support URL matches `https://streampulse.stream/support`
10. [ ] Submit for review only with owner authorization
11. [ ] After approval: update public install CTA only if owner authorizes

**Forbidden:** uploading ZIP SHA `ae8d9b835d8459e4b886fad6948e903d6c0c9bae035119ad018cd42fbb253075`.

**Not automated:** Google account / Developer Dashboard submit — human only.
